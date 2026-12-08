import { useEffect, useMemo, useRef, useState } from 'react'
import { StoreProvider, useStore } from './store.jsx'
import { t } from './i18n.js'
import { Icon } from './icons.jsx'
import { LangSwitch, ScrollPane, ThemeToggle, UiToggle } from './ui.jsx'
import { ReservationModal } from './ReservationModal.jsx'
import Login from './pages/Login.jsx'
import Splash from './pages/Splash.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Planning from './pages/Planning.jsx'
import FrontDesk from './pages/FrontDesk.jsx'
import Reservations from './pages/Reservations.jsx'
import Groups from './pages/Groups.jsx'
import Rooms from './pages/Rooms.jsx'
import Maintenance from './pages/Maintenance.jsx'
import Guests from './pages/Guests.jsx'
import Billing from './pages/Billing.jsx'
import Cash from './pages/Cash.jsx'
import Reports from './pages/Reports.jsx'
import Settings from './pages/Settings.jsx'
import Owner from './pages/Owner.jsx'
import Restaurant from './pages/Restaurant.jsx'
import Guide from './pages/Guide.jsx'
import Book from './pages/Book.jsx'
import Wizard from './pages/Wizard.jsx'
import { isPublicBook } from './ical.js'
import { canPage, canSpace, homePage, homeSpace, pageSpaces, roleLabelKey } from './roles.js'
import { addDays, formatDate, formatTime, hotelNotifs } from './utils.js'

const NAV = [
  { id: 'owner', icon: 'chart', label: 'navOwner' },
  { id: 'reports', icon: 'print', label: 'navReports' },
  { id: 'settings', icon: 'settings', label: 'navSettings' },
  { id: 'front', icon: 'desk', label: 'navFront' },
  { id: 'dashboard', icon: 'layout', label: 'navDashboard' },
  { id: 'planning', icon: 'calendar', label: 'navPlanning' },
  { id: 'reservations', icon: 'book', label: 'navReservations' },
  { id: 'groups', icon: 'users', label: 'navGroups' },
  { id: 'rooms', icon: 'bed', label: 'navRooms' },
  { id: 'maintenance', icon: 'settings', label: 'navMaintenance' },
  { id: 'guests', icon: 'users', label: 'navGuests' },
  { id: 'billing', icon: 'receipt', label: 'navBilling' },
  { id: 'cash', icon: 'cash', label: 'navCash' },
  { id: 'restaurant', icon: 'fork', label: 'spaceRestaurant' },
  { id: 'guide', icon: 'info', label: 'navGuide' },
]

