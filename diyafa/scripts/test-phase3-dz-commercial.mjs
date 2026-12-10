import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrainingSeed } from '../src/compliance.js'
import { hotelReducer, sanitizeHotelData } from '../src/storeReducer.js'
import {
  buildChannelMatrixCsv,
  buildRoomIcalFeed,
  buildSatimOrdersCsv,
  buildSatimReceiptHtml,
  computeChannelAvailabilityMatrix,
  computeOperationalAdoptionScore,
  computeSatimDeposit,
  computeShiftChecklistProgress,
  computeStaffReadiness,
  ROLE_DRILLS,
  sanitizeSatimConfig,
  validateIcalUrl,
} from '../src/phase3Commercial.js'

function makeState(role = 'admin', today = '2026-06-15') {
  const seed = buildTrainingSeed(today)
  const user = seed.users.find((u) => u.role === role) || seed.users[0]
  return {
    ...seed,
    today,
    lang: 'fr',
    user,
    page: 'settings',
    space: 'admin',
  }
}

test('Pillar 3A: Bidirectional iCal export (zero PII), URL SSRF validation, anti-surbooking matrix & RBAC', () => {
  // 1. SSRF & protocol guard on external iCal URLs
  assert.equal(validateIcalUrl('https://ical.booking.com/v1/export?t=abc123').ok, true)
  assert.equal(validateIcalUrl('javascript:alert(1)').ok, false)
  assert.equal(validateIcalUrl('file:///etc/passwd').ok, false)
  assert.equal(validateIcalUrl('http://127.0.0.1:8080/cal.ics').ok, false)
  assert.equal(validateIcalUrl('http://localhost/cal.ics').ok, false)
  assert.equal(validateIcalUrl('http://169.254.169.254/latest/meta-data').ok, false)
  assert.equal(validateIcalUrl('http://192.168.1.20/internal.ics').ok, false)
  assert.equal(validateIcalUrl('http://10.0.0.5/internal.ics').ok, false)
  assert.equal(validateIcalUrl('http://172.16.0.1/internal.ics').ok, false)

  // 2. Outbound RFC 5545 .ics export with zero guest PII
  const state = makeState('admin', '2026-06-15')
  const room = state.rooms.find((r) => r.typeId !== 'staff' && r.typeId !== 'depot')
  const secretGuest = { id: 'g_secret', firstName: 'Karim', lastName: 'BenaliSecret', phone: '0555998877', idNumber: 'CIN-998877' }
  const resActive = { id: 'res_ics_1', guestId: secretGuest.id, roomId: room.id, checkIn: '2026-06-15', checkOut: '2026-06-18', status: 'confirmed' }
  const resCancelled = { id: 'res_ics_2', guestId: secretGuest.id, roomId: room.id, checkIn: '2026-06-20', checkOut: '2026-06-22', status: 'cancelled' }

  const ics = buildRoomIcalFeed({ ...room, condition: 'ooo' }, [resActive, resCancelled], { hotelNameFr: 'Hôtel El Djazaïr' })
  assert.ok(ics.includes('BEGIN:VCALENDAR'))
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20260615'))
  assert.ok(ics.includes('DTEND;VALUE=DATE:20260618'))
  assert.ok(!ics.includes('20260620'), 'cancelled stay must be excluded')
  assert.ok(ics.includes('Maintenance / Hors service'), 'OOO room must emit block event')
  assert.ok(!ics.includes('BenaliSecret'), 'guest lastName must never leak into .ics')
  assert.ok(!ics.includes('0555998877'), 'guest phone must never leak into .ics')
  assert.ok(!ics.includes('CIN-998877'), 'guest ID must never leak into .ics')

  // 3. RBAC: reception denied, admin allowed for channel rules & Stop-Sell
  const recState = makeState('reception', '2026-06-15')
  const denied = hotelReducer(recState, {
    type: 'UPSERT_STOP_SELL',
    stopSell: { channel: 'booking', from: '2026-06-15', to: '2026-06-17', reason: 'Aïd' },
  })
  assert.equal(denied.toast, 'noAccess')
  assert.equal((denied.stopSells || []).length, 0)

  let next = hotelReducer(state, {
    type: 'UPSERT_CHANNEL_RULE',
    rule: { id: 'booking', enabled: true, commissionPct: 16.5, autoStopSellAt: 2 },
  })
  next = hotelReducer(next, {
    type: 'UPSERT_STOP_SELL',
    stopSell: { channel: 'expedia', roomTypeId: room.typeId, from: '2026-06-15', to: '2026-06-16', reason: '=CMD|calc' },
  })
  assert.equal(next.channelRules.find((c) => c.id === 'booking').commissionPct, 16.5)
  assert.equal(next.stopSells.length, 1)

  const matrix = computeChannelAvailabilityMatrix(next, '2026-06-15', 7)
  assert.equal(matrix.dates.length, 7)
  const targetRow = matrix.rows.find((r) => r.roomTypeId === room.typeId)
  assert.ok(targetRow)
  assert.ok(targetRow.cells[0].stoppedChannels.includes('expedia'))

  // CSV formula neutralization
  const csv = buildChannelMatrixCsv({
    dates: ['2026-06-15'],
    rows: [{ nameFr: '=HYPERLINK("evil")', nameAr: 'X', cells: [{ freeRooms: 2, stoppedChannels: [] }] }],
  }, 'fr')
  assert.ok(csv.includes("'=HYPERLINK"))

  // Sanitize round-trip
  const clean = sanitizeHotelData(next, '2026-06-15')
  assert.equal(clean.stopSells.length, 1)
  assert.equal(clean.channelRules.find((c) => c.id === 'booking').commissionPct, 16.5)
})

