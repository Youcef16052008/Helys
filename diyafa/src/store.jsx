import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { buildSeed, mergeServices, mergeUsers } from './seed.js'
import { can, homePage, homeSpace } from './roles.js'
import { syncTables } from './tables.js'
import {
  todayISO,
  uid,
  isRoomFree,
  ACTIVE_STATUSES,
  folio,
  downloadJson,
  buildNightRates,
  safeLogoUrl,
} from './utils.js'
import { hotelPayload, lastSnap, lastDownloadDay, pushSnap, maybeDailyFile, getSnap } from './backup.js'
import { diskPath as readDiskPath, hasDisk, loadDisk, saveDisk } from './disk.js'
import { DEFAULT_COLOR_THEME, normalizeColorTheme, applyColorTheme } from './colorThemes.js'
import { normalizeHousekeepingTasks } from './housekeeping.js'
import {
  applyMaintenanceBlocks,
  hasActiveMaintenanceBlocker,
  normalizeMaintenanceRequests,
} from './maintenance.js'
import { hasSync, makeSyncCode, syncPull, syncPush, syncStartHub, syncStopHub } from './sync.js'
import { defaultV2Session, loadV2Config, saveV2Config } from './v2Client.js'
import {
  clearPendingSyncQueue,
  enqueuePendingSync,
  getDeviceName,
  loadPendingSyncQueue,
  setDeviceName as persistDeviceName,
} from './p0Hardening.js'
import { hotelReducer, LOGGED_OUT_SENTINEL } from './storeReducer.js'
import { detectSyncConflicts, normalizeCompanies, normalizeComplaints } from './compliance.js'

const KEY = 'diyafa_v9'
const LANG_KEY = 'diyafa_lang'
const THEME_KEY = 'diyafa_theme'
const UI_KEY = 'diyafa_ui_v2'
const DS_MIGRATE_KEY = 'diyafa_ds_m2_v1'
const SESSION_KEY = 'diyafa_session'
const TRAINING_BACKUP_KEY = 'diyafa_training_live_v1'

function applyTheme(theme, colorTheme = DEFAULT_COLOR_THEME) {
  const v = theme === 'dark' ? 'dark' : 'light'
  try { document.documentElement.setAttribute('data-theme', v) } catch { /* ignore */ }
  try { localStorage.setItem(THEME_KEY, v) } catch { /* ignore */ }
  applyColorTheme(colorTheme, v)
  return v
}

function applyUi(ui) {
  const v = ui === 'lg' || ui === 'xl' ? ui : 'md'
  try { document.documentElement.setAttribute('data-ui', v) } catch { /* ignore */ }
  try { localStorage.setItem(UI_KEY, v) } catch { /* ignore */ }
  return v
}

const StoreContext = createContext(null)

function loadState() {
  const lang = localStorage.getItem(LANG_KEY) || 'fr'
  const theme = applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light')
  const savedUi = localStorage.getItem(UI_KEY)
  const ui = applyUi(savedUi === 'lg' || savedUi === 'xl' ? savedUi : 'md')
  let data
  try {
    data = JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    data = null
  }
  const hotelOk = Boolean(data?.settings?.setupComplete && (data.rooms || []).length)
  if (!hotelOk) {
    const snap = lastSnap()
    if (snap?.data?.settings?.setupComplete && (snap.data.rooms || []).length) {
      data = snap.data
    }
  }
  if (!data || !data.settings) {
    data = buildSeed(todayISO())
  }
  if (data.settings && data.settings.setupComplete == null) {
    data.settings = { ...data.settings, setupComplete: false, profile: data.settings.profile || 'pending', stars: data.settings.stars || 3 }
  }
  if (data.settings) {
    if (data.settings.autoBackup == null) data.settings.autoBackup = true
    if (data.settings.autoDownload == null) data.settings.autoDownload = true
    if (data.settings.autoLockMin == null) data.settings.autoLockMin = 0
    if (data.settings.logo) data.settings.logo = safeLogoUrl(data.settings.logo)
    if (data.settings.setupComplete && String(data.settings.syncCode || '').length < 6) {
      data.settings = { ...data.settings, syncCode: makeSyncCode() }
    }
  }
  data.services = mergeServices(data.services)
  data.users = mergeUsers(data.users)
  if (!Array.isArray(data.cashMoves)) data.cashMoves = []
  if (!Array.isArray(data.audit)) data.audit = []
  if (!Array.isArray(data.dayCloses)) data.dayCloses = []
  if (!Array.isArray(data.groups)) data.groups = []
  if (!Array.isArray(data.handovers)) data.handovers = []
  if (!Array.isArray(data.lostItems)) data.lostItems = []
  if (!Array.isArray(data.restaurantTickets)) data.restaurantTickets = []
  if (!Array.isArray(data.tourismExports)) data.tourismExports = []
  if (!Array.isArray(data.channelRules)) data.channelRules = []
  if (!Array.isArray(data.stopSells)) data.stopSells = []
  if (!Array.isArray(data.satimOrders)) data.satimOrders = []
  if (!data.staffOnboarding || typeof data.staffOnboarding !== 'object') data.staffOnboarding = {}
  if (!data.shiftChecklists || typeof data.shiftChecklists !== 'object') data.shiftChecklists = {}
  data.complaints = normalizeComplaints(data.complaints)
  data.companies = normalizeCompanies(data.companies)
  if (!data.cashOpenings || typeof data.cashOpenings !== 'object') data.cashOpenings = {}
  data.maintenanceRequests = normalizeMaintenanceRequests(data.maintenanceRequests)
  data.rooms = applyMaintenanceBlocks(data.maintenanceRequests, data.rooms)
  data.housekeepingTasks = normalizeHousekeepingTasks(data.housekeepingTasks, data.rooms, todayISO())
  if (data.settings) {
    if (data.settings.weekendPct == null) data.settings.weekendPct = 0
    if (data.settings.seasonPct == null) data.settings.seasonPct = 0
    if (data.settings.seasonFrom == null) data.settings.seasonFrom = ''
    if (data.settings.seasonTo == null) data.settings.seasonTo = ''
    if (data.settings.earlyCheckInFee == null) data.settings.earlyCheckInFee = 0
    if (data.settings.lateCheckOutFee == null) data.settings.lateCheckOutFee = 0
    if (data.settings.cancelFeePct == null) data.settings.cancelFeePct = 0
    if (data.settings.noShowFeePct == null) data.settings.noShowFeePct = 100
    if (data.settings.ttcPrices == null) {
      data.settings.taxIncluded = true
      data.settings.ttcPrices = true
    }
    if (!Array.isArray(data.settings.remises)) data.settings.remises = []
    if (data.settings.tableCount == null) data.settings.tableCount = 12
    try {
      if (!localStorage.getItem(DS_MIGRATE_KEY)) {
        data.settings.colorTheme = DEFAULT_COLOR_THEME
        localStorage.setItem(DS_MIGRATE_KEY, '1')
      }
    } catch { /* ignore */ }
    data.settings.colorTheme = normalizeColorTheme(data.settings.colorTheme)
  }
  applyTheme(theme, data.settings?.colorTheme)
  data.tables = syncTables(data.tables, data.settings?.tableCount || 12)
  let user = null
  let explicitlyLoggedOut = false
  try {
    const sid = localStorage.getItem(SESSION_KEY)
    if (sid === LOGGED_OUT_SENTINEL) {
      explicitlyLoggedOut = true
    } else if (sid) {
      user = (data.users || []).find((u) => u.id === sid) || null
    }
  } catch {
    user = null
  }
  if (!user && !explicitlyLoggedOut) {
    user = (data.users || []).find((u) => u.username === 'admin') || data.users?.[0] || null
  }
  return {
    ...data,
    lang,
    theme,
    ui,
    user,
    page: homePage(user?.role),
    space: homeSpace(user?.role),
    spacePages: {},
    history: [],
    toast: null,
    today: todayISO(),
    lastBackupAt: lastSnap()?.at || null,
    lastDownloadAt: lastDownloadDay() || null,
    diskPath: '',
    diskOk: false,
    trainingMode: false,
    restoreSandbox: false,
    syncConflicts: [],
    pendingSyncCount: loadPendingSyncQueue().length,
    lastSyncAt: 0,
    lastSyncDevice: getDeviceName(),
    hubOffline: false,
    hubDisk: null,
  }
}

