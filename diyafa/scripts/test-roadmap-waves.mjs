import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clearPendingSyncQueue,
  computeConnectionLayers,
  decryptBackupPayload,
  encryptBackupPayload,
  enqueuePendingSync,
  formatBytes,
  generateRecoveryKey,
  getDeviceName,
  getOrCreateDeviceId,
  isEncryptedBackup,
  loadPendingSyncQueue,
  setDeviceName,
  validateCashClose,
  validateCashReopen,
} from '../src/p0Hardening.js'
import {
  buildCheckInChecklist,
  buildCheckOutChecklist,
  buildPrinterTestHtml,
  canEditNoteScope,
  canViewNoteScope,
  filterVisibleNotes,
  loadLearningProgress,
  loadUserFilters,
  NOTE_SCOPES,
  occupancyBreakdown,
  roleLearningSteps,
  saveUserFilters,
  toggleLearningStep,
} from '../src/p1p2Features.js'
import {
  buildOtaReconciliation,
  detectDelimiter,
  findMatchingRatePeriod,
  normalizeRatePeriods,
  otaSyncHealth,
  parseCsvText,
  previewGuestImport,
  stripFormulaPrefix,
} from '../src/p3Accelerators.js'
import { buildTrainingSeed } from '../src/compliance.js'
import { hotelReducer as reducer } from '../src/storeReducer.js'
import { cashReport, nightRate, quoteStay } from '../src/utils.js'
import { createHubServer } from '../v2/hub/server.js'

const TODAY = '2026-12-10'

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
}

function baseState(role = 'admin') {
  const seed = buildTrainingSeed(TODAY)
  const user = seed.users.find((u) => u.role === role)
    || { id: `u_${role}`, name: `Test ${role}`, username: role, role }
  return {
    ...seed,
    today: TODAY,
    lang: 'fr',
    user,
    page: 'dashboard',
    history: [],
    toast: null,
  }
}

// ── WAVE A (P0) TESTS ─────────────────────────────────────────────────────
test('Wave A #3: AES-256-GCM encrypted backup round-trip, wrong passphrase rejection & recovery key format', async () => {
  const key = generateRecoveryKey()
  assert.match(key, /^HELYS-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)

  const payload = { hotel: 'Hôtel El Aurassi', rooms: [{ id: 'r1', number: '101' }], vat: 9 }
  await assert.rejects(() => encryptBackupPayload(payload, 'short'), /PASSPHRASE_TOO_SHORT/)

  const encrypted = await encryptBackupPayload(payload, key)
  assert.equal(isEncryptedBackup(encrypted), true)
  assert.equal(isEncryptedBackup(payload), false)
  assert.equal(encrypted.cipher, 'AES-256-GCM')
  assert.equal(encrypted.kdf, 'PBKDF2-SHA256')
  assert.ok(encrypted.iterations >= 210000)

  const decrypted = await decryptBackupPayload(encrypted, key)
  assert.deepEqual(decrypted, payload)

  await assert.rejects(() => decryptBackupPayload(encrypted, 'WRONG-KEY-1234'), /DECRYPT_FAILED/)
})

test('Wave A #5, #7, #8, #9, #11: Device identity, idempotent offline queue, 4-layer health & live Hub disk stats', async () => {
  const store = memoryStorage()
  const devId1 = getOrCreateDeviceId(store)
  const devId2 = getOrCreateDeviceId(store)
  assert.equal(devId1, devId2)
  assert.match(devId1, /^DESK-/)

  setDeviceName('Réception Matin', store)
  assert.equal(getDeviceName(store), 'Réception Matin')

  const q1 = enqueuePendingSync({ eventId: 'evt-1', summary: 'checkin-101' }, store)
  assert.equal(q1.length, 1)
  // Duplicate eventId is ignored (#11 idempotency)
  const q2 = enqueuePendingSync({ eventId: 'evt-1', summary: 'checkin-101-retry' }, store)
  assert.equal(q2.length, 1)
  const q3 = enqueuePendingSync({ eventId: 'evt-2', summary: 'payment-101' }, store)
  assert.equal(q3.length, 2)
  assert.equal(loadPendingSyncQueue(store).length, 2)
  assert.equal(clearPendingSyncQueue(store).length, 0)

  const health = computeConnectionLayers({
    hubConnected: true,
    hubOffline: false,
    hubUrl: 'http://192.168.1.20:17432',
    browserOnline: false,
    pendingCount: 3,
    lastSyncAt: 1700000000000,
    lastSyncDevice: 'Réception Matin',
    disk: { freeBytes: 5 * 1024 ** 3, totalBytes: 100 * 1024 ** 3, freePct: 5, lowDisk: true },
  })
  assert.equal(health.layers.length, 4)
  assert.equal(health.layers.find((l) => l.id === 'app').status, 'ok')
  assert.equal(health.layers.find((l) => l.id === 'hub').pendingCount, 3)
  assert.equal(health.layers.find((l) => l.id === 'internet').requiredForCore, false)
  assert.equal(health.disk.lowDisk, true)
  assert.equal(formatBytes(2 * 1024 ** 3), '2.0 Go')

  // Live Hub V2 /api/v2/health must expose safe disk stats without leaking filesystem paths
  const hub = await createHubServer({ dbPath: ':memory:', host: '127.0.0.1', port: 0 })
  const { url } = await hub.start()
  try {
    const res = await fetch(`${url}/api/v2/health`)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.ok, true)
    assert.ok(body.disk && typeof body.disk === 'object')
    assert.equal(typeof body.disk.freeBytes, 'number')
    assert.equal(typeof body.disk.totalBytes, 'number')
    assert.equal(typeof body.disk.freePct, 'number')
    assert.equal(typeof body.disk.lowDisk, 'boolean')
    assert.equal('path' in body.disk, false)
    assert.equal('dbPath' in body, false)
  } finally {
    await hub.stop()
  }
})

