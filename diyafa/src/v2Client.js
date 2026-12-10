const CFG_KEY = 'helys_v2_hub_cfg'

export function normalizeHubUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  try {
    const u = new URL(s)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return ''
    return u.origin
  } catch {
    return ''
  }
}

export function loadV2Config() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CFG_KEY) || 'null')
    if (!parsed || typeof parsed !== 'object') return { url: 'http://127.0.0.1:17432', username: 'admin' }
    return {
      url: normalizeHubUrl(parsed.url) || 'http://127.0.0.1:17432',
      username: String(parsed.username || 'admin').slice(0, 64),
    }
  } catch {
    return { url: 'http://127.0.0.1:17432', username: 'admin' }
  }
}

export function saveV2Config({ url, username }) {
  try {
    const safeUrl = normalizeHubUrl(url)
    localStorage.setItem(CFG_KEY, JSON.stringify({
      url: safeUrl || 'http://127.0.0.1:17432',
      username: String(username || 'admin').slice(0, 64),
    }))
  } catch { /* ignore storage errors */ }
}

function makeClientId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return `desk_${globalThis.crypto.randomUUID().slice(0, 12)}`
    }
  } catch { /* ignore */ }
  return `desk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const signal = options.signal || ctrl.signal
  try {
    const res = await fetch(url, { ...options, signal })
    return res
  } finally {
    clearTimeout(timer)
  }
}

async function parseJsonSafe(res) {
  try {
    return await res.json()
  } catch {
    return {}
  }
}

/**
 * Creates an isolated in-memory V2 Hub session.
 * Bearer tokens are NEVER written to localStorage or sessionStorage.
 */
export function createV2Session() {
  let baseUrl = ''
  let token = ''
  let user = null
  const clientId = makeClientId()

  function isConnected() {
    return Boolean(baseUrl && token)
  }

  function getInfo() {
    return { connected: isConnected(), url: baseUrl, user, clientId }
  }

  async function health(urlInput) {
    const origin = normalizeHubUrl(urlInput || baseUrl)
    if (!origin) return { ok: false, error: 'INVALID_URL' }
    try {
      const res = await fetchWithTimeout(`${origin}/api/v2/health`, { method: 'GET' }, 4500)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) return { ok: false, status: res.status, error: body.error || 'HEALTH_FAILED' }
      return { ok: true, ...body, url: origin }
    } catch (err) {
      return { ok: false, error: err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR' }
    }
  }

  async function bootstrap(urlInput, payload) {
    const origin = normalizeHubUrl(urlInput)
    if (!origin) return { ok: false, error: 'INVALID_URL' }
    try {
      const res = await fetchWithTimeout(`${origin}/api/v2/bootstrap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
      }, 10000)
      const body = await parseJsonSafe(res)
      if (!res.ok) return { ok: false, status: res.status, error: body.error || 'BOOTSTRAP_FAILED', message: body.message }
      return { ok: true, ...body }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function login(urlInput, username, password) {
    const origin = normalizeHubUrl(urlInput)
    if (!origin) return { ok: false, error: 'INVALID_URL' }
    try {
      const res = await fetchWithTimeout(`${origin}/api/v2/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: String(username || '').trim(), password: String(password || '') }),
      }, 8000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.token) {
        return { ok: false, status: res.status, error: body.error || 'LOGIN_FAILED', message: body.message }
      }
      baseUrl = origin
      token = body.token
      user = body.user || null
      return { ok: true, url: baseUrl, user, expiresAt: body.expiresAt }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function logout() {
    const prevUrl = baseUrl
    const prevToken = token
    baseUrl = ''
    token = ''
    user = null
    if (!prevUrl || !prevToken) return { ok: true }
    try {
      await fetchWithTimeout(`${prevUrl}/api/v2/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${prevToken}` },
      }, 4000)
    } catch { /* best-effort server revocation */ }
    return { ok: true }
  }

  async function pullState() {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/state`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }, 10000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) {
        return { ok: false, status: res.status, error: body.error || 'PULL_FAILED' }
      }
      return {
        ok: true,
        version: Number(body.version) || 1,
        updatedAt: body.updatedAt,
        updatedBy: body.updatedBy || '',
        data: body.data,
      }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function pushState(data, { expectedVersion = null } = {}) {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      }
      if (expectedVersion != null) headers['If-Match'] = String(expectedVersion)
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/state`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ data, expectedVersion, clientId }),
      }, 10000)
      const body = await parseJsonSafe(res)
      if (res.status === 409) {
        return { ok: false, conflict: true, status: 409, error: 'VERSION_CONFLICT', current: body.current }
      }
      if (!res.ok || !body.ok) {
        return { ok: false, status: res.status, error: body.error || 'PUSH_FAILED', message: body.message }
      }
      return { ok: true, version: Number(body.version) || 1, updatedAt: body.updatedAt }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function migrateV1(data) {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/migrate-v1`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data || {}),
      }, 15000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) {
        return { ok: false, status: res.status, error: body.error || 'MIGRATE_FAILED', message: body.message }
      }
      return { ok: true, summary: body.summary }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  /**
   * Subscribes to authenticated /api/v2/events SSE stream using fetch + Bearer header
   * (no tokens in URL query strings). Returns a cleanup function.
   */
  function subscribeEvents({ onEvent, onStatus } = {}) {
    if (!isConnected()) return () => {}
    let closed = false
    let ctrl = null
    let retryTimer = null
    let retryDelay = 1200

    async function connect() {
      if (closed || !isConnected()) return
      ctrl = new AbortController()
      try {
        const res = await fetch(`${baseUrl}/api/v2/events`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal: ctrl.signal,
        })
        if (!res.ok || !res.body) {
          onStatus?.({ online: false, status: res.status })
          if (res.status === 401 || res.status === 403) return
          scheduleReconnect()
          return
        }
        retryDelay = 1200
        onStatus?.({ online: true })

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let curEvent = 'message'

        while (!closed) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''
          for (const rawLine of lines) {
            const line = rawLine.trimEnd()
            if (!line) {
              curEvent = 'message'
              continue
            }
            if (line.startsWith(':')) continue
            if (line.startsWith('event:')) {
              curEvent = line.slice(6).trim() || 'message'
            } else if (line.startsWith('data:')) {
              const rawData = line.slice(5).trim()
              try {
                const parsed = JSON.parse(rawData)
                if (parsed?.clientId && parsed.clientId === clientId) continue
                onEvent?.({ type: curEvent, data: parsed })
              } catch {
                onEvent?.({ type: curEvent, data: rawData })
              }
            }
          }
        }
        if (!closed) {
          onStatus?.({ online: false })
          scheduleReconnect()
        }
      } catch (err) {
        if (closed || err?.name === 'AbortError') return
        onStatus?.({ online: false })
        scheduleReconnect()
      }
    }

    function scheduleReconnect() {
      if (closed) return
      clearTimeout(retryTimer)
      retryTimer = setTimeout(() => {
        retryDelay = Math.min(12000, Math.round(retryDelay * 1.5))
        connect()
      }, retryDelay)
    }

    connect()

    return () => {
      closed = true
      clearTimeout(retryTimer)
      try { ctrl?.abort() } catch { /* ignore */ }
    }
  }

  async function getIcalFeeds() {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/ical/feeds`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }, 8000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) return { ok: false, status: res.status, error: body.error || 'ICAL_FEEDS_FAILED' }
      return { ok: true, feeds: Array.isArray(body.feeds) ? body.feeds : [] }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function fetchIcalViaHub(url) {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/ical/fetch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url: String(url || '').trim() }),
      }, 12000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) {
        return { ok: false, status: res.status, error: body.error || 'ICAL_FETCH_FAILED', message: body.message }
      }
      return { ok: true, url: body.url, text: body.text || '' }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function satimStatus() {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/satim/status`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }, 6000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) return { ok: false, status: res.status, error: body.error || 'SATIM_STATUS_FAILED' }
      return { ok: true, satim: body.satim }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function satimOrders() {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/satim/orders`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }, 8000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) return { ok: false, status: res.status, error: body.error || 'SATIM_ORDERS_FAILED' }
      return { ok: true, orders: Array.isArray(body.orders) ? body.orders : [] }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function satimRegister(payload) {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/satim/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload || {}),
      }, 12000)
      const body = await parseJsonSafe(res)
      if (!res.ok || !body.ok) {
        return { ok: false, status: res.status, error: body.error || 'SATIM_REGISTER_FAILED', message: body.message }
      }
      return { ok: true, order: body.order, formUrl: body.formUrl || '' }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  async function satimConfirm(payload) {
    if (!isConnected()) return { ok: false, error: 'NOT_CONNECTED' }
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/v2/satim/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload || {}),
      }, 12000)
      const body = await parseJsonSafe(res)
      if (!res.ok) {
        return { ok: false, status: res.status, error: body.error || 'SATIM_CONFIRM_FAILED', message: body.message }
      }
      return { ok: Boolean(body.ok), paid: Boolean(body.paid), replayed: Boolean(body.replayed), order: body.order, payment: body.payment }
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' }
    }
  }

  return {
    clientId,
    isConnected,
    getInfo,
    health,
    bootstrap,
    login,
    logout,
    pullState,
    pushState,
    migrateV1,
    getIcalFeeds,
    fetchIcalViaHub,
    satimStatus,
    satimOrders,
    satimRegister,
    satimConfirm,
    subscribeEvents,
  }
}

export const defaultV2Session = createV2Session()
