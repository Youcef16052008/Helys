export function hasDisk() {
  return typeof window !== 'undefined' && window.diyafaDisk && typeof window.diyafaDisk.save === 'function'
}

export function loadDisk() {
  if (!hasDisk()) return Promise.resolve(null)
  return window.diyafaDisk.load()
}

export function diskPath() {
  if (!hasDisk()) return Promise.resolve('')
  return window.diyafaDisk.path()
}

export function saveDisk(data) {
  if (!hasDisk()) return Promise.resolve(false)
  try {
    return window.diyafaDisk.save(JSON.stringify(data))
  } catch {
    return Promise.resolve(false)
  }
}

export function backupDayDisk(data, day) {
  if (!hasDisk() || !window.diyafaDisk.backupDay) return Promise.resolve(false)
  try {
    return window.diyafaDisk.backupDay(JSON.stringify(data), day)
  } catch {
    return Promise.resolve(false)
  }
}
