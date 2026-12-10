import { buildSeed, mergeServices, mergeUsers } from './seed.js'
import { can, canPage, canSpace, homePage, homeSpace, pageSpaces } from './roles.js'
import { syncTables, guessService, ticketGross, ticketPaid } from './tables.js'
import {
  todayISO,
  uid,
  isRoomFree,
  isGuestRoom,
  isValidISODate,
  ACTIVE_STATUSES,
  isDayClosed,
  cashReport,
  suggestedRate,
  safeLogoUrl,
} from './utils.js'
import { applySaveHotel } from './settingsSave.js'
import { normalizeColorTheme } from './colorThemes.js'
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
import { makeSyncCode } from './sync.js'
import {
  appendTimeline,
  buildTrainingSeed,
  formatSequentialInvoiceNo,
  mergeResolvedConflicts,
  normalizeCompanies,
  normalizeComplaints,
} from './compliance.js'
import { canEditNoteScope } from './p1p2Features.js'
import { normalizeRatePeriods } from './p3Accelerators.js'
import { normalizeBillingSplit } from './phase1Compliance.js'
import {
  computeInventoryAudit,
  computeStockDeductionsForTicket,
  computeTpeDaySummary,
  computeWeightedAvgCost,
  normalizeComplianceDocs,
  normalizeRecipes,
  normalizeStockItems,
  normalizeStockMoves,
  normalizeTpeReconciliations,
  STOCK_UNITS,
} from './phase2Operations.js'
import {
  generateSatimOrderNumber,
  normalizeChannelRules,
  normalizeSatimOrders,
  normalizeShiftChecklists,
  normalizeStaffOnboarding,
  normalizeStopSells,
  sanitizeSatimConfig,
} from './phase3Commercial.js'

export const LOGGED_OUT_SENTINEL = '__logged_out__'

const BILLING_ONLY_RES_PATCH_KEYS = new Set([
  'discountPercent',
  'discountAmount',
  'discountReason',
  'noVat',
  'noStayTax',
  'billingSplit',
])

const HOUSEKEEPING_ROOM_KEYS = new Set(['id', 'condition', 'notes'])

function isPlainObject(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v))
}

function cleanPlainObject(raw) {
  if (!isPlainObject(raw)) return {}
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
    out[k] = v
  }
  return out
}

