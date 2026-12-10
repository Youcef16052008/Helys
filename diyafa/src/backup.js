import { todayISO, downloadJson } from './utils.js'
import { backupDayDisk, hasDisk } from './disk.js'

const SNAP_KEY = 'diyafa_snaps_v1'
const DL_KEY = 'diyafa_last_dl'
const MAX = 10
const MIN_GAP = 10 * 60 * 1000

const TRANSIENT_KEYS = new Set([
  'lang', 'theme', 'ui', 'user', 'page', 'toast', 'today', 'lastBackupAt', 'lastDownloadAt',
  'history', 'diskPath', 'diskOk', 'icalStats', 'space', 'spacePages', 'trainingMode',
  'restoreSandbox', 'syncConflicts', 'pendingSyncCount', 'lastSyncAt', 'lastSyncDevice',
  'hubOffline', 'hubDisk',
])

export function hotelPayload(state) {
  const data = {}
  for (const [k, v] of Object.entries(state || {})) {
    if (!TRANSIENT_KEYS.has(k)) data[k] = v
  }
  return data
}

export function listSnaps() {
  try {
    const list = JSON.parse(localStorage.getItem(SNAP_KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function lastSnap() {
  return listSnaps()[0] || null
}

export function getSnap(id) {
  return listSnaps().find((s) => s.id === id) || null
}

function writeSnaps(list) {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(list))
    return true
  } catch {
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify(list.slice(0, 3)))
      return true
    } catch {
      return false
    }
  }
}

export function pushSnap(data, { force = false } = {}) {
  if (!data?.rooms?.length) return lastSnap()
  const snaps = listSnaps()
  const now = Date.now()
  if (!force && snaps[0] && now - snaps[0].at < MIN_GAP) return snaps[0]
  const snap = {
    id: `snap_${now}`,
    at: now,
    hotel: data.settings?.hotelNameFr || '',
    nRes: (data.reservations || []).length,
    nGuests: (data.guests || []).length,
    data,
  }
  writeSnaps([snap, ...snaps].slice(0, MAX))
  return snap
}

export function lastDownloadDay() {
  return localStorage.getItem(DL_KEY) || ''
}

export function markDownloaded(day) {
  localStorage.setItem(DL_KEY, day)
}

export function maybeDailyFile(state) {
  if (state.settings?.autoDownload === false) return false
  if (!state.settings?.setupComplete) return false
  const data = hotelPayload(state)
  if (!data.rooms?.length) return false
  const day = todayISO()
  if (lastDownloadDay() === day) return false
  if (hasDisk()) {
    backupDayDisk(data, day)
    markDownloaded(day)
    return true
  }
  downloadJson(`diyafa-auto-${day}.json`, data)
  markDownloaded(day)
  return true
}
