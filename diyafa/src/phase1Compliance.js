/**
 * HELYS Phase 1 — Algerian Regulatory & Fiscal Compliance Pure Logic:
 * 1. Police Law 08-11: filiation, profession, ID delivery, binational foreign-passport trigger
 * 2. B2B Split Billing (Société vs Extras Client) + per-line VAT rates (9% / 19% / 0%)
 * 3. DTA Stay Purpose (Motif de séjour) taxonomy & labels
 * 4. Unified Daily "Main Courante Hôtelière" builder & CSV export
 */

import {
  billedParty,
  cashOpening,
  cashReport,
  csvCell,
  earlyLateFees,
  folio,
  guestName,
  isValidISODate,
  nightList,
  nights,
  rateOnNight,
  splitVat,
  stampDuty,
  taxOpts,
  todayISO,
} from './utils.js'

// ── 1. Stay Purposes for DTA Monthly Statistics ───────────────────────────
export const STAY_PURPOSES = [
  'tourism',
  'business',
  'family',
  'conference',
  'transit',
  'medical',
  'other',
]

const PURPOSE_LABELS = {
  tourism: { fr: 'Tourisme / Loisirs', en: 'Tourism / Leisure', ar: 'سياحة وترفيه' },
  business: { fr: 'Affaires / Mission', en: 'Business / Work', ar: 'أعمال ومهام' },
  family: { fr: 'Visite familiale', en: 'Family visit', ar: 'زيارة عائلية' },
  conference: { fr: 'Congrès / Séminaire', en: 'Conference / Seminar', ar: 'مؤتمر / ندوة' },
  transit: { fr: 'Transit / Étape', en: 'Transit / Stopover', ar: 'عبور / توقف' },
  medical: { fr: 'Santé / Cure', en: 'Medical / Wellness', ar: 'علاج / استشفاء' },
  other: { fr: 'Autre / Non précisé', en: 'Other / Unspecified', ar: 'أخرى / غير محدد' },
}

export function normalizeStayPurpose(val) {
  const s = String(val || '').trim().toLowerCase()
  return STAY_PURPOSES.includes(s) ? s : 'other'
}

export function stayPurposeLabel(purpose, lang = 'fr') {
  const key = normalizeStayPurpose(purpose)
  const l = lang === 'ar' ? 'ar' : lang === 'en' ? 'en' : 'fr'
  return PURPOSE_LABELS[key]?.[l] || PURPOSE_LABELS.other.fr
}

// ── 2. Per-Line VAT & Split Billing (Société vs Extras Client) ────────────
export const VAT_RATE_CHOICES = [0, 9, 19]

export function normalizeBillingSplit(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      enabled: false,
      companyCoversRoom: true,
      companyCoversMeal: true,
      companyCoversEarlyLate: false,
    }
  }
  return {
    enabled: Boolean(raw.enabled),
    companyCoversRoom: raw.companyCoversRoom !== false,
    companyCoversMeal: raw.companyCoversMeal !== false,
    companyCoversEarlyLate: Boolean(raw.companyCoversEarlyLate),
  }
}

export function chargeVatRate(charge, defaultRate) {
  if (charge && charge.vatRate !== undefined && charge.vatRate !== null && charge.vatRate !== '') {
    const n = Number(charge.vatRate)
    if (Number.isFinite(n) && n >= 0 && n <= 100) return n
  }
  return Number(defaultRate) || 0
}

/**
 * Computes exact multi-rate VAT breakdown while strictly isolating stay tax
 * outside ALL VAT bases (Algerian tax rule: stay tax is exempt from VAT).
 */
export function computeMultiVatTotals({ lines = [], stayWanted = 0, taxIncluded = true }) {
  const byRate = new Map()
  let remainingStay = Math.max(0, Math.round(Number(stayWanted) || 0))
  let totalHt = 0
  let totalTva = 0
  let totalTtc = 0
  let totalStay = 0

  for (const line of lines) {
    const amt = Math.max(0, Math.round(Number(line.amount) || 0))
    if (amt <= 0) continue
    const rate = Math.max(0, Number(line.vatRate) || 0)

    let lineStay = 0
    let taxable = amt
    if (taxIncluded && line.carriesStayTax && remainingStay > 0) {
      lineStay = Math.min(remainingStay, amt)
      remainingStay -= lineStay
      taxable = amt - lineStay
    }

    const sp = splitVat(taxable, rate, taxIncluded)
    totalHt += sp.ht
    totalTva += sp.tva
    totalStay += lineStay
    totalTtc += sp.ttc + lineStay

    const prev = byRate.get(rate) || { rate, ht: 0, tva: 0, ttc: 0 }
    prev.ht += sp.ht
    prev.tva += sp.tva
    prev.ttc += sp.ttc
    byRate.set(rate, prev)
  }

  // If stay tax is NOT tax-included (HT mode) or remained unallocated in TTC mode:
  if (remainingStay > 0) {
    if (taxIncluded) {
      // Edge case: stay tax exceeded room line, deduct from remaining gross if any
      const extraStay = Math.min(remainingStay, totalHt + totalTva)
      totalStay += extraStay
    } else {
      totalStay += remainingStay
      totalTtc += remainingStay
    }
  }

  const vatBreakdown = [...byRate.values()].sort((a, b) => a.rate - b.rate)
  return {
    ht: totalHt,
    tva: totalTva,
    stay: totalStay,
    ttc: totalTtc,
    vatBreakdown,
  }
}

