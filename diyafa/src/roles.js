const STAFF = ['admin', 'manager', 'reception', 'accountant', 'housekeeping', 'maintenance', 'restaurant']

export const SPACES = {
  reception: ['admin', 'manager', 'reception', 'housekeeping', 'maintenance'],
  admin: ['admin', 'manager', 'accountant'],
  restaurant: ['admin', 'manager', 'restaurant'],
}

export const PAGES = {
  dashboard: ['admin', 'manager', 'reception', 'accountant'],
  owner: ['admin', 'manager', 'accountant'],
  front: ['admin', 'manager', 'reception'],
  planning: ['admin', 'manager', 'reception'],
  reservations: ['admin', 'manager', 'reception'],
  groups: ['admin', 'manager', 'reception'],
  rooms: ['admin', 'manager', 'reception', 'housekeeping'],
  maintenance: ['admin', 'manager', 'reception', 'housekeeping', 'maintenance', 'restaurant'],
  guests: ['admin', 'manager', 'reception'],
  billing: ['admin', 'manager', 'reception', 'accountant'],
  cash: ['admin', 'manager', 'reception', 'accountant'],
  reports: ['admin', 'manager', 'accountant'],
  settings: ['admin', 'manager', 'accountant'],
  restaurant: ['admin', 'manager', 'restaurant'],
  guide: STAFF,
}

const PAGE_SPACE = {
  dashboard: 'reception',
  front: 'reception',
  planning: 'reception',
  reservations: 'reception',
  groups: 'reception',
  rooms: 'reception',
  maintenance: 'reception',
  guests: 'reception',
  billing: 'reception',
  cash: 'reception',
  guide: 'reception',
  owner: 'admin',
  reports: 'admin',
  settings: 'admin',
  restaurant: 'restaurant',
}

export function pageSpaces(page) {
  if (page === 'maintenance') return ['reception', 'restaurant']
  if (page === 'cash' || page === 'billing') return ['reception', 'admin']
  if (page === 'guide') return ['reception', 'admin', 'restaurant']
  return [PAGE_SPACE[page] || 'reception']
}

export function canPage(role, page) {
  return (PAGES[page] || []).includes(role)
}

export function canSpace(role, space) {
  return (SPACES[space] || []).includes(role)
}

export function homeSpace(role) {
  if (role === 'restaurant') return 'restaurant'
  if (role === 'accountant' || role === 'admin' || role === 'manager') return 'admin'
  return 'reception'
}

export function homePage(role) {
  if (role === 'maintenance') return 'maintenance'
  if (role === 'housekeeping') return 'rooms'
  if (role === 'accountant' || role === 'admin' || role === 'manager') return 'owner'
  if (role === 'restaurant') return 'restaurant'
  return 'front'
}

export function can(role, action) {
  const map = {
    editStay: ['admin', 'manager', 'reception'],
    checkInOut: ['admin', 'manager', 'reception'],
    billing: ['admin', 'manager', 'reception', 'accountant'],
    cash: ['admin', 'manager', 'reception', 'accountant'],
    restaurant: ['admin', 'manager', 'restaurant'],
    users: ['admin'],
    settingsWrite: ['admin', 'manager'],
    assignHousekeeping: ['admin', 'manager', 'reception'],
    reportMaintenance: ['admin', 'manager', 'reception', 'housekeeping', 'maintenance', 'restaurant'],
    assignMaintenance: ['admin', 'manager', 'reception'],
    updateMaintenance: ['admin', 'manager', 'reception', 'maintenance'],
    reset: ['admin'],
    seeCa: ['admin', 'manager', 'accountant'],
  }
  return (map[action] || []).includes(role)
}

export function canSeeCa(role) {
  return can(role, 'seeCa')
}

export function roleLabelKey(role) {
  if (role === 'admin') return 'roleAdmin'
  if (role === 'manager') return 'roleManager'
  if (role === 'accountant') return 'roleAccountant'
  if (role === 'housekeeping') return 'roleHousekeeping'
  if (role === 'maintenance') return 'roleMaintenance'
  if (role === 'restaurant') return 'roleRestaurant'
  return 'roleReception'
}
