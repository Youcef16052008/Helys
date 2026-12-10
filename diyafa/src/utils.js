export function toISO(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayISO() {
  return toISO(new Date())
}

export function isValidISODate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
}

export function parseISO(s) {
  if (!isValidISODate(s)) return new Date(NaN)
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso, n) {
  const d = parseISO(iso)
  if (Number.isNaN(d.getTime())) return ''
  d.setDate(d.getDate() + n)
  return toISO(d)
}

export function daysDiff(a, b) {
  const da = parseISO(a)
  const db = parseISO(b)
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return 0
  const ms = db - da
  return Math.round(ms / 86400000)
}

export function nights(checkIn, checkOut) {
  return Math.max(1, daysDiff(checkIn, checkOut))
}

export function nightList(checkIn, checkOut) {
  const list = []
  if (!isValidISODate(checkIn)) return list
  const end = isValidISODate(checkOut) && checkOut > checkIn ? checkOut : addDays(checkIn, 1)
  let d = checkIn
  while (d && end && d < end) {
    list.push(d)
    d = addDays(d, 1)
    if (list.length > 400) break
  }
  return list
}

export function rateOnNight(res, date) {
  const hit = (res?.nightRates || []).find((x) => x.date === date)
  if (hit != null && hit.rate != null && hit.rate !== '') return Number(hit.rate) || 0
  return Number(res?.rate) || 0
}

export function buildNightRates(res, state = {}) {
  const dates = nightList(res.checkIn, res.checkOut)
  const room = (state.rooms || []).find((r) => r.id === res.roomId)
  const type = (state.roomTypes || []).find((t) => t.id === (room?.typeId || res.typeId))
  const prev = {}
  for (const x of res.nightRates || []) prev[x.date] = Number(x.rate)
  const manual = res.rateLocked ? Number(res.rate) || 0 : null
  return dates.map((d) => {
    if (prev[d] != null) return { date: d, rate: prev[d] }
    if (manual != null) return { date: d, rate: manual }
    const computed = nightRate(type, res.adults, room, d, state.settings || {})
    return { date: d, rate: computed || Number(res.rate) || 0 }
  })
}

export function unpaidNightRates(res) {
  const dates = nightList(res.checkIn, res.checkOut)
  const rates = dates.map((d) => ({ date: d, rate: rateOnNight(res, d) }))
  let used = (res.payments || []).reduce((s, p) => s + Math.max(0, Number(p.nights) || 0), 0)
  if (used <= 0) return rates
  return rates.filter((_, i) => i >= used)
}

export function amountForNights(res, count) {
  const n = Math.max(0, Math.min(Number(count) || 0, unpaidNightRates(res).length))
  return unpaidNightRates(res).slice(0, n).reduce((s, x) => s + (Number(x.rate) || 0), 0)
}

export function isWeekendDZ(iso) {
  const day = parseISO(iso).getDay()
  return day === 5 || day === 6
}

export function isHighSeason(iso, settings = {}) {
  const from = String(settings.seasonFrom || '').slice(0, 5)
  const to = String(settings.seasonTo || '').slice(0, 5)
  if (!from || !to || from.length < 5 || to.length < 5) return false
  const md = String(iso || '').slice(5, 10)
  if (!md) return false
  if (from <= to) return md >= from && md <= to
  return md >= from || md <= to
}

