import { readFileSync } from 'node:fs'
import { ACTIVE_STATUSES, isRoomFree } from '../src/utils.js'
import { dict } from '../src/i18n.js'

let n = 0
function ok(cond, msg) {
  if (!cond) {
    console.error('FAIL', msg)
    process.exitCode = 1
    return
  }
  n += 1
  console.log('ok', msg)
}

const roomId = 'room-101'
const reservations = [
  { id: 'r1', roomId, status: 'confirmed', checkIn: '2026-10-10', checkOut: '2026-10-13' },
]
ok(!isRoomFree(reservations, roomId, '2026-10-09', '2026-10-11'), 'le chevauchement au début bloque la période')
ok(!isRoomFree(reservations, roomId, '2026-10-12', '2026-10-15'), 'le chevauchement à la fin bloque la période')
ok(isRoomFree(reservations, roomId, '2026-10-13', '2026-10-15'), 'départ le jour de l’arrivée suivante ne crée pas de conflit')
ok(isRoomFree(reservations, 'room-102', '2026-10-10', '2026-10-13'), 'une autre chambre reste disponible')
ok(ACTIVE_STATUSES.includes('option') && ACTIVE_STATUSES.includes('confirmed') && ACTIVE_STATUSES.includes('checked_in'), 'options, confirmations et séjours en cours bloquent la disponibilité')
ok(!ACTIVE_STATUSES.includes('cancelled') && !ACTIVE_STATUSES.includes('no_show') && !ACTIVE_STATUSES.includes('checked_out'), 'annulés, no-show et séjours terminés ne bloquent pas la disponibilité')

const planning = readFileSync(new URL('../src/pages/Planning.jsx', import.meta.url), 'utf8')
ok(planning.includes("room.typeId !== typeFilter"), 'filtre par type de chambre')
ok(planning.includes("String(room.floor ?? '') !== floorFilter"), 'filtre par étage')
ok(planning.includes('availabilityFilter === \'all\''), 'filtre quotidien par disponibilité')
ok(planning.includes("cellKind(room, state.reservations, pickDay) === availabilityFilter"), 'disponibilité appliquée à la date choisie')
ok(planning.includes('isRoomFree(state.reservations, room.id, searchedStay.from, searchedStay.to)'), 'recherche de disponibilité sur toute la période')
ok(planning.includes("room.condition !== 'ooo'"), 'chambres hors service exclues des résultats de période')
ok(planning.includes('ACTIVE_STATUSES.includes(reservation.status)'), 'barres du planning alignées sur les statuts qui bloquent réellement une chambre')

for (const lang of ['fr', 'ar', 'en']) {
  for (const key of [
    'planFilters',
    'planFilterAvailability',
    'planFilterFree',
    'planFilterBusy',
    'planFilterOoo',
    'planNoRooms',
    'planSearchStay',
    'planSearchStayHint',
    'planSearchAvail',
    'planRangeAvailable',
    'planRangeNone',
    'planBookRange',
  ]) {
    ok(Boolean(dict[lang][key]), `${lang} : traduction ${key}`)
  }
}

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)
