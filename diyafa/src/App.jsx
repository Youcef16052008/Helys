import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { StoreProvider, useStore } from './store.jsx'
import { t } from './i18n.js'
import { Icon } from './icons.jsx'
import { LangSwitch, Modal, ScrollPane, ThemeToggle, UiToggle } from './ui.jsx'
import { ReservationModal } from './ReservationModal.jsx'
import { CommandPalette, cmdLabel } from './CommandPalette.jsx'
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
import MobileOps from './pages/MobileOps.jsx'
import { isPublicBook } from './ical.js'
import { can, canPage, canSpace, homePage, homeSpace, pageSpaces, roleLabelKey } from './roles.js'
import { addDays, computeStats, folio, formatDate, formatTime, guestName, hotelNotifs, safeLogoUrl } from './utils.js'

const NAV = [
  { id: 'owner', icon: 'chart', label: 'navOwner', group: 'admin' },
  { id: 'reports', icon: 'print', label: 'navReports', group: 'admin' },
  { id: 'settings', icon: 'settings', label: 'navSettings', group: 'admin' },
  { id: 'front', icon: 'desk', label: 'navFront', group: 'ops' },
  { id: 'dashboard', icon: 'layout', label: 'navDashboard', group: 'ops' },
  { id: 'planning', icon: 'calendar', label: 'navPlanning', group: 'ops' },
  { id: 'reservations', icon: 'book', label: 'navReservations', group: 'ops' },
  { id: 'groups', icon: 'users', label: 'navGroups', group: 'ops' },
  { id: 'rooms', icon: 'bed', label: 'navRooms', group: 'manage' },
  { id: 'maintenance', icon: 'settings', label: 'navMaintenance', group: 'manage' },
  { id: 'guests', icon: 'users', label: 'navGuests', group: 'manage' },
  { id: 'billing', icon: 'receipt', label: 'navBilling', group: 'manage' },
  { id: 'cash', icon: 'cash', label: 'navCash', group: 'manage' },
  { id: 'restaurant', icon: 'fork', label: 'spaceRestaurant', group: 'ops' },
  { id: 'guide', icon: 'info', label: 'navGuide', group: 'manage' },
]

const NAV_GROUP_LABELS = {
  ops: { fr: 'Opérations', en: 'Operations', ar: 'العمليات' },
  manage: { fr: 'Gestion & Caisse', en: 'Rooms & Cash', ar: 'التسيير والصندوق' },
  admin: { fr: 'Direction', en: 'Management', ar: 'الإدارة' },
}

const DONE_NOTIF_KEY = 'diyafa_notif_done_v1'

function loadDoneNotifs() {
  try { return new Set(JSON.parse(localStorage.getItem(DONE_NOTIF_KEY) || '[]')) } catch { return new Set() }
}

function saveDoneNotifs(set) {
  try { localStorage.setItem(DONE_NOTIF_KEY, JSON.stringify([...set].slice(-400))) } catch { /* ignore */ }
}