function persist(state) {
  try { localStorage.setItem(LANG_KEY, state.lang) } catch { /* ignore */ }
  applyTheme(state.theme, state.settings?.colorTheme)
  if (state.trainingMode || state.restoreSandbox) return
  const data = { ...hotelPayload(state) }
  data.users = mergeUsers(data.users)
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    try {
      const slim = {
        ...data,
        settings: { ...(data.settings || {}), logo: data.settings?.logo ? data.settings.logo : '' },
        audit: (data.audit || []).slice(0, 20),
      }
      localStorage.setItem(KEY, JSON.stringify(slim))
    } catch { /* quota */ }
  }
  try {
    if (state.user) localStorage.setItem(SESSION_KEY, state.user.id)
    else localStorage.setItem(SESSION_KEY, LOGGED_OUT_SENTINEL)
  } catch { /* ignore */ }
}

function reducer(state, action) {
  return hotelReducer(state, action, { applyTheme, applyUi })
}

function snapshotHotel(state, force = false) {
  if (state.trainingMode || state.restoreSandbox) return lastSnap()
  if (state.settings?.autoBackup === false) return lastSnap()
  if (!state.settings?.setupComplete) return lastSnap()
  return pushSnap(hotelPayload(state), { force })
}

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, null, loadState)
  const toastTimer = useRef(null)
  const snapTimer = useRef(null)
  const diskTimer = useRef(null)
  const diskReady = useRef(!hasDisk())
  const prevPayload = useRef('')
  const stateRef = useRef(state)
  const liveBackupRef = useRef(null)
  const pendingRemoteRef = useRef(null)
  const lastSyncAtRef = useRef(0)
  const v2VersionRef = useRef(null)
  const v2PushTimer = useRef(null)
  const [deviceNameState, setDeviceNameState] = useState(() => getDeviceName())
  const [v2Hub, setV2Hub] = useState(() => {
    const cfg = loadV2Config()
    return {
      connected: false,
      url: cfg.url,
      username: cfg.username,
      user: null,
      version: null,
      online: false,
      syncing: false,
      lastSyncAt: 0,
      lastSyncDevice: '',
      disk: null,
      error: '',
    }
  })
  const v2HubRef = useRef(v2Hub)

  useEffect(() => {
    stateRef.current = state
    v2HubRef.current = v2Hub
  })

  useEffect(() => {
    const id = setInterval(() => {
      const nowDay = todayISO()
      dispatch({ type: 'SET_TODAY', today: nowDay })
    }, 60 * 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!hasDisk()) return undefined
    let stop = false
    readDiskPath().then((p) => {
      if (!stop && p) dispatch({ type: 'SET_DISK', diskPath: p, diskOk: true })
    })
    loadDisk().then((raw) => {
      if (stop) return
      let fromDisk = false
      if (raw) {
        try {
          const data = JSON.parse(raw)
          if (data?.settings?.setupComplete && (data.rooms || []).length) {
            dispatch({ type: 'HYDRATE_DISK', data })
            fromDisk = true
          }
        } catch { /* ignore */ }
      }
      diskReady.current = true
      if (!fromDisk && !stateRef.current.trainingMode) {
        const payload = hotelPayload(stateRef.current)
        if (payload.settings?.setupComplete) saveDisk(payload)
      }
    })
    return () => { stop = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const syncTimer = useRef(null)
  const pushing = useRef(false)

  useEffect(() => {
    persist(state)
    if (state.trainingMode) return
    const raw = JSON.stringify(hotelPayload(state))
    if (raw === prevPayload.current) return
    prevPayload.current = raw
    if (hasDisk() && diskReady.current && state.settings?.setupComplete) {
      clearTimeout(diskTimer.current)
      diskTimer.current = setTimeout(() => {
        if (!stateRef.current.trainingMode) saveDisk(hotelPayload(stateRef.current))
      }, 400)
    }
    if (
      hasSync()
      && state.settings?.syncMode === 'client'
      && state.settings?.syncHost
      && state.settings?.syncCode
      && state.settings?.setupComplete
      && !pushing.current
    ) {
      clearTimeout(syncTimer.current)
      syncTimer.current = setTimeout(async () => {
        if (stateRef.current.trainingMode) return
        const r = await syncPush(state.settings.syncHost, state.settings.syncCode, hotelPayload(stateRef.current))
        if (r?.ok) {
          lastSyncAtRef.current = Date.now()
          dispatch({ type: 'SET_CONN_META', pendingSyncCount: 0, lastSyncAt: lastSyncAtRef.current, hubOffline: false })
        } else {
          dispatch({ type: 'SET_CONN_META', pendingSyncCount: (stateRef.current.pendingSyncCount || 0) + 1, hubOffline: true })
        }
      }, 700)
    }
    if (
      defaultV2Session.isConnected()
      && v2HubRef.current.connected
      && state.settings?.setupComplete
      && !pushing.current
    ) {
      clearTimeout(v2PushTimer.current)
      v2PushTimer.current = setTimeout(async () => {
        if (stateRef.current.trainingMode || stateRef.current.restoreSandbox || !defaultV2Session.isConnected()) return
        setV2Hub((prev) => ({ ...prev, syncing: true }))
        const payload = hotelPayload(stateRef.current)
        const r = await defaultV2Session.pushState(payload, { expectedVersion: v2VersionRef.current })
        if (r?.ok) {
          v2VersionRef.current = r.version
          lastSyncAtRef.current = Date.now()
          clearPendingSyncQueue()
          const dev = getDeviceName()
          setV2Hub((prev) => ({ ...prev, syncing: false, online: true, version: r.version, lastSyncAt: lastSyncAtRef.current, lastSyncDevice: dev, error: '' }))
          dispatch({ type: 'SET_CONN_META', pendingSyncCount: 0, lastSyncAt: lastSyncAtRef.current, lastSyncDevice: dev, hubOffline: false })
        } else if (r?.conflict && r.current?.data) {
          v2VersionRef.current = r.current.version
          const conflicts = detectSyncConflicts(payload, r.current.data, lastSyncAtRef.current)
          if (conflicts.length > 0) {
            pendingRemoteRef.current = r.current.data
            dispatch({ type: 'SET_SYNC_CONFLICTS', conflicts })
          } else {
            pushing.current = true
            prevPayload.current = JSON.stringify(hotelPayload(r.current.data))
            dispatch({ type: 'HYDRATE_DISK', data: r.current.data })
            setTimeout(() => { pushing.current = false }, 1000)
          }
          setV2Hub((prev) => ({ ...prev, syncing: false, version: r.current.version }))
        } else {
          const nextQueue = enqueuePendingSync({ deviceName: getDeviceName(), summary: 'v2-state-push' })
          setV2Hub((prev) => ({ ...prev, syncing: false, online: false, error: r?.error || 'NETWORK_ERROR' }))
          dispatch({ type: 'SET_CONN_META', pendingSyncCount: nextQueue.length, hubOffline: true })
        }
      }, 650)
    }
    if (state.settings?.autoBackup === false || !state.settings?.setupComplete || state.restoreSandbox) return
    clearTimeout(snapTimer.current)
    snapTimer.current = setTimeout(() => {
      if (stateRef.current.trainingMode || stateRef.current.restoreSandbox) return
      const snap = snapshotHotel(stateRef.current)
      if (snap?.at) dispatch({ type: 'SET_BACKUP_META', lastBackupAt: snap.at })
    }, 2500)
  }, [state])

  useEffect(() => {
    if (!state.trainingMode && state.settings?.setupComplete && state.rooms?.length) {
      const snap = snapshotHotel(state, !lastSnap())
      if (snap?.at) dispatch({ type: 'SET_BACKUP_META', lastBackupAt: snap.at })
      if (maybeDailyFile(state)) {
        dispatch({ type: 'SET_BACKUP_META', lastDownloadAt: todayISO(), lastBackupAt: Date.now() })
        dispatch({ type: 'TOAST', msg: 'autoDlOk' })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!hasSync()) return undefined
    if (state.trainingMode) return undefined
    if (state.settings?.syncMode === 'hub' && state.settings?.syncCode) {
      syncStartHub(state.settings.syncCode)
    } else {
      syncStopHub()
    }
    return undefined
  }, [state.settings?.syncMode, state.settings?.syncCode, state.trainingMode])

  useEffect(() => {
    if (!hasSync() || state.trainingMode) return undefined
    if (state.settings?.syncMode !== 'client' || !state.settings?.syncHost || !state.settings?.syncCode) return undefined
    let stop = false
    const tick = async () => {
      if (stop || stateRef.current.trainingMode) return
      if (stateRef.current.pendingSyncCount > 0) {
        const pushed = await syncPush(state.settings.syncHost, state.settings.syncCode, hotelPayload(stateRef.current))
        if (pushed?.ok) {
          lastSyncAtRef.current = Date.now()
          dispatch({ type: 'SET_CONN_META', pendingSyncCount: 0, lastSyncAt: lastSyncAtRef.current, hubOffline: false })
        }
      }
      const r = await syncPull(state.settings.syncHost, state.settings.syncCode)
      if (stop) return
      if (!r?.ok) {
        if (!stateRef.current.hubOffline) dispatch({ type: 'SET_CONN_META', hubOffline: true })
        return
      }
      if (stateRef.current.hubOffline) dispatch({ type: 'SET_CONN_META', hubOffline: false })
      if (!r.text) return
      try {
        const data = JSON.parse(r.text)
        const normalizedRaw = JSON.stringify(hotelPayload(data))
        if (normalizedRaw === prevPayload.current) return
        if (!data?.settings?.setupComplete || !(data.rooms || []).length) return
        const conflicts = detectSyncConflicts(hotelPayload(stateRef.current), data, lastSyncAtRef.current)
        if (conflicts.length > 0) {
          pendingRemoteRef.current = data
          dispatch({ type: 'SET_SYNC_CONFLICTS', conflicts })
          return
        }
        pushing.current = true
        prevPayload.current = normalizedRaw
        lastSyncAtRef.current = Date.now()
        dispatch({ type: 'HYDRATE_DISK', data })
        dispatch({ type: 'SET_CONN_META', lastSyncAt: lastSyncAtRef.current, hubOffline: false })
        setTimeout(() => { pushing.current = false }, 1200)
      } catch { /* ignore */ }
    }
    tick()
    const id = setInterval(tick, 3000)
    const onOnline = () => tick()
    try { window.addEventListener('online', onOnline) } catch { /* ignore */ }
    return () => {
      stop = true
      clearInterval(id)
      try { window.removeEventListener('online', onOnline) } catch { /* ignore */ }
    }
  }, [state.settings?.syncMode, state.settings?.syncHost, state.settings?.syncCode, state.trainingMode])

  useEffect(() => {
    if (!v2Hub.connected || state.trainingMode) return undefined
    let stop = false
    const pullLatest = async () => {
      if (stop || stateRef.current.trainingMode || !defaultV2Session.isConnected()) return
      const r = await defaultV2Session.pullState()
      if (stop) return
      if (!r?.ok) {
        if (r?.status === 401) {
          await defaultV2Session.logout()
          setV2Hub((prev) => ({ ...prev, connected: false, online: false, user: null, error: 'UNAUTHORIZED' }))
        } else {
          setV2Hub((prev) => ({ ...prev, online: false }))
          dispatch({ type: 'SET_CONN_META', hubOffline: true })
        }
        return
      }
      v2VersionRef.current = r.version
      setV2Hub((prev) => ({ ...prev, online: true, version: r.version, lastSyncAt: Date.now(), error: '' }))
      if (stateRef.current.hubOffline) dispatch({ type: 'SET_CONN_META', hubOffline: false })
      if (!r.data?.settings?.setupComplete || !(r.data.rooms || []).length) return
      const normalizedRaw = JSON.stringify(hotelPayload(r.data))
      if (normalizedRaw === prevPayload.current) return
      const conflicts = detectSyncConflicts(hotelPayload(stateRef.current), r.data, lastSyncAtRef.current)
      if (conflicts.length > 0) {
        pendingRemoteRef.current = r.data
        dispatch({ type: 'SET_SYNC_CONFLICTS', conflicts })
        return
      }
      pushing.current = true
      prevPayload.current = normalizedRaw
      lastSyncAtRef.current = Date.now()
      dispatch({ type: 'HYDRATE_DISK', data: r.data })
      dispatch({ type: 'SET_CONN_META', lastSyncAt: lastSyncAtRef.current, hubOffline: false })
      setTimeout(() => { pushing.current = false }, 1000)
    }

    const unsub = defaultV2Session.subscribeEvents({
      onEvent: (ev) => {
        if (ev?.type && ev.type !== 'connected') pullLatest()
      },
      onStatus: ({ online }) => {
        if (stop) return
        setV2Hub((prev) => ({ ...prev, online: Boolean(online) }))
        dispatch({ type: 'SET_CONN_META', hubOffline: !online })
        if (online && stateRef.current.pendingSyncCount > 0) {
          defaultV2Session.pushState(hotelPayload(stateRef.current), { expectedVersion: v2VersionRef.current }).then((res) => {
            if (res?.ok) {
              v2VersionRef.current = res.version
              lastSyncAtRef.current = Date.now()
              dispatch({ type: 'SET_CONN_META', pendingSyncCount: 0, lastSyncAt: lastSyncAtRef.current, hubOffline: false })
            }
          })
        }
      },
    })
    return () => {
      stop = true
      unsub()
    }
  }, [v2Hub.connected, state.trainingMode])

  useEffect(() => {
    if (!state.toast) return
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => dispatch({ type: 'TOAST', msg: null }), 2800)
  }, [state.toast])

  const api = useMemo(() => {
    const mealRates = state.settings.mealRates || { ro: 0, bb: 1200, hb: 2800, fb: 4500 }
    return {
      state,
      dispatch,
      mealRates,
      v2Hub,
      toast: (msg) => dispatch({ type: 'TOAST', msg }),
      setLang: (lang) => dispatch({ type: 'SET_LANG', lang }),
      setTheme: (theme) => dispatch({ type: 'SET_THEME', theme }),
      setUi: (ui) => dispatch({ type: 'SET_UI', ui }),
      setPage: (page) => dispatch({ type: 'SET_PAGE', page }),
      setSpace: (space) => dispatch({ type: 'SET_SPACE', space }),
      goBack: () => dispatch({ type: 'SET_PAGE', back: true }),
      login: (username, password) => dispatch({ type: 'LOGIN', username, password }),
      enterApp: () => dispatch({ type: 'ENTER' }),
      logout: () => {
        if (defaultV2Session.isConnected()) {
          defaultV2Session.logout()
          v2VersionRef.current = null
          setV2Hub((prev) => ({ ...prev, connected: false, online: false, user: null, version: null }))
        }
        dispatch({ type: 'LOGOUT' })
      },
      deviceName: deviceNameState,
      setDeviceName: (name) => {
        const next = persistDeviceName(name)
        setDeviceNameState(next)
        dispatch({ type: 'SET_CONN_META', lastSyncDevice: next })
        return next
      },
      v2TestHealth: async (url) => {
        const res = await defaultV2Session.health(url)
        if (res?.ok && res.disk) {
          setV2Hub((prev) => ({ ...prev, disk: res.disk }))
          dispatch({ type: 'SET_CONN_META', hubDisk: res.disk })
        }
        return res
      },
      v2Connect: async ({ url, username, password, pullRemote = true }) => {
        const res = await defaultV2Session.login(url, username, password)
        if (!res.ok) {
          setV2Hub((prev) => ({ ...prev, error: res.error || 'LOGIN_FAILED' }))
          return res
        }
        saveV2Config({ url: res.url, username })
        let pulledVersion = 1
        if (pullRemote) {
          const pulled = await defaultV2Session.pullState()
          if (pulled.ok) {
            pulledVersion = pulled.version
            v2VersionRef.current = pulled.version
            if (pulled.data?.settings?.setupComplete && (pulled.data.rooms || []).length) {
              pushing.current = true
              prevPayload.current = JSON.stringify(hotelPayload(pulled.data))
              lastSyncAtRef.current = Date.now()
              dispatch({ type: 'HYDRATE_DISK', data: pulled.data })
              setTimeout(() => { pushing.current = false }, 1000)
            }
          }
        }
        setV2Hub({
          connected: true,
          url: res.url,
          username,
          user: res.user,
          version: pulledVersion,
          online: true,
          syncing: false,
          lastSyncAt: Date.now(),
          error: '',
        })
        dispatch({ type: 'SET_CONN_META', pendingSyncCount: 0, lastSyncAt: Date.now(), hubOffline: false })
        return { ok: true, user: res.user, version: pulledVersion }
      },
      v2BootstrapAndConnect: async ({ url, adminUsername, adminPassword }) => {
        const st = stateRef.current
        const boot = await defaultV2Session.bootstrap(url, {
          hotelNameFr: st.settings?.hotelNameFr || 'HELYS Hotel',
          hotelNameAr: st.settings?.hotelNameAr || st.settings?.hotelNameFr || 'HELYS Hotel',
          addressFr: st.settings?.addressFr || '',
          phone: st.settings?.phone || '',
          rc: st.settings?.rc || '',
          nif: st.settings?.nif || '',
          nis: st.settings?.nis || '',
          ai: st.settings?.ai || '',
          stars: st.settings?.stars || 3,
          adminUsername: adminUsername || 'admin',
          adminPassword,
        })
        if (!boot.ok) return boot
        const loginRes = await defaultV2Session.login(url, adminUsername || 'admin', adminPassword)
        if (!loginRes.ok) return loginRes
        saveV2Config({ url: loginRes.url, username: adminUsername || 'admin' })
        // Push current local hotel state into the freshly bootstrapped V2 Hub
        const pushed = await defaultV2Session.pushState(hotelPayload(stateRef.current), { expectedVersion: null })
        const ver = pushed.ok ? pushed.version : 1
        v2VersionRef.current = ver
        setV2Hub({
          connected: true,
          url: loginRes.url,
          username: adminUsername || 'admin',
          user: loginRes.user,
          version: ver,
          online: true,
          syncing: false,
          lastSyncAt: Date.now(),
          error: '',
        })
        dispatch({ type: 'SET_CONN_META', pendingSyncCount: 0, lastSyncAt: Date.now(), hubOffline: false })
        return { ok: true, user: loginRes.user, version: ver }
      },
      v2Disconnect: async () => {
        clearTimeout(v2PushTimer.current)
        await defaultV2Session.logout()
        v2VersionRef.current = null
        setV2Hub((prev) => ({ ...prev, connected: false, online: false, syncing: false, user: null, version: null, error: '' }))
        dispatch({ type: 'SET_CONN_META', pendingSyncCount: 0, hubOffline: false })
      },
      v2PullNow: async () => {
        if (!defaultV2Session.isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
        const r = await defaultV2Session.pullState()
        if (!r.ok) {
          setV2Hub((prev) => ({ ...prev, online: false, error: r.error || 'PULL_FAILED' }))
          return r
        }
        v2VersionRef.current = r.version
        if (r.data?.settings?.setupComplete && (r.data.rooms || []).length) {
          pushing.current = true
          prevPayload.current = JSON.stringify(hotelPayload(r.data))
          lastSyncAtRef.current = Date.now()
          dispatch({ type: 'HYDRATE_DISK', data: r.data })
          setTimeout(() => { pushing.current = false }, 1000)
        }
        setV2Hub((prev) => ({ ...prev, online: true, version: r.version, lastSyncAt: Date.now(), error: '' }))
        dispatch({ type: 'SET_CONN_META', lastSyncAt: Date.now(), hubOffline: false })
        return r
      },
      v2MigrateNow: async () => {
        if (!defaultV2Session.isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
        const payload = hotelPayload(stateRef.current)
        const mig = await defaultV2Session.migrateV1(payload)
        if (!mig.ok) return mig
        const pushed = await defaultV2Session.pushState(payload, { expectedVersion: null })
        if (pushed.ok) {
          v2VersionRef.current = pushed.version
          setV2Hub((prev) => ({ ...prev, version: pushed.version, lastSyncAt: Date.now(), error: '' }))
        }
        return mig
      },
      retryHubSync: async () => {
        if (defaultV2Session.isConnected()) {
          const r = await defaultV2Session.pullState()
          if (r?.ok) {
            v2VersionRef.current = r.version
            setV2Hub((prev) => ({ ...prev, online: true, version: r.version, lastSyncAt: Date.now(), error: '' }))
            dispatch({ type: 'SET_CONN_META', hubOffline: false, lastSyncAt: Date.now() })
            return true
          }
          setV2Hub((prev) => ({ ...prev, online: false }))
          dispatch({ type: 'SET_CONN_META', hubOffline: true })
          return false
        }
        const st = stateRef.current
        if (!hasSync() || st.settings?.syncMode !== 'client' || !st.settings?.syncHost || !st.settings?.syncCode) return false
        const r = await syncPull(st.settings.syncHost, st.settings.syncCode)
        if (r?.ok) {
          dispatch({ type: 'SET_CONN_META', hubOffline: false, lastSyncAt: Date.now() })
          return true
        }
        dispatch({ type: 'SET_CONN_META', hubOffline: true })
        return false
      },
      upsertGuest: (guest) => {
        const g = { ...guest, id: guest.id || uid('g') }
        dispatch({ type: 'UPSERT_GUEST', guest: g })
        return g
      },
      saveReservation: (res) => {
        if (res.checkOut <= res.checkIn) return { ok: false, error: 'dateOrder' }
        if (!res.guestId) return { ok: false, error: 'guestRequired' }
        if (!res.roomId) return { ok: false, error: 'roomRequired' }
        const prev = state.reservations.find((r) => r.id === res.id)
        const room = state.rooms.find((r) => r.id === res.roomId)
        const stayChanged = !prev
          || prev.roomId !== res.roomId
          || prev.checkIn !== res.checkIn
          || prev.checkOut !== res.checkOut
        const nextStatus = res.status || prev?.status
        const becomesActive = prev
          && !ACTIVE_STATUSES.includes(prev.status)
          && ACTIVE_STATUSES.includes(nextStatus)
        if (room?.condition === 'ooo' && (stayChanged || becomesActive)) {
          return { ok: false, error: 'roomOutOfService' }
        }
        if (!isRoomFree(state.reservations, res.roomId, res.checkIn, res.checkOut, res.id)) {
          return { ok: false, error: 'roomTaken' }
        }
        const id = res.id || uid('res')
        const merged = {
          ...prev,
          ...res,
          id,
          payments: res.payments || prev?.payments || [],
          charges: res.charges || prev?.charges || [],
        }
        merged.nightRates = buildNightRates({
          ...merged,
          nightRates: res.rateLocked ? [] : (res.nightRates || prev?.nightRates || []),
        }, state)
        if (merged.nightRates.length) {
          const sum = merged.nightRates.reduce((s, x) => s + (Number(x.rate) || 0), 0)
          merged.rate = Math.round(sum / merged.nightRates.length)
        }
        dispatch({ type: 'UPSERT_RESERVATION', res: merged })
        return { ok: true, id }
      },
      patchRes: (id, patch) => dispatch({ type: 'PATCH_RESERVATION', id, patch }),
      setResStatus: (id, status) => dispatch({ type: 'APPLY_STATUS', id, status }),
      upsertGroup: (group) => {
        const g = { ...group, id: group.id || uid('grp') }
        dispatch({ type: 'UPSERT_GROUP', group: g })
        return g
      },
      deleteGroup: (id) => dispatch({ type: 'DELETE_GROUP', id }),
      addHandover: (text, date) => dispatch({ type: 'ADD_HANDOVER', text, date }),
      addLost: (item) => dispatch({ type: 'ADD_LOST', ...item }),
      setLost: (id, patch) => dispatch({ type: 'SET_LOST', id, patch }),
      moveRoom: (id, roomId, rate) => dispatch({ type: 'MOVE_ROOM', id, roomId, rate }),
      closeDay: (date, extra = {}) => dispatch({ type: 'CLOSE_DAY', date, ...extra }),
      setCashOpening: (date, amount) => dispatch({ type: 'SET_CASH_OPENING', date, amount }),
      openTable: (id, covers, service) => dispatch({ type: 'OPEN_TABLE', id, covers, service }),
      setTableStatus: (id, patch) => dispatch({ type: 'SET_TABLE_STATUS', id, patch }),
      addTicketLine: (id, line) => dispatch({ type: 'ADD_TICKET_LINE', id, line }),
      payTicket: (id, payment) => dispatch({ type: 'PAY_TICKET', id, payment }),
      chargeTicketRoom: (id, resId, desc) => dispatch({ type: 'CHARGE_TICKET_ROOM', id, resId, desc }),
      closeTable: (id, status) => dispatch({ type: 'CLOSE_TABLE', id, status }),
      reopenDay: (id, reason = '') => dispatch({ type: 'REOPEN_DAY', id, reason }),
      checkIn: (id, extra = {}) => {
        if (!can(state.user?.role, 'checkInOut')) return { ok: false, error: 'noAccess' }
        const res = state.reservations.find((r) => r.id === id)
        if (!res) return { ok: false, error: 'reservationMissing' }
        if (res.status !== 'option' && res.status !== 'confirmed') return { ok: false, error: 'roomTaken' }
        if (state.rooms.find((room) => room.id === res.roomId)?.condition === 'ooo') {
          return {
            ok: false,
            error: hasActiveMaintenanceBlocker(state.maintenanceRequests, res.roomId)
              ? 'maintenanceCheckInBlocked'
              : 'roomOutOfService',
          }
        }
        const alreadyOccupied = state.reservations.some(
          (r) => r.id !== res.id && r.roomId === res.roomId && r.status === 'checked_in',
        )
        if (alreadyOccupied) return { ok: false, error: 'roomTaken' }
        dispatch({ type: 'CHECKIN', id, ...extra })
        return { ok: true }
      },
      checkOut: (id) => dispatch({ type: 'CHECKOUT', id }),
      addCharge: (id, charge) => dispatch({ type: 'ADD_CHARGE', id, charge }),
      patchCharge: (id, chargeId, patch) => dispatch({ type: 'PATCH_CHARGE', id, chargeId, patch }),
      setBillingSplit: (id, split) => dispatch({ type: 'SET_BILLING_SPLIT', id, split }),
      addPayment: (id, payment) => dispatch({ type: 'ADD_PAYMENT', id, payment }),
      reversePayment: (id, paymentId, reason) => dispatch({ type: 'REVERSE_PAYMENT', id, paymentId, reason }),
      issueInvoice: (id) => dispatch({ type: 'ISSUE_INVOICE', id }),
      issueSplitInvoice: (id, target) => dispatch({ type: 'ISSUE_SPLIT_INVOICE', id, target }),
      markForeignDeclared: (id, channel, ref) => dispatch({ type: 'MARK_FOREIGN_DECLARED', id, channel, ref }),
      logTourismExport: (entry) => dispatch({ type: 'LOG_TOURISM_EXPORT', ...entry }),
      addComplaint: (complaint) => dispatch({ type: 'ADD_COMPLAINT', ...complaint }),
      updateComplaint: (id, patch) => dispatch({ type: 'UPDATE_COMPLAINT', id, patch }),
      mergeGuests: (keepId, dropId) => dispatch({ type: 'MERGE_GUESTS', keepId, dropId }),
      upsertCompany: (company) => {
        const c = { ...company, id: company.id || uid('cmp') }
        dispatch({ type: 'UPSERT_COMPANY', company: c })
        return c
      },
      deleteCompany: (id) => dispatch({ type: 'DELETE_COMPANY', id }),
      enterTraining: () => {
        if (stateRef.current.trainingMode) return
        const snapshot = hotelPayload(stateRef.current)
        liveBackupRef.current = snapshot
        try { localStorage.setItem(TRAINING_BACKUP_KEY, JSON.stringify(snapshot)) } catch { /* ignore */ }
        dispatch({ type: 'ENTER_TRAINING' })
      },
      exitTraining: () => {
        let liveData = liveBackupRef.current
        if (!liveData) {
          try {
            liveData = JSON.parse(localStorage.getItem(TRAINING_BACKUP_KEY) || localStorage.getItem(KEY) || 'null')
          } catch {
            liveData = null
          }
        }
        try { localStorage.removeItem(TRAINING_BACKUP_KEY) } catch { /* ignore */ }
        liveBackupRef.current = null
        dispatch({ type: 'EXIT_TRAINING', liveData })
      },
      resolveSyncConflicts: (resolutions) => {
        const remoteData = pendingRemoteRef.current
        pendingRemoteRef.current = null
        if (!remoteData) {
          dispatch({ type: 'SET_SYNC_CONFLICTS', conflicts: [] })
          return
        }
        pushing.current = true
        lastSyncAtRef.current = Date.now()
        dispatch({ type: 'RESOLVE_SYNC_CONFLICTS', remoteData, resolutions })
        setTimeout(() => { pushing.current = false }, 1200)
      },
      patchPayment: (id, paymentId, patch) => dispatch({ type: 'PATCH_PAYMENT', id, paymentId, patch }),
      removeCharge: (id, chargeId) => dispatch({ type: 'REMOVE_CHARGE', id, chargeId }),
      removePayment: (id, paymentId) => dispatch({ type: 'REMOVE_PAYMENT', id, paymentId }),
      setRoom: (room) => dispatch({ type: 'SET_ROOM', room }),
      assignHousekeeping: (roomId, assigneeId) => dispatch({ type: 'SET_HOUSEKEEPING_ASSIGNEE', roomId, assigneeId }),
      reportMaintenance: (request) => dispatch({ type: 'REPORT_MAINTENANCE', ...request }),
      assignMaintenance: (id, assigneeId) => dispatch({ type: 'ASSIGN_MAINTENANCE', id, assigneeId }),
      setMaintenanceStatus: (id, status, resolution) => dispatch({ type: 'SET_MAINTENANCE_STATUS', id, status, resolution }),
      addRoom: (room) => dispatch({ type: 'ADD_ROOM', room }),
      folioOf: (res) => folio(res, state.settings),
      addCash: (move) => dispatch({ type: 'ADD_CASH', move }),
      patchMe: (patch) => dispatch({ type: 'PATCH_ME', ...patch }),
      deleteCash: (id) => dispatch({ type: 'DELETE_CASH', id }),
      exportData: () => {
        snapshotHotel(state, true)
        downloadJson(`diyafa-backup-${todayISO()}.json`, hotelPayload(state))
        dispatch({ type: 'SET_BACKUP_META', lastDownloadAt: todayISO(), lastBackupAt: Date.now() })
      },
      importData: (data) => {
        snapshotHotel(state, true)
        dispatch({ type: 'IMPORT', data })
      },
      reset: () => {
        snapshotHotel(state, true)
        dispatch({ type: 'RESET' })
      },
      installHotel: (data) => {
        snapshotHotel(state, true)
        dispatch({ type: 'INSTALL_HOTEL', data })
      },
      syncIcal: (roomId, events) => dispatch({ type: 'SYNC_ICAL', roomId, events }),
      restoreSnap: (id) => {
        const snap = getSnap(id)
        if (!snap?.data?.rooms) return false
        snapshotHotel(state, true)
        dispatch({ type: 'IMPORT', data: snap.data })
        return true
      },
      enterRestoreSandbox: (data) => {
        if (!data?.rooms) return false
        const snapshot = hotelPayload(stateRef.current)
        liveBackupRef.current = snapshot
        try { localStorage.setItem(TRAINING_BACKUP_KEY, JSON.stringify(snapshot)) } catch { /* ignore */ }
        dispatch({ type: 'ENTER_RESTORE_SANDBOX', data })
        return true
      },
      applyRestoreSandbox: () => {
        try { localStorage.removeItem(TRAINING_BACKUP_KEY) } catch { /* ignore */ }
        liveBackupRef.current = null
        dispatch({ type: 'APPLY_RESTORE_SANDBOX' })
      },
      exitRestoreSandbox: () => {
        let liveData = liveBackupRef.current
        if (!liveData) {
          try {
            liveData = JSON.parse(localStorage.getItem(TRAINING_BACKUP_KEY) || localStorage.getItem(KEY) || 'null')
          } catch { liveData = null }
        }
        try { localStorage.removeItem(TRAINING_BACKUP_KEY) } catch { /* ignore */ }
        liveBackupRef.current = null
        dispatch({ type: 'EXIT_RESTORE_SANDBOX', liveData })
      },
      dismissNotif: (id) => dispatch({ type: 'DISMISS_NOTIF', id }),
      addScopedNote: (resId, scope, text) => dispatch({ type: 'ADD_SCOPED_NOTE', resId, scope, text }),
      upsertRatePeriod: (period) => dispatch({ type: 'UPSERT_RATE_PERIOD', period }),
      deleteRatePeriod: (id) => dispatch({ type: 'DELETE_RATE_PERIOD', id }),
      importGuestsBatch: (guests) => dispatch({ type: 'IMPORT_GUESTS_BATCH', guests }),
      resolveOtaConflict: (id, resolution) => dispatch({ type: 'RESOLVE_OTA_CONFLICT', id, resolution }),
      upsertComplianceDoc: (doc) => dispatch({ type: 'UPSERT_COMPLIANCE_DOC', doc }),
      upsertStockItem: (item) => dispatch({ type: 'UPSERT_STOCK_ITEM', item }),
      deleteStockItem: (id) => dispatch({ type: 'DELETE_STOCK_ITEM', id }),
      recordStockMove: (move) => dispatch({ type: 'RECORD_STOCK_MOVE', move }),
      upsertRecipe: (recipe) => dispatch({ type: 'UPSERT_RECIPE', recipe }),
      commitInventoryCount: (countedMap, ref, note) => dispatch({ type: 'COMMIT_INVENTORY_COUNT', countedMap, ref, note }),
      saveTpeReconciliation: (rec) => dispatch({ type: 'SAVE_TPE_RECONCILIATION', rec }),
      upsertChannelRule: (rule) => dispatch({ type: 'UPSERT_CHANNEL_RULE', rule }),
      upsertStopSell: (stopSell) => dispatch({ type: 'UPSERT_STOP_SELL', stopSell }),
      deleteStopSell: (id) => dispatch({ type: 'DELETE_STOP_SELL', id }),
      saveSatimConfig: (config) => dispatch({ type: 'SAVE_SATIM_CONFIG', config }),
      createSatimOrder: (order) => {
        const id = order?.id || uid('sat')
        dispatch({ type: 'CREATE_SATIM_ORDER', order: { ...order, id } })
        return id
      },
      settleSatimOrder: (id, extra = {}) => dispatch({ type: 'SETTLE_SATIM_ORDER', id, ...extra }),
      cancelSatimOrder: (id) => dispatch({ type: 'CANCEL_SATIM_ORDER', id }),
      toggleStaffDrill: (userId, drillId) => dispatch({ type: 'TOGGLE_STAFF_DRILL', userId, drillId }),
      toggleShiftCheck: (date, shiftId, itemId) => dispatch({ type: 'TOGGLE_SHIFT_CHECK', date, shiftId, itemId }),
      guestById: (id) => state.guests.find((g) => g.id === id),
      roomById: (id) => state.rooms.find((r) => r.id === id),
      typeById: (id) => state.roomTypes.find((t) => t.id === id),
      resById: (id) => state.reservations.find((r) => r.id === id),
      companyById: (id) => (state.companies || []).find((c) => c.id === id),
    }
  }, [state, v2Hub, deviceNameState])

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  return useContext(StoreContext)
}
