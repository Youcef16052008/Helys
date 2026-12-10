import test from 'node:test'
import assert from 'node:assert/strict'

import { buildSeed } from '../src/seed.js'
import { hotelReducer, sanitizeHotelData } from '../src/storeReducer.js'
import { hotelNotifs } from '../src/utils.js'
import {
  buildApprovedRatesNoticeHtml,
  buildFireSafetyNoticeHtml,
  buildHouseRulesNoticeHtml,
  buildTpeReconciliationHtml,
  computeInventoryAudit,
  computeRecipeCost,
  computeTpeDaySummary,
  computeWeightedAvgCost,
  DECREE_19158_DOCS,
  evaluateComplianceDossier,
  exportStockAuditCsv,
  exportTpeReconciliationCsv,
} from '../src/phase2Operations.js'

function makeState(role = 'admin', today = '2026-06-15') {
  const seed = buildSeed(today)
  const user = seed.users.find((u) => u.role === role) || { id: `u_${role}`, name: role, role }
  return {
    ...seed,
    today,
    lang: 'fr',
    user,
    rooms: seed.rooms.length ? seed.rooms : [{ id: 'rm_101', number: '101', typeId: 'std', floor: 1, status: 'clean' }],
    tables: (seed.tables && seed.tables.length) ? seed.tables : [{ id: 't1', number: 1, status: 'free', covers: 0, ticketId: '', service: '' }],
    restaurantTickets: Array.isArray(seed.restaurantTickets) ? [...seed.restaurantTickets] : [],
    complianceDocs: [],
    stockItems: [],
    recipes: [],
    stockMoves: [],
    tpeReconciliations: [],
  }
}

test('Pillar 2A: Décret 19-158 compliance dossier tracks 7 mandatory docs, expiry alerts, RBAC & XSS-safe A4 notices', () => {
  let state = makeState('admin', '2026-06-15')

  // Initial dossier contains all 7 mandatory slots as missing
  const initial = evaluateComplianceDossier(state.complianceDocs, state.today)
  assert.equal(initial.items.length, DECREE_19158_DOCS.length)
  assert.equal(initial.totals.missingCount, 7)
  assert.equal(initial.totals.readinessPct, 0)

  // Reception cannot modify regulatory compliance dossier (RBAC)
  const recDenied = hotelReducer(makeState('reception', '2026-06-15'), {
    type: 'UPSERT_COMPLIANCE_DOC',
    doc: { code: 'authorization', refNumber: 'ARR-99' },
  })
  assert.equal(recDenied.toast, 'noAccess')

  // Admin records valid authorization, soon-expiring civil protection (10 days), and expired hygiene certificate
  state = hotelReducer(state, {
    type: 'UPSERT_COMPLIANCE_DOC',
    doc: {
      code: 'authorization',
      refNumber: 'ARR-16/2024-001',
      authority: 'Wilaya d’Alger',
      issueDate: '2024-01-10',
      expiryDate: '',
    },
  })
  state = hotelReducer(state, {
    type: 'UPSERT_COMPLIANCE_DOC',
    doc: {
      code: 'civilProtection',
      refNumber: 'PC-2025-88',
      authority: 'Protection Civile',
      issueDate: '2025-06-25',
      expiryDate: '2026-06-25',
    },
  })
  state = hotelReducer(state, {
    type: 'UPSERT_COMPLIANCE_DOC',
    doc: {
      code: 'hygieneWater',
      refNumber: 'DSP-2025-12',
      authority: 'DSP Alger',
      issueDate: '2025-05-01',
      expiryDate: '2026-05-01',
    },
  })

  const ev = evaluateComplianceDossier(state.complianceDocs, state.today)
  assert.equal(ev.totals.validCount, 1)
  assert.equal(ev.totals.expiringCount, 1)
  assert.equal(ev.totals.expiredCount, 1)
  assert.equal(ev.totals.missingCount, 4)
  assert.equal(ev.alerts.length, 2)

  // Notifications must raise a high-severity alert when any certificate is expired
  const notifs = hotelNotifs(state)
  const compNotif = notifs.find((n) => n.titleKey === 'notifComplianceAlert')
  assert.ok(compNotif)
  assert.equal(compNotif.level, 'bad')
  assert.equal(compNotif.n, 2)

  // Printable A4 notices must escape malicious hotel settings (XSS protection)
  state.settings.hotelNameFr = 'Hôtel <script>alert(1)</script> Atlas'
  state.settings.stayTax = 500
  state.settings.stayTaxEnabled = true
  const ratesHtml = buildApprovedRatesNoticeHtml(state, 'fr')
  const rulesHtml = buildHouseRulesNoticeHtml(state, 'fr')
  const fireHtml = buildFireSafetyNoticeHtml(state, 'fr')
  for (const html of [ratesHtml, rulesHtml, fireHtml]) {
    assert.ok(!html.includes('<script>alert(1)</script>'))
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  }
  assert.ok(ratesHtml.includes('500'))
  assert.ok(rulesHtml.includes('08-11'))
  assert.ok(fireHtml.includes('14 / 1021') && fireHtml.includes('1548') && fireHtml.includes('1055'))
})