/**
 * Builds independent Company Folio & Personal Guest Extras Folio for a stay.
 * Guarantees zero double-counting: every room/meal/earlyLate/charge line belongs
 * to exactly ONE target ('company' or 'guest').
 */
export function splitBillingSummary(res, settings = {}, state = {}) {
  const splitCfg = normalizeBillingSplit(res?.billingSplit)
  const opts = taxOpts(settings, res || {})
  const dates = nightList(res?.checkIn, res?.checkOut)
  const n = dates.length || nights(res?.checkIn, res?.checkOut)
  const pax = Math.max(1, (Number(res?.adults) || 1) + (Number(res?.children) || 0))
  const mealRates = settings?.mealRates || {}
  const roomTotal = dates.length
    ? dates.reduce((s, d) => s + rateOnNight(res, d), 0)
    : n * (Number(res?.rate) || 0)
  const mealTotal = n * (Number(res?.adults) || 1) * (mealRates[res?.mealPlan] || 0)
  const { early, late } = earlyLateFees(res || {}, settings)
  const stayWanted = opts.stayTax * n * pax

  // Discount proportionally distributed on room/meal/earlyLate/extras covered lines
  const allCharges = Array.isArray(res?.charges) ? res.charges : []
  const rawExtrasTotal = allCharges.reduce((s, c) => s + Math.max(0, Math.round(Number(c.amount) * (Number(c.qty) || 1))), 0)
  const rawSubtotal = roomTotal + mealTotal + early + late + rawExtrasTotal
  const discPct = Math.max(0, Number(res?.discountPercent) || 0)
  const discAmt = Math.max(0, Number(res?.discountAmount) || 0)
  const totalDiscount = Math.min(rawSubtotal, Math.round(rawSubtotal * discPct / 100) + discAmt)

  const companyItems = []
  const guestItems = []

  const pushItem = (target, item) => {
    if (target === 'company') companyItems.push(item)
    else guestItems.push(item)
  }

  const roomTarget = splitCfg.enabled && splitCfg.companyCoversRoom ? 'company' : 'guest'
  const mealTarget = splitCfg.enabled && splitCfg.companyCoversMeal ? 'company' : 'guest'
  const elTarget = splitCfg.enabled && splitCfg.companyCoversEarlyLate ? 'company' : 'guest'

  if (roomTotal > 0) {
    pushItem(roomTarget, {
      kind: 'room',
      descKey: 'roomNights',
      qty: n,
      unit: Number(res?.rate) || 0,
      amount: roomTotal,
      vatRate: opts.taxRate,
      carriesStayTax: true,
    })
  }
  if (mealTotal > 0) {
    pushItem(mealTarget, {
      kind: 'meal',
      descKey: 'meals',
      qty: n * (Number(res?.adults) || 1),
      unit: mealRates[res?.mealPlan] || 0,
      amount: mealTotal,
      vatRate: opts.taxRate,
      carriesStayTax: false,
    })
  }
  if (early > 0) {
    pushItem(elTarget, {
      kind: 'early',
      descKey: 'earlyCheckIn',
      qty: 1,
      unit: early,
      amount: early,
      vatRate: opts.taxRate,
      carriesStayTax: false,
    })
  }
  if (late > 0) {
    pushItem(elTarget, {
      kind: 'late',
      descKey: 'lateCheckOut',
      qty: 1,
      unit: late,
      amount: late,
      vatRate: opts.taxRate,
      carriesStayTax: false,
    })
  }
  for (const c of allCharges) {
    const qty = Number(c.qty) || 1
    const unit = Number(c.amount) || 0
    const amt = Math.max(0, Math.round(unit * qty))
    const target = splitCfg.enabled && c.billTo === 'company' ? 'company' : 'guest'
    pushItem(target, {
      id: c.id,
      kind: c.kind || 'fb',
      desc: c.desc,
      qty,
      unit,
      amount: amt,
      vatRate: chargeVatRate(c, opts.taxRate),
      carriesStayTax: false,
    })
  }

  const companySub = companyItems.reduce((s, i) => s + i.amount, 0)
  const guestSub = guestItems.reduce((s, i) => s + i.amount, 0)

  // Apply discount primarily to the room folio (company if company covers room, else guest)
  let companyDisc = 0
  let guestDisc = 0
  if (totalDiscount > 0) {
    if (roomTarget === 'company' && companySub > 0) {
      companyDisc = Math.min(companySub, totalDiscount)
      guestDisc = Math.min(guestSub, totalDiscount - companyDisc)
    } else {
      guestDisc = Math.min(guestSub, totalDiscount)
      companyDisc = Math.min(companySub, totalDiscount - guestDisc)
    }
  }

  function finalizeFolio(target, items, subtotal, discount) {
    const netItems = items.map((it) => ({ ...it }))
    let remDisc = discount
    for (let i = 0; i < netItems.length && remDisc > 0; i += 1) {
      const cut = Math.min(netItems[i].amount, remDisc)
      netItems[i].amount -= cut
      remDisc -= cut
    }
    const carriesStay = target === roomTarget
    const tax = computeMultiVatTotals({
      lines: netItems,
      stayWanted: carriesStay ? stayWanted : 0,
      taxIncluded: opts.taxIncluded,
    })
    const payments = (res?.payments || []).filter((p) => {
      if (!splitCfg.enabled) return target === 'guest'
      return (p.folioTarget || 'guest') === target
    })
    const paid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    const duty = stampDuty({ payments }, settings, tax.ttc)
    return {
      target,
      items,
      subtotal,
      discount,
      ht: tax.ht,
      tva: tax.tva,
      vatBreakdown: tax.vatBreakdown,
      stay: tax.stay,
      gross: tax.ttc,
      stamp: duty.amount,
      stampRate: duty.rate,
      stampAmt: duty.amt,
      stampMode: duty.mode,
      stampEnabled: duty.enabled,
      stampIfCash: duty.ifCash,
      payments,
      paid,
      due: tax.ttc + duty.amount - paid,
      taxRate: opts.taxRate,
      taxIncluded: opts.taxIncluded,
      n,
      pax,
    }
  }

  const company = finalizeFolio('company', companyItems, companySub, companyDisc)
  const guest = finalizeFolio('guest', guestItems, guestSub, guestDisc)
  const party = billedParty(res, state)

  return {
    enabled: splitCfg.enabled,
    config: splitCfg,
    party,
    company,
    guest,
    combinedGross: company.gross + guest.gross,
    combinedPaid: company.paid + guest.paid,
    combinedDue: company.due + guest.due,
  }
}