test('Wave A #4 & #19: Restore Sandbox promote/exit & Cash close variance/reopen validation', () => {
  // #19 Cash validation
  assert.equal(validateCashClose({ theoretical: 10000, counted: 10000, varianceReason: '' }).ok, true)
  const badVar = validateCashClose({ theoretical: 10000, counted: 9500, varianceReason: '' })
  assert.equal(badVar.ok, false)
  assert.equal(badVar.error, 'VARIANCE_REASON_REQUIRED')
  const okVar = validateCashClose({ theoretical: 10000, counted: 9500, varianceReason: 'Rendu monnaie billet 500 DA' })
  assert.equal(okVar.ok, true)
  assert.equal(okVar.diff, -500)

  assert.equal(validateCashReopen({ reason: '' }).ok, false)
  assert.equal(validateCashReopen({ reason: 'Paiement tardif reçu après clôture' }).ok, true)

  // #4 Restore Sandbox in reducer
  const live = baseState('admin')
  const snapshot = buildTrainingSeed(TODAY)
  snapshot.settings.hotelNameFr = 'Hôtel Archive Test'

  const inSandbox = reducer(live, { type: 'ENTER_RESTORE_SANDBOX', data: snapshot })
  assert.equal(inSandbox.restoreSandbox, true)
  assert.equal(inSandbox.settings.hotelNameFr, 'Hôtel Archive Test')

  // Exit sandbox restores live data untouched
  const exited = reducer(inSandbox, { type: 'EXIT_RESTORE_SANDBOX', liveData: live })
  assert.equal(exited.restoreSandbox, false)
  assert.equal(exited.settings.hotelNameFr, live.settings.hotelNameFr)

  // Re-enter and promote to production
  const inSandbox2 = reducer(live, { type: 'ENTER_RESTORE_SANDBOX', data: snapshot })
  const promoted = reducer(inSandbox2, { type: 'APPLY_RESTORE_SANDBOX' })
  assert.equal(promoted.restoreSandbox, false)
  assert.equal(promoted.settings.hotelNameFr, 'Hôtel Archive Test')
  assert.equal(promoted.toast, 'imported')
})

