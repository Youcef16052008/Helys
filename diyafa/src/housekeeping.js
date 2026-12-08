import { isGuestRoom, uid } from './utils.js'

const ACTIVE_STATUSES = new Set(['dirty', 'cleaning'])

function listOf(tasks) {
  return Array.isArray(tasks) ? tasks.filter(Boolean) : []
}

export function activeHousekeepingTask(tasks, roomId) {
  const list = listOf(tasks)
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const task = list[i]
    if (task.roomId === roomId && ACTIVE_STATUSES.has(task.status)) return task
  }
  return null
}

function actorFields(user) {
  return {
    userId: user?.id || '',
    userName: user?.name || '',
  }
}

export function updateHousekeepingTaskForRoom(tasks, room, condition, context = {}) {
  const list = listOf(tasks)
  if (!room?.id || !isGuestRoom(room)) return list

  const actor = actorFields(context.user)
  const now = context.at || Date.now()
  const active = activeHousekeepingTask(list, room.id)

  if (ACTIVE_STATUSES.has(condition)) {
    if (!active) {
      const task = {
        id: uid('hk'),
        roomId: room.id,
        reservationId: context.reservationId || '',
        status: condition,
        assignedToId: '',
        assignedToName: '',
        createdAt: now,
        createdDate: context.today || '',
        createdByUserId: actor.userId,
        createdByName: actor.userName,
        startedAt: condition === 'cleaning' ? now : 0,
        startedByUserId: condition === 'cleaning' ? actor.userId : '',
        startedByName: condition === 'cleaning' ? actor.userName : '',
        completedAt: 0,
        completedByUserId: '',
        completedByName: '',
      }
      return [...list, task]
    }

    return list.map((task) => {
      if (task.id !== active.id) return task
      const next = {
        ...task,
        status: condition,
        reservationId: context.reservationId || task.reservationId || '',
      }
      if (condition === 'cleaning' && active.status !== 'cleaning') {
        next.startedAt = now
        next.startedByUserId = actor.userId
        next.startedByName = actor.userName
      } else if (condition === 'dirty' && active.status === 'cleaning') {
        next.startedAt = 0
        next.startedByUserId = ''
        next.startedByName = ''
      }
      return next
    })
  }

  if (condition === 'ready' && active) {
    return list.map((task) => task.id === active.id
      ? {
        ...task,
        status: 'done',
        completedAt: now,
        completedByUserId: actor.userId,
        completedByName: actor.userName,
      }
      : task)
  }

  if (condition === 'ooo' && active) {
    return list.map((task) => task.id === active.id
      ? {
        ...task,
        status: 'cancelled',
        cancelledAt: now,
        cancelledByUserId: actor.userId,
        cancelledByName: actor.userName,
      }
      : task)
  }

  return list
}

export function normalizeHousekeepingTasks(tasks, rooms, today = '') {
  let normalized = listOf(tasks)
  for (const room of Array.isArray(rooms) ? rooms : []) {
    if (ACTIVE_STATUSES.has(room?.condition) || room?.condition === 'ooo') {
      normalized = updateHousekeepingTaskForRoom(normalized, room, room.condition, { today })
    }
  }
  return normalized
}

export function assignHousekeepingTask(tasks, roomId, assignee, actor, at = Date.now()) {
  const list = listOf(tasks)
  const active = activeHousekeepingTask(list, roomId)
  if (!active) return list

  return list.map((task) => task.id === active.id
    ? {
      ...task,
      assignedToId: assignee?.id || '',
      assignedToName: assignee?.name || '',
      assignedAt: assignee ? at : 0,
      assignedByUserId: actor?.id || '',
      assignedByName: actor?.name || '',
    }
    : task)
}
