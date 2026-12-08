import { amountForNights, cashReport, folio, nightList } from '../src/utils.js'

let n = 0
function ok(cond, msg) {
  if (!cond) {
    console.error('FAIL', msg)
    process.exitCode = 1
    return
  }
  n += 1
  console.log('ok', msg)
}

const settings = { taxEnabled: false, stayTaxEnabled: false, taxIncluded: true, mealRates: { ro: 0 } }

function stay(extra = {}) {
  return {
    checkIn: '2026-10-01',
    checkOut: '2026-10-04',
    rate: 5000,
    nightRates: [
      { date: '2026-10-01', rate: 5000 },
      { date: '2026-10-02', rate: 5000 },
      { date: '2026-10-03', rate: 5000 },
    ],
    status: 'checked_in',
    mealPlan: 'ro',
    adults: 1,
    children: 0,
    charges: [],
    payments: [],
    ...extra,
  }
}

ok(nightList('2026-10-01', '2026-10-04').length === 3, '3 dates pour 3 nuits')

const empty = folio(stay(), settings)
ok(empty.n === 3, `3 nuits prévues, got ${empty.n}`)
ok(empty.room === 15000, `hébergement 15 000, got ${empty.room}`)
ok(empty.paid === 0, 'aucun encaissement au check-in')
ok(empty.due === 15000, `solde 15 000, got ${empty.due}`)
ok(empty.nightsPaid === 0 && empty.nightsDue === 3, '0 nuit réglée')

const one = folio(stay({
  payments: [{ id: 'p1', date: '2026-10-01', amount: 5000, method: 'cash', nights: 1 }],
}), settings)
ok(one.paid === 5000, 'encaissé 5 000')
ok(one.due === 10000, `reste 10 000, got ${one.due}`)
ok(one.nightsPaid === 1 && one.nightsDue === 2, '1 nuit réglée, 2 restantes')
ok(one.gross === 15000, 'le total du séjour reste 15 000')

const nonePay = folio(stay({ payments: [] }), settings)
ok(nonePay.due === nonePay.gross, 'sans paiement, solde = total')

const part = folio(stay({
  payments: [{ id: 'p2', date: '2026-10-01', amount: 7000, method: 'cash', nights: 0, cover: 'deposit' }],
}), settings)
ok(part.paid === 7000 && part.due === 8000, 'acompte 7000, solde 8000')
ok(part.nightsPaid === 0, 'acompte sans nuits affectées')

ok(amountForNights(stay(), 1) === 5000, 'payer 1 nuit = 5000')
ok(amountForNights(stay({
  payments: [{ id: 'p1', date: '2026-10-01', amount: 5000, method: 'cash', nights: 1 }],
}), 1) === 5000, 'nuit suivante = 5000')

const longer = folio(stay({
  checkOut: '2026-10-05',
  nightRates: [
    { date: '2026-10-01', rate: 5000 },
    { date: '2026-10-02', rate: 5000 },
    { date: '2026-10-03', rate: 5000 },
    { date: '2026-10-04', rate: 5000 },
  ],
  payments: [{ id: 'p1', date: '2026-10-01', amount: 5000, method: 'cash', nights: 1 }],
}), settings)
ok(longer.n === 4 && longer.room === 20000, 'prolongation : 4 nuits / 20 000')
ok(longer.paid === 5000 && longer.due === 15000, 'paiements conservés après prolongation')

const early = folio(stay({
  checkOut: '2026-10-03',
  nightRates: [
    { date: '2026-10-01', rate: 5000 },
    { date: '2026-10-02', rate: 5000 },
  ],
  payments: [{ id: 'p1', date: '2026-10-01', amount: 5000, method: 'cash', nights: 1 }],
}), settings)
ok(early.n === 2 && early.room === 10000, 'départ anticipé : 2 nuits')
ok(early.paid === 5000 && early.due === 5000, 'paiement gardé, solde recalculé')

const weekend = folio(stay({
  nightRates: [
    { date: '2026-10-01', rate: 5000 },
    { date: '2026-10-02', rate: 6000 },
    { date: '2026-10-03', rate: 5000 },
  ],
}), settings)
ok(weekend.room === 16000, 'tarifs par nuit différents : 16 000')

const oneNight = folio(stay({ checkOut: '2026-10-02', nightRates: [{ date: '2026-10-01', rate: 5000 }] }), settings)
ok(oneNight.n === 1 && oneNight.room === 5000, 'séjour d’une nuit')

const state = {
  settings,
  reservations: [stay({
    payments: [{ id: 'p1', date: '2026-10-01', amount: 5000, method: 'cash', nights: 1 }],
  })],
  cashMoves: [],
  restaurantTickets: [],
  rooms: [{ id: 'r1', typeId: 'std' }],
}
const cash = cashReport(state, '2026-10-01', '2026-10-03')
ok(cash.paid === 5000, 'caisse = encaissé réel, pas 15 000')
ok(cash.caStay === 15000, `CA hébergement 15 000 (nuits réalisées), got ${cash.caStay}`)
ok(cash.paid !== cash.caStay, 'CA ≠ caisse')

const noPayState = {
  settings,
  reservations: [stay({ payments: [] })],
  cashMoves: [],
  restaurantTickets: [],
  rooms: [{ id: 'r1', typeId: 'std' }],
}
const cash0 = cashReport(noPayState, '2026-10-01', '2026-10-01')
ok(cash0.paid === 0, 'check-in sans paiement : 0 en caisse')
ok(cash0.caStay === 5000, 'la nuit du jour compte au CA, pas à la caisse')

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)
