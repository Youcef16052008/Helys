import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from '../../node_modules/sql.js/dist/sql-wasm.js'
import { cleanStr, isIsoDate, ROLES, uid } from './security.js'
import { nightDates } from './fiscal.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_SCHEMA_PATH = path.resolve(__dirname, '../schema.sql')
const WASM_DIR = path.resolve(__dirname, '../../node_modules/sql.js/dist')

let sqlModulePromise = null
function loadSqlJs() {
  if (!sqlModulePromise) {
    sqlModulePromise = initSqlJs({
      locateFile: (file) => path.join(WASM_DIR, file),
    })
  }
  return sqlModulePromise
}

export async function openHubDatabase(dbPath = ':memory:', options = {}) {
  const schemaPath = options.schemaPath || DEFAULT_SCHEMA_PATH
  const backupDir = options.backupDir || (dbPath && dbPath !== ':memory:' ? path.join(path.dirname(path.resolve(dbPath)), 'backups') : '')
  const SQL = await loadSqlJs()
  const isMemory = !dbPath || dbPath === ':memory:'
  const absDbPath = isMemory ? '' : path.resolve(dbPath)

  let db
  if (!isMemory && fs.existsSync(absDbPath)) {
    const buf = fs.readFileSync(absDbPath)
    db = new SQL.Database(new Uint8Array(buf))
  } else {
    db = new SQL.Database()
  }

  const schemaSql = fs.readFileSync(schemaPath, 'utf8')
  db.run('PRAGMA foreign_keys = ON;')
  db.run(schemaSql)
  db.run(`
    CREATE TABLE IF NOT EXISTS hotel_snapshots (
      hotel_id TEXT PRIMARY KEY REFERENCES hotels(id) ON DELETE CASCADE,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL
    );
  `)
  db.run(`
    CREATE TABLE IF NOT EXISTS satim_orders (
      id TEXT PRIMARY KEY,
      hotel_id TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
      reservation_id TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
      order_number TEXT NOT NULL UNIQUE,
      gateway_order_id TEXT NOT NULL DEFAULT '',
      card_network TEXT NOT NULL DEFAULT 'CIB' CHECK (card_network IN ('CIB', 'EDAHABIA')),
      amount_dzd INTEGER NOT NULL CHECK (amount_dzd > 0),
      mode TEXT NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'production')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled')),
      auth_code TEXT NOT NULL DEFAULT '',
      resp_code TEXT NOT NULL DEFAULT '',
      form_url TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      paid_at TEXT
    );
  `)

  let inTx = false

  function flush() {
    if (isMemory) return
    const dir = path.dirname(absDbPath)
    fs.mkdirSync(dir, { recursive: true })
    const tmp = `${absDbPath}.tmp`
    const data = Buffer.from(db.export())
    fs.writeFileSync(tmp, data)
    fs.renameSync(tmp, absDbPath)
  }

  if (!isMemory && !fs.existsSync(absDbPath)) {
    flush()
  }

  function all(sql, params = []) {
    const stmt = db.prepare(sql)
    try {
      stmt.bind(params)
      const rows = []
      while (stmt.step()) rows.push(stmt.getAsObject())
      return rows
    } finally {
      stmt.free()
    }
  }

  function get(sql, params = []) {
    const rows = all(sql, params)
    return rows.length ? rows[0] : null
  }

  function run(sql, params = []) {
    const stmt = db.prepare(sql)
    try {
      stmt.bind(params)
      stmt.step()
      const changes = db.getRowsModified()
      if (!inTx) flush()
      return { changes }
    } finally {
      stmt.free()
    }
  }

  function transaction(fn) {
    if (inTx) return fn()
    inTx = true
    db.run('BEGIN IMMEDIATE;')
    try {
      const result = fn()
      db.run('COMMIT;')
      inTx = false
      flush()
      return result
    } catch (err) {
      try { db.run('ROLLBACK;') } catch { /* ignore */ }
      inTx = false
      throw err
    }
  }

  function logAudit({ hotelId, userId = null, action, entityType = '', entityId = '', detail = '' }) {
    run(
      `INSERT INTO audit_logs (hotel_id, user_id, action, entity_type, entity_id, detail)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [hotelId, userId || null, cleanStr(action, 80), cleanStr(entityType, 60), cleanStr(entityId, 80), cleanStr(detail, 400)],
    )
  }

  function backupNow() {
    if (isMemory || !backupDir) return null
    fs.mkdirSync(backupDir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const target = path.join(backupDir, `helys-v2-${stamp}.sqlite`)
    const tmp = `${target}.tmp`
    fs.writeFileSync(tmp, Buffer.from(db.export()))
    fs.renameSync(tmp, target)
    return target
  }

  function allocateRoomNights(reservationId, roomId, checkIn, checkOut) {
    run('DELETE FROM room_allocations WHERE reservation_id = ?', [reservationId])
    const dates = nightDates(checkIn, checkOut)
    for (const d of dates) {
      run(
        `INSERT INTO room_allocations (id, reservation_id, room_id, stay_date)
         VALUES (?, ?, ?, ?)`,
        [uid('alloc'), reservationId, roomId, d],
      )
    }
  }

  function releaseRoomNights(reservationId) {
    run('DELETE FROM room_allocations WHERE reservation_id = ?', [reservationId])
  }

  /**
   * Migrates a V1 HELYS JSON export (diyafa_v9) into the normalized V2 SQLite schema.
   */
  function importV1HotelData(v1, { hashPassword }) {
    if (!v1 || typeof v1 !== 'object' || !v1.settings) {
      throw new Error('Invalid V1 hotel payload')
    }
    const s = v1.settings
    const hotelId = cleanStr(v1.hotelId || 'hotel_main', 64) || 'hotel_main'

    return transaction(() => {
      run(
        `INSERT INTO hotels (
           id, name_fr, name_ar, address_fr, address_ar, phone, email, rc, nif, nis, ai,
           stars, check_in_time, check_out_time, tax_enabled, tax_rate, tax_included,
           stay_tax_enabled, stay_tax, stamp_duty_enabled, stamp_duty_mode, invoice_prefix, invoice_seq
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name_fr = excluded.name_fr,
           name_ar = excluded.name_ar,
           address_fr = excluded.address_fr,
           address_ar = excluded.address_ar,
           phone = excluded.phone,
           email = excluded.email,
           rc = excluded.rc,
           nif = excluded.nif,
           nis = excluded.nis,
           ai = excluded.ai,
           stars = excluded.stars,
           check_in_time = excluded.check_in_time,
           check_out_time = excluded.check_out_time,
           tax_enabled = excluded.tax_enabled,
           tax_rate = excluded.tax_rate,
           tax_included = excluded.tax_included,
           stay_tax_enabled = excluded.stay_tax_enabled,
           stay_tax = excluded.stay_tax,
           stamp_duty_enabled = excluded.stamp_duty_enabled,
           stamp_duty_mode = excluded.stamp_duty_mode,
           invoice_prefix = excluded.invoice_prefix,
           invoice_seq = excluded.invoice_seq`,
        [
          hotelId,
          cleanStr(s.hotelNameFr || s.hotelNameAr || 'HELYS Hotel', 160),
          cleanStr(s.hotelNameAr || '', 160),
          cleanStr(s.addressFr || '', 240),
          cleanStr(s.addressAr || '', 240),
          cleanStr(s.phone || '', 60),
          cleanStr(s.email || '', 120),
          cleanStr(s.rc || '', 80),
          cleanStr(s.nif || '', 80),
          cleanStr(s.nis || '', 80),
          cleanStr(s.ai || '', 80),
          Math.min(5, Math.max(1, Number(s.stars) || 3)),
          cleanStr(s.checkInTime || '14:00', 10),
          cleanStr(s.checkOutTime || '12:00', 10),
          s.taxEnabled !== false ? 1 : 0,
          Math.max(0, Math.min(100, Number(s.taxRate) || 0)),
          s.taxIncluded !== false ? 1 : 0,
          s.stayTaxEnabled !== false ? 1 : 0,
          Math.max(0, Math.round(Number(s.stayTax) || 0)),
          s.stampDutyEnabled === true ? 1 : 0,
          s.stampDutyMode === 'custom' ? 'custom' : 'dz2026',
          cleanStr(s.invoicePrefix || 'FAC', 20) || 'FAC',
          Math.max(0, Math.round(Number(s.invoiceSeq) || 0)),
        ],
      )

      const users = Array.isArray(v1.users) ? v1.users : []
      for (const u of users) {
        const role = ROLES.includes(u.role) ? u.role : 'reception'
        const uname = cleanStr(u.username, 64)
        if (!uname) continue
        const existingUser = get('SELECT id FROM users WHERE hotel_id = ? AND username = ?', [hotelId, uname])
        if (existingUser) continue
        const pw = String(u.password || '')
        if (!pw && v1._skipUsersWithoutPassword) continue
        const pwHash = pw.startsWith('scrypt$') ? pw : hashPassword(pw.length >= 4 ? pw : 'helys123')
        run(
          `INSERT OR IGNORE INTO users (id, hotel_id, username, password_hash, full_name, role, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`,
          [cleanStr(u.id || uid('u'), 64), hotelId, uname, pwHash, cleanStr(u.name || uname, 120), role],
        )
      }

      const types = Array.isArray(v1.roomTypes) ? v1.roomTypes : []
      for (const tp of types) {
        run(
          `INSERT INTO room_types (id, hotel_id, name_fr, name_ar, capacity, base_rate, single_rate, weekend_rate, season_rate, color)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name_fr = excluded.name_fr,
             name_ar = excluded.name_ar,
             capacity = excluded.capacity,
             base_rate = excluded.base_rate,
             single_rate = excluded.single_rate,
             weekend_rate = excluded.weekend_rate,
             season_rate = excluded.season_rate,
             color = excluded.color`,
          [
            cleanStr(tp.id || uid('rt'), 64), hotelId,
            cleanStr(tp.nameFr || tp.id, 120), cleanStr(tp.nameAr || '', 120),
            Math.max(0, Math.round(Number(tp.capacity) || 2)),
            Math.max(0, Math.round(Number(tp.baseRate) || 0)),
            Math.max(0, Math.round(Number(tp.singleRate) || 0)),
            Math.max(0, Math.round(Number(tp.weekendRate) || 0)),
            Math.max(0, Math.round(Number(tp.seasonRate) || 0)),
            cleanStr(tp.color || '#3d6b54', 24),
          ],
        )
      }

      const floorSet = new Set()
      const rooms = Array.isArray(v1.rooms) ? v1.rooms : []
      for (const rm of rooms) {
        const flNum = Math.round(Number(rm.floor) || 1)
        const existingFloor = get('SELECT id FROM floors WHERE hotel_id = ? AND number = ?', [hotelId, flNum])
        const floorId = existingFloor?.id || `fl_${hotelId}_${flNum}`
        if (!existingFloor && !floorSet.has(flNum)) {
          floorSet.add(flNum)
          run(`INSERT OR IGNORE INTO floors (id, hotel_id, number, label) VALUES (?, ?, ?, ?)`, [floorId, hotelId, flNum, `Étage ${flNum}`])
        }
        const cond = ['ready', 'inspected', 'dirty', 'cleaning', 'ooo'].includes(rm.condition) ? rm.condition : 'ready'
        run(
          `INSERT INTO rooms (id, hotel_id, floor_id, type_id, number, capacity, condition, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             floor_id = excluded.floor_id,
             type_id = excluded.type_id,
             number = excluded.number,
             capacity = excluded.capacity,
             condition = excluded.condition,
             notes = excluded.notes`,
          [
            cleanStr(rm.id || uid('rm'), 64), hotelId, floorId, cleanStr(rm.typeId || types[0]?.id || 'std', 64),
            cleanStr(rm.number, 24), Math.max(0, Math.round(Number(rm.capacity) || 2)), cond, cleanStr(rm.notes || '', 300),
          ],
        )
      }

      const companies = Array.isArray(v1.companies) ? v1.companies : []
      for (const c of companies) {
        run(
          `INSERT INTO corporate_accounts (id, hotel_id, name, contact, phone, email, rc, nif, discount_pct, payment_terms, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             contact = excluded.contact,
             phone = excluded.phone,
             email = excluded.email,
             rc = excluded.rc,
             nif = excluded.nif,
             discount_pct = excluded.discount_pct,
             payment_terms = excluded.payment_terms,
             notes = excluded.notes`,
          [
            cleanStr(c.id || uid('cmp'), 64), hotelId, cleanStr(c.name, 160), cleanStr(c.contact || '', 120),
            cleanStr(c.phone || '', 60), cleanStr(c.email || '', 120), cleanStr(c.rc || '', 80), cleanStr(c.nif || '', 80),
            Math.max(0, Math.min(100, Number(c.discountPct) || 0)), cleanStr(c.paymentTerms || '30j', 40), cleanStr(c.notes || '', 300),
          ],
        )
      }

      const guests = Array.isArray(v1.guests) ? v1.guests : []
      for (const g of guests) {
        const idType = ['cin', 'passport', 'driver', 'other'].includes(g.idType) ? g.idType : 'cin'
        run(
          `INSERT INTO guests (id, hotel_id, first_name, last_name, phone, email, id_type, id_number, nationality, birth_date, city, country, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             first_name = excluded.first_name,
             last_name = excluded.last_name,
             phone = excluded.phone,
             email = excluded.email,
             id_type = excluded.id_type,
             id_number = excluded.id_number,
             nationality = excluded.nationality,
             birth_date = excluded.birth_date,
             city = excluded.city,
             country = excluded.country,
             notes = excluded.notes`,
          [
            cleanStr(g.id || uid('g'), 64), hotelId, cleanStr(g.firstName || 'Client', 100), cleanStr(g.lastName || '', 100),
            cleanStr(g.phone || '', 60), cleanStr(g.email || '', 120), idType, cleanStr(g.idNumber || '', 80),
            cleanStr(g.nationality || 'Algérienne', 80), cleanStr(g.birthDate || '', 20),
            cleanStr(g.city || '', 80), cleanStr(g.country || 'Algérie', 80), cleanStr(g.notes || '', 300),
          ],
        )
      }

      let importedReservations = 0
      const reservations = Array.isArray(v1.reservations) ? v1.reservations : []
      for (const r of reservations) {
        if (!isIsoDate(r.checkIn) || !isIsoDate(r.checkOut) || r.checkOut <= r.checkIn) continue
        const status = ['option', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show'].includes(r.status) ? r.status : 'confirmed'
        const mealPlan = ['ro', 'bb', 'hb', 'fb'].includes(r.mealPlan) ? r.mealPlan : 'bb'
        const resId = cleanStr(r.id || uid('res'), 64)
        run(
          `INSERT INTO reservations (
             id, hotel_id, guest_id, company_id, room_id, check_in, check_out, status,
             adults, children, meal_plan, nightly_rate, discount_pct, discount_amount, discount_reason, source, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             guest_id = excluded.guest_id,
             company_id = excluded.company_id,
             room_id = excluded.room_id,
             check_in = excluded.check_in,
             check_out = excluded.check_out,
             status = excluded.status,
             adults = excluded.adults,
             children = excluded.children,
             meal_plan = excluded.meal_plan,
             nightly_rate = excluded.nightly_rate,
             discount_pct = excluded.discount_pct,
             discount_amount = excluded.discount_amount,
             discount_reason = excluded.discount_reason,
             source = excluded.source,
             notes = excluded.notes`,
          [
            resId, hotelId, cleanStr(r.guestId, 64), r.companyId ? cleanStr(r.companyId, 64) : null,
            cleanStr(r.roomId, 64), r.checkIn, r.checkOut, status,
            Math.max(1, Math.round(Number(r.adults) || 1)), Math.max(0, Math.round(Number(r.children) || 0)),
            mealPlan, Math.max(0, Math.round(Number(r.rate) || 0)),
            Math.max(0, Math.min(100, Number(r.discountPercent) || 0)),
            Math.max(0, Math.round(Number(r.discountAmount) || 0)),
            cleanStr(r.discountReason || '', 200), cleanStr(r.source || 'direct', 40), cleanStr(r.notes || '', 500),
          ],
        )
        if (['option', 'confirmed', 'checked_in'].includes(status)) {
          try { allocateRoomNights(resId, cleanStr(r.roomId, 64), r.checkIn, r.checkOut) } catch { /* legacy overlap skipped */ }
        }
        const folioId = `fol_${resId}`
        run(`INSERT OR IGNORE INTO folios (id, reservation_id, status) VALUES (?, ?, 'open')`, [folioId, resId])
        for (const ch of r.charges || []) {
          const amt = Math.max(0, Math.round(Number(ch.amount) || 0))
          const qty = Math.max(1, Number(ch.qty) || 1)
          run(
            `INSERT OR IGNORE INTO folio_lines (id, folio_id, line_date, category, description, qty, unit_amount)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [cleanStr(ch.id || uid('fl'), 64), folioId, isIsoDate(ch.date) ? ch.date : r.checkIn, ch.group === 'fb' ? 'fb' : 'extra', cleanStr(ch.desc || 'Extra', 160), qty, amt],
          )
        }
        for (const p of r.payments || []) {
          const amt = Math.round(Number(p.amount) || 0)
          if (!amt) continue
          const method = ['cash', 'card', 'cheque', 'transfer', 'other'].includes(p.method) ? p.method : 'cash'
          const bankRef = cleanStr(p.ref || '', 80) || ((method === 'cheque' || method === 'transfer') ? 'MIGRATED-V1' : '')
          run(
            `INSERT OR IGNORE INTO payments (id, folio_id, idempotency_key, pay_date, method, amount, bank_ref, reason)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [cleanStr(p.id || uid('pay'), 64), folioId, cleanStr(p.idempotencyKey || `v1_${p.id || uid('ik')}`, 80), isIsoDate(p.date) ? p.date : r.checkIn, method, amt, bankRef, cleanStr(p.reason || p.note || '', 200)],
          )
        }
        importedReservations += 1
      }

      logAudit({ hotelId, action: 'migrate_v1', entityType: 'hotel', entityId: hotelId, detail: `Imported ${rooms.length} rooms, ${guests.length} guests, ${importedReservations} stays` })
      return { hotelId, rooms: rooms.length, guests: guests.length, reservations: importedReservations }
    })
  }

  function sanitizeSnapshotUsers(rawUsers, hotelId) {
    const dbUsers = all(
      'SELECT id, username, full_name, role FROM users WHERE hotel_id = ? AND is_active = 1 ORDER BY username',
      [hotelId],
    )
    if (dbUsers.length) {
      return dbUsers.map((u) => ({
        id: u.id,
        username: u.username,
        name: u.full_name || u.username,
        role: u.role,
        password: '',
      }))
    }
    return (Array.isArray(rawUsers) ? rawUsers : []).map((u) => ({
      id: cleanStr(u?.id || uid('u'), 64),
      username: cleanStr(u?.username || '', 64),
      name: cleanStr(u?.name || u?.username || '', 120),
      role: ROLES.includes(u?.role) ? u.role : 'reception',
      password: '',
    }))
  }

  function synthesizeStateFromTables(hotelId) {
    const h = get('SELECT * FROM hotels WHERE id = ?', [hotelId])
    if (!h) return null
    const floors = new Map(all('SELECT id, number FROM floors WHERE hotel_id = ?', [hotelId]).map((f) => [f.id, f.number]))
    const roomTypes = all('SELECT * FROM room_types WHERE hotel_id = ?', [hotelId]).map((tp) => ({
      id: tp.id,
      nameFr: tp.name_fr,
      nameAr: tp.name_ar || tp.name_fr,
      capacity: tp.capacity,
      baseRate: tp.base_rate,
      singleRate: tp.single_rate || 0,
      weekendRate: tp.weekend_rate || 0,
      seasonRate: tp.season_rate || 0,
      color: tp.color || '#0F766E',
    }))
    const rooms = all('SELECT * FROM rooms WHERE hotel_id = ? ORDER BY number', [hotelId]).map((rm) => ({
      id: rm.id,
      number: rm.number,
      floor: floors.get(rm.floor_id) || 1,
      typeId: rm.type_id,
      capacity: rm.capacity || 2,
      condition: rm.condition || 'ready',
      notes: rm.notes || '',
    }))
    const companies = all('SELECT * FROM corporate_accounts WHERE hotel_id = ?', [hotelId]).map((c) => ({
      id: c.id,
      name: c.name,
      contact: c.contact || '',
      phone: c.phone || '',
      email: c.email || '',
      rc: c.rc || '',
      nif: c.nif || '',
      discountPct: c.discount_pct || 0,
      paymentTerms: c.payment_terms || '30j',
      notes: c.notes || '',
    }))
    const guests = all('SELECT * FROM guests WHERE hotel_id = ?', [hotelId]).map((g) => ({
      id: g.id,
      firstName: g.first_name,
      lastName: g.last_name || '',
      phone: g.phone || '',
      email: g.email || '',
      idType: g.id_type || 'cin',
      idNumber: g.id_number || '',
      nationality: g.nationality || 'Algérienne',
      birthDate: g.birth_date || '',
      city: g.city || '',
      country: g.country || 'Algérie',
      notes: g.notes || '',
    }))
    const reservations = all('SELECT * FROM reservations WHERE hotel_id = ?', [hotelId]).map((r) => {
      const fol = get('SELECT * FROM folios WHERE reservation_id = ?', [r.id])
      const lines = fol ? all('SELECT * FROM folio_lines WHERE folio_id = ?', [fol.id]) : []
      const pays = fol ? all('SELECT * FROM payments WHERE folio_id = ? ORDER BY pay_date, created_at', [fol.id]) : []
      const inv = fol ? get('SELECT * FROM invoices WHERE folio_id = ?', [fol.id]) : null
      return {
        id: r.id,
        guestId: r.guest_id,
        companyId: r.company_id || '',
        roomId: r.room_id,
        checkIn: r.check_in,
        checkOut: r.check_out,
        status: r.status,
        adults: r.adults || 1,
        children: r.children || 0,
        mealPlan: r.meal_plan || 'bb',
        rate: r.nightly_rate || 0,
        discountPercent: r.discount_pct || 0,
        discountAmount: r.discount_amount || 0,
        discountReason: r.discount_reason || '',
        source: r.source || 'direct',
        notes: r.notes || '',
        invoiceNumber: inv?.invoice_no || '',
        charges: lines.map((l) => ({
          id: l.id,
          date: l.line_date,
          desc: l.description,
          group: l.category === 'fb' ? 'fb' : 'extra',
          qty: l.qty || 1,
          amount: l.unit_amount || 0,
        })),
        payments: pays.map((p) => ({
          id: p.id,
          date: p.pay_date,
          method: p.method,
          amount: p.amount,
          ref: p.bank_ref || '',
          note: p.reason || '',
          idempotencyKey: p.idempotency_key || '',
        })),
      }
    })
    const complaints = all('SELECT * FROM complaints WHERE hotel_id = ? ORDER BY created_at DESC', [hotelId]).map((c) => ({
      id: c.id,
      reservationId: c.reservation_id || '',
      guestId: c.guest_id || '',
      category: c.category || 'other',
      department: c.department || 'reception',
      description: c.description || '',
      paperRegisterRef: c.paper_register_ref || '',
      status: c.status || 'open',
      createdAt: c.created_at,
    }))
    return {
      settings: {
        setupComplete: true,
        hotelNameFr: h.name_fr,
        hotelNameAr: h.name_ar || h.name_fr,
        addressFr: h.address_fr || '',
        addressAr: h.address_ar || '',
        phone: h.phone || '',
        email: h.email || '',
        rc: h.rc || '',
        nif: h.nif || '',
        nis: h.nis || '',
        ai: h.ai || '',
        stars: h.stars || 3,
        checkInTime: h.check_in_time || '14:00',
        checkOutTime: h.check_out_time || '12:00',
        taxEnabled: Boolean(h.tax_enabled),
        taxRate: Number(h.tax_rate) || 9,
        taxIncluded: Boolean(h.tax_included),
        ttcPrices: Boolean(h.tax_included),
        stayTaxEnabled: Boolean(h.stay_tax_enabled),
        stayTax: Number(h.stay_tax) || 0,
        stampDutyEnabled: Boolean(h.stamp_duty_enabled),
        stampDutyMode: h.stamp_duty_mode || 'dz2026',
        invoicePrefix: h.invoice_prefix || 'FAC',
        invoiceSeq: Number(h.invoice_seq) || 0,
        currency: 'DZD',
        colorTheme: 'lagoon',
      },
      users: sanitizeSnapshotUsers([], hotelId),
      roomTypes,
      rooms,
      companies,
      guests,
      reservations,
      complaints,
      services: [],
      cashMoves: [],
      audit: [],
      dayCloses: [],
      groups: [],
      handovers: [],
      lostItems: [],
      tables: [],
      restaurantTickets: [],
      cashOpenings: {},
      housekeepingTasks: [],
      maintenanceRequests: [],
      tourismExports: [],
    }
  }

  function exportHotelState(hotelId) {
    const snap = get('SELECT version, updated_at, updated_by, payload_json FROM hotel_snapshots WHERE hotel_id = ?', [hotelId])
    if (snap && snap.payload_json) {
      try {
        const parsed = JSON.parse(snap.payload_json)
        parsed.users = sanitizeSnapshotUsers(parsed.users, hotelId)
        return {
          version: Number(snap.version) || 1,
          updatedAt: snap.updated_at,
          updatedBy: snap.updated_by || '',
          data: parsed,
        }
      } catch { /* fall through to relational synthesis */ }
    }
    const synthesized = synthesizeStateFromTables(hotelId)
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy: '',
      data: synthesized,
    }
  }

  function saveHotelState(hotelId, rawPayload, { expectedVersion = null, updatedBy = '', hashPassword } = {}) {
    if (!rawPayload || typeof rawPayload !== 'object' || !rawPayload.settings) {
      throw new Error('Invalid state payload')
    }
    return transaction(() => {
      const existing = get('SELECT version FROM hotel_snapshots WHERE hotel_id = ?', [hotelId])
      const currentVersion = existing ? Number(existing.version) || 1 : 1
      if (expectedVersion != null && Number.isFinite(Number(expectedVersion)) && Number(expectedVersion) !== currentVersion) {
        return { conflict: true, current: exportHotelState(hotelId) }
      }
      const nextVersion = existing ? currentVersion + 1 : 2
      const safePayload = {
        ...rawPayload,
        users: sanitizeSnapshotUsers(rawPayload.users, hotelId),
      }
      // Keep core relational V2 tables synchronized alongside snapshot
      importV1HotelData(
        { ...safePayload, hotelId, _skipUsersWithoutPassword: true },
        { hashPassword },
      )
      const serialized = JSON.stringify(safePayload)
      run(
        `INSERT INTO hotel_snapshots (hotel_id, version, updated_at, updated_by, payload_json)
         VALUES (?, ?, datetime('now'), ?, ?)
         ON CONFLICT(hotel_id) DO UPDATE SET
           version = excluded.version,
           updated_at = excluded.updated_at,
           updated_by = excluded.updated_by,
           payload_json = excluded.payload_json`,
        [hotelId, nextVersion, cleanStr(updatedBy, 80), serialized],
      )
      logAudit({
        hotelId,
        action: 'state_sync',
        entityType: 'hotel',
        entityId: hotelId,
        detail: `v${nextVersion} by ${cleanStr(updatedBy, 64)}`,
      })
      return {
        conflict: false,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      }
    })
  }

  function close() {
    flush()
    db.close()
  }

  return {
    all,
    get,
    run,
    transaction,
    flush,
    backupNow,
    logAudit,
    allocateRoomNights,
    releaseRoomNights,
    importV1HotelData,
    exportHotelState,
    saveHotelState,
    close,
    dbPath: absDbPath || ':memory:',
  }
}
