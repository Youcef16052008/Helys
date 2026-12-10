import test from 'node:test'
import assert from 'node:assert/strict'
import { billedParty, folio, isForeignGuest, stayOccupants } from '../src/utils.js'
import { foreignDeclarationStatus, normalizeCompanies, tourismStatsReport } from '../src/compliance.js'
import {
  buildMainCourante,
  exportMainCouranteCsv,
  normalizeBillingSplit,
  normalizeStayPurpose,
  splitBillingSummary,
  stayPurposeLabel,
} from '../src/phase1Compliance.js'
import {
  buildFicheEtranger,
  buildMainCouranteHtml,
  buildPoliceRegisterHtml,
  buildTourismStatsHtml,
  invoiceDoc,
  splitInvoiceDoc,
} from '../src/reports.js'
import { hotelReducer } from '../src/storeReducer.js'
import { t } from '../src/i18n.js'

function makeBaseState() {
  return {
    today: '2026-07-15',
    lang: 'fr',
    user: { id: 'u_admin', name: 'Admin', role: 'admin' },
    settings: {
      hotelNameFr: 'Hôtel El Aurassi Test',
      hotelNameAr: 'فندق الأوراسي',
      addressFr: 'Alger Centre',
      phone: '021000000',
      rc: '16/00-0991122B20',
      nif: '002016099112233',
      nis: '002016099112244',
      ai: '16012345678',
      taxEnabled: true,
      taxRate: 9,
      taxIncluded: true,
      stayTaxEnabled: true,
      stayTax: 500,
      stampDutyEnabled: false,
      invoicePrefix: 'FAC',
      invoiceSeq: 10,
      mealRates: { ro: 0, bb: 1500, hb: 3000, fb: 4500 },
    },
    roomTypes: [{ id: 'std', nameFr: 'Standard', nameAr: 'قياسية', baseRate: 10000 }],
    rooms: [
      { id: 'r1', number: '101', typeId: 'std', floor: 1, condition: 'clean', capacity: 2 },
      { id: 'r2', number: '102', typeId: 'std', floor: 1, condition: 'clean', capacity: 2 },
    ],
    companies: normalizeCompanies([
      {
        id: 'cmp_sona',
        name: 'Sonatrach SPA',
        rc: '16/00-0011223B99',
        nif: '000016001122334',
        nis: '000016001122399',
        ai: '16009988776',
        address: 'Hydra, Alger',
        discountPct: 0,
      },
    ]),
    groups: [],
    guests: [
      {
        id: 'g1',
        firstName: 'Karim',
        lastName: 'Benali',
        fatherName: 'Mohamed',
        motherName: 'Khadidja Mansouri',
        profession: 'Ingénieur',
        nationality: 'Algérienne',
        idType: 'cin',
        idNumber: '109876543',
        idIssueDate: '2021-03-10',
        idIssuePlace: 'Alger Centre',
        birthDate: '1988-05-12',
        birthPlace: 'Oran',
        address: '12 Rue Didouche, Alger',
        enteredWithForeignPassport: true,
        entryDate: '2026-07-14',
        borderPost: 'Aéroport Houari Boumediene',
        phone: '0550112233',
      },
      {
        id: 'g2',
        firstName: '=CMD|calc',
        lastName: '<b>Inject</b>',
        nationality: 'Française',
        idType: 'passport',
        idNumber: '99AB12345',
        phone: '0661223344',
      },
    ],
    reservations: [
      {
        id: 'res_1',
        guestId: 'g1',
        roomId: 'r1',
        companyId: 'cmp_sona',
        checkIn: '2026-07-15',
        checkOut: '2026-07-17',
        adults: 1,
        children: 0,
        rate: 10000,
        mealPlan: 'bb',
        status: 'checked_in',
        checkedInAt: Date.now() - 2 * 3600 * 1000,
        stayPurpose: 'business',
        charges: [
          { id: 'c1', date: '2026-07-15', desc: 'Blanchisserie express', amount: 2380, qty: 1, kind: 'service', vatRate: 19, billTo: 'guest' },
          { id: 'c2', date: '2026-07-15', desc: 'Timbre externe exonéré', amount: 500, qty: 1, kind: 'service', vatRate: 0, billTo: 'guest' },
        ],
        payments: [
          { id: 'p1', date: '2026-07-15', method: 'transfer', ref: 'VIR-77', amount: 23000, folioTarget: 'company' },
          { id: 'p2', date: '2026-07-15', method: 'cash', amount: 1000, folioTarget: 'guest' },
        ],
        billingSplit: {
          enabled: true,
          companyCoversRoom: true,
          companyCoversMeal: true,
          companyCoversEarlyLate: false,
        },
        occupants: [],
      },
      {
        id: 'res_2',
        guestId: 'g2',
        roomId: 'r2',
        checkIn: '2026-07-15',
        checkOut: '2026-07-16',
        adults: 2,
        children: 0,
        rate: 12000,
        mealPlan: 'ro',
        status: 'checked_in',
        stayPurpose: 'tourism',
        charges: [
          { id: 'c3', date: '2026-07-15', desc: 'Dîner chambre (POS)', amount: 4000, qty: 1, kind: 'fb' },
        ],
        payments: [
          { id: 'p3', date: '2026-07-15', method: 'card', amount: 10000 },
        ],
        occupants: [],
      },
    ],
    restaurantTickets: [
      // Direct ticket -> MUST count in Main Courante
      {
        id: 'tk_direct',
        date: '2026-07-15',
        tableNo: 'T4',
        status: 'paid',
        lines: [{ desc: 'Menu midi', amount: 2500, qty: 2 }],
        payments: [{ date: '2026-07-15', method: 'cash', amount: 5000 }],
      },
      // Transferred to room -> MUST NOT double-count in Main Courante
      {
        id: 'tk_room',
        date: '2026-07-15',
        tableNo: 'T2',
        status: 'room',
        roomResId: 'res_2',
        lines: [{ desc: 'Dîner chambre (POS)', amount: 4000, qty: 1 }],
        payments: [],
      },
    ],
    cashMoves: [
      { id: 'cm1', date: '2026-07-15', type: 'out', cat: 'supply', amount: 1500, method: 'cash', note: 'Eau' },
    ],
    cashOpenings: { '2026-07-15': 10000 },
    dayCloses: [],
    audit: [],
  }
}

