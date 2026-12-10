/**
 * HELYS Phase 3 — Commercialisation, Passerelle SATIM (CIB/Edahabia),
 * Channel Manager Bidirectionnel (Anti-Surbooking) & Anti-Turnover Équipe.
 *
 * Pure deterministic domain logic (zero DOM / React dependencies, zero secrets).
 */

import { addDays, csvCell, folio, guestName, isDayClosed, isGuestRoom, isValidISODate, money, todayISO, uid } from './utils.js'

const ACTIVE_OCC_STATUSES = ['option', 'confirmed', 'checked_in']

function htmlEsc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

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

// ── Pillar 3A: Bidirectional iCal & Anti-Surbooking Channel Manager ──────────

export const DEFAULT_CHANNELS = [
  { id: 'booking', labelFr: 'Booking.com', labelEn: 'Booking.com', labelAr: 'Booking.com', commissionPct: 15, autoStopSellAt: 1, enabled: true },
  { id: 'expedia', labelFr: 'Expedia', labelEn: 'Expedia', labelAr: 'Expedia', commissionPct: 18, autoStopSellAt: 1, enabled: true },
  { id: 'agences', labelFr: 'Agences locales (DZ)', labelEn: 'Local Agencies (DZ)', labelAr: 'وكالات السياحة المحلية', commissionPct: 10, autoStopSellAt: 0, enabled: true },
  { id: 'direct', labelFr: 'Réservation Directe Web', labelEn: 'Direct Web Booking', labelAr: 'الحجز المباشر عبر الموقع', commissionPct: 0, autoStopSellAt: 0, enabled: true },
]

export function validateIcalUrl(rawUrl) {
  const s = String(rawUrl || '').trim()
  if (!s) return { ok: false, reason: 'empty' }
  let u
  try {
    u = new URL(s)
  } catch {
    return { ok: false, reason: 'syntax' }
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return { ok: false, reason: 'protocol' }
  }
  const host = String(u.hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) return { ok: false, reason: 'host' }
  const blockedExact = ['localhost', '0.0.0.0', '::1', 'metadata.google.internal']
  if (blockedExact.includes(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'private_host' }
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return { ok: false, reason: 'private_host' }
  }
  const m172 = host.match(/^172\.(\d{1,3})\./)
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return { ok: false, reason: 'private_host' }
  }
  return { ok: true, url: u.toString() }
}

/**
 * Generates an RFC 5545 .ics calendar feed for a single guest room.
 * Strictly strips guest PII (names, phones, IDs) to protect privacy on OTAs.
 */
export function buildRoomIcalFeed(room, reservations = [], settings = {}, now = Date.now()) {
  const roomNo = String(room?.number || room?.id || '000').trim()
  const hotelName = String(settings?.hotelNameFr || 'HELYS Hotel').trim()
  const stamp = toIcsUtcStamp(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HELYS PMS//DZ Channel Sync//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc(`${hotelName} - Ch. ${roomNo}`)}`,
  ]

  const active = (Array.isArray(reservations) ? reservations : [])
    .filter((r) => r && r.roomId === room?.id && ACTIVE_OCC_STATUSES.includes(r.status) && isValidISODate(r.checkIn) && isValidISODate(r.checkOut) && r.checkOut > r.checkIn)
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn))

  for (const r of active) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:helys-${icsEsc(r.id)}@helys.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${toIcsDate(r.checkIn)}`,
      `DTEND;VALUE=DATE:${toIcsDate(r.checkOut)}`,
      `SUMMARY:${icsEsc(`HELYS - Indisponible (Ch. ${roomNo})`)}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    )
  }

  if (room?.condition === 'ooo') {
    const start = todayISO()
    const end = addDays(start, 30)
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

export function normalizeChannelRules(list) {
  const byId = new Map()
  for (const def of DEFAULT_CHANNELS) {
    byId.set(def.id, {
      id: def.id,
      enabled: def.enabled,
      commissionPct: def.commissionPct,
      maxRooms: 0, // 0 = unlimited up to physical inventory
      autoStopSellAt: def.autoStopSellAt,
    })
  }
  if (Array.isArray(list)) {
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      const id = String(raw.id || '').trim()
      if (!id || !byId.has(id)) continue
      const comm = Number(raw.commissionPct)
      const maxR = Number(raw.maxRooms)
      const autoStop = Number(raw.autoStopSellAt)
      byId.set(id, {
        id,
        enabled: raw.enabled !== false,
        commissionPct: Number.isFinite(comm) ? Math.max(0, Math.min(50, Math.round(comm * 10) / 10)) : byId.get(id).commissionPct,
        maxRooms: Number.isFinite(maxR) ? Math.max(0, Math.round(maxR)) : 0,
        autoStopSellAt: Number.isFinite(autoStop) ? Math.max(0, Math.min(20, Math.round(autoStop))) : 0,
      })
    }
  }
  return Array.from(byId.values())
}