test('Pillar 2B: Économat weighted average cost, recipes food cost, POS auto-deduction idempotency & shrinkage audit', () => {
  let state = makeState('admin', '2026-06-15')

  // Weighted average cost math check: 10 kg @ 1200 DA + 10 kg @ 1600 DA = 1400 DA/kg
  assert.equal(computeWeightedAvgCost(10, 1200, 10, 1600), 1400)

  // Add stock item: 10 kg Filet de boeuf @ 1200 DA/kg (minQty 4 kg)
  state = hotelReducer(state, {
    type: 'UPSERT_STOCK_ITEM',
    item: { id: 'stk_beef', name: '=CMD|beef', unit: 'kg', qty: 10, minQty: 4, unitCost: 1200, supplier: 'Boucherie' },
  })
  // Purchase 10 kg more @ 1600 DA/kg -> qty=20, PMP=1400 DA/kg
  state = hotelReducer(state, {
    type: 'RECORD_STOCK_MOVE',
    move: { stockItemId: 'stk_beef', type: 'purchase', qty: 10, unitCost: 1600, ref: 'BL-01' },
  })
  let beef = state.stockItems.find((i) => i.id === 'stk_beef')
  assert.equal(beef.qty, 20)
  assert.equal(beef.unitCost, 1400)

  // Link recipe to an F&B service (e.g., 0.25 kg beef per dish sold at 1000 DA -> materialCost=350 DA, foodCost=35%)
  const fbSvc = state.services.find((s) => s.group === 'fb') || { id: 'svc_grill', nameFr: 'Grillade', price: 1000, group: 'fb' }
  if (!state.services.some((s) => s.id === fbSvc.id)) state.services.push(fbSvc)
  state = hotelReducer(state, {
    type: 'UPSERT_RECIPE',
    recipe: {
      serviceId: fbSvc.id,
      serviceName: fbSvc.nameFr,
      ingredients: [{ stockItemId: 'stk_beef', qty: 0.25 }],
    },
  })
  const cost = computeRecipeCost(state.recipes[0], state.stockItems, 1000)
  assert.equal(cost.materialCost, 350)
  assert.equal(cost.foodCostPct, 35)
  assert.equal(cost.grossMargin, 650)

  // Open a POS table, add 4 portions of the dish, pay & close -> theoretical stock auto-deducts 1.0 kg (20 -> 19 kg)
  const tbl = state.tables[0]
  state = hotelReducer(state, { type: 'OPEN_TABLE', id: tbl.id, covers: 4, service: 'dinner' })
  const tk = state.restaurantTickets[0]
  state = hotelReducer(state, {
    type: 'ADD_TICKET_LINE',
    id: tk.id,
    line: { serviceId: fbSvc.id, desc: fbSvc.nameFr, amount: 1000, qty: 4, group: 'fb' },
  })
  state = hotelReducer(state, {
    type: 'PAY_TICKET',
    id: tk.id,
    payment: { amount: 4000, method: 'card' },
  })
  beef = state.stockItems.find((i) => i.id === 'stk_beef')
  assert.equal(beef.qty, 19)
  assert.equal(state.restaurantTickets[0].stockDeducted, true)
  assert.ok(state.stockMoves.some((m) => m.type === 'sale_deduct' && m.qtyDelta === -1))

  // Physical inventory audit: count 17 kg instead of 19 kg -> -2 kg (-10.5%) -> shrinkage 2800 DA & anomaly flagged!
  const audit = computeInventoryAudit(state.stockItems, { stk_beef: 17 })
  assert.equal(audit.rows[0].varianceQty, -2)
  assert.equal(audit.rows[0].varianceValue, -2800)
  assert.equal(audit.rows[0].anomaly, true)
  assert.equal(audit.totals.totalShrinkageValue, 2800)

  // CSV export neutralizes formula injection (=CMD|beef -> '=CMD|beef)
  const csv = exportStockAuditCsv(audit, 'fr')
  assert.ok(csv.includes("'=CMD|beef"))

  // Commit inventory count -> updates stock to 17 kg and records inventory_adjust move
  state = hotelReducer(state, { type: 'COMMIT_INVENTORY_COUNT', countedMap: { stk_beef: 17 }, ref: 'INV-JUNE' })
  assert.equal(state.stockItems.find((i) => i.id === 'stk_beef').qty, 17)
  assert.ok(state.stockMoves.some((m) => m.type === 'inventory_adjust' && m.qtyDelta === -2))

  // Low-stock notification triggers when stock drops <= minQty (4 kg)
  state = hotelReducer(state, { type: 'RECORD_STOCK_MOVE', move: { stockItemId: 'stk_beef', type: 'waste', qty: 14, note: 'Panne frigo' } })
  assert.equal(state.stockItems.find((i) => i.id === 'stk_beef').qty, 3)
  assert.ok(hotelNotifs(state).some((n) => n.titleKey === 'notifLowStock'))

  // RBAC: restaurant user cannot delete stock item, only settings/admin can
  const restoDel = hotelReducer({ ...state, user: state.users.find((u) => u.role === 'restaurant') }, {
    type: 'DELETE_STOCK_ITEM',
    id: 'stk_beef',
  })
  assert.equal(restoDel.toast, 'noAccess')
})

