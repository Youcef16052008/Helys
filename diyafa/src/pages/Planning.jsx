import { useMemo, useRef, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field } from '../ui.jsx'
import { useStore } from '../store.jsx'
import {
  findPlanningProblems,
  normalizePlanningSearch,
  planningCellWidth,
  planningReservationMatches,
  planningReservationReference,
  planningSearchReady,
} from '../planningUtils.js'
import {
  ACTIVE_STATUSES,
  addDays,
  daysDiff,
  formatDate,
  formatDayHead,
  guestName,
  isGuestRoom,
  isRoomFree,
  isWeekendDZ,
  nights,
  roomBeds,
  roomTypeName,
  todayISO,
} from '../utils.js'

function paxOf(res) {
  return (Number(res?.adults) || 1) + (Number(res?.children) || 0)
}

function cellKind(room, reservations, day) {
  if (room.condition === 'ooo') return 'ooo'
  if (!isRoomFree(reservations, room.id, day, addDays(day, 1))) return 'busy'
  return 'free'
}

function compareFloors(a, b) {
  const na = Number(a)
  const nb = Number(b)
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb
  return String(a).localeCompare(String(b), undefined, { numeric: true })
}

export default function Planning({ onNew, onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today
  const [start, setStart] = useState(today)
  const [picked, setPicked] = useState(today)
  const [days, setDays] = useState(14)
  const cellWidth = planningCellWidth(days)
  const [typeFilter, setTypeFilter] = useState('all')
  const [floorFilter, setFloorFilter] = useState('all')
  const [availabilityFilter, setAvailabilityFilter] = useState('all')
  const [stayFrom, setStayFrom] = useState(today)
  const [stayTo, setStayTo] = useState(addDays(today, 1))
  const [searchedStay, setSearchedStay] = useState(null)
  const [stayError, setStayError] = useState('')
  const [stayPanelOpen, setStayPanelOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [searchSelection, setSearchSelection] = useState(null)
  const [draggingId, setDraggingId] = useState('')
  const [dropTarget, setDropTarget] = useState('')
  const [resizePreview, setResizePreview] = useState(null)
  const draggedIdRef = useRef('')
  const suppressClickRef = useRef('')
  const suppressDropClickRef = useRef('')
  const resizeRef = useRef(null)
  const dates = Array.from({ length: days }, (_, i) => addDays(start, i))

  const rooms = useMemo(
    () =>
      [...state.rooms]
        .filter(isGuestRoom)
        .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true })),
    [state.rooms],
  )

  const roomTypes = useMemo(() => {
    const ids = new Set(rooms.map((room) => room.typeId))
    return (state.roomTypes || [])
      .filter((type) => ids.has(type.id))
      .slice()
      .sort((a, b) => (roomTypeName(a, lang) || '').localeCompare(roomTypeName(b, lang) || '', lang))
  }, [rooms, state.roomTypes, lang])

  const floors = useMemo(() => {
    return [...new Set(rooms.map((room) => String(room.floor ?? '')).filter(Boolean))]
      .sort(compareFloors)
  }, [rooms])

  const filteredRooms = useMemo(() => rooms.filter((room) => {
    if (typeFilter !== 'all' && room.typeId !== typeFilter) return false
    if (floorFilter !== 'all' && String(room.floor ?? '') !== floorFilter) return false
    return true
  }), [rooms, typeFilter, floorFilter])

  const counts = useMemo(() => {
    return dates.map((day) => {
      let free = 0
      let busy = 0
      let ooo = 0
      for (const room of filteredRooms) {
        const kind = cellKind(room, state.reservations, day)
        if (kind === 'free') free += 1
        else if (kind === 'busy') busy += 1
        else ooo += 1
      }
      return { d: day, free, busy, ooo }
    })
  }, [dates, filteredRooms, state.reservations])

  const pick = counts.find((count) => count.d === picked) || counts[0]
  const pickDay = pick?.d || start

  const visibleRooms = useMemo(() => {
    if (availabilityFilter === 'all') return filteredRooms
    return filteredRooms.filter((room) => cellKind(room, state.reservations, pickDay) === availabilityFilter)
  }, [filteredRooms, state.reservations, pickDay, availabilityFilter])

  const freeRooms = useMemo(
    () => filteredRooms.filter((room) => cellKind(room, state.reservations, pickDay) === 'free'),
    [filteredRooms, state.reservations, pickDay],
  )

  const stayRooms = useMemo(() => {
    if (!searchedStay) return []
    return filteredRooms.filter((room) =>
      room.condition !== 'ooo'
      && isRoomFree(state.reservations, room.id, searchedStay.from, searchedStay.to),
    )
  }, [filteredRooms, state.reservations, searchedStay])

  const searchReady = planningSearchReady(searchTerm)
  const searchResults = useMemo(() => {
    const query = normalizePlanningSearch(searchTerm)
    if (!searchReady || searchSelection) return []
    const roomById = new Map(rooms.map((room) => [room.id, room]))
    const guestById = new Map(state.guests.map((guest) => [guest.id, guest]))
    const roomHits = rooms
      .filter((room) => normalizePlanningSearch(room.number).includes(query))
      .slice(0, 4)
      .map((room) => ({ kind: 'room', room }))
    const reservationHits = state.reservations
      .filter((reservation) => ACTIVE_STATUSES.includes(reservation.status))
      .map((reservation) => ({
        kind: 'reservation',
        reservation,
        guest: guestById.get(reservation.guestId),
        room: roomById.get(reservation.roomId),
      }))
      .filter(({ reservation, guest, room }) => room && planningReservationMatches({
        reservation,
        guest,
        room,
        settings: state.settings,
      }, query))
      .sort((a, b) => (a.reservation.checkIn || '').localeCompare(b.reservation.checkIn || ''))
      .slice(0, 8)
    return [...roomHits, ...reservationHits].slice(0, 10)
  }, [searchTerm, searchReady, searchSelection, rooms, state.reservations, state.guests, state.settings])

  const searchVisibleRooms = useMemo(() => {
    if (!searchSelection) return visibleRooms
    return visibleRooms.filter((room) => room.id === searchSelection.roomId)
  }, [visibleRooms, searchSelection])

  const planningProblems = useMemo(
    () => findPlanningProblems(state.reservations, searchVisibleRooms, start, addDays(start, days)),
    [state.reservations, searchVisibleRooms, start, days],
  )
  const affectedReservationIds = useMemo(
    () => new Set([...planningProblems.overlapIds, ...planningProblems.blockedIds]),
    [planningProblems],
  )

  const todayEvents = useMemo(() => {
    const roomIds = new Set(filteredRooms.map((room) => room.id))
    const reservations = state.reservations.filter((reservation) => roomIds.has(reservation.roomId))
    return {
      arrivals: reservations.filter((reservation) =>
        ACTIVE_STATUSES.includes(reservation.status) && reservation.checkIn === today,
      ).length,
      departures: reservations.filter((reservation) =>
        ['checked_in', 'checked_out'].includes(reservation.status) && reservation.checkOut === today,
      ).length,
    }
  }, [filteredRooms, state.reservations, today])

  function shiftWindow(direction) {
    const step = days === 14 ? 7 : days
    const nextStart = addDays(start, direction * step)
    const nextEnd = addDays(nextStart, days)
    setStart(nextStart)
    if (picked < nextStart || picked >= nextEnd) setPicked(nextStart)
  }

  function setViewDays(value) {
    const nextDays = Number(value) || 14
    setDays(nextDays)
    if (picked < start || picked >= addDays(start, nextDays)) setPicked(start)
  }

  function onCell(room, day, kind) {
    const key = `${room.id}|${day}`
    if (suppressDropClickRef.current === key) {
      suppressDropClickRef.current = ''
      return
    }
    if (kind !== 'free') return
    onNew({ roomId: room.id, checkIn: day, checkOut: addDays(day, 1) })
  }

  function checkStayAvailability() {
    if (!stayFrom || !stayTo || stayTo <= stayFrom) {
      setStayError('dateOrder')
      setSearchedStay(null)
      return
    }
    setStayError('')
    setSearchedStay({ from: stayFrom, to: stayTo })
  }

  function resetSearch() {
    setSearchTerm('')
    setSearchSelection(null)
  }

  function resetFilters() {
    setTypeFilter('all')
    setFloorFilter('all')
    setAvailabilityFilter('all')
    resetSearch()
  }

  function selectSearchResult(result) {
    setTypeFilter('all')
    setFloorFilter('all')
    setAvailabilityFilter('all')
    if (result.kind === 'room') {
      setSearchSelection({ kind: 'room', roomId: result.room.id })
      setSearchTerm(String(result.room.number))
      return
    }
    const reservation = result.reservation
    const jumpDate = reservation.checkIn > today
      ? reservation.checkIn
      : reservation.checkOut > today ? today : reservation.checkIn
    setStart(jumpDate)
    setPicked(jumpDate)
    setSearchSelection({ kind: 'reservation', roomId: reservation.roomId, reservationId: reservation.id })
    setSearchTerm(`${guestName(result.guest)} · ${planningReservationReference(reservation, state.settings)}`)
  }

  function canDropReservation(reservation, room, day) {
    if (!reservation || !['option', 'confirmed', 'checked_in'].includes(reservation.status)) return false
    if (!room || room.condition === 'ooo') return false
    if (reservation.status === 'checked_in') {
      if (room.id === reservation.roomId || day < reservation.checkIn || day >= reservation.checkOut) return false
      return isRoomFree(state.reservations, room.id, reservation.checkIn, reservation.checkOut, reservation.id)
    }
    if (room.id === reservation.roomId && day === reservation.checkIn) return false
    const checkOut = addDays(day, nights(reservation.checkIn, reservation.checkOut))
    return isRoomFree(state.reservations, room.id, day, checkOut, reservation.id)
  }

  function startReservationDrag(event, reservation) {
    if (resizeRef.current?.reservationId === reservation.id) {
      event.preventDefault()
      return
    }
    if (!['option', 'confirmed', 'checked_in'].includes(reservation.status)) {
      event.preventDefault()
      return
    }
    draggedIdRef.current = reservation.id
    setDraggingId(reservation.id)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', reservation.id)
  }

  function endReservationDrag() {
    draggedIdRef.current = ''
    setDraggingId('')
    setDropTarget('')
  }

  function dragOverCell(event, room, day) {
    const reservationId = draggedIdRef.current || event.dataTransfer.getData('text/plain')
    const reservation = state.reservations.find((item) => item.id === reservationId)
    if (!canDropReservation(reservation, room, day)) {
      setDropTarget('')
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropTarget(`${room.id}|${day}`)
  }

  function dateAtDragPointer(event) {
    const cells = event.currentTarget.closest('.p-cells')
    if (!cells) return picked
    const rect = cells.getBoundingClientRect()
    const actualCellWidth = rect.width / days || cellWidth
    const physicalIndex = Math.max(0, Math.min(days - 1, Math.floor((event.clientX - rect.left) / actualCellWidth)))
    const dayIndex = lang === 'ar' ? days - 1 - physicalIndex : physicalIndex
    return addDays(start, dayIndex)
  }

  function dragOverBar(event, room) {
    dragOverCell(event, room, dateAtDragPointer(event))
  }

  function dropOnBar(event, room) {
    dropReservation(event, room, dateAtDragPointer(event))
  }

  function dropReservation(event, room, day) {
    event.preventDefault()
    const reservationId = draggedIdRef.current || event.dataTransfer.getData('text/plain')
    const reservation = state.reservations.find((item) => item.id === reservationId)
    setDropTarget('')
    if (!canDropReservation(reservation, room, day)) return
    suppressDropClickRef.current = `${room.id}|${day}`
    setTimeout(() => {
      if (suppressDropClickRef.current === `${room.id}|${day}`) suppressDropClickRef.current = ''
    }, 300)
    const checkedIn = reservation.status === 'checked_in'
    const checkIn = checkedIn ? reservation.checkIn : day
    const checkOut = checkedIn
      ? reservation.checkOut
      : addDays(day, nights(reservation.checkIn, reservation.checkOut))
    const guest = state.guests.find((item) => item.id === reservation.guestId)
    if (!confirm(t(lang, 'planMoveConfirm', {
      guest: guestName(guest),
      room: room.number,
      date: formatDate(checkIn, lang),
    }))) return
    const result = api.saveReservation({ ...reservation, roomId: room.id, checkIn, checkOut })
    if (!result.ok) {
      api.toast(t(lang, result.error || 'roomTaken'))
      return
    }
    suppressClickRef.current = reservation.id
    setTimeout(() => {
      if (suppressClickRef.current === reservation.id) suppressClickRef.current = ''
    }, 300)
    api.toast(t(lang, 'planMoveSuccess'))
    setPicked(day)
  }

  function minimumStayNights(reservation) {
    if (reservation.status !== 'checked_in') return 1
    return Math.max(1, daysDiff(reservation.checkIn, today))
  }

  function commitResize(reservation, requestedNights) {
    const currentNights = nights(reservation.checkIn, reservation.checkOut)
    const nextNights = Math.max(minimumStayNights(reservation), Number(requestedNights) || 1)
    if (nextNights === currentNights) return false
    const checkOut = addDays(reservation.checkIn, nextNights)
    const room = state.rooms.find((item) => item.id === reservation.roomId)
    if (room?.condition === 'ooo' && nextNights > currentNights) {
      api.toast(t(lang, 'roomOutOfService'))
      return false
    }
    if (!isRoomFree(state.reservations, reservation.roomId, reservation.checkIn, checkOut, reservation.id)) {
      api.toast(t(lang, 'roomTaken'))
      return false
    }
    const guest = state.guests.find((item) => item.id === reservation.guestId)
    if (!confirm(t(lang, 'planResizeConfirm', {
      guest: guestName(guest),
      date: formatDate(checkOut, lang),
      n: nextNights,
    }))) return false
    const result = api.saveReservation({ ...reservation, checkOut })
    if (!result.ok) {
      api.toast(t(lang, result.error || 'roomTaken'))
      return false
    }
    api.toast(t(lang, 'planResizeSuccess'))
    return true
  }

  function startResize(event, reservation) {
    if (!['option', 'confirmed', 'checked_in'].includes(reservation.status)) return
    event.preventDefault()
    event.stopPropagation()
    const stayNights = nights(reservation.checkIn, reservation.checkOut)
    const cells = event.currentTarget.closest('.p-cells')
    const pixelWidth = cells?.getBoundingClientRect().width / days || cellWidth
    resizeRef.current = {
      reservationId: reservation.id,
      startX: event.clientX,
      pixelWidth,
      initialNights: stayNights,
      previewNights: stayNights,
      minNights: minimumStayNights(reservation),
    }
    setResizePreview({ reservationId: reservation.id, nights: stayNights })
    try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* pointer capture may be unavailable */ }
  }

  function moveResize(event, reservation) {
    const current = resizeRef.current
    if (!current || current.reservationId !== reservation.id) return
    const direction = lang === 'ar' ? -1 : 1
    const delta = Math.round(((event.clientX - current.startX) * direction) / current.pixelWidth)
    const previewNights = Math.max(current.minNights, current.initialNights + delta)
    resizeRef.current = { ...current, previewNights }
    setResizePreview({ reservationId: reservation.id, nights: previewNights })
  }

  function finishResize(event, reservation) {
    const current = resizeRef.current
    if (!current || current.reservationId !== reservation.id) return
    event.preventDefault()
    event.stopPropagation()
    resizeRef.current = null
    setResizePreview(null)
    if (current.previewNights !== current.initialNights) commitResize(reservation, current.previewNights)
  }

  function cancelResize(event, reservation) {
    if (resizeRef.current?.reservationId !== reservation.id) return
    event.stopPropagation()
    resizeRef.current = null
    setResizePreview(null)
  }

  function resizeByKeyboard(event, reservation) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    event.stopPropagation()
    const currentNights = nights(reservation.checkIn, reservation.checkOut)
    const extendKey = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight'
    const delta = event.key === extendKey ? 1 : -1
    commitResize(reservation, Math.max(minimumStayNights(reservation), currentNights + delta))
  }

  const hasActiveFilters = typeFilter !== 'all' || floorFilter !== 'all' || availabilityFilter !== 'all' || Boolean(searchTerm)

  return (
    <div className="planning-wrap">
      <div className="planning-toolbar">
        <div>
          <h1 style={{ fontSize: 22 }}>{t(lang, 'navPlanning')}</h1>
          <p className="muted tiny">{t(lang, 'planPickDay')} · {t(lang, 'dzWeekend')}</p>
        </div>
        <div className="row">
          <button className="btn ghost sm" onClick={() => shiftWindow(-1)}><Icon name="chevL" size={15} /></button>
          <button className="btn ghost sm" onClick={() => { setStart(todayISO()); setPicked(todayISO()) }}>{t(lang, 'today')}</button>
          <button className="btn ghost sm" onClick={() => shiftWindow(1)}><Icon name="chevR" size={15} /></button>
          <select className="select plan-horizon" style={{ height: 32, fontSize: 12.5 }} value={days} aria-label={t(lang, 'planHorizon')} onChange={(e) => setViewDays(e.target.value)}>
            {[7, 14, 30].map((span) => <option key={span} value={span}>{t(lang, 'planDaySpan', { n: span })}</option>)}
          </select>
          <input
            className="input"
            type="date"
            style={{ width: 142, height: 32, fontSize: 12.5 }}
            value={picked}
            onChange={(e) => {
              const day = e.target.value
              if (!day) return
              setPicked(day)
              setStart(day)
            }}
          />
          <button
            type="button"
            className={`btn sm ${stayPanelOpen || searchedStay ? 'info' : 'ghost'}`}
            aria-expanded={stayPanelOpen}
            onClick={() => setStayPanelOpen((v) => !v)}
          >
            <Icon name="search" size={14} /> {t(lang, 'planSearchAvail')}
          </button>
          <button className="btn gold sm" onClick={() => onNew({ checkIn: pickDay, checkOut: addDays(pickDay, 1) })}>
            <Icon name="plus" size={15} /> {t(lang, 'planBookDay')}
          </button>
        </div>
      </div>

      {/* Unified Compact Maquette 2 Filter & Availability Bar (keeps Tape Chart above the fold) */}
      <div className="plan-compact-bar">
        <div className="plan-compact-top">
          <div className="plan-search-wrap">
            <input
              className="input plan-search-input"
              style={{ height: 34, fontSize: 13 }}
              value={searchTerm}
              aria-label={t(lang, 'planSearchPlaceholder')}
              placeholder={t(lang, 'planSearchPlaceholder')}
              onChange={(e) => {
                setSearchTerm(e.target.value)
                setSearchSelection(null)
              }}
            />
            {searchTerm && (
              <button className="plan-search-clear" type="button" aria-label={t(lang, 'close')} onClick={resetSearch}>
                <Icon name="x" size={14} />
              </button>
            )}
            {searchReady && !searchSelection && (
              <div className="plan-search-results" role="listbox">
                {searchResults.map((result) => {
                  if (result.kind === 'room') {
                    const type = state.roomTypes.find((item) => item.id === result.room.typeId)
                    return (
                      <button key={`room-${result.room.id}`} type="button" role="option" onClick={() => selectSearchResult(result)}>
                        <b>{t(lang, 'roomNo', { n: result.room.number })}</b>
                        <span>{roomTypeName(type, lang)}{result.room.floor != null ? ` · ${t(lang, 'floor')} ${result.room.floor}` : ''}</span>
                      </button>
                    )
                  }
                  return (
                    <button key={`res-${result.reservation.id}`} type="button" role="option" onClick={() => selectSearchResult(result)}>
                      <b>{guestName(result.guest) || '—'}</b>
                      <span>{t(lang, 'roomNo', { n: result.room.number })} · {formatDate(result.reservation.checkIn, lang)} → {formatDate(result.reservation.checkOut, lang)} · {t(lang, 'planReference', { ref: planningReservationReference(result.reservation, state.settings) })}</span>
                    </button>
                  )
                })}
                {searchResults.length === 0 && <div className="plan-search-empty">{t(lang, 'planSearchNoResults')}</div>}
              </div>
            )}
          </div>
          <select className="select plan-compact-sel" aria-label={t(lang, 'roomType')} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">{t(lang, 'allTypes')}</option>
            {roomTypes.map((type) => (
              <option key={type.id} value={type.id}>{roomTypeName(type, lang)}</option>
            ))}
          </select>
          <select className="select plan-compact-sel" aria-label={t(lang, 'floor')} value={floorFilter} onChange={(e) => setFloorFilter(e.target.value)}>
            <option value="all">{t(lang, 'allFloors')}</option>
            {floors.map((floor) => <option key={floor} value={floor}>{t(lang, 'floor')} {floor}</option>)}
          </select>
          <select className="select plan-compact-sel" aria-label={t(lang, 'planFilterAvailability')} value={availabilityFilter} onChange={(e) => setAvailabilityFilter(e.target.value)}>
            <option value="all">{t(lang, 'all')}</option>
            <option value="free">{t(lang, 'planFilterFree')}</option>
            <option value="busy">{t(lang, 'planFilterBusy')}</option>
            <option value="ooo">{t(lang, 'planFilterOoo')}</option>
          </select>
          {hasActiveFilters && (
            <button className="btn sm ghost" type="button" onClick={resetFilters}>{t(lang, 'showAll')}</button>
          )}
        </div>

        <div className="plan-compact-avail">
          <div className="plan-avail-meta">
            <strong>{formatDate(pickDay, lang, { short: true })}</strong>
            <span aria-hidden="true">·</span>
            <span className="good-txt num">{t(lang, 'planFreeN', { n: pick?.free ?? 0 })}</span>
            <span aria-hidden="true">·</span>
            <span className="bad-txt num">{t(lang, 'planBusyN', { n: pick?.busy ?? 0 })}</span>
            {(pick?.ooo || 0) > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="muted num">{t(lang, 'planOooN', { n: pick.ooo })}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="muted num">{t(lang, 'planArrivalsToday', { n: todayEvents.arrivals })}</span>
            <span aria-hidden="true">·</span>
            <span className="muted num">{t(lang, 'planDeparturesToday', { n: todayEvents.departures })}</span>
          </div>
          {filteredRooms.length === 0 ? (
            <span className="tiny muted">{t(lang, 'planNoRooms')}</span>
          ) : freeRooms.length > 0 ? (
            <div className="plan-free-list">
              <span className="tiny muted">{t(lang, 'planFreeList')}:</span>
              {freeRooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  className="plan-free-chip num"
                  title={`${t(lang, 'roomNo', { n: room.number })} · ${pickDay}`}
                  onClick={() => onNew({ roomId: room.id, checkIn: pickDay, checkOut: addDays(pickDay, 1) })}
                >
                  {room.number}
                </button>
              ))}
            </div>
          ) : (
            <span className="tiny muted">{t(lang, 'planFull')}</span>
          )}
        </div>
      </div>

      {(stayPanelOpen || searchedStay) && (
        <div className="plan-stay-search">
          <div className="plan-stay-head">
            <div>
              <b>{t(lang, 'planSearchStay')}</b>
              <p className="tiny muted" style={{ margin: '2px 0 0' }}>{t(lang, 'planSearchStayHint')}</p>
            </div>
            <div className="plan-stay-fields">
              <Field label={t(lang, 'checkIn')}>
                <input
                  className="input"
                  style={{ height: 34 }}
                  type="date"
                  value={stayFrom}
                  onChange={(e) => {
                    const value = e.target.value
                    setStayFrom(value)
                    setStayError('')
                    setSearchedStay(null)
                    if (value && stayTo && stayTo <= value) setStayTo(addDays(value, 1))
                  }}
                />
              </Field>
              <Field label={t(lang, 'checkOut')}>
                <input
                  className="input"
                  style={{ height: 34 }}
                  type="date"
                  min={stayFrom ? addDays(stayFrom, 1) : undefined}
                  value={stayTo}
                  onChange={(e) => {
                    setStayTo(e.target.value)
                    setStayError('')
                    setSearchedStay(null)
                  }}
                />
              </Field>
              <button className="btn gold sm" type="button" onClick={checkStayAvailability}>
                <Icon name="search" size={14} /> {t(lang, 'planSearchAvail')}
              </button>
              <button
                className="btn ghost sm"
                type="button"
                aria-label={t(lang, 'close')}
                onClick={() => { setStayPanelOpen(false); setSearchedStay(null); setStayError('') }}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          </div>
          {stayError && <p className="tiny" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>{t(lang, stayError)}</p>}
          {searchedStay && (
            <div className="plan-stay-results">
              <div className="plan-stay-result-head">
                <b>{t(lang, 'planRangeAvailable', { n: stayRooms.length })}</b>
                <span className="tiny muted">{formatDate(searchedStay.from, lang)} → {formatDate(searchedStay.to, lang)}</span>
              </div>
              {stayRooms.length > 0 ? (
                <div className="plan-free-list">
                  <span className="tiny muted">{t(lang, 'planBookRange')} :</span>
                  {stayRooms.map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      className="btn sm ghost"
                      title={t(lang, 'planBookRange')}
                      onClick={() => onNew({ roomId: room.id, checkIn: searchedStay.from, checkOut: searchedStay.to })}
                    >
                      <Icon name="plus" size={14} /> {room.number}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="tiny muted" style={{ margin: '6px 0 0' }}>{t(lang, 'planRangeNone')}</p>
              )}
            </div>
          )}
        </div>
      )}

      {(planningProblems.overlapIds.size > 0 || planningProblems.blockedRoomIds.size > 0) && (
        <div className="plan-conflict-alert" role="alert">
          <Icon name="alert" size={16} />
          <div className="plan-alert-items">
            {planningProblems.overlapIds.size > 0 && (
              <span className="plan-alert-item overlap">
                {t(lang, 'planOverlapCount', { n: planningProblems.overlapIds.size })}
              </span>
            )}
            {planningProblems.blockedRoomIds.size > 0 && (
              <span className="plan-alert-item maintenance">
                {t(lang, 'planBlockedRoomsCount', { n: planningProblems.blockedRoomIds.size })}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="legend" style={{ marginBottom: 8 }}>
        <span><i style={{ background: 'var(--plan-free)' }} />{t(lang, 'occFree')}</span>
        <span><i style={{ background: 'var(--plan-busy)' }} />{t(lang, 'planFilterBusy')}</span>
        <span><i style={{ background: 'var(--plan-ooo)' }} />{t(lang, 'condOoo')}</span>
        <span><i style={{ background: 'var(--status-checked-in)' }} />{t(lang, 'stCheckedIn')}</span>
        <span><i style={{ background: 'var(--status-confirmed)' }} />{t(lang, 'stConfirmed')}</span>
        <span><i style={{ background: 'var(--status-option)' }} />{t(lang, 'stOption')}</span>
      </div>
      <div className="planning-scroll">
        <div className={`p-grid plan-density-${days}`} style={{ '--plan-cell-width': `${cellWidth}px` }}>
          <div className="p-head">
            <div className="p-sticky">{t(lang, 'room')}</div>
            <div className="p-days">
              {counts.map((count) => {
                const head = formatDayHead(count.d, lang)
                const classes = [
                  'p-day',
                  count.d === today ? 'today' : '',
                  isWeekendDZ(count.d) ? 'weekend' : '',
                  count.d === picked ? 'picked' : '',
                ].join(' ')
                return (
                  <button
                    key={count.d}
                    type="button"
                    className={classes}
                    onClick={() => setPicked(count.d)}
                    title={formatDate(count.d, lang, { weekday: true })}
                  >
                    {head.wd}
                    <b>{head.num}</b>
                    <span
                      className={`avail ${count.free === 0 ? 'full' : ''}`}
                      title={count.free === 0 ? t(lang, 'planFull') : t(lang, 'planFreeN', { n: count.free })}
                      aria-label={count.free === 0 ? t(lang, 'planFull') : t(lang, 'planFreeN', { n: count.free })}
                    >
                      {days === 30 ? count.free : count.free === 0 ? t(lang, 'planFull') : t(lang, 'planFreeN', { n: count.free })}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          {searchVisibleRooms.map((room) => {
            const type = state.roomTypes.find((item) => item.id === room.typeId)
            const bars = state.reservations.filter(
              (reservation) => reservation.roomId === room.id
                && ACTIVE_STATUSES.includes(reservation.status)
                && reservation.checkIn < addDays(start, days)
                && reservation.checkOut > start,
            )
            return (
              <div className={`p-row ${room.condition === 'ooo' ? 'maintenance-blocked' : ''}`} key={room.id}>
                <div className={`p-sticky ${searchSelection?.roomId === room.id ? 'search-room-match' : ''}`}>
                  <span className="p-room-number" title={room.condition === 'ooo' ? t(lang, 'planMaintenanceAlert') : undefined}>
                    {room.condition === 'ooo' && <Icon name="wrench" size={13} />}
                    {room.number}
                  </span>
                  <span className="tiny muted">{roomBeds(room, lang) || roomTypeName(type, lang)}</span>
                </div>
                <div className="p-cells" style={{ width: days * cellWidth }}>
                  {dates.map((day) => {
                    const kind = cellKind(room, state.reservations, day)
                    const dropKey = `${room.id}|${day}`
                    return (
                      <button
                        key={day}
                        className={[
                          'p-cell', kind,
                          day === today ? 'today' : '',
                          isWeekendDZ(day) ? 'weekend' : '',
                          day === picked ? 'picked' : '',
                          dropTarget === dropKey ? 'drop-target' : '',
                        ].filter(Boolean).join(' ')}
                        onClick={() => onCell(room, day, kind)}
                        onDragOver={(event) => dragOverCell(event, room, day)}
                        onDragLeave={() => { if (dropTarget === dropKey) setDropTarget('') }}
                        onDrop={(event) => dropReservation(event, room, day)}
                        title={`${room.number} · ${formatDate(day, lang)} · ${t(lang, kind === 'free' ? 'planCellFree' : kind === 'busy' ? 'planCellBusy' : 'planCellOoo')}`}
                      />
                    )
                  })}
                  {bars.map((reservation) => {
                    const preview = resizePreview?.reservationId === reservation.id ? resizePreview.nights : nights(reservation.checkIn, reservation.checkOut)
                    const effectiveCheckOut = resizePreview?.reservationId === reservation.id
                      ? addDays(reservation.checkIn, resizePreview.nights)
                      : reservation.checkOut
                    const from = Math.max(0, daysDiff(start, reservation.checkIn))
                    const to = Math.min(days, daysDiff(start, effectiveCheckOut))
                    if (to <= from) return null
                    const guest = state.guests.find((item) => item.id === reservation.guestId)
                    const stayNights = nights(reservation.checkIn, reservation.checkOut)
                    const pax = paxOf(reservation)
                    const roomOutOfService = room.condition === 'ooo'
                    const hasOverlap = planningProblems.overlapIds.has(reservation.id)
                    const blockedByMaintenance = planningProblems.blockedIds.has(reservation.id)
                    const arrivalToday = ACTIVE_STATUSES.includes(reservation.status) && reservation.checkIn === today
                    const departureToday = reservation.status === 'checked_in' && reservation.checkOut === today
                    const hoveredDropDate = dropTarget.startsWith(`${room.id}|`) ? dropTarget.slice(String(room.id).length + 1) : ''
                    const dropOverThisBar = Boolean(hoveredDropDate && hoveredDropDate >= reservation.checkIn && hoveredDropDate < reservation.checkOut)
                    const reservationWarnings = [
                      affectedReservationIds.has(reservation.id) && 'warning',
                      hasOverlap && 'has-overlap',
                      blockedByMaintenance && 'on-ooo-room',
                      arrivalToday && 'today-arrival',
                      departureToday && 'today-departure',
                      resizePreview?.reservationId === reservation.id && 'resizing',
                    ].filter(Boolean).join(' ')
                    const movable = ['option', 'confirmed', 'checked_in'].includes(reservation.status)
                    const canResize = ['option', 'confirmed', 'checked_in'].includes(reservation.status)
                    return (
                      <div
                        key={reservation.id}
                        className={`res-bar ${reservation.status} ${reservationWarnings}${searchSelection?.reservationId === reservation.id ? ' search-match' : ''} ${draggingId === reservation.id ? 'dragging' : ''} ${movable ? 'movable' : ''} ${dropOverThisBar ? 'drop-hover' : ''}`}
                        style={{
                          insetInlineStart: from * cellWidth + 3,
                          width: Math.max(24, (to - from) * cellWidth - 6),
                        }}
                        draggable={movable && resizePreview?.reservationId !== reservation.id}
                        onDragStart={(event) => startReservationDrag(event, reservation)}
                        onDragEnd={endReservationDrag}
                        onDragOver={(event) => dragOverBar(event, room)}
                        onDragLeave={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget('')
                        }}
                        onDrop={(event) => dropOnBar(event, room)}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (suppressClickRef.current === reservation.id) {
                            suppressClickRef.current = ''
                            return
                          }
                          onOpen(reservation)
                        }}
                        onPointerMove={(event) => moveResize(event, reservation)}
                        onPointerUp={(event) => finishResize(event, reservation)}
                        onPointerCancel={(event) => cancelResize(event, reservation)}
                        title={`${guestName(guest)} · ${pax} ${t(lang, 'pers')} · ${resizePreview?.reservationId === reservation.id ? preview : stayNights} ${t(lang, 'nights')}${hasOverlap ? ` · ${t(lang, 'planOverlapAlert')}` : ''}${roomOutOfService ? ` · ${t(lang, 'planMaintenanceAlert')}` : ''}${arrivalToday ? ` · ${t(lang, 'planArrivalsToday', { n: 1 })}` : ''}${departureToday ? ` · ${t(lang, 'planDeparturesToday', { n: 1 })}` : ''}${canResize ? ` · ${t(lang, 'planResizeHint')}` : ''}${movable ? ` · ${t(lang, 'planDragHint')}` : ''}`}
                      >
                        {hasOverlap && <Icon name="alert" size={13} />}
                        {roomOutOfService && <Icon name="wrench" size={13} />}
                        {arrivalToday && <Icon name="door" size={13} />}
                        {departureToday && <Icon name="check" size={13} />}
                        <span className="res-label">{guestName(guest)} · {pax} {t(lang, 'pers')} · {resizePreview?.reservationId === reservation.id ? preview : stayNights} {t(lang, 'nightsShort')}</span>
                        {canResize && <span
                          className="res-resize-handle"
                          role="button"
                          tabIndex={0}
                          aria-label={t(lang, 'planResizeHint')}
                          onPointerDown={(event) => startResize(event, reservation)}
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => resizeByKeyboard(event, reservation)}
                        />}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {searchVisibleRooms.length === 0 && <div className="plan-empty">{t(lang, 'planNoRooms')}</div>}
        </div>
      </div>
    </div>
  )
}