export function normalizeStopSells(list) {
  if (!Array.isArray(list)) return []
  const validChannels = new Set(['all', ...DEFAULT_CHANNELS.map((c) => c.id)])
  return list
    .filter((s) => s && typeof s === 'object' && isValidISODate(s.from) && isValidISODate(s.to) && s.from <= s.to)
    .map((s) => ({
      id: String(s.id || uid('ss')),
      channel: validChannels.has(s.channel) ? s.channel : 'all',
      roomTypeId: String(s.roomTypeId || '').trim(), // '' = all room types
      from: s.from,
      to: s.to,
      reason: String(s.reason || '').trim().slice(0, 140),
      createdBy: String(s.createdBy || '').trim().slice(0, 80),
      createdAt: Number(s.createdAt) || 0,
    }))
    .slice(0, 200)
}

export function isChannelStopped(stopSells, channel, roomTypeId, isoDate) {
  if (!Array.isArray(stopSells) || !isValidISODate(isoDate)) return false
  return stopSells.some((s) => {
    const chanMatch = s.channel === 'all' || s.channel === channel
    const typeMatch = !s.roomTypeId || !roomTypeId || s.roomTypeId === roomTypeId
    return chanMatch && typeMatch && isoDate >= s.from && isoDate <= s.to
  })
}

export function computeChannelAvailabilityMatrix(state, startDate = todayISO(), days = 14) {
  const safeStart = isValidISODate(startDate) ? startDate : todayISO()
  const count = Math.max(1, Math.min(31, Number(days) || 14))
  const dates = []
  for (let i = 0; i < count; i += 1) {
    dates.push(addDays(safeStart, i))
  }

  const rooms = (state?.rooms || []).filter(isGuestRoom)
  const types = (state?.roomTypes || []).filter((tp) => tp && tp.id !== 'staff' && tp.id !== 'depot')
  const reservations = (state?.reservations || []).filter((r) => r && ACTIVE_OCC_STATUSES.includes(r.status))
  const stopSells = normalizeStopSells(state?.stopSells)
  const channelRules = normalizeChannelRules(state?.channelRules)
  const activeChannelIds = channelRules.filter((c) => c.enabled).map((c) => c.id)

  const rows = types.map((tp) => {
    const typeRooms = rooms.filter((r) => r.typeId === tp.id)
    const roomIds = new Set(typeRooms.map((r) => r.id))
    const totalRooms = typeRooms.length
    const oooRooms = typeRooms.filter((r) => r.condition === 'ooo').length
    const sellable = Math.max(0, totalRooms - oooRooms)

    const cells = dates.map((date) => {
      const bookedRooms = reservations.filter((r) => roomIds.has(r.roomId) && r.checkIn <= date && r.checkOut > date).length
      const freeRooms = sellable - bookedRooms
      const stoppedChannels = activeChannelIds.filter((ch) => {
        if (isChannelStopped(stopSells, ch, tp.id, date)) return true
        const rule = channelRules.find((x) => x.id === ch)
        return Boolean(rule && rule.autoStopSellAt > 0 && freeRooms <= rule.autoStopSellAt)
      })
      return {
        date,
        totalRooms,
        oooRooms,
        sellable,
        bookedRooms,
        freeRooms,
        overbooked: freeRooms < 0,
        lowStock: freeRooms >= 0 && freeRooms <= 1 && sellable > 0,
        stoppedChannels,
      }
    })

    return {
      roomTypeId: tp.id,
      nameFr: tp.nameFr || tp.id,
      nameAr: tp.nameAr || tp.nameFr || tp.id,
      totalRooms,
      oooRooms,
      cells,
    }
  })

  const totalsByDate = dates.map((date, idx) => {
    const sellable = rows.reduce((s, r) => s + r.cells[idx].sellable, 0)
    const booked = rows.reduce((s, r) => s + r.cells[idx].bookedRooms, 0)
    const free = sellable - booked
    const overbooked = rows.some((r) => r.cells[idx].overbooked) || free < 0
    const lowStock = !overbooked && sellable > 0 && free <= 1
    return { date, sellable, booked, free, overbooked, lowStock }
  })

  const riskDays = totalsByDate.filter((d) => d.overbooked || d.lowStock)
  return {
    startDate: safeStart,
    dates,
    rows,
    totalsByDate,
    riskDays,
    stopSells,
    channelRules,
  }
}

