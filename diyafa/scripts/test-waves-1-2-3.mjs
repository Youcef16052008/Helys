import test from 'node:test'
import assert from 'node:assert/strict'
import {
  agedReceivablesReport,
  appendTimeline,
  backupHealth,
  buildDiagnosticReport,
  buildTrainingSeed,
  companySummary,
  detectSyncConflicts,
  discountsAndReversalsReport,
  filterAuditLog,
  findDuplicateGuests,
  findMatchingGuests,
  foreignDeclarationStatus,
  formatSequentialInvoiceNo,
  lossReport,
  mergeResolvedConflicts,
  normalizeCompanies,
  normalizeComplaints,
  pendingForeignDeclarations,
  previewSnapshot,
  tourismStatsReport,
} from '../src/compliance.js'
import { hotelPayload } from '../src/backup.js'
import { billedParty, invoiceNumber } from '../src/utils.js'
import { invoiceDoc } from '../src/reports.js'
import { t } from '../src/i18n.js'
import { hotelReducer as reducer, sanitizeHotelData } from '../src/storeReducer.js'

const TODAY = '2026-10-15'
const HOUR = 60 * 60 * 1000
const NOW = Date.parse('2026-10-15T14:00:00Z')

function baseState() {
  const seed = buildTrainingSeed(TODAY)
  return {
    ...seed,
    today: TODAY,
    lang: 'fr',
    user: seed.users.find((u) => u.username === 'admin') || { id: 'u_admin', username: 'admin', name: 'Direction', role: 'admin' },
    page: 'front',
    space: 'reception',
    history: [],
    toast: null,
    lastBackupAt: NOW - 4 * HOUR,
    trainingMode: false,
    syncConflicts: [],
    pendingSyncCount: 0,
    lastSyncAt: 0,
  }
}

/* ── Wave 1.1: 24-Hour Foreign Guest Declaration Tracker ── */
test('Wave 1.1: foreignDeclarationStatus computes overdue, soon, ok, and declared states', () => {
  const foreignGuest = { id: 'g_fr', firstName: 'Claire', lastName: 'Moreau', nationality: 'Française', idType: 'passport', idNumber: 'FR12345' }
  const localGuest = { id: 'g_dz', firstName: 'Amine', lastName: 'Kaci', nationality: 'Algérienne', idType: 'cin', idNumber: '123456' }

  assert.equal(foreignDeclarationStatus({ id: 'r0', checkedInAt: NOW - 2 * HOUR }, localGuest, NOW), null)

  const overdue = foreignDeclarationStatus({ id: 'r1', checkedInAt: NOW - 26 * HOUR }, foreignGuest, NOW)
  assert.equal(overdue.status, 'overdue')
  assert.ok(overdue.hoursLeft <= -2)

  const soon = foreignDeclarationStatus({ id: 'r2', checkedInAt: NOW - 20 * HOUR }, foreignGuest, NOW)
  assert.equal(soon.status, 'soon')
  assert.ok(soon.hoursLeft > 0 && soon.hoursLeft <= 6)

  const ok = foreignDeclarationStatus({ id: 'r3', checkedInAt: NOW - 3 * HOUR }, foreignGuest, NOW)
  assert.equal(ok.status, 'ok')
  assert.ok(ok.hoursLeft > 18)

  const declared = foreignDeclarationStatus({
    id: 'r4',
    checkedInAt: NOW - 30 * HOUR,
    foreignDeclaration: { declaredAt: NOW - 25 * HOUR, channel: 'police', ref: 'POL-42', by: 'Direction' },
  }, foreignGuest, NOW)
  assert.equal(declared.status, 'declared')
  assert.equal(declared.ref, 'POL-42')
})

