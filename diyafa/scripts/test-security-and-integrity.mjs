import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { hotelReducer } from '../src/storeReducer.js'
import { buildSeed } from '../src/seed.js'
import {
  cashReport,
  computeStats,
  csvCell,
  nightList,
  parseISO,
  safeLogoUrl,
  sanitizeSpreadsheetCell,
  taxPeriodReport,
} from '../src/utils.js'
import { buildExcel, buildFicheEtranger, buildPdfHtml, invoiceDoc } from '../src/reports.js'
import { buildEml } from '../src/mail.js'
import { makeSyncCode } from '../src/sync.js'
import { t } from '../src/i18n.js'

const require = createRequire(import.meta.url)
const sec = require('../electron/security.cjs')
const { createHotelDatabase } = require('../electron/database.cjs')

let passed = 0
async function test(name, fn) {
  await fn()
  passed += 1
  console.log('ok', name)
}

function makeBaseState(role = 'admin') {
  const seed = buildSeed('2026-10-01')
  const user = seed.users.find((u) => u.role === role) || { id: `u_${role}`, name: role, username: role, password: 'x', role }
  return {
    ...seed,
    today: '2026-10-01',
    lang: 'fr',
    theme: 'light',
    ui: 'xl',
    user,
    page: 'front',
    space: 'reception',
    spacePages: {},
    history: [],
    toast: null,
    rooms: [
      { id: 'r1', number: '101', typeId: 'std', floor: 1, condition: 'ready', capacity: 2 },
      { id: 'r2', number: '102', typeId: 'std', floor: 1, condition: 'ready', capacity: 2 },
    ],
    guests: [{ id: 'g1', firstName: 'Karim', lastName: 'Benali', phone: '0555000000' }],
    reservations: [
      {
        id: 'res1',
        guestId: 'g1',
        roomId: 'r1',
        checkIn: '2026-10-01',
        checkOut: '2026-10-04',
        status: 'confirmed',
        rate: 5000,
        nightRates: [
          { date: '2026-10-01', rate: 5000 },
          { date: '2026-10-02', rate: 7000 },
          { date: '2026-10-03', rate: 5000 },
        ],
        adults: 2,
        children: 0,
        mealPlan: 'ro',
        charges: [{ id: 'ch1', date: '2026-10-01', amount: 1000, qty: 1, desc: 'Café' }],
        payments: [{ id: 'p1', date: '2026-10-01', amount: 5000, method: 'cash' }],
      },
    ],
    cashMoves: [{ id: 'm1', date: '2026-10-01', type: 'out', cat: 'food', method: 'cash', amount: 1000 }],
    dayCloses: [],
    cashOpenings: { '2026-10-01': 2000 },
    restaurantTickets: [],
    maintenanceRequests: [],
    housekeepingTasks: [],
  }
}

// 1. Electron URL allowlist (shell.openExternal protection)
await test('external URL allowlist blocks dangerous schemes', () => {
  assert.equal(sec.isSafeExternalUrl('https://helys.dz/help'), true)
  assert.equal(sec.isSafeExternalUrl('http://example.com'), true)
  assert.equal(sec.isSafeExternalUrl('mailto:guest@example.com?subject=Hi'), true)
  assert.equal(sec.isSafeExternalUrl('file:///C:/Windows/System32/calc.exe'), false)
  assert.equal(sec.isSafeExternalUrl('javascript:alert(1)'), false)
  assert.equal(sec.isSafeExternalUrl('ms-msdt:/id PCWDiagnostic'), false)
  assert.equal(sec.isSafeExternalUrl('cmd://whoami'), false)
})