// ── 3. Unified Daily "Main Courante Hôtelière" ────────────────────────────
export function buildMainCourante(state, dateIso = state?.today || todayISO()) {
  const day = isValidISODate(dateIso) ? dateIso : todayISO()
  const settings = state?.settings || {}
  const mealRates = settings.mealRates || {}
  const roomsById = new Map((state?.rooms || []).map((r) => [r.id, r]))
  const guestsById = new Map((state?.guests || []).map((g) => [g.id, g]))

  const stayRows = []
  let totRoomCa = 0
  let totMealCa = 0
  let totExtrasCa = 0
  let totDayCa = 0
  let totPaidDay = 0
  let totDebtors = 0

  for (const r of state?.reservations || []) {
    if (r.status === 'cancelled' || r.status === 'no_show' || r.status === 'option') continue
    const stayedTonight = isValidISODate(r.checkIn) && isValidISODate(r.checkOut)
      && r.checkIn <= day && day < r.checkOut
      && (r.status === 'checked_in' || r.status === 'checked_out')
    const dayCharges = (r.charges || []).filter((c) => (c.date || r.checkIn) === day)
    const dayPayments = (r.payments || []).filter((p) => p.date === day)

    if (!stayedTonight && dayCharges.length === 0 && dayPayments.length === 0) continue

    const rm = roomsById.get(r.roomId)
    const g = guestsById.get(r.guestId)
    const party = billedParty(r, state)
    const fo = folio(r, settings)
    const pax = Math.max(1, (Number(r.adults) || 1) + (Number(r.children) || 0))

    const roomCa = stayedTonight ? rateOnNight(r, day) : 0
    const mealCa = stayedTonight ? (Number(r.adults) || 1) * (mealRates[r.mealPlan] || 0) : 0
    const extrasCa = dayCharges.reduce((s, c) => s + (Number(c.amount) || 0) * (Number(c.qty) || 1), 0)
    const dayCa = roomCa + mealCa + extrasCa

    let cash = 0
    let card = 0
    let cheque = 0
    let transfer = 0
    let other = 0
    for (const p of dayPayments) {
      const amt = Number(p.amount) || 0
      const m = String(p.method || 'cash').toLowerCase()
      if (m === 'cash') cash += amt
      else if (m === 'card' || m === 'tpe' || m === 'tpc') card += amt
      else if (m === 'cheque' || m === 'check') cheque += amt
      else if (m === 'transfer' || m === 'virement') transfer += amt
      else other += amt
    }
    const paidDay = cash + card + cheque + transfer + other
    const debtorBalance = Math.max(0, fo.due)

    totRoomCa += roomCa
    totMealCa += mealCa
    totExtrasCa += extrasCa
    totDayCa += dayCa
    totPaidDay += paidDay
    totDebtors += debtorBalance

    stayRows.push({
      resId: r.id,
      roomNumber: rm?.number || '—',
      guestName: guestName(g),
      company: party.company || '',
      pax,
      status: r.status,
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      roomCa,
      mealCa,
      extrasCa,
      dayCa,
      cash,
      card,
      cheque,
      transfer,
      other,
      paidDay,
      debtorBalance,
    })
  }

  stayRows.sort((a, b) => String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true }))

  // Direct restaurant tickets (not transferred to a room — prevents double counting!)
  const restaurantRows = []
  let restoDirectCa = 0
  let restoDirectPaid = 0
  for (const tk of state?.restaurantTickets || []) {
    if (tk.status === 'cancelled' || tk.status === 'room') continue
    if (tk.date !== day) continue
    const gross = (tk.lines || []).reduce((s, l) => s + (Number(l.amount) || 0) * (Number(l.qty) || 1), 0)
    const paid = (tk.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0)
    restoDirectCa += gross
    restoDirectPaid += paid
    restaurantRows.push({
      id: tk.id,
      table: tk.tableNo || tk.tableId || '—',
      gross,
      paid,
      due: Math.max(0, gross - paid),
    })
  }

  const cashRep = cashReport(state, day, day)
  const openingCash = cashOpening(state, day)

  return {
    date: day,
    stayRows,
    restaurantRows,
    totals: {
      roomsActive: stayRows.length,
      roomCa: totRoomCa,
      mealCa: totMealCa,
      extrasCa: totExtrasCa,
      restoDirectCa,
      totalDayCa: totDayCa + restoDirectCa,
      cash: cashRep.byMethod.cash,
      card: cashRep.byMethod.card,
      cheque: cashRep.byMethod.cheque,
      transfer: cashRep.byMethod.transfer,
      other: cashRep.byMethod.other,
      stayPaidDay: totPaidDay,
      restoDirectPaid,
      totalCollected: cashRep.entries,
      expenses: cashRep.expenses,
      openingCash,
      closingCashTheoretical: cashRep.theoretical,
      totalDebtors: totDebtors + restaurantRows.reduce((s, x) => s + x.due, 0),
    },
  }
}