test('Wave 1.1: MARK_FOREIGN_DECLARED records filing proof, timeline event, and audit entry', () => {
  const s0 = baseState()
  const pendingBefore = pendingForeignDeclarations(s0, Date.now())
  assert.ok(pendingBefore.some((x) => x.res.id === 'tres2' && x.status !== 'declared'))

  const s1 = reducer(s0, { type: 'MARK_FOREIGN_DECLARED', id: 'tres2', channel: 'gendarmerie', ref: 'GN-2026-88' })
  const res = s1.reservations.find((r) => r.id === 'tres2')
  assert.equal(res.foreignDeclaration.channel, 'gendarmerie')
  assert.equal(res.foreignDeclaration.ref, 'GN-2026-88')
  assert.ok(res.foreignDeclaration.declaredAt > 0)
  assert.equal(res.timeline[0].type, 'foreign_declared')
  assert.equal(s1.audit[0].action, 'foreign_declared')
})

/* ── Wave 1.2: Monthly Tourism Statistical Report ── */
test('Wave 1.2: tourismStatsReport aggregates arrivals and room/pax nights by nationality + LOG_TOURISM_EXPORT', () => {
  const s0 = baseState()
  const rep = tourismStatsReport(s0, '2026-10-01', '2026-10-31')
  assert.equal(rep.totals.arrivals, 3)
  assert.equal(rep.totals.domesticGuests, 5) // tg1 (2) + tg3 (2+1)
  assert.equal(rep.totals.foreignGuests, 1) // tg2 (1)
  assert.ok(rep.totals.roomNights >= 6)
  assert.ok(rep.rows.some((r) => r.nationality === 'Française' && r.isForeign))
  assert.ok(rep.rows.some((r) => r.nationality === 'Algérienne' && !r.isForeign))

  const s1 = reducer(s0, {
    type: 'LOG_TOURISM_EXPORT',
    from: '2026-10-01',
    to: '2026-10-31',
    ref: 'DTA-OCT-2026',
    arrivals: rep.totals.arrivals,
    paxNights: rep.totals.paxNights,
  })
  assert.equal(s1.tourismExports.length, 1)
  assert.equal(s1.tourismExports[0].ref, 'DTA-OCT-2026')
  assert.equal(s1.audit[0].action, 'tourism_export')
})

/* ── Wave 1.3: Non-destructive Payment Reversals, Idempotency & Sequential Invoices ── */
test('Wave 1.3: payment idempotencyKey deduplicates retries and REVERSE_PAYMENT is non-destructive and single-use', () => {
  const s0 = baseState()
  const s1 = reducer(s0, {
    type: 'ADD_PAYMENT',
    id: 'tres1',
    payment: { amount: 2500, method: 'card', date: TODAY, idempotencyKey: 'idem-abc-1' },
  })
  const s1dup = reducer(s1, {
    type: 'ADD_PAYMENT',
    id: 'tres1',
    payment: { amount: 2500, method: 'card', date: TODAY, idempotencyKey: 'idem-abc-1' },
  })
  const r1 = s1dup.reservations.find((r) => r.id === 'tres1')
  assert.equal(r1.payments.length, 2, 'duplicate idempotencyKey must not insert a second payment')

  const addedPay = r1.payments.find((p) => p.idempotencyKey === 'idem-abc-1')
  const s2 = reducer(s1dup, { type: 'REVERSE_PAYMENT', id: 'tres1', paymentId: addedPay.id, reason: 'Erreur TPE' })
  const r2 = s2.reservations.find((r) => r.id === 'tres1')
  assert.equal(r2.payments.length, 3, 'reversal appends a negative line without deleting original')
  const rev = r2.payments.find((p) => p.reversedPaymentId === addedPay.id)
  assert.equal(rev.amount, -2500)
  assert.equal(rev.reason, 'Erreur TPE')
  assert.equal(r2.timeline[0].type, 'reversal')

  // Second reversal of same payment must be blocked
  const s3 = reducer(s2, { type: 'REVERSE_PAYMENT', id: 'tres1', paymentId: addedPay.id, reason: 'Double tentative' })
  assert.equal(s3.toast, 'reverseAlready')
  assert.equal(s3.reservations.find((r) => r.id === 'tres1').payments.length, 3)

  // Reversal on a closed day must be blocked
  const closedState = { ...s1dup, dayCloses: [{ date: TODAY, closedAt: Date.now() }] }
  const sClosed = reducer(closedState, { type: 'REVERSE_PAYMENT', id: 'tres1', paymentId: addedPay.id, reason: 'Test clos' })
  assert.equal(sClosed.toast, 'dayClosed')
})

