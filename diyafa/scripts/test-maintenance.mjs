import {
  applyMaintenanceBlocks,
  conditionAfterMaintenanceResolution,
  hasActiveMaintenanceBlocker,
  normalizeMaintenanceRequests,
  previousMaintenanceRoomCondition,
} from '../src/maintenance.js'
import {
  activeHousekeepingTask,
  updateHousekeepingTaskForRoom,
} from '../src/housekeeping.js'
import { mergeUsers } from '../src/seed.js'
import { hotelPayload } from '../src/backup.js'
import { can, canPage, homePage, pageSpaces } from '../src/roles.js'

let n = 0
function ok(condition, message) {
  if (!condition) {
    console.error('FAIL', message)
    process.exitCode = 1
    return
  }
  n += 1
  console.log('ok', message)
}

const room = { id: 'r101', number: '101', typeId: 'std', condition: 'ready' }
const dirtyRoom = { ...room, condition: 'dirty' }
const raw = [
  { id: 'm1', roomId: room.id, roomNumber: '101', description: '  Faucet leak  ', status: 'unknown', priority: 'critical', blocksRoom: true },
  { id: 'm2', roomId: '', description: 'Lobby lamp', blocksRoom: true },
  { id: '', roomId: room.id, description: 'Invalid request' },
  { id: 'm3', description: '   ' },
]
const normalized = normalizeMaintenanceRequests(raw)
ok(normalized.length === 2, 'normalization drops malformed or empty requests')
ok(normalized[0].description === 'Faucet leak' && normalized[0].status === 'open', 'normalization trims descriptions and safely defaults status')
ok(normalized[0].priority === 'normal' && normalized[0].blocksRoom, 'normalization defaults invalid priority and preserves a valid room blocker')
ok(normalized[0].roomNumber === '101', 'normalization preserves the reported room number for historical requests')
ok(!normalized[1].blocksRoom && normalized[1].roomId === '', 'a common-area request cannot block a guest room')
ok(normalizeMaintenanceRequests(normalized).length === 2, 'maintenance normalization is idempotent')

const openBlock = { id: 'open', roomId: room.id, description: 'Leak', status: 'open', blocksRoom: true }
const payload = hotelPayload({ settings: { setupComplete: true }, rooms: [room], maintenanceRequests: [openBlock], user: {}, page: 'maintenance', lang: 'fr' })
ok(payload.maintenanceRequests?.[0]?.id === openBlock.id && !('user' in payload), 'maintenance requests are included in persistent backup and sync payloads')
const workingBlock = { ...openBlock, id: 'working', status: 'in_progress' }
const resolvedBlock = { ...openBlock, id: 'resolved', status: 'resolved' }
ok(hasActiveMaintenanceBlocker([openBlock], room.id), 'an open blocking request blocks its room')
ok(hasActiveMaintenanceBlocker([workingBlock], room.id), 'an in-progress blocking request still blocks its room')
ok(!hasActiveMaintenanceBlocker([resolvedBlock], room.id), 'a resolved request no longer blocks its room')
ok(!hasActiveMaintenanceBlocker([{ ...openBlock, blocksRoom: false }], room.id), 'a non-blocking request leaves room availability unchanged')
ok(!hasActiveMaintenanceBlocker([openBlock], 'another-room'), 'a request never blocks a different room')

const blockedRooms = applyMaintenanceBlocks([openBlock], [room, { id: 'r102', typeId: 'std', condition: 'dirty' }])
ok(blockedRooms[0].condition === 'ooo' && blockedRooms[1].condition === 'dirty', 'applying blockers only changes the affected room')
ok(room.condition === 'ready', 'applying a blocker does not mutate the source room')
const unblockedRooms = applyMaintenanceBlocks([], [room])
ok(unblockedRooms.length === 1 && unblockedRooms[0] === room, 'no active blocker leaves a valid room list unchanged')