export function buildChannelMatrixCsv(matrix, lang = 'fr') {
  const head = [
    lang === 'ar' ? 'نوع الغرفة' : lang === 'en' ? 'Room Type' : 'Catégorie',
    ...(matrix?.dates || []),
  ].map((c) => csvCell(c)).join(';')

  const rows = (matrix?.rows || []).map((r) => [
    lang === 'ar' ? r.nameAr : r.nameFr,
    ...r.cells.map((c) => (c.stoppedChannels.length ? `${c.freeRooms} [STOP:${c.stoppedChannels.join(',')}]` : String(c.freeRooms))),
  ].map((c) => csvCell(c)).join(';'))

  return `\uFEFF${head}\n${rows.join('\n')}`
}

// ── Pillar 3B: Passerelle SATIM (CIB / Edahabia) ─────────────────────────────

export const DEFAULT_SATIM_CONFIG = {
  enabled: false,
  mode: 'sandbox', // 'sandbox' | 'production'
  merchantId: '',
  terminalId: '',
  depositPct: 30,
  returnUrl: '',
  currency: '012', // DZD ISO-4217 numeric
  autoConfirmOnPaid: true,
}

function sanitizeSafeHttpUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  try {
    const u = new URL(s)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    return u.toString()
  } catch {
    return ''
  }
}

/**
 * Strictly allowlists public SATIM gateway metadata.
 * Private SATIM credentials (SATIM_USER / SATIM_PASSWORD) MUST remain server-side only.
 */
export function sanitizeSatimConfig(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SATIM_CONFIG }
  const dep = Number(raw.depositPct)
  return {
    enabled: raw.enabled === true,
    mode: raw.mode === 'production' ? 'production' : 'sandbox',
    merchantId: String(raw.merchantId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32),
    terminalId: String(raw.terminalId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32),
    depositPct: Number.isFinite(dep) ? Math.max(5, Math.min(100, Math.round(dep))) : 30,
    returnUrl: sanitizeSafeHttpUrl(raw.returnUrl),
    currency: '012',
    autoConfirmOnPaid: raw.autoConfirmOnPaid !== false,
  }
}

export function normalizeSatimOrders(list) {
  if (!Array.isArray(list)) return []
  const validStatus = new Set(['pending', 'paid', 'failed', 'cancelled', 'refunded'])
  return list
    .filter((o) => o && typeof o === 'object' && o.id)
    .map((o) => ({
      id: String(o.id),
      orderNumber: String(o.orderNumber || '').trim().slice(0, 40),
      orderId: String(o.orderId || '').trim().slice(0, 64),
      resId: String(o.resId || '').trim(),
      guestName: String(o.guestName || '').trim().slice(0, 120),
      roomNumber: String(o.roomNumber || '').trim().slice(0, 24),
      amountDzd: Math.max(0, Math.round(Number(o.amountDzd) || 0)),
      cardNetwork: o.cardNetwork === 'EDAHABIA' ? 'EDAHABIA' : 'CIB',
      status: validStatus.has(o.status) ? o.status : 'pending',
      mode: o.mode === 'production' ? 'production' : 'sandbox',
      authCode: String(o.authCode || '').trim().slice(0, 32),
      respCode: String(o.respCode || '').trim().slice(0, 16),
      createdAt: Number(o.createdAt) || 0,
      paidAt: Number(o.paidAt) || 0,
      by: String(o.by || '').trim().slice(0, 80),
      note: String(o.note || '').trim().slice(0, 160),
    }))
    .slice(0, 300)
}

export function computeSatimDeposit(grossTtc, depositPct = 30) {
  const gross = Math.max(0, Number(grossTtc) || 0)
  const pct = Math.max(0, Math.min(100, Number(depositPct) || 0))
  return Math.min(gross, Math.round((gross * pct) / 100))
}