test('Wave 1.3: ISSUE_INVOICE assigns permanent sequential FAC-YYYY-NNNN and renders COPIE on reprint', () => {
  assert.equal(formatSequentialInvoiceNo(1, { invoicePrefix: 'FAC' }, '2026'), 'FAC-2026-0001')
  const s0 = baseState()
  const s1 = reducer(s0, { type: 'ISSUE_INVOICE', id: 'tres1' })
  const res1 = s1.reservations.find((r) => r.id === 'tres1')
  assert.equal(res1.invoiceNo, 'FAC-2026-0001')
  assert.equal(res1.invoicePrintCount, 1)
  assert.equal(invoiceNumber(res1, s1.settings), 'FAC-2026-0001')
  const docOriginal = invoiceDoc(s1, res1, t, 'fr')
  assert.equal(docOriginal.isCopy, false)
  assert.ok(!docOriginal.html.includes('COPIE'), 'first issue should not carry COPIE watermark')

  // Second issue increments count without changing the sequential number
  const s2 = reducer(s1, { type: 'ISSUE_INVOICE', id: 'tres1' })
  const res2 = s2.reservations.find((r) => r.id === 'tres1')
  assert.equal(res2.invoiceNo, 'FAC-2026-0001')
  assert.equal(res2.invoicePrintCount, 2)
  assert.equal(s2.settings.invoiceSeq, 1)
  const docCopy = invoiceDoc(s2, res2, t, 'fr')
  assert.equal(docCopy.isCopy, true)
  assert.ok(docCopy.html.includes('COPIE'), 'reprinted invoice must carry COPIE badge')

  // Different stay gets FAC-2026-0002
  const s3 = reducer(s2, { type: 'ISSUE_INVOICE', id: 'tres2' })
  assert.equal(s3.reservations.find((r) => r.id === 'tres2').invoiceNo, 'FAC-2026-0002')
  assert.equal(s3.settings.invoiceSeq, 2)
})

/* ── Wave 1.4: Searchable Audit Log & Anonymized Diagnostics ── */
test('Wave 1.4: filterAuditLog filters accurately and buildDiagnosticReport contains zero guest PII', () => {
  const s0 = baseState()
  const audit = [
    { id: 'l1', at: Date.parse('2026-10-14T10:00:00Z'), userId: 'u1', userName: 'Direction', action: 'payment', detail: '8500' },
    { id: 'l2', at: Date.parse('2026-10-15T11:00:00Z'), userId: 'u2', userName: 'Réception', action: 'reverse_payment', detail: 'Erreur saisie' },
  ]
  assert.equal(filterAuditLog(audit, { action: 'reverse_payment' }).length, 1)
  assert.equal(filterAuditLog(audit, { userId: 'u1' }).length, 1)
  assert.equal(filterAuditLog(audit, { q: 'erreur' }).length, 1)
  assert.equal(filterAuditLog(audit, { from: '2026-10-15', to: '2026-10-15' }).length, 1)

  const diag = buildDiagnosticReport(s0)
  const json = JSON.stringify(diag)
  assert.ok(!json.includes('Karim'), 'diagnostic export must not leak guest first names')
  assert.ok(!json.includes('Benali'), 'diagnostic export must not leak guest last names')
  assert.ok(!json.includes('0550112233'), 'diagnostic export must not leak phone numbers')
  assert.ok(!json.includes('FR992831A'), 'diagnostic export must not leak passport numbers')
  assert.equal(diag.counts.guests, 3)
  assert.equal(diag.counts.complaints, 1)
})

