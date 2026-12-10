import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHubServer } from '../v2/hub/server.js'

async function api(baseUrl, method, pathname, { token = '', body = null, headers = {} } = {}) {
  const reqHeaders = { ...headers }
  if (token) reqHeaders.Authorization = `Bearer ${token}`
  if (body !== null) reqHeaders['Content-Type'] = 'application/json'
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: reqHeaders,
    body: body !== null ? JSON.stringify(body) : undefined,
  })
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) {
    const data = await res.json()
    return { status: res.status, headers: res.headers, data, raw: null }
  }
  const raw = Buffer.from(await res.arrayBuffer())
  return { status: res.status, headers: res.headers, data: raw.toString('utf8'), raw }
}

test('HELYS V2 LAN Hub end-to-end: bootstrap, auth/RBAC, atomic booking, 2026 fiscal, cash close, exports, audit, restart persistence & V1 migration', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helys-v2-hub-test-'))
  const dbPath = path.join(tmpDir, 'helys-v2.sqlite')
  const backupDir = path.join(tmpDir, 'backups')
  let hub = null
  let hub2 = null
  let hubMig = null

  try {
    hub = await createHubServer({
      host: '127.0.0.1',
      port: 0,
      dbPath,
      backupDir,
      maxLoginAttempts: 3,
      rateBlockMs: 60_000,
    })
    const { url } = await hub.start()

    // 1. Health check before bootstrap
    const h0 = await api(url, 'GET', '/api/v2/health')
    assert.equal(h0.status, 200)
    assert.equal(h0.data.ok, true)
    assert.equal(h0.data.initialized, false)

    // 2. Bootstrap hotel + multi-role accounts
    const boot = await api(url, 'POST', '/api/v2/bootstrap', {
      body: {
        hotelNameFr: 'Hôtel El Aurassi Test',
        hotelNameAr: 'فندق الأوراسي',
        rc: '16/00-0123456B24',
        nif: '002416012345678',
        nis: '002416012345678',
        ai: '16102345678',
        stars: 4,
        floors: 1,
        roomsPerFloor: 3,
        baseRate: 10000,
        taxEnabled: true,
        taxRate: 9,
        taxIncluded: true,
        stayTaxEnabled: true,
        stayTax: 100,
        stampDutyEnabled: true,
        stampDutyMode: 'dz2026',
        invoicePrefix: 'FAC',
        adminUsername: 'admin',
        adminPassword: 'AdminPassword!2026',
        users: [
          { username: 'recep1', password: 'RecepPassword1', fullName: 'Nadia Réception', role: 'reception' },
          { username: 'compta1', password: 'ComptaPassword1', fullName: 'Karim Comptable', role: 'accountant' },
          { username: 'hk1', password: 'HousePassword1', fullName: 'Samira Gouvernante', role: 'housekeeping' },
          { username: 'maint1', password: 'MaintPassword1', fullName: 'Youssef Tech', role: 'maintenance' },
        ],
      },
    })
    assert.equal(boot.status, 201)
    assert.equal(boot.data.roomCount, 3)

    // Second bootstrap must be rejected with 409
    const bootAgain = await api(url, 'POST', '/api/v2/bootstrap', {
      body: { hotelNameFr: 'Duplicate', adminPassword: 'Password123' },
    })
    assert.equal(bootAgain.status, 409)
    assert.equal(bootAgain.data.error, 'ALREADY_INITIALIZED')

    // 3. Authentication & logout revocation (verify before triggering rate limiter)
    const loginAdmin = await api(url, 'POST', '/api/v2/auth/login', {
      body: { username: 'admin', password: 'AdminPassword!2026' },
    })
    assert.equal(loginAdmin.status, 200)
    assert.ok(loginAdmin.data.token)
    assert.equal(loginAdmin.data.user.role, 'admin')
    const adminToken = loginAdmin.data.token

    const meRes = await api(url, 'GET', '/api/v2/auth/me', { token: adminToken })
    assert.equal(meRes.status, 200)
    assert.equal(meRes.data.user.username, 'admin')

    // Login other roles
    const loginRecep = await api(url, 'POST', '/api/v2/auth/login', {
      body: { username: 'recep1', password: 'RecepPassword1' },
    })
    assert.equal(loginRecep.status, 200)
    const recepToken = loginRecep.data.token

    const loginCompta = await api(url, 'POST', '/api/v2/auth/login', {
      body: { username: 'compta1', password: 'ComptaPassword1' },
    })
    assert.equal(loginCompta.status, 200)
    const comptaToken = loginCompta.data.token

    const loginHk = await api(url, 'POST', '/api/v2/auth/login', {
      body: { username: 'hk1', password: 'HousePassword1' },
    })
    assert.equal(loginHk.status, 200)
    const hkToken = loginHk.data.token

    const loginMaint = await api(url, 'POST', '/api/v2/auth/login', {
      body: { username: 'maint1', password: 'MaintPassword1' },
    })
    assert.equal(loginMaint.status, 200)
    const maintToken = loginMaint.data.token

    // Logout revokes token immediately
    const tempLogin = await api(url, 'POST', '/api/v2/auth/login', {
      body: { username: 'recep1', password: 'RecepPassword1' },
    })
    const tempToken = tempLogin.data.token
    const out = await api(url, 'POST', '/api/v2/auth/logout', { token: tempToken })
    assert.equal(out.status, 200)
    const reused = await api(url, 'GET', '/api/v2/auth/me', { token: tempToken })
    assert.equal(reused.status, 401)

    // Unauthenticated call returns 401
    const unauth = await api(url, 'GET', '/api/v2/rooms')
    assert.equal(unauth.status, 401)

    // 4. RBAC matrix checks
    const recepG50 = await api(url, 'GET', '/api/v2/reports/g50?from=2026-05-01&to=2026-05-31', { token: recepToken })
    assert.equal(recepG50.status, 403)
    const recepAcc = await api(url, 'GET', '/api/v2/reports/accounting?from=2026-05-01&to=2026-05-31', { token: recepToken })
    assert.equal(recepAcc.status, 403)
    const recepHotel = await api(url, 'PATCH', '/api/v2/hotel', { token: recepToken, body: { nameFr: 'Hacked' } })
    assert.equal(recepHotel.status, 403)
    const recepAudit = await api(url, 'GET', '/api/v2/audit', { token: recepToken })
    assert.equal(recepAudit.status, 403)

    const hkRooms = await api(url, 'GET', '/api/v2/rooms', { token: hkToken })
    assert.equal(hkRooms.status, 200)
    assert.equal(hkRooms.data.rooms.length, 3)
    assert.equal(hkRooms.data.rooms[0].base_rate, undefined, 'Housekeeping rooms list must not expose financial rates')

    const hkG50 = await api(url, 'GET', '/api/v2/reports/g50?from=2026-05-01&to=2026-05-31', { token: hkToken })
    assert.equal(hkG50.status, 403)

    // 5. Guest creation (including formula injection test payload in name!) + Atomic reservation
    const gCreate = await api(url, 'POST', '/api/v2/guests', {
      token: recepToken,
      body: {
        firstName: '=CMD|calc',
        lastName: 'Benali',
        phone: '0550112233',
        idType: 'passport',
        idNumber: 'P99887766',
        nationality: 'Française',
      },
    })
    assert.equal(gCreate.status, 201)
    const guestId = gCreate.data.guest.id

    // 5 nights x 10,000 DA = 50,000 DA (30,001..100,000 DA => 1.5% = 750 DA cash stamp duty!)
    const rCreate = await api(url, 'POST', '/api/v2/reservations', {
      token: recepToken,
      body: {
        guestId,
        roomId: 'r101',
        checkIn: '2026-05-10',
        checkOut: '2026-05-15',
        adults: 2,
        nightlyRate: 10000,
      },
    })
    assert.equal(rCreate.status, 201)
    const resId = rCreate.data.reservation.id
    assert.equal(rCreate.data.reservation.version, 1)

    // Housekeeping must be blocked from reading folio
    const hkFolio = await api(url, 'GET', `/api/v2/reservations/${resId}/folio`, { token: hkToken })
    assert.equal(hkFolio.status, 403)

    // Overlapping reservation on same room r101 must fail atomically with 409 ROOM_CONFLICT
    const rOverlap = await api(url, 'POST', '/api/v2/reservations', {
      token: recepToken,
      body: {
        guestId,
        roomId: 'r101',
        checkIn: '2026-05-13',
        checkOut: '2026-05-17',
        adults: 1,
        nightlyRate: 10000,
      },
    })
    assert.equal(rOverlap.status, 409)
    assert.equal(rOverlap.data.error, 'ROOM_CONFLICT')

    // Optimistic concurrency lock: stale version fails 409; valid version increments to 2
    const stalePatch = await api(url, 'PATCH', `/api/v2/reservations/${resId}`, {
      token: recepToken,
      body: { version: 99, notes: 'Stale write' },
    })
    assert.equal(stalePatch.status, 409)
    assert.equal(stalePatch.data.error, 'VERSION_CONFLICT')

    const validPatch = await api(url, 'PATCH', `/api/v2/reservations/${resId}`, {
      token: recepToken,
      body: { version: 1, notes: 'VIP late arrival' },
    })
    assert.equal(validPatch.status, 200)
    assert.equal(validPatch.data.reservation.version, 2)

    // 6. Check-in, idempotent cash payment + 2026 3-tier stamp duty, cheque bankRef validation & reversal
    const ci = await api(url, 'POST', `/api/v2/reservations/${resId}/checkin`, { token: recepToken })
    assert.equal(ci.status, 200)
    assert.equal(ci.data.reservation.status, 'checked_in')

    const payCash = await api(url, 'POST', `/api/v2/reservations/${resId}/payments`, {
      token: recepToken,
      body: {
        amount: 50750,
        method: 'cash',
        date: '2026-05-10',
        idempotencyKey: 'ik_cash_stay_1',
      },
    })
    assert.equal(payCash.status, 201)
    assert.equal(payCash.data.replayed, false)
    assert.equal(payCash.data.summary.gross, 50000)
    assert.equal(payCash.data.summary.stamp, 750)
    assert.equal(payCash.data.summary.stampRate, 1.5)
    assert.equal(payCash.data.summary.due, 0)

    // Replaying exact same idempotencyKey returns 200 replayed:true without creating a second row
    const payCashReplay = await api(url, 'POST', `/api/v2/reservations/${resId}/payments`, {
      token: recepToken,
      body: {
        amount: 50750,
        method: 'cash',
        date: '2026-05-10',
        idempotencyKey: 'ik_cash_stay_1',
      },
    })
    assert.equal(payCashReplay.status, 200)
    assert.equal(payCashReplay.data.replayed, true)
    assert.equal(payCashReplay.data.payment.id, payCash.data.payment.id)

    // Cheque without bankRef must fail 400 BANK_REF_REQUIRED
    const badCheque = await api(url, 'POST', `/api/v2/reservations/${resId}/payments`, {
      token: recepToken,
      body: { amount: 2000, method: 'cheque', date: '2026-05-10' },
    })
    assert.equal(badCheque.status, 400)
    assert.equal(badCheque.data.error, 'BANK_REF_REQUIRED')

    // Record valid cheque then reverse it (non-destructive)
    const okCheque = await api(url, 'POST', `/api/v2/reservations/${resId}/payments`, {
      token: recepToken,
      body: { amount: 2000, method: 'cheque', bankRef: 'CHQ-BNA-8842', date: '2026-05-10', idempotencyKey: 'ik_chq_1' },
    })
    assert.equal(okCheque.status, 201)
    const chqPayId = okCheque.data.payment.id

    // Reversal without reason returns 400
    const badRev = await api(url, 'POST', `/api/v2/reservations/${resId}/payments/${chqPayId}/reverse`, {
      token: recepToken,
      body: {},
    })
    assert.equal(badRev.status, 400)

    // Valid reversal returns 201 negative entry; second reversal returns 409 ALREADY_REVERSED
    const okRev = await api(url, 'POST', `/api/v2/reservations/${resId}/payments/${chqPayId}/reverse`, {
      token: recepToken,
      body: { reason: 'Erreur de saisie chèque' },
    })
    assert.equal(okRev.status, 201)
    assert.equal(okRev.data.reversal.amount, -2000)

    const dupRev = await api(url, 'POST', `/api/v2/reservations/${resId}/payments/${chqPayId}/reverse`, {
      token: recepToken,
      body: { reason: 'Double tentative' },
    })
    assert.equal(dupRev.status, 409)
    assert.equal(dupRev.data.error, 'ALREADY_REVERSED')

    // After reversing the cheque, netExempt == 0 so cash stamp duty (750 DA) remains intact and due == 0
    const folCheck = await api(url, 'GET', `/api/v2/reservations/${resId}/folio`, { token: recepToken })
    assert.equal(folCheck.status, 200)
    assert.equal(folCheck.data.summary.stamp, 750)
    assert.equal(folCheck.data.summary.due, 0)

    // 7. Sequential immutable invoice issuance + reprint counter
    const inv1 = await api(url, 'POST', `/api/v2/reservations/${resId}/invoice`, { token: recepToken })
    assert.equal(inv1.status, 200)
    assert.match(inv1.data.invoice.invoice_no, /^FAC-\d{4}-0001$/)
    assert.equal(inv1.data.invoice.print_count, 1)
    assert.equal(inv1.data.copyLabel, 'ORIGINAL')

    const inv2 = await api(url, 'POST', `/api/v2/reservations/${resId}/invoice`, { token: recepToken })
    assert.equal(inv2.status, 200)
    assert.equal(inv2.data.invoice.invoice_no, inv1.data.invoice.invoice_no)
    assert.equal(inv2.data.invoice.print_count, 2)
    assert.equal(inv2.data.copyLabel, 'COPIE #2')

    // 8. Foreign guest 24h police declaration & checkout -> dirty room + housekeeping task
    const fdecl = await api(url, 'POST', `/api/v2/reservations/${resId}/foreign-declaration`, {
      token: recepToken,
      body: { channel: 'police', filingRef: 'DGSN-2026-441' },
    })
    assert.equal(fdecl.status, 200)
    assert.equal(fdecl.data.declaration.filing_ref, 'DGSN-2026-441')

    const co = await api(url, 'POST', `/api/v2/reservations/${resId}/checkout`, { token: recepToken })
    assert.equal(co.status, 200)
    assert.equal(co.data.reservation.status, 'checked_out')

    const hkTasks = await api(url, 'GET', '/api/v2/housekeeping', { token: hkToken })
    assert.equal(hkTasks.status, 200)
    assert.ok(hkTasks.data.tasks.some((t) => t.room_id === 'r101' && t.status === 'todo'))

    // Housekeeping marks room clean via task PATCH
    const hkTaskId = hkTasks.data.tasks.find((t) => t.room_id === 'r101').id
    const hkDone = await api(url, 'PATCH', `/api/v2/housekeeping/${hkTaskId}`, {
      token: hkToken,
      body: { status: 'inspected' },
    })
    assert.equal(hkDone.status, 200)

    // Maintenance creates blocking ticket -> room becomes OOO, then resolves -> dirty
    const mnt = await api(url, 'POST', '/api/v2/maintenance', {
      token: maintToken,
      body: { roomId: 'r102', category: 'plumbing', priority: 'urgent', blocksRoom: true, description: 'Fuite douche' },
    })
    assert.equal(mnt.status, 201)
    const roomsAfterMnt = await api(url, 'GET', '/api/v2/rooms', { token: maintToken })
    assert.equal(roomsAfterMnt.data.rooms.find((r) => r.id === 'r102').condition, 'ooo')

    const mntResolve = await api(url, 'PATCH', `/api/v2/maintenance/${mnt.data.ticket.id}`, {
      token: maintToken,
      body: { status: 'resolved' },
    })
    assert.equal(mntResolve.status, 200)
    const roomsAfterFix = await api(url, 'GET', '/api/v2/rooms', { token: maintToken })
    assert.equal(roomsAfterFix.data.rooms.find((r) => r.id === 'r102').condition, 'dirty')

    // 9. Daily cash close (cash-only expected balance, locks shift date against backdated payments)
    const closeCash = await api(url, 'POST', '/api/v2/cash/close', {
      token: recepToken,
      body: { date: '2026-05-10', openingCash: 5000, countedCash: 55750 },
    })
    assert.equal(closeCash.status, 201)
    assert.equal(closeCash.data.shift.expected_cash, 55750, 'Expected cash must be opening(5000) + cash(50750), excluding cheque')
    assert.equal(closeCash.data.shift.variance, 0)

    // Subsequent payment on closed date 2026-05-10 must be rejected with 409 DAY_CLOSED
    const closedDayPay = await api(url, 'POST', `/api/v2/reservations/${resId}/payments`, {
      token: recepToken,
      body: { amount: 1000, method: 'cash', date: '2026-05-10', idempotencyKey: 'ik_after_close' },
    })
    assert.equal(closedDayPay.status, 409)
    assert.equal(closedDayPay.data.error, 'DAY_CLOSED')

    // 10. Accountant G50 & strictly balanced SCF exports + CSV formula neutralization
    const g50 = await api(url, 'GET', '/api/v2/reports/g50?from=2026-05-01&to=2026-05-31', { token: comptaToken })
    assert.equal(g50.status, 200)
    assert.equal(g50.data.g50.caTtc, 50000)
    assert.equal(g50.data.g50.stampDutyCashTotal, 750)
    assert.equal(g50.data.g50.cashTotal, 50750)

    const accJson = await api(url, 'GET', '/api/v2/reports/accounting?from=2026-05-01&to=2026-05-31', { token: comptaToken })
    assert.equal(accJson.status, 200)
    assert.equal(accJson.data.journal.balanced, true)
    assert.ok(accJson.data.journal.totalDebit > 0)
    assert.equal(accJson.data.journal.totalDebit, accJson.data.journal.totalCredit)

    const pcCsv = await api(url, 'GET', '/api/v2/reports/accounting?from=2026-05-01&to=2026-05-31&format=pccompta', { token: comptaToken })
    assert.equal(pcCsv.status, 200)
    assert.deepEqual([...pcCsv.raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'PC Compta CSV must start with UTF-8 BOM')
    assert.ok(pcCsv.data.startsWith('\uFEFFDate;Journal;Compte;Libelle;Debit;Credit;Piece'))
    const sageCsv = await api(url, 'GET', '/api/v2/reports/accounting?from=2026-05-01&to=2026-05-31&format=sage', { token: comptaToken })
    assert.equal(sageCsv.status, 200)
    assert.deepEqual([...sageCsv.raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'Sage CSV must start with UTF-8 BOM')
    assert.ok(sageCsv.data.startsWith('\uFEFFCodeJournal;DatePiece;CompteGeneral;CompteTiers;NumPiece;LibelleEcriture;Debit;Credit;Devise'))
    // Verify formula injection neutralization on raw guest ID/label starting with =
    const { sanitizeCsvCell } = await import('../v2/hub/fiscal.js')
    assert.equal(sanitizeCsvCell('=CMD|calc'), "'=CMD|calc")

    // 11. Audit log append-only enforcement (API read + SQLite trigger protection)
    const auditRes = await api(url, 'GET', '/api/v2/audit?limit=50', { token: adminToken })
    assert.equal(auditRes.status, 200)
    assert.ok(auditRes.data.audit.length >= 8)
    assert.throws(
      () => hub.db.run('DELETE FROM audit_logs WHERE id = ?', [auditRes.data.audit[0].id]),
      /append-only/i,
      'SQLite trigger must block DELETE on audit_logs',
    )
    assert.throws(
      () => hub.db.run("UPDATE audit_logs SET detail = 'tampered' WHERE id = ?", [auditRes.data.audit[0].id]),
      /append-only/i,
      'SQLite trigger must block UPDATE on audit_logs',
    )

    // 12. On-demand SQLite backup creates a real non-empty snapshot on disk
    const bkp = await api(url, 'POST', '/api/v2/backup', { token: adminToken })
    assert.equal(bkp.status, 200)
    assert.ok(bkp.data.backupFile && fs.existsSync(bkp.data.backupFile))
    assert.ok(fs.statSync(bkp.data.backupFile).size > 4096)

    // 13. Rate limiter triggers 429 after 3 failed login attempts
    for (let i = 0; i < 3; i += 1) {
      const bad = await api(url, 'POST', '/api/v2/auth/login', {
        body: { username: 'admin', password: 'WrongPassword!' },
      })
      assert.equal(bad.status, 401)
    }
    const blocked = await api(url, 'POST', '/api/v2/auth/login', {
      body: { username: 'admin', password: 'AdminPassword!2026' },
    })
    assert.equal(blocked.status, 429)
    assert.equal(blocked.data.error, 'TOO_MANY_ATTEMPTS')

    // 14. Full disk persistence across Hub restart
    await hub.stop()
    hub = null

    hub2 = await createHubServer({
      host: '127.0.0.1',
      port: 0,
      dbPath,
      backupDir,
    })
    const { url: url2 } = await hub2.start()

    const h2 = await api(url2, 'GET', '/api/v2/health')
    assert.equal(h2.status, 200)
    assert.equal(h2.data.initialized, true)
    assert.equal(h2.data.hotelName, 'Hôtel El Aurassi Test')

    const relogin = await api(url2, 'POST', '/api/v2/auth/login', {
      body: { username: 'admin', password: 'AdminPassword!2026' },
    })
    assert.equal(relogin.status, 200)
    const token2 = relogin.data.token

    const persistedFolio = await api(url2, 'GET', `/api/v2/reservations/${resId}/folio`, { token: token2 })
    assert.equal(persistedFolio.status, 200)
    assert.equal(persistedFolio.data.invoice.invoice_no, inv1.data.invoice.invoice_no)
    assert.equal(persistedFolio.data.invoice.print_count, 2)
    assert.equal(persistedFolio.data.summary.stamp, 750)

    await hub2.stop()
    hub2 = null

    // 15. V1 JSON -> V2 SQLite migration on a separate Hub database
    const migDbPath = path.join(tmpDir, 'helys-v2-migrated.sqlite')
    hubMig = await createHubServer({ host: '127.0.0.1', port: 0, dbPath: migDbPath })
    const { url: urlMig } = await hubMig.start()

    await api(urlMig, 'POST', '/api/v2/bootstrap', {
      body: { hotelNameFr: 'Bootstrap Temp', adminUsername: 'rootadmin', adminPassword: 'RootPassword123' },
    })
    const migLogin = await api(urlMig, 'POST', '/api/v2/auth/login', {
      body: { username: 'rootadmin', password: 'RootPassword123' },
    })
    const migToken = migLogin.data.token

    const migRes = await api(urlMig, 'POST', '/api/v2/migrate-v1', {
      token: migToken,
      body: {
        hotelId: 'hotel_v1_import',
        settings: {
          hotelNameFr: 'Hôtel Cirta Constantine',
          rc: '25/00-998877B22',
          nif: '002225099887766',
          stars: 3,
          taxEnabled: true,
          taxRate: 9,
          taxIncluded: true,
          stayTaxEnabled: true,
          stayTax: 100,
          stampDutyEnabled: true,
          invoicePrefix: 'FAC',
          invoiceSeq: 12,
        },
        users: [
          { id: 'u_v1_admin', username: 'cirta_admin', password: 'LegacyPassword1', name: 'M. Mansouri', role: 'admin' },
        ],
        roomTypes: [
          { id: 'rt_std', nameFr: 'Standard', capacity: 2, baseRate: 7500 },
        ],
        rooms: [
          { id: 'rm_101', floor: 1, typeId: 'rt_std', number: '101', capacity: 2, condition: 'ready' },
        ],
        guests: [
          { id: 'g_v1_1', firstName: 'Amine', lastName: 'Khelifi', idType: 'cin', idNumber: '1199887766', nationality: 'Algérienne' },
        ],
        reservations: [
          {
            id: 'res_v1_1',
            guestId: 'g_v1_1',
            roomId: 'rm_101',
            checkIn: '2026-06-01',
            checkOut: '2026-06-03',
            status: 'confirmed',
            adults: 2,
            rate: 7500,
            charges: [{ id: 'ch_1', date: '2026-06-01', desc: 'Petit déjeuner', amount: 1200, qty: 1, group: 'fb' }],
            payments: [{ id: 'p_1', date: '2026-06-01', method: 'cash', amount: 5000 }],
          },
        ],
      },
    })
    assert.equal(migRes.status, 200)
    assert.equal(migRes.data.summary.rooms, 1)
    assert.equal(migRes.data.summary.guests, 1)
    assert.equal(migRes.data.summary.reservations, 1)

    // Verify migrated user can log in with scrypt-hashed password and see imported reservation
    const v1UserLogin = await api(urlMig, 'POST', '/api/v2/auth/login', {
      body: { username: 'cirta_admin', password: 'LegacyPassword1' },
    })
    assert.equal(v1UserLogin.status, 200)
    const v1Stays = await api(urlMig, 'GET', '/api/v2/reservations', { token: v1UserLogin.data.token })
    assert.equal(v1Stays.status, 200)
    assert.equal(v1Stays.data.reservations.length, 1)
    assert.equal(v1Stays.data.reservations[0].id, 'res_v1_1')

    await hubMig.stop()
    hubMig = null
  } finally {
    if (hub) await hub.stop().catch(() => {})
    if (hub2) await hub2.stop().catch(() => {})
    if (hubMig) await hubMig.stop().catch(() => {})
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