export function generateSatimOrderNumber(existingOrders = [], dateIso = todayISO()) {
  const cleanDate = String(dateIso || todayISO()).replace(/-/g, '')
  const prefix = `SAT-${cleanDate}-`
  let maxSeq = 0
  for (const o of Array.isArray(existingOrders) ? existingOrders : []) {
    const num = String(o?.orderNumber || '')
    if (num.startsWith(prefix)) {
      const seq = Number.parseInt(num.slice(prefix.length), 10)
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`
}

export function buildSatimReceiptHtml(state, order, lang = 'fr') {
  const s = state?.settings || {}
  const satim = sanitizeSatimConfig(s.satim)
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const hotelName = lang === 'ar' ? (s.hotelNameAr || s.hotelNameFr || 'HELYS') : (s.hotelNameFr || s.hotelNameAr || 'HELYS')
  const paidDate = order?.paidAt ? new Date(order.paidAt).toLocaleString(lang === 'ar' ? 'ar-DZ' : 'fr-FR') : new Date(order?.createdAt || Date.now()).toLocaleString('fr-FR')
  const title = lang === 'ar'
    ? 'وصل الدفع الإلكتروني — SATIM (CIB / الذهبية)'
    : lang === 'en'
      ? 'SATIM Electronic Payment Receipt (CIB / Edahabia)'
      : 'Reçu de Paiement Électronique — SATIM (CIB / Edahabia)'

  const statusLabel = order?.status === 'paid'
    ? (lang === 'ar' ? 'مقبول / مدفوع' : lang === 'en' ? 'APPROVED / PAID' : 'ACCEPTÉ / PAYÉ')
    : order?.status === 'failed'
      ? (lang === 'ar' ? 'مرفوض' : lang === 'en' ? 'DECLINED' : 'REFUSÉ')
      : (lang === 'ar' ? 'قيد الانتظار' : lang === 'en' ? 'PENDING' : 'EN ATTENTE')

  return `<!doctype html><html lang="${lang === 'ar' ? 'ar' : lang === 'en' ? 'en' : 'fr'}" dir="${dir}"><head><meta charset="utf-8"><title>${htmlEsc(title)}</title>
<style>
  body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;padding:28px;color:#111;max-width:680px;margin:0 auto}
  .box{border:1px solid #d4cfc5;border-radius:10px;padding:20px}
  h1{font-size:18px;margin:0 0 6px;color:#122018}
  .sub{font-size:12px;color:#555;margin:0 0 14px}
  .badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background:#e6f4ea;color:#137333}
  .badge.warn{background:#fef3c7;color:#92400e}
  .grid{margin-top:14px;border-top:1px solid #e5e0d5}
  .row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f0ece4;font-size:13px}
  .tot{font-size:16px;font-weight:700;background:#faf8f3;padding:10px 8px;border-radius:6px;margin-top:10px}
  .foot{margin-top:16px;font-size:11px;color:#555;line-height:1.5;border-top:1px dashed #ccc;padding-top:10px}
</style></head><body>
<div class="box">
  <h1>${htmlEsc(title)}</h1>
  <p class="sub"><b>${htmlEsc(hotelName)}</b>${s.addressFr ? ` · ${htmlEsc(s.addressFr)}` : ''}<br>
  ${s.rc ? `RC: ${htmlEsc(s.rc)} · ` : ''}${s.nif ? `NIF: ${htmlEsc(s.nif)}` : ''}</p>
  <div>
    <span class="badge">${htmlEsc(statusLabel)}</span>
    ${order?.mode === 'sandbox' ? '<span class="badge warn" style="margin-inline-start:8px">MODE SANDBOX / TEST</span>' : ''}
  </div>
  <div class="grid">
    <div class="row"><span>${lang === 'ar' ? 'رقم الطلب' : 'N° Commande (OrderNumber)'}</span><b>${htmlEsc(order?.orderNumber || '—')}</b></div>
    <div class="row"><span>${lang === 'ar' ? 'مرجع SATIM' : 'Référence passerelle (OrderId)'}</span><span>${htmlEsc(order?.orderId || '—')}</span></div>
    <div class="row"><span>${lang === 'ar' ? 'رمز التاجر / المحطة' : 'Code Marchand / Terminal ID'}</span><span>${htmlEsc(satim.merchantId || 'N/A')} / ${htmlEsc(satim.terminalId || 'N/A')}</span></div>
    <div class="row"><span>${lang === 'ar' ? 'الشبكة' : 'Réseau carte'}</span><b>${htmlEsc(order?.cardNetwork || 'CIB')}</b></div>
    <div class="row"><span>${lang === 'ar' ? 'رمز الموافقة' : 'Code d’autorisation'}</span><b>${htmlEsc(order?.authCode || '—')}</b></div>
    <div class="row"><span>${lang === 'ar' ? 'تاريخ العملية' : 'Date & heure'}</span><span>${htmlEsc(paidDate)}</span></div>
    <div class="row"><span>${lang === 'ar' ? 'الزبون / الغرفة' : 'Client / Chambre'}</span><span>${htmlEsc(order?.guestName || '—')}${order?.roomNumber ? ` · Ch. ${htmlEsc(order.roomNumber)}` : ''}</span></div>
  </div>
  <div class="row tot">
    <span>${lang === 'ar' ? 'المبلغ المدفوع' : 'Montant réglé (DZD)'}</span>
    <span>${htmlEsc(money(order?.amountDzd || 0, lang))}</span>
  </div>
  <div class="foot">
    ${lang === 'ar'
      ? 'في حالة وجود مشكلة في الدفع عبر الإنترنت، يرجى الاتصال بمركز المساعدة SATIM على الرقم الأخضر 3020.'
      : lang === 'en'
        ? 'For any electronic payment issue, contact SATIM cardholder support on toll-free number 3020.'
        : 'En cas de problème de paiement électronique CIB / Edahabia, contactez le numéro vert SATIM : 3020. Conservez ce reçu comme preuve de transaction.'}
  </div>
</div>
</body></html>`
}

export function buildSatimOrdersCsv(orders = [], lang = 'fr') {
  const head = (lang === 'en'
    ? ['Order No', 'SATIM Ref', 'Guest', 'Room', 'Network', 'Amount DZD', 'Status', 'Auth Code', 'Mode']
    : ['N° Commande', 'Réf SATIM', 'Client', 'Chambre', 'Réseau', 'Montant DZD', 'Statut', 'Code Auth', 'Mode']
  ).map((c) => csvCell(c)).join(';')

  const rows = (Array.isArray(orders) ? orders : []).map((o) => [
    o.orderNumber,
    o.orderId,
    o.guestName,
    o.roomNumber,
    o.cardNetwork,
    o.amountDzd,
    o.status,
    o.authCode,
    o.mode,
  ].map((c) => csvCell(c)).join(';'))

  return `\uFEFF${head}\n${rows.join('\n')}`
}

// ── Pillar 3C: Anti-Turnover Onboarding, Shift Checklists & Adoption Score ───

export const ROLE_DRILLS = {
  reception: [
    { id: 'rec_police', fr: 'Saisir un check-in complet avec filiation père/mère & profession (Loi 08-11)', en: 'Complete check-in with parents filiation & profession (Law 08-11)', ar: 'تسجيل دخول كامل مع النسب والمهنة (قانون 08-11)' },
    { id: 'rec_foreign', fr: 'Imprimer une fiche étranger et enregistrer la déclaration 24h police/gendarmerie', en: 'Print foreign police slip & log 24h police declaration', ar: 'طباعة بطاقة الأجنبي وتسجيل التصريح خلال 24 ساعة' },
    { id: 'rec_split', fr: 'Séparer une facture Société (nuitée/PDJ) et Extras personnels client', en: 'Split corporate invoice (room/BB) from personal extras', ar: 'فصل فاتورة الشركة عن المصاريف الشخصية للزبون' },
    { id: 'rec_stamp', fr: 'Encaisser en espèces avec droit de timbre 2026 et vérifier le rapprochement TPE', en: 'Collect cash with 2026 stamp duty and check TPE reconciliation', ar: 'تحصيل نقدي مع رسم الطابع 2026 ومطابقة جهاز الدفع' },
    { id: 'rec_sandbox', fr: 'Réussir un cycle arrivée → départ complet en Mode Formation (Bac à sable)', en: 'Complete a full check-in → check-out drill in Training Sandbox', ar: 'إتمام دورة دخول وخروج كاملة في وضع التدريب' },
  ],
  restaurant: [
    { id: 'res_room', fr: 'Ouvrir une table POS et basculer la note sur la chambre du client', en: 'Open POS table and post ticket directly to guest room', ar: 'فتح طاولة وتحويل الفاتورة مباشرة إلى غرفة الزبون' },
    { id: 'res_stock', fr: 'Enregistrer une réception d’achat à l’Économat (PMP automatique)', en: 'Record kitchen purchase into stockroom (weighted avg cost)', ar: 'تسجيل مشتريات المخزن مع حساب التكلفة المتوسطة' },
    { id: 'res_recipe', fr: 'Associer une fiche technique à un plat et vérifier son Food Cost (%)', en: 'Link a recipe to a menu item and verify Food Cost (%)', ar: 'ربط بطاقة تقنية بطبق والتحقق من نسبة التكلفة' },
    { id: 'res_inv', fr: 'Réaliser un comptage d’inventaire physique et contrôler les écarts (coulage)', en: 'Run a physical stock count and inspect shrinkage variance', ar: 'إجراء جرد فعلي ومراقبة فوارق المخزون' },
  ],
  admin: [
    { id: 'adm_g50', fr: 'Générer l’état G50 et l’export comptable SCF (PC Compta / Sage)', en: 'Generate G50 tax report and SCF accounting export', ar: 'استخراج تصريح G50 وتصدير المحاسبة SCF' },
    { id: 'adm_19158', fr: 'Mettre à jour les 7 pièces du Dossier Décret 19-158 et imprimer les affichages A4', en: 'Update all 7 Decree 19-158 docs & print A4 notices', ar: 'تحديث وثائق المرسوم 19-158 وطباعة الملصقات الإلزامية' },
    { id: 'adm_ota', fr: 'Configurer un Stop-Sell OTA et exporter un flux .ics vers Booking/Expedia', en: 'Set an OTA Stop-Sell and export .ics feed to Booking/Expedia', ar: 'ضبط إغلاق البيع OTA وتصدير تقويم iCal' },
    { id: 'adm_backup', fr: 'Créer une sauvegarde chiffrée et tester la restauration en bac à sable', en: 'Create an encrypted backup and test sandbox restore', ar: 'إنشاء نسخة احتياطية مشفرة واختبار استرجاعها' },
  ],
  manager: [
    { id: 'mgr_19158', fr: 'Vérifier les dates d’expiration Protection Civile / Hygiène (Décret 19-158)', en: 'Audit Civil Protection & Hygiene expiry dates (Decree 19-158)', ar: 'مراقبة تواريخ صلاحية الحماية المدنية والنظافة' },
    { id: 'mgr_tpe', fr: 'Contrôler le rapprochement journalier TPE CIB / Edahabia sans écart', en: 'Verify daily CIB / Edahabia TPE reconciliation', ar: 'التحقق من مطابقة الدفع الإلكتروني اليومية' },
    { id: 'mgr_coulage', fr: 'Auditer le rapport de coulage F&B et les food-costs cuisine', en: 'Audit F&B shrinkage and kitchen food-cost margins', ar: 'تدقيق تقارير فوارق المخزون وتكلفة الأطباق' },
    { id: 'mgr_ota', fr: 'Activer un Stop-Sell sur une date tendue pour éviter le surbooking', en: 'Apply Stop-Sell on peak dates to prevent overbooking', ar: 'تفعيل إغلاق البيع في التواريخ المزدحمة' },
  ],
  accountant: [
    { id: 'acc_g50', fr: 'Contrôler TVA 9%, taxe de séjour exonérée et droit de timbre 2026', en: 'Verify 9% VAT, exempt stay tax, and 2026 stamp duty', ar: 'التدقيق في TVA 9% ورسم الإقامة ورسم الطابع' },
    { id: 'acc_scf', fr: 'Exporter les écritures équilibrées SCF et la main courante quotidienne', en: 'Export balanced SCF entries and daily main courante', ar: 'تصدير قيود SCF المتوازنة واليومية المالية' },
    { id: 'acc_tpe', fr: 'Valider les lots TPE CIB / Edahabia et les commandes en ligne SATIM', en: 'Validate TPE batches and SATIM online orders', ar: 'المصادقة على دفعات TPE وطلبات SATIM' },
  ],
  housekeeping: [
    { id: 'hk_status', fr: 'Mettre à jour les chambres sales → propres en temps réel', en: 'Update dirty → clean room statuses in real time', ar: 'تحديث حالة الغرف من متسخة إلى نظيفة فوريًا' },
    { id: 'hk_maint', fr: 'Signaler une panne maintenance pour bloquer la vente si nécessaire', en: 'Log maintenance issue to block room sale if needed', ar: 'الإبلاغ عن عطل صيانة لحجب الغرفة عند الحاجة' },
  ],
  maintenance: [
    { id: 'mt_ticket', fr: 'Prendre en charge un ticket panne et remettre la chambre en service', en: 'Resolve a maintenance ticket and return room to service', ar: 'معالجة طلب الصيانة وإعادة الغرفة للخدمة' },
  ],
}

export const SHIFT_TEMPLATES = [
  {
    id: 'morning',
    labelFr: 'Quart Matin (07h – 15h)',
    labelEn: 'Morning Shift (07:00 – 15:00)',
    labelAr: 'فترة الصباح (07:00 – 15:00)',
    items: [
      { id: 'm_deps', fr: 'Contrôler les départs du jour & solder les folios', en: 'Review today departures & settle folios', ar: 'مراجعة مغادرات اليوم وتصفية الفواتير' },
      { id: 'm_hk', fr: 'Transmettre la liste des chambres à nettoyer à la gouvernante', en: 'Dispatch dirty room list to housekeeping', ar: 'إرسال قائمة الغرف للتنظيف إلى قسم التدبير' },
      { id: 'm_foreign', fr: 'Vérifier les déclarations 24h des clients étrangers (Loi 08-11)', en: 'Verify 24h foreign guest police declarations', ar: 'التأكد من تصاريح الأجانب خلال 24 ساعة' },
      { id: 'm_open', fr: 'Vérifier le fond de caisse d’ouverture du jour', en: 'Verify daily cash opening float', ar: 'التأكد من رصيد افتتاح الصندوق اليومي' },
      { id: 'm_ota', fr: 'Contrôler les nouvelles réservations OTA / Web & conflits iCal', en: 'Review new OTA/Web bookings & iCal conflicts', ar: 'مراجعة الحجوزات الإلكترونية وتعارضات iCal' },
    ],
  },
  {
    id: 'evening',
    labelFr: 'Quart Après-midi (15h – 23h)',
    labelEn: 'Evening Shift (15:00 – 23:00)',
    labelAr: 'فترة المساء (15:00 – 23:00)',
    items: [
      { id: 'e_arr', fr: 'Enregistrer les arrivées avec fiches police signées & filiation', en: 'Check in arrivals with signed police slips & filiation', ar: 'تسجيل الوصول مع بطاقات الشرطة الموقعة والنسب' },
      { id: 'e_satim', fr: 'Vérifier les acomptes SATIM / virements des arrivées confirmées', en: 'Verify SATIM deposits / bank transfers for arrivals', ar: 'التحقق من دفعات SATIM والتحويلات البنكية' },
      { id: 'e_pos', fr: 'Contrôler le basculement des notes restaurant sur les chambres', en: 'Verify restaurant POS room-charge transfers', ar: 'التأكد من تحويل فواتير المطعم إلى الغرف' },
      { id: 'e_handover', fr: 'Rédiger les consignes de passation pour l’audit de nuit', en: 'Write shift handover notes for night audit', ar: 'كتابة ملاحظات تسليم المناوبة للفترة الليلية' },
    ],
  },
  {
    id: 'night',
    labelFr: 'Audit de Nuit (23h – 07h)',
    labelEn: 'Night Audit (23:00 – 07:00)',
    labelAr: 'المراجعة الليلية (23:00 – 07:00)',
    items: [
      { id: 'n_noshow', fr: 'Traiter les no-shows et vérifier les arrivées tardives', en: 'Process no-shows and verify late arrivals', ar: 'معالجة حالات عدم الحضور والوصول المتأخر' },
      { id: 'n_tpe', fr: 'Effectuer la télécollecte TPE (Ticket Z CIB/Edahabia) et rapprocher', en: 'Run TPE Z-batch settlement and reconcile CIB/Edahabia', ar: 'إغلاق جهاز الدفع الإلكتروني ومطابقة المبالغ' },
      { id: 'n_close', fr: 'Clôturer la journée de caisse et vérifier la main courante', en: 'Close daily cash register and verify main courante', ar: 'إغلاق الصندوق اليومي ومراجعة اليومية المالية' },
      { id: 'n_backup', fr: 'Vérifier la sauvegarde locale / Hub V2 du jour', en: 'Verify daily local backup / V2 Hub sync', ar: 'التأكد من النسخ الاحتياطي المحلي ومزامنة الخادم' },
    ],
  },
]

export function normalizeStaffOnboarding(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  for (const [userId, drills] of Object.entries(raw)) {
    if (!userId || !drills || typeof drills !== 'object' || Array.isArray(drills)) continue
    const clean = {}
    for (const [drillId, meta] of Object.entries(drills)) {
      if (!drillId || !meta) continue
      if (meta === true) {
        clean[drillId] = { at: Date.now(), by: '' }
      } else if (typeof meta === 'object' && meta.at) {
        clean[drillId] = { at: Number(meta.at) || 0, by: String(meta.by || '').slice(0, 80) }
      }
    }
    out[String(userId)] = clean
  }
  return out
}

export function normalizeShiftChecklists(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  const keys = Object.keys(raw).sort().slice(-45) // keep latest 45 shift days
  for (const k of keys) {
    const val = raw[k]
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue
    const clean = {}
    for (const [itemId, entry] of Object.entries(val)) {
      if (!itemId || !entry || typeof entry !== 'object') continue
      if (entry.checked) {
        clean[itemId] = {
          checked: true,
          at: Number(entry.at) || 0,
          by: String(entry.by || '').slice(0, 80),
        }
      }
    }
    out[k] = clean
  }
  return out
}

export function computeStaffReadiness(users = [], staffOnboarding = {}) {
  const cleanUsers = (Array.isArray(users) ? users : []).filter((u) => u && u.id)
  const rows = cleanUsers.map((u) => {
    const drills = ROLE_DRILLS[u.role] || ROLE_DRILLS.reception
    const doneMap = staffOnboarding?.[u.id] || {}
    const done = drills.filter((d) => Boolean(doneMap[d.id])).length
    const total = drills.length
    const pct = total ? Math.round((done / total) * 100) : 100
    return {
      userId: u.id,
      name: u.name || u.username || u.id,
      role: u.role || 'reception',
      done,
      total,
      pct,
      certified: pct >= 80,
    }
  })
  const certifiedCount = rows.filter((r) => r.certified).length
  const teamPct = rows.length ? Math.round(rows.reduce((s, r) => s + r.pct, 0) / rows.length) : 0
  return { rows, certifiedCount, totalUsers: rows.length, teamPct }
}

export function computeShiftChecklistProgress(shiftChecklists = {}, date = todayISO(), shiftId = 'morning') {
  const tpl = SHIFT_TEMPLATES.find((s) => s.id === shiftId) || SHIFT_TEMPLATES[0]
  const key = `${date}_${tpl.id}`
  const saved = shiftChecklists?.[key] || {}
  const items = tpl.items.map((it) => ({
    ...it,
    checked: Boolean(saved[it.id]?.checked),
    by: saved[it.id]?.by || '',
    at: saved[it.id]?.at || 0,
  }))
  const done = items.filter((i) => i.checked).length
  const total = items.length
  return {
    key,
    shift: tpl,
    items,
    done,
    total,
    pct: total ? Math.round((done / total) * 100) : 0,
  }
}

export function computeOperationalAdoptionScore(state, today = todayISO()) {
  const reservations = (state?.reservations || []).filter((r) => r && (r.status === 'checked_in' || r.status === 'checked_out'))
  const recentStays = reservations.slice(-30)
  const guestsById = new Map((state?.guests || []).map((g) => [g.id, g]))

  let policeComplete = 0
  for (const r of recentStays) {
    const g = guestsById.get(r.guestId)
    const occ0 = Array.isArray(r.occupants) && r.occupants[0] ? r.occupants[0] : null
    const ln = occ0?.lastName || g?.lastName
    const idn = occ0?.idNumber || g?.idNumber
    const nat = occ0?.nationality || g?.nationality
    const father = occ0?.fatherName || g?.fatherName
    if (ln && idn && nat && father) policeComplete += 1
  }
  const policePct = recentStays.length ? Math.round((policeComplete / recentStays.length) * 100) : 100

  const yest = addDays(today, -1)
  const yestBusy = (state?.reservations || []).some((r) => (r.payments || []).some((p) => p.date === yest))
    || (state?.cashMoves || []).some((m) => m.date === yest)
    || (state?.restaurantTickets || []).some((tk) => tk.date === yest)
  const cashDisciplinePct = !yestBusy || isDayClosed(state, yest) ? 100 : 45

  const readiness = computeStaffReadiness(state?.users, state?.staffOnboarding)
  const teamCertPct = readiness.teamPct

  const openOtaConflicts = (state?.otaConflicts || []).filter((c) => c && c.status !== 'resolved').length
  const channelSafetyPct = Math.max(0, 100 - openOtaConflicts * 25)

  const score = Math.round((policePct * 0.3) + (cashDisciplinePct * 0.25) + (teamCertPct * 0.25) + (channelSafetyPct * 0.2))
  const level = score >= 80 ? 'strong' : score >= 55 ? 'watch' : 'risk'

  const actions = []
  if (policePct < 80) actions.push('police_filiation')
  if (cashDisciplinePct < 100) actions.push('cash_close_yesterday')
  if (teamCertPct < 80) actions.push('team_training')
  if (openOtaConflicts > 0) actions.push('ota_conflicts')

  return {
    score,
    level,
    policePct,
    cashDisciplinePct,
    teamCertPct,
    channelSafetyPct,
    openOtaConflicts,
    certifiedCount: readiness.certifiedCount,
    totalUsers: readiness.totalUsers,
    actions,
  }
}

export function buildReservationDepositSummary(res, state) {
  if (!res) return null
  const fo = folio(res, state?.settings || {})
  const satim = sanitizeSatimConfig(state?.settings?.satim)
  const guest = (state?.guests || []).find((g) => g.id === res.guestId)
  const room = (state?.rooms || []).find((rm) => rm.id === res.roomId)
  const suggestedDeposit = computeSatimDeposit(fo.due > 0 ? fo.due : fo.gross, satim.depositPct)
  return {
    resId: res.id,
    guestName: guestName(guest),
    roomNumber: room?.number || '',
    gross: fo.gross,
    paid: fo.paid,
    due: fo.due,
    suggestedDeposit,
  }
}