// 2. SSRF IP & DNS validation (ical:fetch protection)
await test('SSRF validator blocks localhost, loopback, RFC1918, metadata, and IPv6 local addresses', async () => {
  const blockedUrls = [
    'http://127.0.0.1:17432/hotel',
    'http://localhost:17432/hotel',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.1/admin',
    'http://192.168.1.1/router',
    'http://172.16.0.5/internal',
    'http://[::1]:17432/hotel',
    'http://[::ffff:127.0.0.1]/hotel',
    'http://0.0.0.0/',
    'http://printer.local/cal.ics',
    'file:///etc/passwd',
    'http://user:pass@example.com/cal.ics',
  ]
  for (const url of blockedUrls) {
    await assert.rejects(() => sec.validateRemoteFetchUrl(url), `expected blocked: ${url}`)
  }
  // DNS rebinding / private A-record check
  await assert.rejects(() => sec.validateRemoteFetchUrl('https://rebind.example.com/cal.ics', async () => [{ address: '127.0.0.1', family: 4 }]))
  await assert.rejects(() => sec.validateRemoteFetchUrl('https://rebind2.example.com/cal.ics', async () => [{ address: '169.254.169.254', family: 4 }]))
  // Public IP passes
  const okRes = await sec.validateRemoteFetchUrl('https://calendar.example.com/feed.ics', async () => [{ address: '93.184.216.34', family: 4 }])
  assert.equal(okRes.addresses[0].address, '93.184.216.34')
})

// 3. EML header injection & temp path traversal
await test('EML builder strips CRLF header injection and validates sender email', () => {
  const eml = sec.buildSafeEml({
    to: 'guest@example.com\r\nBcc: attacker@evil.com',
    from: 'hotel@example.com\r\nX-Injected: yes',
    subject: 'Facture\r\nBcc: spy@evil.com',
    html: '<p>Bonjour</p>',
  })
  assert.equal(eml, null, 'injected multi-token To address rejected')

  const eml2 = sec.buildSafeEml({
    to: 'guest@example.com',
    from: 'bad\r\nBcc: evil@evil.com',
    subject: 'Facture\r\nBcc: evil@evil.com',
    html: '<p>OK</p>',
  })
  assert.ok(eml2 && !eml2.includes('\r\nBcc:'), 'CRLF injection stripped from From/Subject')
  assert.ok(!eml2.includes('From:'), 'invalid From header omitted')

  const clientEml = buildEml({
    to: 'guest@example.com',
    from: 'hotel@dz.com\r\nBcc: leak@evil.com',
    subject: 'Sub\r\nInjected: 1',
    html: '<b>Hi</b>',
  })
  assert.ok(!clientEml.includes('\r\nBcc:'), 'client buildEml omits injected From')
})

await test('safeTempEmlPath blocks directory traversal outside temp dir', () => {
  const tmpDir = os.tmpdir()
  const p = sec.safeTempEmlPath(tmpDir, '../../Windows/System32/evil')
  assert.ok(p.startsWith(path.resolve(tmpDir) + path.sep), `escaped tempDir: ${p}`)
  assert.ok(!path.basename(p).includes('..'), 'no dot-dot segments remain')
  assert.ok(p.endsWith('.eml'))
})

