import { createContext, useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import { buildSeed, mergeServices, mergeUsers } from './seed.js'
import { can, canPage, canSpace, homePage, homeSpace, pageSpaces } from './roles.js'
import { syncTables, guessService, ticketGross, ticketPaid } from './tables.js'
import {
  todayISO,
  uid,
  isRoomFree,
  isGuestRoom,
  ACTIVE_STATUSES,
  folio,
  downloadJson,
  isDayClosed,
  cashReport,
  suggestedRate,
  buildNightRates,
} from './utils.js'
import { hotelPayload, lastSnap, lastDownloadDay, pushSnap, maybeDailyFile, getSnap } from './backup.js'
import { diskPath as readDiskPath, hasDisk, loadDisk, saveDisk } from './disk.js'
import { applySaveHotel } from './settingsSave.js'
import { DEFAULT_COLOR_THEME, normalizeColorTheme, applyColorTheme } from './colorThemes.js'
import {
  activeHousekeepingTask,
  assignHousekeepingTask,
  normalizeHousekeepingTasks,
  updateHousekeepingTaskForRoom,
} from './housekeeping.js'
import {
  applyMaintenanceBlocks,
  conditionAfterMaintenanceResolution,
  hasActiveMaintenanceBlocker,
  normalizeMaintenanceRequests,
  previousMaintenanceRoomCondition,
} from './maintenance.js'
import { hasSync, makeSyncCode, syncPull, syncPush, syncStartHub, syncStopHub } from './sync.js'

const KEY = 'diyafa_v9'
const LANG_KEY = 'diyafa_lang'
const THEME_KEY = 'diyafa_theme'
const UI_KEY = 'diyafa_ui'
const SESSION_KEY = 'diyafa_session'

function applyTheme(theme, colorTheme = DEFAULT_COLOR_THEME) {
  const v = theme === 'dark' ? 'dark' : 'light'
  try { document.documentElement.setAttribute('data-theme', v) } catch { /* ignore */ }
  try { localStorage.setItem(THEME_KEY, v) } catch { /* ignore */ }
  applyColorTheme(colorTheme, v)
  return v
}

function applyUi(ui) {
  const v = ui === 'md' || ui === 'lg' ? ui : 'xl'
  try { document.documentElement.setAttribute('data-ui', v) } catch { /* ignore */ }
  try { localStorage.setItem(UI_KEY, v) } catch { /* ignore */ }
  return v
}

const StoreContext = createContext(null)

function loadState() {
  const lang = localStorage.getItem(LANG_KEY) || 'fr'
  const theme = applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light')
  const savedUi = localStorage.getItem(UI_KEY)
  const ui = applyUi(savedUi === 'md' ? 'md' : 'xl')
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
  const stillOk = Boolean(data?.settings?.setupComplete && (data.rooms || []).length)
  if (!data || !data.settings) {
    data = buildSeed(todayISO())
  } else if (!stillOk && data.settings.profile === 'grand-bassin' && !data.settings.setupComplete) {
    data = buildSeed(todayISO())
  }
  if (data.settings && data.settings.setupComplete == null) {
    data.settings = { ...data.settings, setupComplete: false, profile: data.settings.profile || 'pending', stars: data.settings.stars || 3 }
  }
  if (data.settings) {
    if (data.settings.autoBackup == null) data.settings.autoBackup = true
    if (data.settings.autoDownload == null) data.settings.autoDownload = true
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
    data.settings.colorTheme = normalizeColorTheme(data.settings.colorTheme)
  }
  applyTheme(theme, data.settings?.colorTheme)
  data.tables = syncTables(data.tables, data.settings?.tableCount || 12)
  let user = null
  try {
    const sid = localStorage.getItem(SESSION_KEY)
    if (sid) user = (data.users || []).find((u) => u.id === sid) || null
  } catch {
    user = null
  }
  if (!user) {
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
  }
}

function pushLog(state, action, detail) {
  const entry = {
    id: uid('log'),
    at: Date.now(),
    userId: state.user?.id || '',
    userName: state.user?.name || '',
    action,
    detail: detail || '',
  }
  return [entry, ...(state.audit || [])].slice(0, 150)
}

function deny(state) {
  return { ...state, toast: 'noAccess' }
}

function persist(state) {
  const { lang, theme, ui, user, page, toast, today, lastBackupAt, lastDownloadAt, history, diskPath, diskOk, icalStats, space, spacePages, ...data } = state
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
  try { localStorage.setItem(LANG_KEY, lang) } catch { /* ignore */ }
  applyTheme(theme, state.settings?.colorTheme)
  try {
    if (user) localStorage.setItem(SESSION_KEY, user.id)
    else localStorage.removeItem(SESSION_KEY)
  } catch { /* ignore */ }
}

function reducer(state, action) {
  switch (action.type) {
    case 'TOAST':
      return { ...state, toast: action.msg }
    case 'SET_LANG':
      return { ...state, lang: action.lang }
    case 'SET_THEME': {
      const theme = applyTheme(action.theme, state.settings?.colorTheme)
      return { ...state, theme }
    }
    case 'SET_UI': {
      const ui = applyUi(action.ui)
      return { ...state, ui }
    }
    case 'REPAIR_PAGE':
      return { ...state, page: homePage(state.user?.role), space: homeSpace(state.user?.role), history: [] }
    case 'SET_PAGE': {
      if (action.back) {
        const hist = state.history || []
        if (!hist.length) {
          const home = homePage(state.user?.role)
          if (state.page === home) return state
          return { ...state, page: home, history: [] }
        }
        return { ...state, page: hist[hist.length - 1], history: hist.slice(0, -1) }
      }
      if (!action.page || action.page === state.page) return state
      if (!canPage(state.user?.role, action.page)) return deny(state)
      const hist = [...(state.history || []), state.page].slice(-20)
      const spaces = pageSpaces(action.page)
      const space = spaces.includes(state.space) ? state.space : spaces[0]
      return {
        ...state,
        page: action.page,
        space,
        history: hist,
        spacePages: { ...(state.spacePages || {}), [state.space || space]: state.page },
      }
    }
    case 'SET_SPACE': {
      const space = action.space
      if (!canSpace(state.user?.role, space)) return deny(state)
      const last = (state.spacePages || {})[space]
      const fallback = space === 'admin' ? 'owner' : space === 'restaurant' ? 'restaurant' : 'front'
      const page = last && canPage(state.user?.role, last) && pageSpaces(last).includes(space)
        ? last
        : (canPage(state.user?.role, fallback) ? fallback : homePage(state.user?.role))
      return {
        ...state,
        space,
        page,
        history: [],
        spacePages: { ...(state.spacePages || {}), [state.space || space]: state.page },
      }
    }
    case 'LOGIN': {
      const user = state.users.find(
        (u) => u.username === action.username && u.password === action.password,
      )
      if (!user) return { ...state, toast: '__bad_login__' }
      const logged = { ...state, user }
      return {
        ...logged,
        page: homePage(user.role),
        space: homeSpace(user.role),
        history: [],
        toast: null,
        audit: pushLog(logged, 'login', user.username),
      }
    }
    case 'ENTER': {
      const users = mergeUsers(state.users)
      const user = users.find((u) => u.username === 'admin') || users[0] || state.user
      if (!user) return { ...state, users, user: null }
      const logged = { ...state, users, user }
      return {
        ...logged,
        page: homePage(user.role),
        space: homeSpace(user.role),
        history: [],
        toast: null,
        audit: pushLog(logged, 'login', user.username),
      }
    }
    case 'LOGOUT':
      return { ...state, audit: pushLog(state, 'logout', ''), user: null }
    case 'UPSERT_GUEST': {
      const guest = { ...action.guest, id: action.guest.id || uid('g') }
      const exists = state.guests.some((g) => g.id === guest.id)
      return {
        ...state,
        guests: exists ? state.guests.map((g) => (g.id === guest.id ? guest : g)) : [...state.guests, guest],
      }
    }
    case 'DELETE_GUEST':
      return { ...state, guests: state.guests.filter((g) => g.id !== action.id) }
    case 'UPSERT_RESERVATION': {
      const publicBook = typeof location !== 'undefined' && String(location.hash || '').startsWith('#/reserver')
      if (!can(state.user?.role, 'editStay') && !publicBook) return deny(state)
      const res = { ...action.res, id: action.res.id || uid('res') }
      if (!res.charges) res.charges = []
      if (!res.payments) res.payments = []
      const prev = state.reservations.find((r) => r.id === res.id)
      let rooms = state.rooms
      let housekeepingTasks = state.housekeepingTasks || []
      if (prev && prev.roomId && res.roomId && prev.roomId !== res.roomId) {
        res.roomMoves = [...(prev.roomMoves || []), { at: Date.now(), from: prev.roomId, to: res.roomId }]
        if (prev.status === 'checked_in' || res.status === 'checked_in') {
          const oldRoom = state.rooms.find((rm) => rm.id === prev.roomId)
          if (hasActiveMaintenanceBlocker(state.maintenanceRequests, prev.roomId)) {
            rooms = rooms.map((rm) => (rm.id === prev.roomId ? { ...rm, condition: 'ooo' } : rm))
          } else {
            rooms = rooms.map((rm) => (rm.id === prev.roomId ? { ...rm, condition: 'dirty' } : rm))
            housekeepingTasks = updateHousekeepingTaskForRoom(housekeepingTasks, oldRoom, 'dirty', {
              user: state.user,
              today: state.today,
              reservationId: res.id,
            })
          }
        }
      }
      const exists = Boolean(prev)
      return {
        ...state,
        rooms,
        housekeepingTasks,
        reservations: exists
          ? state.reservations.map((r) => (r.id === res.id ? { ...r, ...res } : r))
          : [...state.reservations, { ...res, createdAt: res.createdAt || state.today }],
        audit: pushLog(state, 'reservation', res.id),
      }
    }
    case 'MOVE_ROOM': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const res = state.reservations.find((r) => r.id === action.id)
      if (!res) return state
      const toId = action.roomId
      if (!toId || toId === res.roomId) return state
      if (state.rooms.find((room) => room.id === toId)?.condition === 'ooo') {
        return { ...state, toast: 'roomOutOfService' }
      }
      if (!isRoomFree(state.reservations, toId, res.checkIn, res.checkOut, res.id)) {
        return { ...state, toast: 'roomTaken' }
      }
      const fromId = res.roomId
      const dirtyOld = res.status === 'checked_in'
      const oldRoom = state.rooms.find((rm) => rm.id === fromId)
      const oldRoomBlocked = hasActiveMaintenanceBlocker(state.maintenanceRequests, fromId)
      const housekeepingTasks = dirtyOld && !oldRoomBlocked
        ? updateHousekeepingTaskForRoom(state.housekeepingTasks, oldRoom, 'dirty', {
          user: state.user,
          today: state.today,
          reservationId: res.id,
        })
        : state.housekeepingTasks
      return {
        ...state,
        reservations: state.reservations.map((r) => (r.id === action.id
          ? {
            ...r,
            roomId: toId,
            rate: action.rate != null ? action.rate : r.rate,
            roomMoves: [...(r.roomMoves || []), { at: Date.now(), from: fromId, to: toId }],
          }
          : r)),
        rooms: dirtyOld
          ? state.rooms.map((rm) => (rm.id === fromId ? { ...rm, condition: oldRoomBlocked ? 'ooo' : 'dirty' } : rm))
          : state.rooms,
        housekeepingTasks,
        audit: pushLog(state, 'move', `${fromId} → ${toId}`),
      }
    }
    case 'PATCH_RESERVATION': {
      const current = state.reservations.find((r) => r.id === action.id)
      if (!current) return state
      const patch = action.patch || {}
      const targetRoomId = patch.roomId || current.roomId
      const targetRoom = state.rooms.find((room) => room.id === targetRoomId)
      const stayChanged = (patch.roomId != null && patch.roomId !== current.roomId)
        || (patch.checkIn != null && patch.checkIn !== current.checkIn)
        || (patch.checkOut != null && patch.checkOut !== current.checkOut)
      const becomesActive = !ACTIVE_STATUSES.includes(current.status) && ACTIVE_STATUSES.includes(patch.status)
      if (targetRoom?.condition === 'ooo' && (stayChanged || becomesActive)) {
        return { ...state, toast: 'roomOutOfService' }
      }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id ? { ...r, ...patch } : r,
        ),
      }
    }
    case 'APPLY_STATUS': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const res = state.reservations.find((r) => r.id === action.id)
      if (!res) return state
      const status = action.status
      if (!ACTIVE_STATUSES.includes(res.status) && ACTIVE_STATUSES.includes(status)
        && state.rooms.find((room) => room.id === res.roomId)?.condition === 'ooo') {
        return { ...state, toast: 'roomOutOfService' }
      }
      let charges = res.charges || []
      if (status === 'cancelled' || status === 'no_show') {
        const pct = status === 'no_show'
          ? Number(state.settings?.noShowFeePct) || 0
          : Number(state.settings?.cancelFeePct) || 0
        const amount = Math.round((Number(res.rate) || 0) * pct / 100)
        const kind = status === 'no_show' ? 'noshow' : 'cancel'
        if (amount > 0 && !charges.some((c) => c.kind === kind)) {
          charges = [...charges, {
            id: uid('ch'),
            date: state.today,
            qty: 1,
            desc: status === 'no_show' ? 'No-show' : 'Annulation',
            amount,
            kind,
          }]
        }
      }
      return {
        ...state,
        reservations: state.reservations.map((r) => (r.id === action.id ? { ...r, status, charges } : r)),
        audit: pushLog(state, status === 'no_show' ? 'noshow' : status === 'cancelled' ? 'cancel' : 'reservation', action.id),
      }
    }
    case 'UPSERT_GROUP': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const g = { name: '', company: '', nif: '', address: '', phone: '', notes: '', ...action.group, id: action.group?.id || uid('grp') }
      const exists = (state.groups || []).some((x) => x.id === g.id)
      return {
        ...state,
        groups: exists
          ? (state.groups || []).map((x) => (x.id === g.id ? { ...x, ...g } : x))
          : [...(state.groups || []), g],
      }
    }
    case 'DELETE_GROUP': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      return {
        ...state,
        groups: (state.groups || []).filter((g) => g.id !== action.id),
        reservations: state.reservations.map((r) => (r.groupId === action.id ? { ...r, groupId: '' } : r)),
      }
    }
    case 'ADD_HANDOVER': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const text = String(action.text || '').trim()
      if (!text) return state
      const note = {
        id: uid('ho'),
        date: action.date || state.today,
        at: Date.now(),
        userId: state.user?.id || '',
        userName: state.user?.name || '',
        text,
      }
      return { ...state, handovers: [note, ...(state.handovers || [])].slice(0, 80), audit: pushLog(state, 'handover', text.slice(0, 40)) }
    }
    case 'ADD_LOST': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'checkInOut')) return deny(state)
      const desc = String(action.desc || '').trim()
      if (!desc) return state
      const item = {
        id: uid('lost'),
        date: action.date || state.today,
        at: Date.now(),
        roomId: action.roomId || '',
        desc,
        who: String(action.who || '').trim(),
        status: 'open',
        userName: state.user?.name || '',
      }
      return { ...state, lostItems: [item, ...(state.lostItems || [])].slice(0, 200), audit: pushLog(state, 'lost', desc.slice(0, 40)) }
    }
    case 'SET_LOST': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'checkInOut')) return deny(state)
      return {
        ...state,
        lostItems: (state.lostItems || []).map((x) => (x.id === action.id ? { ...x, ...action.patch } : x)),
      }
    }
    case 'DELETE_RESERVATION':
      return { ...state, reservations: state.reservations.filter((r) => r.id !== action.id) }
    case 'CHECKIN': {
      if (!can(state.user?.role, 'checkInOut')) return deny(state)
      const res = state.reservations.find((r) => r.id === action.id)
      if (!res) return state
      if (state.rooms.find((room) => room.id === res.roomId)?.condition === 'ooo') {
        return {
          ...state,
          toast: hasActiveMaintenanceBlocker(state.maintenanceRequests, res.roomId)
            ? 'maintenanceCheckInBlocked'
            : 'roomOutOfService',
        }
      }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              status: 'checked_in',
              checkedInAt: Date.now(),
              checkInTime: action.time || r.checkInTime || state.settings?.checkInTime || '14:00',
            }
            : r,
        ),
        audit: pushLog(state, 'checkin', action.id),
      }
    }
    case 'CHECKOUT': {
      if (!can(state.user?.role, 'checkInOut')) return deny(state)
      const res = state.reservations.find((r) => r.id === action.id)
      if (!res || res.status === 'checked_out') return state
      const room = state.rooms.find((rm) => rm.id === res.roomId)
      const maintenanceBlocked = hasActiveMaintenanceBlocker(state.maintenanceRequests, res.roomId)
      const nextCondition = maintenanceBlocked ? 'ooo' : 'dirty'
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id ? { ...r, status: 'checked_out', checkedOutAt: state.today } : r,
        ),
        rooms: state.rooms.map((rm) =>
          rm.id === res.roomId ? { ...rm, condition: nextCondition } : rm,
        ),
        housekeepingTasks: maintenanceBlocked
          ? state.housekeepingTasks
          : updateHousekeepingTaskForRoom(state.housekeepingTasks, room, 'dirty', {
            user: state.user,
            today: state.today,
            reservationId: res.id,
          }),
        audit: pushLog(state, 'checkout', action.id),
      }
    }
    case 'ADD_CHARGE': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? { ...r, charges: [...(r.charges || []), { id: uid('ch'), date: state.today, qty: 1, ...action.charge }] }
            : r,
        ),
        audit: pushLog(state, 'charge', action.charge?.desc || ''),
      }
    }
    case 'ADD_PAYMENT': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      const payDate = action.payment?.date || state.today
      if (isDayClosed(state, payDate)) return { ...state, toast: 'dayClosed' }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? { ...r, payments: [...(r.payments || []), { id: uid('pay'), date: state.today, method: 'cash', ...action.payment }] }
            : r,
        ),
        audit: pushLog(state, 'payment', String(action.payment?.amount || '')),
      }
    }
    case 'REMOVE_CHARGE':
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? { ...r, charges: (r.charges || []).filter((c) => c.id !== action.chargeId) }
            : r,
        ),
      }
    case 'REMOVE_PAYMENT':
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? { ...r, payments: (r.payments || []).filter((p) => p.id !== action.paymentId) }
            : r,
        ),
      }
    case 'PATCH_PAYMENT': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              payments: (r.payments || []).map((p) =>
                p.id === action.paymentId ? { ...p, ...action.patch } : p,
              ),
            }
            : r,
        ),
      }
    }
    case 'SET_ROOMS': {
      const rooms = applyMaintenanceBlocks(state.maintenanceRequests, action.rooms)
      return {
        ...state,
        rooms,
        housekeepingTasks: normalizeHousekeepingTasks(state.housekeepingTasks, rooms, state.today),
      }
    }
    case 'SET_ROOM': {
      const current = state.rooms.find((r) => r.id === action.room?.id)
      let nextRoom = { ...current, ...action.room }
      const hasCondition = Object.prototype.hasOwnProperty.call(action.room || {}, 'condition')
      if (hasActiveMaintenanceBlocker(state.maintenanceRequests, nextRoom.id)) {
        nextRoom = { ...nextRoom, condition: 'ooo' }
      }
      return {
        ...state,
        rooms: state.rooms.map((r) => (r.id === action.room.id ? nextRoom : r)),
        housekeepingTasks: hasCondition
          ? updateHousekeepingTaskForRoom(state.housekeepingTasks, nextRoom, nextRoom.condition, {
            user: state.user,
            today: state.today,
          })
          : state.housekeepingTasks,
      }
    }
    case 'ADD_ROOM': {
      const room = { condition: 'ready', notes: '', ...action.room, id: action.room.id || uid('r') }
      return {
        ...state,
        rooms: [...state.rooms, room],
        housekeepingTasks: updateHousekeepingTaskForRoom(state.housekeepingTasks, room, room.condition, {
          user: state.user,
          today: state.today,
        }),
      }
    }
    case 'SET_HOUSEKEEPING_ASSIGNEE': {
      if (!can(state.user?.role, 'assignHousekeeping')) return deny(state)
      const assignee = action.assigneeId
        ? (state.users || []).find((u) => u.id === action.assigneeId && u.role === 'housekeeping')
        : null
      if (action.assigneeId && !assignee) return { ...state, toast: 'hkStaffInvalid' }
      if (!activeHousekeepingTask(state.housekeepingTasks, action.roomId)) return state
      const room = state.rooms.find((r) => r.id === action.roomId)
      return {
        ...state,
        housekeepingTasks: assignHousekeepingTask(
          state.housekeepingTasks,
          action.roomId,
          assignee,
          state.user,
        ),
        toast: 'hkAssignedSaved',
        audit: pushLog(state, 'housekeeping', room?.number || action.roomId),
      }
    }
    case 'REPORT_MAINTENANCE': {
      if (!can(state.user?.role, 'reportMaintenance')) return deny(state)
      const description = String(action.description || '').trim()
      if (!description) return { ...state, toast: 'maintenanceNeedDescription' }
      const roomId = String(action.roomId || '')
      const room = roomId ? state.rooms.find((r) => r.id === roomId) : null
      if (roomId && (!room || !isGuestRoom(room))) return { ...state, toast: 'maintenanceRoomInvalid' }
      const now = Date.now()
      const blocksRoom = Boolean(room && action.blocksRoom)
      const request = {
        id: uid('mnt'),
        roomId,
        roomNumber: room?.number ? String(room.number) : '',
        category: ['plumbing', 'electricity', 'aircon', 'equipment', 'other'].includes(action.category) ? action.category : 'other',
        description,
        priority: ['low', 'normal', 'urgent'].includes(action.priority) ? action.priority : 'normal',
        blocksRoom,
        status: 'open',
        assignedToId: '',
        assignedToName: '',
        assignedAt: 0,
        assignedByUserId: '',
        assignedByName: '',
        createdAt: now,
        createdDate: state.today,
        createdByUserId: state.user?.id || '',
        createdByName: state.user?.name || '',
        previousRoomCondition: blocksRoom
          ? previousMaintenanceRoomCondition(state.maintenanceRequests, roomId, room.condition)
          : '',
        startedAt: 0,
        startedByUserId: '',
        startedByName: '',
        resolvedAt: 0,
        resolvedByUserId: '',
        resolvedByName: '',
        resolution: '',
      }
      const maintenanceRequests = [request, ...(state.maintenanceRequests || [])]
      const rooms = blocksRoom
        ? state.rooms.map((r) => (r.id === roomId ? { ...r, condition: 'ooo' } : r))
        : state.rooms
      const housekeepingTasks = blocksRoom
        ? updateHousekeepingTaskForRoom(state.housekeepingTasks, { ...room, condition: 'ooo' }, 'ooo', {
          user: state.user,
          today: state.today,
        })
        : state.housekeepingTasks
      return {
        ...state,
        maintenanceRequests,
        rooms,
        housekeepingTasks,
        toast: 'maintenanceReported',
        audit: pushLog(state, 'maintenance', `${room?.number || '—'} · ${description.slice(0, 45)}`),
      }
    }
    case 'ASSIGN_MAINTENANCE': {
      if (!can(state.user?.role, 'assignMaintenance')) return deny(state)
      const request = (state.maintenanceRequests || []).find((r) => r.id === action.id)
      if (!request || request.status === 'resolved') return state
      const assignee = action.assigneeId
        ? (state.users || []).find((u) => u.id === action.assigneeId && u.role === 'maintenance')
        : null
      if (action.assigneeId && !assignee) return { ...state, toast: 'maintenanceStaffInvalid' }
      return {
        ...state,
        maintenanceRequests: (state.maintenanceRequests || []).map((r) => r.id === action.id
          ? {
            ...r,
            assignedToId: assignee?.id || '',
            assignedToName: assignee?.name || '',
            assignedAt: assignee ? Date.now() : 0,
            assignedByUserId: state.user?.id || '',
            assignedByName: state.user?.name || '',
          }
          : r),
        toast: 'maintenanceSaved',
        audit: pushLog(state, 'maintenance', `Affectation · ${request.roomId || '—'}`),
      }
    }
    case 'SET_MAINTENANCE_STATUS': {
      if (!can(state.user?.role, 'updateMaintenance')) return deny(state)
      const request = (state.maintenanceRequests || []).find((r) => r.id === action.id)
      const nextStatus = action.status
      if (!request || request.status === 'resolved' || !['in_progress', 'resolved'].includes(nextStatus)) return state
      if (nextStatus === 'in_progress' && request.status !== 'open') return state
      if (state.user?.role === 'maintenance' && request.assignedToId && request.assignedToId !== state.user.id) return deny(state)
      const now = Date.now()
      const takeOwnership = state.user?.role === 'maintenance' && !request.assignedToId
      const updatedRequest = {
        ...request,
        status: nextStatus,
        ...(takeOwnership ? {
          assignedToId: state.user?.id || '',
          assignedToName: state.user?.name || '',
          assignedAt: now,
          assignedByUserId: state.user?.id || '',
          assignedByName: state.user?.name || '',
        } : {}),
        ...(nextStatus === 'in_progress' ? {
          startedAt: request.startedAt || now,
          startedByUserId: request.startedByUserId || state.user?.id || '',
          startedByName: request.startedByName || state.user?.name || '',
        } : {
          resolvedAt: now,
          resolvedByUserId: state.user?.id || '',
          resolvedByName: state.user?.name || '',
          resolution: String(action.resolution || '').trim(),
        }),
      }
      const maintenanceRequests = (state.maintenanceRequests || []).map((r) => r.id === action.id ? updatedRequest : r)
      let rooms = state.rooms
      let housekeepingTasks = state.housekeepingTasks
      if (nextStatus === 'resolved' && request.blocksRoom && request.roomId) {
        const roomOccupied = (state.reservations || []).some((r) => r.roomId === request.roomId && r.status === 'checked_in')
        const roomCondition = conditionAfterMaintenanceResolution(updatedRequest, maintenanceRequests, roomOccupied)
        const room = state.rooms.find((r) => r.id === request.roomId)
        if (room && roomCondition) {
          const updatedRoom = { ...room, condition: roomCondition }
          rooms = state.rooms.map((r) => (r.id === room.id ? updatedRoom : r))
          housekeepingTasks = updateHousekeepingTaskForRoom(
            state.housekeepingTasks,
            updatedRoom,
            roomCondition,
            { user: state.user, today: state.today },
          )
        }
      }
      return {
        ...state,
        maintenanceRequests,
        rooms,
        housekeepingTasks,
        toast: 'maintenanceSaved',
        audit: pushLog(state, 'maintenance', `${nextStatus} · ${request.roomId || '—'}`),
      }
    }
    case 'DELETE_ROOM':
      return { ...state, rooms: state.rooms.filter((r) => r.id !== action.id) }
    case 'SET_SETTINGS':
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      return { ...state, settings: { ...state.settings, ...action.settings } }
    case 'SET_ROOM_TYPES':
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      return { ...state, roomTypes: action.roomTypes }
    case 'SET_SERVICES':
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      return { ...state, services: action.services }
    case 'SET_USERS': {
      if (!can(state.user?.role, 'users')) return deny(state)
      const keep = new Set(['admin', 'reception', 'accountant', 'restaurant', 'housekeeping', 'maintenance'])
      const users = (action.users || []).filter((u) => keep.has(u.role))
      if (!users.some((u) => u.role === 'admin')) return { ...state, toast: 'lastAdmin' }
      const me = users.find((u) => u.id === state.user?.id) || null
      return { ...state, users, user: me, audit: pushLog(state, 'users', '') }
    }
    case 'PATCH_ME': {
      if (!state.user) return state
      const name = String(action.name || '').trim() || state.user.name
      const password = String(action.password ?? '').trim() || state.user.password
      const username = String(action.username || '').trim() || state.user.username
      if ((state.users || []).some((u) => u.username === username && u.id !== state.user.id)) {
        return { ...state, toast: 'userTaken' }
      }
      const users = (state.users || []).map((u) => (
        u.id === state.user.id ? { ...u, name, password, username } : u
      ))
      return {
        ...state,
        users,
        user: { ...state.user, name, password, username },
        toast: 'accountSaved',
        audit: pushLog(state, 'account', username),
      }
    }
    case 'SAVE_HOTEL':
      return applySaveHotel(state, action)
    case 'ADD_CASH': {
      if (!can(state.user?.role, 'cash')) return deny(state)
      if (isDayClosed(state, action.move?.date || state.today)) return { ...state, toast: 'dayClosed' }
      const move = {
        id: uid('csh'),
        date: state.today,
        type: 'out',
        kind: 'expense',
        cat: 'other',
        method: 'cash',
        amount: 0,
        note: '',
        userId: state.user?.id || '',
        userName: state.user?.name || '',
        ...action.move,
      }
      return { ...state, cashMoves: [...(state.cashMoves || []), move], audit: pushLog(state, 'cash', `${move.type} ${move.amount}`) }
    }
    case 'DELETE_CASH':
      if (!can(state.user?.role, 'cash')) return deny(state)
      return { ...state, cashMoves: (state.cashMoves || []).filter((m) => m.id !== action.id) }
    case 'CLOSE_DAY': {
      if (!can(state.user?.role, 'cash')) return deny(state)
      const date = action.date || state.today
      if (isDayClosed(state, date)) return { ...state, toast: 'closeAlready' }
      const rep = cashReport(state, date, date)
      const opening = action.opening != null ? Number(action.opening) : rep.opening
      const counted = action.counted != null ? Number(action.counted) : rep.theoretical
      const theoretical = opening + rep.balance
      const close = {
        id: uid('cls'),
        date,
        at: Date.now(),
        userId: state.user?.id || '',
        userName: state.user?.name || '',
        entries: rep.entries,
        expenses: rep.expenses,
        balance: rep.balance,
        opening,
        theoretical,
        counted,
        difference: counted - theoretical,
        paid: rep.paid,
        ca: can(state.user?.role, 'seeCa') ? rep.ca : undefined,
        byMethod: rep.byMethod,
        nPayments: (rep.payments || []).length,
        note: action.note || '',
        reopened: false,
      }
      return { ...state, dayCloses: [close, ...(state.dayCloses || [])], audit: pushLog(state, 'close', date) }
    }
    case 'SET_CASH_OPENING': {
      if (!can(state.user?.role, 'cash')) return deny(state)
      const date = action.date || state.today
      return {
        ...state,
        cashOpenings: { ...(state.cashOpenings || {}), [date]: Number(action.amount) || 0 },
      }
    }
    case 'REOPEN_DAY': {
      if (!can(state.user?.role, 'reset') && state.user?.role !== 'admin') return deny(state)
      return {
        ...state,
        dayCloses: (state.dayCloses || []).map((c) => (c.id === action.id ? { ...c, reopened: true } : c)),
        audit: pushLog(state, 'reopen', action.id),
      }
    }
    case 'INSTALL_HOTEL': {
      if (state.settings?.setupComplete && !can(state.user?.role, 'reset')) return deny(state)
      const d = action.data
      if (d?.settings && String(d.settings.syncCode || '').length < 6) {
        d.settings = { ...d.settings, syncCode: makeSyncCode(), syncMode: '', syncHost: '' }
      }
      const maintenanceRequests = normalizeMaintenanceRequests(d.maintenanceRequests)
      const rooms = applyMaintenanceBlocks(maintenanceRequests, d.rooms)
      return {
        ...state,
        ...d,
        maintenanceRequests,
        rooms,
        housekeepingTasks: normalizeHousekeepingTasks(d.housekeepingTasks, rooms, state.today),
        page: 'dashboard',
        history: [],
        toast: 'hotelReady',
        user: (d.users || []).find((u) => u.username === 'admin') || state.user,
      }
    }
    case 'RESET': {
      if (!can(state.user?.role, 'reset')) return deny(state)
      const fresh = buildSeed(todayISO())
      return { ...state, ...fresh, page: 'wizard', history: [], toast: null, user: fresh.users.find((u) => u.username === 'admin') || state.user }
    }
    case 'IMPORT': {
      if (!can(state.user?.role, 'reset')) return deny(state)
      const d = action.data
      if (!d.rooms || !d.reservations) return { ...state, toast: 'invalid' }
      const maintenanceRequests = normalizeMaintenanceRequests(d.maintenanceRequests)
      const rooms = applyMaintenanceBlocks(maintenanceRequests, d.rooms)
      return {
        ...state,
        ...d,
        maintenanceRequests,
        rooms,
        housekeepingTasks: normalizeHousekeepingTasks(d.housekeepingTasks, rooms, state.today),
        toast: 'imported',
        audit: pushLog(state, 'import', ''),
      }
    }
    case 'SET_BACKUP_META':
      return {
        ...state,
        lastBackupAt: action.lastBackupAt ?? state.lastBackupAt,
        lastDownloadAt: action.lastDownloadAt ?? state.lastDownloadAt,
      }
    case 'SET_DISK':
      return {
        ...state,
        diskPath: action.diskPath ?? state.diskPath,
        diskOk: action.diskOk ?? state.diskOk,
      }
    case 'SYNC_ICAL': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const roomId = action.roomId
      const events = action.events || []
      const uids = new Set(events.map((e) => e.uid))
      const day = state.today
      let guests = [...(state.guests || [])]
      let reservations = [...(state.reservations || [])]
      let added = 0
      let updated = 0
      let removed = 0
      let conflicts = 0
      reservations = reservations.filter((r) => {
        if (r.roomId !== roomId || !r.icalUid) return true
        if (uids.has(r.icalUid)) return true
        if (r.status === 'checked_in' || r.checkOut <= day) return true
        removed += 1
        return false
      })
      const room = (state.rooms || []).find((rm) => rm.id === roomId)
      if (room?.condition === 'ooo') {
        return {
          ...state,
          icalStats: { added: 0, updated: 0, removed: 0, conflicts: events.length },
          toast: 'icalOk',
          audit: pushLog(state, 'ical', `${roomId} · room out of service`),
        }
      }
      const tp = (state.roomTypes || []).find((x) => x.id === room?.typeId)
      for (const ev of events) {
        if (!ev.checkIn || !ev.checkOut || ev.checkOut <= day) continue
        const prev = reservations.find((r) => r.icalUid === ev.uid && r.roomId === roomId)
        if (prev) {
          if (prev.status === 'checked_in') continue
          if (prev.checkIn === ev.checkIn && prev.checkOut === ev.checkOut) continue
          if (!isRoomFree(reservations, roomId, ev.checkIn, ev.checkOut, prev.id)) {
            conflicts += 1
            continue
          }
          reservations = reservations.map((r) => (r.id === prev.id ? { ...r, checkIn: ev.checkIn, checkOut: ev.checkOut } : r))
          updated += 1
          continue
        }
        if (!isRoomFree(reservations, roomId, ev.checkIn, ev.checkOut)) {
          conflicts += 1
          continue
        }
        const gid = uid('g')
        guests.push({
          id: gid,
          firstName: '',
          lastName: String(ev.summary || 'Booking.com').slice(0, 80),
          phone: '',
          nationality: '',
          notes: 'iCal',
        })
        reservations.push({
          id: uid('res'),
          guestId: gid,
          roomId,
          checkIn: ev.checkIn,
          checkOut: ev.checkOut,
          status: 'confirmed',
          source: 'booking',
          adults: 2,
          children: 0,
          mealPlan: 'bb',
          rate: suggestedRate(tp, 2, room),
          charges: [],
          payments: [],
          icalUid: ev.uid,
          notes: 'iCal',
          createdAt: day,
        })
        added += 1
      }
      return {
        ...state,
        guests,
        reservations,
        icalStats: { added, updated, removed, conflicts },
        toast: 'icalOk',
        audit: pushLog(state, 'ical', roomId),
      }
    }
    case 'SET_TABLE_STATUS': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      return {
        ...state,
        tables: (state.tables || []).map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)),
      }
    }
    case 'OPEN_TABLE': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const table = (state.tables || []).find((t) => t.id === action.id)
      if (!table) return state
      const covers = Math.max(1, Number(action.covers) || 1)
      const service = action.service || guessService()
      const ticket = {
        id: uid('tk'),
        tableId: table.id,
        tableNo: table.number,
        date: state.today,
        service,
        covers,
        lines: [],
        payments: [],
        status: 'open',
        userId: state.user?.id || '',
        userName: state.user?.name || '',
        openedAt: Date.now(),
      }
      return {
        ...state,
        restaurantTickets: [...(state.restaurantTickets || []), ticket],
        tables: (state.tables || []).map((t) =>
          t.id === table.id ? { ...t, status: 'busy', covers, service, ticketId: ticket.id } : t,
        ),
        audit: pushLog(state, 'restaurant', `table ${table.number}`),
      }
    }
    case 'ADD_TICKET_LINE': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      return {
        ...state,
        restaurantTickets: (state.restaurantTickets || []).map((tk) =>
          tk.id === action.id
            ? { ...tk, lines: [...(tk.lines || []), { id: uid('tl'), qty: 1, amount: 0, desc: '', ...action.line }] }
            : tk,
        ),
      }
    }
    case 'PAY_TICKET': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const pay = {
        id: uid('pay'),
        date: state.today,
        method: 'cash',
        amount: 0,
        ...action.payment,
      }
      return {
        ...state,
        restaurantTickets: (state.restaurantTickets || []).map((tk) => {
          if (tk.id !== action.id) return tk
          const payments = [...(tk.payments || []), pay]
          const paid = payments.reduce((s, p) => s + Number(p.amount || 0), 0)
          const gross = ticketGross(tk)
          return { ...tk, payments, status: paid >= gross && gross > 0 ? 'closed' : tk.status }
        }),
        audit: pushLog(state, 'payment', `resto ${pay.amount}`),
      }
    }
    case 'CHARGE_TICKET_ROOM': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const tk = (state.restaurantTickets || []).find((x) => x.id === action.id)
      const res = (state.reservations || []).find((r) => r.id === action.resId)
      if (!tk || !res) return state
      const gross = ticketGross(tk)
      if (!gross) return state
      const charge = {
        id: uid('ch'),
        date: state.today,
        qty: 1,
        amount: gross,
        desc: action.desc || `Restaurant T${tk.tableNo}`,
        group: 'fb',
      }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === res.id ? { ...r, charges: [...(r.charges || []), charge] } : r,
        ),
        restaurantTickets: (state.restaurantTickets || []).map((x) =>
          x.id === tk.id ? { ...x, status: 'room', resId: res.id, closedAt: Date.now() } : x,
        ),
        tables: (state.tables || []).map((t) =>
          t.ticketId === tk.id ? { ...t, status: 'dirty', covers: 0, ticketId: '', service: '' } : t,
        ),
        audit: pushLog(state, 'charge', `resto chambre ${res.id}`),
      }
    }
    case 'CLOSE_TABLE': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const table = (state.tables || []).find((t) => t.id === action.id)
      if (!table) return state
      const nextStatus = action.status || (table.status === 'dirty' ? 'free' : 'dirty')
      return {
        ...state,
        tables: (state.tables || []).map((t) =>
          t.id === table.id
            ? { ...t, status: nextStatus, covers: nextStatus === 'free' ? 0 : t.covers, ticketId: nextStatus === 'free' || nextStatus === 'dirty' ? '' : t.ticketId, service: nextStatus === 'free' ? '' : t.service }
            : t,
        ),
        restaurantTickets: (state.restaurantTickets || []).map((tk) =>
          tk.id === table.ticketId && tk.status === 'open'
            ? { ...tk, status: ticketGross(tk) <= ticketPaid(tk) ? 'closed' : tk.status, closedAt: Date.now() }
            : tk,
        ),
      }
    }
    case 'HYDRATE_DISK': {
      const d = action.data
      if (!d?.settings?.setupComplete || !(d.rooms || []).length) return state
      const users = mergeUsers(d.users || state.users || [])
      const maintenanceRequests = normalizeMaintenanceRequests(d.maintenanceRequests)
      const rooms = applyMaintenanceBlocks(maintenanceRequests, d.rooms)
      const housekeepingTasks = normalizeHousekeepingTasks(d.housekeepingTasks, rooms, state.today)
      const user = (state.user && users.find((u) => u.id === state.user.id))
        || users.find((u) => u.username === 'admin')
        || state.user
      return {
        ...state,
        ...d,
        maintenanceRequests,
        rooms,
        housekeepingTasks,
        settings: {
          ...(d.settings || {}),
          syncMode: state.settings?.syncMode || d.settings?.syncMode || '',
          syncHost: state.settings?.syncHost || d.settings?.syncHost || '',
          syncCode: state.settings?.syncCode || d.settings?.syncCode || '',
        },
        users,
        lang: state.lang,
        theme: state.theme,
        ui: state.ui,
        user,
        page: state.page,
        history: state.history || [],
        toast: null,
        today: todayISO(),
        diskPath: state.diskPath,
        diskOk: true,
        space: state.space,
        spacePages: state.spacePages || {},
        tables: syncTables(d.tables || state.tables, (d.settings || state.settings)?.tableCount || 12),
        restaurantTickets: Array.isArray(d.restaurantTickets) ? d.restaurantTickets : (state.restaurantTickets || []),
        cashOpenings: d.cashOpenings && typeof d.cashOpenings === 'object' ? d.cashOpenings : (state.cashOpenings || {}),
      }
    }
    default:
      return state
  }
}