// ── WAVE B (P1/P2) TESTS ──────────────────────────────────────────────────
test('Wave B #31, #32, #41, #47, #53, #55, #67, #73: Checklists, Scoped Notes RBAC, Occupancy, Filters, Onboarding & Print Test', () => {
  const s = baseState('admin')
  const res = s.reservations[0]
  const guest = s.guests.find((g) => g.id === res.guestId)
  const room = s.rooms.find((r) => r.id === res.roomId)

  // #31 & #32 Checklists
  const ci = buildCheckInChecklist(res, guest, { ...room, condition: 'inspected' }, s.settings)
  assert.equal(ci.length, 4)
  assert.equal(ci.find((i) => i.id === 'room_ready').done, true)

  const coUnpaid = buildCheckOutChecklist(res, { due: 4500 }, room)
  assert.equal(coUnpaid.find((i) => i.id === 'balance_settled').done, false)
  const coPaid = buildCheckOutChecklist(res, { due: 0 }, room)
  assert.equal(coPaid.find((i) => i.id === 'balance_settled').done, true)

  // #41 Role-scoped notes RBAC (logic + reducer)
  assert.deepEqual(NOTE_SCOPES, ['ops', 'billing', 'management'])
  assert.equal(canViewNoteScope('reception', 'ops'), true)
  assert.equal(canViewNoteScope('reception', 'billing'), true)
  assert.equal(canViewNoteScope('reception', 'management'), false)
  assert.equal(canEditNoteScope('reception', 'management'), false)
  assert.equal(canEditNoteScope('manager', 'management'), true)

  const recState = baseState('reception')
  const deniedMgmt = reducer(recState, { type: 'ADD_SCOPED_NOTE', resId: res.id, scope: 'management', text: 'Secret' })
  assert.equal(deniedMgmt.toast, 'noAccess')

  const allowedOps = reducer(recState, { type: 'ADD_SCOPED_NOTE', resId: res.id, scope: 'ops', text: 'Lit bébé demandé' })
  const mgrAdded = reducer({ ...allowedOps, user: s.user }, { type: 'ADD_SCOPED_NOTE', resId: res.id, scope: 'management', text: 'Tarif VIP direction' })
  const updatedRes = mgrAdded.reservations.find((r) => r.id === res.id)
  assert.equal(updatedRes.scopedNotes.length, 2)
  assert.equal(filterVisibleNotes(updatedRes.scopedNotes, 'reception').length, 1)
  assert.equal(filterVisibleNotes(updatedRes.scopedNotes, 'housekeeping').length, 1)
  assert.equal(filterVisibleNotes(updatedRes.scopedNotes, 'admin').length, 2)

  // #53 Explicit occupancy formula excludes OOO and staff/depot rooms
  const occState = {
    today: TODAY,
    rooms: [
      { id: 'r1', typeId: 'std', condition: 'ready' },
      { id: 'r2', typeId: 'std', condition: 'inspected' },
      { id: 'r3', typeId: 'std', condition: 'ooo' },
      { id: 'r4', typeId: 'staff', condition: 'ready' },
    ],
    reservations: [
      { id: 'b1', roomId: 'r1', checkIn: '2026-12-09', checkOut: '2026-12-12', status: 'checked_in' },
    ],
  }
  const ob = occupancyBreakdown(occState, TODAY)
  assert.equal(ob.totalRooms, 4)
  assert.equal(ob.staffOrDepot, 1)
  assert.equal(ob.oooRooms, 1)
  assert.equal(ob.sellableRooms, 2)
  assert.equal(ob.occupiedRooms, 1)
  assert.equal(ob.ratePct, 50)

  // #55 Cash report exposes employee attribution (userName)
  const paidState = baseState('reception')
  const targetRes = paidState.reservations[0]
  paidState.reservations = paidState.reservations.map((r) =>
    r.id === targetRes.id
      ? { ...r, payments: [{ id: 'p_staff', date: TODAY, amount: 5000, method: 'cash', userId: 'u_rec', userName: 'Karim' }] }
      : r,
  )
  const cr = cashReport(paidState, TODAY, TODAY)
  assert.ok(cr.payments.some((p) => p.userName === 'Karim' && p.amount === 5000))

  // #67 Per-user saved filters
  const store = memoryStorage()
  saveUserFilters('u1', 'rooms', { view: 'hk', filter: 'inspected', floor: '2' }, store)
  const loaded = loadUserFilters('u1', 'rooms', { view: 'grid', filter: 'all', floor: '' }, store)
  assert.equal(loaded.view, 'hk')
  assert.equal(loaded.filter, 'inspected')
  assert.equal(loadUserFilters('u2', 'rooms', { view: 'grid' }, store).view, 'grid')

  // #73 Role learning checklists
  const steps = roleLearningSteps('reception', 'fr')
  assert.ok(steps.length >= 4)
  const prog1 = toggleLearningStep('u1', steps[0].id, store)
  assert.equal(prog1[steps[0].id], true)
  assert.equal(loadLearningProgress('u1', store)[steps[0].id], true)

  // #47 Printer test HTML escapes untrusted text and supports 80mm thermal + RTL Arabic
  const html80 = buildPrinterTestHtml({
    hotelNameFr: 'Hôtel <script>alert(1)</script>',
    hotelNameAr: 'فندق الأوراسي',
    paper: '80mm',
  })
  assert.ok(html80.includes('80mm auto'))
  assert.ok(html80.includes('direction: rtl'))
  assert.ok(html80.includes('&lt;script&gt;'))
  assert.equal(html80.includes('<script>'), false)
})

