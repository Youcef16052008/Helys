import {
  billedParty,
  csvCell,
  daysDiff,
  folio,
  foreignOccupants,
  guestName,
  invoiceNumber,
  isCashMethod,
  isGuestRoom,
  isStampExemptMethod,
  isValidISODate,
  nightList,
  nights,
  pad,
  parseISO,
  stayOccupants,
  taxPeriodReport,
  todayISO,
} from './utils.js'
import { generateHotel } from './seed.js'
import { STAY_PURPOSES, normalizeStayPurpose } from './phase1Compliance.js'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function normText(v) {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function normDigits(v) {
  return String(v || '').replace(/\D/g, '')
}

/* ── Wave 1: 24-Hour Foreign Guest Declaration Tracker (Law 08-11 Art. 29) ── */
export function foreignDeclarationStatus(res, guest, now = Date.now(), settings = {}) {
  const foreigners = foreignOccupants(res, guest)
  if (!foreigners.length) return null
  const decl = res?.foreignDeclaration || null
  if (decl?.declaredAt) {
    return {
      status: 'declared',
      foreigners,
      declaredAt: decl.declaredAt,
      channel: decl.channel || 'police',
      ref: decl.ref || '',
      by: decl.by || '',
      hoursLeft: null,
      deadlineAt: null,
    }
  }
  let startMs = Number(res?.checkedInAt) || 0
  if (!startMs && isValidISODate(res?.checkIn)) {
    const timeStr = String(res?.checkInTime || settings?.checkInTime || '14:00')
    const [hh, mm] = timeStr.split(':').map((x) => Number(x) || 0)
    const d = parseISO(res.checkIn)
    d.setHours(hh, mm, 0, 0)
    startMs = d.getTime()
  }
  if (!startMs) startMs = now
  const deadlineAt = startMs + DAY_MS
  const diffMs = deadlineAt - now
  const hoursLeft = Math.round((diffMs / HOUR_MS) * 10) / 10
  let status = 'ok'
  if (diffMs <= 0) status = 'overdue'
  else if (diffMs <= 6 * HOUR_MS) status = 'soon'
  return {
    status,
    foreigners,
    declaredAt: 0,
    channel: '',
    ref: '',
    by: '',
    startMs,
    deadlineAt,
    hoursLeft,
  }
}

export function pendingForeignDeclarations(state, now = Date.now()) {
  const out = []
  for (const r of state.reservations || []) {
    if (r.status !== 'checked_in' && r.status !== 'confirmed') continue
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const info = foreignDeclarationStatus(r, g, now, state.settings)
    if (!info) continue
    if (r.status === 'confirmed' && info.status !== 'declared' && r.checkIn > (state.today || todayISO())) continue
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    out.push({ res: r, guest: g, room: rm, ...info })
  }
  const rank = { overdue: 0, soon: 1, ok: 2, declared: 3 }
  return out.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (a.deadlineAt || 0) - (b.deadlineAt || 0))
}

