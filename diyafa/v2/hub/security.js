import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const ROLES = ['admin', 'manager', 'reception', 'accountant', 'housekeeping', 'maintenance', 'restaurant']

const PERMISSIONS = {
  admin: new Set([
    'seeCa', 'settingsWrite', 'usersWrite', 'editStay', 'checkInOut', 'billing',
    'cashClose', 'housekeeping', 'maintenance', 'complaints', 'auditRead', 'migrateV1', 'backup',
  ]),
  manager: new Set([
    'seeCa', 'editStay', 'checkInOut', 'billing', 'cashClose',
    'housekeeping', 'maintenance', 'complaints', 'auditRead',
  ]),
  reception: new Set([
    'editStay', 'checkInOut', 'billing', 'cashClose', 'housekeeping', 'maintenanceReport', 'complaints',
  ]),
  accountant: new Set([
    'seeCa', 'billing', 'cashClose', 'auditRead', 'stayRead',
  ]),
  housekeeping: new Set([
    'housekeeping', 'maintenanceReport',
  ]),
  maintenance: new Set([
    'maintenance', 'maintenanceReport',
  ]),
  restaurant: new Set([
    'restaurant', 'stayRead',
  ]),
}

export function canRole(role, perm) {
  const set = PERMISSIONS[String(role || '')]
  return Boolean(set && set.has(perm))
}

export function rolePermissions(role) {
  const set = PERMISSIONS[String(role || '')]
  return set ? [...set] : []
}

/* ── Password Hashing (scrypt + per-user random salt + constant-time verify) ── */
const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const KEY_LEN = 64

export function hashPassword(plain) {
  const pw = String(plain || '')
  if (pw.length < 4) throw new Error('Password must be at least 4 characters')
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(pw, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }).toString('hex')
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`
}

export function verifyPassword(plain, stored) {
  const raw = String(stored || '')
  const parts = raw.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const N = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  const salt = parts[4]
  const expectedHex = parts[5]
  if (!salt || !expectedHex || !Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return false
  try {
    const derived = crypto.scryptSync(String(plain || ''), salt, KEY_LEN, { N, r, p })
    const expected = Buffer.from(expectedHex, 'hex')
    if (derived.length !== expected.length) return false
    return crypto.timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}

/* ── Secret Persistence (never hardcoded) ── */
export function loadOrCreateSecret(dbPath, envSecret = process.env.HELYS_HUB_SECRET) {
  if (envSecret && String(envSecret).trim().length >= 32) {
    return String(envSecret).trim()
  }
  if (!dbPath || dbPath === ':memory:') {
    return crypto.randomBytes(32).toString('hex')
  }
  const secretFile = path.join(path.dirname(path.resolve(dbPath)), '.helys-hub-secret')
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim()
      if (existing.length >= 32) return existing
    }
  } catch { /* fall through */ }
  const fresh = crypto.randomBytes(32).toString('hex')
  try {
    fs.mkdirSync(path.dirname(secretFile), { recursive: true })
    fs.writeFileSync(secretFile, fresh, { mode: 0o600 })
  } catch { /* fallback to in-memory secret */ }
  return fresh
}

/* ── Signed Bearer Tokens (HMAC-SHA256 + TTL + Revocation) ── */
function b64url(input) {
  return Buffer.from(input).toString('base64url')
}

export function createTokenManager(secret, ttlMs = 8 * 60 * 60 * 1000) {
  const revoked = new Map()

  function signSig(data) {
    return crypto.createHmac('sha256', secret).update(data).digest('base64url')
  }

  function pruneRevoked(now) {
    for (const [jti, exp] of revoked.entries()) {
      if (exp <= now) revoked.delete(jti)
    }
  }

  function sign(user) {
    const now = Date.now()
    const jti = crypto.randomBytes(12).toString('hex')
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'HELYS' }))
    const payload = b64url(JSON.stringify({
      sub: user.id,
      hotelId: user.hotel_id || user.hotelId,
      username: user.username,
      name: user.full_name || user.name || '',
      role: user.role,
      jti,
      iat: now,
      exp: now + ttlMs,
    }))
    const body = `${header}.${payload}`
    const sig = signSig(body)
    return { token: `${body}.${sig}`, exp: now + ttlMs, jti }
  }

  function verify(token) {
    const raw = String(token || '').trim()
    const parts = raw.split('.')
    if (parts.length !== 3) return null
    const [header, payload, sig] = parts
    const expected = signSig(`${header}.${payload}`)
    const sigBuf = Buffer.from(sig)
    const expBuf = Buffer.from(expected)
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null
    }
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
      const now = Date.now()
      if (!data || !data.sub || !data.role || Number(data.exp) <= now) return null
      if (data.jti && revoked.has(data.jti)) return null
      return data
    } catch {
      return null
    }
  }

  function revoke(token) {
    const data = verify(token)
    if (!data || !data.jti) return false
    pruneRevoked(Date.now())
    revoked.set(data.jti, data.exp)
    return true
  }

  return { sign, verify, revoke }
}

/* ── Per-IP Brute-Force Rate Limiter ── */
export function createRateLimiter({ windowMs = 60_000, maxAttempts = 8, blockMs = 5 * 60_000 } = {}) {
  const hits = new Map()

  function check(ip) {
    const key = String(ip || 'unknown')
    const now = Date.now()
    const rec = hits.get(key)
    if (!rec) return { allowed: true }
    if (rec.blockedUntil && rec.blockedUntil > now) {
      return { allowed: false, retryAfterSec: Math.ceil((rec.blockedUntil - now) / 1000) }
    }
    if (now - rec.firstAt > windowMs) {
      hits.delete(key)
      return { allowed: true }
    }
    return { allowed: true }
  }

  function recordFail(ip) {
    const key = String(ip || 'unknown')
    const now = Date.now()
    const rec = hits.get(key)
    if (!rec || now - rec.firstAt > windowMs) {
      hits.set(key, { count: 1, firstAt: now, blockedUntil: 0 })
      return
    }
    rec.count += 1
    if (rec.count >= maxAttempts) {
      rec.blockedUntil = now + blockMs
    }
  }

  function clear(ip) {
    hits.delete(String(ip || 'unknown'))
  }

  return { check, recordFail, clear }
}

/* ── Input Validation Helpers ── */
export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

export function isIsoDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d
}

export function cleanStr(v, maxLen = 250) {
  return String(v ?? '').trim().slice(0, maxLen)
}

export function finiteNonNegInt(v, fallback = null) {
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) return fallback
  return Math.round(n)
}

export function finitePosInt(v, fallback = null) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.round(n)
}

export function finiteNum(v, min = 0, max = Number.MAX_SAFE_INTEGER, fallback = null) {
  const n = Number(v)
  if (!Number.isFinite(n) || n < min || n > max) return fallback
  return n
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10)
}