// ── WAVE C (P3) TESTS ─────────────────────────────────────────────────────
test('Wave C #99, #93, #79/#82/#85: Safe CSV import, manual seasonal rate periods & OTA conflict reconciliation', () => {
  // #99 CSV parser & formula neutralization
  assert.equal(stripFormulaPrefix('=CMD("calc")'), 'CMD("calc")')
  assert.equal(stripFormulaPrefix('+1+1'), '1+1')
  assert.equal(stripFormulaPrefix('@SUM(A1:A2)'), 'SUM(A1:A2)')
  assert.equal(detectDelimiter('Nom;Prénom;Téléphone'), ';')
  assert.equal(detectDelimiter('Last,First,Phone'), ',')

  const csv = [
    'Nom;Prénom;Téléphone;Nationalité;Pièce;Ville',
    'Benali;Amine;0550112233;Algérienne;CIN9988;Alger',
    '=HYPERLINK("x");Evil;0550998877;Algérienne;CIN7766;Oran',
    'Benali;Amine;0550112233;Algérienne;CIN9988;Alger',
    ';;;;;',
  ].join('\n')

  const parsed = parseCsvText(csv)
  assert.equal(parsed.delimiter, ';')
  assert.equal(parsed.rows.length, 4)

  const existing = [{ firstName: 'Sami', lastName: 'Haddad', phone: '0550112233', idNumber: 'OLD1' }]
  const preview = previewGuestImport(csv, existing)
  assert.equal(preview.total, 4)
  assert.equal(preview.items[0].status, 'duplicate')
  assert.equal(preview.items[0].duplicateOf, 'phone')
  assert.equal(preview.items[1].status, 'valid')
  assert.equal(preview.items[1].guest.lastName.startsWith('='), false)
  assert.equal(preview.items[3].status, 'error')

  // Reducer batch import
  const st = baseState('reception')
  const beforeCount = st.guests.length
  const imported = reducer(st, {
    type: 'IMPORT_GUESTS_BATCH',
    guests: preview.items.filter((i) => i.status === 'valid').map((i) => i.guest),
  })
  assert.equal(imported.guests.length, beforeCount + 1)

  // #93 Manual seasonal & event rate periods (RBAC + nightRate/quoteStay)
  const recDenied = reducer(st, {
    type: 'UPSERT_RATE_PERIOD',
    period: { name: 'Été', from: '2026-07-01', to: '2026-08-31', pct: 30 },
  })
  assert.equal(recDenied.toast, 'noAccess')

  const mgr = baseState('manager')
  const withSeason = reducer(mgr, {
    type: 'UPSERT_RATE_PERIOD',
    period: { name: 'Haute Saison Été', from: '2026-07-01', to: '2026-08-31', pct: 25, roomTypeId: '' },
  })
  assert.equal(withSeason.ratePeriods.length, 1)
  const period = findMatchingRatePeriod('2026-07-15', 'std', withSeason.ratePeriods)
  assert.ok(period && period.pct === 25)
  assert.equal(normalizeRatePeriods([{ from: '2026-08-01', to: '2026-07-01', pct: 20 }]).length, 0)

  const rt = { id: 'std', baseRate: 10000 }
  const settingsWithPeriod = { ...withSeason.settings, weekendPct: 0, ratePeriods: withSeason.ratePeriods }
  // 2026-07-14 is Tuesday (no weekend), inside Haute Saison (+25%)
  assert.equal(nightRate(rt, 1, null, '2026-07-14', settingsWithPeriod), 12500)
  const q = quoteStay(rt, 1, null, '2026-07-14', '2026-07-16', settingsWithPeriod)
  assert.equal(q.sum, 25000)

  // #79, #82, #85 OTA sync freshness & conflict resolution
  const otaState = {
    ...mgr,
    rooms: mgr.rooms.map((r, idx) => (idx === 0 ? { ...r, icalUrl: 'https://ical.booking.com/test.ics' } : r)),
    otaSyncLog: [{ at: Date.now() - 8 * 3600000, added: 1, conflicts: 1, skipped: 0 }],
    otaConflicts: [
      { id: 'oc_1', roomId: mgr.rooms[0].id, checkIn: '2026-12-20', checkOut: '2026-12-22', summary: 'Booking.com #442', status: 'open', at: Date.now() },
    ],
  }
  const otaHealth = otaSyncHealth(otaState, Date.now(), 6)
  assert.equal(otaHealth.configuredRooms, 1)
  assert.equal(otaHealth.stale, true)
  assert.equal(otaHealth.openConflictsCount, 1)

  const resolvedState = reducer(otaState, { type: 'RESOLVE_OTA_CONFLICT', id: 'oc_1', resolution: 'keep_local' })
  const recon = buildOtaReconciliation(resolvedState)
  assert.equal(recon.openConflicts.length, 0)
  assert.equal(recon.resolvedConflicts.length, 1)
  assert.equal(recon.resolvedConflicts[0].resolution, 'keep_local')
})