/* ── Wave 1: Monthly Tourism Statistical Report (Law 99-01 Art. 58) ── */
export function tourismStatsReport(state, from, to) {
  const byNat = new Map()
  const byPurposeMap = new Map()
  let totalArrivals = 0
  let totalGuests = 0
  let totalRoomNights = 0
  let totalPaxNights = 0
  let domesticGuests = 0
  let foreignGuests = 0

  for (const r of state.reservations || []) {
    if (r.status === 'cancelled' || r.status === 'no_show' || r.status === 'option') continue
    const dates = nightList(r.checkIn, r.checkOut).filter((d) => d >= from && d <= to)
    if (!dates.length) continue
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const occs = stayOccupants(r, g)
    const pax = Math.max(1, (Number(r.adults) || 1) + (Number(r.children) || 0))
    const arrivedInPeriod = r.checkIn >= from && r.checkIn <= to
    const nIn = dates.length
    totalRoomNights += nIn
    totalPaxNights += nIn * pax

    const primaryNat = String(g?.nationality || occs[0]?.nationality || 'Non précisée').trim() || 'Non précisée'
    const key = normText(primaryNat) || 'non precisee'
    const isForeign = foreignOccupants(r, g).length > 0
    const row = byNat.get(key) || {
      nationality: primaryNat,
      isForeign,
      arrivals: 0,
      guests: 0,
      roomNights: 0,
      paxNights: 0,
    }
    const purpose = normalizeStayPurpose(r.stayPurpose)
    const pRow = byPurposeMap.get(purpose) || {
      purpose,
      arrivals: 0,
      guests: 0,
      roomNights: 0,
      paxNights: 0,
    }
    if (arrivedInPeriod) {
      row.arrivals += 1
      row.guests += pax
      pRow.arrivals += 1
      pRow.guests += pax
      totalArrivals += 1
      totalGuests += pax
      if (isForeign) foreignGuests += pax
      else domesticGuests += pax
    }
    row.roomNights += nIn
    row.paxNights += nIn * pax
    pRow.roomNights += nIn
    pRow.paxNights += nIn * pax
    byNat.set(key, row)
    byPurposeMap.set(purpose, pRow)
  }

  const rows = [...byNat.values()]
    .map((x) => ({
      ...x,
      avgStay: x.arrivals > 0 ? Math.round((x.roomNights / x.arrivals) * 10) / 10 : x.roomNights,
    }))
    .sort((a, b) => b.paxNights - a.paxNights || b.arrivals - a.arrivals)

  const byPurpose = [...byPurposeMap.values()]
    .map((x) => ({
      ...x,
      avgStay: x.arrivals > 0 ? Math.round((x.roomNights / x.arrivals) * 10) / 10 : x.roomNights,
    }))
    .sort((a, b) => b.paxNights - a.paxNights || STAY_PURPOSES.indexOf(a.purpose) - STAY_PURPOSES.indexOf(b.purpose))

  return {
    from,
    to,
    rows,
    byPurpose,
    totals: {
      arrivals: totalArrivals,
      guests: totalGuests,
      domesticGuests,
      foreignGuests,
      roomNights: totalRoomNights,
      paxNights: totalPaxNights,
      avgStay: totalArrivals > 0 ? Math.round((totalRoomNights / totalArrivals) * 10) / 10 : 0,
    },
  }
}

/* ── Wave 1: Protected Sequential Invoice Numbering ── */
export function formatSequentialInvoiceNo(seq, settings = {}, year = todayISO().slice(0, 4)) {
  const n = Math.max(1, Math.floor(Number(seq) || 1))
  const prefix = String(settings?.invoicePrefix || 'FAC').trim() || 'FAC'
  return `${prefix}-${year}-${pad(n, 4)}`
}

