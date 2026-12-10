import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { LangSwitch } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { isGuestRoom } from '../utils.js'
import { hasActiveMaintenanceBlocker } from '../maintenance.js'

const COND_META = {
  dirty: { cls: 'bad', label: 'condDirty', next: 'cleaning', nextLabel: 'condCleaning' },
  cleaning: { cls: 'warn', label: 'condCleaning', next: 'ready', nextLabel: 'condReady' },
  ready: { cls: 'good', label: 'condReady', next: 'inspected', nextLabel: 'condInspected' },
  inspected: { cls: 'info', label: 'condInspected', next: 'dirty', nextLabel: 'condDirty' },
  ooo: { cls: 'bad', label: 'condOoo', next: null, nextLabel: '' },
}

export default function MobileOps({ onExit }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [tab, setTab] = useState('hk')
  const [floor, setFloor] = useState('all')
  const [roomId, setRoomId] = useState('')
  const [category, setCategory] = useState('plumbing')
  const [priority, setPriority] = useState('normal')
  const [description, setDescription] = useState('')
  const [blocksRoom, setBlocksRoom] = useState(false)

  const guestRooms = useMemo(
    () => (state.rooms || [])
      .filter(isGuestRoom)
      .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true })),
    [state.rooms],
  )
  const floors = useMemo(
    () => [...new Set(guestRooms.map((r) => String(r.floor ?? '1')))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [guestRooms],
  )
  const occupiedSet = useMemo(() => {
    const s = new Set()
    for (const r of state.reservations || []) {
      if (r.status === 'checked_in') s.add(r.roomId)
    }
    return s
  }, [state.reservations])

  const filteredRooms = useMemo(
    () => guestRooms.filter((r) => floor === 'all' || String(r.floor ?? '1') === floor),
    [guestRooms, floor],
  )

  const openMaint = useMemo(
    () => (state.maintenanceRequests || []).filter((m) => m.status !== 'resolved'),
    [state.maintenanceRequests],
  )

  const hotel = lang === 'ar' ? (state.settings?.hotelNameAr || state.settings?.hotelNameFr) : (state.settings?.hotelNameFr || state.settings?.hotelNameAr)

  function submitMaint(e) {
    e.preventDefault()
    if (!description.trim()) return
    api.reportMaintenance({
      roomId,
      category,
      priority,
      description: description.trim(),
      blocksRoom,
    })
    setDescription('')
    setBlocksRoom(false)
  }

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: 'var(--html-bg)', padding: 14, maxWidth: 720, margin: '0 auto' }}>
      <header className="card" style={{ marginBottom: 12, padding: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>{hotel || 'HELYS'}</h2>
            <div className="tiny muted">{t(lang, 'mobileOpsTitle')}</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <LangSwitch lang={lang} setLang={api.setLang} />
            <button type="button" className="btn sm ghost" onClick={onExit}>
              {t(lang, 'mobileOpsBack')}
            </button>
          </div>
        </div>
        <div className="tabs" style={{ marginTop: 12, width: '100%', display: 'flex' }}>
          <button type="button" style={{ flex: 1, minWidth: 0, padding: '8px 6px', fontSize: 13 }} className={tab === 'hk' ? 'on' : ''} onClick={() => setTab('hk')}>
            {t(lang, 'hk')} ({guestRooms.filter((r) => r.condition === 'dirty' || r.condition === 'cleaning').length})
          </button>
          <button type="button" style={{ flex: 1, minWidth: 0, padding: '8px 6px', fontSize: 13 }} className={tab === 'maint' ? 'on' : ''} onClick={() => setTab('maint')}>
            {t(lang, 'navMaintenance')} ({openMaint.length})
          </button>
        </div>
      </header>

      {tab === 'hk' && (
        <div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            <button type="button" className={`btn sm ${floor === 'all' ? 'gold' : 'ghost'}`} onClick={() => setFloor('all')}>
              {t(lang, 'all')} ({guestRooms.length})
            </button>
            {floors.map((fl) => (
              <button key={fl} type="button" className={`btn sm ${floor === fl ? 'gold' : 'ghost'}`} onClick={() => setFloor(fl)}>
                {t(lang, 'floor')} {fl}
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(156px, 1fr))', gap: 10 }}>
            {filteredRooms.map((rm) => {
              const cond = rm.condition || 'ready'
              const meta = COND_META[cond] || COND_META.ready
              const occ = occupiedSet.has(rm.id)
              const locked = cond === 'ooo' && hasActiveMaintenanceBlocker(state.maintenanceRequests, rm.id)
              return (
                <div key={rm.id} className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <b style={{ fontSize: 18 }}>{rm.number}</b>
                    <span className={`pill ${meta.cls}`}>{t(lang, meta.label)}</span>
                  </div>
                  <div className="tiny muted">
                    {occ ? t(lang, 'stCheckedIn') : t(lang, 'free')}
                  </div>
                  {meta.next && !locked ? (
                    <button
                      type="button"
                      className={`btn sm ${cond === 'dirty' ? 'gold' : cond === 'cleaning' ? 'good' : 'ghost'}`}
                      style={{ width: '100%', padding: '9px 10px' }}
                      onClick={() => api.setRoom({ id: rm.id, condition: meta.next })}
                    >
                      → {t(lang, meta.nextLabel)}
                    </button>
                  ) : (
                    <div className="tiny muted">{t(lang, 'condOoo')}</div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {tab === 'maint' && (
        <div className="fields">
          <form className="card" style={{ padding: 14 }} onSubmit={submitMaint}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>{t(lang, 'maintenanceReport')}</div>
            <div className="fields two">
              <select className="select" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                <option value="">{t(lang, 'room')}</option>
                {guestRooms.map((r) => <option key={r.id} value={r.id}>{r.number}</option>)}
              </select>
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="plumbing">{t(lang, 'mntCatPlumbing')}</option>
                <option value="electricity">{t(lang, 'mntCatElectricity')}</option>
                <option value="aircon">{t(lang, 'mntCatAircon')}</option>
                <option value="equipment">{t(lang, 'mntCatEquipment')}</option>
                <option value="other">{t(lang, 'mntCatOther')}</option>
              </select>
            </div>
            <div className="row" style={{ marginTop: 8, gap: 8 }}>
              <select className="select" value={priority} onChange={(e) => setPriority(e.target.value)} style={{ width: 150 }}>
                <option value="low">{t(lang, 'mntPrioLow')}</option>
                <option value="normal">{t(lang, 'mntPrioNormal')}</option>
                <option value="urgent">{t(lang, 'mntPrioUrgent')}</option>
              </select>
              <label className="check-row" style={{ margin: 0 }}>
                <input type="checkbox" checked={blocksRoom} onChange={(e) => setBlocksRoom(e.target.checked)} />
                {t(lang, 'condOoo')}
              </label>
            </div>
            <input
              className="input"
              style={{ marginTop: 8, width: '100%' }}
              placeholder={t(lang, 'desc')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <button type="submit" className="btn gold" style={{ marginTop: 10, width: '100%' }}>
              <Icon name="plus" size={16} /> {t(lang, 'save')}
            </button>
          </form>

          <div className="card" style={{ padding: 14 }}>
            {openMaint.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
            {openMaint.map((m) => (
              <div key={m.id} style={{ borderBottom: '1px solid var(--line)', padding: '10px 0' }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <b>{m.roomNumber ? `${t(lang, 'roomNo', { n: m.roomNumber })} · ` : ''}{m.description}</b>
                  <span className={`pill ${m.priority === 'urgent' ? 'bad' : m.status === 'in_progress' ? 'warn' : 'info'}`}>
                    {m.status === 'in_progress' ? t(lang, 'mntInProgress') : t(lang, 'mntOpen')}
                  </span>
                </div>
                <div className="row" style={{ marginTop: 8, gap: 8 }}>
                  {m.status === 'open' && (
                    <button
                      type="button"
                      className="btn sm ghost"
                      style={{ flex: 1 }}
                      onClick={() => api.setMaintenanceStatus(m.id, 'in_progress')}
                    >
                      {t(lang, 'mntStart')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn sm good"
                    style={{ flex: 1 }}
                    onClick={() => api.setMaintenanceStatus(m.id, 'resolved', 'OK')}
                  >
                    {t(lang, 'mntResolve')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
