/**
 * HELYS Wave A (P0) — Hardening Logic:
 * - #3 Encrypted local backups (AES-256-GCM + PBKDF2-SHA256 210k iterations) + printable recovery key
 * - #5 Disk space health thresholds
 * - #7 4-layer connection clarity (HELYS Local / Hub LAN / Wi-Fi / Internet)
 * - #8 Persistent offline sync queue with idempotent eventId (#11)
 * - #9 Device identity & last-sync metadata
 * - #19 Cash close variance reason & reopen motif validation
 */

const DEVICE_ID_KEY = 'helys_device_id_v1'
const DEVICE_NAME_KEY = 'helys_device_name_v1'
const OFFLINE_QUEUE_KEY = 'helys_v2_pending_queue_v1'
const MAX_QUEUE_SIZE = 100

const PBKDF2_ITERATIONS = 210000
const ENC_FORMAT = 'HELYS-ENC-V1'

function getCrypto() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto
  }
  throw new Error('WEB_CRYPTO_UNAVAILABLE')
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64')
  }
  let bin = ''
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function base64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(String(b64), 'base64'))
  }
  const bin = atob(String(b64))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return out
}

/**
 * Generates a human-readable, cryptographically strong recovery key
 * (e.g. HELYS-A7F3-9C2D-4E1B-8D6A) so hotel owners can print & store it safely.
 */
export function generateRecoveryKey() {
  const c = getCrypto()
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const raw = new Uint8Array(16)
  c.getRandomValues(raw)
  const chars = Array.from(raw, (b) => alphabet[b % alphabet.length]).join('')
  return `HELYS-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`
}

export function isEncryptedBackup(obj) {
  return Boolean(
    obj
    && typeof obj === 'object'
    && obj.format === ENC_FORMAT
    && obj.cipher === 'AES-256-GCM'
    && typeof obj.salt === 'string'
    && typeof obj.iv === 'string'
    && typeof obj.ciphertext === 'string',
  )
}

async function deriveAesKey(passphrase, saltBytes, iterations) {
  const c = getCrypto()
  const enc = new TextEncoder()
  const baseKey = await c.subtle.importKey(
    'raw',
    enc.encode(String(passphrase)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  )
  return c.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptBackupPayload(payload, passphrase) {
  const pass = String(passphrase || '').trim()
  if (pass.length < 8) {
    throw new Error('PASSPHRASE_TOO_SHORT')
  }
  const c = getCrypto()
  const salt = new Uint8Array(16)
  const iv = new Uint8Array(12)
  c.getRandomValues(salt)
  c.getRandomValues(iv)

  const key = await deriveAesKey(pass, salt, PBKDF2_ITERATIONS)
  const plaintext = new TextEncoder().encode(JSON.stringify(payload))
  const cipherBuf = await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)

  return {
    format: ENC_FORMAT,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    createdAt: new Date().toISOString(),
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  }
}

export async function decryptBackupPayload(envelope, passphrase) {
  if (!isEncryptedBackup(envelope)) {
    throw new Error('NOT_ENCRYPTED_BACKUP')
  }
  const pass = String(passphrase || '').trim()
  if (!pass) throw new Error('PASSPHRASE_REQUIRED')
  const c = getCrypto()
  const salt = base64ToBytes(envelope.salt)
  const iv = base64ToBytes(envelope.iv)
  const cipherBytes = base64ToBytes(envelope.ciphertext)
  const iterations = Math.max(100000, Math.min(600000, Number(envelope.iterations) || PBKDF2_ITERATIONS))

  const key = await deriveAesKey(pass, salt, iterations)
  try {
    const plainBuf = await c.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes)
    const text = new TextDecoder().decode(plainBuf)
    return JSON.parse(text)
  } catch {
    throw new Error('DECRYPT_FAILED')
  }
}

// ── #9 Device identity & human-friendly desk name ─────────────────────────
export function getOrCreateDeviceId(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return 'desk-ephemeral'
  try {
    let id = storage.getItem(DEVICE_ID_KEY)
    if (!id) {
      const rand = Math.random().toString(36).slice(2, 8).toUpperCase()
      id = `DESK-${rand}`
      storage.setItem(DEVICE_ID_KEY, id)
    }
    return id
  } catch {
    return 'desk-ephemeral'
  }
}

export function getDeviceName(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return 'Poste Réception'
  try {
    const name = storage.getItem(DEVICE_NAME_KEY)
    return (name && name.trim()) ? name.trim() : `Poste ${getOrCreateDeviceId(storage).slice(-4)}`
  } catch {
    return 'Poste Réception'
  }
}