test('Police Law 08-11: filiation, profession, ID delivery & binational foreign passport 24h alert', () => {
  const state = makeBaseState()
  const g1 = state.guests[0]
  const res1 = state.reservations[0]

  // Binational with Algerian nationality + enteredWithForeignPassport triggers 24h tracker
  assert.equal(isForeignGuest(g1), true)
  const occs = stayOccupants(res1, g1)
  assert.equal(occs[0].fatherName, 'Mohamed')
  assert.equal(occs[0].motherName, 'Khadidja Mansouri')
  assert.equal(occs[0].profession, 'Ingénieur')
  assert.equal(occs[0].idIssuePlace, 'Alger Centre')
  assert.equal(occs[0].enteredWithForeignPassport, true)

  const decl = foreignDeclarationStatus(res1, g1, Date.now(), state.settings)
  assert.ok(decl, 'Binational entered with foreign passport must trigger 24h declaration tracker')
  assert.equal(decl.status, 'ok')

  const ficheHtml = buildFicheEtranger(state, g1, res1, t, 'fr')
  assert.match(ficheHtml, /Mohamed/)
  assert.match(ficheHtml, /Khadidja Mansouri/)
  assert.match(ficheHtml, /Ingénieur/)
  assert.match(ficheHtml, /Aéroport Houari Boumediene/)
  assert.match(ficheHtml, /24 h/)

  const regHtml = buildPoliceRegisterHtml(state, '2026-07-15', '2026-07-15', t, 'fr')
  assert.match(regHtml, /<td>1<\/td>/)
  assert.match(regHtml, /Mohamed \/ Khadidja Mansouri/)
  // Ensure XSS in guest name is HTML-escaped
  assert.doesNotMatch(regHtml, /<b>Inject<\/b>/)
  assert.match(regHtml, /&lt;b&gt;Inject&lt;\/b&gt;/)
})

