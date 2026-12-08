import { ACTIVE_STATUSES, guestName, invoiceNumber, overlaps } from './utils.js'

export const PLANNING_CELL_WIDTHS = Object.freeze({ 7: 96, 14: 76, 30: 50 })

export function planningCellWidth(days) {
  return PLANNING_CELL_WIDTHS[Number(days)] || PLANNING_CELL_WIDTHS[14]
}

export function normalizePlanningSearch(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .toLowerCase()
    .trim()
}

export function planningSearchReady(value) {
  const query = normalizePlanningSearch(value)
  return query.length >= 2 || /^\d+$/.test(query)
}

export function planningReservationReference(reservation, settings = {}) {
  if (!reservation) return ''
  const directReference = [
    reservation.reference,
    reservation.bookingReference,
    reservation.externalReference,
    reservation.bookingRef,
    reservation.externalId,
    reservation.sourceReference,
    reservation.sourceRef,
    reservation.icalUid,
    reservation.confirmationCode,
  ].find(Boolean)
  if (directReference) return String(directReference)
  try {
    return invoiceNumber(reservation, settings || {})
  } catch {
    return ''
  }
}

export function planningReservationMatches({ reservation, guest, room, settings }, query) {
  const normalizedQuery = normalizePlanningSearch(query)
  if (!normalizedQuery || !reservation) return false
  const reference = planningReservationReference(reservation, settings)
  const searchable = [
    reservation.id,
    reservation.reference,
    reservation.bookingReference,
    reservation.externalReference,
    reservation.bookingRef,
    reservation.externalId,
    reservation.sourceReference,
    reservation.sourceRef,
    reservation.icalUid,
    reservation.confirmationCode,
    reservation.code,
    reservation.reservationNumber,
    reservation.confirmationNumber,
    reference,
    guestName(guest),
    guest?.phone,
    String(guest?.phone || '').replace(/\D/g, ''),
    guest?.email,
    room?.number,
  ].filter(Boolean).join(' ')
  return normalizePlanningSearch(searchable).includes(normalizedQuery)
}

export function findPlanningProblems(reservations = [], rooms = [], from, to) {
  const roomById = new Map(rooms.map((room) => [room.id, room]))
  const blockedRoomIds = new Set(rooms.filter((room) => room.condition === 'ooo').map((room) => room.id))
  const active = reservations.filter((reservation) =>
    ACTIVE_STATUSES.includes(reservation.status)
    && reservation.checkIn < to
    && reservation.checkOut > from
    && roomById.has(reservation.roomId),
  )
  const byRoom = new Map()
  const blockedIds = new Set()
  for (const reservation of active) {
    if (blockedRoomIds.has(reservation.roomId)) blockedIds.add(reservation.id)
    if (!byRoom.has(reservation.roomId)) byRoom.set(reservation.roomId, [])
    byRoom.get(reservation.roomId).push(reservation)
  }
  const overlapIds = new Set()
  for (const items of byRoom.values()) {
    items.sort((a, b) => a.checkIn.localeCompare(b.checkIn))
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length && items[j].checkIn < items[i].checkOut; j++) {
        if (!overlaps(items[i].checkIn, items[i].checkOut, items[j].checkIn, items[j].checkOut)) continue
        overlapIds.add(items[i].id)
        overlapIds.add(items[j].id)
      }
    }
  }
  return { overlapIds, blockedIds, blockedRoomIds }
}