test('Pillar 2C: CIB/Edahabia TPE daily reconciliation reconciles Stays + POS card payments, flags variance & survives sanitize', () => {
  let state = makeState('admin', '2026-06-15')

  // Add a stay with 12,000 DA card payment today
  state.reservations.push({
    id: 'res_card_1',
    roomId: state.rooms[0].id,
    guestId: 'g_card_1',
    checkIn: '2026-06-15',
    checkOut: '2026-06-17',
    status: 'checked_in',
    rate: 12000,
    adults: 1,
    charges: [],
    payments: [{ id: 'p1', date: '2026-06-15', amount: 12000, method: 'card' }],
  })
  // Add a direct POS restaurant ticket with 3,500 DA card payment today
  state.restaurantTickets.push({
    id: 'tk_card_1',
    date: '2026-06-15',
    tableNo: 3,
    status: 'closed',
    lines: [{ id: 'l1', desc: 'Dîner', amount: 3500, qty: 1 }],
    payments: [{ id: 'p2', date: '2026-06-15', amount: 3500, method: 'card' }],
  })

  // Before reconciliation: system card total = 15,500 DA (12,000 stays + 3,500 POS), status = pending
  const before = computeTpeDaySummary(state, '2026-06-15')
  assert.equal(before.systemCardTotal, 15500)
  assert.equal(before.breakdown.stays, 12000)
  assert.equal(before.breakdown.restaurant, 3500)
  assert.equal(before.status, 'pending')

  // Save mismatching batch (10,000 CIB + 5,000 Edahabia = 15,000 vs 15,500 -> -500 DA variance)
  state = hotelReducer(state, {
    type: 'SAVE_TPE_RECONCILIATION',
    rec: {
      date: '2026-06-15',
      terminalId: 'TPE-01',
      batchRef: '=LOT-1',
      cibTotal: 10000,
      edahabiaTotal: 5000,
      txCount: 2,
      note: '<img src=x onerror=alert(1)>',
    },
  })
  const mismatch = computeTpeDaySummary(state, '2026-06-15')
  assert.equal(mismatch.status, 'mismatch')
  assert.equal(mismatch.variance, -500)

  // Save balanced batch (10,500 CIB + 5,000 Edahabia = 15,500 -> variance 0, balanced)
  state = hotelReducer(state, {
    type: 'SAVE_TPE_RECONCILIATION',
    rec: {
      date: '2026-06-15',
      terminalId: 'TPE-01',
      batchRef: '=LOT-2',
      cibTotal: 10500,
      edahabiaTotal: 5000,
      txCount: 2,
      note: '<script>xss</script>',
    },
  })
  const balanced = computeTpeDaySummary(state, '2026-06-15')
  assert.equal(balanced.status, 'balanced')
  assert.equal(balanced.variance, 0)

  // HTML print escapes XSS and CSV neutralizes formula
  const html = buildTpeReconciliationHtml(state, balanced, 'fr')
  assert.ok(!html.includes('<script>xss</script>'))
  assert.ok(html.includes('&lt;script&gt;xss&lt;/script&gt;'))
  const csv = exportTpeReconciliationCsv(state.tpeReconciliations, 'fr')
  assert.ok(csv.includes("'=LOT-2"))

  // RBAC: housekeeping cannot save TPE reconciliation
  const hkDenied = hotelReducer({ ...state, user: state.users.find((u) => u.role === 'housekeeping') }, {
    type: 'SAVE_TPE_RECONCILIATION',
    rec: { date: '2026-06-15', cibTotal: 1000, edahabiaTotal: 0 },
  })
  assert.equal(hkDenied.toast, 'noAccess')

  // Persistence round-trip via sanitizeHotelData preserves all Phase 2 collections
  const clean = sanitizeHotelData(state, '2026-06-15')
  assert.equal(clean.complianceDocs.length, 7)
  assert.equal(clean.tpeReconciliations.length, 1)
  assert.equal(clean.tpeReconciliations[0].status, 'balanced')
})