export function setDeviceName(name, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const clean = String(name || '').trim().slice(0, 48)
  if (!storage) return clean || 'Poste Réception'
  try {
    if (clean) storage.setItem(DEVICE_NAME_KEY, clean)
    else storage.removeItem(DEVICE_NAME_KEY)
  } catch { /* ignore quota */ }
  return getDeviceName(storage)
}

// ── #8 & #11 Persistent offline sync queue with idempotent eventId ────────
export function loadPendingSyncQueue(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return []
  try {
    const raw = JSON.parse(storage.getItem(OFFLINE_QUEUE_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x === 'object' && typeof x.eventId === 'string') : []
  } catch {
    return []
  }
}

export function enqueuePendingSync(entry, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const queue = loadPendingSyncQueue(storage)
  const eventId = String(entry?.eventId || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
  if (queue.some((item) => item.eventId === eventId)) {
    return queue // #11 idempotency: never duplicate an already queued event
  }
  const next = [
    ...queue,
    {
      eventId,
      at: Number(entry?.at) || Date.now(),
      deviceName: String(entry?.deviceName || getDeviceName(storage)).slice(0, 48),
      summary: String(entry?.summary || 'state-sync').slice(0, 120),
    },
  ].slice(-MAX_QUEUE_SIZE)
  if (storage) {
    try {
      storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next))
    } catch { /* ignore quota */ }
  }
  return next
}

export function clearPendingSyncQueue(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (storage) {
    try {
      storage.removeItem(OFFLINE_QUEUE_KEY)
    } catch { /* ignore */ }
  }
  return []
}

// ── #7 Clear 4-layer connection diagnostic model ──────────────────────────
export function computeConnectionLayers({
  hubConnected = false,
  hubOffline = false,
  hubUrl = '',
  browserOnline = true,
  pendingCount = 0,
  lastSyncAt = 0,
  lastSyncDevice = '',
  disk = null,
} = {}) {
  const diskLow = Boolean(disk && (disk.lowDisk || (Number.isFinite(disk.freePct) && disk.freePct < 10)))
  return {
    layers: [
      {
        id: 'app',
        status: 'ok',
        worksOffline: true,
      },
      {
        id: 'hub',
        status: hubConnected ? (hubOffline ? 'warn' : 'ok') : 'idle',
        url: hubUrl || '',
        pendingCount: Math.max(0, Number(pendingCount) || 0),
        lastSyncAt: Number(lastSyncAt) || 0,
        lastSyncDevice: String(lastSyncDevice || ''),
      },
      {
        id: 'lan',
        status: hubConnected ? (hubOffline ? 'bad' : 'ok') : (browserOnline ? 'ok' : 'warn'),
      },
      {
        id: 'internet',
        status: browserOnline ? 'ok' : 'warn',
        requiredForCore: false,
      },
    ],
    disk: disk
      ? {
          freeBytes: Number(disk.freeBytes) || 0,
          totalBytes: Number(disk.totalBytes) || 0,
          freePct: Number.isFinite(disk.freePct) ? Number(disk.freePct) : null,
          lowDisk: diskLow,
        }
      : null,
  }
}

export function formatBytes(bytes) {
  const n = Number(bytes)
  if (!Number.isFinite(n) || n < 0) return '—'
  if (n >= 1024 ** 3) return `${(n / (1024 ** 3)).toFixed(1)} Go`
  if (n >= 1024 ** 2) return `${(n / (1024 ** 2)).toFixed(0)} Mo`
  if (n >= 1024) return `${(n / 1024).toFixed(0)} Ko`
  return `${Math.round(n)} o`
}

// ── #19 Cash close variance reason & reopen motif validation ──────────────
export function validateCashClose({ theoretical = 0, counted = 0, varianceReason = '' } = {}) {
  const theo = Number(theoretical) || 0
  const cnt = Number(counted)
  if (!Number.isFinite(cnt) || cnt < 0) {
    return { ok: false, error: 'INVALID_COUNTED' }
  }
  const diff = Math.round((cnt - theo) * 100) / 100
  const cleanReason = String(varianceReason || '').trim()
  if (Math.abs(diff) > 0.009 && cleanReason.length < 3) {
    return { ok: false, error: 'VARIANCE_REASON_REQUIRED', diff }
  }
  return { ok: true, diff, varianceReason: cleanReason }
}

export function validateCashReopen({ reason = '' } = {}) {
  const clean = String(reason || '').trim()
  if (clean.length < 3) {
    return { ok: false, error: 'REOPEN_REASON_REQUIRED' }
  }
  return { ok: true, reason: clean }
}