/* ── Wave 2.5: Digital Guest Complaints Register ── */
test('Wave 2.5: ADD_COMPLAINT and UPDATE_COMPLAINT track paper register ref and closure timestamp', () => {
  const s0 = baseState()
  const s1 = reducer(s0, {
    type: 'ADD_COMPLAINT',
    guestId: 'tg2',
    roomId: s0.rooms[1].id,
    category: 'noise',
    department: 'reception',
    priority: 'urgent',
    description: 'Bruit dans le couloir',
    paperRegisterRef: 'REG-002',
  })
  assert.equal(s1.complaints.length, 2)
  const created = s1.complaints[0]
  assert.equal(created.paperRegisterRef, 'REG-002')
  assert.equal(created.status, 'open')

  const s2 = reducer(s1, {
    type: 'UPDATE_COMPLAINT',
    id: created.id,
    patch: { status: 'closed', actionTaken: 'Intervention réception + changement chambre' },
  })
  const closed = s2.complaints.find((c) => c.id === created.id)
  assert.equal(closed.status, 'closed')
  assert.ok(closed.closedAt > 0)
  assert.equal(closed.responseDate, TODAY)
  assert.equal(normalizeComplaints([{ id: 'x', description: '  ' }]).length, 0)
})

/* ── Wave 2.6: Duplicate Guest Detection & Safe Merge ── */
test('Wave 2.6: findDuplicateGuests, findMatchingGuests, and MERGE_GUESTS preserve stay and complaint history', () => {
  const s0 = baseState()
  const dupGuest = {
    id: 'tg1_dup',
    firstName: 'Karim',
    lastName: 'Benali',
    phone: '0550 11 22 33',
    email: 'alt@exemple.dz',
    idType: 'cin',
    idNumber: '',
    nationality: 'Algérienne',
    notes: 'Client VIP',
  }
  const sWithDup = {
    ...s0,
    guests: [...s0.guests, dupGuest],
    reservations: [
      ...s0.reservations,
      { ...s0.reservations[0], id: 'tres_dup', guestId: 'tg1_dup' },
    ],
    complaints: [
      ...s0.complaints,
      { ...s0.complaints[0], id: 'cmp_dup', guestId: 'tg1_dup' },
    ],
  }
  const matches = findMatchingGuests(s0.guests, dupGuest)
  assert.equal(matches.length, 1)
  assert.ok(matches[0].reasons.includes('phone') && matches[0].reasons.includes('name'))

  const pairs = findDuplicateGuests(sWithDup.guests)
  assert.equal(pairs.length, 1)

  const merged = reducer(sWithDup, { type: 'MERGE_GUESTS', keepId: 'tg1', dropId: 'tg1_dup' })
  assert.equal(merged.guests.some((g) => g.id === 'tg1_dup'), false)
  assert.equal(merged.reservations.find((r) => r.id === 'tres_dup').guestId, 'tg1')
  assert.equal(merged.complaints.find((c) => c.id === 'cmp_dup').guestId, 'tg1')
  assert.ok(merged.guests.find((g) => g.id === 'tg1').notes.includes('Client VIP'))
  assert.equal(merged.audit[0].action, 'merge_guests')
})

/* ── Wave 2.7: Stay Timeline & Room Transfer History ── */
test('Wave 2.7: Stay timeline logs creation, room transfer, check-in/out, and delayedEntry metadata', () => {
  const tl = appendTimeline([], { type: 'created', detail: 'Test', by: 'Admin' })
  assert.equal(tl.length, 1)

  const s0 = baseState()
  const freeRoom = s0.rooms.find((r) => !s0.reservations.some((res) => res.roomId === r.id))
  const sMoved = reducer(s0, { type: 'MOVE_ROOM', id: 'tres3', roomId: freeRoom.id })
  const moved = sMoved.reservations.find((r) => r.id === 'tres3')
  assert.equal(moved.roomId, freeRoom.id)
  assert.equal(moved.timeline[0].type, 'room_transfer')

  const sDelayed = reducer(sMoved, {
    type: 'UPSERT_RESERVATION',
    res: { ...moved, delayedEntry: { reason: 'Coupure courant', actualAt: '10:30' } },
  })
  assert.equal(sDelayed.reservations.find((r) => r.id === 'tres3').delayedEntry.reason, 'Coupure courant')
})