/* ── Wave 1: Searchable Audit Log & Anonymized Diagnostics (Law 18-07 / 25-11) ── */
export function filterAuditLog(audit, filters = {}) {
  const list = Array.isArray(audit) ? audit : []
  const q = normText(filters.q)
  const userId = String(filters.userId || '')
  const user = String(filters.user || '')
  const action = String(filters.action || '')
  const from = String(filters.from || '')
  const to = String(filters.to || '')
  return list.filter((a) => {
    if (userId && a.userId !== userId) return false
    if (user && a.userName !== user && a.userId !== user) return false
    if (action && a.action !== action) return false
    if (from || to) {
      const d = a.at ? new Date(a.at).toISOString().slice(0, 10) : ''
      if (from && d < from) return false
      if (to && d > to) return false
    }
    if (q) {
      const hay = normText(`${a.userName || ''} ${a.action || ''} ${a.detail || ''}`)
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function buildDiagnosticReport(state) {
  const health = backupHealth(state)
  return {
    generatedAt: new Date().toISOString(),
    app: 'HELYS',
    schemaKey: 'diyafa_v9',
    hotelStars: Number(state.settings?.stars) || 0,
    setupComplete: Boolean(state.settings?.setupComplete),
    syncMode: state.settings?.syncMode || 'standalone',
    autoBackup: state.settings?.autoBackup !== false,
    autoLockMin: Number(state.settings?.autoLockMin) || 0,
    backupHealth: health,
    counts: {
      rooms: (state.rooms || []).length,
      guestRooms: (state.rooms || []).filter(isGuestRoom).length,
      reservations: (state.reservations || []).length,
      guests: (state.guests || []).length,
      dayCloses: (state.dayCloses || []).length,
      complaints: (state.complaints || []).length,
      companies: (state.companies || []).length,
      maintenanceOpen: (state.maintenanceRequests || []).filter((m) => m.status !== 'resolved').length,
      users: (state.users || []).length,
    },
    recentActions: (state.audit || []).slice(0, 50).map((a) => ({
      at: a.at ? new Date(a.at).toISOString() : '',
      action: a.action || '',
      roleHint: (state.users || []).find((u) => u.id === a.userId)?.role || 'unknown',
    })),
  }
}

/* ── Wave 2: Digital Guest Complaints Register (Law 99-01 Art. 67 + Decree 19-158) ── */
export const COMPLAINT_CATEGORIES = ['room', 'cleanliness', 'noise', 'service', 'billing', 'restaurant', 'maintenance', 'other']
export const COMPLAINT_DEPARTMENTS = ['reception', 'housekeeping', 'maintenance', 'restaurant', 'management']
export const COMPLAINT_STATUSES = ['open', 'in_progress', 'closed']

export function normalizeComplaints(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((c) => c && typeof c === 'object')
    .map((c) => ({
      id: String(c.id || ''),
      date: isValidISODate(c.date) ? c.date : todayISO(),
      at: Number(c.at) || Date.now(),
      guestId: String(c.guestId || ''),
      guestName: String(c.guestName || ''),
      resId: String(c.resId || ''),
      roomId: String(c.roomId || ''),
      roomNumber: String(c.roomNumber || ''),
      category: COMPLAINT_CATEGORIES.includes(c.category) ? c.category : 'other',
      department: COMPLAINT_DEPARTMENTS.includes(c.department) ? c.department : 'reception',
      priority: ['low', 'normal', 'urgent'].includes(c.priority) ? c.priority : 'normal',
      description: String(c.description || '').trim(),
      status: COMPLAINT_STATUSES.includes(c.status) ? c.status : 'open',
      actionTaken: String(c.actionTaken || ''),
      responseDate: isValidISODate(c.responseDate) ? c.responseDate : '',
      paperRegisterRef: String(c.paperRegisterRef || ''),
      createdBy: String(c.createdBy || ''),
      closedBy: String(c.closedBy || ''),
      closedAt: Number(c.closedAt) || 0,
    }))
    .filter((c) => c.id && c.description)
}

/* ── Wave 2: Duplicate Guest Detection ── */
export function findMatchingGuests(guests, candidate, exceptId = '') {
  const list = Array.isArray(guests) ? guests : []
  const cPhone = normDigits(candidate?.phone)
  const cId = normText(candidate?.idNumber)
  const cName = normText(`${candidate?.firstName || ''} ${candidate?.lastName || ''}`)
  const matches = []
  for (const g of list) {
    if (!g || g.id === exceptId) continue
    const reasons = []
    const gPhone = normDigits(g.phone)
    if (cPhone.length >= 7 && gPhone.length >= 7 && cPhone === gPhone) reasons.push('phone')
    const gId = normText(g.idNumber)
    if (cId.length >= 5 && gId.length >= 5 && cId === gId) reasons.push('idNumber')
    const gName = normText(`${g.firstName || ''} ${g.lastName || ''}`)
    if (cName.length >= 4 && gName.length >= 4 && cName === gName) reasons.push('name')
    if (reasons.length) matches.push({ guest: g, reasons })
  }
  return matches
}

export function findDuplicateGuests(guests) {
  const list = Array.isArray(guests) ? guests : []
  const pairs = []
  const seen = new Set()
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]
      const reasons = []
      const aPhone = normDigits(a.phone)
      const bPhone = normDigits(b.phone)
      if (aPhone.length >= 7 && bPhone.length >= 7 && aPhone === bPhone) reasons.push('phone')
      const aId = normText(a.idNumber)
      const bId = normText(b.idNumber)
      if (aId.length >= 5 && bId.length >= 5 && aId === bId) reasons.push('idNumber')
      const aName = normText(`${a.firstName || ''} ${a.lastName || ''}`)
      const bName = normText(`${b.firstName || ''} ${b.lastName || ''}`)
      if (aName.length >= 4 && bName.length >= 4 && aName === bName) reasons.push('name')
      if (reasons.length) {
        const key = `${a.id}::${b.id}`
        if (!seen.has(key)) {
          seen.add(key)
          pairs.push({ primary: a, duplicate: b, reasons })
        }
      }
    }
  }
  return pairs
}

/* ── Wave 2: Chronological Stay Timeline ── */
export function appendTimeline(prevTimeline, event) {
  const list = Array.isArray(prevTimeline) ? prevTimeline : []
  const entry = {
    at: Number(event?.at) || Date.now(),
    type: String(event?.type || 'update'),
    detail: String(event?.detail || ''),
    by: String(event?.by || ''),
  }
  return [entry, ...list].slice(0, 60)
}

/* ── Wave 2: Backup Health & Safe Restore Preview ── */
export function backupHealth(state, now = Date.now()) {
  const lastAt = typeof state === 'number' ? state : (Number(state?.lastBackupAt) || 0)
  if (!lastAt) return { status: 'critical', level: 'critical', hoursAgo: null, ageHours: null, lastAt: 0 }
  const hoursAgo = Math.max(0, Math.round(((now - lastAt) / HOUR_MS) * 10) / 10)
  const status = hoursAgo <= 24 ? 'ok' : hoursAgo <= 72 ? 'warn' : 'critical'
  return { status, level: status, hoursAgo, ageHours: hoursAgo, lastAt }
}

export function previewSnapshot(snap) {
  if (!snap || !snap.data) return null
  const d = snap.data
  const nRooms = (d.rooms || []).length
  const nRes = (d.reservations || []).length
  const nGuests = (d.guests || []).length
  const nPayments = (d.reservations || []).reduce((s, r) => s + (r.payments || []).length, 0)
  const nComplaints = (d.complaints || []).length
  const nCompanies = (d.companies || []).length
  const dates = (d.reservations || []).map((r) => r.checkOut || r.checkIn || '').filter(Boolean).sort()
  return {
    id: snap.id,
    at: snap.at || Date.now(),
    hotelName: d.settings?.hotelNameFr || d.settings?.hotelNameAr || snap.hotel || '—',
    nRooms,
    nRes,
    nGuests,
    nPayments,
    nComplaints,
    nCompanies,
    nDayCloses: (d.dayCloses || []).length,
    rooms: nRooms,
    reservations: nRes,
    guests: nGuests,
    complaints: nComplaints,
    companies: nCompanies,
    latestDate: dates.length ? dates[dates.length - 1] : '',
  }
}

/* ── Wave 2: Owner Actionable Reports ── */
export function agedReceivablesReport(state, today = state.today || todayISO()) {
  const rows = []
  const buckets = { current: 0, d8_30: 0, d30p: 0 }
  const counts = { current: 0, d8_30: 0, d30p: 0 }
  for (const r of state.reservations || []) {
    if (r.status === 'cancelled') continue
    const fo = folio(r, state.settings)
    if (fo.due <= 0) continue
    const refDate = isValidISODate(r.checkOut) ? r.checkOut : (r.checkIn || today)
    const ageDays = Math.max(0, daysDiff(refDate, today))
    let bucket = 'current'
    if (ageDays > 30) {
      bucket = 'd30p'
      buckets.d30p += fo.due
      counts.d30p += 1
    } else if (ageDays > 7) {
      bucket = 'd8_30'
      buckets.d8_30 += fo.due
      counts.d8_30 += 1
    } else {
      buckets.current += fo.due
      counts.current += 1
    }
    const party = billedParty(r, state)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    const gName = guestName(party.guest)
    rows.push({
      resId: r.id,
      roomNumber: rm?.number || '—',
      guestName: gName,
      partyName: party.company || gName,
      company: party.company || '',
      phone: party.guest?.phone || '',
      checkOut: r.checkOut,
      status: r.status,
      gross: fo.gross,
      paid: fo.paid,
      due: fo.due,
      ageDays,
      daysLate: ageDays,
      bucket,
    })
  }
  rows.sort((a, b) => b.ageDays - a.ageDays || b.due - a.due)
  return {
    rows,
    buckets,
    counts,
    totalDue: buckets.current + buckets.d8_30 + buckets.d30p,
  }
}

export function discountsAndReversalsReport(state, from, to) {
  const discounts = []
  const reversals = []
  let totalDiscounts = 0
  let totalReversals = 0

  for (const r of state.reservations || []) {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    const fo = folio(r, state.settings)
    if (fo.discount > 0 && r.checkIn <= to && r.checkOut >= from) {
      totalDiscounts += fo.discount
      discounts.push({
        resId: r.id,
        date: r.checkIn,
        guestName: guestName(g),
        roomNumber: rm?.number || '—',
        pct: fo.discPct,
        amount: fo.discount,
        reason: r.discountReason || '',
      })
    }
    for (const p of r.payments || []) {
      if (Number(p.amount) < 0 && p.date >= from && p.date <= to) {
        const absAmt = Math.abs(Number(p.amount))
        totalReversals += absAmt
        reversals.push({
          id: p.id,
          resId: r.id,
          date: p.date,
          guestName: guestName(g),
          roomNumber: rm?.number || '—',
          method: p.method || 'cash',
          amount: absAmt,
          reason: p.reason || p.note || '',
          by: p.by || '',
        })
      }
    }
  }
  return { discounts, reversals, totalDiscounts, totalReversals }
}

export function lossReport(state, from, to) {
  let cancelledCount = 0
  let noShowCount = 0
  let cancelledNights = 0
  let noShowNights = 0
  let cancelledValue = 0
  let noShowValue = 0

  for (const r of state.reservations || []) {
    if (r.status !== 'cancelled' && r.status !== 'no_show') continue
    if (r.checkIn > to || r.checkOut < from) continue
    const n = nights(r.checkIn, r.checkOut)
    const val = n * (Number(r.rate) || 0)
    if (r.status === 'cancelled') {
      cancelledCount += 1
      cancelledNights += n
      cancelledValue += val
    } else {
      noShowCount += 1
      noShowNights += n
      noShowValue += val
    }
  }

  let oooRoomNights = 0
  const periodDays = Math.max(1, daysDiff(from, to) + 1)
  const fromMs = parseISO(from).getTime()
  const toMs = parseISO(to).getTime() + DAY_MS
  for (const m of state.maintenanceRequests || []) {
    if (!m.blocksRoom || !m.roomId) continue
    const startMs = Math.max(fromMs, Number(m.createdAt) || fromMs)
    const endMs = Math.min(toMs, m.status === 'resolved' && m.resolvedAt ? Number(m.resolvedAt) : toMs)
    if (endMs > startMs) {
      oooRoomNights += Math.max(1, Math.ceil((endMs - startMs) / DAY_MS))
    }
  }
  const currentOooRooms = (state.rooms || []).filter((r) => isGuestRoom(r) && r.condition === 'ooo').length
  if (oooRoomNights === 0 && currentOooRooms > 0) {
    oooRoomNights = currentOooRooms * Math.min(periodDays, 1)
  }

  return {
    cancelledCount,
    noShowCount,
    cancelledNights,
    noShowNights,
    cancelledValue,
    noShowValue,
    oooRoomNights,
    currentOooRooms,
  }
}

/* ── Wave 3: Corporate / Agency Accounts ── */
export function normalizeCompanies(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((c) => c && typeof c === 'object')
    .map((c) => ({
      id: String(c.id || ''),
      name: String(c.name || '').trim(),
      contact: String(c.contact || '').trim(),
      phone: String(c.phone || '').trim(),
      email: String(c.email || '').trim(),
      nif: String(c.nif || '').trim(),
      nis: String(c.nis || '').trim(),
      ai: String(c.ai || '').trim(),
      rc: String(c.rc || '').trim(),
      address: String(c.address || '').trim(),
      discountPct: Math.max(0, Math.min(100, Number(c.discountPct) || 0)),
      paymentTerms: String(c.paymentTerms || '30j').trim(),
      notes: String(c.notes || ''),
    }))
    .filter((c) => c.id && c.name)
}

export function companySummary(company, state) {
  const stays = (state.reservations || []).filter((r) => r.companyId === company.id && r.status !== 'cancelled')
  let gross = 0
  let paid = 0
  let due = 0
  for (const r of stays) {
    const fo = folio(r, state.settings)
    gross += fo.gross
    paid += fo.paid
    due += Math.max(0, fo.due)
  }
  return { staysCount: stays.length, gross, paid, due }
}

/* ── Wave 3: Training / Sandbox Seed ── */
export function buildTrainingSeed(today = todayISO()) {
  const base = generateHotel({
    hotelNameFr: 'Hôtel Formation HELYS (Bac à sable)',
    hotelNameAr: 'فندق التدريب هيليس (وضع تجريبي)',
    city: 'Alger',
    stars: 3,
    floors: 2,
    roomsPerFloor: 7,
    taxRate: 9,
    stayTax: 100,
  })
  const tomorrow = new Date(parseISO(today).getTime() + DAY_MS).toISOString().slice(0, 10)
  const in3 = new Date(parseISO(today).getTime() + 3 * DAY_MS).toISOString().slice(0, 10)
  const yesterday = new Date(parseISO(today).getTime() - DAY_MS).toISOString().slice(0, 10)
  const rooms = base.rooms || []
  const r1 = rooms.find((r) => isGuestRoom(r)) || rooms[0]
  const r2 = rooms.find((r) => isGuestRoom(r) && r.id !== r1?.id) || rooms[1]
  const r3 = rooms.find((r) => isGuestRoom(r) && r.id !== r1?.id && r.id !== r2?.id) || rooms[2]
  const guests = [
    { id: 'tg1', firstName: 'Karim', lastName: 'Benali', phone: '0550112233', email: 'karim@exemple.dz', idType: 'cin', idNumber: '109283746', nationality: 'Algérienne', city: 'Alger' },
    { id: 'tg2', firstName: 'Sophie', lastName: 'Laurent', phone: '+33612345678', email: 'sophie@exemple.fr', idType: 'passport', idNumber: 'FR992831A', nationality: 'Française', city: 'Lyon' },
    { id: 'tg3', firstName: 'Yacine', lastName: 'Mansouri', phone: '0661445566', email: '', idType: 'cin', idNumber: '204859102', nationality: 'Algérienne', city: 'Oran' },
  ]
  const companies = [
    { id: 'tcmp1', name: 'Sonatrach Mission Ouest', contact: 'M. Hadj', phone: '021556677', email: 'missions@exemple.dz', nif: '000116001234567', rc: '16/00-0123456B00', address: 'Alger', discountPct: 10, paymentTerms: '30j', notes: 'Compte exemple formation' },
  ]
  const reservations = [
    {
      id: 'tres1',
      guestId: 'tg1',
      roomId: r1?.id || 'r101',
      checkIn: yesterday,
      checkOut: tomorrow,
      status: 'checked_in',
      checkedInAt: Date.now() - 18 * HOUR_MS,
      source: 'direct',
      adults: 2,
      children: 0,
      mealPlan: 'bb',
      rate: 8500,
      companyId: 'tcmp1',
      discountPercent: 10,
      discountReason: 'Tarif société',
      charges: [],
      payments: [{ id: 'tpay1', date: today, method: 'cash', amount: 8500, ref: '', cover: 'nights', nights: 1 }],
      timeline: [{ at: Date.now() - 18 * HOUR_MS, type: 'checkin', detail: 'Check-in formation', by: 'Propriétaire' }],
      createdAt: yesterday,
    },
    {
      id: 'tres2',
      guestId: 'tg2',
      roomId: r2?.id || 'r102',
      checkIn: today,
      checkOut: in3,
      status: 'checked_in',
      checkedInAt: Date.now() - 19 * HOUR_MS,
      source: 'booking',
      adults: 1,
      children: 0,
      mealPlan: 'bb',
      rate: 9500,
      charges: [],
      payments: [],
      timeline: [{ at: Date.now() - 19 * HOUR_MS, type: 'checkin', detail: 'Client étranger — alerte 24h active', by: 'Réception' }],
      createdAt: today,
    },
    {
      id: 'tres3',
      guestId: 'tg3',
      roomId: r3?.id || 'r103',
      checkIn: today,
      checkOut: tomorrow,
      status: 'confirmed',
      source: 'phone',
      adults: 2,
      children: 1,
      mealPlan: 'bb',
      rate: 9000,
      charges: [],
      payments: [],
      timeline: [{ at: Date.now() - 2 * HOUR_MS, type: 'created', detail: 'Arrivée prévue aujourd’hui', by: 'Réception' }],
      createdAt: today,
    },
  ]
  const complaints = [
    {
      id: 'tcmp_c1',
      date: today,
      at: Date.now() - 3 * HOUR_MS,
      guestId: 'tg1',
      guestName: 'Karim Benali',
      resId: 'tres1',
      roomId: r1?.id || 'r101',
      roomNumber: r1?.number || '101',
      category: 'maintenance',
      department: 'maintenance',
      priority: 'normal',
      description: 'Climatisation un peu bruyante (exemple formation)',
      status: 'open',
      actionTaken: '',
      responseDate: '',
      paperRegisterRef: 'REG-001',
      createdBy: 'Réception',
      closedBy: '',
      closedAt: 0,
    },
  ]
  return {
    ...base,
    settings: {
      ...base.settings,
      setupComplete: true,
      profile: 'training',
      hotelNameFr: 'Hôtel Formation HELYS (Bac à sable)',
      hotelNameAr: 'فندق التدريب هيليس (وضع تجريبي)',
      stars: 3,
      taxRate: 9,
      stayTax: 100,
      autoBackup: false,
      autoDownload: false,
      syncMode: '',
    },
    rooms: rooms.map((rm, idx) => (idx === 4 ? { ...rm, condition: 'dirty' } : rm)),
    guests,
    reservations,
    companies,
    complaints,
    tourismExports: [],
  }
}

/* ── Wave 3: LAN Sync Conflict Detection & Merge ── */
function resSignature(r) {
  return JSON.stringify({
    roomId: r.roomId,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    status: r.status,
    rate: r.rate,
    discountPercent: r.discountPercent || 0,
    discountAmount: r.discountAmount || 0,
    payments: (r.payments || []).length,
    charges: (r.charges || []).length,
    notes: r.notes || '',
  })
}

export function detectSyncConflicts(localData, remoteData, lastSyncedAt = 0) {
  const localRes = Array.isArray(localData?.reservations) ? localData.reservations : []
  const remoteRes = Array.isArray(remoteData?.reservations) ? remoteData.reservations : []
  const remoteMap = new Map(remoteRes.map((r) => [r.id, r]))
  const conflicts = []
  for (const lr of localRes) {
    const rr = remoteMap.get(lr.id)
    if (!rr) continue
    if (resSignature(lr) === resSignature(rr)) continue
    const lMod = Number(lr.updatedAt) || 0
    const rMod = Number(rr.updatedAt) || 0
    const bothModifiedSinceSync = lastSyncedAt > 0
      ? (lMod > lastSyncedAt && rMod > lastSyncedAt)
      : (lMod > 0 && rMod > 0 && Math.abs(lMod - rMod) < 10 * 60 * 1000 && lMod !== rMod)
    if (bothModifiedSinceSync) {
      conflicts.push({
        resId: lr.id,
        local: lr,
        remote: rr,
        localUpdatedAt: lMod,
        remoteUpdatedAt: rMod,
      })
    }
  }
  return conflicts
}

export function mergeResolvedConflicts(localData, remoteData, resolutions = {}) {
  const localMap = new Map((localData?.reservations || []).map((r) => [r.id, r]))
  const mergedRes = (remoteData?.reservations || []).map((rr) => {
    const choice = resolutions[rr.id]
    if (choice === 'local' && localMap.has(rr.id)) {
      return { ...localMap.get(rr.id), updatedAt: Date.now() }
    }
    return rr
  })
  return { ...remoteData, reservations: mergedRes }
}

/* ── V2 Phase 1: G50 Monthly Tax Summary & Balanced SCF Exports (PC Compta / Sage) ── */
function isoToFrDate(iso) {
  if (!isValidISODate(iso)) return String(iso || '')
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function stampAttributedToPeriod(res, settings, from, to) {
  const fo = folio(res, settings)
  if (!fo.stamp || fo.stamp <= 0) return 0
  const cashPays = (res.payments || []).filter((p) => isCashMethod(p.method) && Number(p.amount) > 0)
  if (cashPays.length > 0) {
    const firstCashDate = cashPays.map((p) => p.date || '').filter(Boolean).sort()[0] || res.checkOut || res.checkIn
    return (firstCashDate >= from && firstCashDate <= to) ? fo.stamp : 0
  }
  const refDate = res.checkOut || res.checkIn || ''
  return (refDate >= from && refDate <= to) ? fo.stamp : 0
}

export function g50MonthlyReport(state, from, to) {
  const rep = taxPeriodReport(state, from, to)
  let cashTotal = 0
  let bankTotal = 0
  let otherTotal = 0
  let stampDutyCashTotal = 0

  for (const r of state.reservations || []) {
    if (r.status === 'cancelled') continue
    stampDutyCashTotal += stampAttributedToPeriod(r, state.settings, from, to)
    for (const p of r.payments || []) {
      const d = p.date || ''
      if (d < from || d > to) continue
      const amt = Number(p.amount) || 0
      if (isCashMethod(p.method)) cashTotal += amt
      else if (isStampExemptMethod(p.method)) bankTotal += amt
      else otherTotal += amt
    }
  }

  const caHt = rep.tot.ht
  const caTtc = rep.tot.gross
  const tvaCollected = rep.tot.tva
  const stayTaxTotal = rep.tot.stay
  const totalTaxesDue = tvaCollected + stayTaxTotal + stampDutyCashTotal

  return {
    from,
    to,
    taxRate: rep.taxRate,
    stayTaxRate: rep.stayTax,
    staysCount: rep.rows.length,
    nightsSold: rep.tot.nIn,
    caHt,
    caTtc,
    tvaCollected,
    stayTaxTotal,
    stampDutyCashTotal,
    totalTaxesDue,
    cashTotal,
    bankTotal,
    otherTotal,
    rows: rep.rows,
  }
}

export function buildAccountingJournal(state, from, to) {
  const rep = taxPeriodReport(state, from, to)
  const entries = []
  const guestsById = new Map((state.guests || []).map((g) => [g.id, g]))

  for (const row of rep.rows) {
    const r = row.res
    const g = guestsById.get(r.guestId)
    const labelBase = `${guestName(g)} (${r.checkIn}→${r.checkOut})`.trim()
    const piece = r.invoiceNo || invoiceNumber(r, state.settings)
    const entryDate = (r.checkOut >= from && r.checkOut <= to) ? r.checkOut : to
    const stampAmt = stampAttributedToPeriod(r, state.settings, from, to)
    const ht = Math.max(0, Math.round(Number(row.ht) || 0))
    const tva = Math.max(0, Math.round(Number(row.tva) || 0))
    const stay = Math.max(0, Math.round(Number(row.stay) || 0))
    const totalClient = ht + tva + stay + stampAmt
    if (totalClient <= 0) continue

    entries.push({
      date: entryDate,
      journal: 'VT',
      account: '411000',
      tiers: r.guestId || '',
      piece,
      label: `Facture séjour · ${labelBase}`,
      debit: totalClient,
      credit: 0,
    })
    if (ht > 0) {
      entries.push({
        date: entryDate,
        journal: 'VT',
        account: '706000',
        tiers: '',
        piece,
        label: `Hébergement & prestations HT · ${labelBase}`,
        debit: 0,
        credit: ht,
      })
    }
    if (tva > 0) {
      entries.push({
        date: entryDate,
        journal: 'VT',
        account: '445700',
        tiers: '',
        piece,
        label: `TVA collectée (${rep.taxRate}%) · ${piece}`,
        debit: 0,
        credit: tva,
      })
    }
    if (stay > 0) {
      entries.push({
        date: entryDate,
        journal: 'VT',
        account: '447000',
        tiers: '',
        piece,
        label: `Taxe de séjour · ${piece}`,
        debit: 0,
        credit: stay,
      })
    }
    if (stampAmt > 0) {
      entries.push({
        date: entryDate,
        journal: 'VT',
        account: '445800',
        tiers: '',
        piece,
        label: `Droit de timbre espèces · ${piece}`,
        debit: 0,
        credit: stampAmt,
      })
    }
  }

  for (const r of state.reservations || []) {
    if (r.status === 'cancelled') continue
    const g = guestsById.get(r.guestId)
    const pieceBase = r.invoiceNo || invoiceNumber(r, state.settings)
    for (const p of r.payments || []) {
      const d = p.date || ''
      if (d < from || d > to) continue
      const amt = Math.round(Number(p.amount) || 0)
      if (!amt) continue
      const cash = isCashMethod(p.method)
      const journal = cash ? 'CA' : 'BQ'
      const treasuryAcc = cash ? '530000' : '512000'
      const piece = p.ref ? `${pieceBase}/${p.ref}` : pieceBase
      const absAmt = Math.abs(amt)
      if (amt > 0) {
        entries.push({
          date: d,
          journal,
          account: treasuryAcc,
          tiers: '',
          piece,
          label: `Encaissement ${p.method || 'cash'} · ${guestName(g)}`,
          debit: absAmt,
          credit: 0,
        })
        entries.push({
          date: d,
          journal,
          account: '411000',
          tiers: r.guestId || '',
          piece,
          label: `Règlement client · ${guestName(g)}`,
          debit: 0,
          credit: absAmt,
        })
      } else {
        entries.push({
          date: d,
          journal,
          account: '411000',
          tiers: r.guestId || '',
          piece,
          label: `Contre-passation · ${guestName(g)}${p.reason ? ` (${p.reason})` : ''}`,
          debit: absAmt,
          credit: 0,
        })
        entries.push({
          date: d,
          journal,
          account: treasuryAcc,
          tiers: '',
          piece,
          label: `Remboursement / annulation · ${guestName(g)}`,
          debit: 0,
          credit: absAmt,
        })
      }
    }
  }

  entries.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.piece).localeCompare(String(b.piece)))
  const totalDebit = entries.reduce((s, e) => s + e.debit, 0)
  const totalCredit = entries.reduce((s, e) => s + e.credit, 0)
  return { entries, totalDebit, totalCredit, balanced: totalDebit === totalCredit }
}