// 4. Stored XSS neutralization in reports and safeLogoUrl
await test('malicious logo and payment refs are neutralized in printable HTML documents', () => {
  assert.equal(safeLogoUrl('x" onerror="alert(1)'), '')
  assert.equal(safeLogoUrl('javascript:alert(1)'), '')
  assert.equal(safeLogoUrl('data:image/svg+xml;base64,PHN2Zz4='), '')
  assert.equal(safeLogoUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=')
  assert.equal(safeLogoUrl('./logo.png?v=helys'), './logo.png?v=helys')

  const st = makeBaseState('admin')
  st.settings.logo = 'x" onerror="alert(1)'
  st.reservations[0].charges.push({ id: 'chx', date: '2026-10-01', amount: 100, qty: '<img src=x onerror=alert(1)>', desc: '<b>x</b>' })
  st.reservations[0].payments.push({ id: 'px', date: '2026-10-01', amount: 100, method: 'card', ref: '<script>alert(1)</script>' })

  const pdf = buildPdfHtml(st, t, 'fr')
  const fiche = buildFicheEtranger(st, st.guests[0], st.reservations[0], t, 'fr')
  const inv = invoiceDoc(st, st.reservations[0], t, 'fr').html
  for (const doc of [pdf, fiche, inv]) {
    assert.ok(!doc.includes('onerror="alert(1)"'), 'logo XSS payload stripped')
    assert.ok(!doc.includes('<script>alert(1)</script>'), 'script tag escaped')
    assert.ok(!doc.includes('<img src=x onerror=alert(1)>'), 'qty XSS payload escaped')
  }
})

// 5. Spreadsheet formula injection & CSV quoting
await test('CSV and XML Excel exports neutralize formula injection and quote delimiters', () => {
  assert.equal(sanitizeSpreadsheetCell('=CMD|\' /C calc\'!A0'), '\'=CMD|\' /C calc\'!A0')
  assert.equal(sanitizeSpreadsheetCell('+1+1'), '\'+1+1')
  assert.equal(sanitizeSpreadsheetCell('-2+3'), '\'-2+3')
  assert.equal(sanitizeSpreadsheetCell('@SUM(A1:A2)'), '\'@SUM(A1:A2)')
  assert.equal(csvCell('Benali; "VIP"\nLine2'), '"Benali; ""VIP""\nLine2"')
  assert.equal(csvCell('=HYPERLINK("http://evil")'), '"\'=HYPERLINK(""http://evil"")"')

  const st = makeBaseState('admin')
  st.guests[0].lastName = '=1+1'
  const xls = buildExcel(st, t, 'fr')
  assert.ok(xls.includes('>\'=1+1 Karim</Data>'), 'Excel XML prefixes leading = formula')
})

// 6. CLOSE_DAY cash-only theoretical accounting fix
await test('CLOSE_DAY computes theoretical cash drawer using cash-only flows, excluding card/transfer payments', () => {
  const st = makeBaseState('admin')
  // Add a 10,000 DA card payment on 2026-10-01 (should NOT increase physical cash drawer!)
  st.reservations[0].payments.push({ id: 'p_card', date: '2026-10-01', amount: 10000, method: 'card' })
  const rep = cashReport(st, '2026-10-01', '2026-10-01')
  // Opening 2000 + Cash in 5000 - Cash out 1000 = 6000 (card 10000 excluded from physical cash drawer)
  assert.equal(rep.theoretical, 6000)
  const closed = hotelReducer(st, { type: 'CLOSE_DAY', date: '2026-10-01', opening: 2000, counted: 6000 })
  assert.equal(closed.dayCloses.length, 1)
  assert.equal(closed.dayCloses[0].theoretical, 6000, 'theoretical matches cash-only drawer')
  assert.equal(closed.dayCloses[0].difference, 0, 'no fake 10000 DA cash shortage on card payments')
})

// 7. taxPeriodReport & computeStats honor per-night rates + safe date guards
await test('taxPeriodReport and computeStats use per-night nightRates and survive invalid dates', () => {
  const st = makeBaseState('admin')
  st.settings = { ...st.settings, taxEnabled: false, stayTaxEnabled: false, taxIncluded: true }
  st.reservations[0].status = 'checked_in'
  // Night 2026-10-02 has weekend rate 7000 (base rate is 5000)
  const tax = taxPeriodReport(st, '2026-10-02', '2026-10-02')
  assert.equal(tax.rows[0].room, 7000, 'taxPeriodReport uses rateOnNight 7000 instead of flat 5000')
  const stats = computeStats(st, '2026-10-02')
  assert.equal(stats.nightValue, 7000, 'computeStats nightValue uses rateOnNight 7000')
  // Invalid dates do not throw or infinite-loop
  assert.ok(Number.isNaN(parseISO('bad-date').getTime()))
  assert.deepEqual(nightList('invalid', '2026-10-05'), [])
})

// 8. RBAC enforcement in storeReducer
await test('RBAC blocks unauthorized roles from deleting stays, payments, rooms, or altering room rates', () => {
  const resto = makeBaseState('restaurant')
  const d1 = hotelReducer(resto, { type: 'DELETE_RESERVATION', id: 'res1' })
  assert.equal(d1.reservations.length, 1)
  assert.equal(d1.toast, 'noAccess')

  const d2 = hotelReducer(resto, { type: 'REMOVE_PAYMENT', id: 'res1', paymentId: 'p1' })
  assert.equal(d2.reservations[0].payments.length, 1)
  assert.equal(d2.toast, 'noAccess')

  const d3 = hotelReducer(resto, { type: 'DELETE_ROOM', id: 'r1' })
  assert.equal(d3.rooms.length, 2)
  assert.equal(d3.toast, 'noAccess')

  const hk = makeBaseState('housekeeping')
  const hkRoomEdit = hotelReducer(hk, { type: 'SET_ROOM', room: { id: 'r1', condition: 'cleaning', nightlyRate: 1, number: '999' } })
  assert.equal(hkRoomEdit.rooms[0].condition, 'cleaning', 'housekeeping can update room condition')
  assert.equal(hkRoomEdit.rooms[0].number, '101', 'housekeeping cannot alter room number')
  assert.equal(hkRoomEdit.rooms[0].nightlyRate, undefined, 'housekeeping cannot alter nightlyRate')
})

// 9. Closed-day immutability & positive amount validation
await test('closed-day immutability blocks payment/cash edits/deletes and rejects negative amounts', () => {
  let st = makeBaseState('admin')
  // Negative amounts rejected
  const negPay = hotelReducer(st, { type: 'ADD_PAYMENT', id: 'res1', payment: { amount: -500, method: 'cash' } })
  assert.equal(negPay.reservations[0].payments.length, 1, 'negative payment rejected')
  const negCash = hotelReducer(st, { type: 'ADD_CASH', move: { type: 'out', amount: -200 } })
  assert.equal(negCash.cashMoves.length, 1, 'negative cash move rejected')

  // Close the day
  st = hotelReducer(st, { type: 'CLOSE_DAY', date: '2026-10-01' })
  const remPay = hotelReducer(st, { type: 'REMOVE_PAYMENT', id: 'res1', paymentId: 'p1' })
  assert.equal(remPay.reservations[0].payments.length, 1, 'cannot remove payment from closed day')
  assert.equal(remPay.toast, 'dayClosed')

  const patchPay = hotelReducer(st, { type: 'PATCH_PAYMENT', id: 'res1', paymentId: 'p1', patch: { amount: 1 } })
  assert.equal(patchPay.reservations[0].payments[0].amount, 5000, 'cannot patch payment from closed day')
  assert.equal(patchPay.toast, 'dayClosed')

  const delCash = hotelReducer(st, { type: 'DELETE_CASH', id: 'm1' })
  assert.equal(delCash.cashMoves.length, 1, 'cannot delete cash move from closed day')
  assert.equal(delCash.toast, 'dayClosed')

  const openCash = hotelReducer(st, { type: 'SET_CASH_OPENING', date: '2026-10-01', amount: 9999 })
  assert.equal(openCash.cashOpenings['2026-10-01'], 2000, 'cannot alter opening on closed day')
})

// 10. State machine & overlap invariants + restaurant ticket room charge
await test('reservation state machine & restaurant room-charge prevent illegal transitions and double-billing', () => {
  let st = makeBaseState('reception')
  // Cannot checkout a confirmed stay that hasn't checked in
  const badOut = hotelReducer(st, { type: 'CHECKOUT', id: 'res1' })
  assert.equal(badOut.reservations[0].status, 'confirmed')
  assert.equal(badOut.rooms[0].condition, 'ready')

  // Cancel res1, book res2 on same room, then try to reactivate res1 -> blocked!
  st = hotelReducer(st, { type: 'APPLY_STATUS', id: 'res1', status: 'cancelled' })
  const badIn = hotelReducer(st, { type: 'CHECKIN', id: 'res1' })
  assert.equal(badIn.reservations[0].status, 'cancelled', 'cannot check-in cancelled stay')

  st = hotelReducer(st, {
    type: 'UPSERT_RESERVATION',
    res: { id: 'res2', guestId: 'g1', roomId: 'r1', checkIn: '2026-10-01', checkOut: '2026-10-03', status: 'confirmed', rate: 5000 },
  })
  assert.equal(st.reservations.length, 2)
  const reactivate = hotelReducer(st, { type: 'APPLY_STATUS', id: 'res1', status: 'confirmed' })
  assert.equal(reactivate.reservations.find((r) => r.id === 'res1').status, 'cancelled', 'reactivation overlap blocked')
  assert.equal(reactivate.toast, 'roomTaken')

  // Restaurant ticket: charge remaining unpaid balance ONLY to checked_in stay, never twice
  let restSt = makeBaseState('admin')
  restSt.reservations[0].status = 'checked_in'
  restSt.restaurantTickets = [{
    id: 'tk1',
    tableNo: 1,
    date: '2026-10-01',
    status: 'open',
    lines: [{ id: 'l1', desc: 'Dîner', amount: 3000, qty: 1 }],
    payments: [{ id: 'rp1', date: '2026-10-01', amount: 1000, method: 'cash' }],
  }]
  restSt = hotelReducer(restSt, { type: 'CHARGE_TICKET_ROOM', id: 'tk1', resId: 'res1' })
  const addedCharge = restSt.reservations[0].charges.find((c) => c.group === 'fb')
  assert.equal(addedCharge.amount, 2000, 'only unpaid remainder (3000 - 1000) charged to room')
  // Trying to charge again is a no-op
  const chargesBefore = restSt.reservations[0].charges.length
  const twice = hotelReducer(restSt, { type: 'CHARGE_TICKET_ROOM', id: 'tk1', resId: 'res1' })
  assert.equal(twice.reservations[0].charges.length, chargesBefore, 'double room-charge blocked')
})

// 11. IMPORT sanitization prevents session hijack & logo XSS
await test('IMPORT whitelists domain fields and cannot hijack user or store malicious logo', () => {
  const st = makeBaseState('admin')
  const imported = hotelReducer(st, {
    type: 'IMPORT',
    data: {
      settings: { hotelNameFr: 'Imported Hotel', setupComplete: true, logo: 'x" onerror="alert(1)' },
      rooms: [{ id: 'r9', number: '201', typeId: 'std', condition: 'ready' }],
      reservations: [],
      user: { id: 'evil', role: 'admin', username: 'hijacked' },
      today: '1999-01-01',
      diskPath: '/etc/shadow',
    },
  })
  assert.equal(imported.user.id, st.user.id, 'session user preserved')
  assert.equal(imported.today, st.today, 'today not overwritten by import')
  assert.equal(imported.settings.logo, '', 'malicious logo stripped on import')
})

// 12. makeSyncCode produces valid 8-digit non-zero-leading codes
await test('makeSyncCode generates valid 8-digit codes', () => {
  for (let i = 0; i < 20; i += 1) {
    const code = makeSyncCode()
    assert.match(code, /^[1-9]\d{7}$/)
  }
})

// 13. database.cjs serializes concurrent saves without transaction race
await test('database.cjs serializes concurrent save() calls cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helys-db-'))
  const filePath = path.join(tmpDir, 'HELYS.sqlite')
  let activeTx = false
  let storedPayload = null
  const fakeSqlLoader = async () => ({
    Database: class FakeDb {
      run(sql, params) {
        if (sql === 'BEGIN TRANSACTION') {
          if (activeTx) throw new Error('concurrent transaction overlap!')
          activeTx = true
        } else if (sql === 'COMMIT' || sql === 'ROLLBACK') {
          activeTx = false
        } else if (sql.startsWith('INSERT OR REPLACE INTO hotel_state')) {
          storedPayload = params[0]
        }
      }
      prepare() {
        return { run() {}, free() {} }
      }
      exec(sql) {
        if (sql.includes('SELECT payload') && storedPayload) {
          return [{ values: [[storedPayload]] }]
        }
        return []
      }
      export() {
        return Uint8Array.from([1, 2, 3, 4])
      }
    },
  })
  const db = createHotelDatabase({ filePath, legacyPath: '', wasmPath: '', sqlLoader: fakeSqlLoader })
  const p1 = JSON.stringify({ settings: { hotelNameFr: 'A' }, rooms: [{ id: 'r1' }] })
  const p2 = JSON.stringify({ settings: { hotelNameFr: 'B' }, rooms: [{ id: 'r2' }] })
  const [r1, r2] = await Promise.all([db.save(p1), db.save(p2)])
  assert.equal(r1, true)
  assert.equal(r2, true)
  assert.equal(await db.load(), p2)
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

console.log(`\n${passed} security & integrity tests OK`)
