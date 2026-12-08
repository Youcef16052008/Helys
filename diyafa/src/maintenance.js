const ACTIVE_STATUSES = new Set(['open', 'in_progress'])
const VALID_STATUSES = new Set(['open', 'in_progress', 'resolved'])
const VALID_PRIORITIES = new Set(['low', 'normal', 'urgent'])

export function normalizeMaintenanceRequests(requests) {
  if (!Array.isArray(requests)) return []
  return requests
    .filter((request) => request && typeof request === 'object' && request.id && String(request.description || '').trim())
    .map((request) => ({
      ...request,
      roomId: request.roomId || '',
      roomNumber: String(request.roomNumber || ''),
      description: String(request.description || '').trim(),
      status: VALID_STATUSES.has(request.status) ? request.status : 'open',
      priority: VALID_PRIORITIES.has(request.priority) ? request.priority : 'normal',
      blocksRoom: Boolean(request.blocksRoom && request.roomId),
    }))
}

export function hasActiveMaintenanceBlocker(requests, roomId, exceptId = '') {
  if (!roomId) return false
  return (Array.isArray(requests) ? requests : []).some((request) => (
    request
    && request.id !== exceptId
    && request.roomId === roomId
    && request.blocksRoom === true
    && ACTIVE_STATUSES.has(request.status)
  ))
}

export function applyMaintenanceBlocks(requests, rooms) {
  if (!Array.isArray(rooms)) return []
  const blocked = new Set((Array.isArray(requests) ? requests : [])
    .filter((request) => request?.roomId && request.blocksRoom === true && ACTIVE_STATUSES.has(request.status))
    .map((request) => request.roomId))
  if (!blocked.size) return rooms
  return rooms.map((room) => (blocked.has(room.id) ? { ...room, condition: 'ooo' } : room))
}

export function previousMaintenanceRoomCondition(requests, roomId, fallback = 'ready') {
  const priorBlocker = (Array.isArray(requests) ? requests : []).find((request) => (
    request?.roomId === roomId
    && request.blocksRoom === true
    && ACTIVE_STATUSES.has(request.status)
  ))
  return priorBlocker?.previousRoomCondition || fallback || 'ready'
}

export function conditionAfterMaintenanceResolution(request, remainingRequests, roomOccupied = false) {
  if (!request?.blocksRoom || !request.roomId) return null
  if (hasActiveMaintenanceBlocker(remainingRequests, request.roomId)) return 'ooo'
  if (request.previousRoomCondition === 'ooo') return 'ooo'
  return roomOccupied ? 'ready' : 'dirty'
}
