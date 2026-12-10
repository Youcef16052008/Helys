import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import net from 'node:net'

const ACTIVE_OCC_STATUSES = ['option', 'confirmed', 'checked_in']
const DEFAULT_SATIM_BASE = 'https://test.satim.dz/payment/rest'
const MAX_ICAL_BYTES = 1024 * 1024 // 1 MB safety cap

function icsEsc(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

function toIcsDate(iso) {
  return String(iso || '').replace(/-/g, '')
}

function toIcsUtcStamp(ts = Date.now()) {
  const d = new Date(ts)
  const pad2 = (n) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
}

function addDaysIso(iso, delta) {
  const [y, m, d] = String(iso).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + delta))
  return dt.toISOString().slice(0, 10)
}

/* ── Signed Per-Room iCal Feed Tokens (HMAC-SHA256) ────────────────────────── */

export function signIcalToken(secret, hotelId, roomId) {
  return crypto
    .createHmac('sha256', String(secret))
    .update(`ical:v1:${hotelId}:${roomId}`)
    .digest('base64url')
    .slice(0, 32)
}

export function verifyIcalToken(secret, hotelId, roomId, token) {
  const sent = String(token || '').trim()
  if (!sent || sent.length > 64) return false
  const expected = signIcalToken(secret, hotelId, roomId)
  const a = Buffer.from(sent)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

/**
 * Generates an RFC 5545 .ics feed directly from SQLite room & reservation rows.
 * Zero guest PII (names, phones, IDs, amounts) is ever emitted.
 */
export function buildHubRoomIcal(room, reservations = [], hotelName = 'HELYS Hotel', now = Date.now()) {
  const roomNo = String(room?.number || room?.id || '000').trim()
  const stamp = toIcsUtcStamp(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HELYS V2 Hub//DZ Channel Sync//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc(`${hotelName} - Ch. ${roomNo}`)}`,
  ]

  const active = (Array.isArray(reservations) ? reservations : [])
    .filter((r) => r && ACTIVE_OCC_STATUSES.includes(r.status) && r.check_in && r.check_out && r.check_out > r.check_in)
    .sort((a, b) => String(a.check_in).localeCompare(String(b.check_in)))

  for (const r of active) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:helys-${icsEsc(r.id)}@helys.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${toIcsDate(r.check_in)}`,
      `DTEND;VALUE=DATE:${toIcsDate(r.check_out)}`,
      `SUMMARY:${icsEsc(`HELYS - Indisponible (Ch. ${roomNo})`)}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    )
  }

  if (room?.condition === 'ooo') {
    const start = new Date(now).toISOString().slice(0, 10)
    const end = addDaysIso(start, 30)
    lines.push(
      'BEGIN:VEVENT',
      `UID:helys-ooo-${icsEsc(room.id)}-${toIcsDate(start)}@helys.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${toIcsDate(start)}`,
      `DTEND;VALUE=DATE:${toIcsDate(end)}`,
      `SUMMARY:${icsEsc(`HELYS - Maintenance / Hors service (Ch. ${roomNo})`)}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR')
  return `${lines.join('\r\n')}\r\n`
}

/* ── SSRF-Hardened Outbound URL Validator & iCal Proxy ─────────────────────── */

export function isPrivateOrReservedIp(ipRaw) {
  const ip = String(ipRaw || '').trim().toLowerCase()
  if (!ip) return true

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    const v4 = ip.slice(7)
    if (net.isIPv4(v4)) return isPrivateOrReservedIp(v4)
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number)
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
    const [a, b] = parts
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 169 && b === 254) return true // AWS/GCP/Azure metadata & link-local
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
    if (a >= 224) return true // Multicast / reserved
    return false
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true // Unique local fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true // Link-local fe80::/10
    if (ip.startsWith('ff')) return true // Multicast
    return false
  }

  return true
}

export async function assertSafeExternalUrl(rawUrl, dnsLookup = dns.lookup) {
  const s = String(rawUrl || '').trim()
  if (!s) throw Object.assign(new Error('URL is required'), { code: 'INVALID_URL' })
  let u
  try {
    u = new URL(s)
  } catch {
    throw Object.assign(new Error('Invalid URL syntax'), { code: 'INVALID_URL' })
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw Object.assign(new Error('Only HTTP/HTTPS URLs are permitted'), { code: 'INVALID_PROTOCOL' })
  }
  if (u.username || u.password) {
    throw Object.assign(new Error('Embedded URL credentials are not permitted'), { code: 'INVALID_URL' })
  }
  const host = String(u.hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) throw Object.assign(new Error('Missing hostname'), { code: 'INVALID_URL' })

  const blockedHosts = new Set(['localhost', '0.0.0.0', '::1', 'metadata.google.internal', 'metadata'])
  if (blockedHosts.has(host) || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    throw Object.assign(new Error('Private or internal hostnames are blocked'), { code: 'BLOCKED_HOST' })
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw Object.assign(new Error('Private or reserved IP addresses are blocked'), { code: 'BLOCKED_HOST' })
    }
    return u.toString()
  }

  let resolved
  try {
    resolved = await dnsLookup(host, { all: true })
  } catch {
    throw Object.assign(new Error('Unable to resolve remote hostname'), { code: 'DNS_ERROR' })
  }
  const records = Array.isArray(resolved) ? resolved : [resolved]
  if (!records.length) {
    throw Object.assign(new Error('Hostname resolved to no addresses'), { code: 'DNS_ERROR' })
  }
  for (const rec of records) {
    const addr = typeof rec === 'string' ? rec : rec?.address
    if (!addr || isPrivateOrReservedIp(addr)) {
      throw Object.assign(new Error('Hostname resolves to a private or reserved IP'), { code: 'BLOCKED_HOST' })
    }
  }
  return u.toString()
}

export async function fetchExternalIcal(rawUrl, { fetchImpl = globalThis.fetch, dnsLookup = dns.lookup, maxBytes = MAX_ICAL_BYTES, timeoutMs = 8000 } = {}) {
  const safeUrl = await assertSafeExternalUrl(rawUrl, dnsLookup)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetchImpl(safeUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'text/calendar, text/plain;q=0.9' },
      signal: ctrl.signal,
    })
    if (res.status >= 300 && res.status < 400) {
      throw Object.assign(new Error('HTTP redirects are blocked on iCal proxy'), { code: 'REDIRECT_BLOCKED' })
    }
    if (!res.ok) {
      throw Object.assign(new Error(`Remote calendar returned HTTP ${res.status}`), { code: 'REMOTE_HTTP_ERROR', status: res.status })
    }
    const text = await res.text()
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw Object.assign(new Error('Calendar payload exceeds 1 MB limit'), { code: 'PAYLOAD_TOO_LARGE' })
    }
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      throw Object.assign(new Error('Remote response is not a valid iCalendar (.ics) feed'), { code: 'INVALID_ICAL' })
    }
    return { url: safeUrl, text }
  } finally {
    clearTimeout(timer)
  }
}

/* ── Server-Side SATIM Gateway Adapter (CIB / Edahabia, ISO 012 DZD) ──────── */

export function readSatimEnv(env = process.env) {
  const apiBase = String(env?.SATIM_API_BASE || DEFAULT_SATIM_BASE).trim().replace(/\/+$/, '')
  const userName = String(env?.SATIM_USER || '').trim()
  const password = String(env?.SATIM_PASSWORD || '').trim()
  const terminalId = String(env?.SATIM_TERMINAL_ID || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  const returnUrl = String(env?.SATIM_RETURN_URL || '').trim()
  const failUrl = String(env?.SATIM_FAIL_URL || '').trim()
  const configured = Boolean(userName && password && terminalId)
  return { apiBase, userName, password, terminalId, returnUrl, failUrl, configured }
}

/**
 * Returns ONLY non-secret public metadata about SATIM server readiness.
 * Never returns SATIM_USER or SATIM_PASSWORD.
 */
export function getPublicSatimStatus(env = process.env) {
  const cfg = readSatimEnv(env)
  let apiHost = ''
  try {
    apiHost = new URL(cfg.apiBase).host
  } catch {
    apiHost = ''
  }
  return {
    configured: cfg.configured,
    mode: cfg.configured ? 'production' : 'sandbox',
    terminalId: cfg.terminalId,
    apiHost,
    currency: '012',
  }
}

function satimLanguage(lang) {
  const l = String(lang || 'fr').toLowerCase()
  if (l === 'ar') return 'AR'
  if (l === 'en') return 'EN'
  return 'FR'
}

export async function registerSatimGatewayOrder({
  orderNumber,
  amountDzd,
  language = 'fr',
  returnUrl = '',
  failUrl = '',
  terminalId = '',
  udf1 = '',
  env = process.env,
  fetchImpl = globalThis.fetch,
  forceSandbox = false,
}) {
  const amt = Math.round(Number(amountDzd) || 0)
  if (!Number.isFinite(amt) || amt <= 0) {
    throw Object.assign(new Error('Amount must be a positive integer DZD'), { code: 'INVALID_AMOUNT' })
  }
  const cfg = readSatimEnv(env)
  const useProd = cfg.configured && !forceSandbox

  if (!useProd) {
    const orderId = `SBX-${crypto.randomBytes(8).toString('hex').toUpperCase()}`
    return {
      ok: true,
      mode: 'sandbox',
      orderId,
      orderNumber,
      formUrl: '',
      errorCode: '0',
      errorMessage: 'Sandbox order registered locally',
    }
  }

  let parsedBase
  try {
    parsedBase = new URL(cfg.apiBase)
  } catch {
    throw Object.assign(new Error('Invalid SATIM_API_BASE'), { code: 'SATIM_CONFIG_ERROR' })
  }
  if (parsedBase.protocol !== 'https:') {
    throw Object.assign(new Error('SATIM_API_BASE must use HTTPS'), { code: 'SATIM_CONFIG_ERROR' })
  }

  const effTerminal = String(terminalId || cfg.terminalId).trim()
  const effReturn = String(returnUrl || cfg.returnUrl || 'https://localhost/satim/return').trim()
  const effFail = String(failUrl || cfg.failUrl || effReturn).trim()

  const params = new URLSearchParams({
    userName: cfg.userName,
    password: cfg.password,
    orderNumber: String(orderNumber),
    amount: String(amt * 100), // SATIM requires centimes (DA * 100)
    currency: '012',
    returnUrl: effReturn,
    failUrl: effFail,
    language: satimLanguage(language),
    jsonParams: JSON.stringify({
      force_terminal_id: effTerminal,
      udf1: String(udf1 || orderNumber).slice(0, 64),
    }),
  })

  const res = await fetchImpl(`${cfg.apiBase}/register.do`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  })
  const data = await res.json().catch(() => ({}))
  const errCode = String(data?.errorCode ?? '')
  if (!res.ok || (errCode && errCode !== '0') || !data?.orderId) {
    return {
      ok: false,
      mode: 'production',
      orderId: String(data?.orderId || ''),
      orderNumber,
      formUrl: '',
      errorCode: errCode || String(res.status),
      errorMessage: String(data?.errorMessage || 'SATIM registerOrder failed'),
    }
  }

  return {
    ok: true,
    mode: 'production',
    orderId: String(data.orderId),
    orderNumber,
    formUrl: String(data.formUrl || ''),
    errorCode: '0',
    errorMessage: '',
  }
}

export async function confirmSatimGatewayOrder({
  orderId,
  mode = 'sandbox',
  language = 'fr',
  env = process.env,
  fetchImpl = globalThis.fetch,
}) {
  const cleanOrderId = String(orderId || '').trim()
  if (!cleanOrderId) {
    throw Object.assign(new Error('orderId is required'), { code: 'INVALID_INPUT' })
  }
  const cfg = readSatimEnv(env)
  if (mode !== 'production' || !cfg.configured) {
    return {
      ok: true,
      paid: true,
      mode: 'sandbox',
      orderId: cleanOrderId,
      authCode: `SBX${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      respCode: '00',
      orderStatus: 2,
      actionCodeDescription: 'Sandbox transaction approved',
    }
  }

  let parsedBase
  try {
    parsedBase = new URL(cfg.apiBase)
  } catch {
    throw Object.assign(new Error('Invalid SATIM_API_BASE'), { code: 'SATIM_CONFIG_ERROR' })
  }
  if (parsedBase.protocol !== 'https:') {
    throw Object.assign(new Error('SATIM_API_BASE must use HTTPS'), { code: 'SATIM_CONFIG_ERROR' })
  }

  const params = new URLSearchParams({
    userName: cfg.userName,
    password: cfg.password,
    orderId: cleanOrderId,
    language: satimLanguage(language),
  })
  const res = await fetchImpl(`${cfg.apiBase}/confirmOrder.do`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  })
  const data = await res.json().catch(() => ({}))
  const orderStatus = Number(data?.orderStatus ?? data?.OrderStatus ?? -1)
  const respCode = String(data?.params?.respCode ?? data?.respCode ?? '')
  const errCode = String(data?.errorCode ?? data?.ErrorCode ?? '0')
  const paid = res.ok && errCode === '0' && orderStatus === 2 && (!respCode || respCode === '00')

  return {
    ok: res.ok,
    paid,
    mode: 'production',
    orderId: cleanOrderId,
    authCode: String(data?.approvalCode || data?.authCode || ''),
    respCode: respCode || (paid ? '00' : errCode || '99'),
    orderStatus,
    actionCodeDescription: String(data?.actionCodeDescription || data?.errorMessage || ''),
  }
}