export function isDayClosed(state, date) {
  const day = date || state?.today
  return (state?.dayCloses || []).some((c) => c.date === day && !c.reopened)
}

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`
}

export function pad(n, size = 4) {
  return String(n).padStart(size, '0')
}

export function formatInt(n) {
  const v = Math.round(Number(n) || 0)
  const sign = v < 0 ? '-' : ''
  return sign + Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

export function money(n, lang = 'fr') {
  const s = formatInt(n)
  return lang === 'ar' ? `${s} د.ج` : `${s} DA`
}

export const PAY_METHOD_KEY = {
  cash: 'payCash',
  card: 'payCard',
  transfer: 'payTransfer',
  cheque: 'payCheque',
  other: 'payOther',
}

export function payMethodLabel(method, t, lang) {
  return t(lang, PAY_METHOD_KEY[method] || 'payOther')
}

export function isCashMethod(method) {
  const m = String(method || 'cash').toLowerCase()
  return m === 'cash' || m === 'especes' || m === 'espèces'
}

export function isStampExemptMethod(method) {
  const m = String(method || '').toLowerCase()
  return ['card', 'tpe', 'tpc', 'cheque', 'check', 'transfer', 'virement'].includes(m)
}

/**
 * Droit de timbre algérien sur paiements en espèces (LF 2025 / Code du Timbre 2026) :
 * - < 300 DA : exonéré (0 DA)
 * - 300 à 30 000 DA : 1 % (minimum 5 DA)
 * - 30 001 à 100 000 DA : 1,5 %
 * - > 100 000 DA : 2 %
 */
export function calcStampDutyDZ2026(gross) {
  const base = Math.max(0, Math.round(Number(gross) || 0))
  if (base < 300) return { amount: 0, rate: 0 }
  if (base <= 30000) return { amount: Math.max(5, Math.round(base * 0.01)), rate: 1 }
  if (base <= 100000) return { amount: Math.round(base * 0.015), rate: 1.5 }
  return { amount: Math.round(base * 0.02), rate: 2 }
}

export function stampDuty(res, settings, gross) {
  const enabled = settings?.stampDutyEnabled === true
  const rateCfg = Math.max(0, Number(settings?.stampDutyRate) || 0)
  const amtCfg = Math.max(0, Math.round(Number(settings?.stampDutyAmount) || 0))
  const mode = settings?.stampDutyMode === 'dz2026'
    ? 'dz2026'
    : (settings?.stampDutyMode === 'custom'
      ? 'custom'
      : ((rateCfg > 0 || amtCfg > 0) ? 'custom' : 'dz2026'))

  let rate = rateCfg
  let amt = amtCfg
  let ifCash = 0
  let isActive = false

  if (mode === 'dz2026') {
    const tier = calcStampDutyDZ2026(gross)
    rate = tier.rate
    amt = 0
    ifCash = enabled ? tier.amount : 0
    isActive = enabled
  } else {
    const pct = rateCfg > 0 ? Math.round(Math.max(0, Number(gross) || 0) * rateCfg / 100) : 0
    ifCash = enabled && (pct + amtCfg > 0) ? pct + amtCfg : 0
    isActive = enabled && (rateCfg > 0 || amtCfg > 0)
  }

  const pays = res?.payments || []
  const hasCash = pays.some((p) => isCashMethod(p.method) && Number(p.amount) > 0)
  const hasExempt = pays.some((p) => isStampExemptMethod(p.method) && Number(p.amount) > 0)
  const amount = ifCash && hasCash && !hasExempt ? ifCash : 0
  return { enabled: isActive, mode, rate, amt, amount, ifCash }
}

export function stampDutyText(fo, t, lang) {
  const n = Number(fo?.stampRate) || 0
  const a = Number(fo?.stampAmt) || 0
  if (fo?.stampMode === 'dz2026' && n > 0) {
    return t(lang, 'stampDutyLineDz2026', { n })
  }
  if (n > 0 && a > 0) return t(lang, 'stampDutyLineBoth', { n, a: money(a, lang) })
  if (a > 0) return t(lang, 'stampDutyLineAmt', { a: money(a, lang) })
  return t(lang, 'stampDutyLine', { n })
}

export function collectAmount(fo, method) {
  if (isCashMethod(method)) {
    const stamp = fo.stamp > 0 ? fo.stamp : (fo.stampIfCash || 0)
    return Math.max(0, (Number(fo.gross) || 0) + stamp - (Number(fo.paid) || 0))
  }
  return Math.max(0, (Number(fo.gross) || 0) - (Number(fo.paid) || 0))
}

export function paidByText(payments, t, lang) {
  const list = payments || []
  if (!list.length) return t(lang, 'unpaid')
  const by = {}
  for (const p of list) {
    const m = p.method || 'cash'
    by[m] = (by[m] || 0) + Number(p.amount || 0)
  }
  const keys = Object.keys(by)
  if (keys.length === 1) return t(lang, 'paidBy', { m: payMethodLabel(keys[0], t, lang) })
  return t(lang, 'paidMixed') + ' : ' + keys.map((k) => `${payMethodLabel(k, t, lang)} ${money(by[k], lang)}`).join(' · ')
}

export const MONTHS = {
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
}

export const DAYS = {
  fr: ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ar: ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'],
}

export const DAYS_LONG = {
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
}

export function formatDate(iso, lang = 'fr', opts = {}) {
  if (!iso) return ''
  const d = parseISO(iso)
  const day = d.getDate()
  const months = MONTHS[lang] || MONTHS.fr
  const daysLong = DAYS_LONG[lang] || DAYS_LONG.fr
  const month = months[d.getMonth()]
  const year = d.getFullYear()
  if (opts.weekday) {
    const wd = daysLong[d.getDay()]
    return `${wd} ${day} ${month} ${year}`
  }
  if (opts.short) {
    if (lang === 'ar') return `${day} ${month}`
    if (lang === 'en') return `${month.slice(0, 3)} ${day}`
    return `${day} ${month.slice(0, 3)}.`
  }
  if (lang === 'en') return `${month} ${day}, ${year}`
  return lang === 'ar' ? `${day} ${month} ${year}` : `${String(day).padStart(2, '0')} ${month} ${year}`
}

export function formatDayHead(iso, lang = 'fr') {
  const d = parseISO(iso)
  const days = DAYS[lang] || DAYS.fr
  const months = MONTHS[lang] || MONTHS.fr
  return { wd: days[d.getDay()], num: d.getDate(), month: months[d.getMonth()] }
}

export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd
}

export const ACTIVE_STATUSES = ['option', 'confirmed', 'checked_in']

export function isRoomFree(reservations, roomId, checkIn, checkOut, exceptId) {
  return !reservations.some(
    (r) =>
      r.roomId === roomId &&
      r.id !== exceptId &&
      ACTIVE_STATUSES.includes(r.status) &&
      overlaps(r.checkIn, r.checkOut, checkIn, checkOut),
  )
}

export function coveringTonight(reservations, today) {
  return reservations.filter(
    (r) => ACTIVE_STATUSES.includes(r.status) && r.checkIn <= today && r.checkOut > today,
  )
}

export function monthBounds(iso) {
  const [y, m] = (iso || todayISO()).split('-').map(Number)
  const from = `${y}-${String(m).padStart(2, '0')}-01`
  const last = new Date(y, m, 0).getDate()
  const to = `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`
  return { from, to, y, m }
}

export function inDateRange(iso, from, to) {
  return Boolean(iso) && iso >= from && iso <= to
}

export function cashOpening(state, date) {
  const map = state.cashOpenings || {}
  if (map[date] != null && map[date] !== '') return Number(map[date]) || 0
  const prev = (state.dayCloses || [])
    .filter((c) => c.date < date && !c.reopened)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]
  return Number(prev?.counted ?? prev?.balance) || 0
}

export function weekBounds(iso) {
  const raw = iso || todayISO()
  const d = new Date(`${raw}T12:00:00`)
  const day = d.getDay()
  const diff = (day + 6) % 7
  const fromD = new Date(d)
  fromD.setDate(d.getDate() - diff)
  const toD = new Date(fromD)
  toD.setDate(fromD.getDate() + 6)
  const fmt = (x) => {
    const y = x.getFullYear()
    const m = String(x.getMonth() + 1).padStart(2, '0')
    const dd = String(x.getDate()).padStart(2, '0')
    return `${y}-${m}-${dd}`
  }
  return { from: fmt(fromD), to: fmt(toD) }
}

function chargeIsFb(c) {
  return c?.group === 'fb'
}

export function cashReport(state, from, to) {
  const payments = []
  for (const r of state.reservations || []) {
    for (const p of r.payments || []) {
      if (inDateRange(p.date, from, to)) {
        payments.push({
          id: p.id,
          date: p.date,
          type: 'in',
          kind: 'payment',
          method: p.method || 'cash',
          amount: Number(p.amount) || 0,
          resId: r.id,
          guestId: r.guestId,
          roomId: r.roomId,
          userId: p.userId || '',
          userName: p.userName || p.by || '',
          source: 'folio',
        })
      }
    }
  }
  for (const tk of state.restaurantTickets || []) {
    if (tk.status === 'cancelled' || tk.status === 'room') continue
    for (const p of tk.payments || []) {
      if (inDateRange(p.date, from, to)) {
        payments.push({
          id: p.id,
          date: p.date,
          type: 'in',
          kind: 'payment',
          method: p.method || 'cash',
          amount: Number(p.amount) || 0,
          ticketId: tk.id,
          userId: p.userId || tk.userId || '',
          userName: p.userName || tk.userName || '',
          source: 'restaurant',
        })
      }
    }
  }
  const moves = (state.cashMoves || []).filter((m) => inDateRange(m.date, from, to))
  const paid = payments.reduce((s, p) => s + p.amount, 0)
  const inMan = moves.filter((m) => m.type === 'in').reduce((s, m) => s + (Number(m.amount) || 0), 0)
  const expenses = moves.filter((m) => m.type === 'out').reduce((s, m) => s + (Number(m.amount) || 0), 0)
  let caStay = 0
  let caFb = 0
  let caOther = 0
  for (const r of state.reservations || []) {
    if (r.status !== 'checked_in' && r.status !== 'checked_out') continue
    if (isValidISODate(r.checkIn) && isValidISODate(r.checkOut)) {
      let d = r.checkIn
      let guard = 0
      while (d && d < r.checkOut && guard < 400) {
        if (inDateRange(d, from, to)) caStay += rateOnNight(r, d)
        d = addDays(d, 1)
        guard += 1
      }
    }
    for (const c of r.charges || []) {
      if (!inDateRange(c.date, from, to)) continue
      const amt = Number(c.amount) * (Number(c.qty) || 1)
      if (chargeIsFb(c)) caFb += amt
      else caOther += amt
    }
  }
  let caTickets = 0
  for (const tk of state.restaurantTickets || []) {
    if (tk.status === 'cancelled' || tk.status === 'room') continue
    if (!inDateRange(tk.date, from, to)) continue
    caTickets += (tk.lines || []).reduce((s, l) => s + Number(l.amount) * (Number(l.qty) || 1), 0)
  }
  const caRestaurant = caFb + caTickets
  const caExtras = caFb + caOther
  const caNights = caStay
  const byMethod = { cash: 0, card: 0, other: 0, transfer: 0, cheque: 0 }
  for (const p of payments) {
    const k = byMethod[p.method] != null ? p.method : 'other'
    byMethod[k] += p.amount
  }
  for (const m of moves.filter((x) => x.type === 'in')) {
    const k = byMethod[m.method] != null ? m.method : 'other'
    byMethod[k] += Number(m.amount) || 0
  }
  const opening = from === to ? cashOpening(state, from) : 0
  const entries = paid + inMan
  const balance = entries - expenses
  const inCash = payments.filter((p) => (p.method || 'cash') === 'cash').reduce((s, p) => s + p.amount, 0)
    + moves.filter((m) => m.type === 'in' && (m.method || 'cash') === 'cash').reduce((s, m) => s + (Number(m.amount) || 0), 0)
  const outCash = moves.filter((m) => m.type === 'out' && (m.method || 'cash') === 'cash').reduce((s, m) => s + (Number(m.amount) || 0), 0)
  const theoretical = opening + inCash - outCash
  const isFixed = (m) => m.nature === 'fixed' || (!m.nature && (m.cat === 'salary' || m.cat === 'util'))
  const expFixed = moves.filter((m) => m.type === 'out' && isFixed(m)).reduce((s, m) => s + (Number(m.amount) || 0), 0)
  const expVar = Math.max(0, expenses - expFixed)
  const ca = caStay + caRestaurant + caOther
  return {
    from,
    to,
    payments,
    moves,
    paid,
    inMan,
    entries,
    expenses,
    expFixed,
    expVar,
    balance,
    opening,
    theoretical,
    caNights,
    caExtras,
    caStay,
    caRestaurant,
    caOther,
    ca,
    profit: ca - expenses,
    cashProfit: entries - expenses,
    byMethod,
  }
}

export function unpaidList(state) {
  const rows = []
  for (const r of state.reservations || []) {
    if (r.status === 'cancelled') continue
    const fo = folio(r, state.settings || {})
    if (fo.due > 0.5) {
      rows.push({
        kind: 'stay',
        id: r.id,
        resId: r.id,
        guestId: r.guestId,
        roomId: r.roomId,
        date: r.checkOut || r.checkIn,
        due: fo.due,
        gross: fo.gross,
        paid: fo.paid,
      })
    }
  }
  for (const tk of state.restaurantTickets || []) {
    if (tk.status === 'cancelled' || tk.status === 'room') continue
    const gross = (tk.lines || []).reduce((s, l) => s + Number(l.amount) * (Number(l.qty) || 1), 0)
    const paid = (tk.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0)
    const due = gross - paid
    if (due > 0.5) {
      rows.push({
        kind: 'restaurant',
        id: tk.id,
        date: tk.date,
        due,
        gross,
        paid,
        table: tk.tableNo || tk.tableId,
      })
    }
  }
  return rows.sort((a, b) => b.due - a.due)
}

export function financeSummary(state, from, to) {
  const cash = cashReport(state, from, to)
  const guestRooms = (state.rooms || []).filter(isGuestRoom)
  const sellable = Math.max(1, guestRooms.filter((r) => r.condition !== 'ooo').length || guestRooms.length || 1)
  let days = 0
  let roomNights = 0
  let d = from
  while (d && to && d <= to) {
    days += 1
    for (const r of state.reservations || []) {
      if (r.status !== 'checked_in' && r.status !== 'checked_out') continue
      const rm = (state.rooms || []).find((x) => x.id === r.roomId)
      if (!isGuestRoom(rm)) continue
      if (r.checkIn <= d && d < r.checkOut) roomNights += 1
    }
    d = addDays(d, 1)
    if (days > 370) break
  }
  const unpaid = unpaidList(state)
  const expByCat = {}
  for (const m of cash.moves.filter((x) => x.type === 'out')) {
    const k = m.cat || 'other'
    expByCat[k] = (expByCat[k] || 0) + (Number(m.amount) || 0)
  }
  return {
    ...cash,
    days,
    sellable,
    roomNights,
    occRate: days && sellable ? roomNights / (days * sellable) : 0,
    adr: roomNights ? cash.caStay / roomNights : 0,
    unpaid,
    unpaidTotal: unpaid.reduce((s, x) => s + x.due, 0),
    netEstimated: cash.ca - cash.expenses,
    profit: cash.ca - cash.expenses,
    expByCat,
  }
}

export function yearBounds(iso) {
  const y = (iso || todayISO()).slice(0, 4)
  return { from: `${y}-01-01`, to: `${y}-12-31` }
}

export function periodStats(state, from, to) {
  const guestRooms = (state.rooms || []).filter(isGuestRoom)
  const sellable = Math.max(1, guestRooms.filter((r) => r.condition !== 'ooo').length || guestRooms.length)
  let roomNights = 0
  let paxNights = 0
  const guestIds = new Set()
  let days = 0
  let d = from
  while (d && to && d <= to) {
    days += 1
    const cov = coveringTonight(state.reservations || [], d).filter((r) => {
      const rm = (state.rooms || []).find((x) => x.id === r.roomId)
      return isGuestRoom(rm)
    })
    roomNights += cov.length
    for (const r of cov) {
      if (r.guestId) guestIds.add(r.guestId)
      paxNights += (Number(r.adults) || 1) + (Number(r.children) || 0)
    }
    d = addDays(d, 1)
    if (days > 370) break
  }
  const cash = cashReport(state, from, to)
  const arrivals = (state.reservations || []).filter(
    (r) => r.checkIn >= from && r.checkIn <= to && r.status !== 'cancelled' && r.status !== 'no_show',
  ).length
  return {
    from,
    to,
    days,
    sellable,
    roomNights,
    paxNights,
    guests: guestIds.size,
    arrivals,
    occRate: days && sellable ? roomNights / (days * sellable) : 0,
    ca: cash.ca,
    paid: cash.paid,
    extras: cash.caExtras,
  }
}

export function earlyLateFees(res, settings = {}) {
  const rate = Number(res.rate) || 0
  const half = Math.round(rate / 2)
  const earlySet = Number(settings.earlyCheckInFee)
  const lateSet = Number(settings.lateCheckOutFee)
  const early = res.earlyCheckIn ? (earlySet > 0 ? earlySet : half) : 0
  const late = res.lateCheckOut ? (lateSet > 0 ? lateSet : half) : 0
  return { early, late }
}

export function billedParty(res, state = {}) {
  const guest = (state.guests || []).find((g) => g.id === res?.guestId)
  const group = (state.groups || []).find((g) => g.id === res?.groupId)
  const company = (state.companies || []).find((c) => c.id === res?.companyId || c.id === group?.companyId)
  return {
    guest,
    group,
    companyObj: company || null,
    company: company?.name || group?.company || guest?.company || '',
    nif: company?.nif || group?.nif || guest?.nif || '',
    nis: company?.nis || group?.nis || guest?.nis || '',
    ai: company?.ai || group?.ai || guest?.ai || '',
    rc: company?.rc || group?.rc || guest?.rc || '',
    address: company?.address || group?.address || guest?.companyAddress || '',
    name: group?.name || company?.name || '',
  }
}

export function breakfastList(state, nightDate) {
  const covering = (state.reservations || []).filter((r) => (
    r.checkIn && r.checkOut
    && r.checkIn <= nightDate && r.checkOut > nightDate
    && r.status !== 'cancelled' && r.status !== 'no_show' && r.status !== 'option'
  ))
  const rows = []
  let adults = 0
  let children = 0
  for (const r of covering) {
    if (r.mealPlan === 'ro') continue
    const ad = Number(r.adults) || 1
    const ch = Number(r.children) || 0
    adults += ad
    children += ch
    rows.push({
      res: r,
      adults: ad,
      children: ch,
      mealPlan: r.mealPlan || 'bb',
      guest: (state.guests || []).find((g) => g.id === r.guestId),
      room: (state.rooms || []).find((x) => x.id === r.roomId),
    })
  }
  return { rows, adults, children, total: adults + children, nightDate }
}

export function folio(res, settings = {}) {
  const dates = nightList(res.checkIn, res.checkOut)
  const n = dates.length || nights(res.checkIn, res.checkOut)
  const mealRates = settings.mealRates || {}
  const room = dates.length
    ? dates.reduce((s, d) => s + rateOnNight(res, d), 0)
    : n * (Number(res.rate) || 0)
  const mealRate = mealRates[res.mealPlan] || 0
  const meal = n * (Number(res.adults) || 1) * mealRate
  const extras = (res.charges || []).reduce((s, c) => s + Number(c.amount) * (Number(c.qty) || 1), 0)
  const { early, late } = earlyLateFees(res, settings)
  const subtotal = room + meal + extras + early + late
  const discPct = Math.max(0, Number(res.discountPercent) || 0)
  const discAmt = Math.max(0, Number(res.discountAmount) || 0)
  const discount = Math.min(subtotal, Math.round(subtotal * discPct / 100) + discAmt)
  const afterDisc = Math.max(0, subtotal - discount)
  const opts = taxOpts(settings, res)
  const pax = (Number(res.adults) || 1) + (Number(res.children) || 0)
  const stayWanted = opts.stayTax * n * pax
  const chargesList = Array.isArray(res.charges) ? res.charges : []
  const hasCustomChargeVat = chargesList.some((c) => {
    if (c.vatRate === undefined || c.vatRate === null || c.vatRate === '') return false
    const rate = Number(c.vatRate)
    return Number.isFinite(rate) && rate >= 0 && rate <= 100 && rate !== opts.taxRate
  })

  let ht = 0
  let tva = 0
  let ttc = 0
  let stay = 0
  let vatBreakdown = []

  if (!hasCustomChargeVat) {
    const split = splitInclusive(afterDisc, opts.taxRate, stayWanted, opts.taxIncluded)
    ht = split.ht
    tva = split.tva
    ttc = split.ttc
    stay = split.stay
    if (ht > 0 || tva > 0) {
      vatBreakdown = [{ rate: opts.taxRate, ht, tva, ttc: ht + tva }]
    }
  } else {
    const rawLines = []
    if (room > 0) rawLines.push({ amount: room, vatRate: opts.taxRate, carriesStayTax: true })
    if (meal > 0) rawLines.push({ amount: meal, vatRate: opts.taxRate, carriesStayTax: false })
    if (early > 0) rawLines.push({ amount: early, vatRate: opts.taxRate, carriesStayTax: false })
    if (late > 0) rawLines.push({ amount: late, vatRate: opts.taxRate, carriesStayTax: false })
    for (const c of chargesList) {
      const amt = Math.max(0, Math.round((Number(c.amount) || 0) * (Number(c.qty) || 1)))
      if (amt <= 0) continue
      const rVal = (c.vatRate !== undefined && c.vatRate !== null && c.vatRate !== '' && Number.isFinite(Number(c.vatRate)))
        ? Math.max(0, Math.min(100, Number(c.vatRate)))
        : opts.taxRate
      rawLines.push({ amount: amt, vatRate: rVal, carriesStayTax: false })
    }
    let remDisc = discount
    for (let i = 0; i < rawLines.length && remDisc > 0; i += 1) {
      const cut = Math.min(rawLines[i].amount, remDisc)
      rawLines[i].amount -= cut
      remDisc -= cut
    }
    let remStay = Math.max(0, Math.round(stayWanted))
    const byRate = new Map()
    for (const line of rawLines) {
      if (line.amount <= 0) continue
      let lineStay = 0
      let taxable = line.amount
      if (opts.taxIncluded && line.carriesStayTax && remStay > 0) {
        lineStay = Math.min(remStay, line.amount)
        remStay -= lineStay
        taxable = line.amount - lineStay
      }
      const sp = splitVat(taxable, line.vatRate, opts.taxIncluded)
      ht += sp.ht
      tva += sp.tva
      stay += lineStay
      ttc += sp.ttc + lineStay
      const prev = byRate.get(line.vatRate) || { rate: line.vatRate, ht: 0, tva: 0, ttc: 0 }
      prev.ht += sp.ht
      prev.tva += sp.tva
      prev.ttc += sp.ttc
      byRate.set(line.vatRate, prev)
    }
    if (remStay > 0) {
      if (opts.taxIncluded) {
        stay += Math.min(remStay, ht + tva)
      } else {
        stay += remStay
        ttc += remStay
      }
    }
    vatBreakdown = [...byRate.values()].sort((a, b) => a.rate - b.rate)
  }

  const gross = ttc
  const paid = (res.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0)
  const nightsPaid = Math.min(n, (res.payments || []).reduce((s, p) => s + Math.max(0, Number(p.nights) || 0), 0))
  const duty = stampDuty(res, settings, gross)
  return {
    n,
    room,
    meal,
    extras,
    early,
    late,
    subtotal,
    discount,
    discPct,
    discAmt,
    ht,
    tva,
    vatBreakdown,
    ttc,
    stay,
    pax,
    gross,
    paid,
    stamp: duty.amount,
    stampMode: duty.mode,
    stampRate: duty.rate,
    stampAmt: duty.amt,
    stampEnabled: duty.enabled,
    stampIfCash: duty.ifCash,
    due: gross + duty.amount - paid,
    nightsPaid,
    nightsDue: Math.max(0, n - nightsPaid),
    avgNight: n ? Math.round(room / n) : Number(res.rate) || 0,
    taxRate: opts.taxRate,
    stayTax: opts.stayTax,
    taxIncluded: opts.taxIncluded,
  }
}

export function splitVat(amount, taxRate, included = true) {
  const ttcOrHt = Math.max(0, Math.round(Number(amount) || 0))
  const rate = Number(taxRate) || 0
  if (rate <= 0) return { ht: ttcOrHt, tva: 0, ttc: ttcOrHt }
  if (included) {
    const ht = Math.round(ttcOrHt / (1 + rate / 100))
    const tva = ttcOrHt - ht
    return { ht, tva, ttc: ttcOrHt }
  }
  const tva = Math.round(ttcOrHt * rate / 100)
  return { ht: ttcOrHt, tva, ttc: ttcOrHt + tva }
}

/** TTC tout compris : extraire HT + TVA + taxe de séjour. Rien n’est ajouté. */
export function splitInclusive(amount, taxRate, stayAmt, included = true) {
  const total = Math.max(0, Math.round(Number(amount) || 0))
  const stayWanted = Math.max(0, Math.round(Number(stayAmt) || 0))
  if (included) {
    const stay = Math.min(stayWanted, total)
    const vatBase = total - stay
    const split = splitVat(vatBase, taxRate, true)
    return { ht: split.ht, tva: split.tva, stay, ttc: total }
  }
  const split = splitVat(total, taxRate, false)
  return { ht: split.ht, tva: split.tva, stay: stayWanted, ttc: split.ttc + stayWanted }
}

export function taxOpts(settings = {}, res = {}) {
  const hotelVat = settings.taxEnabled !== false
  const hotelStay = settings.stayTaxEnabled !== false
  const taxRate = hotelVat && !res.noVat ? Number(settings.taxRate) || 0 : 0
  const stayTax = hotelStay && !res.noStayTax ? Number(settings.stayTax) || 0 : 0
  return {
    taxRate,
    stayTax,
    taxIncluded: settings.taxIncluded !== false,
    hotelVat,
    hotelStay,
  }
}

export function taxPeriodReport(state, from, to) {
  const settings = state.settings || {}
  const mealRates = settings.mealRates || {}
  const rows = []
  for (const r of state.reservations || []) {
    if (r.status === 'cancelled' || r.status === 'no_show') continue
    if (!isValidISODate(r.checkIn) || !isValidISODate(r.checkOut)) continue
    if (r.checkOut <= from || r.checkIn > to) continue
    let nIn = 0
    let room = 0
    let d = r.checkIn
    let guard = 0
    while (d && d < r.checkOut && guard < 400) {
      if (d >= from && d <= to) {
        nIn += 1
        room += rateOnNight(r, d)
      }
      d = addDays(d, 1)
      guard += 1
    }
    if (!nIn) continue
    const n = nights(r.checkIn, r.checkOut)
    const mealRate = mealRates[r.mealPlan] || 0
    const meal = nIn * (Number(r.adults) || 1) * mealRate
    let extras = 0
    for (const c of r.charges || []) {
      if (c.date >= from && c.date <= to) extras += Number(c.amount) * (Number(c.qty) || 1)
    }
    const fo = folio(r, settings)
    const disc = n ? Math.round((fo.discount || 0) * nIn / n) : 0
    const ttcPart = Math.max(0, room + meal + extras - disc)
    const opts = taxOpts(settings, r)
    const pax = (Number(r.adults) || 1) + (Number(r.children) || 0)
    const stayWanted = opts.stayTax * pax * nIn
    const split = splitInclusive(ttcPart, opts.taxRate, stayWanted, opts.taxIncluded)
    const ht = split.ht
    const tva = split.tva
    const stay = split.stay
    rows.push({
      res: r,
      nIn,
      pax,
      room,
      meal,
      extras,
      discount: disc,
      ht,
      tva,
      stay,
      gross: split.ttc,
    })
  }
  const tot = rows.reduce((a, x) => ({
    nIn: a.nIn + x.nIn,
    paxNights: a.paxNights + x.pax * x.nIn,
    ht: a.ht + x.ht,
    tva: a.tva + x.tva,
    stay: a.stay + x.stay,
    extras: a.extras + x.extras,
    discount: a.discount + x.discount,
    gross: a.gross + x.gross,
  }), { nIn: 0, paxNights: 0, ht: 0, tva: 0, stay: 0, extras: 0, discount: 0, gross: 0 })
  const hotel = taxOpts(settings, {})
  return { rows, tot, taxRate: hotel.taxRate, stayTax: hotel.stayTax, taxIncluded: hotel.taxIncluded }
}

export function suggestedRate(type, adults, room) {
  if (room?.nightlyRate) return room.nightlyRate
  if (!type) return 0
  if (type.singleRate && Number(adults) === 1) return type.singleRate
  return type.baseRate
}

export function nightRate(type, adults, room, iso, settings = {}) {
  if (room?.nightlyRate) return Number(room.nightlyRate) || 0
  if (!type) return 0
  const high = isHighSeason(iso, settings)
  const we = isWeekendDZ(iso)
  if (high && Number(type.seasonRate) > 0) return Number(type.seasonRate)
  if (we && Number(type.weekendRate) > 0) return Number(type.weekendRate)
  let base = Number(suggestedRate(type, adults, room)) || 0
  const periods = Array.isArray(settings.ratePeriods) ? settings.ratePeriods : []
  const roomTypeId = room?.typeId || type?.id || ''
  const matchingSpecific = periods.filter((p) => p.roomTypeId && p.roomTypeId === roomTypeId && iso >= p.from && iso <= p.to)
  const matchingGeneral = periods.filter((p) => !p.roomTypeId && iso >= p.from && iso <= p.to)
  const matchedPeriod = matchingSpecific.length
    ? matchingSpecific.sort((a, b) => Number(b.pct) - Number(a.pct))[0]
    : matchingGeneral.length
      ? matchingGeneral.sort((a, b) => Number(b.pct) - Number(a.pct))[0]
      : null
  if (matchedPeriod && Number.isFinite(Number(matchedPeriod.pct)) && Number(matchedPeriod.pct) !== 0) {
    base = Math.max(0, Math.round(base * (1 + Number(matchedPeriod.pct) / 100)))
  } else if (high && Number(settings.seasonPct) > 0) {
    base = Math.round(base * (1 + Number(settings.seasonPct) / 100))
  }
  if (we && Number(settings.weekendPct) > 0) base = Math.round(base * (1 + Number(settings.weekendPct) / 100))
  return base
}

export function quoteStay(type, adults, room, checkIn, checkOut, settings = {}) {
  if (!checkIn) return { sum: 0, n: 0, avg: 0, weekendN: 0, seasonN: 0 }
  const end = checkOut && checkOut > checkIn ? checkOut : addDays(checkIn, 1)
  let sum = 0
  let n = 0
  let weekendN = 0
  let seasonN = 0
  let d = checkIn
  while (d < end) {
    sum += nightRate(type, adults, room, d, settings)
    n += 1
    if (isWeekendDZ(d)) weekendN += 1
    if (isHighSeason(d, settings)) seasonN += 1
    d = addDays(d, 1)
    if (n > 400) break
  }
  return { sum, n, avg: n ? Math.round(sum / n) : 0, weekendN, seasonN }
}

export function isGuestRoom(room) {
  return room && room.typeId !== 'staff' && room.typeId !== 'depot'
}

export function computeStats(state, today) {
  const { rooms, reservations } = state
  const guestRooms = rooms.filter(isGuestRoom)
  const oooRooms = guestRooms.filter((r) => r.condition === 'ooo')
  const dirtyRooms = guestRooms.filter((r) => r.condition === 'dirty')
  const cleaningNow = guestRooms.filter((r) => r.condition === 'cleaning')
  const covering = coveringTonight(reservations, today).filter((r) => {
    const rm = rooms.find((x) => x.id === r.roomId)
    return isGuestRoom(rm)
  })
  const occupiedRes = covering.filter((r) => r.status === 'checked_in')
  const reservedRes = covering.filter((r) => r.status === 'option' || r.status === 'confirmed')
  const occupiedIds = new Set(occupiedRes.map((r) => r.roomId))
  const reservedIds = new Set(reservedRes.map((r) => r.roomId))
  const sellable = guestRooms.length - oooRooms.length
  const occ = occupiedRes.length
  const reserved = reservedRes.length
  const arrivals = reservations.filter(
    (r) => r.checkIn === today && ['option', 'confirmed'].includes(r.status),
  )
  const arrivalsDone = reservations.filter((r) => r.checkIn === today && r.status === 'checked_in')
  const departures = reservations.filter((r) => r.checkOut === today && r.status === 'checked_in')
  const departuresDone = reservations.filter((r) => r.checkOut === today && r.status === 'checked_out')
  const inHouse = reservations.filter((r) => r.status === 'checked_in')
  const paymentsToday = reservations.flatMap((r) =>
    (r.payments || []).filter((p) => p.date === today).map((p) => p.amount),
  )
  const revenue = paymentsToday.reduce((s, a) => s + Number(a), 0)
  const nightValue = occupiedRes.reduce((s, r) => s + rateOnNight(r, today), 0)
  const extrasToday = reservations
    .filter((r) => r.status === 'checked_in' || r.status === 'checked_out')
    .flatMap((r) => r.charges || [])
    .reduce((s, c) => (
      c.date === today ? s + Number(c.amount) * (Number(c.qty) || 1) : s
    ), 0)
  const ca = nightValue + extrasToday
  const available = guestRooms.filter((r) => (
    r.condition !== 'ooo'
    && r.condition !== 'dirty'
    && r.condition !== 'cleaning'
    && !occupiedIds.has(r.id)
    && !reservedIds.has(r.id)
  )).length
  const cleaning = guestRooms.filter((r) =>
    (r.condition === 'dirty' || r.condition === 'cleaning')
    && !occupiedIds.has(r.id)
    && !reservedIds.has(r.id),
  ).length
  return {
    total: rooms.length,
    sellable,
    occ,
    reserved,
    occRate: sellable ? (occ + reserved) / sellable : 0,
    available,
    ooo: oooRooms.length,
    dirty: cleaning,
    cleaning,
    dirtyOnly: dirtyRooms.length,
    cleaningOnly: cleaningNow.length,
    arrivals,
    arrivalsDone,
    departures,
    departuresDone,
    inHouse,
    paxInHouse: inHouse.reduce((s, r) => s + (Number(r.adults) || 1) + (Number(r.children) || 0), 0),
    revenue,
    ca,
    nightValue,
  }
}

function hmToMin(s) {
  const [h, m] = String(s || '').split(':').map(Number)
  return (Number(h) || 0) * 60 + (Number(m) || 0)
}

export function hotelNotifs(state, now = Date.now()) {
  const today = state.today
  const reservations = state.reservations || []
  const guests = state.guests || []
  const rooms = state.rooms || []
  const guestOf = (r) => guests.find((g) => g.id === r.guestId)
  const roomOf = (r) => rooms.find((x) => x.id === r.roomId)
  const who = (r) => {
    const n = guestName(guestOf(r))
    const rm = roomOf(r)?.number || ''
    return { guest: n && n !== '—' ? n : (rm ? `#${rm}` : '—'), room: rm || '—' }
  }

  const live = reservations.filter((r) => r.status !== 'cancelled' && r.status !== 'no_show')
  const arrivals = live.filter((r) => r.checkIn === today && (r.status === 'option' || r.status === 'confirmed'))
  const inToday = live.filter((r) => r.checkIn === today && r.status === 'checked_in')
  const departures = live.filter((r) => r.checkOut === today && r.status === 'checked_in')
  const newRes = live.filter((r) => String(r.createdAt || '').slice(0, 10) === today)
  const options = live.filter((r) => r.status === 'option' && r.checkIn <= addDays(today, 2))
  const late = live.filter((r) => r.status === 'checked_in' && r.checkOut < today)
  const unpaidOut = departures.filter((r) => folio(r, state.settings).due > 0)
  const dirty = rooms.filter((r) => isGuestRoom(r) && (r.condition === 'dirty' || r.condition === 'cleaning'))
  const policeGap = [...arrivals, ...inToday].filter((r) => stayOccupants(r, guestOf(r)).some((p) => !occupantComplete(p)))
  const seenF = new Set()
  const foreigners = [...arrivals, ...inToday].filter((r) => {
    if (seenF.has(r.id)) return false
    seenF.add(r.id)
    return stayOccupants(r, guestOf(r)).some(isForeignGuest)
  })
  const openTickets = (state.restaurantTickets || []).filter((tk) => tk.status === 'open')
  const yest = addDays(today, -1)
  const yestBusy = live.some((r) => (
    (r.checkIn <= yest && r.checkOut > yest && (r.status === 'checked_in' || r.status === 'checked_out'))
    || (r.payments || []).some((p) => p.date === yest)
  ))
    || (state.cashMoves || []).some((m) => m.date === yest)
    || (state.restaurantTickets || []).some((tk) => tk.date === yest)
  const dayOpen = yestBusy && !isDayClosed(state, yest)

  const clock = new Date(now)
  const nowMin = clock.getHours() * 60 + clock.getMinutes()
  const wakes = live.filter((r) => {
    if (r.status !== 'checked_in' || !r.wakeUp) return false
    if (!(r.checkIn <= today && r.checkOut > today)) return false
    const w = hmToMin(r.wakeUp)
    return nowMin >= w && nowMin <= w + 120
  })

  const out = []
  const add = (row) => { out.push(row) }
  const one = (id, level, titleKey, r, page, extra = {}) => {
    const x = who(r)
    add({
      id,
      level,
      n: 1,
      titleKey,
      vars: { ...x, ...extra },
      sub: x.room !== '—' ? x.room : '',
      page,
      resId: r.id,
    })
  }

  for (const r of late) one(`late-${r.id}`, 'bad', 'notifOneLate', r, 'front')
  for (const r of unpaidOut) one(`unpaid-${r.id}`, 'bad', 'notifOneUnpaid', r, 'billing')
  for (const r of wakes) one(`wake-${r.id}-${today}-${r.wakeUp}`, 'warn', 'notifOneWake', r, 'front', { time: r.wakeUp })
  for (const r of arrivals) one(`arr-${r.id}`, 'info', 'notifOneArrival', r, 'front')
  for (const r of departures) one(`dep-${r.id}`, 'warn', 'notifOneDepart', r, 'front')
  for (const r of newRes) {
    if (arrivals.some((a) => a.id === r.id) || departures.some((a) => a.id === r.id)) continue
    one(`new-${r.id}`, 'info', 'notifOneRes', r, 'reservations')
  }
  for (const r of options) {
    if (arrivals.some((a) => a.id === r.id)) continue
    one(`opt-${r.id}`, 'warn', 'notifOneOption', r, 'reservations')
  }
  for (const r of policeGap) one(`pol-${r.id}`, 'warn', 'notifOnePolice', r, 'front')
  for (const r of foreigners) one(`for-${r.id}`, 'info', 'notifOneForeign', r, 'front')
  for (const rm of dirty) {
    add({
      id: `dirty-${rm.id}`,
      level: 'warn',
      n: 1,
      titleKey: 'notifOneDirty',
      vars: { room: rm.number },
      sub: rm.number,
      page: 'rooms',
    })
  }
  if (openTickets.length) {
    add({
      id: 'resto',
      level: 'info',
      n: openTickets.length,
      titleKey: 'notifResto',
      vars: { n: openTickets.length },
      sub: '',
      page: 'restaurant',
    })
  }
  if (dayOpen) {
    add({
      id: `day-${yest}`,
      level: 'warn',
      n: 1,
      titleKey: 'notifDayOpen',
      vars: { n: 1 },
      sub: yest,
      page: 'cash',
    })
  }
  if (inToday.length) {
    add({
      id: `in-${today}-${inToday.length}`,
      level: 'info',
      n: inToday.length,
      titleKey: 'notifCheckedIn',
      vars: { n: inToday.length },
      sub: inToday.slice(0, 3).map((r) => who(r).guest).join(' · '),
      page: 'front',
    })
  }
  const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000)
  const compAlerts = (state.complianceDocs || []).filter((d) => {
    if (!d || (!d.refNumber && !d.issueDate) || !isValidISODate(d.expiryDate)) return false
    return dayDiff(today, d.expiryDate) <= 30
  })
  if (compAlerts.length) {
    const hasExpired = compAlerts.some((d) => dayDiff(today, d.expiryDate) < 0)
    add({
      id: `comp-19158-${compAlerts.length}`,
      level: hasExpired ? 'bad' : 'warn',
      n: compAlerts.length,
      titleKey: 'notifComplianceAlert',
      vars: { n: compAlerts.length },
      sub: compAlerts.slice(0, 2).map((d) => d.code).join(' · '),
      page: 'reports',
    })
  }
  const lowStock = (state.stockItems || []).filter((i) => i && Number(i.minQty) > 0 && Number(i.qty) <= Number(i.minQty))
  if (lowStock.length) {
    add({
      id: `stock-low-${lowStock.length}`,
      level: 'warn',
      n: lowStock.length,
      titleKey: 'notifLowStock',
      vars: { n: lowStock.length },
      sub: lowStock.slice(0, 3).map((i) => i.name).join(' · '),
      page: 'restaurant',
    })
  }
  const openOta = (state.otaConflicts || []).filter((c) => c && c.status !== 'resolved')
  if (openOta.length) {
    add({
      id: `ota-conflict-${openOta.length}`,
      level: 'bad',
      n: openOta.length,
      titleKey: 'notifOtaConflict',
      vars: { n: openOta.length },
      sub: openOta.slice(0, 2).map((c) => c.roomNumber || c.roomId).join(' · '),
      page: 'settings',
    })
  }
  const pendingSatim = (state.satimOrders || []).filter((o) => o && o.status === 'pending')
  if (pendingSatim.length) {
    add({
      id: `satim-pending-${pendingSatim.length}`,
      level: 'info',
      n: pendingSatim.length,
      titleKey: 'notifSatimPending',
      vars: { n: pendingSatim.length },
      sub: pendingSatim.slice(0, 2).map((o) => o.orderNumber).join(' · '),
      page: 'settings',
    })
  }
  return out
}

