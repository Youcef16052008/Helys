import { can } from './roles.js'
import { syncTables } from './tables.js'

export function applySaveHotel(state, action = {}) {
  if (!can(state.user?.role, 'settingsWrite')) {
    return { ...state, toast: 'noAccess' }
  }
  const settings = { ...state.settings, ...(action.settings || {}) }
  if (settings.tableCount == null) settings.tableCount = 12
  const next = {
    ...state,
    settings,
    tables: syncTables(state.tables, settings.tableCount),
    roomTypes: action.roomTypes != null ? action.roomTypes : state.roomTypes,
    services: action.services != null ? action.services : state.services,
  }
  if (can(state.user?.role, 'users') && action.users != null) {
    next.users = action.users
  }
  if (!action.silent) next.toast = 'settingsSaved'
  return next
}
