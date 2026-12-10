import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { CondPill, Field, Modal } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { can } from '../roles.js'
import { activeHousekeepingTask } from '../housekeeping.js'
import { coveringTonight, formatTime, guestName, money, nights, roomTypeName } from '../utils.js'
import { loadUserFilters, saveUserFilters } from '../p1p2Features.js'

function paxOf(res) {
  return (Number(res?.adults) || 1) + (Number(res?.children) || 0)
}

function RoomStayLine({ res, lang }) {
  if (!res) return null
  const n = nights(res.checkIn, res.checkOut)
  return (
    <div className="room-stay">
      <b>{paxOf(res)}</b> {t(lang, 'pers')}
      <span>·</span>
      <b>{n}</b> {t(lang, 'nights')}
    </div>
  )
}

export default function Rooms({ onOpenRes, onNew }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today
  const occ = coveringTonight(state.reservations, today)
  const occMap = Object.fromEntries(occ.map((r) => [r.roomId, r]))
  const hk = state.user?.role === 'housekeeping'
  const userId = state.user?.id || 'anon'
  const saved = loadUserFilters(userId, 'rooms', { view: hk ? 'hk' : 'grid', filter: hk ? 'dirty' : 'all', floor: '' })
  const [view, setView] = useState(saved.view || (hk ? 'hk' : 'grid'))
  const [filter, setFilter] = useState(saved.filter || (hk ? 'dirty' : 'all'))
  const [floor, setFloor] = useState(saved.floor || '')
  const [edit, setEdit] = useState(null)

  function updateView(next) { setView(next); saveUserFilters(userId, 'rooms', { view: next, filter, floor }) }
  function updateFilter(next) { setFilter(next); saveUserFilters(userId, 'rooms', { view, filter: next, floor }) }
  function updateFloor(next) { setFloor(next); saveUserFilters(userId, 'rooms', { view, filter, floor: next }) }

  const floors = [...new Set(state.rooms.map((r) => r.floor))].sort()
  const guestRooms = state.rooms.filter((r) => r.typeId !== 'staff' && r.typeId !== 'depot')

  const list = useMemo(() => {
    return [...state.rooms]
      .filter((r) => !floor || String(r.floor) === String(floor))
      .filter((r) => {
        const busy = Boolean(occMap[r.id])
        if (filter === 'free') return !busy && (r.condition === 'ready' || r.condition === 'inspected')
        if (filter === 'busy') return busy
        if (filter === 'dirty') return r.condition === 'dirty' || r.condition === 'cleaning'
        if (filter === 'inspected') return r.condition === 'inspected'
        if (filter === 'ooo') return r.condition === 'ooo'
        return true
      })
      .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }))
  }, [state.rooms, filter, floor, occMap])

  const canEdit = !hk
  const dirtyN = guestRooms.filter((r) => r.condition === 'dirty').length
  const cleanN = guestRooms.filter((r) => r.condition === 'cleaning').length
  const readyN = guestRooms.filter((r) => r.condition === 'ready').length
  const inspectedN = guestRooms.filter((r) => r.condition === 'inspected').length

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{hk ? t(lang, 'housekeeping') : t(lang, 'navRooms')}</h1>
          <p>{hk ? t(lang, 'hkHint') : t(lang, 'tapRoom')} · {list.length} / {state.rooms.length}</p>
        </div>
        <div className="row">
          <div className="tabs">
            <button className={view === 'grid' ? 'on' : ''} onClick={() => updateView('grid')}>{t(lang, 'gridView')}</button>
            <button className={view === 'hk' ? 'on' : ''} onClick={() => updateView('hk')}>{t(lang, 'hkBoard')}</button>
          </div>
          {view === 'grid' && (
            <div className="tabs">
              {[
                ['all', t(lang, 'showAll')],
                ['free', t(lang, 'onlyFree')],
                ['busy', t(lang, 'onlyBusy')],
                ['dirty', t(lang, 'onlyDirty')],
                ['inspected', t(lang, 'condInspected')],
                ['ooo', t(lang, 'onlyOoo')],
              ].map(([k, l]) => (
                <button key={k} className={filter === k ? 'on' : ''} onClick={() => updateFilter(k)}>{l}</button>
              ))}
            </div>
          )}
          <select className="select" style={{ width: 140 }} value={floor} onChange={(e) => updateFloor(e.target.value)}>
            <option value="">{t(lang, 'allFloors')}</option>
            {floors.map((f) => <option key={f} value={f}>{t(lang, 'floorN', { n: f })}</option>)}
          </select>
          {state.user?.role === 'admin' && (
            <button className="btn ghost" onClick={() => setEdit({ number: '', floor: 1, typeId: 'std', condition: 'ready', notes: '' })}>
              <Icon name="plus" size={16} /> {t(lang, 'addRoom')}
            </button>
          )}
        </div>
      </div>

      <div className="kpis four" style={{ marginBottom: 12 }}>
        <div className="kpi"><div className="lbl">{t(lang, 'hkColDirty')}</div><div className="val num">{dirtyN}</div></div>
        <div className="kpi gold"><div className="lbl">{t(lang, 'hkColCleaning')}</div><div className="val num">{cleanN}</div></div>
        <div className="kpi good"><div className="lbl">{t(lang, 'hkColReady')}</div><div className="val num">{readyN}</div></div>
        <div className="kpi info"><div className="lbl">{t(lang, 'condInspected')}</div><div className="val num">{inspectedN}</div></div>
      </div>

      {view === 'hk' ? (
        <HkBoard
          rooms={guestRooms.filter((r) => !floor || String(r.floor) === String(floor))}
          occMap={occMap}
          lang={lang}
          api={api}
          onOpenRes={onOpenRes}
          onEdit={setEdit}
        />
      ) : (
        <div className="room-grid">
          {list.map((room) => {
            const res = occMap[room.id]
            const g = res ? api.guestById(res.guestId) : null
            const tp = api.typeById(room.typeId)
            const cls = res ? 'busy' : room.condition === 'ooo' ? 'ooo' : (room.condition === 'ready' || room.condition === 'inspected') ? 'free' : room.condition === 'cleaning' ? 'cleaning' : 'dirty'
            return (
              <div
                key={room.id}
                className={`room-card ${cls}`}
                onClick={() => setEdit(room)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="num">{room.number}</div>
                  <CondPill condition={room.condition} lang={lang} />
                </div>
                <div className="meta">
                  {roomTypeName(tp, lang)} · {t(lang, 'floor')} {room.floor}
                  <div>{money(tp?.baseRate, lang)}</div>
                </div>
                {res ? (
                  <div>
                    <RoomStayLine res={res} lang={lang} />
                    <span className="pill busy">{t(lang, 'occBusy')}</span>
                    <div className="tiny" style={{ marginTop: 6 }}>{guestName(g)}</div>
                    <button
                      className="btn sm ghost"
                      style={{ marginTop: 8 }}
                      onClick={(e) => { e.stopPropagation(); onOpenRes(res) }}
                    >
                      {t(lang, 'view')}
                    </button>
                  </div>
                ) : (
                  <div>
                    <span className={`pill ${room.condition === 'ready' ? 'free' : room.condition}`}>{t(lang, room.condition === 'ready' ? 'occFree' : 'cond' + room.condition[0].toUpperCase() + room.condition.slice(1))}</span>
                    {canEdit && (room.condition === 'ready' || room.condition === 'inspected') && (
                      <button
                        className="btn sm gold"
                        style={{ marginTop: 8 }}
                        onClick={(e) => { e.stopPropagation(); onNew({ roomId: room.id, checkIn: today }) }}
                      >
                        {t(lang, 'newReservation')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {edit && (
        <RoomEditor
          room={edit}
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  )
}

function HkBoard({ rooms, occMap, lang, api, onOpenRes, onEdit }) {
  const state = api.state
  const housekeepers = (state.users || []).filter((u) => u.role === 'housekeeping')
  const canAssign = can(state.user?.role, 'assignHousekeeping')
  const arrivalRooms = new Set((state.reservations || [])
    .filter((r) => r.checkIn === state.today && ['option', 'confirmed'].includes(r.status))
    .map((r) => r.roomId))
  const activeTasks = new Map()
  const completedTasks = new Map()
  for (const room of rooms) {
    const task = activeHousekeepingTask(state.housekeepingTasks, room.id)
    if (task) activeTasks.set(room.id, task)
  }
  for (const task of state.housekeepingTasks || []) {
    if (task.status !== 'done' || !task.completedAt) continue
    const prev = completedTasks.get(task.roomId)
    if (!prev || Number(task.completedAt) > Number(prev.completedAt)) completedTasks.set(task.roomId, task)
  }

  const cols = [
    { id: 'dirty', title: 'hkColDirty', next: 'cleaning', nextLbl: 'startClean' },
    { id: 'cleaning', title: 'hkColCleaning', next: 'ready', nextLbl: 'markReady' },
    { id: 'ready', title: 'hkColReady', next: 'inspected', nextLbl: 'condInspected' },
    { id: 'inspected', title: 'condInspected', next: null, nextLbl: '' },
  ]
  function setCond(room, condition) {
    api.setRoom({ ...room, condition })
    api.toast(t(lang, 'saved'))
  }
  return (
    <div>
      {housekeepers.length === 0 && (
        <div className="alert-row hk-staff-note"><Icon name="info" size={16} /> {t(lang, 'hkNoStaff')}</div>
      )}
      <div className="hk-board">
        {cols.map((col) => {
          const items = rooms.filter((r) => r.condition === col.id)
            .sort((a, b) => {
              const priority = Number(arrivalRooms.has(b.id)) - Number(arrivalRooms.has(a.id))
              return priority || String(a.number).localeCompare(String(b.number), undefined, { numeric: true })
            })
          return (
            <div key={col.id} className={`hk-col ${col.id}`}>
              <h3>{t(lang, col.title)} · {items.length}</h3>
              {items.length === 0 && <p className="tiny muted">{t(lang, 'none')}</p>}
              {items.map((room) => {
                const res = occMap[room.id]
                const g = res ? api.guestById(res.guestId) : null
                const task = activeTasks.get(room.id)
                const completed = completedTasks.get(room.id)
                const assignedUser = housekeepers.find((u) => u.id === task?.assignedToId)
                return (
                  <div key={room.id} className={`room-card ${col.id}`} onClick={() => onEdit(room)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <div className="num">{room.number}</div>
                      <span className="tiny muted">{t(lang, 'floor')} {room.floor}</span>
                    </div>
                    {col.id !== 'ready' && col.id !== 'inspected' && arrivalRooms.has(room.id) && (
                      <span className="hk-priority">{t(lang, 'hkArrivalPriority')}</span>
                    )}
                    {res && <RoomStayLine res={res} lang={lang} />}
                    {res && <div className="tiny" style={{ marginTop: 4 }}>{guestName(g)}</div>}
                    {task && col.id !== 'ready' && col.id !== 'inspected' && (
                      <div className="hk-assignment" onClick={(e) => e.stopPropagation()}>
                        <label htmlFor={`hk-assignee-${room.id}`}>{t(lang, 'hkAssignTo')}</label>
                        {canAssign ? (
                          <select
                            id={`hk-assignee-${room.id}`}
                            className="select hk-assignee-select"
                            value={task.assignedToId || ''}
                            onChange={(e) => api.assignHousekeeping(room.id, e.target.value)}
                          >
                            <option value="">{t(lang, 'hkUnassigned')}</option>
                            {task.assignedToId && !assignedUser && (
                              <option value={task.assignedToId}>{task.assignedToName || t(lang, 'hkFormerStaff')}</option>
                            )}
                            {housekeepers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                          </select>
                        ) : (
                          <span className={`hk-assignee-name ${task.assignedToName ? '' : 'unassigned'}`}>
                            {task.assignedToName
                              ? t(lang, 'hkAssignedName', { name: task.assignedToName })
                              : t(lang, 'hkUnassigned')}
                          </span>
                        )}
                      </div>
                    )}
                    {col.id === 'cleaning' && task?.startedByName && (
                      <p className="hk-task-meta">{t(lang, 'hkStartedBy', { name: task.startedByName, time: formatTime(task.startedAt, lang) })}</p>
                    )}
                    {col.id === 'ready' && completed?.completedByName && (
                      <p className="hk-task-meta">{t(lang, 'hkCleanedBy', { name: completed.completedByName, time: formatTime(completed.completedAt, lang) })}</p>
                    )}
                    <div className="row" style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                      {col.next && (
                        <button className="btn sm gold" onClick={() => setCond(room, col.next)}>
                          {t(lang, col.nextLbl)}
                        </button>
                      )}
                      {(col.id === 'ready' || col.id === 'inspected') && (
                        <button className="btn sm ghost" onClick={() => setCond(room, 'dirty')}>{t(lang, 'markDirty')}</button>
                      )}
                      {res && (
                        <button className="btn sm ghost" onClick={() => onOpenRes(res)}>{t(lang, 'view')}</button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      {rooms.some((r) => r.condition === 'ooo') && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="card-h">{t(lang, 'condOoo')}</div>
          <div className="card-b row" style={{ flexWrap: 'wrap' }}>
            {rooms.filter((r) => r.condition === 'ooo').map((r) => (
              <button key={r.id} className="btn sm ghost" onClick={() => onEdit(r)}>{r.number}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function RoomEditor({ room, onClose }) {
  const api = useStore()
  const lang = api.state.lang
  const isNew = !room.id
  const [number, setNumber] = useState(room.number || '')
  const [floor, setFloor] = useState(room.floor || 1)
  const [typeId, setTypeId] = useState(room.typeId || 'std')
  const [condition, setCondition] = useState(room.condition || 'ready')
  const [notes, setNotes] = useState(room.notes || '')
  const [capacity, setCapacity] = useState(room.capacity || 2)
  const [bedsFr, setBedsFr] = useState(room.bedsFr || '')
  const [bedsAr, setBedsAr] = useState(room.bedsAr || '')
  const [extraFr, setExtraFr] = useState(room.extraFr || '')
  const [extraAr, setExtraAr] = useState(room.extraAr || '')
  const hk = api.state.user?.role === 'housekeeping'

  function save() {
    const payload = {
      ...room, number, floor: Number(floor), typeId, condition, notes,
      capacity: Number(capacity) || 2, bedsFr, bedsAr, extraFr, extraAr,
    }
    if (isNew) api.addRoom(payload)
    else api.setRoom(payload)
    api.toast(t(lang, 'saved'))
    onClose()
  }

  return (
    <Modal
      title={isNew ? t(lang, 'addRoom') : `${t(lang, 'room')} ${room.number}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>{t(lang, 'cancel')}</button>
          <button className="btn gold" onClick={save}>{t(lang, 'save')}</button>
        </>
      }
    >
      <div className="fields two">
        {!hk && (
          <>
            <Field label={t(lang, 'number')}>
              <input className="input" value={number} onChange={(e) => setNumber(e.target.value)} />
            </Field>
            <Field label={t(lang, 'floor')}>
              <input className="input" type="number" value={floor} onChange={(e) => setFloor(e.target.value)} />
            </Field>
            <Field label={t(lang, 'roomType')}>
              <select className="select" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                {api.state.roomTypes.map((tp) => (
                  <option key={tp.id} value={tp.id}>{roomTypeName(tp, lang)}</option>
                ))}
              </select>
            </Field>
          </>
        )}
        <Field label={t(lang, 'condition')}>
          <select className="select" value={condition} onChange={(e) => setCondition(e.target.value)}>
            <option value="ready">{t(lang, 'condReady')}</option>
            <option value="inspected">{t(lang, 'condInspected')}</option>
            <option value="dirty">{t(lang, 'condDirty')}</option>
            <option value="cleaning">{t(lang, 'condCleaning')}</option>
            <option value="ooo">{t(lang, 'condOoo')}</option>
          </select>
        </Field>
        {!hk && (
          <Field label={t(lang, 'capacity')}>
            <input className="input" type="number" min="1" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </Field>
        )}
      </div>
      {!hk && (
        <>
          <div style={{ height: 12 }} />
          <div className="fields two">
            <Field label={`${t(lang, 'beds')} (FR)`}>
              <input className="input" value={bedsFr} onChange={(e) => setBedsFr(e.target.value)} />
            </Field>
            <Field label={`${t(lang, 'beds')} (AR)`}>
              <input className="input" value={bedsAr} onChange={(e) => setBedsAr(e.target.value)} />
            </Field>
            <Field label={`${t(lang, 'extrasRoom')} (FR)`}>
              <input className="input" value={extraFr} onChange={(e) => setExtraFr(e.target.value)} />
            </Field>
            <Field label={`${t(lang, 'extrasRoom')} (AR)`}>
              <input className="input" value={extraAr} onChange={(e) => setExtraAr(e.target.value)} />
            </Field>
          </div>
        </>
      )}
      <div style={{ height: 12 }} />
      <Field label={t(lang, 'notes')}>
        <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="row" style={{ marginTop: 12 }}>
        {['ready', 'inspected', 'dirty', 'cleaning', 'ooo'].map((c) => (
          <button key={c} className={`btn sm ${condition === c ? 'gold' : 'ghost'}`} onClick={() => setCondition(c)}>
            {t(lang, ({ ready: 'markReady', inspected: 'condInspected', dirty: 'markDirty', cleaning: 'markCleaning', ooo: 'markOoo' })[c])}
          </button>
        ))}
      </div>
    </Modal>
  )
}