const first = {
  ...openBlock,
  previousRoomCondition: previousMaintenanceRoomCondition([], room.id, room.condition),
}
const nextPrevious = previousMaintenanceRoomCondition([first], room.id, 'ooo')
const second = {
  ...openBlock,
  id: 'second',
  previousRoomCondition: nextPrevious,
}
ok(first.previousRoomCondition === 'ready' && second.previousRoomCondition === 'ready', 'stacked blockers retain the original room condition')
const firstResolved = { ...first, status: 'resolved' }
const secondResolved = { ...second, status: 'resolved' }
ok(conditionAfterMaintenanceResolution(firstResolved, [firstResolved, second]) === 'ooo', 'resolving one of several blockers keeps the room out of service')
ok(conditionAfterMaintenanceResolution(secondResolved, [first, secondResolved]) === 'ooo', 'resolving blockers in the opposite order also keeps the room blocked')
ok(conditionAfterMaintenanceResolution(secondResolved, [firstResolved, secondResolved]) === 'dirty', 'resolving the last blocker sends an unoccupied room back to housekeeping')
ok(conditionAfterMaintenanceResolution(firstResolved, [firstResolved, secondResolved]) === 'dirty', 'the final repair restores housekeeping whichever blocker resolves last')
ok(conditionAfterMaintenanceResolution(firstResolved, [firstResolved], true) === 'ready', 'resolving maintenance while a guest is still checked in does not create a premature cleaning task')

const manualOoo = {
  ...openBlock,
  roomId: 'r_manual',
  previousRoomCondition: previousMaintenanceRoomCondition([], 'r_manual', 'ooo'),
}
ok(conditionAfterMaintenanceResolution({ ...manualOoo, status: 'resolved' }, [{ ...manualOoo, status: 'resolved' }]) === 'ooo', 'resolution preserves a room that was already manually out of service')
ok(conditionAfterMaintenanceResolution({ ...openBlock, blocksRoom: false }, []) === null, 'a non-blocking repair does not change room condition')

let tasks = updateHousekeepingTaskForRoom([], dirtyRoom, 'dirty', { today: '2026-09-07', at: 1000 })
ok(activeHousekeepingTask(tasks, room.id)?.status === 'dirty', 'a dirty room has an active housekeeping task before maintenance')
tasks = updateHousekeepingTaskForRoom(tasks, { ...dirtyRoom, condition: 'ooo' }, 'ooo', { at: 2000 })
ok(tasks[0].status === 'cancelled' && !tasks[0].completedAt, 'blocking maintenance cancels, but does not complete, an open cleaning task')
tasks = updateHousekeepingTaskForRoom(tasks, dirtyRoom, 'dirty', { today: '2026-09-07', at: 3000 })
ok(tasks.length === 2 && tasks[0].status === 'cancelled', 'repair resolution creates a fresh housekeeping task and keeps the old history')
ok(activeHousekeepingTask(tasks, room.id)?.status === 'dirty', 'the room is available to housekeeping after repair')

const maintenanceUser = { id: 'u_mnt', username: 'tech', password: 'x', name: 'Technicien', role: 'maintenance' }
const users = mergeUsers([
  { id: 'u_admin', username: 'admin', password: 'x', name: 'Direction', role: 'admin' },
  maintenanceUser,
])
ok(users.some((user) => user.id === maintenanceUser.id && user.role === 'maintenance'), 'maintenance accounts survive data normalization')
ok(canPage('maintenance', 'maintenance') && homePage('maintenance') === 'maintenance', 'maintenance technicians open the maintenance board by default')
ok(canPage('restaurant', 'maintenance') && pageSpaces('maintenance').includes('restaurant'), 'restaurant staff can report problems from their workspace')
ok(can('maintenance', 'reportMaintenance') && can('housekeeping', 'reportMaintenance'), 'maintenance and housekeeping staff can report a fault')
ok(can('maintenance', 'updateMaintenance') && !can('maintenance', 'assignMaintenance'), 'technicians can update repairs but cannot reassign them')
ok(can('reception', 'assignMaintenance') && can('admin', 'assignMaintenance'), 'reception and admins can assign maintenance requests')

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)