test('B2B NIS/AI & Multi-rate VAT (9% + 19% + 0%) with stay tax isolated outside all VAT bases', () => {
  const state = makeBaseState()
  const res1 = state.reservations[0]

  const bill = billedParty(res1, state)
  assert.equal(bill.company, 'Sonatrach SPA')
  assert.equal(bill.rc, '16/00-0011223B99')
  assert.equal(bill.nif, '000016001122334')
  assert.equal(bill.nis, '000016001122399')
  assert.equal(bill.ai, '16009988776')

  // Room (2*10000=20000) + Meal (2*1500=3000) = 23000 @ 9% incl. stay tax 1000 (2n * 1pax * 500)
  // Stay tax 1000 isolated outside VAT => 9% VAT base = 22000 TTC
  // Blanchisserie 2380 TTC @ 19% => HT = 2000, TVA = 380
  // Exempt 500 @ 0% => HT = 500, TVA = 0
  const fo = folio(res1, state.settings)
  assert.equal(fo.stay, 1000)
  assert.equal(fo.gross, 25880)
  assert.equal(fo.vatBreakdown.length, 3)
  const b0 = fo.vatBreakdown.find((x) => x.rate === 0)
  const b9 = fo.vatBreakdown.find((x) => x.rate === 9)
  const b19 = fo.vatBreakdown.find((x) => x.rate === 19)
  assert.equal(b0.ht, 500)
  assert.equal(b0.tva, 0)
  assert.equal(b19.ht, 2000)
  assert.equal(b19.tva, 380)
  assert.equal(b9.ht + b9.tva, 22000)
  assert.equal(fo.ht + fo.tva + fo.stay, fo.gross)

  const inv = invoiceDoc(state, res1, t, 'fr')
  assert.match(inv.html, /Sonatrach SPA/)
  assert.match(inv.html, /NIS: 000016001122399/)
  assert.match(inv.html, /AI: 16009988776/)
  assert.match(inv.html, /19 %/)
  assert.match(inv.html, /Exonéré TVA 0 %/)
})

test('Split Billing (Société vs Extras Client) with independent sequential invoices & RBAC', () => {
  let state = makeBaseState()
  const res1 = state.reservations[0]

  const sum = splitBillingSummary(res1, state.settings, state)
  assert.equal(sum.enabled, true)
  // Company covers Room (20000) + Meal (3000) = 23000 TTC (including 1000 stay tax), paid 23000 -> due 0
  assert.equal(sum.company.gross, 23000)
  assert.equal(sum.company.stay, 1000)
  assert.equal(sum.company.paid, 23000)
  assert.equal(sum.company.due, 0)
  // Guest covers personal extras (2380 + 500 = 2880 TTC, stay = 0), paid 1000 -> due 1880
  assert.equal(sum.guest.gross, 2880)
  assert.equal(sum.guest.stay, 0)
  assert.equal(sum.guest.paid, 1000)
  assert.equal(sum.guest.due, 1880)
  // Zero double-counting: company + guest == unified folio gross
  assert.equal(sum.combinedGross, folio(res1, state.settings).gross)

  // Issue independent sequential invoice numbers via reducer
  state = hotelReducer(state, { type: 'ISSUE_SPLIT_INVOICE', id: 'res_1', target: 'company' })
  state = hotelReducer(state, { type: 'ISSUE_SPLIT_INVOICE', id: 'res_1', target: 'guest' })
  let r1 = state.reservations.find((r) => r.id === 'res_1')
  assert.equal(r1.companyInvoiceNo, 'FAC-2026-0011')
  assert.equal(r1.guestInvoiceNo, 'FAC-2026-0012')
  assert.equal(state.settings.invoiceSeq, 12)

  // Second issue of company invoice increments printCount without burning a new number
  state = hotelReducer(state, { type: 'ISSUE_SPLIT_INVOICE', id: 'res_1', target: 'company' })
  r1 = state.reservations.find((r) => r.id === 'res_1')
  assert.equal(r1.companyInvoiceNo, 'FAC-2026-0011')
  assert.equal(r1.companyInvoicePrintCount, 2)
  assert.equal(state.settings.invoiceSeq, 12)

  const compDoc = splitInvoiceDoc(state, r1, 'company', t, 'fr')
  assert.equal(compDoc.isCopy, true)
  assert.match(compDoc.html, /FACTURE SOCIÉTÉ/)
  assert.match(compDoc.html, /NIS: 000016001122399/)

  const guestDoc = splitInvoiceDoc(state, r1, 'guest', t, 'fr')
  assert.equal(guestDoc.isCopy, false)
  assert.match(guestDoc.html, /FACTURE CLIENT/)
  assert.match(guestDoc.html, /Blanchisserie express/)

  // Move charge from guest to company via PATCH_CHARGE
  state = hotelReducer(state, { type: 'PATCH_CHARGE', id: 'res_1', chargeId: 'c1', patch: { billTo: 'company' } })
  r1 = state.reservations.find((r) => r.id === 'res_1')
  const sumAfter = splitBillingSummary(r1, state.settings, state)
  assert.equal(sumAfter.company.gross, 25380)
  assert.equal(sumAfter.guest.gross, 500)

  // RBAC: housekeeping role cannot mutate billing split or patch charges
  const hkState = { ...state, user: { id: 'u_hk', name: 'HK', role: 'housekeeping' } }
  const denied1 = hotelReducer(hkState, { type: 'SET_BILLING_SPLIT', id: 'res_1', split: normalizeBillingSplit({ enabled: false }) })
  assert.equal(denied1.toast, 'noAccess')
  const denied2 = hotelReducer(hkState, { type: 'ISSUE_SPLIT_INVOICE', id: 'res_1', target: 'company' })
  assert.equal(denied2.toast, 'noAccess')
})