function NotifBell({ lang, role, items, onGo }) {
  const [open, setOpen] = useState(false)
  const [doneSet, setDoneSet] = useState(() => loadDoneNotifs())
  const [showDone, setShowDone] = useState(false)
  const box = useRef(null)
  const allowed = items.filter((n) => canPage(role, n.page))
  const pending = allowed.filter((n) => !doneSet.has(n.id))
  const visible = showDone ? allowed : pending
  const n = pending.length
  const tone = pending.some((x) => x.level === 'bad') ? 'bad' : pending.some((x) => x.level === 'warn') ? 'warn' : ''

  function markDone(id) {
    const next = new Set(doneSet)
    next.add(id)
    saveDoneNotifs(next)
    setDoneSet(next)
  }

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
          <div className="notif-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{t(lang, 'notifTitle')}</span>
            {allowed.length > pending.length && (
              <button
                type="button"
                className="btn sm ghost"
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => setShowDone((v) => !v)}
              >
                {t(lang, 'notifResetDone')}
              </button>
            )}
          </div>
          {visible.length === 0 && <div className="notif-empty">{t(lang, 'notifNone')}</div>}
          {visible.map((item) => {
            const isDone = doneSet.has(item.id)
            return (
              <div key={item.id} style={{ display: 'flex', alignItems: 'stretch', borderBottom: '1px solid var(--line)' }}>
                <button
                  type="button"
                  className={`notif-item ${item.level}`}
                  style={{ flex: 1, opacity: isDone ? 0.55 : 1, border: 0 }}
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
                {!isDone && (
                  <button
                    type="button"
                    className="btn sm ghost"
                    style={{ alignSelf: 'center', marginInlineEnd: 6, fontSize: 11, padding: '3px 7px' }}
                    onClick={() => markDone(item.id)}
                  >
                    {t(lang, 'notifMarkDone')}
                  </button>
                )}
              </div>
            )
          })}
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
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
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
  const {
    state, dispatch, setPage, setSpace, goBack, setLang, setTheme, setUi, logout, exportData, toast,
    exitTraining, applyRestoreSandbox, exitRestoreSandbox, resolveSyncConflicts, retryHubSync, guestById, roomById, v2Hub,
  } = useStore()
  const lang = state.lang
  const role = state.user?.role
  const [modal, setModal] = useState(null)
  const [account, setAccount] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [conflictChoices, setConflictChoices] = useState({})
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

  useEffect(() => {
    const mins = Number(state.settings?.autoLockMin) || 0
    if (mins <= 0 || !state.user) return undefined
    let timer = null
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        logout()
        toast('autoLockedMsg')
      }, mins * 60 * 1000)
    }
    const events = ['pointerdown', 'keydown', 'touchstart']
    events.forEach((ev) => window.addEventListener(ev, arm, { passive: true }))
    arm()
    return () => {
      clearTimeout(timer)
      events.forEach((ev) => window.removeEventListener(ev, arm))
    }
  }, [state.settings?.autoLockMin, state.user, logout, toast])

  const notifs = useMemo(() => hotelNotifs(state, now), [state, now])

  const navCounts = useMemo(() => {
    const st = computeStats(state, state.today)
    const frontOps = (st.arrivals?.length || 0) + (st.departures?.length || 0)
    const dirtyRooms = (state.rooms || []).filter(
      (r) => r.typeId !== 'staff' && r.typeId !== 'depot' && (r.condition === 'dirty' || r.condition === 'cleaning'),
    ).length
    const openMaint = (state.maintenanceRequests || []).filter(
      (m) => m.status !== 'resolved' && m.status !== 'closed',
    ).length
    const unpaidActive = (state.reservations || []).filter((r) => {
      if (r.status !== 'checked_in' && r.status !== 'confirmed') return false
      return (folio(r, state.settings)?.due || 0) > 0
    }).length
    return {
      front: { count: frontOps, tone: '' },
      rooms: { count: dirtyRooms, tone: dirtyRooms > 0 ? 'warn' : '' },
      maintenance: { count: openMaint, tone: openMaint > 0 ? 'bad' : '' },
      billing: { count: unpaidActive, tone: unpaidActive > 0 ? 'warn' : '' },
    }
  }, [state])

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
  }, [notifs, role])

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

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function openNew(partial = {}) {
    const checkIn = partial.checkIn || state.today
    setModal({
      ...partial,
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
    maintenance: t(lang, 'navMaintenance'),
    guests: t(lang, 'navGuests'),
    billing: t(lang, 'navBilling'),
    cash: t(lang, 'navCash'),
    reports: t(lang, 'navReports'),
    settings: t(lang, 'navSettings'),
    guide: t(lang, 'navGuide'),
    restaurant: t(lang, 'spaceRestaurant'),
  }

  const sidebarLogo = safeLogoUrl(state.settings?.logo)

  return (
    <div className="app-shell" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {mobileNavOpen && (
        <div
          className="side-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside className={`sidebar ${mobileNavOpen ? 'open' : ''}`.trim()}>
        <div className="brand">
          <img src="./logo.png?v=helys" alt="HELYS" />
          <div>
            <h1>{t(lang, 'appName')}</h1>
          </div>
        </div>
        <div className="hotel-chip" title={hotel}>
          {sidebarLogo ? <img src={sidebarLogo} alt="" /> : null}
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
        {state.restoreSandbox && (
          <div
            role="status"
            style={{
              background: '#0f766e',
              color: '#ffffff',
              padding: '8px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              fontWeight: 700,
              fontSize: 13,
              flexWrap: 'wrap',
            }}
          >
            <span>
              {lang === 'ar'
                ? 'بيئة اختبار الاستعادة — البيانات الحقيقية محفوظة ولم تُستبدل بعد.'
                : lang === 'en'
                  ? 'Restore Sandbox Preview — live hotel data is untouched until you confirm.'
                  : 'Bac à sable de restauration — vos données réelles sont intactes tant que vous ne confirmez pas.'}
            </span>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn sm" style={{ background: '#ffffff', color: '#0f766e' }} onClick={applyRestoreSandbox}>
                {lang === 'ar' ? 'تأكيد الاستعادة' : lang === 'en' ? 'Apply to production' : 'Appliquer en production'}
              </button>
              <button type="button" className="btn sm" style={{ background: '#134e4a', color: '#ffffff' }} onClick={exitRestoreSandbox}>
                {lang === 'ar' ? 'إلغاء' : lang === 'en' ? 'Discard & return' : 'Annuler'}
              </button>
            </div>
          </div>
        )}
        <nav className="nav">
          {nav.map((n, idx) => {
            const badge = navCounts[n.id]
            const prevGroup = idx > 0 ? nav[idx - 1].group : null
            const showGroup = n.group && n.group !== prevGroup && NAV_GROUP_LABELS[n.group]
            return (
              <Fragment key={n.id}>
                {showGroup && (
                  <div className="nav-group-title">
                    {NAV_GROUP_LABELS[n.group][lang] || NAV_GROUP_LABELS[n.group].fr}
                  </div>
                )}
                <button
                  className={`${state.page === n.id ? 'active' : ''} ${n.id === 'owner' ? 'nav-owner' : ''}`.trim()}
                  onClick={() => { setPage(n.id); setMobileNavOpen(false) }}
                >
                  <Icon name={n.icon} size={18} />
                  <span className="nav-label-txt">{t(lang, n.label)}</span>
                  {badge && badge.count > 0 && (
                    <span className={`nav-count ${badge.tone}`.trim()}>{badge.count}</span>
                  )}
                </button>
              </Fragment>
            )
          })}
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
        {state.trainingMode && (
          <div
            style={{
              background: 'var(--gold)',
              color: '#1b1404',
              padding: '8px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            <span>{t(lang, 'trainingBanner')}</span>
            <button type="button" className="btn sm" style={{ background: '#1b1404', color: '#fff' }} onClick={exitTraining}>
              {t(lang, 'trainingExit')}
            </button>
          </div>
        )}
        {state.restoreSandbox && (
          <div
            role="status"
            style={{
              background: '#0f766e',
              color: '#ffffff',
              padding: '8px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              fontWeight: 700,
              fontSize: 13,
              flexWrap: 'wrap',
            }}
          >
            <span>
              {lang === 'ar'
                ? 'بيئة اختبار الاستعادة — البيانات الحقيقية محفوظة ولم تُستبدل بعد.'
                : lang === 'en'
                  ? 'Restore Sandbox Preview — live hotel data is untouched until you confirm.'
                  : 'Bac à sable de restauration — vos données réelles sont intactes tant que vous ne confirmez pas.'}
            </span>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn sm" style={{ background: '#ffffff', color: '#0f766e' }} onClick={applyRestoreSandbox}>
                {lang === 'ar' ? 'تأكيد الاستعادة' : lang === 'en' ? 'Apply to production' : 'Appliquer en production'}
              </button>
              <button type="button" className="btn sm" style={{ background: '#134e4a', color: '#ffffff' }} onClick={exitRestoreSandbox}>
                {lang === 'ar' ? 'إلغاء' : lang === 'en' ? 'Discard & return' : 'Annuler'}
              </button>
            </div>
          </div>
        )}
        {(state.settings?.syncMode === 'client' || v2Hub?.connected) && state.hubOffline && (
          <div
            role="alert"
            style={{
              background: '#9b2c2c',
              color: '#ffffff',
              padding: '8px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            <span>{t(lang, 'hubOfflineBanner')}</span>
            <button type="button" className="btn sm" style={{ background: '#ffffff', color: '#9b2c2c' }} onClick={() => retryHubSync?.()}>
              {t(lang, 'hubOfflineRetry')}
            </button>
          </div>
        )}
        <header className="topbar">
          <button
            type="button"
            className="theme-toggle mobile-nav-btn"
            aria-label="Menu"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            <Icon name="menu" size={18} />
          </button>
          <button
            className="btn ghost sm back-btn"
            disabled={!(state.history || []).length && state.page === homePage(role)}
            title={t(lang, 'back')}
            onClick={goBack}
          >
            <Icon name={lang === 'ar' ? 'chevR' : 'chevL'} size={18} />
            <span className="hide-compact">{t(lang, 'back')}</span>
          </button>
          <h2>{titles[state.page]}</h2>
          <button
            type="button"
            className="searchbox cmd-trigger"
            aria-label={cmdLabel(lang, 'placeholder')}
            onClick={() => setCmdOpen(true)}
          >
            <Icon name="search" size={15} />
            <span className="cmd-trigger-txt">{cmdLabel(lang, 'triggerPh')}</span>
            <kbd className="cmd-kbd">Ctrl K</kbd>
          </button>
          <div className="top-date">{formatDate(state.today, lang, { short: true })}</div>
          {(state.pendingSyncCount || 0) > 0 && (
            <span className="pill bad">{t(lang, 'connOfflineQueue', { n: state.pendingSyncCount })}</span>
          )}
          <span className="auto-save tiny muted" title={t(lang, 'autoBackupHint')}>
            {state.lastBackupAt ? t(lang, 'lastBackup', { t: formatTime(state.lastBackupAt, lang) }) : t(lang, 'autoSaved')}
          </span>
          {can(role, 'editStay') && (
            <button
              className="btn gold sm top-new-btn"
              title={t(lang, 'newReservation')}
              onClick={() => openNew({ checkIn: state.today })}
            >
              <Icon name="plus" size={14} /> <span className="hide-compact">{t(lang, 'newReservation')}</span>
            </button>
          )}
          <button
            className="theme-toggle"
            title={t(lang, 'backupHint')}
            aria-label={t(lang, 'backupNow')}
            onClick={() => { exportData(); toast(t(lang, 'backupOk')) }}
          >
            <Icon name="download" size={15} />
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
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        state={state}
        navItems={NAV}
        onSelectPage={(id) => {
          const sp = pageSpaces(id)
          if (sp.length && !sp.includes(space)) setSpace(sp[0])
          setPage(id)
        }}
        onOpenRes={(r) => openRes(r)}
        onOpenNew={(p) => openNew(p)}
        onToggleTheme={() => setTheme(state.theme === 'dark' ? 'light' : 'dark')}
      />
      {account && <AccountModal onClose={() => setAccount(false)} />}
      {(state.syncConflicts || []).length > 0 && (
        <Modal
          wide
          title={t(lang, 'syncConflictTitle')}
          onClose={() => resolveSyncConflicts(conflictChoices)}
          footer={(
            <button
              type="button"
              className="btn gold"
              onClick={() => {
                resolveSyncConflicts(conflictChoices)
                setConflictChoices({})
              }}
            >
              {t(lang, 'syncApplyChoices')}
            </button>
          )}
        >
          <p className="tiny muted" style={{ marginBottom: 12 }}>{t(lang, 'syncConflictHint')}</p>
          <div className="fields">
            {(state.syncConflicts || []).map((c) => {
              const choice = conflictChoices[c.resId] || 'remote'
              const g = guestById(c.local?.guestId || c.remote?.guestId)
              const rmL = roomById(c.local?.roomId)
              const rmR = roomById(c.remote?.roomId)
              return (
                <div key={c.resId} className="folio-box">
                  <b>{guestName(g)} · {c.resId}</b>
                  <div className="fields two" style={{ marginTop: 8 }}>
                    <label style={{ padding: 8, borderRadius: 8, border: choice === 'local' ? '2px solid var(--gold)' : '1px solid var(--line)', cursor: 'pointer' }}>
                      <div className="row" style={{ gap: 6 }}>
                        <input
                          type="radio"
                          name={`cf-${c.resId}`}
                          checked={choice === 'local'}
                          onChange={() => setConflictChoices((prev) => ({ ...prev, [c.resId]: 'local' }))}
                        />
                        <b>{t(lang, 'syncKeepLocal')}</b>
                      </div>
                      <div className="tiny muted">{t(lang, 'roomNo', { n: rmL?.number })} · {c.local?.checkIn} → {c.local?.checkOut} · {c.local?.status}</div>
                    </label>
                    <label style={{ padding: 8, borderRadius: 8, border: choice === 'remote' ? '2px solid var(--gold)' : '1px solid var(--line)', cursor: 'pointer' }}>
                      <div className="row" style={{ gap: 6 }}>
                        <input
                          type="radio"
                          name={`cf-${c.resId}`}
                          checked={choice === 'remote'}
                          onChange={() => setConflictChoices((prev) => ({ ...prev, [c.resId]: 'remote' }))}
                        />
                        <b>{t(lang, 'syncUseHub')}</b>
                      </div>
                      <div className="tiny muted">{t(lang, 'roomNo', { n: rmR?.number })} · {c.remote?.checkIn} → {c.remote?.checkOut} · {c.remote?.status}</div>
                    </label>
                  </div>
                </div>
              )
            })}
          </div>
        </Modal>
      )}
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

function isMobileOpsUrl() {
  try {
    const p = new URLSearchParams(window.location.search)
    if (p.get('mobile') === 'ops') return true
    if (String(window.location.hash || '').startsWith('#/mobile')) return true
  } catch { /* ignore */ }
  return false
}

function Root() {
  const { state } = useStore()
  const [pub, setPub] = useState(() => isPublicBook())
  const [mobileOps, setMobileOps] = useState(() => isMobileOpsUrl())
  const [splash, setSplash] = useState(() => !isMobileOpsUrl())
  useEffect(() => {
    const on = () => {
      setPub(isPublicBook())
      setMobileOps(isMobileOpsUrl())
    }
    window.addEventListener('hashchange', on)
    window.addEventListener('popstate', on)
    return () => {
      window.removeEventListener('hashchange', on)
      window.removeEventListener('popstate', on)
    }
  }, [])
  if (pub) return <Book />
  if (mobileOps) {
    return (
      <MobileOps
        onExit={() => {
          try {
            const u = new URL(window.location.href)
            u.searchParams.delete('mobile')
            if (u.hash.startsWith('#/mobile')) u.hash = ''
            window.history.replaceState({}, '', u.toString())
          } catch { /* ignore */ }
          setMobileOps(false)
          setSplash(false)
        }}
      />
    )
  }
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