export function guestName(g) {
  if (!g) return '—'
  return `${g.lastName || ''} ${g.firstName || ''}`.trim()
}

export function emptyOccupant() {
  return {
    lastName: '',
    firstName: '',
    fatherName: '',
    motherName: '',
    profession: '',
    gender: '',
    nationality: '',
    idType: 'cin',
    idNumber: '',
    idIssueDate: '',
    idIssuePlace: '',
    birthDate: '',
    birthPlace: '',
    address: '',
    phone: '',
    comingFrom: '',
    goingTo: '',
    enteredWithForeignPassport: false,
    entryDate: '',
    borderPost: '',
  }
}

export function occupantCount(res) {
  const n = Math.max(1, Number(res?.adults) || 1)
  return Math.min(6, n)
}

export function stayOccupants(res, guest) {
  const n = occupantCount(res)
  const raw = Array.isArray(res?.occupants) ? res.occupants : []
  const slots = []
  for (let i = 0; i < n; i++) {
    const o = { ...emptyOccupant(), ...(raw[i] || {}) }
    if (i === 0 && guest) {
      slots.push({
        ...o,
        lastName: o.lastName || guest.lastName || '',
        firstName: o.firstName || guest.firstName || '',
        fatherName: o.fatherName || guest.fatherName || '',
        motherName: o.motherName || guest.motherName || '',
        profession: o.profession || guest.profession || '',
        gender: o.gender || guest.gender || '',
        nationality: o.nationality || guest.nationality || '',
        idType: o.idType || guest.idType || 'cin',
        idNumber: o.idNumber || guest.idNumber || '',
        idIssueDate: o.idIssueDate || guest.idIssueDate || '',
        idIssuePlace: o.idIssuePlace || guest.idIssuePlace || '',
        birthDate: o.birthDate || guest.birthDate || '',
        birthPlace: o.birthPlace || guest.birthPlace || '',
        address: o.address || guest.address || '',
        phone: o.phone || guest.phone || '',
        comingFrom: o.comingFrom || guest.comingFrom || '',
        goingTo: o.goingTo || guest.goingTo || '',
        enteredWithForeignPassport: Boolean(o.enteredWithForeignPassport || guest.enteredWithForeignPassport),
        entryDate: o.entryDate || guest.entryDate || '',
        borderPost: o.borderPost || guest.borderPost || '',
      })
    } else {
      slots.push(o)
    }
  }
  return slots
}

