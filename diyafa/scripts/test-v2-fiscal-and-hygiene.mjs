import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from '../node_modules/sql.js/dist/sql-wasm.js'

import { calcStampDutyDZ2026, folio, stampDuty, stampDutyText } from '../src/utils.js'
import { buildAccountingJournal, exportPcComptaCsv, exportSageCsv, g50MonthlyReport } from '../src/compliance.js'
import { invoiceDoc, receiptDoc } from '../src/reports.js'
import { generateHotel } from '../src/seed.js'
import { hotelReducer } from '../src/storeReducer.js'
import { t } from '../src/i18n.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

function makeFixtureState() {
  const base = generateHotel({
    hotelNameFr: 'Hôtel Atlas Royal',
    hotelNameAr: 'فندق أطلس رويال',
    city: 'Alger',
    rc: '16/00-0123456B00',
    nif: '000116001234567',
    nis: '000116009998887',
    ai: '16010123456',
    stars: 4,
    floors: 1,
    roomsPerFloor: 4,
    taxRate: 9,
    stayTax: 200,
    stampDutyEnabled: true,
    stampDutyMode: 'dz2026',
  })
  return {
    ...base,
    lang: 'fr',
    today: '2026-06-15',
    user: base.users[0],
    guests: [
      { id: 'g1', firstName: 'Amine', lastName: 'Khelifi', phone: '0550112233', nationality: 'Algérienne' },
      { id: 'g2', firstName: '=CMD()', lastName: 'Injected', phone: '0661223344', nationality: 'Française' },
    ],
    reservations: [
      {
        id: 'res_cash',
        guestId: 'g1',
        roomId: base.rooms[0].id,
        checkIn: '2026-06-10',
        checkOut: '2026-06-15', // 5 nights * 10,000 = 50,000 DA -> 1.5% stamp = 750 DA
        status: 'checked_in',
        adults: 1,
        children: 0,
        mealPlan: 'ro',
        rate: 10000,
        charges: [],
        payments: [{ id: 'p1', date: '2026-06-15', method: 'cash', amount: 50750, ref: '' }],
      },
      {
        id: 'res_bank',
        guestId: 'g2',
        roomId: base.rooms[1].id,
        checkIn: '2026-06-12',
        checkOut: '2026-06-14', // 2 nights * 10,000 = 20,000 DA -> cheque -> 0 DA stamp
        status: 'checked_out',
        adults: 2,
        children: 0,
        mealPlan: 'ro',
        rate: 10000,
        charges: [],
        payments: [{ id: 'p2', date: '2026-06-14', method: 'cheque', amount: 20000, ref: 'CHQ-778899' }],
      },
    ],
  }
}

test('Algerian 2026 3-tier cash stamp duty calculates exact legal brackets and exempts non-cash', () => {
  assert.deepEqual(calcStampDutyDZ2026(250), { amount: 0, rate: 0 })
  assert.deepEqual(calcStampDutyDZ2026(300), { amount: 5, rate: 1 })
  assert.deepEqual(calcStampDutyDZ2026(400), { amount: 5, rate: 1 })
  assert.deepEqual(calcStampDutyDZ2026(10000), { amount: 100, rate: 1 })
  assert.deepEqual(calcStampDutyDZ2026(30000), { amount: 300, rate: 1 })
  assert.deepEqual(calcStampDutyDZ2026(50000), { amount: 750, rate: 1.5 })
  assert.deepEqual(calcStampDutyDZ2026(100000), { amount: 1500, rate: 1.5 })
  assert.deepEqual(calcStampDutyDZ2026(150000), { amount: 3000, rate: 2 })

  const settings = { stampDutyEnabled: true, stampDutyMode: 'dz2026' }
  const cashRes = { payments: [{ method: 'cash', amount: 50750 }] }
  const cardRes = { payments: [{ method: 'card', amount: 50000 }] }
  const chqRes = { payments: [{ method: 'cheque', amount: 50000, ref: 'C1' }] }
  const trfRes = { payments: [{ method: 'transfer', amount: 50000, ref: 'V1' }] }

  const dCash = stampDuty(cashRes, settings, 50000)
  assert.equal(dCash.amount, 750)
  assert.equal(dCash.rate, 1.5)
  assert.equal(dCash.mode, 'dz2026')
  assert.equal(stampDuty(cardRes, settings, 50000).amount, 0)
  assert.equal(stampDuty(chqRes, settings, 50000).amount, 0)
  assert.equal(stampDuty(trfRes, settings, 50000).amount, 0)

  // Backward-compatible custom flat mode still works
  const legacySettings = { stampDutyEnabled: true, stampDutyRate: 1, stampDutyAmount: 50 }
  const dLegacy = stampDuty(cashRes, legacySettings, 50000)
  assert.equal(dLegacy.mode, 'custom')
  assert.equal(dLegacy.amount, 550)

  // Stamp text uses DZ 2026 label
  const st = makeFixtureState()
  const fo = folio(st.reservations[0], st.settings)
  assert.equal(fo.stamp, 750)
  assert.match(stampDutyText(fo, t, 'fr'), /1\.5 %.*DZ 2026/)
})