test('Pillar 3B: SATIM gateway strips secrets, settles idempotently into folio, blocks prod public bypass & escapes XSS', () => {
  // 1. Secret stripping & returnUrl XSS guard
  const safeCfg = sanitizeSatimConfig({
    enabled: true,
    mode: 'sandbox',
    merchantId: 'M0160001',
    terminalId: 'E01001',
    depositPct: 30,
    returnUrl: 'javascript:alert(1)',
    password: 'TOP_SECRET_PASSWORD',
    apiSecret: 'sk_live_secret',
  })
  assert.equal(safeCfg.enabled, true)
  assert.equal(safeCfg.returnUrl, '')
  assert.equal(safeCfg.password, undefined)
  assert.equal(safeCfg.apiSecret, undefined)
  assert.equal(computeSatimDeposit(20000, 30), 6000)

  let state = makeState('admin', '2026-06-15')
  state = hotelReducer(state, {
    type: 'SAVE_SATIM_CONFIG',
    config: { enabled: true, mode: 'sandbox', merchantId: 'M016999', terminalId: 'E01099', depositPct: 30, autoConfirmOnPaid: true },
  })
  assert.equal(state.settings.satim.enabled, true)

  // Add an option reservation
  const room = state.rooms.find((r) => r.typeId !== 'staff' && r.typeId !== 'depot')
  const guest = state.guests[0]
  state = {
    ...state,
    reservations: [
      ...state.reservations,
      {
        id: 'res_satim_test',
        guestId: guest.id,
        roomId: room.id,
        checkIn: '2026-06-20',
        checkOut: '2026-06-22',
        adults: 2,
        children: 0,
        rate: 10000,
        status: 'option',
        payments: [],
        charges: [],
      },
    ],
  }

  // Create SATIM order
  state = hotelReducer(state, {
    type: 'CREATE_SATIM_ORDER',
    order: {
      id: 'sat_1',
      resId: 'res_satim_test',
      guestName: '<script>alert(1)</script> Karim',
      roomNumber: room.number,
      amountDzd: 6000,
      cardNetwork: 'EDAHABIA',
    },
  })
  assert.equal(state.satimOrders.length, 1)
  assert.equal(state.satimOrders[0].status, 'pending')

  // Settle as paid -> auto-posts card payment & upgrades option -> confirmed
  state = hotelReducer(state, { type: 'SETTLE_SATIM_ORDER', id: 'sat_1', status: 'paid', authCode: 'AUTH777' })
  const updatedRes = state.reservations.find((r) => r.id === 'res_satim_test')
  assert.equal(updatedRes.status, 'confirmed')
  assert.equal(updatedRes.payments.length, 1)
  assert.equal(updatedRes.payments[0].method, 'card')
  assert.equal(updatedRes.payments[0].amount, 6000)

  // Re-settling the same order must be strictly idempotent (never double-posts payment)
  const settledAgain = hotelReducer(state, { type: 'SETTLE_SATIM_ORDER', id: 'sat_1', status: 'paid', authCode: 'AUTH888' })
  assert.equal(settledAgain.reservations.find((r) => r.id === 'res_satim_test').payments.length, 1)

  // Security boundary: public web context CANNOT settle a production order!
  let prodState = hotelReducer(state, {
    type: 'SAVE_SATIM_CONFIG',
    config: { enabled: true, mode: 'production', merchantId: 'M016999', terminalId: 'E01099', depositPct: 30 },
  })
  prodState = hotelReducer({ ...prodState, user: null }, {
    type: 'CREATE_SATIM_ORDER',
    order: { id: 'sat_prod_1', resId: 'res_satim_test', guestName: 'Web Guest', amountDzd: 5000, cardNetwork: 'CIB' },
  }, { isPublicBook: true })
  assert.equal(prodState.satimOrders[0].mode, 'production')
  const blockedProdSettle = hotelReducer(prodState, {
    type: 'SETTLE_SATIM_ORDER',
    id: 'sat_prod_1',
    status: 'paid',
  }, { isPublicBook: true })
  assert.equal(blockedProdSettle.toast, 'noAccess')
  assert.equal(blockedProdSettle.satimOrders.find((o) => o.id === 'sat_prod_1').status, 'pending')

  // Printed SATIM receipt escapes XSS & includes mandatory SATIM fields
  const html = buildSatimReceiptHtml(state, state.satimOrders[0], 'fr')
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(html.includes('3020'))
  assert.ok(html.includes('AUTH777'))
  assert.ok(html.includes('EDAHABIA'))

  // CSV formula neutralization
  const csv = buildSatimOrdersCsv([{ ...state.satimOrders[0], guestName: '=2+2' }], 'fr')
  assert.ok(csv.includes("'=2+2"))
})

