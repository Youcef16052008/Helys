import {
  activeHousekeepingTask,
  assignHousekeepingTask,
  normalizeHousekeepingTasks,
  updateHousekeepingTaskForRoom,
} from '../src/housekeeping.js'
import { mergeUsers } from '../src/seed.js'
import { can, canPage, homePage } from '../src/roles.js'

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

const today = '2026-09-07'
const room = { id: 'r101', number: '101', typeId: 'standard', condition: 'dirty' }
const staffRoom = { id: 'staff', typeId: 'staff', condition: 'dirty' }
const depotRoom = { id: 'depot', typeId: 'depot', condition: 'dirty' }

let tasks = normalizeHousekeepingTasks([], [room, staffRoom, depotRoom], today)
ok(tasks.length === 1, 'migration makes a task for an old dirty guest room only')
ok(tasks[0].roomId === room.id && tasks[0].status === 'dirty', 'task links to the dirty room')
ok(tasks[0].createdDate === today, 'migration stamps today')
ok(normalizeHousekeepingTasks(tasks, [room], today).length === 1, 'migration is idempotent')

const checkoutTask = updateHousekeepingTaskForRoom([], room, 'dirty', {
  user: { id: 'u_rec', name: 'Réception' },
  today,
  at: 1000,
  reservationId: 'res-1',
})[0]
ok(checkoutTask.reservationId === 'res-1', 'checkout task keeps its reservation link')
ok(checkoutTask.createdByName === 'Réception', 'task records who created it')

const housekeeper = { id: 'u_hk', name: 'Samia', role: 'housekeeping' }
const assigned = assignHousekeepingTask([checkoutTask], room.id, housekeeper, { id: 'u_admin', name: 'Direction' }, 2000)
ok(assigned[0].assignedToId === housekeeper.id && assigned[0].assignedToName === housekeeper.name, 'assignment stores the housekeeper')
ok(assigned[0].assignedByName === 'Direction' && assigned[0].assignedAt === 2000, 'assignment stores who and when')
ok(activeHousekeepingTask(assigned, room.id)?.id === checkoutTask.id, 'assigned task stays active')

const cleaning = updateHousekeepingTaskForRoom(assigned, { ...room, condition: 'cleaning' }, 'cleaning', {
  user: housekeeper,
  today,
  at: 3000,
})
ok(cleaning[0].status === 'cleaning', 'starting work moves task to in progress')
ok(cleaning[0].startedByName === 'Samia' && cleaning[0].startedAt === 3000, 'task records who started and when')
ok(cleaning[0].assignedToId === housekeeper.id, 'starting work preserves assignment')

const ready = updateHousekeepingTaskForRoom(cleaning, { ...room, condition: 'ready' }, 'ready', {
  user: housekeeper,
  today,
  at: 4000,
})
ok(ready[0].status === 'done', 'marking ready completes the task')
ok(ready[0].completedByName === 'Samia' && ready[0].completedAt === 4000, 'completion records who and when')
ok(activeHousekeepingTask(ready, room.id) === null, 'completed task is no longer active')

const outOfOrder = updateHousekeepingTaskForRoom([checkoutTask], { ...room, condition: 'ooo' }, 'ooo', {
  user: { id: 'u_admin', name: 'Direction' },
  at: 4500,
})
ok(outOfOrder[0].status === 'cancelled' && outOfOrder[0].cancelledAt === 4500, 'out-of-order room pauses its open cleaning task')
const reopened = updateHousekeepingTaskForRoom(outOfOrder, { ...room, condition: 'ready' }, 'ready', { user: housekeeper, at: 4600 })
ok(reopened[0].status === 'cancelled' && !reopened[0].completedAt, 'maintenance release does not falsely mark cleaning complete')

const nextTaskList = updateHousekeepingTaskForRoom(ready, room, 'dirty', { today, at: 5000 })
ok(nextTaskList.length === 2, 'a later checkout creates a new task without erasing history')
ok(nextTaskList[0].status === 'done' && activeHousekeepingTask(nextTaskList, room.id)?.status === 'dirty', 'new task is active while completed history remains')

const cleared = assignHousekeepingTask(nextTaskList, room.id, null, { id: 'u_admin', name: 'Direction' }, 6000)
ok(activeHousekeepingTask(cleared, room.id)?.assignedToId === '', 'manager can clear an assignment')

ok(canPage('housekeeping', 'rooms') && homePage('housekeeping') === 'rooms', 'housekeeping role opens the room board')
ok(can('reception', 'assignHousekeeping') && can('admin', 'assignHousekeeping'), 'reception and admin can assign tasks')
ok(!can('housekeeping', 'assignHousekeeping'), 'housekeeping staff cannot reassign tasks')
const users = mergeUsers([
  { id: 'u_admin', username: 'admin', password: 'x', name: 'Direction', role: 'admin' },
  { id: housekeeper.id, username: 'samia', password: 'x', name: housekeeper.name, role: 'housekeeping' },
])
ok(users.some((user) => user.id === housekeeper.id && user.role === 'housekeeping'), 'housekeeping accounts survive data normalization')

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)