/* ── Wave 2.8: Backup Health & Safe Restore Preview ── */
test('Wave 2.8: backupHealth thresholds and previewSnapshot summary', () => {
  assert.equal(backupHealth({ lastBackupAt: 0 }, NOW).status, 'critical')
  assert.equal(backupHealth({ lastBackupAt: NOW - 5 * HOUR }, NOW).status, 'ok')
  assert.equal(backupHealth({ lastBackupAt: NOW - 40 * HOUR }, NOW).status, 'warn')
  assert.equal(backupHealth({ lastBackupAt: NOW - 100 * HOUR }, NOW).status, 'critical')

  const s0 = baseState()
  const preview = previewSnapshot({ id: 'snap1', at: NOW, data: hotelPayload(s0) })
  assert.equal(preview.nGuests, 3)
  assert.equal(preview.nRes, 3)
  assert.equal(preview.nComplaints, 1)
  assert.equal(preview.nPayments, 1)
})

/* ── Wave 2.9: Owner Actionable Reports ── */
test('Wave 2.9: agedReceivablesReport, discountsAndReversalsReport, and lossReport', () => {
  const s0 = baseState()
  const extraRes = [
    ...s0.reservations,
    {
      id: 'res_old',
      guestId: 'tg3',
      roomId: s0.rooms[5].id,
      checkIn: '2026-09-01',
      checkOut: '2026-09-05',
      status: 'checked_out',
      rate: 10000,
      charges: [],
      payments: [],
    },
    {
      id: 'res_cancel',
      guestId: 'tg3',
      roomId: s0.rooms[6].id,
      checkIn: '2026-10-10',
      checkOut: '2026-10-12',
      status: 'cancelled',
      rate: 7000,
      charges: [],
      payments: [],
    },
    {
      id: 'res_noshow',
      guestId: 'tg3',
      roomId: s0.rooms[7].id,
      checkIn: '2026-10-12',
      checkOut: '2026-10-13',
      status: 'no_show',
      rate: 9000,
      charges: [],
      payments: [],
    },
  ]
  const st = { ...s0, reservations: extraRes }

  const aged = agedReceivablesReport(st, TODAY)
  assert.ok(aged.buckets.d30p >= 40000, 'old unpaid checkout should land in 30+ day bucket')
  assert.ok(aged.totalDue > aged.buckets.d30p)

  const stWithRev = reducer(st, { type: 'REVERSE_PAYMENT', id: 'tres1', paymentId: 'tpay1', reason: 'Test direction' })
  const discRev = discountsAndReversalsReport(stWithRev, '2026-10-01', '2026-10-31')
  assert.ok(discRev.totalDiscounts > 0)
  assert.equal(discRev.totalReversals, 8500)

  const losses = lossReport(st, '2026-10-01', '2026-10-31')
  assert.equal(losses.cancelledCount, 1)
  assert.equal(losses.cancelledNights, 2)
  assert.equal(losses.noShowCount, 1)
  assert.equal(losses.noShowNights, 1)
})