test('ADD_PAYMENT enforces mandatory bank reference on cheque and transfer payments', () => {
  const st = makeFixtureState()
  const noRefCheque = hotelReducer(st, {
    type: 'ADD_PAYMENT',
    id: 'res_cash',
    payment: { amount: 5000, method: 'cheque', ref: '' },
  })
  assert.equal(noRefCheque.toast, 'payRefRequired')
  assert.equal(noRefCheque.reservations[0].payments.length, 1)

  const blankRefTransfer = hotelReducer(st, {
    type: 'ADD_PAYMENT',
    id: 'res_cash',
    payment: { amount: 5000, method: 'transfer', ref: '   ' },
  })
  assert.equal(blankRefTransfer.toast, 'payRefRequired')
  assert.equal(blankRefTransfer.reservations[0].payments.length, 1)

  const validCheque = hotelReducer(st, {
    type: 'ADD_PAYMENT',
    id: 'res_cash',
    payment: { amount: 5000, method: 'cheque', ref: 'CHQ-2026-441' },
  })
  assert.equal(validCheque.reservations[0].payments.length, 2)
  assert.equal(validCheque.reservations[0].payments[1].ref, 'CHQ-2026-441')
})

test('Printed invoice and receipt include escaped RC, NIF, NIS, and AI legal mentions', () => {
  const st = makeFixtureState()
  st.settings.rc = '16/00-<script>xss</script>'
  const inv = invoiceDoc(st, st.reservations[0], t, 'fr')
  const rec = receiptDoc(st, st.reservations[0], t, 'fr')
  for (const html of [inv.html, rec.html]) {
    assert.ok(html.includes('RC: 16/00-&lt;script&gt;xss&lt;/script&gt;'))
    assert.ok(!html.includes('<script>xss</script>'))
    assert.ok(html.includes('NIF: 000116001234567'))
    assert.ok(html.includes('NIS: 000116009998887'))
    assert.ok(html.includes('AI: 16010123456'))
  }
})