function snapshotHotel(state, force = false) {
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
      if (!fromDisk) {
        const payload = hotelPayload(state)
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
    const raw = JSON.stringify(hotelPayload(state))
    if (raw === prevPayload.current) return
    prevPayload.current = raw
    if (hasDisk() && diskReady.current && state.settings?.setupComplete) {
      clearTimeout(diskTimer.current)
      diskTimer.current = setTimeout(() => { saveDisk(hotelPayload(state)) }, 400)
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
      syncTimer.current = setTimeout(() => {
        syncPush(state.settings.syncHost, state.settings.syncCode, hotelPayload(state))
      }, 700)
    }
    if (state.settings?.autoBackup === false || !state.settings?.setupComplete) return
    clearTimeout(snapTimer.current)
    snapTimer.current = setTimeout(() => {
      const snap = snapshotHotel(state)
      if (snap?.at) dispatch({ type: 'SET_BACKUP_META', lastBackupAt: snap.at })
    }, 2500)
  }, [state])

  useEffect(() => {
    if (state.settings?.setupComplete && state.rooms?.length) {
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
    if (state.settings?.syncMode === 'hub' && state.settings?.syncCode) {
      syncStartHub(state.settings.syncCode)
    } else {
      syncStopHub()
    }
    return undefined
  }, [state.settings?.syncMode, state.settings?.syncCode])

  useEffect(() => {
    if (!hasSync()) return undefined
    if (state.settings?.syncMode !== 'client' || !state.settings?.syncHost || !state.settings?.syncCode) return undefined
    let stop = false
    const tick = async () => {
      const r = await syncPull(state.settings.syncHost, state.settings.syncCode)
      if (stop || !r?.ok || !r.text) return
      try {
        const data = JSON.parse(r.text)
        const raw = JSON.stringify(data)
        if (raw === prevPayload.current) return
        if (!data?.settings?.setupComplete || !(data.rooms || []).length) return
        pushing.current = true
        dispatch({ type: 'HYDRATE_DISK', data })
        setTimeout(() => { pushing.current = false }, 1200)
      } catch { /* ignore */ }
    }
    tick()
    const id = setInterval(tick, 3000)
    return () => { stop = true; clearInterval(id) }
  }, [state.settings?.syncMode, state.settings?.syncHost, state.settings?.syncCode])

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
      toast: (msg) => dispatch({ type: 'TOAST', msg }),
      setLang: (lang) => dispatch({ type: 'SET_LANG', lang }),
      setTheme: (theme) => dispatch({ type: 'SET_THEME', theme }),
      setUi: (ui) => dispatch({ type: 'SET_UI', ui }),
      setPage: (page) => dispatch({ type: 'SET_PAGE', page }),
      setSpace: (space) => dispatch({ type: 'SET_SPACE', space }),
      goBack: () => dispatch({ type: 'SET_PAGE', back: true }),
      login: (username, password) => dispatch({ type: 'LOGIN', username, password }),
      enterApp: () => dispatch({ type: 'ENTER' }),
      logout: () => dispatch({ type: 'LOGOUT' }),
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
      reopenDay: (id) => dispatch({ type: 'REOPEN_DAY', id }),
      checkIn: (id, extra = {}) => {
        if (!can(state.user?.role, 'checkInOut')) return { ok: false, error: 'noAccess' }
        const res = state.reservations.find((r) => r.id === id)
        if (!res) return { ok: false, error: 'reservationMissing' }
        if (state.rooms.find((room) => room.id === res.roomId)?.condition === 'ooo') {
          return {
            ok: false,
            error: hasActiveMaintenanceBlocker(state.maintenanceRequests, res.roomId)
              ? 'maintenanceCheckInBlocked'
              : 'roomOutOfService',
          }
        }
        dispatch({ type: 'CHECKIN', id, ...extra })
        return { ok: true }
      },
      checkOut: (id) => dispatch({ type: 'CHECKOUT', id }),
      addCharge: (id, charge) => dispatch({ type: 'ADD_CHARGE', id, charge }),
      addPayment: (id, payment) => dispatch({ type: 'ADD_PAYMENT', id, payment }),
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
      guestById: (id) => state.guests.find((g) => g.id === id),
      roomById: (id) => state.rooms.find((r) => r.id === id),
      typeById: (id) => state.roomTypes.find((t) => t.id === id),
      resById: (id) => state.reservations.find((r) => r.id === id),
    }
  }, [state])

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>
}

export function useStore() {
  return useContext(StoreContext)
}