/* ── Wave 3.11: Corporate / Agency Accounts ── */
test('Wave 3.11: UPSERT_COMPANY, billedParty resolution, companySummary, and DELETE_COMPANY', () => {
  const s0 = baseState()
  const s1 = reducer(s0, {
    type: 'UPSERT_COMPANY',
    company: { name: 'Air Algérie Équipage', contact: 'M. Salem', nif: '009911', rc: '16/99', discountPct: 15, paymentTerms: '30j' },
  })
  assert.equal(s1.companies.length, 2)
  const corp = s1.companies.find((c) => c.name === 'Air Algérie Équipage')
  assert.equal(corp.discountPct, 15)

  const linkedRes = { ...s1.reservations[0], companyId: corp.id }
  const party = billedParty(linkedRes, s1)
  assert.equal(party.company, 'Air Algérie Équipage')
  assert.equal(party.nif, '009911')

  const sum = companySummary(s1.companies[0], s1)
  assert.equal(sum.staysCount, 1)
  assert.ok(sum.gross > 0)

  const s2 = reducer(s1, { type: 'DELETE_COMPANY', id: 'tcmp1' })
  assert.equal(s2.companies.some((c) => c.id === 'tcmp1'), false)
  assert.equal(s2.reservations.find((r) => r.id === 'tres1').companyId, '')
  assert.equal(normalizeCompanies([{ id: 'x', name: '   ' }]).length, 0)
})

/* ── Wave 3.12: Training / Sandbox Mode Isolation ── */
test('Wave 3.12: ENTER_TRAINING / EXIT_TRAINING isolates sandbox and restores live hotel verbatim', () => {
  const live = baseState()
  live.settings.hotelNameFr = 'Hôtel Production Réel'
  live.guests = [{ id: 'g_real', firstName: 'Nadia', lastName: 'Haddad', phone: '0770001122', nationality: 'Algérienne' }]
  const liveSnapshot = hotelPayload(live)
  assert.ok(!('trainingMode' in liveSnapshot), 'hotelPayload strips transient trainingMode flag')

  const training = reducer(live, { type: 'ENTER_TRAINING' })
  assert.equal(training.trainingMode, true)
  assert.ok(training.settings.hotelNameFr.includes('Formation'))
  assert.equal(training.guests.some((g) => g.id === 'g_real'), false)

  const restored = reducer(training, { type: 'EXIT_TRAINING', liveData: liveSnapshot })
  assert.equal(restored.trainingMode, false)
  assert.equal(restored.settings.hotelNameFr, 'Hôtel Production Réel')
  assert.equal(restored.guests.length, 1)
  assert.equal(restored.guests[0].id, 'g_real')
})

/* ── Wave 3.13: LAN Sync Conflict Detection & Merge ── */
test('Wave 3.13: detectSyncConflicts detects concurrent edits and mergeResolvedConflicts applies per-stay choices', () => {
  const s0 = baseState()
  const lastSync = NOW - 60000
  const localData = {
    ...s0,
    reservations: s0.reservations.map((r) =>
      r.id === 'tres1' ? { ...r, rate: 9200, updatedAt: NOW - 10000 } : r,
    ),
  }
  const remoteData = {
    ...s0,
    reservations: s0.reservations.map((r) =>
      r.id === 'tres1' ? { ...r, rate: 8800, updatedAt: NOW - 5000 } : r,
    ),
  }
  const conflicts = detectSyncConflicts(localData, remoteData, lastSync)
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].resId, 'tres1')

  const keepLocal = mergeResolvedConflicts(localData, remoteData, { tres1: 'local' })
  assert.equal(keepLocal.reservations.find((r) => r.id === 'tres1').rate, 9200)

  const keepHub = mergeResolvedConflicts(localData, remoteData, { tres1: 'remote' })
  assert.equal(keepHub.reservations.find((r) => r.id === 'tres1').rate, 8800)

  const resolvedState = reducer(localData, {
    type: 'RESOLVE_SYNC_CONFLICTS',
    remoteData,
    resolutions: { tres1: 'local' },
  })
  assert.equal(resolvedState.syncConflicts.length, 0)
  assert.equal(resolvedState.reservations.find((r) => r.id === 'tres1').rate, 9200)
  assert.ok(sanitizeHotelData(remoteData, TODAY)?.complaints?.length === 1)
})
