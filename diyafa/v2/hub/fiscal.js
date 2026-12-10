import { isIsoDate } from './security.js'

const DAY_MS = 24 * 60 * 60 * 1000

export function parseIsoUtc(iso) {
  const [y, m, d] = String(iso).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function nightDates(checkIn, checkOut) {
  if (!isIsoDate(checkIn) || !isIsoDate(checkOut) || checkOut <= checkIn) return []
  const out = []
  let cur = parseIsoUtc(checkIn).getTime()
  const end = parseIsoUtc(checkOut).getTime()
  while (cur < end && out.length < 366) {
    out.push(new Date(cur).toISOString().slice(0, 10))
    cur += DAY_MS
  }
  return out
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
 * LF 2025 / Code du Timbre 2026 — Barème 3 tranches (espèces uniquement) :
 * - < 300 DA : 0 DA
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

export function splitInclusiveTax(amount, taxRate, stayWanted, taxIncluded = true) {
  const total = Math.max(0, Math.round(Number(amount) || 0))
  const rate = Math.max(0, Number(taxRate) || 0)
  const stayCap = Math.max(0, Math.round(Number(stayWanted) || 0))
  if (taxIncluded) {
    const stay = Math.min(stayCap, total)
    const vatBase = total - stay
    if (rate <= 0) return { ht: vatBase, tva: 0, stay, ttc: total }
    const ht = Math.round(vatBase / (1 + rate / 100))
    const tva = vatBase - ht
    return { ht, tva, stay, ttc: total }
  }
  const tva = rate > 0 ? Math.round(total * rate / 100) : 0
  return { ht: total, tva, stay: stayCap, ttc: total + tva + stayCap }
}

export function computeReservationFolio(res, hotel, lines = [], payments = []) {
  const dates = nightDates(res.check_in, res.check_out)
  const n = Math.max(1, dates.length)
  const room = n * Math.max(0, Math.round(Number(res.nightly_rate) || 0))
  const extras = lines.reduce((sum, ln) => sum + Math.round(Number(ln.unit_amount || 0) * Number(ln.qty || 1)), 0)
  const subtotal = room + extras
  const discPct = Math.max(0, Number(res.discount_pct) || 0)
  const discAmt = Math.max(0, Math.round(Number(res.discount_amount) || 0))
  const discount = Math.min(subtotal, Math.round(subtotal * discPct / 100) + discAmt)
  const afterDisc = Math.max(0, subtotal - discount)

  const taxRate = hotel?.tax_enabled ? Number(hotel.tax_rate) || 0 : 0
  const stayTaxUnit = hotel?.stay_tax_enabled ? Number(hotel.stay_tax) || 0 : 0
  const taxIncluded = hotel?.tax_included !== 0
  const pax = Math.max(1, (Number(res.adults) || 1) + (Number(res.children) || 0))
  const stayWanted = stayTaxUnit * n * pax

  const split = splitInclusiveTax(afterDisc, taxRate, stayWanted, taxIncluded)
  const gross = split.ttc

  const stampEnabled = Boolean(hotel?.stamp_duty_enabled)
  const tier = calcStampDutyDZ2026(gross)
  const stampIfCash = stampEnabled ? tier.amount : 0
  const netCash = payments.reduce((sum, p) => (isCashMethod(p.method) ? sum + Math.round(Number(p.amount) || 0) : sum), 0)
  const netExempt = payments.reduce((sum, p) => (isStampExemptMethod(p.method) ? sum + Math.round(Number(p.amount) || 0) : sum), 0)
  const stamp = stampIfCash && netCash > 0 && netExempt <= 0 ? stampIfCash : 0

  const paid = payments.reduce((sum, p) => sum + Math.round(Number(p.amount) || 0), 0)
  const due = gross + stamp - paid

  return {
    nights: n,
    pax,
    room,
    extras,
    subtotal,
    discount,
    ht: split.ht,
    tva: split.tva,
    stayTax: split.stay,
    gross,
    stamp,
    stampRate: stampEnabled ? tier.rate : 0,
    stampIfCash,
    paid,
    due,
    taxRate,
    taxIncluded,
  }
}

export function formatInvoiceNo(seq, prefix = 'FAC', year = new Date().toISOString().slice(0, 4)) {
  const n = Math.max(1, Math.floor(Number(seq) || 1))
  const cleanPrefix = String(prefix || 'FAC').trim() || 'FAC'
  return `${cleanPrefix}-${year}-${String(n).padStart(4, '0')}`
}

export function sanitizeCsvCell(v) {
  let s = String(v ?? '').replace(/[\r\n]+/g, ' ')
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[";,]/.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

function isoToFr(iso) {
  if (!isIsoDate(iso)) return String(iso || '')
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/**
 * Computes Algerian G50 monthly tax totals and strictly balanced SCF accounting entries
 * (411000 Clients, 706000 Prestations HT, 445700 TVA, 447000 Taxe séjour, 445800 Timbre, 530000 Caisse, 512000 Banque).
 */
export function computeG50AndJournal(hotel, stayBundles, from, to) {
  let caHt = 0
  let caTtc = 0
  let tvaCollected = 0
  let stayTaxTotal = 0
  let stampDutyCashTotal = 0
  let cashTotal = 0
  let bankTotal = 0
  let nightsSold = 0
  let staysCount = 0
  const entries = []

  for (const b of stayBundles) {
    const { res, guest, lines, payments, invoice } = b
    if (res.status === 'cancelled' || res.status === 'no_show' || res.status === 'option') continue

    const allNights = nightDates(res.check_in, res.check_out)
    const inNights = allNights.filter((d) => d >= from && d <= to)
    const fo = computeReservationFolio(res, hotel, lines, payments)
    const gName = `${guest?.first_name || ''} ${guest?.last_name || ''}`.trim() || res.guest_id
    const piece = invoice?.invoice_no || `RES-${res.id.slice(-6).toUpperCase()}`

    // Attribute stamp duty to first cash payment date (or check-out)
    let stampInPeriod = 0
    if (fo.stamp > 0) {
      const cashPays = payments.filter((p) => isCashMethod(p.method) && Number(p.amount) > 0)
      const refDate = cashPays.length
        ? cashPays.map((p) => p.pay_date).sort()[0]
        : res.check_out
      if (refDate >= from && refDate <= to) stampInPeriod = fo.stamp
    }
    stampDutyCashTotal += stampInPeriod

    if (inNights.length > 0) {
      staysCount += 1
      nightsSold += inNights.length
      const ratio = allNights.length > 0 ? inNights.length / allNights.length : 1
      const ht = Math.round(fo.ht * ratio)
      const tva = Math.round(fo.tva * ratio)
      const stay = Math.round(fo.stayTax * ratio)
      const ttc = ht + tva + stay

      caHt += ht
      tvaCollected += tva
      stayTaxTotal += stay
      caTtc += ttc

      const entryDate = (res.check_out >= from && res.check_out <= to) ? res.check_out : to
      const clientDebit = ttc + stampInPeriod
      if (clientDebit > 0) {
        entries.push({
          date: entryDate,
          journal: 'VT',
          account: '411000',
          tiers: res.guest_id,
          piece,
          label: `Facture séjour · ${gName}`,
          debit: clientDebit,
          credit: 0,
        })
        if (ht > 0) {
          entries.push({
            date: entryDate,
            journal: 'VT',
            account: '706000',
            tiers: '',
            piece,
            label: `Hébergement & prestations HT · ${gName}`,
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
            label: `TVA collectée (${fo.taxRate}%) · ${piece}`,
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
        if (stampInPeriod > 0) {
          entries.push({
            date: entryDate,
            journal: 'VT',
            account: '445800',
            tiers: '',
            piece,
            label: `Droit de timbre espèces · ${piece}`,
            debit: 0,
            credit: stampInPeriod,
          })
        }
      }
    }

    for (const p of payments) {
      if (p.pay_date < from || p.pay_date > to) continue
      const amt = Math.round(Number(p.amount) || 0)
      if (!amt) continue
      const cash = isCashMethod(p.method)
      if (cash) cashTotal += amt
      else if (isStampExemptMethod(p.method)) bankTotal += amt

      const journal = cash ? 'CA' : 'BQ'
      const treasuryAcc = cash ? '530000' : '512000'
      const payPiece = p.bank_ref ? `${piece}/${p.bank_ref}` : piece
      const absAmt = Math.abs(amt)
      if (amt > 0) {
        entries.push({
          date: p.pay_date,
          journal,
          account: treasuryAcc,
          tiers: '',
          piece: payPiece,
          label: `Encaissement ${p.method} · ${gName}`,
          debit: absAmt,
          credit: 0,
        })
        entries.push({
          date: p.pay_date,
          journal,
          account: '411000',
          tiers: res.guest_id,
          piece: payPiece,
          label: `Règlement client · ${gName}`,
          debit: 0,
          credit: absAmt,
        })
      } else {
        entries.push({
          date: p.pay_date,
          journal,
          account: '411000',
          tiers: res.guest_id,
          piece: payPiece,
          label: `Contre-passation · ${gName}`,
          debit: absAmt,
          credit: 0,
        })
        entries.push({
          date: p.pay_date,
          journal,
          account: treasuryAcc,
          tiers: '',
          piece: payPiece,
          label: `Remboursement / annulation · ${gName}`,
          debit: 0,
          credit: absAmt,
        })
      }
    }
  }

  entries.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.piece).localeCompare(String(b.piece)))
  const totalDebit = entries.reduce((s, e) => s + e.debit, 0)
  const totalCredit = entries.reduce((s, e) => s + e.credit, 0)

  return {
    g50: {
      from,
      to,
      taxRate: hotel?.tax_enabled ? Number(hotel.tax_rate) || 0 : 0,
      staysCount,
      nightsSold,
      caHt,
      caTtc,
      tvaCollected,
      stayTaxTotal,
      stampDutyCashTotal,
      totalTaxesDue: tvaCollected + stayTaxTotal + stampDutyCashTotal,
      cashTotal,
      bankTotal,
    },
    journal: {
      entries,
      totalDebit,
      totalCredit,
      balanced: totalDebit === totalCredit,
    },
  }
}

export function formatPcComptaCsv(entries) {
  const head = ['Date', 'Journal', 'Compte', 'Libelle', 'Debit', 'Credit', 'Piece'].map(sanitizeCsvCell).join(';')
  const lines = entries.map((e) => [
    isoToFr(e.date), e.journal, e.account, e.label, e.debit || 0, e.credit || 0, e.piece,
  ].map(sanitizeCsvCell).join(';'))
  return `\uFEFF${head}\n${lines.join('\n')}`
}

export function formatSageCsv(entries) {
  const head = ['CodeJournal', 'DatePiece', 'CompteGeneral', 'CompteTiers', 'NumPiece', 'LibelleEcriture', 'Debit', 'Credit', 'Devise']
    .map(sanitizeCsvCell).join(';')
  const lines = entries.map((e) => [
    e.journal, isoToFr(e.date), e.account, e.tiers, e.piece, e.label, e.debit || 0, e.credit || 0, 'DZD',
  ].map(sanitizeCsvCell).join(';'))
  return `\uFEFF${head}\n${lines.join('\n')}`
}
