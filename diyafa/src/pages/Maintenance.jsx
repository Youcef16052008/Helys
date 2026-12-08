import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { can } from '../roles.js'
import { formatTime, isGuestRoom } from '../utils.js'

const CATEGORIES = ['plumbing', 'electricity', 'aircon', 'equipment', 'other']
const PRIORITIES = ['low', 'normal', 'urgent']
const FILTERS = ['all', 'open', 'in_progress', 'resolved']

function priorityRank(value) {
  return value === 'urgent' ? 0 : value === 'normal' ? 1 : 2
}

export default function Maintenance() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [roomId, setRoomId] = useState('')
  const [category, setCategory] = useState('other')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('normal')
  const [blocksRoom, setBlocksRoom] = useState(true)
  const [filter, setFilter] = useState('all')
  const [resolutionNotes, setResolutionNotes] = useState({})

  const canReport = can(state.user?.role, 'reportMaintenance')
  const canAssign = can(state.user?.role, 'assignMaintenance')
  const canUpdate = can(state.user?.role, 'updateMaintenance')
  const technicians = (state.users || []).filter((u) => u.role === 'maintenance')
  const rooms = (state.rooms || [])
    .filter(isGuestRoom)
    .slice()
    .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }))
  const requests = useMemo(() => [...(state.maintenanceRequests || [])].sort((a, b) => (
    priorityRank(a.priority) - priorityRank(b.priority)
    || (a.status === 'resolved') - (b.status === 'resolved')
    || Number(b.createdAt || 0) - Number(a.createdAt || 0)
  )), [state.maintenanceRequests])
  const openCount = requests.filter((r) => r.status === 'open').length
  const inProgressCount = requests.filter((r) => r.status === 'in_progress').length
  const resolvedCount = requests.filter((r) => r.status === 'resolved').length
  const visible = requests.filter((request) => {
    if (filter === 'active') return request.status !== 'resolved'
    if (filter === 'all') return true
    return request.status === filter
  })

  function submitReport(event) {
    event.preventDefault()
    if (!description.trim() || !canReport) return
    api.reportMaintenance({ roomId, category, description, priority, blocksRoom })
    setDescription('')
    setCategory('other')
    setPriority('normal')
    setRoomId('')
    setBlocksRoom(true)
  }

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navMaintenance')}</h1>
          <p>{t(lang, 'maintenanceHint')}</p>
        </div>
      </div>

      <div className="kpis maintenance-kpis" style={{ marginBottom: 12 }}>
        <div className="kpi warn">
          <div className="lbl">{t(lang, 'maintenanceOpen')}</div>
          <div className="val num">{openCount}</div>
        </div>
        <div className="kpi gold">
          <div className="lbl">{t(lang, 'maintenanceInProgress')}</div>
          <div className="val num">{inProgressCount}</div>
        </div>
        <div className="kpi good">
          <div className="lbl">{t(lang, 'maintenanceResolved')}</div>
          <div className="val num">{resolvedCount}</div>
        </div>
      </div>

      <div className="card maintenance-form-card" style={{ marginBottom: 12 }}>
        <div className="card-h">{t(lang, 'maintenanceReportTitle')}</div>
        <form className="card-b fields" onSubmit={submitReport}>
          <div className="fields two">
            <Field label={t(lang, 'maintenanceRoom')}>
              <select className="select" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                <option value="">{t(lang, 'maintenanceCommonArea')}</option>
                {rooms.map((room) => <option key={room.id} value={room.id}>{room.number}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'maintenanceCategory')}>
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((value) => <option key={value} value={value}>{t(lang, `maintenanceCategory_${value}`)}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'maintenancePriority')}>
              <select className="select" value={priority} onChange={(e) => setPriority(e.target.value)}>
                {PRIORITIES.map((value) => <option key={value} value={value}>{t(lang, `maintenancePriority_${value}`)}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'maintenanceDescription')}>
              <textarea
                className="textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t(lang, 'maintenanceDescriptionPh')}
                maxLength={500}
                required
              />
            </Field>
          </div>
          <label className="check-row maintenance-block-choice">
            <input
              type="checkbox"
              checked={blocksRoom}
              disabled={!roomId}
              onChange={(e) => setBlocksRoom(e.target.checked)}
            />
            {t(lang, 'maintenanceBlockRoom')}
          </label>
          <p className="tiny muted maintenance-block-hint">
            {roomId ? t(lang, 'maintenanceBlockHint') : t(lang, 'maintenanceCommonAreaHint')}
          </p>
          <div>
            <button className="btn gold" type="submit" disabled={!canReport || !description.trim()}>
              <Icon name="plus" size={16} /> {t(lang, 'maintenanceCreate')}
            </button>
          </div>
        </form>
      </div>

      {canAssign && technicians.length === 0 && (
        <div className="alert-row maintenance-staff-note"><Icon name="info" size={16} /> {t(lang, 'maintenanceNoTechnician')}</div>
      )}

      <div className="card">
        <div className="card-h maintenance-list-head">
          <span>{t(lang, 'maintenanceRequests')} · {visible.length}</span>
          <div className="tabs">
            {FILTERS.map((key) => (
              <button key={key} type="button" className={filter === key ? 'on' : ''} onClick={() => setFilter(key)}>
                {t(lang, `maintenanceFilter_${key}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="card-b">
          {visible.length === 0 && <div className="empty">{t(lang, 'maintenanceNoRequests')}</div>}
          <div className="maintenance-list">
            {visible.map((request) => {
              const room = rooms.find((item) => item.id === request.roomId)
              const assignedUser = technicians.find((user) => user.id === request.assignedToId)
              const canActOnRequest = canUpdate && !(state.user?.role === 'maintenance' && request.assignedToId && request.assignedToId !== state.user.id)
              return (
                <article className={`card maintenance-item ${request.priority}`} key={request.id}>
                  <div className="card-h maintenance-item-head">
                    <div>
                      <b>{room
                        ? t(lang, 'roomNo', { n: room.number })
                        : request.roomId
                          ? t(lang, 'maintenanceFormerRoom', { n: request.roomNumber || request.roomId })
                          : t(lang, 'maintenanceCommonArea')}</b>
                      <span className="tiny muted"> · {t(lang, `maintenanceCategory_${request.category}`)}</span>
                    </div>
                    <span className={`pill maintenance-priority ${request.priority}`}>
                      {t(lang, `maintenancePriority_${request.priority}`)}
                    </span>
                  </div>
                  <div className="card-b fields">
                    <p className="maintenance-description">{request.description}</p>
                    <div className="maintenance-badges">
                      <span className={`pill maintenance-status ${request.status}`}>
                        {t(lang, `maintenanceStatus_${request.status}`)}
                      </span>
                      {request.roomId && (
                        <span className={`pill ${request.blocksRoom ? 'ooo' : 'free'}`}>
                          {t(lang, request.blocksRoom ? 'maintenanceRoomBlocked' : 'maintenanceRoomNotBlocked')}
                        </span>
                      )}
                    </div>
                    <p className="tiny muted maintenance-meta">
                      {t(lang, 'maintenanceReportedBy', {
                        name: request.createdByName || '—',
                        time: formatTime(request.createdAt, lang),
                      })}
                    </p>
                    {request.assignedToName && request.assignedAt > 0 && (
                      <p className="tiny muted maintenance-meta">
                        {t(lang, 'maintenanceAssignedBy', {
                          name: request.assignedByName || '—',
                          time: formatTime(request.assignedAt, lang),
                        })}
                      </p>
                    )}
                    {request.status === 'in_progress' && request.startedByName && (
                      <p className="tiny muted maintenance-meta">
                        {t(lang, 'maintenanceStartedBy', {
                          name: request.startedByName,
                          time: formatTime(request.startedAt, lang),
                        })}
                      </p>
                    )}
                    {request.status === 'resolved' && request.resolvedByName && (
                      <p className="tiny muted maintenance-meta">
                        {t(lang, 'maintenanceResolvedBy', {
                          name: request.resolvedByName,
                          time: formatTime(request.resolvedAt, lang),
                        })}
                      </p>
                    )}
                    {request.status === 'resolved' && request.resolution && (
                      <p className="maintenance-resolution"><b>{t(lang, 'maintenanceResolution')}:</b> {request.resolution}</p>
                    )}
                    {request.status !== 'resolved' && (
                      <div className="maintenance-assignment">
                        {canAssign ? (
                          <Field label={t(lang, 'maintenanceAssignedTo')}>
                            <select
                              className="select"
                              value={request.assignedToId || ''}
                              onChange={(e) => api.assignMaintenance(request.id, e.target.value)}
                            >
                              <option value="">{t(lang, 'maintenanceUnassigned')}</option>
                              {request.assignedToId && !assignedUser && (
                                <option value={request.assignedToId}>{request.assignedToName || t(lang, 'maintenanceFormerTechnician')}</option>
                              )}
                              {technicians.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                            </select>
                          </Field>
                        ) : (
                          <p className="tiny muted">
                            {request.assignedToName
                              ? t(lang, 'maintenanceAssignedName', { name: request.assignedToName })
                              : t(lang, 'maintenanceUnassigned')}
                          </p>
                        )}
                      </div>
                    )}
                    {request.status === 'open' && canActOnRequest && (
                      <div>
                        <button className="btn sm gold" type="button" onClick={() => api.setMaintenanceStatus(request.id, 'in_progress')}>
                          {t(lang, 'maintenanceStart')}
                        </button>
                      </div>
                    )}
                    {request.status === 'in_progress' && canActOnRequest && (
                      <div className="fields">
                        <Field label={t(lang, 'maintenanceResolution')}>
                          <textarea
                            className="textarea"
                            value={resolutionNotes[request.id] || ''}
                            onChange={(e) => setResolutionNotes((prev) => ({ ...prev, [request.id]: e.target.value }))}
                            placeholder={t(lang, 'maintenanceResolutionPh')}
                            maxLength={500}
                          />
                        </Field>
                        <button
                          className="btn sm good"
                          type="button"
                          onClick={() => {
                            api.setMaintenanceStatus(request.id, 'resolved', resolutionNotes[request.id] || '')
                            setResolutionNotes((prev) => ({ ...prev, [request.id]: '' }))
                          }}
                        >
                          <Icon name="check" size={14} /> {t(lang, 'maintenanceResolve')}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