test('Pillar 3C: Anti-turnover team onboarding certification, shift checklists, adoption score & sanitize', () => {
  let state = makeState('reception', '2026-06-15')
  const recUser = state.user
  const adminUser = state.users.find((u) => u.role === 'admin')

  // Receptionist can toggle their own drill, NOT admin's drill
  const deniedOther = hotelReducer(state, {
    type: 'TOGGLE_STAFF_DRILL',
    userId: adminUser.id,
    drillId: ROLE_DRILLS.admin[0].id,
  })
  assert.equal(deniedOther.toast, 'noAccess')

  // Complete 4 of 5 reception drills (= 80% -> certified!)
  for (const drill of ROLE_DRILLS.reception.slice(0, 4)) {
    state = hotelReducer(state, { type: 'TOGGLE_STAFF_DRILL', userId: recUser.id, drillId: drill.id })
  }
  const readiness = computeStaffReadiness(state.users, state.staffOnboarding)
  const recRow = readiness.rows.find((r) => r.userId === recUser.id)
  assert.equal(recRow.pct, 80)
  assert.equal(recRow.certified, true)

  // Shift checklist toggle records user attribution
  state = hotelReducer(state, { type: 'TOGGLE_SHIFT_CHECK', date: '2026-06-15', shiftId: 'morning', itemId: 'm_deps' })
  const progress = computeShiftChecklistProgress(state.shiftChecklists, '2026-06-15', 'morning')
  assert.equal(progress.done, 1)
  assert.equal(progress.items.find((i) => i.id === 'm_deps').by, recUser.name)

  // Operational adoption score computes deterministically
  const adoption = computeOperationalAdoptionScore(state, '2026-06-15')
  assert.ok(adoption.score >= 0 && adoption.score <= 100)
  assert.equal(adoption.certifiedCount >= 1, true)

  // Survives sanitizeHotelData
  const clean = sanitizeHotelData(state, '2026-06-15')
  assert.equal(Object.keys(clean.staffOnboarding[recUser.id]).length, 4)
  assert.equal(clean.shiftChecklists['2026-06-15_morning'].m_deps.checked, true)
})
