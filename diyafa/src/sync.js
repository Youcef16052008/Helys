export function hasSync() {
  return typeof window !== 'undefined' && window.diyafaDisk && typeof window.diyafaDisk.syncStartHub === 'function'
}

export function makeSyncCode() {
  let n = ''
  while (n.length < 8) n += String(Math.floor(Math.random() * 10))
  if (n[0] === '0') n = `5${n.slice(1)}`
  return n
}

export function syncIps() {
  if (!hasSync()) return Promise.resolve([])
  return window.diyafaDisk.syncIps()
}

export function syncStartHub(code) {
  if (!hasSync()) return Promise.resolve({ ok: false })
  return window.diyafaDisk.syncStartHub(code)
}

export function syncStopHub() {
  if (!hasSync()) return Promise.resolve(false)
  return window.diyafaDisk.syncStopHub()
}

export function syncStatus() {
  if (!hasSync()) return Promise.resolve({ on: false, port: 17432, ips: [] })
  return window.diyafaDisk.syncStatus()
}

export function syncPull(host, code) {
  if (!hasSync()) return Promise.resolve({ ok: false })
  return window.diyafaDisk.syncPull(host, code)
}

export function syncPush(host, code, data) {
  if (!hasSync()) return Promise.resolve({ ok: false })
  try {
    return window.diyafaDisk.syncPush(host, code, JSON.stringify(data))
  } catch {
    return Promise.resolve({ ok: false })
  }
}