export function occupantComplete(p) {
  return Boolean(p?.lastName && p?.idNumber && p?.nationality)
}

export function foreignOccupants(res, guest) {
  return stayOccupants(res, guest).filter(isForeignGuest)
}

export function wantsEtrangerFiche(p) {
  return isForeignGuest(p) && p?.etrangerFiche !== false
}

export function selectedForeignOccupants(res, guest) {
  return stayOccupants(res, guest).filter(wantsEtrangerFiche)
}

export function isForeignGuest(g) {
  if (!g) return false
  if (g.enteredWithForeignPassport) return true
  if (g.idType === 'passport') return true
  const n = String(g.nationality || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
  if (!n) return false
  const local = ['algerie', 'algerienne', 'algerien', 'algerian', 'dz', 'جزائر']
  return !local.some((x) => n.includes(x))
}

export function invoiceNumber(res, settings) {
  if (res?.invoiceNo) return res.invoiceNo
  const y = (res.checkOut || todayISO()).slice(0, 4)
  const num = String(res.id).replace(/\D/g, '').slice(-4) || '0001'
  return `${settings?.invoicePrefix || 'FAC'}-${y}-${pad(num, 4)}`
}

export function receiptNumber(res, settings) {
  const y = todayISO().slice(0, 4)
  const num = String(res.id).replace(/\D/g, '').slice(-4) || '0001'
  const nPay = (res.payments || []).length
  return `${settings.receiptPrefix || 'REC'}-${y}-${pad(num, 4)}${nPay ? `-${nPay}` : ''}`
}

export function formatTime(ts, lang = 'fr') {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const day = toISO(d)
  const today = todayISO()
  if (day === today) return hh + ':' + mm
  return `${formatDate(day, lang, { short: true })} ${hh}:${mm}`
}

export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

export function downloadText(filename, text, mime = 'text/html;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

export function roomTypeName(type, lang) {
  if (!type) return ''
  return lang === 'ar' ? type.nameAr : type.nameFr
}

export function roomBeds(room, lang) {
  if (!room) return ''
  return (lang === 'ar' ? room.bedsAr : room.bedsFr) || ''
}

export function roomExtra(room, lang) {
  if (!room) return ''
  return (lang === 'ar' ? room.extraAr : room.extraFr) || ''
}

export function roomCapacity(room, type) {
  return Number(room?.capacity) || Number(type?.capacity) || 2
}

export function safeLogoUrl(src) {
  const s = String(src || '').trim()
  if (!s) return ''
  if (/^\.\/logo\.png(\?v=[a-zA-Z0-9_-]+)?$/.test(s)) return s
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return s
  return ''
}

export function sanitizeSpreadsheetCell(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : ''
  const s = String(value ?? '')
  if (/^[\s]*[=+\-@\t\r]/.test(s)) return `'${s}`
  return s
}

export function csvCell(value, sep = ';') {
  const safe = sanitizeSpreadsheetCell(value)
  const s = String(safe)
  if (s.includes(sep) || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function hotelLogoSrc(settings) {
  return safeLogoUrl(settings?.logo) || './logo.png'
}

export function readHotelLogo(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('empty'))
    if (!String(file.type || '').startsWith('image/')) return reject(new Error('type'))
    if (file.size > 8 * 1024 * 1024) return reject(new Error('size'))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const max = 256
      const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1))
      const w = Math.max(1, Math.round((img.width || 1) * scale))
      const h = Math.max(1, Math.round((img.height || 1) * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, w, h)
      URL.revokeObjectURL(url)
      const keepAlpha = file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif'
      resolve(keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('read'))
    }
    img.src = url
  })
}