test('DTA Stay Purpose breakdown & Main Courante Quotidienne (zero double-counting + CSV neutralization)', () => {
  const state = makeBaseState()

  // DTA byPurpose
  assert.equal(normalizeStayPurpose('BUSINESS'), 'business')
  assert.equal(normalizeStayPurpose('unknown'), 'other')
  assert.equal(stayPurposeLabel('business', 'fr'), 'Affaires / Mission')
  const dta = tourismStatsReport(state, '2026-07-01', '2026-07-31')
  assert.equal(dta.byPurpose.length, 2)
  const biz = dta.byPurpose.find((p) => p.purpose === 'business')
  const tour = dta.byPurpose.find((p) => p.purpose === 'tourism')
  assert.equal(biz.arrivals, 1)
  assert.equal(biz.roomNights, 2)
  assert.equal(tour.arrivals, 1)
  assert.equal(tour.paxNights, 2)

  const dtaHtml = buildTourismStatsHtml(state, dta, t, 'fr')
  assert.match(dtaHtml, /Ventilation par motif de séjour/)
  assert.match(dtaHtml, /Affaires \/ Mission/)

  // Main Courante Quotidienne
  const mc = buildMainCourante(state, '2026-07-15')
  assert.equal(mc.stayRows.length, 2)
  // res_1 day CA: room 10000 + meal 1500 + extras (2380+500=2880) = 14380
  // res_2 day CA: room 12000 + meal 0 + extras 4000 = 16000
  // Direct POS restaurant: 5000 (tk_room is status='room' so MUST NOT be added!)
  assert.equal(mc.totals.roomCa, 22000)
  assert.equal(mc.totals.mealCa, 1500)
  assert.equal(mc.totals.extrasCa, 6880)
  assert.equal(mc.totals.restoDirectCa, 5000)
  assert.equal(mc.totals.totalDayCa, 22000 + 1500 + 6880 + 5000)
  assert.equal(mc.totals.cash, 6000) // 1000 stay + 5000 direct POS
  assert.equal(mc.totals.card, 10000)
  assert.equal(mc.totals.transfer, 23000)
  assert.equal(mc.totals.expenses, 1500)

  // CSV formula neutralization (=CMD|calc must be prefixed with ')
  const csv = exportMainCouranteCsv(mc, 'fr')
  assert.ok(csv.includes("'=CMD|calc") || csv.includes("<b>Inject</b> =CMD|calc"), 'CSV output should include neutralized guest')
  // Check raw HTML escaping in Main Courante print
  const mcHtml = buildMainCouranteHtml(state, mc, t, 'fr')
  assert.doesNotMatch(mcHtml, /<b>Inject<\/b>/)
  assert.match(mcHtml, /Main courante journalière/)
})