export function exportPcComptaCsv(state, from, to) {
  const { entries } = buildAccountingJournal(state, from, to)
  const head = ['Date', 'Journal', 'Compte', 'Libelle', 'Debit', 'Credit', 'Piece'].map((c) => csvCell(c)).join(';')
  const lines = entries.map((e) => [
    isoToFrDate(e.date),
    e.journal,
    e.account,
    e.label,
    e.debit || 0,
    e.credit || 0,
    e.piece,
  ].map((c) => csvCell(c)).join(';'))
  return `\uFEFF${head}\n${lines.join('\n')}`
}

export function exportSageCsv(state, from, to) {
  const { entries } = buildAccountingJournal(state, from, to)
  const head = ['CodeJournal', 'DatePiece', 'CompteGeneral', 'CompteTiers', 'NumPiece', 'LibelleEcriture', 'Debit', 'Credit', 'Devise']
    .map((c) => csvCell(c)).join(';')
  const lines = entries.map((e) => [
    e.journal,
    isoToFrDate(e.date),
    e.account,
    e.tiers,
    e.piece,
    e.label,
    e.debit || 0,
    e.credit || 0,
    'DZD',
  ].map((c) => csvCell(c)).join(';'))
  return `\uFEFF${head}\n${lines.join('\n')}`
}
