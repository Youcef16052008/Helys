import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  findPlanningProblems,
  normalizePlanningSearch,
  planningCellWidth,
  planningReservationMatches,
  planningReservationReference,
  planningSearchReady,
} from '../src/planningUtils.js'
import { dict } from '../src/i18n.js'

let checks = 0
function check(condition, message) {
  assert.ok(condition, message)
  checks += 1
  console.log('ok', message)
}

check(planningCellWidth(7) > planningCellWidth(14), '7-day view uses wider day columns')
check(planningCellWidth(14) > planningCellWidth(30), '30-day view uses denser day columns')
check(normalizePlanningSearch('Élodie BÉNALI') === 'elodie benali', 'search ignores accents and case')
check(normalizePlanningSearch('غرفة ٢٠٥') === 'غرفة 205', 'search normalizes Arabic-Indic digits')
check(planningSearchReady('7'), 'single-digit room searches are supported')
check(!planningSearchReady('e'), 'one-character text searches wait for another character')

const reservation = {
  id: 'res-2026-0009',
  checkIn: '2026-10-10',
  checkOut: '2026-10-13',
}
const guest = { firstName: 'Élodie', lastName: 'Bénali', phone: '+213 555 010 010', email: 'elodie@example.test' }
const room = { id: 'room-205', number: '205' }
const searchContext = { reservation, guest, room, settings: { invoicePrefix: 'FAC' } }
check(planningReservationMatches(searchContext, 'elodie'), 'reservation search matches accented guest names')
check(planningReservationMatches(searchContext, 'FAC-2026-0009'), 'reservation search matches invoice/reference numbers')
check(planningReservationMatches({ ...searchContext, reservation: { ...reservation, icalUid: 'booking-uid-77' } }, 'booking-uid-77'), 'reservation search matches external booking references')
check(planningReservationReference({ ...reservation, icalUid: 'booking-uid-77' }, {} ) === 'booking-uid-77', 'external reference is shown before the generated invoice reference')
check(planningReservationMatches(searchContext, '205'), 'reservation search matches the room number')
check(planningReservationMatches(searchContext, '555010'), 'reservation search matches phone digits across punctuation')
check(!planningReservationMatches(searchContext, 'missing'), 'unmatched search text is rejected')

const rooms = [
  { id: 'room-101', number: '101', condition: 'ready' },
  { id: 'room-102', number: '102', condition: 'ooo' },
  { id: 'room-103', number: '103', condition: 'ready' },
]
const reservations = [
  { id: 'r1', roomId: 'room-101', status: 'confirmed', checkIn: '2026-10-10', checkOut: '2026-10-13' },
  { id: 'r2', roomId: 'room-101', status: 'option', checkIn: '2026-10-12', checkOut: '2026-10-14' },
  { id: 'r3', roomId: 'room-102', status: 'confirmed', checkIn: '2026-10-11', checkOut: '2026-10-12' },
  { id: 'r4', roomId: 'room-103', status: 'cancelled', checkIn: '2026-10-11', checkOut: '2026-10-12' },
  { id: 'r5', roomId: 'room-103', status: 'checked_out', checkIn: '2026-10-11', checkOut: '2026-10-12' },
]
const problems = findPlanningProblems(reservations, rooms, '2026-10-09', '2026-10-20')
check(problems.overlapIds.has('r1') && problems.overlapIds.has('r2'), 'overlapping active reservations are both identified')
check(problems.blockedRoomIds.has('room-102'), 'out-of-order rooms are alerted even without a reservation')
check(problems.blockedIds.has('r3'), 'active reservations in an out-of-order room are flagged')
check(!problems.overlapIds.has('r4') && !problems.overlapIds.has('r5'), 'cancelled and checked-out stays are ignored for planner conflicts')

const planning = readFileSync(new URL('../src/pages/Planning.jsx', import.meta.url), 'utf8')
for (const [snippet, label] of [
  ['onDragOver={(event) => dragOverCell(event, room, day)}', 'grid cells support drag targets'],
  ['onPointerDown={(event) => startResize(event, reservation)}', 'reservation duration has a draggable resize handle'],
  ['api.saveReservation({ ...reservation, roomId: room.id, checkIn, checkOut })', 'drag-and-drop persists a moved reservation'],
  ['api.saveReservation({ ...reservation, checkOut })', 'resize persists the checked date range'],
  ["[7, 14, 30].map((span)", 'planner horizon choices are 7, 14 and 30 days'],
  ['planningProblems.blockedRoomIds.size > 0', 'maintenance alerts are shown without requiring a booking'],
  ["searchSelection?.reservationId === reservation.id", 'search results highlight the matching reservation'],
]) check(planning.includes(snippet), label)

const translationKeys = [
  'planHorizon',
  'planDaySpan',
  'planSearchPlaceholder',
  'planSearchNoResults',
  'planReference',
  'planDragHint',
  'planResizeHint',
  'planMoveConfirm',
  'planMoveSuccess',
  'planResizeConfirm',
  'planResizeSuccess',
  'planOverlapAlert',
  'planMaintenanceAlert',
  'planOverlapCount',
  'planBlockedRoomsCount',
  'planArrivalsToday',
  'planDeparturesToday',
]
for (const lang of ['fr', 'ar', 'en']) {
  for (const key of translationKeys) check(Boolean(dict[lang][key]), `${lang} translation exists: ${key}`)
}

console.log(`\n${checks} planning enhancement tests passed`)
