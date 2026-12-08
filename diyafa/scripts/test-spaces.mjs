import { can, canSeeCa, canPage, canSpace, homePage, homeSpace, roleLabelKey } from '../src/roles.js'
import { cashReport, financeSummary, folio } from '../src/utils.js'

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

ok(canSeeCa('admin'), 'propriétaire voit le CA')
ok(canSeeCa('manager'), 'gérant voit le CA')
ok(canSeeCa('accountant'), 'comptable voit le CA')
ok(!canSeeCa('reception'), 'réception ne voit pas le CA')
ok(!canSeeCa('housekeeping'), 'gouvernante ne voit pas le CA')
ok(!canSeeCa('restaurant'), 'restaurant ne voit pas le CA')

ok(canPage('reception', 'cash'), 'réception a la caisse du jour')
ok(!canPage('reception', 'owner'), 'réception n’a pas le pilotage')
ok(!canPage('reception', 'reports'), 'réception n’a pas TVA globale')
ok(canPage('restaurant', 'restaurant'), 'resto a les tables')
ok(!canPage('restaurant', 'owner'), 'resto sans administration')
ok(!canPage('restaurant', 'cash'), 'resto sans caisse hôtel')
ok(canSpace('admin', 'restaurant'), 'admin a les 3 espaces')
ok(canSpace('reception', 'reception') && !canSpace('reception', 'admin'), 'réception = espace réception')
ok(homeSpace('restaurant') === 'restaurant', 'accueil resto')
ok(homePage('reception') === 'front', 'accueil réception = front')
ok(can('reception', 'cash'), 'réception peut clôturer')
ok(!can('restaurant', 'seeCa'), 'resto sans seeCa')
ok(roleLabelKey('restaurant') === 'roleRestaurant', 'libellé restaurant')

const state = {
  settings: { taxRate: 0, taxEnabled: false, stayTaxEnabled: false, taxIncluded: true },
  rooms: [{ id: 'r1', number: '101', typeId: 'std', condition: 'ready' }],
  reservations: [{
    id: 'res1',
    guestId: 'g1',
    roomId: 'r1',
    checkIn: '2026-10-01',
    checkOut: '2026-10-03',
    status: 'checked_out',
    rate: 10000,
    adults: 1,
    children: 0,
    mealPlan: 'ro',
    charges: [{ id: 'c1', date: '2026-10-01', amount: 2000, qty: 1, group: 'fb', desc: 'Dîner' }],
    payments: [{ id: 'p1', date: '2026-10-01', amount: 5000, method: 'cash' }],
  }],
  cashMoves: [{ id: 'm1', date: '2026-10-01', type: 'out', cat: 'food', amount: 800, method: 'cash' }],
  restaurantTickets: [{
    id: 'tk1',
    date: '2026-10-01',
    status: 'closed',
    covers: 2,
    service: 'lunch',
    lines: [{ id: 'l1', desc: 'Menu', amount: 3000, qty: 1 }],
    payments: [{ id: 'rp1', date: '2026-10-01', amount: 3000, method: 'card' }],
  }, {
    id: 'tk2',
    date: '2026-10-01',
    status: 'room',
    covers: 1,
    lines: [{ id: 'l2', desc: 'dup', amount: 9999, qty: 1 }],
    payments: [],
  }],
  dayCloses: [],
  cashOpenings: { '2026-10-01': 1000 },
}

const fo = folio(state.reservations[0], state.settings)
ok(fo.paid === 5000 && fo.due > 0, 'acompte : payé partiel, reste dû')

const cash = cashReport(state, '2026-10-01', '2026-10-01')
ok(cash.paid === 8000, `encaissé 5000 chambre + 3000 resto = 8000, got ${cash.paid}`)
ok(cash.caStay === 10000, `CA hébergement 1 nuit 10000, got ${cash.caStay}`)
ok(cash.caRestaurant === 5000, `CA resto 2000 fb + 3000 ticket, pas le ticket room, got ${cash.caRestaurant}`)
ok(cash.ca !== cash.paid, 'CA ≠ encaissé (pas de double comptage)')
ok(cash.opening === 1000, 'solde initial')
ok(cash.theoretical === 1000 + 5000 - 800, `solde théorique espèces 5200, got ${cash.theoretical}`)
ok(cash.expenses === 800, 'dépense 800')

const fin = financeSummary(state, '2026-10-01', '2026-10-01')
ok(fin.netEstimated === cash.ca - 800, 'résultat estimé = CA − charges')
ok(fin.unpaidTotal > 0, 'impayés listés')

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)