function NotifBell({ lang, role, items, onGo }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const visible = items.filter((n) => canPage(role, n.page))
  const n = visible.length
  const tone = visible.some((x) => x.level === 'bad') ? 'bad' : visible.some((x) => x.level === 'warn') ? 'warn' : ''
  useEffect(() => {
    if (!open) return undefined
    const onDoc = (e) => {
      if (box.current && !box.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div className="notif-wrap" ref={box}>
      <button
        type="button"
        className="theme-toggle notif-btn"
        title={t(lang, 'notifTitle')}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="bell" size={18} />
        {n > 0 && <span className={`notif-badge ${tone}`}>{n > 9 ? '9+' : n}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="menu">
          <div className="notif-head">{t(lang, 'notifTitle')}</div>
          {visible.length === 0 && <div className="notif-empty">{t(lang, 'notifNone')}</div>}
          {visible.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`notif-item ${item.level}`}
              onClick={() => {
                setOpen(false)
                onGo(item)
              }}
            >
              <span className="n-title">{t(lang, item.titleKey, item.vars || { n: item.n })}</span>
              {item.sub ? (
                <span className="n-sub">
                  {item.titleKey === 'notifDayOpen' ? formatDate(item.sub, lang) : item.sub}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const POP_KEY = 'diyafa_notif_popped'

function loadPopped() {
  try { return new Set(JSON.parse(localStorage.getItem(POP_KEY) || '[]')) } catch { return new Set() }
}

function savePopped(set) {
  try { localStorage.setItem(POP_KEY, JSON.stringify([...set].slice(-400))) } catch { /* ignore */ }
}

function playNotifSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    if (!playNotifSound.ctx) playNotifSound.ctx = new AC()
    const ctx = playNotifSound.ctx
    if (ctx.state === 'suspended') ctx.resume()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(880, ctx.currentTime)
    o.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.08)
    g.gain.setValueAtTime(0.07, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28)
    o.connect(g)
    g.connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + 0.3)
  } catch { /* ignore */ }
}

function NotifBanners({ items, lang, onGo, onClose }) {
  if (!items.length) return null
  return (
    <div className="notif-banners" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {items.map((item) => (
        <button
          key={item.flashId || item.id}
          type="button"
          className={`notif-banner ${item.level || 'info'}`}
          onClick={() => onGo(item)}
        >
          <span className="n-kicker">{t(lang, 'notifTitle')}</span>
          <span className="n-title">{t(lang, item.titleKey, item.vars || { n: item.n })}</span>
          {item.sub ? <span className="n-sub">{item.titleKey === 'notifDayOpen' ? formatDate(item.sub, lang) : item.sub}</span> : null}
          <span
            className="n-x"
            onClick={(e) => { e.stopPropagation(); onClose(item) }}
          >
            ×
          </span>
        </button>
      ))}
    </div>
  )
}

function AccountModal({ onClose }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [name, setName] = useState(state.user?.name || '')
  const [username, setUsername] = useState(state.user?.username || '')
  const [password, setPassword] = useState(state.user?.password || '')
  function save() {
    const taken = (state.users || []).some((u) => u.username === username.trim() && u.id !== state.user?.id)
    if (taken) {
      api.toast(t(lang, 'userTaken'))
      return
    }
    api.patchMe({ name, username, password })
    onClose()
  }
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{t(lang, 'myAccount')}</h2>
          <button type="button" className="icon-btn" onClick={onClose}><Icon name="x" size={18} /></button>
        </header>
        <div className="modal-body fields">
          <label className="field">
            <span>{t(lang, 'displayName')}</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>{t(lang, 'usernameField')}</span>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="field">
            <span>{t(lang, 'newPassword')}</span>
            <input className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn ghost" onClick={onClose}>{t(lang, 'cancel')}</button>
          <button type="button" className="btn gold" onClick={save}>{t(lang, 'save')}</button>
        </div>
      </div>
    </div>
  )
}

function Shell() {
  const { state, dispatch, setPage, setSpace, goBack, setLang, setTheme, setUi, logout, exportData, toast } = useStore()
  const lang = state.lang
  const role = state.user?.role
  const [modal, setModal] = useState(null)
  const [account, setAccount] = useState(false)
  const [q, setQ] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [banners, setBanners] = useState([])
  const primedNotif = useRef(false)
  const poppedNotif = useRef(null)
  const space = state.space || homeSpace(role)
  const spaces = ['reception', 'admin', 'restaurant'].filter((s) => canSpace(role, s))
  const nav = NAV.filter((n) => canPage(role, n.id) && pageSpaces(n.id).includes(space))
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr

  useEffect(() => {
    if (role && !canPage(role, state.page)) dispatch({ type: 'REPAIR_PAGE' })
  }, [role, state.page, dispatch])

  const notifs = useMemo(() => hotelNotifs(state, now), [state, now])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!poppedNotif.current) poppedNotif.current = loadPopped()
    const ids = notifs.map((n) => n.id)
    if (!primedNotif.current) {
      primedNotif.current = true
      ids.forEach((id) => poppedNotif.current.add(id))
      savePopped(poppedNotif.current)
      return
    }
    const fresh = notifs.filter((n) => !poppedNotif.current.has(n.id) && canPage(role, n.page))
    if (!fresh.length) return
    fresh.forEach((n) => poppedNotif.current.add(n.id))
    savePopped(poppedNotif.current)
    setBanners((prev) => [
      ...fresh.slice(0, 3).map((n) => ({ ...n, flashId: `${n.id}-${Date.now()}` })),
      ...prev,
    ].slice(0, 4))
    playNotifSound()
  }, [notifs])

  useEffect(() => {
    if (!banners.length) return undefined
    const id = setTimeout(() => setBanners((prev) => prev.slice(0, -1)), 8000)
    return () => clearTimeout(id)
  }, [banners])

  function goNotif(item) {
    setBanners((prev) => prev.filter((x) => x.id !== item.id))
    if (item.page) setPage(item.page)
    if (item.resId) {
      const res = (state.reservations || []).find((r) => r.id === item.resId)
      if (res) setModal({ ...res })
    }
  }

  const hits = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (s.length < 2) return []
    const guests = state.guests
      .filter((g) => `${g.firstName} ${g.lastName} ${g.phone}`.toLowerCase().includes(s))
      .slice(0, 5)
      .map((g) => ({ type: 'guest', id: g.id, label: `${g.lastName} ${g.firstName}`, sub: g.phone }))
    const rooms = state.rooms
      .filter((r) => r.number.includes(s))
      .slice(0, 4)
      .map((r) => ({ type: 'room', id: r.id, label: r.number, sub: t(lang, 'room') }))
    return [...rooms, ...guests]
  }, [q, state.guests, state.rooms, lang])

  function openNew(partial = {}) {
    const checkIn = partial.checkIn || state.today
    setModal({
      checkIn,
      checkOut: partial.checkOut || addDays(checkIn, 1),
      roomId: partial.roomId || '',
      status: partial.status || 'confirmed',
      source: partial.source || 'phone',
    })
  }

  function openRes(res) {
    setModal({ ...res })
  }

  const titles = {
    dashboard: t(lang, 'navDashboard'),
    owner: t(lang, 'navOwner'),
    front: t(lang, 'navFront'),
    planning: t(lang, 'navPlanning'),
    reservations: t(lang, 'navReservations'),
    groups: t(lang, 'navGroups'),
    rooms: t(lang, 'navRooms'),
    guests: t(lang, 'navGuests'),
    billing: t(lang, 'navBilling'),
    cash: t(lang, 'navCash'),
    reports: t(lang, 'navReports'),
    settings: t(lang, 'navSettings'),
    guide: t(lang, 'navGuide'),
    restaurant: t(lang, 'spaceRestaurant'),
  }

  return (
    <div className="app-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <aside className="sidebar">
        <div className="brand">
          <img src="./logo.png?v=helys" alt="HELYS" />
          <div>
            <h1>{t(lang, 'appName')}</h1>
          </div>
        </div>
        <div className="hotel-chip" title={hotel}>
          {state.settings?.logo ? <img src={state.settings.logo} alt="" /> : null}
          <div>
            <div>{hotel}</div>
            {state.settings?.stars > 0 && (
              <span className="stars">{'★'.repeat(state.settings.stars)}</span>
            )}
          </div>
        </div>
        {spaces.length > 1 && (
          <div className="space-switch">
            {spaces.map((s) => (
              <button
                key={s}
                type="button"
                className={space === s ? 'on' : ''}
                onClick={() => setSpace(s)}
              >
                {t(lang, s === 'reception' ? 'spaceReception' : s === 'admin' ? 'spaceAdmin' : 'spaceRestaurant')}
              </button>
            ))}
          </div>
        )}
        <nav className="nav">
          {nav.map((n) => (
            <button
              key={n.id}
              className={`${state.page === n.id ? 'active' : ''} ${n.id === 'owner' ? 'nav-owner' : ''}`.trim()}
              onClick={() => setPage(n.id)}
            >
              <Icon name={n.icon} size={22} />
              {t(lang, n.label)}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <div className="avatar">{(state.user?.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('')}</div>
          <div className="who" role="button" title={t(lang, 'myAccount')} onClick={() => setAccount(true)} style={{ cursor: 'pointer' }}>
            <b>{state.user?.name}</b>
            <span>{t(lang, roleLabelKey(role))}</span>
          </div>
          <button className="icon-btn" title={t(lang, 'logout')} onClick={logout}>
            <Icon name="logout" size={18} />
          </button>
        </div>
      </aside>
      <section className="main">
        <header className="topbar">
          <button
            className="btn ghost sm back-btn"
            disabled={!(state.history || []).length && state.page === homePage(role)}
            title={t(lang, 'back')}
            onClick={goBack}
          >
            <Icon name={lang === 'ar' ? 'chevR' : 'chevL'} size={18} />
            {t(lang, 'back')}
          </button>
          <h2>{titles[state.page]}</h2>
          <div className="searchbox" style={{ position: 'relative' }}>
            <Icon name="search" size={16} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t(lang, 'searchPh')}
            />
            {hits.length > 0 && (
              <div className="drop" style={{ position: 'absolute', top: 38, insetInline: 0, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 8, zIndex: 10 }}>
                {hits.map((h) => (
                  <button
                    key={h.type + h.id}
                    className="btn ghost"
                    style={{ width: '100%', justifyContent: 'space-between', border: 0, borderRadius: 0 }}
                    onClick={() => {
                      setQ('')
                      if (h.type === 'room') setPage('rooms')
                      else setPage('guests')
                    }}
                  >
                    <span>{h.label}</span>
                    <span className="tiny muted">{h.sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="top-date">{formatDate(state.today, lang, { weekday: true })}</div>
          <span className="auto-save tiny muted" title={t(lang, 'autoBackupHint')}>
            <i className="auto-dot" />
            {state.lastBackupAt ? t(lang, 'lastBackup', { t: formatTime(state.lastBackupAt, lang) }) : t(lang, 'autoSaved')}
          </span>
          <button
            className="btn ghost sm"
            title={t(lang, 'backupHint')}
            onClick={() => { exportData(); toast(t(lang, 'backupOk')) }}
          >
            <Icon name="download" size={16} /> {t(lang, 'backupNow')}
          </button>
          <NotifBell
            lang={lang}
            role={role}
            items={notifs}
            onGo={goNotif}
          />
          <UiToggle ui={state.ui} setUi={setUi} lang={lang} />
          <ThemeToggle theme={state.theme} setTheme={setTheme} lang={lang} />
          <LangSwitch lang={lang} setLang={setLang} />
        </header>
        <ScrollPane lang={lang}>
          {state.page === 'dashboard' && <Dashboard onNew={openNew} onOpen={openRes} />}
          {state.page === 'owner' && <Owner />}
          {state.page === 'restaurant' && <Restaurant />}
          {state.page === 'front' && <FrontDesk onNew={openNew} onOpen={openRes} />}
          {state.page === 'planning' && <Planning onNew={openNew} onOpen={openRes} />}
          {state.page === 'reservations' && <Reservations onNew={openNew} onOpen={openRes} />}
          {state.page === 'groups' && <Groups onNew={openNew} onOpen={openRes} />}
          {state.page === 'rooms' && <Rooms onOpenRes={openRes} onNew={openNew} />}
          {state.page === 'maintenance' && <Maintenance />}
          {state.page === 'guests' && <Guests onOpenRes={openRes} />}
          {state.page === 'billing' && <Billing onOpen={openRes} />}
          {state.page === 'cash' && <Cash onOpen={openRes} />}
          {state.page === 'reports' && <Reports onOpen={openRes} />}
          {state.page === 'settings' && <Settings />}
          {state.page === 'guide' && <Guide />}
        </ScrollPane>
      </section>
      {modal && (
        <ReservationModal
          initial={modal}
          onClose={() => setModal(null)}
        />
      )}
      {account && <AccountModal onClose={() => setAccount(false)} />}
      <NotifBanners
        items={banners}
        lang={lang}
        onGo={goNotif}
        onClose={(item) => setBanners((prev) => prev.filter((x) => (x.flashId || x.id) !== (item.flashId || item.id)))}
      />
      {state.toast && state.toast !== '__bad_login__' && (
        <div className="toast">
          {state.toast === 'reset' ? t(lang, 'saved') : state.toast === 'imported' ? t(lang, 'imported') : state.toast === 'invalid' ? t(lang, 'invalidFile') : state.toast === 'hotelReady' ? t(lang, 'hotelReady') : state.toast === 'autoDlOk' ? t(lang, 'autoDlOk') : state.toast === 'noAccess' ? t(lang, 'noAccess') : state.toast === 'roomTaken' ? t(lang, 'roomTaken') : state.toast === 'lastAdmin' ? t(lang, 'lastAdmin') : state.toast === 'userTaken' ? t(lang, 'userTaken') : state.toast === 'accountSaved' ? t(lang, 'accountSaved') : state.toast === 'icalOk' ? t(lang, 'icalOk', state.icalStats || { added: 0, updated: 0, removed: 0, conflicts: 0 }) : t(lang, state.toast)}
        </div>
      )}
    </div>
  )
}

function Root() {
  const { state } = useStore()
  const [pub, setPub] = useState(() => isPublicBook())
  const [splash, setSplash] = useState(true)
  useEffect(() => {
    const on = () => setPub(isPublicBook())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  if (pub) return <Book />
  if (splash) {
    return (
      <Splash
        lang={state.lang}
        onDone={() => setSplash(false)}
      />
    )
  }
  if (!state.settings?.setupComplete || state.page === 'wizard') return <Wizard />
  if (!state.user) return <Login />
  return <Shell />
}

export default function App() {
  return (
    <StoreProvider>
      <Root />
    </StoreProvider>
  )
}