export function exportMainCouranteCsv(mc, lang = 'fr') {
  const head = (lang === 'en'
    ? ['Room', 'Guest', 'Company', 'Pax', 'Room CA', 'Meals', 'Extras', 'Day Total', 'Cash', 'Card/TPE', 'Cheque', 'Transfer', 'Collected Day', 'Debtor Balance']
    : ['Chambre', 'Client', 'Société', 'Pers.', 'CA Chambre', 'Repas', 'Extras', 'Total Jour', 'Espèces', 'TPE/Carte', 'Chèque', 'Virement', 'Encaissé Jour', 'Solde Débiteur']
  ).map((c) => csvCell(c)).join(';')

  const lines = mc.stayRows.map((r) => [
    r.roomNumber,
    r.guestName,
    r.company,
    r.pax,
    r.roomCa,
    r.mealCa,
    r.extrasCa,
    r.dayCa,
    r.cash,
    r.card,
    r.cheque,
    r.transfer,
    r.paidDay,
    r.debtorBalance,
  ].map((c) => csvCell(c)).join(';'))

  if (mc.totals.restoDirectCa > 0) {
    lines.push([
      'POS',
      'Restaurant (direct)',
      '',
      '',
      0,
      0,
      mc.totals.restoDirectCa,
      mc.totals.restoDirectCa,
      '',
      '',
      '',
      '',
      mc.totals.restoDirectPaid,
      Math.max(0, mc.totals.restoDirectCa - mc.totals.restoDirectPaid),
    ].map((c) => csvCell(c)).join(';'))
  }

  lines.push([
    'TOTAL',
    `${mc.totals.roomsActive} ch.`,
    '',
    '',
    mc.totals.roomCa,
    mc.totals.mealCa,
    mc.totals.extrasCa + mc.totals.restoDirectCa,
    mc.totals.totalDayCa,
    mc.totals.cash,
    mc.totals.card,
    mc.totals.cheque,
    mc.totals.transfer,
    mc.totals.totalCollected,
    mc.totals.totalDebtors,
  ].map((c) => csvCell(c)).join(';'))

  return `\uFEFF${head}\n${lines.join('\n')}`
}