function finitePositive(v) {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

function finiteNonNegative(v) {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function sanitizeHotelData(raw, fallbackToday = todayISO()) {
  if (!isPlainObject(raw)) return null
  if (!isPlainObject(raw.settings) || !Array.isArray(raw.rooms)) return null
  const settings = cleanPlainObject(raw.settings)
  if (settings.logo) {
    settings.logo = safeLogoUrl(settings.logo)
  }
  settings.colorTheme = normalizeColorTheme(settings.colorTheme)
  const maintenanceRequests = normalizeMaintenanceRequests(raw.maintenanceRequests)
  const rooms = applyMaintenanceBlocks(maintenanceRequests, raw.rooms.filter(isPlainObject))
  const housekeepingTasks = normalizeHousekeepingTasks(raw.housekeepingTasks, rooms, fallbackToday)
  const cashOpenings = {}
  for (const [k, v] of Object.entries(cleanPlainObject(raw.cashOpenings))) {
    if (isValidISODate(k) && Number.isFinite(Number(v))) cashOpenings[k] = Number(v)
  }
  const ratePeriods = normalizeRatePeriods(raw.ratePeriods || settings.ratePeriods)
  settings.ratePeriods = ratePeriods
  settings.satim = sanitizeSatimConfig(settings.satim)
  return {
    settings,
    roomTypes: Array.isArray(raw.roomTypes) ? raw.roomTypes.filter(isPlainObject) : [],
    rooms,
    services: mergeServices(Array.isArray(raw.services) ? raw.services.filter(isPlainObject) : []),
    guests: Array.isArray(raw.guests) ? raw.guests.filter(isPlainObject) : [],
    reservations: Array.isArray(raw.reservations) ? raw.reservations.filter(isPlainObject) : [],
    users: mergeUsers(Array.isArray(raw.users) ? raw.users.filter(isPlainObject) : []),
    cashMoves: Array.isArray(raw.cashMoves) ? raw.cashMoves.filter(isPlainObject) : [],
    audit: Array.isArray(raw.audit) ? raw.audit.filter(isPlainObject).slice(0, 150) : [],
    dayCloses: Array.isArray(raw.dayCloses) ? raw.dayCloses.filter(isPlainObject) : [],
    groups: Array.isArray(raw.groups) ? raw.groups.filter(isPlainObject) : [],
    handovers: Array.isArray(raw.handovers) ? raw.handovers.filter(isPlainObject).slice(0, 80) : [],
    lostItems: Array.isArray(raw.lostItems) ? raw.lostItems.filter(isPlainObject).slice(0, 200) : [],
    tables: syncTables(Array.isArray(raw.tables) ? raw.tables.filter(isPlainObject) : [], settings.tableCount || 12),
    restaurantTickets: Array.isArray(raw.restaurantTickets) ? raw.restaurantTickets.filter(isPlainObject) : [],
    cashOpenings,
    housekeepingTasks,
    maintenanceRequests,
    complaints: normalizeComplaints(raw.complaints),
    companies: normalizeCompanies(raw.companies),
    tourismExports: Array.isArray(raw.tourismExports) ? raw.tourismExports.filter(isPlainObject).slice(0, 120) : [],
    ratePeriods,
    otaSyncLog: Array.isArray(raw.otaSyncLog) ? raw.otaSyncLog.filter(isPlainObject).slice(0, 60) : [],
    otaConflicts: Array.isArray(raw.otaConflicts) ? raw.otaConflicts.filter(isPlainObject).slice(0, 120) : [],
    dismissedNotifs: Array.isArray(raw.dismissedNotifs) ? raw.dismissedNotifs.filter((x) => typeof x === 'string').slice(0, 200) : [],
    complianceDocs: normalizeComplianceDocs(raw.complianceDocs),
    stockItems: normalizeStockItems(raw.stockItems),
    recipes: normalizeRecipes(raw.recipes),
    stockMoves: normalizeStockMoves(raw.stockMoves),
    tpeReconciliations: normalizeTpeReconciliations(raw.tpeReconciliations),
    channelRules: normalizeChannelRules(raw.channelRules),
    stopSells: normalizeStopSells(raw.stopSells),
    satimOrders: normalizeSatimOrders(raw.satimOrders),
    staffOnboarding: normalizeStaffOnboarding(raw.staffOnboarding),
    shiftChecklists: normalizeShiftChecklists(raw.shiftChecklists),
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

function isPublicBookingContext(opts) {
  if (typeof opts?.isPublicBook === 'boolean') return opts.isPublicBook
  return typeof location !== 'undefined' && String(location.hash || '').startsWith('#/reserver')
}

export function hotelReducer(state, action, opts = {}) {
  const applyThemeFn = opts.applyTheme || ((t) => (t === 'dark' ? 'dark' : 'light'))
  const applyUiFn = opts.applyUi || ((u) => (u === 'md' || u === 'lg' ? u : 'xl'))

  switch (action.type) {
    case 'TOAST':
      return { ...state, toast: action.msg }
    case 'SET_TODAY': {
      const nextToday = isValidISODate(action.today) ? action.today : todayISO()
      if (nextToday === state.today) return state
      return { ...state, today: nextToday }
    }
    case 'SET_LANG':
      return { ...state, lang: action.lang }
    case 'SET_THEME': {
      const theme = applyThemeFn(action.theme, state.settings?.colorTheme)
      return { ...state, theme }
    }
    case 'SET_UI': {
      const ui = applyUiFn(action.ui)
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
      const user = (state.users || []).find(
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
      const publicBook = isPublicBookingContext(opts)
      const exists = Boolean(action.guest?.id && (state.guests || []).some((g) => g.id === action.guest.id))
      if (!can(state.user?.role, 'editStay')) {
        if (!publicBook || exists) return deny(state)
      }
      const guest = { ...action.guest, id: action.guest?.id || uid('g') }
      return {
        ...state,
        guests: exists ? state.guests.map((g) => (g.id === guest.id ? guest : g)) : [...(state.guests || []), guest],
      }
    }
    case 'DELETE_GUEST': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      return { ...state, guests: (state.guests || []).filter((g) => g.id !== action.id) }
    }
    case 'UPSERT_RESERVATION': {
      const publicBook = isPublicBookingContext(opts)
      if (!can(state.user?.role, 'editStay') && !publicBook) return deny(state)
      const res = { ...action.res, id: action.res?.id || uid('res') }
      if (!isValidISODate(res.checkIn) || !isValidISODate(res.checkOut) || res.checkOut <= res.checkIn) {
        return { ...state, toast: 'dateOrder' }
      }
      if (!res.charges) res.charges = []
      if (!res.payments) res.payments = []
      const prev = (state.reservations || []).find((r) => r.id === res.id)
      if (publicBook && !can(state.user?.role, 'editStay') && prev) return deny(state)
      const nextStatus = res.status || prev?.status || 'confirmed'
      const stayChanged = !prev
        || prev.roomId !== res.roomId
        || prev.checkIn !== res.checkIn
        || prev.checkOut !== res.checkOut
      const becomesActive = prev && !ACTIVE_STATUSES.includes(prev.status) && ACTIVE_STATUSES.includes(nextStatus)
      const targetRoom = (state.rooms || []).find((rm) => rm.id === res.roomId)
      if (targetRoom?.condition === 'ooo' && (stayChanged || becomesActive)) {
        return { ...state, toast: 'roomOutOfService' }
      }
      if (ACTIVE_STATUSES.includes(nextStatus) && res.roomId) {
        if (!isRoomFree(state.reservations || [], res.roomId, res.checkIn, res.checkOut, res.id)) {
          return { ...state, toast: 'roomTaken' }
        }
      }
      if (res.idempotencyKey && !prev) {
        const dup = (state.reservations || []).find((r) => r.idempotencyKey === res.idempotencyKey)
        if (dup) return state
      }
      let rooms = state.rooms
      let housekeepingTasks = state.housekeepingTasks || []
      const actor = state.user?.name || ''
      let timeline = Array.isArray(res.timeline) ? res.timeline : (prev?.timeline || [])
      if (!prev) {
        timeline = appendTimeline(timeline, {
          type: 'created',
          detail: res.delayedEntry?.reason
            ? `Saisie différée · ${res.delayedEntry.reason}`
            : (targetRoom?.number ? `Ch. ${targetRoom.number}` : ''),
          by: actor,
        })
      } else {
        if (prev.checkIn !== res.checkIn || prev.checkOut !== res.checkOut) {
          timeline = appendTimeline(timeline, {
            type: 'dates_changed',
            detail: `${prev.checkIn}→${prev.checkOut} ⇒ ${res.checkIn}→${res.checkOut}`,
            by: actor,
          })
        }
        if (prev.status !== nextStatus) {
          timeline = appendTimeline(timeline, {
            type: 'status',
            detail: `${prev.status} → ${nextStatus}`,
            by: actor,
          })
        }
      }
      if (prev && prev.roomId && res.roomId && prev.roomId !== res.roomId) {
        const fromNo = state.rooms.find((rm) => rm.id === prev.roomId)?.number || prev.roomId
        const toNo = targetRoom?.number || res.roomId
        res.roomMoves = [...(prev.roomMoves || []), { at: Date.now(), from: prev.roomId, to: res.roomId }]
        timeline = appendTimeline(timeline, {
          type: 'room_transfer',
          detail: `${fromNo} → ${toNo}`,
          by: actor,
        })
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
      res.timeline = timeline
      res.updatedAt = Date.now()
      if (nextStatus === 'checked_in' && !res.checkedInAt && !prev?.checkedInAt) {
        res.checkedInAt = Date.now()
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
      const toRoom = state.rooms.find((rm) => rm.id === toId)
      return {
        ...state,
        reservations: state.reservations.map((r) => (r.id === action.id
          ? {
            ...r,
            roomId: toId,
            rate: action.rate != null ? action.rate : r.rate,
            roomMoves: [...(r.roomMoves || []), { at: Date.now(), from: fromId, to: toId }],
            timeline: appendTimeline(r.timeline, {
              type: 'room_transfer',
              detail: `${oldRoom?.number || fromId} → ${toRoom?.number || toId}`,
              by: state.user?.name || '',
            }),
            updatedAt: Date.now(),
          }
          : r)),
        rooms: dirtyOld
          ? state.rooms.map((rm) => (rm.id === fromId ? { ...rm, condition: oldRoomBlocked ? 'ooo' : 'dirty' } : rm))
          : state.rooms,
        housekeepingTasks,
        audit: pushLog(state, 'move', `${oldRoom?.number || fromId} → ${toRoom?.number || toId}`),
      }
    }
    case 'PATCH_RESERVATION': {
      const patch = cleanPlainObject(action.patch)
      const patchKeys = Object.keys(patch)
      if (!patchKeys.length) return state
      const billingOnly = patchKeys.every((k) => BILLING_ONLY_RES_PATCH_KEYS.has(k))
      if (!can(state.user?.role, 'editStay') && !(billingOnly && can(state.user?.role, 'billing'))) {
        return deny(state)
      }
      const current = (state.reservations || []).find((r) => r.id === action.id)
      if (!current) return state
      const targetRoomId = patch.roomId || current.roomId
      const nextCheckIn = patch.checkIn || current.checkIn
      const nextCheckOut = patch.checkOut || current.checkOut
      const nextStatus = patch.status || current.status
      if ((patch.checkIn != null || patch.checkOut != null)
        && (!isValidISODate(nextCheckIn) || !isValidISODate(nextCheckOut) || nextCheckOut <= nextCheckIn)) {
        return { ...state, toast: 'dateOrder' }
      }
      const targetRoom = state.rooms.find((room) => room.id === targetRoomId)
      const stayChanged = (patch.roomId != null && patch.roomId !== current.roomId)
        || (patch.checkIn != null && patch.checkIn !== current.checkIn)
        || (patch.checkOut != null && patch.checkOut !== current.checkOut)
      const becomesActive = !ACTIVE_STATUSES.includes(current.status) && ACTIVE_STATUSES.includes(nextStatus)
      if (targetRoom?.condition === 'ooo' && (stayChanged || becomesActive)) {
        return { ...state, toast: 'roomOutOfService' }
      }
      if ((stayChanged || becomesActive) && ACTIVE_STATUSES.includes(nextStatus) && targetRoomId) {
        if (!isRoomFree(state.reservations, targetRoomId, nextCheckIn, nextCheckOut, current.id)) {
          return { ...state, toast: 'roomTaken' }
        }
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
      if (!ACTIVE_STATUSES.includes(res.status) && ACTIVE_STATUSES.includes(status)) {
        if (state.rooms.find((room) => room.id === res.roomId)?.condition === 'ooo') {
          return { ...state, toast: 'roomOutOfService' }
        }
        if (res.roomId && !isRoomFree(state.reservations, res.roomId, res.checkIn, res.checkOut, res.id)) {
          return { ...state, toast: 'roomTaken' }
        }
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
    case 'DELETE_RESERVATION': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const target = (state.reservations || []).find((r) => r.id === action.id)
      if (!target) return state
      if (target.status === 'checked_in') return deny(state)
      if ((target.payments || []).some((p) => isDayClosed(state, p.date))) {
        return { ...state, toast: 'dayClosed' }
      }
      return {
        ...state,
        reservations: state.reservations.filter((r) => r.id !== action.id),
        audit: pushLog(state, 'delete_reservation', action.id),
      }
    }
    case 'CHECKIN': {
      if (!can(state.user?.role, 'checkInOut')) return deny(state)
      const res = state.reservations.find((r) => r.id === action.id)
      if (!res) return state
      if (res.status !== 'option' && res.status !== 'confirmed') return state
      if (state.rooms.find((room) => room.id === res.roomId)?.condition === 'ooo') {
        return {
          ...state,
          toast: hasActiveMaintenanceBlocker(state.maintenanceRequests, res.roomId)
            ? 'maintenanceCheckInBlocked'
            : 'roomOutOfService',
        }
      }
      const alreadyOccupied = state.reservations.some(
        (r) => r.id !== res.id && r.roomId === res.roomId && r.status === 'checked_in',
      )
      if (alreadyOccupied) return { ...state, toast: 'roomTaken' }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              status: 'checked_in',
              checkedInAt: Date.now(),
              checkInTime: action.time || r.checkInTime || state.settings?.checkInTime || '14:00',
              timeline: appendTimeline(r.timeline, { type: 'checkin', detail: action.time || state.settings?.checkInTime || '', by: state.user?.name || '' }),
              updatedAt: Date.now(),
            }
            : r,
        ),
        audit: pushLog(state, 'checkin', action.id),
      }
    }
    case 'CHECKOUT': {
      if (!can(state.user?.role, 'checkInOut')) return deny(state)
      const res = state.reservations.find((r) => r.id === action.id)
      if (!res || res.status !== 'checked_in') return state
      const room = state.rooms.find((rm) => rm.id === res.roomId)
      const maintenanceBlocked = hasActiveMaintenanceBlocker(state.maintenanceRequests, res.roomId)
      const nextCondition = maintenanceBlocked ? 'ooo' : 'dirty'
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              status: 'checked_out',
              checkedOutAt: state.today,
              timeline: appendTimeline(r.timeline, { type: 'checkout', detail: state.today, by: state.user?.name || '' }),
              updatedAt: Date.now(),
            }
            : r,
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
      const amt = finiteNonNegative(action.charge?.amount)
      const qty = finitePositive(action.charge?.qty ?? 1)
      if (amt === null || qty === null) return state
      const rawVat = action.charge?.vatRate
      const hasVat = rawVat !== undefined && rawVat !== null && rawVat !== '' && Number.isFinite(Number(rawVat))
      const vatRate = hasVat ? Math.max(0, Math.min(100, Number(rawVat))) : undefined
      const billTo = action.charge?.billTo === 'company' ? 'company' : 'guest'
      const nextCharge = {
        id: uid('ch'),
        date: state.today,
        ...action.charge,
        amount: amt,
        qty,
        billTo,
      }
      if (vatRate !== undefined) nextCharge.vatRate = vatRate
      else delete nextCharge.vatRate
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              charges: [...(r.charges || []), nextCharge],
              updatedAt: Date.now(),
            }
            : r,
        ),
        audit: pushLog(state, 'charge', action.charge?.desc || ''),
      }
    }
    case 'PATCH_CHARGE': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      const patch = cleanPlainObject(action.patch)
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              charges: (r.charges || []).map((c) => {
                if (c.id !== action.chargeId) return c
                const updated = { ...c }
                if (patch.billTo === 'company' || patch.billTo === 'guest') {
                  updated.billTo = patch.billTo
                }
                if (patch.vatRate !== undefined) {
                  if (patch.vatRate === '' || patch.vatRate === null) {
                    delete updated.vatRate
                  } else if (Number.isFinite(Number(patch.vatRate))) {
                    updated.vatRate = Math.max(0, Math.min(100, Number(patch.vatRate)))
                  }
                }
                return updated
              }),
              updatedAt: Date.now(),
            }
            : r,
        ),
      }
    }
    case 'SET_BILLING_SPLIT': {
      if (!can(state.user?.role, 'billing') && !can(state.user?.role, 'editStay')) return deny(state)
      const nextSplit = normalizeBillingSplit(action.split)
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? { ...r, billingSplit: nextSplit, updatedAt: Date.now() }
            : r,
        ),
        audit: pushLog(state, 'billing_split', `${action.id} · ${nextSplit.enabled ? 'on' : 'off'}`),
      }
    }
    case 'ADD_PAYMENT': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      const amt = finitePositive(action.payment?.amount)
      if (amt === null) return state
      const payDate = action.payment?.date || state.today
      if (isDayClosed(state, payDate)) return { ...state, toast: 'dayClosed' }
      const targetRes = (state.reservations || []).find((r) => r.id === action.id)
      if (!targetRes) return state
      if (action.payment?.idempotencyKey && (targetRes.payments || []).some((p) => p.idempotencyKey === action.payment.idempotencyKey)) {
        return state
      }
      const payMethod = String(action.payment?.method || 'cash').toLowerCase()
      const payRef = String(action.payment?.ref || '').trim()
      if ((payMethod === 'cheque' || payMethod === 'transfer') && !payRef) {
        return { ...state, toast: 'payRefRequired' }
      }
      const payObj = {
        id: uid('pay'),
        date: state.today,
        method: 'cash',
        by: state.user?.name || '',
        at: Date.now(),
        ...action.payment,
        ref: payRef,
        amount: amt,
      }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              payments: [...(r.payments || []), payObj],
              timeline: appendTimeline(r.timeline, {
                type: 'payment',
                detail: `${amt} DA (${payObj.method})${payObj.delayedEntry?.reason ? ` · Saisie différée` : ''}`,
                by: state.user?.name || '',
              }),
              updatedAt: Date.now(),
            }
            : r,
        ),
        audit: pushLog(state, 'payment', String(amt)),
      }
    }
    case 'REVERSE_PAYMENT': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      const reason = String(action.reason || '').trim()
      if (!reason) return state
      if (isDayClosed(state, state.today)) return { ...state, toast: 'dayClosed' }
      const res = (state.reservations || []).find((r) => r.id === action.id)
      if (!res) return state
      const orig = (res.payments || []).find((p) => p.id === action.paymentId)
      if (!orig || Number(orig.amount) <= 0) return state
      if ((res.payments || []).some((p) => p.reversedPaymentId === orig.id)) {
        return { ...state, toast: 'reverseAlready' }
      }
      const rev = {
        id: uid('rev'),
        date: state.today,
        method: orig.method || 'cash',
        amount: -Math.abs(Number(orig.amount)),
        ref: orig.ref || '',
        note: reason,
        reason,
        reversedPaymentId: orig.id,
        by: state.user?.name || '',
        at: Date.now(),
      }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              payments: [...(r.payments || []), rev],
              timeline: appendTimeline(r.timeline, {
                type: 'reversal',
                detail: `-${Math.abs(Number(orig.amount))} DA · ${reason}`,
                by: state.user?.name || '',
              }),
              updatedAt: Date.now(),
            }
            : r,
        ),
        toast: 'reverseDone',
        audit: pushLog(state, 'reverse_payment', `${action.id} · -${Math.abs(Number(orig.amount))} · ${reason.slice(0, 40)}`),
      }
    }
    case 'ISSUE_INVOICE': {
      if (!can(state.user?.role, 'billing') && !can(state.user?.role, 'editStay')) return deny(state)
      const res = (state.reservations || []).find((r) => r.id === action.id)
      if (!res) return state
      const year = (state.today || todayISO()).slice(0, 4)
      let nextSeq = Number(state.settings?.invoiceSeq) || 0
      let invoiceNo = res.invoiceNo || ''
      if (!invoiceNo) {
        nextSeq += 1
        invoiceNo = formatSequentialInvoiceNo(nextSeq, state.settings, year)
      }
      const nextCount = Number(res.invoicePrintCount || 0) + 1
      return {
        ...state,
        settings: nextSeq !== (Number(state.settings?.invoiceSeq) || 0)
          ? { ...state.settings, invoiceSeq: nextSeq }
          : state.settings,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              invoiceNo,
              invoiceIssuedAt: r.invoiceIssuedAt || Date.now(),
              invoicePrintCount: nextCount,
              timeline: appendTimeline(r.timeline, {
                type: 'invoice_issued',
                detail: `${invoiceNo}${nextCount > 1 ? ` (COPIE #${nextCount})` : ' (ORIGINAL)'}`,
                by: state.user?.name || '',
              }),
              updatedAt: Date.now(),
            }
            : r,
        ),
        audit: pushLog(state, 'invoice', `${invoiceNo}${nextCount > 1 ? ` · COPIE #${nextCount}` : ''}`),
      }
    }
    case 'ISSUE_SPLIT_INVOICE': {
      if (!can(state.user?.role, 'billing') && !can(state.user?.role, 'editStay')) return deny(state)
      const res = (state.reservations || []).find((r) => r.id === action.id)
      if (!res) return state
      const target = action.target === 'company' ? 'company' : 'guest'
      const year = (state.today || todayISO()).slice(0, 4)
      let nextSeq = Number(state.settings?.invoiceSeq) || 0
      const noKey = target === 'company' ? 'companyInvoiceNo' : 'guestInvoiceNo'
      const countKey = target === 'company' ? 'companyInvoicePrintCount' : 'guestInvoicePrintCount'
      const issuedAtKey = target === 'company' ? 'companyInvoiceIssuedAt' : 'guestInvoiceIssuedAt'
      let invNo = res[noKey] || ''
      if (!invNo) {
        nextSeq += 1
        invNo = formatSequentialInvoiceNo(nextSeq, state.settings, year)
      }
      const nextCount = Number(res[countKey] || 0) + 1
      const tag = target === 'company' ? 'SOCIÉTÉ' : 'CLIENT'
      return {
        ...state,
        settings: nextSeq !== (Number(state.settings?.invoiceSeq) || 0)
          ? { ...state.settings, invoiceSeq: nextSeq }
          : state.settings,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              [noKey]: invNo,
              [issuedAtKey]: r[issuedAtKey] || Date.now(),
              [countKey]: nextCount,
              timeline: appendTimeline(r.timeline, {
                type: 'invoice_issued',
                detail: `${invNo} (${tag}${nextCount > 1 ? ` · COPIE #${nextCount}` : ' · ORIGINAL'})`,
                by: state.user?.name || '',
              }),
              updatedAt: Date.now(),
            }
            : r,
        ),
        audit: pushLog(state, 'invoice', `${invNo} (${tag})${nextCount > 1 ? ` · COPIE #${nextCount}` : ''}`),
      }
    }
    case 'MARK_FOREIGN_DECLARED': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'checkInOut')) return deny(state)
      const res = (state.reservations || []).find((r) => r.id === action.id)
      if (!res) return state
      const channel = ['police', 'gendarmerie', 'commune'].includes(action.channel) ? action.channel : 'police'
      const ref = String(action.ref || '').trim()
      const decl = {
        declaredAt: Date.now(),
        channel,
        ref,
        by: state.user?.name || '',
      }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              foreignDeclaration: decl,
              timeline: appendTimeline(r.timeline, {
                type: 'foreign_declared',
                detail: `${channel}${ref ? ` · ${ref}` : ''}`,
                by: state.user?.name || '',
              }),
              updatedAt: Date.now(),
            }
            : r,
        ),
        toast: 'foreignSaved',
        audit: pushLog(state, 'foreign_declared', `${action.id} · ${channel}${ref ? ` · ${ref}` : ''}`),
      }
    }
    case 'LOG_TOURISM_EXPORT': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'seeCa')) return deny(state)
      const entry = {
        id: uid('texp'),
        at: Date.now(),
        from: action.from || state.today,
        to: action.to || state.today,
        ref: String(action.ref || '').trim(),
        channel: String(action.channel || 'Direction du Tourisme').trim(),
        arrivals: Number(action.arrivals) || 0,
        paxNights: Number(action.paxNights) || 0,
        by: state.user?.name || '',
      }
      return {
        ...state,
        tourismExports: [entry, ...(state.tourismExports || [])].slice(0, 120),
        toast: 'tourismDepositLogged',
        audit: pushLog(state, 'tourism_export', `${entry.from}→${entry.to}${entry.ref ? ` · ${entry.ref}` : ''}`),
      }
    }
    case 'ADD_COMPLAINT': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'checkInOut')) return deny(state)
      const description = String(action.description || '').trim()
      if (!description) return state
      const room = action.roomId ? (state.rooms || []).find((r) => r.id === action.roomId) : null
      const guest = action.guestId ? (state.guests || []).find((g) => g.id === action.guestId) : null
      const item = normalizeComplaints([{
        id: uid('cmp'),
        date: state.today,
        at: Date.now(),
        guestId: action.guestId || '',
        guestName: action.guestName || (guest ? `${guest.firstName || ''} ${guest.lastName || ''}`.trim() : ''),
        resId: action.resId || '',
        roomId: action.roomId || '',
        roomNumber: room?.number ? String(room.number) : (action.roomNumber || ''),
        category: action.category || 'other',
        department: action.department || 'reception',
        priority: action.priority || 'normal',
        description,
        status: 'open',
        actionTaken: '',
        responseDate: '',
        paperRegisterRef: String(action.paperRegisterRef || '').trim(),
        createdBy: state.user?.name || '',
      }])[0]
      if (!item) return state
      return {
        ...state,
        complaints: [item, ...(state.complaints || [])].slice(0, 300),
        toast: 'complaintSaved',
        audit: pushLog(state, 'complaint', `${item.roomNumber || '—'} · ${description.slice(0, 40)}`),
      }
    }
    case 'UPDATE_COMPLAINT': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'checkInOut') && !can(state.user?.role, 'settingsWrite')) {
        return deny(state)
      }
      const patch = cleanPlainObject(action.patch)
      return {
        ...state,
        complaints: (state.complaints || []).map((c) => {
          if (c.id !== action.id) return c
          const nextStatus = patch.status || c.status
          return {
            ...c,
            ...patch,
            status: nextStatus,
            ...(nextStatus === 'closed' && !c.closedAt ? {
              closedAt: Date.now(),
              closedBy: state.user?.name || '',
              responseDate: patch.responseDate || state.today,
            } : {}),
          }
        }),
        toast: 'complaintSaved',
        audit: pushLog(state, 'complaint', `${action.id} · ${patch.status || 'update'}`),
      }
    }
    case 'MERGE_GUESTS': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const { keepId, dropId } = action
      if (!keepId || !dropId || keepId === dropId) return state
      const keep = (state.guests || []).find((g) => g.id === keepId)
      const drop = (state.guests || []).find((g) => g.id === dropId)
      if (!keep || !drop) return state
      const mergedGuest = {
        ...drop,
        ...keep,
        firstName: keep.firstName || drop.firstName || '',
        lastName: keep.lastName || drop.lastName || '',
        phone: keep.phone || drop.phone || '',
        email: keep.email || drop.email || '',
        idNumber: keep.idNumber || drop.idNumber || '',
        idType: keep.idNumber ? keep.idType : (drop.idType || keep.idType),
        nationality: keep.nationality || drop.nationality || '',
        city: keep.city || drop.city || '',
        notes: [keep.notes, drop.notes].filter(Boolean).join(' · '),
      }
      return {
        ...state,
        guests: (state.guests || [])
          .filter((g) => g.id !== dropId)
          .map((g) => (g.id === keepId ? mergedGuest : g)),
        reservations: (state.reservations || []).map((r) => (r.guestId === dropId ? { ...r, guestId: keepId, updatedAt: Date.now() } : r)),
        complaints: (state.complaints || []).map((c) => (c.guestId === dropId ? { ...c, guestId: keepId } : c)),
        toast: 'dupMergedOk',
        audit: pushLog(state, 'merge_guests', `${dropId} → ${keepId}`),
      }
    }
    case 'UPSERT_COMPANY': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'settingsWrite')) return deny(state)
      const normalized = normalizeCompanies([{ ...cleanPlainObject(action.company), id: action.company?.id || uid('cmp') }])[0]
      if (!normalized) return state
      const exists = (state.companies || []).some((c) => c.id === normalized.id)
      return {
        ...state,
        companies: exists
          ? (state.companies || []).map((c) => (c.id === normalized.id ? normalized : c))
          : [...(state.companies || []), normalized],
        toast: 'companySaved',
        audit: pushLog(state, 'company', normalized.name),
      }
    }
    case 'DELETE_COMPANY': {
      if (!can(state.user?.role, 'editStay') && !can(state.user?.role, 'settingsWrite')) return deny(state)
      return {
        ...state,
        companies: (state.companies || []).filter((c) => c.id !== action.id),
        reservations: (state.reservations || []).map((r) => (r.companyId === action.id ? { ...r, companyId: '' } : r)),
        groups: (state.groups || []).map((g) => (g.companyId === action.id ? { ...g, companyId: '' } : g)),
        audit: pushLog(state, 'company', `delete ${action.id}`),
      }
    }
    case 'ENTER_TRAINING': {
      const demo = buildTrainingSeed(state.today || todayISO())
      return {
        ...state,
        ...demo,
        trainingMode: true,
        user: demo.users.find((u) => u.username === 'admin') || state.user,
        page: 'front',
        space: 'reception',
        history: [],
        toast: 'trainingEntered',
      }
    }
    case 'EXIT_TRAINING': {
      const restored = action.liveData ? sanitizeHotelData(action.liveData, state.today) : null
      if (!restored) return { ...state, trainingMode: false, toast: 'trainingExited' }
      const user = (state.user && restored.users.find((u) => u.id === state.user.id))
        || restored.users.find((u) => u.username === 'admin')
        || restored.users[0]
        || null
      return {
        ...state,
        ...restored,
        trainingMode: false,
        user,
        page: homePage(user?.role),
        space: homeSpace(user?.role),
        history: [],
        toast: 'trainingExited',
      }
    }
    case 'SET_SYNC_CONFLICTS':
      return { ...state, syncConflicts: Array.isArray(action.conflicts) ? action.conflicts : [] }
    case 'RESOLVE_SYNC_CONFLICTS': {
      const merged = mergeResolvedConflicts(state, action.remoteData, action.resolutions || {})
      const clean = sanitizeHotelData(merged, state.today)
      if (!clean) return { ...state, syncConflicts: [] }
      return {
        ...state,
        ...clean,
        syncConflicts: [],
        lastSyncAt: Date.now(),
        toast: 'saved',
      }
    }
    case 'ENTER_RESTORE_SANDBOX': {
      if (!can(state.user?.role, 'reset')) return deny(state)
      const clean = sanitizeHotelData(action.data, state.today)
      if (!clean) return { ...state, toast: 'invalid' }
      const keptUser = (state.user && clean.users.find((u) => u.id === state.user.id))
        || clean.users.find((u) => u.username === 'admin')
        || state.user
      return {
        ...state,
        ...clean,
        restoreSandbox: true,
        trainingMode: false,
        user: keptUser,
        page: 'dashboard',
        history: [],
        toast: 'saved',
      }
    }
    case 'APPLY_RESTORE_SANDBOX': {
      if (!can(state.user?.role, 'reset')) return deny(state)
      if (!state.restoreSandbox) return state
      return {
        ...state,
        restoreSandbox: false,
        toast: 'imported',
        audit: pushLog(state, 'import', 'sandbox-promoted'),
      }
    }
    case 'EXIT_RESTORE_SANDBOX': {
      const restored = action.liveData ? sanitizeHotelData(action.liveData, state.today) : null
      if (!restored) return { ...state, restoreSandbox: false }
      const user = (state.user && restored.users.find((u) => u.id === state.user.id))
        || restored.users.find((u) => u.username === 'admin')
        || restored.users[0]
        || null
      return {
        ...state,
        ...restored,
        restoreSandbox: false,
        user,
        page: 'settings',
        history: [],
        toast: 'saved',
      }
    }
    case 'DISMISS_NOTIF': {
      const id = String(action.id || '').trim()
      if (!id) return state
      const prev = Array.isArray(state.dismissedNotifs) ? state.dismissedNotifs : []
      if (prev.includes(id)) return state
      return { ...state, dismissedNotifs: [id, ...prev].slice(0, 200) }
    }
    case 'ADD_SCOPED_NOTE': {
      const scope = ['ops', 'billing', 'management'].includes(action.scope) ? action.scope : 'ops'
      if (!canEditNoteScope(state.user?.role, scope)) return deny(state)
      const text = String(action.text || '').trim().slice(0, 500)
      if (!text) return state
      const note = {
        id: uid('note'),
        scope,
        text,
        at: Date.now(),
        by: state.user?.name || '',
        role: state.user?.role || '',
      }
      return {
        ...state,
        reservations: (state.reservations || []).map((r) =>
          r.id === action.resId
            ? {
                ...r,
                scopedNotes: [note, ...(Array.isArray(r.scopedNotes) ? r.scopedNotes : [])].slice(0, 60),
                timeline: appendTimeline(r.timeline, {
                  type: 'note',
                  by: state.user?.name || '',
                  detail: `[${scope}] ${text.slice(0, 60)}`,
                }),
              }
            : r,
        ),
        audit: pushLog(state, 'reservation', `note:${scope} ${action.resId}`),
      }
    }
    case 'UPSERT_RATE_PERIOD': {
      if (!['admin', 'manager'].includes(state.user?.role)) return deny(state)
      const incoming = {
        ...action.period,
        id: action.period?.id || uid('rp'),
        approvedBy: state.user?.name || '',
        approvedAt: Date.now(),
      }
      const nextRaw = [
        ...(state.ratePeriods || []).filter((p) => p.id !== incoming.id),
        incoming,
      ]
      const ratePeriods = normalizeRatePeriods(nextRaw)
      return {
        ...state,
        ratePeriods,
        settings: { ...state.settings, ratePeriods },
        audit: pushLog(state, 'settings', `rate-period ${incoming.name || incoming.from}`),
      }
    }
    case 'DELETE_RATE_PERIOD': {
      if (!['admin', 'manager'].includes(state.user?.role)) return deny(state)
      const ratePeriods = (state.ratePeriods || []).filter((p) => p.id !== action.id)
      return {
        ...state,
        ratePeriods,
        settings: { ...state.settings, ratePeriods },
        audit: pushLog(state, 'settings', `delete-rate-period ${action.id}`),
      }
    }
    case 'IMPORT_GUESTS_BATCH': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const incoming = Array.isArray(action.guests) ? action.guests : []
      if (!incoming.length) return state
      const added = incoming
        .filter((g) => g && (g.firstName || g.lastName))
        .slice(0, 500)
        .map((g) => ({
          id: uid('g'),
          firstName: String(g.firstName || '').slice(0, 80),
          lastName: String(g.lastName || g.firstName || '').slice(0, 80),
          phone: String(g.phone || '').slice(0, 40),
          email: String(g.email || '').slice(0, 120),
          nationality: String(g.nationality || '').slice(0, 60),
          idNumber: String(g.idNumber || '').slice(0, 60),
          city: String(g.city || '').slice(0, 60),
          notes: 'CSV import',
        }))
      return {
        ...state,
        guests: [...(state.guests || []), ...added],
        toast: 'imported',
        audit: pushLog(state, 'import', `guests:${added.length}`),
      }
    }
    case 'RESOLVE_OTA_CONFLICT': {
      if (!can(state.user?.role, 'editStay')) return deny(state)
      const resolution = String(action.resolution || 'keep_local').slice(0, 40)
      return {
        ...state,
        otaConflicts: (state.otaConflicts || []).map((c) =>
          c.id === action.id
            ? { ...c, status: 'resolved', resolution, resolvedAt: Date.now(), resolvedBy: state.user?.name || '' }
            : c,
        ),
        audit: pushLog(state, 'ical', `resolve:${action.id}:${resolution}`),
      }
    }
    case 'SET_CONN_META':
      return {
        ...state,
        pendingSyncCount: action.pendingSyncCount ?? state.pendingSyncCount,
        lastSyncAt: action.lastSyncAt ?? state.lastSyncAt,
        lastSyncDevice: action.lastSyncDevice ?? state.lastSyncDevice,
        hubOffline: action.hubOffline ?? state.hubOffline,
        hubDisk: action.hubDisk !== undefined ? action.hubDisk : state.hubDisk,
      }
    case 'REMOVE_CHARGE': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? { ...r, charges: (r.charges || []).filter((c) => c.id !== action.chargeId) }
            : r,
        ),
        audit: pushLog(state, 'remove_charge', action.chargeId || ''),
      }
    }
    case 'REMOVE_PAYMENT': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      const res = (state.reservations || []).find((r) => r.id === action.id)
      const targetPay = (res?.payments || []).find((p) => p.id === action.paymentId)
      if (!targetPay) return state
      if (isDayClosed(state, targetPay.date || state.today)) return { ...state, toast: 'dayClosed' }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? { ...r, payments: (r.payments || []).filter((p) => p.id !== action.paymentId) }
            : r,
        ),
        audit: pushLog(state, 'remove_payment', action.paymentId || ''),
      }
    }
    case 'PATCH_PAYMENT': {
      if (!can(state.user?.role, 'billing')) return deny(state)
      const res = (state.reservations || []).find((r) => r.id === action.id)
      const oldPay = (res?.payments || []).find((p) => p.id === action.paymentId)
      if (!oldPay) return state
      const patch = cleanPlainObject(action.patch)
      if (isDayClosed(state, oldPay.date || state.today)) return { ...state, toast: 'dayClosed' }
      if (patch.date && isDayClosed(state, patch.date)) return { ...state, toast: 'dayClosed' }
      if (Object.prototype.hasOwnProperty.call(patch, 'amount')) {
        const amt = finitePositive(patch.amount)
        if (amt === null) return state
        patch.amount = amt
      }
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === action.id
            ? {
              ...r,
              payments: (r.payments || []).map((p) =>
                p.id === action.paymentId ? { ...p, ...patch } : p,
              ),
            }
            : r,
        ),
      }
    }
    case 'SET_ROOMS': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      const rooms = applyMaintenanceBlocks(state.maintenanceRequests, action.rooms)
      return {
        ...state,
        rooms,
        housekeepingTasks: normalizeHousekeepingTasks(state.housekeepingTasks, rooms, state.today),
      }
    }
    case 'SET_ROOM': {
      const role = state.user?.role
      const isHousekeeping = role === 'housekeeping'
      if (!can(role, 'editStay') && !can(role, 'settingsWrite') && !isHousekeeping) return deny(state)
      const current = state.rooms.find((r) => r.id === action.room?.id)
      if (!current) return state
      const incoming = cleanPlainObject(action.room)
      let allowedPatch = incoming
      if (isHousekeeping) {
        allowedPatch = {}
        for (const [k, v] of Object.entries(incoming)) {
          if (HOUSEKEEPING_ROOM_KEYS.has(k)) allowedPatch[k] = v
        }
      }
      let nextRoom = { ...current, ...allowedPatch }
      const hasCondition = Object.prototype.hasOwnProperty.call(allowedPatch, 'condition')
      if (hasActiveMaintenanceBlocker(state.maintenanceRequests, nextRoom.id)) {
        nextRoom = { ...nextRoom, condition: 'ooo' }
      }
      return {
        ...state,
        rooms: state.rooms.map((r) => (r.id === current.id ? nextRoom : r)),
        housekeepingTasks: hasCondition
          ? updateHousekeepingTaskForRoom(state.housekeepingTasks, nextRoom, nextRoom.condition, {
            user: state.user,
            today: state.today,
          })
          : state.housekeepingTasks,
      }
    }
    case 'ADD_ROOM': {
      if (!can(state.user?.role, 'settingsWrite') && !can(state.user?.role, 'editStay')) return deny(state)
      const room = { condition: 'ready', notes: '', ...cleanPlainObject(action.room), id: action.room?.id || uid('r') }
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
    case 'DELETE_ROOM': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      return { ...state, rooms: state.rooms.filter((r) => r.id !== action.id) }
    }
    case 'SET_SETTINGS': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      const patch = cleanPlainObject(action.settings)
      if (Object.prototype.hasOwnProperty.call(patch, 'logo') && patch.logo) {
        patch.logo = safeLogoUrl(patch.logo)
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'satim')) {
        patch.satim = sanitizeSatimConfig(patch.satim)
      }
      return { ...state, settings: { ...state.settings, ...patch } }
    }
    case 'SET_ROOM_TYPES':
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      return { ...state, roomTypes: action.roomTypes }
    case 'SET_SERVICES':
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      return { ...state, services: action.services }
    case 'SET_USERS': {
      if (!can(state.user?.role, 'users')) return deny(state)
      const keep = new Set(['admin', 'manager', 'reception', 'accountant', 'restaurant', 'housekeeping', 'maintenance'])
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
      const amt = finitePositive(action.move?.amount)
      if (amt === null) return state
      if (isDayClosed(state, action.move?.date || state.today)) return { ...state, toast: 'dayClosed' }
      const move = {
        id: uid('csh'),
        date: state.today,
        type: 'out',
        kind: 'expense',
        cat: 'other',
        method: 'cash',
        note: '',
        userId: state.user?.id || '',
        userName: state.user?.name || '',
        ...action.move,
        amount: amt,
      }
      return { ...state, cashMoves: [...(state.cashMoves || []), move], audit: pushLog(state, 'cash', `${move.type} ${move.amount}`) }
    }
    case 'DELETE_CASH': {
      if (!can(state.user?.role, 'cash')) return deny(state)
      const target = (state.cashMoves || []).find((m) => m.id === action.id)
      if (!target) return state
      if (isDayClosed(state, target.date || state.today)) return { ...state, toast: 'dayClosed' }
      return { ...state, cashMoves: (state.cashMoves || []).filter((m) => m.id !== action.id) }
    }
    case 'CLOSE_DAY': {
      if (!can(state.user?.role, 'cash')) return deny(state)
      const date = action.date || state.today
      if (isDayClosed(state, date)) return { ...state, toast: 'closeAlready' }
      const rep = cashReport(state, date, date)
      const opening = action.opening != null && Number.isFinite(Number(action.opening))
        ? Number(action.opening)
        : rep.opening
      const cashDelta = rep.theoretical - rep.opening
      const theoretical = opening + cashDelta
      const counted = action.counted != null && Number.isFinite(Number(action.counted))
        ? Number(action.counted)
        : theoretical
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
        varianceReason: String(action.varianceReason || action.note || '').trim(),
        reopened: false,
      }
      return { ...state, dayCloses: [close, ...(state.dayCloses || [])], audit: pushLog(state, 'close', close.varianceReason ? `${date} (${close.varianceReason})` : date) }
    }
    case 'SET_CASH_OPENING': {
      if (!can(state.user?.role, 'cash')) return deny(state)
      const date = action.date || state.today
      if (isDayClosed(state, date)) return { ...state, toast: 'dayClosed' }
      const amt = finiteNonNegative(action.amount)
      if (amt === null) return state
      return {
        ...state,
        cashOpenings: { ...(state.cashOpenings || {}), [date]: amt },
      }
    }
    case 'REOPEN_DAY': {
      if (!can(state.user?.role, 'reset') && state.user?.role !== 'admin') return deny(state)
      const reason = String(action.reason || '').trim()
      return {
        ...state,
        dayCloses: (state.dayCloses || []).map((c) => (
          c.id === action.id
            ? { ...c, reopened: true, reopenReason: reason, reopenedAt: Date.now(), reopenedBy: state.user?.name || '' }
            : c
        )),
        audit: pushLog(state, 'reopen', reason ? `${action.id} · ${reason}` : action.id),
      }
    }
    case 'INSTALL_HOTEL': {
      if (state.settings?.setupComplete && !can(state.user?.role, 'reset')) return deny(state)
      const clean = sanitizeHotelData(action.data, state.today)
      if (!clean) return { ...state, toast: 'invalid' }
      if (String(clean.settings.syncCode || '').length < 6) {
        clean.settings = { ...clean.settings, syncCode: makeSyncCode(), syncMode: '', syncHost: '' }
      }
      return {
        ...state,
        ...clean,
        page: 'dashboard',
        history: [],
        toast: 'hotelReady',
        user: clean.users.find((u) => u.username === 'admin') || state.user,
      }
    }
    case 'RESET': {
      if (!can(state.user?.role, 'reset')) return deny(state)
      const fresh = buildSeed(todayISO())
      return { ...state, ...fresh, page: 'wizard', history: [], toast: null, user: fresh.users.find((u) => u.username === 'admin') || state.user }
    }
    case 'IMPORT': {
      if (!can(state.user?.role, 'reset')) return deny(state)
      const raw = action.data
      if (!isPlainObject(raw) || !Array.isArray(raw.rooms) || !Array.isArray(raw.reservations)) {
        return { ...state, toast: 'invalid' }
      }
      const clean = sanitizeHotelData({ ...raw, settings: raw.settings || state.settings }, state.today)
      if (!clean) return { ...state, toast: 'invalid' }
      const keptUser = (state.user && clean.users.find((u) => u.id === state.user.id)) || state.user
      return {
        ...state,
        ...clean,
        user: keptUser,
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
      const newConflicts = []
      for (const ev of events) {
        if (!ev.checkIn || !ev.checkOut || ev.checkOut <= day) continue
        const prev = reservations.find((r) => r.icalUid === ev.uid && r.roomId === roomId)
        if (prev) {
          if (prev.status === 'checked_in') continue
          if (prev.checkIn === ev.checkIn && prev.checkOut === ev.checkOut) continue
          if (!isRoomFree(reservations, roomId, ev.checkIn, ev.checkOut, prev.id)) {
            conflicts += 1
            newConflicts.push({
              id: uid('otac'),
              at: Date.now(),
              roomId,
              roomNumber: room?.number || roomId,
              icalUid: ev.uid,
              summary: String(ev.summary || 'OTA'),
              checkIn: ev.checkIn,
              checkOut: ev.checkOut,
              status: 'open',
            })
            continue
          }
          reservations = reservations.map((r) => (r.id === prev.id ? { ...r, checkIn: ev.checkIn, checkOut: ev.checkOut } : r))
          updated += 1
          continue
        }
        if (!isRoomFree(reservations, roomId, ev.checkIn, ev.checkOut)) {
          conflicts += 1
          newConflicts.push({
            id: uid('otac'),
            at: Date.now(),
            roomId,
            roomNumber: room?.number || roomId,
            icalUid: ev.uid,
            summary: String(ev.summary || 'OTA'),
            checkIn: ev.checkIn,
            checkOut: ev.checkOut,
            status: 'open',
          })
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
      const syncEntry = {
        id: uid('otas'),
        at: Date.now(),
        roomId,
        roomNumber: room?.number || roomId,
        added,
        updated,
        removed,
        conflicts,
        by: state.user?.name || '',
      }
      return {
        ...state,
        guests,
        reservations,
        icalStats: { added, updated, removed, conflicts },
        otaSyncLog: [syncEntry, ...(state.otaSyncLog || [])].slice(0, 60),
        otaConflicts: [...newConflicts, ...(state.otaConflicts || [])].slice(0, 120),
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
      const amt = finiteNonNegative(action.line?.amount)
      const qty = finitePositive(action.line?.qty ?? 1)
      if (amt === null || qty === null) return state
      const tk = (state.restaurantTickets || []).find((x) => x.id === action.id)
      if (!tk || tk.status !== 'open') return state
      return {
        ...state,
        restaurantTickets: (state.restaurantTickets || []).map((x) =>
          x.id === action.id
            ? { ...x, lines: [...(x.lines || []), { id: uid('tl'), desc: '', ...action.line, qty, amount: amt }] }
            : x,
        ),
      }
    }
    case 'PAY_TICKET': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const amt = finitePositive(action.payment?.amount)
      if (amt === null) return state
      const payDate = action.payment?.date || state.today
      if (isDayClosed(state, payDate)) return { ...state, toast: 'dayClosed' }
      const target = (state.restaurantTickets || []).find((x) => x.id === action.id)
      if (!target || target.status !== 'open') return state
      const pay = {
        id: uid('pay'),
        date: state.today,
        method: 'cash',
        ...action.payment,
        amount: amt,
      }
      const nextPayments = [...(target.payments || []), pay]
      const paid = nextPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
      const gross = ticketGross(target)
      const becomingClosed = paid >= gross && gross > 0
      const deductions = becomingClosed && !target.stockDeducted
        ? computeStockDeductionsForTicket(target, state.recipes || [], state.stockItems || [])
        : []
      const deductMap = new Map(deductions.map((d) => [d.stockItemId, d.qtyUsed]))
      const nextStockItems = deductions.length
        ? (state.stockItems || []).map((item) => {
            const used = deductMap.get(item.id)
            if (!used) return item
            return { ...item, qty: Math.round((Number(item.qty || 0) - used) * 1000) / 1000, updatedAt: Date.now() }
          })
        : (state.stockItems || [])
      const newMoves = deductions.map((d) => ({
        id: uid('smv'),
        at: Date.now(),
        date: state.today,
        stockItemId: d.stockItemId,
        itemName: d.itemName,
        type: 'sale_deduct',
        qtyDelta: -d.qtyUsed,
        unitCost: d.unitCost,
        valueDelta: -d.valueUsed,
        ref: target.id,
        note: `POS T${target.tableNo || ''}`,
        userName: state.user?.name || '',
      }))
      return {
        ...state,
        restaurantTickets: (state.restaurantTickets || []).map((tk) => {
          if (tk.id !== action.id) return tk
          return {
            ...tk,
            payments: nextPayments,
            status: becomingClosed ? 'closed' : tk.status,
            stockDeducted: tk.stockDeducted || (becomingClosed && deductions.length > 0),
          }
        }),
        stockItems: nextStockItems,
        stockMoves: newMoves.length ? [...newMoves, ...(state.stockMoves || [])].slice(0, 500) : (state.stockMoves || []),
        audit: pushLog(state, 'payment', `resto ${pay.amount}`),
      }
    }
    case 'CHARGE_TICKET_ROOM': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const tk = (state.restaurantTickets || []).find((x) => x.id === action.id)
      const res = (state.reservations || []).find((r) => r.id === action.resId)
      if (!tk || !res) return state
      if (tk.status !== 'open' || res.status !== 'checked_in') return state
      const gross = ticketGross(tk)
      const remaining = Math.max(0, gross - ticketPaid(tk))
      if (!remaining) return state
      const charge = {
        id: uid('ch'),
        date: state.today,
        qty: 1,
        amount: remaining,
        desc: action.desc || `Restaurant T${tk.tableNo}`,
        group: 'fb',
      }
      const deductions = !tk.stockDeducted
        ? computeStockDeductionsForTicket(tk, state.recipes || [], state.stockItems || [])
        : []
      const deductMap = new Map(deductions.map((d) => [d.stockItemId, d.qtyUsed]))
      const nextStockItems = deductions.length
        ? (state.stockItems || []).map((item) => {
            const used = deductMap.get(item.id)
            if (!used) return item
            return { ...item, qty: Math.round((Number(item.qty || 0) - used) * 1000) / 1000, updatedAt: Date.now() }
          })
        : (state.stockItems || [])
      const newMoves = deductions.map((d) => ({
        id: uid('smv'),
        at: Date.now(),
        date: state.today,
        stockItemId: d.stockItemId,
        itemName: d.itemName,
        type: 'sale_deduct',
        qtyDelta: -d.qtyUsed,
        unitCost: d.unitCost,
        valueDelta: -d.valueUsed,
        ref: tk.id,
        note: `POS->Chambre ${res.id}`,
        userName: state.user?.name || '',
      }))
      return {
        ...state,
        reservations: state.reservations.map((r) =>
          r.id === res.id ? { ...r, charges: [...(r.charges || []), charge] } : r,
        ),
        restaurantTickets: (state.restaurantTickets || []).map((x) =>
          x.id === tk.id
            ? { ...x, status: 'room', resId: res.id, closedAt: Date.now(), stockDeducted: x.stockDeducted || deductions.length > 0 }
            : x,
        ),
        tables: (state.tables || []).map((t) =>
          t.ticketId === tk.id ? { ...t, status: 'dirty', covers: 0, ticketId: '', service: '' } : t,
        ),
        stockItems: nextStockItems,
        stockMoves: newMoves.length ? [...newMoves, ...(state.stockMoves || [])].slice(0, 500) : (state.stockMoves || []),
        audit: pushLog(state, 'charge', `resto chambre ${res.id}`),
      }
    }
    case 'UPSERT_COMPLIANCE_DOC': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      const doc = action.doc
      if (!doc || !String(doc.code || '').trim()) return state
      const code = String(doc.code).trim()
      const base = normalizeComplianceDocs(state.complianceDocs)
      const updated = {
        id: String(doc.id || `doc_${code}`),
        code,
        title: String(doc.title || '').trim(),
        refNumber: String(doc.refNumber || '').trim(),
        authority: String(doc.authority || '').trim(),
        issueDate: isValidISODate(doc.issueDate) ? doc.issueDate : '',
        expiryDate: isValidISODate(doc.expiryDate) ? doc.expiryDate : '',
        notes: String(doc.notes || '').trim(),
        updatedAt: Date.now(),
      }
      const exists = base.some((d) => d.code === code)
      const next = exists ? base.map((d) => (d.code === code ? { ...d, ...updated } : d)) : [...base, updated]
      return {
        ...state,
        complianceDocs: next,
        audit: pushLog(state, 'compliance', `${code} ${updated.refNumber || ''}`.trim()),
      }
    }
    case 'UPSERT_STOCK_ITEM': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const raw = action.item
      const name = String(raw?.name || '').trim()
      if (!name) return state
      const list = state.stockItems || []
      const id = String(raw.id || uid('stk'))
      const unit = STOCK_UNITS.includes(raw.unit) ? raw.unit : 'kg'
      const qty = finiteNonNegative(raw.qty ?? 0) ?? 0
      const minQty = finiteNonNegative(raw.minQty ?? 0) ?? 0
      const unitCost = finiteNonNegative(raw.unitCost ?? 0) ?? 0
      const item = {
        id,
        name,
        category: String(raw.category || 'kitchen').trim(),
        unit,
        qty: Math.round(qty * 1000) / 1000,
        minQty,
        unitCost: Math.round(unitCost * 100) / 100,
        supplier: String(raw.supplier || '').trim(),
        updatedAt: Date.now(),
      }
      const exists = list.some((x) => x.id === id)
      return {
        ...state,
        stockItems: exists ? list.map((x) => (x.id === id ? item : x)) : [...list, item],
        audit: pushLog(state, 'stock', `${exists ? 'update' : 'add'} ${name}`),
      }
    }
    case 'DELETE_STOCK_ITEM': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      if (!action.id) return state
      return {
        ...state,
        stockItems: (state.stockItems || []).filter((x) => x.id !== action.id),
        recipes: (state.recipes || []).map((r) => ({
          ...r,
          ingredients: (r.ingredients || []).filter((i) => i.stockItemId !== action.id),
        })),
        audit: pushLog(state, 'stock', `delete ${action.id}`),
      }
    }
    case 'RECORD_STOCK_MOVE': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const mv = action.move || {}
      const item = (state.stockItems || []).find((x) => x.id === mv.stockItemId)
      if (!item) return state
      const qty = finitePositive(mv.qty)
      if (qty === null) return state
      const type = ['purchase', 'waste', 'inventory_adjust'].includes(mv.type) ? mv.type : 'purchase'
      const signedDelta = type === 'waste' ? -qty : (type === 'inventory_adjust' && Number(mv.sign) < 0 ? -qty : qty)
      const moveUnitCost = type === 'purchase' && finiteNonNegative(mv.unitCost) !== null
        ? Number(mv.unitCost)
        : Number(item.unitCost || 0)
      const nextUnitCost = type === 'purchase'
        ? computeWeightedAvgCost(item.qty, item.unitCost, qty, moveUnitCost)
        : Number(item.unitCost || 0)
      const nextQty = Math.max(0, Math.round((Number(item.qty || 0) + signedDelta) * 1000) / 1000)
      const move = {
        id: uid('smv'),
        at: Date.now(),
        date: isValidISODate(mv.date) ? mv.date : state.today,
        stockItemId: item.id,
        itemName: item.name,
        type,
        qtyDelta: Math.round(signedDelta * 1000) / 1000,
        unitCost: moveUnitCost,
        valueDelta: Math.round(signedDelta * moveUnitCost),
        ref: String(mv.ref || '').trim(),
        note: String(mv.note || '').trim(),
        userName: state.user?.name || '',
      }
      return {
        ...state,
        stockItems: (state.stockItems || []).map((x) =>
          x.id === item.id ? { ...x, qty: nextQty, unitCost: nextUnitCost, updatedAt: Date.now() } : x,
        ),
        stockMoves: [move, ...(state.stockMoves || [])].slice(0, 500),
        audit: pushLog(state, 'stock', `${type} ${item.name} ${signedDelta}`),
      }
    }
    case 'UPSERT_RECIPE': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const raw = action.recipe
      const serviceId = String(raw?.serviceId || '').trim()
      if (!serviceId) return state
      const svc = (state.services || []).find((s) => s.id === serviceId)
      const ingredients = Array.isArray(raw.ingredients)
        ? raw.ingredients
            .filter((i) => i && String(i.stockItemId || '').trim() && finitePositive(i.qty) !== null)
            .map((i) => ({
              stockItemId: String(i.stockItemId).trim(),
              qty: Math.round(Number(i.qty) * 1000) / 1000,
            }))
        : []
      const recipe = {
        id: String(raw.id || `rcp_${serviceId}`),
        serviceId,
        serviceName: String(raw.serviceName || svc?.nameFr || '').trim(),
        ingredients,
        updatedAt: Date.now(),
      }
      const list = state.recipes || []
      const exists = list.some((r) => r.serviceId === serviceId)
      return {
        ...state,
        recipes: exists ? list.map((r) => (r.serviceId === serviceId ? recipe : r)) : [...list, recipe],
        audit: pushLog(state, 'recipe', `${recipe.serviceName || serviceId} (${ingredients.length})`),
      }
    }
    case 'COMMIT_INVENTORY_COUNT': {
      if (!can(state.user?.role, 'restaurant')) return deny(state)
      const countedMap = isPlainObject(action.countedMap) ? action.countedMap : {}
      const auditRes = computeInventoryAudit(state.stockItems || [], countedMap)
      const changedRows = auditRes.rows.filter((r) => r.hasCount && r.varianceQty !== 0)
      if (changedRows.length === 0) return state
      const byId = new Map(changedRows.map((r) => [r.stockItemId, r]))
      const newMoves = changedRows.map((r) => ({
        id: uid('smv'),
        at: Date.now(),
        date: state.today,
        stockItemId: r.stockItemId,
        itemName: r.name,
        type: 'inventory_adjust',
        qtyDelta: r.varianceQty,
        unitCost: r.unitCost,
        valueDelta: r.varianceValue,
        ref: String(action.ref || `INV-${state.today}`).trim(),
        note: String(action.note || (r.anomaly ? 'Coulage inventaire' : 'Ajustement inventaire')).trim(),
        userName: state.user?.name || '',
      }))
      return {
        ...state,
        stockItems: (state.stockItems || []).map((item) => {
          const row = byId.get(item.id)
          if (!row) return item
          return { ...item, qty: row.realQty, updatedAt: Date.now() }
        }),
        stockMoves: [...newMoves, ...(state.stockMoves || [])].slice(0, 500),
        audit: pushLog(state, 'inventory', `${changedRows.length} articles · coulage ${auditRes.totals.totalShrinkageValue} DA`),
      }
    }
    case 'SAVE_TPE_RECONCILIATION': {
      if (!can(state.user?.role, 'cash')) return deny(state)
      const raw = action.rec || {}
      const date = isValidISODate(raw.date) ? raw.date : state.today
      const cibTotal = finiteNonNegative(raw.cibTotal ?? 0)
      const edahabiaTotal = finiteNonNegative(raw.edahabiaTotal ?? 0)
      if (cibTotal === null || edahabiaTotal === null) return state
      const summary = computeTpeDaySummary(state, date)
      const batchTotal = Math.round(cibTotal + edahabiaTotal)
      const variance = Math.round(batchTotal - summary.systemCardTotal)
      const rec = {
        id: `tpe_${date}`,
        date,
        terminalId: String(raw.terminalId || '').trim(),
        batchRef: String(raw.batchRef || '').trim(),
        cibTotal,
        edahabiaTotal,
        batchTotal,
        txCount: Math.max(0, Math.round(Number(raw.txCount) || 0)),
        systemTotal: summary.systemCardTotal,
        variance,
        status: variance === 0 ? 'balanced' : 'mismatch',
        note: String(raw.note || '').trim(),
        at: Date.now(),
        userName: state.user?.name || '',
      }
      const list = (state.tpeReconciliations || []).filter((x) => x.date !== date)
      return {
        ...state,
        tpeReconciliations: [rec, ...list].slice(0, 365),
        audit: pushLog(state, 'tpe', `${date} lot ${batchTotal} DA · écart ${variance} DA`),
      }
    }
    case 'UPSERT_CHANNEL_RULE': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      const raw = cleanPlainObject(action.rule)
      if (!raw.id) return state
      const current = normalizeChannelRules(state.channelRules)
      const merged = current.map((c) => (c.id === raw.id ? { ...c, ...raw } : c))
      const next = normalizeChannelRules(merged)
      return {
        ...state,
        channelRules: next,
        audit: pushLog(state, 'channel', `rule ${raw.id}`),
      }
    }
    case 'UPSERT_STOP_SELL': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      const raw = cleanPlainObject(action.stopSell)
      if (!isValidISODate(raw.from) || !isValidISODate(raw.to) || raw.from > raw.to) return state
      const entry = {
        ...raw,
        id: String(raw.id || uid('ss')),
        createdBy: state.user?.name || '',
        createdAt: Date.now(),
      }
      const next = normalizeStopSells([
        entry,
        ...(state.stopSells || []).filter((x) => x.id !== entry.id),
      ])
      return {
        ...state,
        stopSells: next,
        audit: pushLog(state, 'channel', `stop-sell ${entry.channel || 'all'} ${entry.from}→${entry.to}`),
      }
    }
    case 'DELETE_STOP_SELL': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      if (!action.id) return state
      return {
        ...state,
        stopSells: (state.stopSells || []).filter((x) => x.id !== action.id),
        audit: pushLog(state, 'channel', `delete-stop-sell ${action.id}`),
      }
    }
    case 'SAVE_SATIM_CONFIG': {
      if (!can(state.user?.role, 'settingsWrite')) return deny(state)
      const satim = sanitizeSatimConfig(action.config)
      return {
        ...state,
        settings: { ...state.settings, satim },
        audit: pushLog(state, 'satim', `${satim.enabled ? 'on' : 'off'} ${satim.mode} ${satim.depositPct}%`),
      }
    }
    case 'CREATE_SATIM_ORDER': {
      const publicBook = isPublicBookingContext(opts)
      const satim = sanitizeSatimConfig(state.settings?.satim)
      if (!can(state.user?.role, 'billing') && !can(state.user?.role, 'editStay')) {
        if (!publicBook || !satim.enabled) return deny(state)
      }
      const raw = cleanPlainObject(action.order)
      const amountDzd = finitePositive(raw.amountDzd)
      if (amountDzd === null) return state
      const orders = normalizeSatimOrders(state.satimOrders)
      const id = String(raw.id || uid('sat'))
      const orderNumber = String(raw.orderNumber || generateSatimOrderNumber(orders, state.today))
      const order = {
        id,
        orderNumber,
        orderId: String(raw.orderId || `ORD-${orderNumber.replace(/[^A-Z0-9]/g, '')}`),
        resId: String(raw.resId || '').trim(),
        guestName: String(raw.guestName || '').trim().slice(0, 120),
        roomNumber: String(raw.roomNumber || '').trim().slice(0, 24),
        amountDzd: Math.round(amountDzd),
        cardNetwork: raw.cardNetwork === 'EDAHABIA' ? 'EDAHABIA' : 'CIB',
        status: 'pending',
        mode: satim.mode === 'production' ? 'production' : 'sandbox',
        authCode: '',
        respCode: '',
        createdAt: Date.now(),
        paidAt: 0,
        by: state.user?.name || (publicBook ? 'Web Direct' : ''),
        note: String(raw.note || '').trim().slice(0, 160),
      }
      return {
        ...state,
        satimOrders: [order, ...orders].slice(0, 300),
        audit: pushLog(state, 'satim', `create ${order.orderNumber} ${order.amountDzd} DA`),
      }
    }
    case 'SETTLE_SATIM_ORDER': {
      const orders = normalizeSatimOrders(state.satimOrders)
      const target = orders.find((o) => o.id === action.id)
      if (!target) return state
      const publicBook = isPublicBookingContext(opts)
      const isStaff = can(state.user?.role, 'billing') || can(state.user?.role, 'editStay')
      // Security boundary: public web booking may only settle explicitly sandbox orders, never production orders
      if (!isStaff && !(publicBook && target.mode === 'sandbox')) return deny(state)
      if (target.status === 'paid') return state
      const nextStatus = ['paid', 'failed', 'cancelled', 'refunded'].includes(action.status) ? action.status : 'paid'
      const authCode = nextStatus === 'paid'
        ? (String(action.authCode || '').trim().slice(0, 32) || `AUTH${String(Date.now()).slice(-6)}`)
        : String(action.authCode || '').trim().slice(0, 32)
      const respCode = String(action.respCode || (nextStatus === 'paid' ? '00' : '05')).trim().slice(0, 16)
      const cardNetwork = action.cardNetwork === 'EDAHABIA' ? 'EDAHABIA' : (action.cardNetwork === 'CIB' ? 'CIB' : target.cardNetwork)
      const paidAt = nextStatus === 'paid' ? Date.now() : target.paidAt
      const updatedOrder = { ...target, status: nextStatus, authCode, respCode, cardNetwork, paidAt }

      let nextReservations = state.reservations
      if (nextStatus === 'paid' && target.resId) {
        const satim = sanitizeSatimConfig(state.settings?.satim)
        const idemKey = `satim-${target.id}`
        nextReservations = (state.reservations || []).map((r) => {
          if (r.id !== target.resId) return r
          const alreadyPaid = (r.payments || []).some((p) => p.idempotencyKey === idemKey)
          const nextPayments = alreadyPaid
            ? (r.payments || [])
            : [
                ...(r.payments || []),
                {
                  id: uid('pay'),
                  date: state.today,
                  amount: target.amountDzd,
                  method: 'card',
                  ref: target.orderNumber,
                  note: `SATIM ${cardNetwork} · ${authCode}`,
                  idempotencyKey: idemKey,
                },
              ]
          const nextResStatus = (satim.autoConfirmOnPaid && r.status === 'option') ? 'confirmed' : r.status
          return {
            ...r,
            status: nextResStatus,
            payments: nextPayments,
            timeline: appendTimeline(r.timeline, {
              type: 'payment',
              by: state.user?.name || 'SATIM',
              detail: `SATIM ${cardNetwork} ${target.amountDzd} DA (${target.orderNumber})`,
            }),
          }
        })
      }

      return {
        ...state,
        reservations: nextReservations,
        satimOrders: orders.map((o) => (o.id === target.id ? updatedOrder : o)),
        audit: pushLog(state, 'satim', `${nextStatus} ${target.orderNumber} ${target.amountDzd} DA`),
      }
    }
    case 'CANCEL_SATIM_ORDER': {
      if (!can(state.user?.role, 'billing') && !can(state.user?.role, 'editStay')) return deny(state)
      const orders = normalizeSatimOrders(state.satimOrders)
      const target = orders.find((o) => o.id === action.id)
      if (!target || target.status === 'paid') return state
      return {
        ...state,
        satimOrders: orders.map((o) => (o.id === target.id ? { ...o, status: 'cancelled' } : o)),
        audit: pushLog(state, 'satim', `cancel ${target.orderNumber}`),
      }
    }
    case 'TOGGLE_STAFF_DRILL': {
      if (!state.user) return deny(state)
      const targetUserId = String(action.userId || state.user.id || '').trim()
      const drillId = String(action.drillId || '').trim()
      if (!targetUserId || !drillId) return state
      if (targetUserId !== state.user.id && !can(state.user?.role, 'settingsWrite')) return deny(state)
      const prev = normalizeStaffOnboarding(state.staffOnboarding)
      const userMap = { ...(prev[targetUserId] || {}) }
      if (userMap[drillId]) {
        delete userMap[drillId]
      } else {
        userMap[drillId] = { at: Date.now(), by: state.user?.name || '' }
      }
      return {
        ...state,
        staffOnboarding: { ...prev, [targetUserId]: userMap },
        audit: pushLog(state, 'training', `${targetUserId} · ${drillId}`),
      }
    }
    case 'TOGGLE_SHIFT_CHECK': {
      if (!state.user) return deny(state)
      const date = isValidISODate(action.date) ? action.date : state.today
      const shiftId = ['morning', 'evening', 'night'].includes(action.shiftId) ? action.shiftId : 'morning'
      const itemId = String(action.itemId || '').trim()
      if (!itemId) return state
      const key = `${date}_${shiftId}`
      const prev = normalizeShiftChecklists(state.shiftChecklists)
      const dayShift = { ...(prev[key] || {}) }
      if (dayShift[itemId]?.checked) {
        delete dayShift[itemId]
      } else {
        dayShift[itemId] = { checked: true, at: Date.now(), by: state.user?.name || '' }
      }
      return {
        ...state,
        shiftChecklists: normalizeShiftChecklists({ ...prev, [key]: dayShift }),
        audit: pushLog(state, 'shift', `${key} · ${itemId}`),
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
      const clean = sanitizeHotelData(d, state.today)
      if (!clean) return state
      const user = state.user === null
        ? null
        : ((state.user && clean.users.find((u) => u.id === state.user.id))
          || clean.users.find((u) => u.username === 'admin')
          || state.user)
      return {
        ...state,
        ...clean,
        settings: {
          ...clean.settings,
          syncMode: state.settings?.syncMode || clean.settings.syncMode || '',
          syncHost: state.settings?.syncHost || clean.settings.syncHost || '',
          syncCode: state.settings?.syncCode || clean.settings.syncCode || '',
        },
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
      }
    }
    default:
      return state
  }
}