test('G50 report and PC Compta / Sage SCF exports are strictly balanced and neutralize CSV formulas', () => {
  const st = makeFixtureState()
  const g50 = g50MonthlyReport(st, '2026-06-01', '2026-06-30')
  assert.equal(g50.caTtc, 70000)
  assert.equal(g50.stampDutyCashTotal, 750)
  assert.equal(g50.cashTotal, 50750)
  assert.equal(g50.bankTotal, 20000)
  assert.equal(g50.totalTaxesDue, g50.tvaCollected + g50.stayTaxTotal + g50.stampDutyCashTotal)
  assert.ok(g50.tvaCollected > 0)
  assert.ok(g50.stayTaxTotal > 0)

  const journal = buildAccountingJournal(st, '2026-06-01', '2026-06-30')
  assert.equal(journal.balanced, true)
  assert.equal(journal.totalDebit, journal.totalCredit)
  assert.ok(journal.totalDebit > 0)
  assert.ok(journal.entries.some((e) => e.account === '445800' && e.credit === 750))
  assert.ok(journal.entries.some((e) => e.account === '530000' && e.debit === 50750))
  assert.ok(journal.entries.some((e) => e.account === '512000' && e.debit === 20000))

  const pcCsv = exportPcComptaCsv(st, '2026-06-01', '2026-06-30')
  const sageCsv = exportSageCsv(st, '2026-06-01', '2026-06-30')
  assert.ok(pcCsv.startsWith('\uFEFFDate;Journal;Compte;Libelle;Debit;Credit;Piece'))
  assert.ok(sageCsv.startsWith('\uFEFFCodeJournal;DatePiece;CompteGeneral;CompteTiers;NumPiece;LibelleEcriture;Debit;Credit;Devise'))
  assert.ok(pcCsv.includes('15/06/2026'))
  assert.ok(sageCsv.includes(';DZD'))
  // No raw unquoted formula injection at start of any CSV cell
  for (const line of [...pcCsv.split('\n'), ...sageCsv.split('\n')]) {
    for (const cell of line.split(';')) {
      assert.ok(!/^"=|^=/.test(cell), `Unescaped formula cell found: ${cell}`)
    }
  }
})

test('Code hygiene: dead electron/main.js removed and zero grand-bassin references remain in src/', () => {
  assert.equal(fs.existsSync(path.join(rootDir, 'electron', 'main.js')), false)
  const srcDir = path.join(rootDir, 'src')
  const files = []
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name)
      if (ent.isDirectory()) walk(full)
      else if (/\.(js|jsx)$/.test(ent.name)) files.push(full)
    }
  }
  walk(srcDir)
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8')
    assert.ok(!/grand-bassin|gbhotel\.dz/i.test(content), `Found legacy single-hotel string in ${f}`)
  }
})

test('V2 relational SQLite schema executes cleanly and enforces bank ref + append-only audit triggers', async () => {
  const schemaPath = path.join(rootDir, 'v2', 'schema.sql')
  const sqlText = fs.readFileSync(schemaPath, 'utf8')
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(rootDir, 'node_modules', 'sql.js', 'dist', file),
  })
  const db = new SQL.Database()
  db.run(sqlText)

  // Seed minimal valid relational chain
  db.run(`INSERT INTO hotels (id, name_fr, rc, nif) VALUES ('h1', 'Hôtel Atlas', 'RC1', 'NIF1')`)
  db.run(`INSERT INTO room_types (id, hotel_id, name_fr, base_rate) VALUES ('rt1', 'h1', 'Standard', 8000)`)
  db.run(`INSERT INTO rooms (id, hotel_id, type_id, number) VALUES ('r101', 'h1', 'rt1', '101')`)
  db.run(`INSERT INTO guests (id, hotel_id, first_name, last_name) VALUES ('g1', 'h1', 'Ali', 'Ben')`)
  db.run(`INSERT INTO reservations (id, hotel_id, guest_id, room_id, check_in, check_out, nightly_rate) VALUES ('res1', 'h1', 'g1', 'r101', '2026-06-10', '2026-06-12', 8000)`)
  db.run(`INSERT INTO folios (id, reservation_id) VALUES ('f1', 'res1')`)

  // Cheque without bank_ref must fail CHECK constraint
  assert.throws(() => {
    db.run(`INSERT INTO payments (id, folio_id, idempotency_key, pay_date, method, amount, bank_ref) VALUES ('p1', 'f1', 'ik1', '2026-06-10', 'cheque', 8000, '')`)
  })
  // Valid cheque passes; duplicate idempotency_key fails UNIQUE constraint
  db.run(`INSERT INTO payments (id, folio_id, idempotency_key, pay_date, method, amount, bank_ref) VALUES ('p1', 'f1', 'ik1', '2026-06-10', 'cheque', 8000, 'CHQ-100')`)
  assert.throws(() => {
    db.run(`INSERT INTO payments (id, folio_id, idempotency_key, pay_date, method, amount, bank_ref) VALUES ('p2', 'f1', 'ik1', '2026-06-10', 'cash', 8000, '')`)
  })

  // Append-only audit_logs triggers block UPDATE and DELETE
  db.run(`INSERT INTO audit_logs (hotel_id, action, entity_type, entity_id, detail) VALUES ('h1', 'payment', 'payment', 'p1', '8000 DA')`)
  assert.throws(() => {
    db.run(`UPDATE audit_logs SET detail = 'tampered' WHERE id = 1`)
  }, /append-only/)
  assert.throws(() => {
    db.run(`DELETE FROM audit_logs WHERE id = 1`)
  }, /append-only/)

  db.close()
})
