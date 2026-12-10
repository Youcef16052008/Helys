import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { openHubDatabase } from './db.js'
import {
  canRole,
  cleanStr,
  createRateLimiter,
  createTokenManager,
  finiteNonNegInt,
  finiteNum,
  finitePosInt,
  hashPassword,
  isIsoDate,
  loadOrCreateSecret,
  ROLES,
  rolePermissions,
  todayISO,
  uid,
  verifyPassword,
} from './security.js'
import {
  computeG50AndJournal,
  computeReservationFolio,
  formatInvoiceNo,
  formatPcComptaCsv,
  formatSageCsv,
  isCashMethod,
} from './fiscal.js'
import {
  buildHubRoomIcal,
  confirmSatimGatewayOrder,
  fetchExternalIcal,
  getPublicSatimStatus,
  registerSatimGatewayOrder,
  signIcalToken,
  verifyIcalToken,
} from './satim.js'

const MAX_BODY_BYTES = 2 * 1024 * 1024

class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code)
    this.status = status
    this.code = code
  }
}

function sendJson(res, status, data, extraHeaders = {}) {
  const payload = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-HELYS-Hub': '2.0',
    ...extraHeaders,
  })
  res.end(payload)
}

function sendText(res, status, text, contentType, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-HELYS-Hub': '2.0',
    ...extraHeaders,
  })
  res.end(text)
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let bytes = 0
    let done = false
    req.on('error', () => {
      if (!done) {
        done = true
        reject(new HttpError(400, 'READ_ERROR', 'Failed to read request body'))
      }
    })
    req.on('data', (chunk) => {
      if (done) return
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      bytes += buf.length
      if (bytes > MAX_BODY_BYTES) {
        done = true
        req.destroy()
        reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 2 MB limit'))
        return
      }
      chunks.push(buf)
    })
    req.on('end', () => {
      if (done) return
      done = true
      if (!chunks.length) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new HttpError(400, 'INVALID_JSON', 'JSON body must be an object'))
          return
        }
        resolve(parsed)
      } catch {
        reject(new HttpError(400, 'INVALID_JSON', 'Malformed JSON body'))
      }
    })
  })
}

function extractBearer(req) {
  const auth = String(req.headers.authorization || '')
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim()
  return ''
}

function matchPath(pathname, pattern) {
  const pParts = pathname.split('/').filter(Boolean)
  const patParts = pattern.split('/').filter(Boolean)
  if (pParts.length !== patParts.length) return null
  const params = {}
  for (let i = 0; i < patParts.length; i += 1) {
    if (patParts[i].startsWith(':')) {
      params[patParts[i].slice(1)] = decodeURIComponent(pParts[i])
    } else if (patParts[i] !== pParts[i]) {
      return null
    }
  }
  return params
}

export async function createHubServer(options = {}) {
  const dbPath = options.dbPath ?? ':memory:'
  const host = options.host || '127.0.0.1'
  const port = options.port ?? 17432
  const ttlMs = options.tokenTtlMs || Number(process.env.HELYS_HUB_TOKEN_TTL_MIN || 480) * 60 * 1000
  const db = await openHubDatabase(dbPath, {
    schemaPath: options.schemaPath,
    backupDir: options.backupDir,
  })
  const secret = loadOrCreateSecret(dbPath, options.secret)
  const tokens = createTokenManager(secret, ttlMs)
  const loginLimiter = createRateLimiter({
    windowMs: options.rateWindowMs || 60_000,
    maxAttempts: options.maxLoginAttempts || 8,
    blockMs: options.rateBlockMs || 5 * 60_000,
  })
  const satimEnv = options.satimEnv || process.env
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const dnsLookup = options.dnsLookup

  const sseClients = new Set()
  function broadcast(event, data = {}) {
    const payload = `event: ${event}\ndata: ${JSON.stringify({ at: Date.now(), ...data })}\n\n`
    for (const client of sseClients) {
      try {
        client.write(payload)
      } catch {
        sseClients.delete(client)
      }
    }
  }

  function getHotel() {
    return db.get('SELECT * FROM hotels LIMIT 1')
  }

  function requireAuth(req) {
    const token = extractBearer(req)
    const claims = tokens.verify(token)
    if (!claims) throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required')
    const user = db.get('SELECT id, hotel_id, username, full_name, role, is_active FROM users WHERE id = ?', [claims.sub])
    if (!user || !user.is_active) throw new HttpError(401, 'UNAUTHORIZED', 'User account is inactive')
    return { user, token, claims }
  }

  function requirePerm(user, ...perms) {
    if (!perms.some((p) => canRole(user.role, p))) {
      throw new HttpError(403, 'FORBIDDEN', 'Insufficient permissions for this action')
    }
  }

  function getOrCreateFolio(reservationId) {
    let fol = db.get('SELECT * FROM folios WHERE reservation_id = ?', [reservationId])
    if (!fol) {
      const id = `fol_${reservationId}`
      db.run('INSERT INTO folios (id, reservation_id, status) VALUES (?, ?, ?)', [id, reservationId, 'open'])
      fol = db.get('SELECT * FROM folios WHERE id = ?', [id])
    }
    return fol
  }

  function isShiftClosed(hotelId, dateIso) {
    const row = db.get(
      `SELECT id FROM cash_shifts WHERE hotel_id = ? AND shift_date = ? AND status = 'closed'`,
      [hotelId, dateIso],
    )
    return Boolean(row)
  }

  function loadStayBundles(hotelId) {
    const stays = db.all('SELECT * FROM reservations WHERE hotel_id = ?', [hotelId])
    return stays.map((res) => {
      const guest = db.get('SELECT * FROM guests WHERE id = ?', [res.guest_id])
      const fol = db.get('SELECT * FROM folios WHERE reservation_id = ?', [res.id])
      const lines = fol ? db.all('SELECT * FROM folio_lines WHERE folio_id = ?', [fol.id]) : []
      const payments = fol ? db.all('SELECT * FROM payments WHERE folio_id = ? ORDER BY pay_date, created_at', [fol.id]) : []
      const invoice = fol ? db.get('SELECT * FROM invoices WHERE folio_id = ?', [fol.id]) : null
      return { res, guest, fol, lines, payments, invoice }
    })
  }

  const extraAllowedOrigins = new Set(
    String(options.allowedOrigins || process.env.HELYS_HUB_ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )

  function isAllowedOrigin(origin) {
    if (!origin) return false
    if (extraAllowedOrigins.has(origin)) return true
    try {
      const u = new URL(origin)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
      const h = u.hostname.toLowerCase()
      if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return true
      if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true
      if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true
      if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(h)) return true
      if (h.endsWith('.local')) return true
      return false
    } catch {
      return false
    }
  }

  async function handleRequest(req, res) {
    const origin = String(req.headers.origin || '')
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, If-Match')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(origin && !isAllowedOrigin(origin) ? 403 : 204)
      res.end()
      return
    }

    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const pathname = parsedUrl.pathname
    const method = req.method || 'GET'
    const ip = String(req.socket.remoteAddress || 'unknown')

    // 1. Health check (includes safe disk space stats without exposing server file paths)
    if (method === 'GET' && pathname === '/api/v2/health') {
      const hotel = getHotel()
      let disk = null
      try {
        if (typeof fs.statfsSync === 'function') {
          const diskTarget = dbPath && dbPath !== ':memory:' ? path.dirname(path.resolve(dbPath)) : process.cwd()
          const st = fs.statfsSync(diskTarget)
          const bsize = Number(st.bsize) || 4096
          const totalBytes = (Number(st.blocks) || 0) * bsize
          const freeBytes = (Number(st.bavail ?? st.bfree) || 0) * bsize
          const freePct = totalBytes > 0 ? Math.round((freeBytes / totalBytes) * 1000) / 10 : 100
          const lowDisk = freePct < 10 || freeBytes < 500 * 1024 * 1024
          disk = { freeBytes, totalBytes, freePct, lowDisk }
        }
      } catch {
        disk = null
      }
      sendJson(res, 200, {
        ok: true,
        version: '2.0.0',
        initialized: Boolean(hotel),
        hotelName: hotel?.name_fr || '',
        sseClients: sseClients.size,
        disk,
      })
      return
    }

    // 2. Initial bootstrap (only allowed when DB has no hotel yet)
    if (method === 'POST' && pathname === '/api/v2/bootstrap') {
      if (getHotel()) {
        throw new HttpError(409, 'ALREADY_INITIALIZED', 'Hotel is already initialized')
      }
      const body = await readJsonBody(req)
      const nameFr = cleanStr(body.hotelNameFr || body.nameFr, 160)
      const adminUsername = cleanStr(body.adminUsername || 'admin', 64)
      const adminPassword = String(body.adminPassword || '')
      if (!nameFr) throw new HttpError(400, 'INVALID_INPUT', 'hotelNameFr is required')
      if (adminPassword.length < 6) throw new HttpError(400, 'INVALID_INPUT', 'adminPassword must be at least 6 characters')

      const hotelId = uid('htl')
      const adminId = uid('usr')
      const stars = Math.min(5, Math.max(1, finitePosInt(body.stars, 3)))
      const floorsCount = Math.min(10, Math.max(1, finitePosInt(body.floors, 1)))
      const roomsPerFloor = Math.min(40, Math.max(1, finitePosInt(body.roomsPerFloor, 6)))
      const baseRate = finiteNonNegInt(body.baseRate, 8000)

      const created = db.transaction(() => {
        db.run(
          `INSERT INTO hotels (
             id, name_fr, name_ar, address_fr, address_ar, phone, email, rc, nif, nis, ai,
             stars, tax_enabled, tax_rate, tax_included, stay_tax_enabled, stay_tax,
             stamp_duty_enabled, stamp_duty_mode, invoice_prefix, invoice_seq
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          [
            hotelId, nameFr, cleanStr(body.hotelNameAr || nameFr, 160),
            cleanStr(body.addressFr || '', 240), cleanStr(body.addressAr || '', 240),
            cleanStr(body.phone || '', 60), cleanStr(body.email || '', 120),
            cleanStr(body.rc || '', 80), cleanStr(body.nif || '', 80),
            cleanStr(body.nis || '', 80), cleanStr(body.ai || '', 80),
            stars,
            body.taxEnabled === false ? 0 : 1,
            finiteNum(body.taxRate, 0, 100, 9),
            body.taxIncluded === false ? 0 : 1,
            body.stayTaxEnabled === false ? 0 : 1,
            finiteNonNegInt(body.stayTax, 100),
            body.stampDutyEnabled === false ? 0 : 1,
            body.stampDutyMode === 'custom' ? 'custom' : 'dz2026',
            cleanStr(body.invoicePrefix || 'FAC', 20) || 'FAC',
          ],
        )

        db.run(
          `INSERT INTO users (id, hotel_id, username, password_hash, full_name, role, is_active)
           VALUES (?, ?, ?, ?, ?, 'admin', 1)`,
          [adminId, hotelId, adminUsername, hashPassword(adminPassword), cleanStr(body.adminName || 'Propriétaire', 120)],
        )

        const extraUsers = Array.isArray(body.users) ? body.users : []
        for (const u of extraUsers) {
          const role = ROLES.includes(u.role) ? u.role : 'reception'
          const uname = cleanStr(u.username, 64)
          if (!uname || uname === adminUsername || String(u.password || '').length < 4) continue
          db.run(
            `INSERT INTO users (id, hotel_id, username, password_hash, full_name, role, is_active)
             VALUES (?, ?, ?, ?, ?, ?, 1)`,
            [uid('usr'), hotelId, uname, hashPassword(u.password), cleanStr(u.fullName || uname, 120), role],
          )
        }

        const stdTypeId = uid('rt')
        db.run(
          `INSERT INTO room_types (id, hotel_id, name_fr, name_ar, capacity, base_rate, single_rate, color)
           VALUES (?, ?, 'Standard', 'عادية', 2, ?, ?, '#3d6b54')`,
          [stdTypeId, hotelId, baseRate, Math.round(baseRate * 0.8)],
        )

        let roomCount = 0
        for (let f = 1; f <= floorsCount; f += 1) {
          const floorId = uid('fl')
          db.run(`INSERT INTO floors (id, hotel_id, number, label) VALUES (?, ?, ?, ?)`, [floorId, hotelId, f, `Étage ${f}`])
          for (let i = 1; i <= roomsPerFloor; i += 1) {
            const num = `${f}${String(i).padStart(2, '0')}`
            db.run(
              `INSERT INTO rooms (id, hotel_id, floor_id, type_id, number, capacity, condition, notes)
               VALUES (?, ?, ?, ?, ?, 2, 'ready', '')`,
              [`r${num}`, hotelId, floorId, stdTypeId, num],
            )
            roomCount += 1
          }
        }

        db.logAudit({ hotelId, userId: adminId, action: 'bootstrap', entityType: 'hotel', entityId: hotelId, detail: `${nameFr} (${roomCount} rooms)` })
        return { hotelId, adminId, roomCount }
      })

      sendJson(res, 201, {
        ok: true,
        hotel: db.get('SELECT * FROM hotels WHERE id = ?', [created.hotelId]),
        roomCount: created.roomCount,
      })
      return
    }

    // 3. Auth login (rate-limited)
    if (method === 'POST' && pathname === '/api/v2/auth/login') {
      const limit = loginLimiter.check(ip)
      if (!limit.allowed) {
        sendJson(res, 429, { error: 'TOO_MANY_ATTEMPTS', retryAfterSec: limit.retryAfterSec }, { 'Retry-After': String(limit.retryAfterSec) })
        return
      }
      const body = await readJsonBody(req)
      const username = cleanStr(body.username, 64)
      const password = String(body.password || '')
      const user = db.get('SELECT * FROM users WHERE username = ? AND is_active = 1', [username])
      if (!user || !verifyPassword(password, user.password_hash)) {
        loginLimiter.recordFail(ip)
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid username or password')
      }
      loginLimiter.clear(ip)
      const issued = tokens.sign(user)
      db.logAudit({ hotelId: user.hotel_id, userId: user.id, action: 'login', entityType: 'user', entityId: user.id, detail: user.username })
      sendJson(res, 200, {
        token: issued.token,
        expiresAt: issued.exp,
        user: {
          id: user.id,
          hotelId: user.hotel_id,
          username: user.username,
          fullName: user.full_name,
          role: user.role,
          permissions: rolePermissions(user.role),
        },
      })
      return
    }

    // 3b. Public HMAC-signed live RFC 5545 .ics calendar feed per room (zero guest PII)
    const publicIcalMatch = matchPath(pathname, '/api/v2/ical/rooms/:roomFile')
    if (method === 'GET' && publicIcalMatch && publicIcalMatch.roomFile.endsWith('.ics')) {
      const hotel = getHotel()
      if (!hotel) throw new HttpError(404, 'NOT_FOUND', 'Hotel not initialized')
      const roomId = cleanStr(publicIcalMatch.roomFile.slice(0, -4), 64)
      const feedToken = parsedUrl.searchParams.get('token') || ''
      if (!roomId || !verifyIcalToken(secret, hotel.id, roomId, feedToken)) {
        throw new HttpError(403, 'INVALID_FEED_TOKEN', 'Valid signed feed token is required')
      }
      const room = db.get('SELECT id, number, condition FROM rooms WHERE id = ? AND hotel_id = ?', [roomId, hotel.id])
      if (!room) throw new HttpError(404, 'ROOM_NOT_FOUND', 'Room not found')
      const roomStays = db.all(
        `SELECT id, check_in, check_out, status
         FROM reservations
         WHERE hotel_id = ? AND room_id = ? AND status IN ('option', 'confirmed', 'checked_in')
         ORDER BY check_in`,
        [hotel.id, room.id],
      )
      const icsBody = buildHubRoomIcal(room, roomStays, hotel.name_fr || 'HELYS Hotel')
      sendText(res, 200, icsBody, 'text/calendar; charset=utf-8', {
        'Content-Disposition': `inline; filename="helys-room-${room.number}.ics"`,
      })
      return
    }

    // All subsequent routes require authentication
    const { user, token } = requireAuth(req)
    const hotelId = user.hotel_id

    if (method === 'POST' && pathname === '/api/v2/auth/logout') {
      tokens.revoke(token)
      db.logAudit({ hotelId, userId: user.id, action: 'logout', entityType: 'user', entityId: user.id, detail: user.username })
      sendJson(res, 200, { ok: true })
      return
    }

    if (method === 'GET' && pathname === '/api/v2/auth/me') {
      sendJson(res, 200, {
        user: {
          id: user.id,
          hotelId,
          username: user.username,
          fullName: user.full_name,
          role: user.role,
          permissions: rolePermissions(user.role),
        },
      })
      return
    }

    // SSE real-time LAN event stream
    if (method === 'GET' && pathname === '/api/v2/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-HELYS-Hub': '2.0',
      })
      res.write(`event: connected\ndata: ${JSON.stringify({ at: Date.now(), role: user.role })}\n\n`)
      sseClients.add(res)
      const ping = setInterval(() => {
        try { res.write(': ping\n\n') } catch { clearInterval(ping); sseClients.delete(res) }
      }, 25_000)
      req.on('close', () => {
        clearInterval(ping)
        sseClients.delete(res)
      })
      return
    }

    // Full synchronized hotel state snapshot (for React V2 LAN clients)
    if (method === 'GET' && pathname === '/api/v2/state') {
      const snap = db.exportHotelState(hotelId)
      sendJson(res, 200, {
        ok: true,
        version: snap.version,
        updatedAt: snap.updatedAt,
        updatedBy: snap.updatedBy,
        data: snap.data,
      })
      return
    }

    if (method === 'PUT' && pathname === '/api/v2/state') {
      requirePerm(
        user,
        'editStay', 'settingsWrite', 'housekeeping', 'maintenance', 'maintenanceReport',
        'restaurant', 'cashClose', 'billing', 'complaints',
      )
      const body = await readJsonBody(req)
      const payload = body?.data && typeof body.data === 'object' ? body.data : null
      if (!payload || !payload.settings || !Array.isArray(payload.rooms)) {
        throw new HttpError(400, 'INVALID_STATE', 'Valid hotel state payload (settings + rooms) is required')
      }
      const headerVer = req.headers['if-match'] ? Number(String(req.headers['if-match']).replace(/"/g, '')) : null
      const expectedVersion = body.expectedVersion != null ? Number(body.expectedVersion) : headerVer
      const result = db.saveHotelState(hotelId, payload, {
        expectedVersion: Number.isFinite(expectedVersion) ? expectedVersion : null,
        updatedBy: user.username,
        hashPassword,
      })
      if (result.conflict) {
        sendJson(res, 409, {
          error: 'VERSION_CONFLICT',
          message: 'Remote state has been updated by another desk',
          current: result.current,
        })
        return
      }
      broadcast('state.updated', {
        version: result.version,
        by: user.username,
        clientId: cleanStr(body.clientId || '', 64),
      })
      sendJson(res, 200, { ok: true, version: result.version, updatedAt: result.updatedAt })
      return
    }

    // Hotel settings
    if (method === 'GET' && pathname === '/api/v2/hotel') {
      const hotel = db.get('SELECT * FROM hotels WHERE id = ?', [hotelId])
      sendJson(res, 200, { hotel })
      return
    }

    if (method === 'PATCH' && pathname === '/api/v2/hotel') {
      requirePerm(user, 'settingsWrite')
      const body = await readJsonBody(req)
      const cur = db.get('SELECT * FROM hotels WHERE id = ?', [hotelId])
      if (!cur) throw new HttpError(404, 'NOT_FOUND', 'Hotel not found')
      db.run(
        `UPDATE hotels SET
           name_fr = ?, name_ar = ?, address_fr = ?, address_ar = ?, phone = ?, email = ?,
           rc = ?, nif = ?, nis = ?, ai = ?, stars = ?, tax_enabled = ?, tax_rate = ?,
           tax_included = ?, stay_tax_enabled = ?, stay_tax = ?, stamp_duty_enabled = ?,
           stamp_duty_mode = ?, invoice_prefix = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [
          body.nameFr != null ? cleanStr(body.nameFr, 160) : cur.name_fr,
          body.nameAr != null ? cleanStr(body.nameAr, 160) : cur.name_ar,
          body.addressFr != null ? cleanStr(body.addressFr, 240) : cur.address_fr,
          body.addressAr != null ? cleanStr(body.addressAr, 240) : cur.address_ar,
          body.phone != null ? cleanStr(body.phone, 60) : cur.phone,
          body.email != null ? cleanStr(body.email, 120) : cur.email,
          body.rc != null ? cleanStr(body.rc, 80) : cur.rc,
          body.nif != null ? cleanStr(body.nif, 80) : cur.nif,
          body.nis != null ? cleanStr(body.nis, 80) : cur.nis,
          body.ai != null ? cleanStr(body.ai, 80) : cur.ai,
          body.stars != null ? Math.min(5, Math.max(1, finitePosInt(body.stars, cur.stars))) : cur.stars,
          body.taxEnabled != null ? (body.taxEnabled ? 1 : 0) : cur.tax_enabled,
          body.taxRate != null ? finiteNum(body.taxRate, 0, 100, cur.tax_rate) : cur.tax_rate,
          body.taxIncluded != null ? (body.taxIncluded ? 1 : 0) : cur.tax_included,
          body.stayTaxEnabled != null ? (body.stayTaxEnabled ? 1 : 0) : cur.stay_tax_enabled,
          body.stayTax != null ? finiteNonNegInt(body.stayTax, cur.stay_tax) : cur.stay_tax,
          body.stampDutyEnabled != null ? (body.stampDutyEnabled ? 1 : 0) : cur.stamp_duty_enabled,
          body.stampDutyMode === 'custom' ? 'custom' : (body.stampDutyMode === 'dz2026' ? 'dz2026' : cur.stamp_duty_mode),
          body.invoicePrefix != null ? (cleanStr(body.invoicePrefix, 20) || cur.invoice_prefix) : cur.invoice_prefix,
          hotelId,
        ],
      )
      db.logAudit({ hotelId, userId: user.id, action: 'update_hotel', entityType: 'hotel', entityId: hotelId, detail: 'Updated hotel fiscal/legal settings' })
      broadcast('hotel.changed', { hotelId })
      sendJson(res, 200, { hotel: db.get('SELECT * FROM hotels WHERE id = ?', [hotelId]) })
      return
    }

    // Rooms (zero financial rates exposed — safe for housekeeping & maintenance)
    if (method === 'GET' && pathname === '/api/v2/rooms') {
      const rooms = db.all(
        `SELECT r.id, r.number, r.floor_id, r.type_id, r.capacity, r.condition, r.notes,
                rt.name_fr AS type_name_fr, rt.name_ar AS type_name_ar
         FROM rooms r
         LEFT JOIN room_types rt ON rt.id = r.type_id
         WHERE r.hotel_id = ?
         ORDER BY r.number`,
        [hotelId],
      )
      sendJson(res, 200, { rooms })
      return
    }

    const roomMatch = matchPath(pathname, '/api/v2/rooms/:id')
    if (method === 'PATCH' && roomMatch) {
      requirePerm(user, 'housekeeping', 'editStay', 'maintenance')
      const body = await readJsonBody(req)
      const room = db.get('SELECT * FROM rooms WHERE id = ? AND hotel_id = ?', [roomMatch.id, hotelId])
      if (!room) throw new HttpError(404, 'NOT_FOUND', 'Room not found')
      const nextCond = body.condition != null ? String(body.condition) : room.condition
      if (!['ready', 'inspected', 'dirty', 'cleaning', 'ooo'].includes(nextCond)) {
        throw new HttpError(400, 'INVALID_CONDITION', 'Invalid room condition')
      }
      const nextNotes = body.notes != null ? cleanStr(body.notes, 300) : room.notes
      db.run('UPDATE rooms SET condition = ?, notes = ? WHERE id = ? AND hotel_id = ?', [nextCond, nextNotes, room.id, hotelId])
      db.logAudit({ hotelId, userId: user.id, action: 'room_condition', entityType: 'room', entityId: room.id, detail: `${room.number}: ${room.condition} -> ${nextCond}` })
      broadcast('room.changed', { roomId: room.id, condition: nextCond })
      sendJson(res, 200, { room: db.get('SELECT * FROM rooms WHERE id = ?', [room.id]) })
      return
    }

    // Guests
    if (method === 'GET' && pathname === '/api/v2/guests') {
      requirePerm(user, 'editStay', 'stayRead', 'billing')
      const guests = db.all('SELECT * FROM guests WHERE hotel_id = ? ORDER BY last_name, first_name', [hotelId])
      sendJson(res, 200, { guests })
      return
    }

    if (method === 'POST' && pathname === '/api/v2/guests') {
      requirePerm(user, 'editStay')
      const body = await readJsonBody(req)
      const firstName = cleanStr(body.firstName, 100)
      const lastName = cleanStr(body.lastName, 100)
      if (!firstName && !lastName) throw new HttpError(400, 'INVALID_INPUT', 'firstName or lastName is required')
      const idType = ['cin', 'passport', 'driver', 'other'].includes(body.idType) ? body.idType : 'cin'
      const id = cleanStr(body.id, 64) || uid('g')
      db.run(
        `INSERT INTO guests (id, hotel_id, first_name, last_name, phone, email, id_type, id_number, nationality, birth_date, city, country, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, hotelId, firstName || 'Client', lastName, cleanStr(body.phone, 60), cleanStr(body.email, 120),
          idType, cleanStr(body.idNumber, 80), cleanStr(body.nationality || 'Algérienne', 80),
          cleanStr(body.birthDate, 20), cleanStr(body.city, 80), cleanStr(body.country || 'Algérie', 80),
          cleanStr(body.notes, 300),
        ],
      )
      db.logAudit({ hotelId, userId: user.id, action: 'create_guest', entityType: 'guest', entityId: id, detail: `${firstName} ${lastName}`.trim() })
      sendJson(res, 201, { guest: db.get('SELECT * FROM guests WHERE id = ?', [id]) })
      return
    }

    // Reservations list & atomic creation (anti-double-booking via room_allocations)
    if (method === 'GET' && pathname === '/api/v2/reservations') {
      requirePerm(user, 'editStay', 'stayRead', 'billing')
      const reservations = db.all(
        `SELECT r.*, g.first_name, g.last_name, rm.number AS room_number
         FROM reservations r
         JOIN guests g ON g.id = r.guest_id
         JOIN rooms rm ON rm.id = r.room_id
         WHERE r.hotel_id = ?
         ORDER BY r.check_in DESC, r.created_at DESC`,
        [hotelId],
      )
      sendJson(res, 200, { reservations })
      return
    }

    if (method === 'POST' && pathname === '/api/v2/reservations') {
      requirePerm(user, 'editStay')
      const body = await readJsonBody(req)
      const guestId = cleanStr(body.guestId, 64)
      const roomId = cleanStr(body.roomId, 64)
      const checkIn = cleanStr(body.checkIn, 10)
      const checkOut = cleanStr(body.checkOut, 10)
      if (!guestId || !roomId || !isIsoDate(checkIn) || !isIsoDate(checkOut) || checkOut <= checkIn) {
        throw new HttpError(400, 'INVALID_INPUT', 'Valid guestId, roomId, checkIn and checkOut (> checkIn) are required')
      }
      const room = db.get('SELECT * FROM rooms WHERE id = ? AND hotel_id = ?', [roomId, hotelId])
      if (!room) throw new HttpError(404, 'ROOM_NOT_FOUND', 'Room not found')
      if (room.condition === 'ooo') throw new HttpError(409, 'ROOM_OUT_OF_SERVICE', 'Room is out of service')
      const guest = db.get('SELECT id FROM guests WHERE id = ? AND hotel_id = ?', [guestId, hotelId])
      if (!guest) throw new HttpError(404, 'GUEST_NOT_FOUND', 'Guest not found')

      const status = ['option', 'confirmed'].includes(body.status) ? body.status : 'confirmed'
      const mealPlan = ['ro', 'bb', 'hb', 'fb'].includes(body.mealPlan) ? body.mealPlan : 'bb'
      const adults = finitePosInt(body.adults, 1)
      const children = finiteNonNegInt(body.children, 0)
      const rt = db.get('SELECT base_rate FROM room_types WHERE id = ?', [room.type_id])
      const nightlyRate = finiteNonNegInt(body.nightlyRate ?? body.rate, rt?.base_rate || 0)
      const discPct = finiteNum(body.discountPct, 0, 100, 0)
      const discAmt = finiteNonNegInt(body.discountAmount, 0)
      const resId = uid('res')

      try {
        db.transaction(() => {
          db.run(
            `INSERT INTO reservations (
               id, hotel_id, guest_id, company_id, room_id, check_in, check_out, status,
               adults, children, meal_plan, nightly_rate, discount_pct, discount_amount, discount_reason, source, notes
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              resId, hotelId, guestId, body.companyId ? cleanStr(body.companyId, 64) : null,
              roomId, checkIn, checkOut, status, adults, children, mealPlan, nightlyRate,
              discPct, discAmt, cleanStr(body.discountReason, 200), cleanStr(body.source || 'direct', 40),
              cleanStr(body.notes, 500),
            ],
          )
          db.allocateRoomNights(resId, roomId, checkIn, checkOut)
          getOrCreateFolio(resId)
          db.logAudit({ hotelId, userId: user.id, action: 'create_reservation', entityType: 'reservation', entityId: resId, detail: `Room ${room.number} ${checkIn}→${checkOut}` })
        })
      } catch (err) {
        if (/UNIQUE constraint failed: room_allocations/i.test(String(err?.message))) {
          throw new HttpError(409, 'ROOM_CONFLICT', 'Room is already booked for one or more selected nights')
        }
        throw err
      }

      broadcast('reservation.changed', { reservationId: resId, action: 'created' })
      sendJson(res, 201, { reservation: db.get('SELECT * FROM reservations WHERE id = ?', [resId]) })
      return
    }

    // Update reservation with optimistic concurrency (version / If-Match)
    const resMatch = matchPath(pathname, '/api/v2/reservations/:id')
    if (method === 'PATCH' && resMatch) {
      requirePerm(user, 'editStay')
      const body = await readJsonBody(req)
      const existing = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [resMatch.id, hotelId])
      if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      const sentVersion = body.version != null ? Number(body.version) : (req.headers['if-match'] ? Number(String(req.headers['if-match']).replace(/"/g, '')) : null)
      if (sentVersion != null && sentVersion !== existing.version) {
        throw new HttpError(409, 'VERSION_CONFLICT', `Stale reservation version (expected ${existing.version}, got ${sentVersion})`)
      }
      const nextRoomId = body.roomId ? cleanStr(body.roomId, 64) : existing.room_id
      const nextCheckIn = body.checkIn ? cleanStr(body.checkIn, 10) : existing.check_in
      const nextCheckOut = body.checkOut ? cleanStr(body.checkOut, 10) : existing.check_out
      if (!isIsoDate(nextCheckIn) || !isIsoDate(nextCheckOut) || nextCheckOut <= nextCheckIn) {
        throw new HttpError(400, 'INVALID_DATES', 'checkOut must be after checkIn')
      }
      const nextRate = body.nightlyRate != null ? finiteNonNegInt(body.nightlyRate, existing.nightly_rate) : existing.nightly_rate
      const nextStatus = body.status != null ? String(body.status) : existing.status
      if (!['option', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show'].includes(nextStatus)) {
        throw new HttpError(400, 'INVALID_STATUS', 'Invalid reservation status')
      }

      try {
        db.transaction(() => {
          db.run(
            `UPDATE reservations SET
               room_id = ?, check_in = ?, check_out = ?, status = ?, nightly_rate = ?,
               notes = ?, version = version + 1, updated_at = datetime('now')
             WHERE id = ? AND hotel_id = ?`,
            [
              nextRoomId, nextCheckIn, nextCheckOut, nextStatus, nextRate,
              body.notes != null ? cleanStr(body.notes, 500) : existing.notes,
              existing.id, hotelId,
            ],
          )
          if (['option', 'confirmed', 'checked_in'].includes(nextStatus)) {
            db.allocateRoomNights(existing.id, nextRoomId, nextCheckIn, nextCheckOut)
          } else {
            db.releaseRoomNights(existing.id)
          }
          db.logAudit({ hotelId, userId: user.id, action: 'update_reservation', entityType: 'reservation', entityId: existing.id, detail: `v${existing.version + 1} ${nextCheckIn}→${nextCheckOut}` })
        })
      } catch (err) {
        if (/UNIQUE constraint failed: room_allocations/i.test(String(err?.message))) {
          throw new HttpError(409, 'ROOM_CONFLICT', 'Room is already booked for the updated dates')
        }
        throw err
      }

      broadcast('reservation.changed', { reservationId: existing.id, action: 'updated' })
      sendJson(res, 200, { reservation: db.get('SELECT * FROM reservations WHERE id = ?', [existing.id]) })
      return
    }

    // Check-in
    const checkinMatch = matchPath(pathname, '/api/v2/reservations/:id/checkin')
    if (method === 'POST' && checkinMatch) {
      requirePerm(user, 'checkInOut')
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [checkinMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      if (!['option', 'confirmed'].includes(stay.status)) {
        throw new HttpError(409, 'INVALID_TRANSITION', `Cannot check in reservation in status ${stay.status}`)
      }
      const room = db.get('SELECT * FROM rooms WHERE id = ?', [stay.room_id])
      if (room?.condition === 'ooo') throw new HttpError(409, 'ROOM_OUT_OF_SERVICE', 'Room is out of service')
      const occupied = db.get(`SELECT id FROM reservations WHERE room_id = ? AND status = 'checked_in' AND id != ?`, [stay.room_id, stay.id])
      if (occupied) throw new HttpError(409, 'ROOM_OCCUPIED', 'Room already has an in-house guest')

      db.transaction(() => {
        db.run(
          `UPDATE reservations SET status = 'checked_in', checked_in_at = datetime('now'), version = version + 1, updated_at = datetime('now')
           WHERE id = ?`,
          [stay.id],
        )
        db.logAudit({ hotelId, userId: user.id, action: 'checkin', entityType: 'reservation', entityId: stay.id, detail: `Room ${room?.number || stay.room_id}` })
      })
      broadcast('reservation.changed', { reservationId: stay.id, action: 'checkin' })
      sendJson(res, 200, { reservation: db.get('SELECT * FROM reservations WHERE id = ?', [stay.id]) })
      return
    }

    // Check-out
    const checkoutMatch = matchPath(pathname, '/api/v2/reservations/:id/checkout')
    if (method === 'POST' && checkoutMatch) {
      requirePerm(user, 'checkInOut')
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [checkoutMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      if (stay.status !== 'checked_in') {
        throw new HttpError(409, 'INVALID_TRANSITION', 'Only checked_in reservations can be checked out')
      }
      db.transaction(() => {
        db.run(
          `UPDATE reservations SET status = 'checked_out', checked_out_at = datetime('now'), version = version + 1, updated_at = datetime('now')
           WHERE id = ?`,
          [stay.id],
        )
        db.releaseRoomNights(stay.id)
        db.run(`UPDATE rooms SET condition = 'dirty' WHERE id = ?`, [stay.room_id])
        db.run(
          `INSERT INTO housekeeping_tasks (id, room_id, task_date, status, notes)
           VALUES (?, ?, ?, 'todo', ?)`,
          [uid('hk'), stay.room_id, todayISO(), 'Check-out cleaning'],
        )
        db.logAudit({ hotelId, userId: user.id, action: 'checkout', entityType: 'reservation', entityId: stay.id, detail: `Room ${stay.room_id} marked dirty` })
      })
      broadcast('reservation.changed', { reservationId: stay.id, action: 'checkout' })
      broadcast('room.changed', { roomId: stay.room_id, condition: 'dirty' })
      sendJson(res, 200, { reservation: db.get('SELECT * FROM reservations WHERE id = ?', [stay.id]) })
      return
    }

    // Folio (authoritative server-side calculation)
    const folioMatch = matchPath(pathname, '/api/v2/reservations/:id/folio')
    if (method === 'GET' && folioMatch) {
      requirePerm(user, 'billing')
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [folioMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      const hotel = db.get('SELECT * FROM hotels WHERE id = ?', [hotelId])
      const fol = getOrCreateFolio(stay.id)
      const lines = db.all('SELECT * FROM folio_lines WHERE folio_id = ? ORDER BY line_date, created_at', [fol.id])
      const payments = db.all('SELECT * FROM payments WHERE folio_id = ? ORDER BY pay_date, created_at', [fol.id])
      const invoice = db.get('SELECT * FROM invoices WHERE folio_id = ?', [fol.id])
      const summary = computeReservationFolio(stay, hotel, lines, payments)
      sendJson(res, 200, { folio: fol, summary, lines, payments, invoice })
      return
    }

    // Add folio charge
    const chargeMatch = matchPath(pathname, '/api/v2/reservations/:id/charges')
    if (method === 'POST' && chargeMatch) {
      requirePerm(user, 'billing')
      const body = await readJsonBody(req)
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [chargeMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      const unitAmount = finiteNonNegInt(body.unitAmount ?? body.amount)
      const qty = finiteNum(body.qty ?? 1, 0.01, 1000, null)
      const description = cleanStr(body.description ?? body.desc, 160)
      if (unitAmount === null || qty === null || !description) {
        throw new HttpError(400, 'INVALID_INPUT', 'Valid description, qty (>0), and unitAmount (>=0) are required')
      }
      const category = ['room', 'meal', 'fb', 'extra', 'fee', 'discount'].includes(body.category) ? body.category : 'extra'
      const lineDate = isIsoDate(body.date) ? body.date : todayISO()
      const lineId = uid('fl')

      db.transaction(() => {
        const fol = getOrCreateFolio(stay.id)
        db.run(
          `INSERT INTO folio_lines (id, folio_id, line_date, category, description, qty, unit_amount, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [lineId, fol.id, lineDate, category, description, qty, unitAmount, user.id],
        )
        db.logAudit({ hotelId, userId: user.id, action: 'add_charge', entityType: 'folio_line', entityId: lineId, detail: `${description} (${qty} x ${unitAmount} DA)` })
      })
      broadcast('folio.changed', { reservationId: stay.id })
      sendJson(res, 201, { line: db.get('SELECT * FROM folio_lines WHERE id = ?', [lineId]) })
      return
    }

    // Record idempotent payment (with bankRef check & closed-day immutability)
    const payMatch = matchPath(pathname, '/api/v2/reservations/:id/payments')
    if (method === 'POST' && payMatch) {
      requirePerm(user, 'billing')
      const body = await readJsonBody(req)
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [payMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      const amount = finitePosInt(body.amount)
      if (!amount) throw new HttpError(400, 'INVALID_AMOUNT', 'Payment amount must be a positive integer')
      const payMethod = String(body.method || 'cash').toLowerCase()
      if (!['cash', 'card', 'cheque', 'transfer', 'other'].includes(payMethod)) {
        throw new HttpError(400, 'INVALID_METHOD', 'Unsupported payment method')
      }
      const bankRef = cleanStr(body.bankRef ?? body.ref, 80)
      if ((payMethod === 'cheque' || payMethod === 'transfer') && !bankRef) {
        throw new HttpError(400, 'BANK_REF_REQUIRED', 'Bank reference is required for cheque and transfer payments')
      }
      const payDate = isIsoDate(body.date) ? body.date : todayISO()
      const idempotencyKey = cleanStr(body.idempotencyKey, 80) || uid('ik')

      // Check idempotent replay first
      const existingPay = db.get('SELECT * FROM payments WHERE idempotency_key = ?', [idempotencyKey])
      if (existingPay) {
        sendJson(res, 200, { payment: existingPay, replayed: true })
        return
      }
      if (isShiftClosed(hotelId, payDate)) {
        throw new HttpError(409, 'DAY_CLOSED', `Cash shift for ${payDate} is already closed`)
      }

      const payId = uid('pay')
      const result = db.transaction(() => {
        const fol = getOrCreateFolio(stay.id)
        db.run(
          `INSERT INTO payments (id, folio_id, idempotency_key, pay_date, method, amount, bank_ref, reason, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [payId, fol.id, idempotencyKey, payDate, payMethod, amount, bankRef, cleanStr(body.note || '', 200), user.id],
        )
        const hotel = db.get('SELECT * FROM hotels WHERE id = ?', [hotelId])
        const lines = db.all('SELECT * FROM folio_lines WHERE folio_id = ?', [fol.id])
        const pays = db.all('SELECT * FROM payments WHERE folio_id = ?', [fol.id])
        const summary = computeReservationFolio(stay, hotel, lines, pays)
        if (summary.due <= 0) {
          db.run(`UPDATE folios SET status = 'settled' WHERE id = ?`, [fol.id])
        }
        db.logAudit({ hotelId, userId: user.id, action: 'payment', entityType: 'payment', entityId: payId, detail: `${amount} DA (${payMethod})${bankRef ? ` ref:${bankRef}` : ''}` })
        return { payment: db.get('SELECT * FROM payments WHERE id = ?', [payId]), summary }
      })

      broadcast('payment.recorded', { reservationId: stay.id, paymentId: payId })
      sendJson(res, 201, { ...result, replayed: false })
      return
    }

    // Non-destructive payment reversal
    const revMatch = matchPath(pathname, '/api/v2/reservations/:id/payments/:payId/reverse')
    if (method === 'POST' && revMatch) {
      requirePerm(user, 'billing')
      const body = await readJsonBody(req)
      const reason = cleanStr(body.reason, 200)
      if (!reason) throw new HttpError(400, 'REASON_REQUIRED', 'Reversal reason is required')
      const revDate = todayISO()
      if (isShiftClosed(hotelId, revDate)) {
        throw new HttpError(409, 'DAY_CLOSED', `Cash shift for ${revDate} is already closed`)
      }
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [revMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      const fol = getOrCreateFolio(stay.id)
      const orig = db.get('SELECT * FROM payments WHERE id = ? AND folio_id = ?', [revMatch.payId, fol.id])
      if (!orig || orig.amount <= 0) throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'Original positive payment not found')
      const alreadyRev = db.get('SELECT id FROM payments WHERE reversed_payment_id = ?', [orig.id])
      if (alreadyRev) throw new HttpError(409, 'ALREADY_REVERSED', 'This payment has already been reversed')

      const revId = uid('rev')
      db.transaction(() => {
        db.run(
          `INSERT INTO payments (id, folio_id, idempotency_key, pay_date, method, amount, bank_ref, reversed_payment_id, reason, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [revId, fol.id, `rev_${orig.id}`, revDate, orig.method, -Math.abs(orig.amount), orig.bank_ref, orig.id, reason, user.id],
        )
        db.run(`UPDATE folios SET status = 'open' WHERE id = ?`, [fol.id])
        db.logAudit({ hotelId, userId: user.id, action: 'reverse_payment', entityType: 'payment', entityId: revId, detail: `Reversed ${orig.id} (-${Math.abs(orig.amount)} DA): ${reason}` })
      })
      broadcast('payment.recorded', { reservationId: stay.id, paymentId: revId, reversal: true })
      sendJson(res, 201, { reversal: db.get('SELECT * FROM payments WHERE id = ?', [revId]) })
      return
    }

    // Sequential immutable invoice issuance & reprint counter
    const invMatch = matchPath(pathname, '/api/v2/reservations/:id/invoice')
    if (method === 'POST' && invMatch) {
      requirePerm(user, 'billing')
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [invMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')

      const invoice = db.transaction(() => {
        const fol = getOrCreateFolio(stay.id)
        const existing = db.get('SELECT * FROM invoices WHERE folio_id = ?', [fol.id])
        if (existing) {
          db.run('UPDATE invoices SET print_count = print_count + 1 WHERE id = ?', [existing.id])
          const updated = db.get('SELECT * FROM invoices WHERE id = ?', [existing.id])
          db.logAudit({ hotelId, userId: user.id, action: 'invoice_reprint', entityType: 'invoice', entityId: updated.id, detail: `${updated.invoice_no} COPIE #${updated.print_count}` })
          return updated
        }
        const hotel = db.get('SELECT * FROM hotels WHERE id = ?', [hotelId])
        const nextSeq = Number(hotel.invoice_seq || 0) + 1
        const year = todayISO().slice(0, 4)
        const invoiceNo = formatInvoiceNo(nextSeq, hotel.invoice_prefix, year)
        const lines = db.all('SELECT * FROM folio_lines WHERE folio_id = ?', [fol.id])
        const pays = db.all('SELECT * FROM payments WHERE folio_id = ?', [fol.id])
        const fo = computeReservationFolio(stay, hotel, lines, pays)
        const invId = uid('inv')

        db.run('UPDATE hotels SET invoice_seq = ? WHERE id = ?', [nextSeq, hotelId])
        db.run(
          `INSERT INTO invoices (id, hotel_id, folio_id, invoice_no, issued_by, total_ht, total_tva, stay_tax, stamp_duty, total_ttc, print_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [invId, hotelId, fol.id, invoiceNo, user.id, fo.ht, fo.tva, fo.stayTax, fo.stamp, fo.gross + fo.stamp],
        )
        db.logAudit({ hotelId, userId: user.id, action: 'invoice_issued', entityType: 'invoice', entityId: invId, detail: `${invoiceNo} ORIGINAL (${fo.gross + fo.stamp} DA)` })
        return db.get('SELECT * FROM invoices WHERE id = ?', [invId])
      })

      sendJson(res, 200, { invoice, copyLabel: invoice.print_count > 1 ? `COPIE #${invoice.print_count}` : 'ORIGINAL' })
      return
    }

    // Foreign guest 24h declaration (Law 08-11 Art. 29)
    const fdMatch = matchPath(pathname, '/api/v2/reservations/:id/foreign-declaration')
    if (method === 'POST' && fdMatch) {
      requirePerm(user, 'checkInOut', 'editStay')
      const body = await readJsonBody(req)
      const stay = db.get('SELECT id FROM reservations WHERE id = ? AND hotel_id = ?', [fdMatch.id, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')
      const channel = ['police', 'gendarmerie', 'commune'].includes(body.channel) ? body.channel : 'police'
      const filingRef = cleanStr(body.ref ?? body.filingRef, 120)
      const existing = db.get('SELECT id FROM foreigner_declarations WHERE reservation_id = ?', [stay.id])
      db.transaction(() => {
        if (existing) {
          db.run(`UPDATE foreigner_declarations SET channel = ?, filing_ref = ?, declared_by = ?, declared_at = datetime('now') WHERE id = ?`, [channel, filingRef, user.id, existing.id])
        } else {
          db.run(
            `INSERT INTO foreigner_declarations (id, reservation_id, channel, filing_ref, declared_by)
             VALUES (?, ?, ?, ?, ?)`,
            [uid('fd'), stay.id, channel, filingRef, user.id],
          )
        }
        db.logAudit({ hotelId, userId: user.id, action: 'foreign_declared', entityType: 'reservation', entityId: stay.id, detail: `${channel}${filingRef ? ` · ${filingRef}` : ''}` })
      })
      sendJson(res, 200, { declaration: db.get('SELECT * FROM foreigner_declarations WHERE reservation_id = ?', [stay.id]) })
      return
    }

    // Housekeeping tasks (zero financial data)
    if (method === 'GET' && pathname === '/api/v2/housekeeping') {
      requirePerm(user, 'housekeeping', 'editStay')
      const tasks = db.all(
        `SELECT t.*, r.number AS room_number, r.condition AS room_condition
         FROM housekeeping_tasks t
         JOIN rooms r ON r.id = t.room_id
         WHERE r.hotel_id = ?
         ORDER BY t.task_date DESC, t.updated_at DESC`,
        [hotelId],
      )
      sendJson(res, 200, { tasks })
      return
    }

    if (method === 'POST' && pathname === '/api/v2/housekeeping') {
      requirePerm(user, 'housekeeping', 'editStay')
      const body = await readJsonBody(req)
      const room = db.get('SELECT id, number FROM rooms WHERE id = ? AND hotel_id = ?', [cleanStr(body.roomId, 64), hotelId])
      if (!room) throw new HttpError(404, 'ROOM_NOT_FOUND', 'Room not found')
      const id = uid('hk')
      const status = ['todo', 'in_progress', 'done', 'inspected'].includes(body.status) ? body.status : 'todo'
      db.run(
        `INSERT INTO housekeeping_tasks (id, room_id, task_date, status, assigned_to, notes)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, room.id, isIsoDate(body.date) ? body.date : todayISO(), status, body.assignedTo ? cleanStr(body.assignedTo, 64) : null, cleanStr(body.notes, 240)],
      )
      broadcast('housekeeping.changed', { taskId: id, roomId: room.id })
      sendJson(res, 201, { task: db.get('SELECT * FROM housekeeping_tasks WHERE id = ?', [id]) })
      return
    }

    const hkMatch = matchPath(pathname, '/api/v2/housekeeping/:id')
    if (method === 'PATCH' && hkMatch) {
      requirePerm(user, 'housekeeping', 'editStay')
      const body = await readJsonBody(req)
      const task = db.get(
        `SELECT t.*, r.hotel_id FROM housekeeping_tasks t JOIN rooms r ON r.id = t.room_id WHERE t.id = ? AND r.hotel_id = ?`,
        [hkMatch.id, hotelId],
      )
      if (!task) throw new HttpError(404, 'NOT_FOUND', 'Housekeeping task not found')
      const status = ['todo', 'in_progress', 'done', 'inspected'].includes(body.status) ? body.status : task.status
      db.transaction(() => {
        db.run(`UPDATE housekeeping_tasks SET status = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`, [status, body.notes != null ? cleanStr(body.notes, 240) : task.notes, task.id])
        if (status === 'done') db.run(`UPDATE rooms SET condition = 'ready' WHERE id = ? AND condition != 'ooo'`, [task.room_id])
        if (status === 'inspected') db.run(`UPDATE rooms SET condition = 'inspected' WHERE id = ? AND condition != 'ooo'`, [task.room_id])
        if (status === 'in_progress') db.run(`UPDATE rooms SET condition = 'cleaning' WHERE id = ? AND condition != 'ooo'`, [task.room_id])
      })
      broadcast('housekeeping.changed', { taskId: task.id, roomId: task.room_id, status })
      sendJson(res, 200, { task: db.get('SELECT * FROM housekeeping_tasks WHERE id = ?', [task.id]) })
      return
    }

    // Maintenance tickets
    if (method === 'GET' && pathname === '/api/v2/maintenance') {
      requirePerm(user, 'maintenance', 'maintenanceReport', 'editStay')
      const tickets = db.all(
        `SELECT m.*, r.number AS room_number
         FROM maintenance_tickets m
         LEFT JOIN rooms r ON r.id = m.room_id
         WHERE r.hotel_id = ? OR m.room_id IS NULL
         ORDER BY m.created_at DESC`,
        [hotelId],
      )
      sendJson(res, 200, { tickets })
      return
    }

    if (method === 'POST' && pathname === '/api/v2/maintenance') {
      requirePerm(user, 'maintenance', 'maintenanceReport', 'editStay')
      const body = await readJsonBody(req)
      const description = cleanStr(body.description, 400)
      if (!description) throw new HttpError(400, 'INVALID_INPUT', 'description is required')
      const roomId = body.roomId ? cleanStr(body.roomId, 64) : null
      if (roomId && !db.get('SELECT id FROM rooms WHERE id = ? AND hotel_id = ?', [roomId, hotelId])) {
        throw new HttpError(404, 'ROOM_NOT_FOUND', 'Room not found')
      }
      const priority = ['low', 'normal', 'urgent'].includes(body.priority) ? body.priority : 'normal'
      const blocksRoom = body.blocksRoom ? 1 : 0
      const id = uid('mnt')
      db.transaction(() => {
        db.run(
          `INSERT INTO maintenance_tickets (id, room_id, category, priority, blocks_room, description, status, created_by)
           VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
          [id, roomId, cleanStr(body.category || 'other', 40), priority, blocksRoom, description, user.id],
        )
        if (blocksRoom && roomId) {
          db.run(`UPDATE rooms SET condition = 'ooo' WHERE id = ?`, [roomId])
        }
        db.logAudit({ hotelId, userId: user.id, action: 'maintenance_create', entityType: 'maintenance', entityId: id, detail: description.slice(0, 80) })
      })
      broadcast('maintenance.changed', { ticketId: id, roomId })
      sendJson(res, 201, { ticket: db.get('SELECT * FROM maintenance_tickets WHERE id = ?', [id]) })
      return
    }

    const mntMatch = matchPath(pathname, '/api/v2/maintenance/:id')
    if (method === 'PATCH' && mntMatch) {
      requirePerm(user, 'maintenance', 'editStay')
      const body = await readJsonBody(req)
      const ticket = db.get(
        `SELECT m.*
         FROM maintenance_tickets m
         LEFT JOIN rooms r ON r.id = m.room_id
         WHERE m.id = ? AND (r.hotel_id = ? OR m.room_id IS NULL)`,
        [mntMatch.id, hotelId],
      )
      if (!ticket) throw new HttpError(404, 'NOT_FOUND', 'Ticket not found')
      const status = ['open', 'in_progress', 'resolved'].includes(body.status) ? body.status : ticket.status
      db.transaction(() => {
        db.run(
          `UPDATE maintenance_tickets SET status = ?, resolved_at = CASE WHEN ? = 'resolved' THEN datetime('now') ELSE resolved_at END WHERE id = ?`,
          [status, status, ticket.id],
        )
        if (status === 'resolved' && ticket.blocks_room && ticket.room_id) {
          const otherBlock = db.get(`SELECT id FROM maintenance_tickets WHERE room_id = ? AND blocks_room = 1 AND status != 'resolved' AND id != ?`, [ticket.room_id, ticket.id])
          if (!otherBlock) db.run(`UPDATE rooms SET condition = 'dirty' WHERE id = ? AND condition = 'ooo'`, [ticket.room_id])
        }
      })
      broadcast('maintenance.changed', { ticketId: ticket.id, status })
      sendJson(res, 200, { ticket: db.get('SELECT * FROM maintenance_tickets WHERE id = ?', [ticket.id]) })
      return
    }

    // Complaints register (Law 99-01 Art. 67)
    if (method === 'GET' && pathname === '/api/v2/complaints') {
      requirePerm(user, 'complaints', 'auditRead')
      const complaints = db.all('SELECT * FROM complaints WHERE hotel_id = ? ORDER BY created_at DESC', [hotelId])
      sendJson(res, 200, { complaints })
      return
    }

    if (method === 'POST' && pathname === '/api/v2/complaints') {
      requirePerm(user, 'complaints')
      const body = await readJsonBody(req)
      const description = cleanStr(body.description, 500)
      if (!description) throw new HttpError(400, 'INVALID_INPUT', 'description is required')
      const id = uid('cmp')
      db.transaction(() => {
        db.run(
          `INSERT INTO complaints (id, hotel_id, reservation_id, guest_id, category, department, description, paper_register_ref, status, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
          [
            id, hotelId, body.reservationId ? cleanStr(body.reservationId, 64) : null,
            body.guestId ? cleanStr(body.guestId, 64) : null,
            cleanStr(body.category || 'other', 40), cleanStr(body.department || 'reception', 40),
            description, cleanStr(body.paperRegisterRef || '', 80), user.id,
          ],
        )
        db.logAudit({ hotelId, userId: user.id, action: 'complaint', entityType: 'complaint', entityId: id, detail: description.slice(0, 80) })
      })
      sendJson(res, 201, { complaint: db.get('SELECT * FROM complaints WHERE id = ?', [id]) })
      return
    }

    // Daily cash shift close (cash-only theoretical balance & locks date)
    if (method === 'POST' && pathname === '/api/v2/cash/close') {
      requirePerm(user, 'cashClose')
      const body = await readJsonBody(req)
      const shiftDate = isIsoDate(body.date) ? body.date : todayISO()
      if (isShiftClosed(hotelId, shiftDate)) {
        throw new HttpError(409, 'DAY_ALREADY_CLOSED', `Cash shift for ${shiftDate} is already closed`)
      }
      const openingCash = finiteNonNegInt(body.openingCash, 0)
      const countedCash = finiteNonNegInt(body.countedCash)
      if (countedCash === null) throw new HttpError(400, 'INVALID_INPUT', 'countedCash (>= 0) is required')

      const cashRows = db.all(
        `SELECT p.amount, p.method
         FROM payments p
         JOIN folios f ON f.id = p.folio_id
         JOIN reservations r ON r.id = f.reservation_id
         WHERE r.hotel_id = ? AND p.pay_date = ?`,
        [hotelId, shiftDate],
      )
      const cashNet = cashRows.reduce((s, p) => (isCashMethod(p.method) ? s + Number(p.amount || 0) : s), 0)
      const expectedCash = openingCash + cashNet
      const variance = countedCash - expectedCash
      const shiftId = uid('cs')

      db.transaction(() => {
        db.run(
          `INSERT INTO cash_shifts (id, hotel_id, shift_date, opened_by, closed_by, opening_cash, expected_cash, counted_cash, variance, status, closed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'closed', datetime('now'))`,
          [shiftId, hotelId, shiftDate, user.id, user.id, openingCash, expectedCash, countedCash, variance],
        )
        db.logAudit({ hotelId, userId: user.id, action: 'cash_close', entityType: 'cash_shift', entityId: shiftId, detail: `${shiftDate} expected:${expectedCash} counted:${countedCash} var:${variance}` })
      })
      broadcast('cash.closed', { shiftDate, variance })
      sendJson(res, 201, { shift: db.get('SELECT * FROM cash_shifts WHERE id = ?', [shiftId]) })
      return
    }

    // Financial Reports: G50 & SCF Accounting (RBAC: seeCa ONLY)
    if (method === 'GET' && pathname === '/api/v2/reports/g50') {
      requirePerm(user, 'seeCa')
      const from = parsedUrl.searchParams.get('from') || `${todayISO().slice(0, 7)}-01`
      const to = parsedUrl.searchParams.get('to') || todayISO()
      if (!isIsoDate(from) || !isIsoDate(to) || to < from) {
        throw new HttpError(400, 'INVALID_RANGE', 'Valid from and to ISO dates are required')
      }
      const hotel = db.get('SELECT * FROM hotels WHERE id = ?', [hotelId])
      const { g50 } = computeG50AndJournal(hotel, loadStayBundles(hotelId), from, to)
      sendJson(res, 200, { g50 })
      return
    }

    if (method === 'GET' && pathname === '/api/v2/reports/accounting') {
      requirePerm(user, 'seeCa')
      const from = parsedUrl.searchParams.get('from') || `${todayISO().slice(0, 7)}-01`
      const to = parsedUrl.searchParams.get('to') || todayISO()
      const format = String(parsedUrl.searchParams.get('format') || 'json').toLowerCase()
      if (!isIsoDate(from) || !isIsoDate(to) || to < from) {
        throw new HttpError(400, 'INVALID_RANGE', 'Valid from and to ISO dates are required')
      }
      const hotel = db.get('SELECT * FROM hotels WHERE id = ?', [hotelId])
      const { g50, journal } = computeG50AndJournal(hotel, loadStayBundles(hotelId), from, to)
      if (format === 'pccompta') {
        sendText(res, 200, formatPcComptaCsv(journal.entries), 'text/csv; charset=utf-8', {
          'Content-Disposition': `attachment; filename="helys-pccompta-${from}_${to}.csv"`,
        })
        return
      }
      if (format === 'sage') {
        sendText(res, 200, formatSageCsv(journal.entries), 'text/csv; charset=utf-8', {
          'Content-Disposition': `attachment; filename="helys-sage-${from}_${to}.csv"`,
        })
        return
      }
      sendJson(res, 200, { g50, journal })
      return
    }

    // Append-only audit log query
    if (method === 'GET' && pathname === '/api/v2/audit') {
      requirePerm(user, 'auditRead')
      const limit = Math.min(500, Math.max(1, finitePosInt(parsedUrl.searchParams.get('limit'), 100)))
      const action = cleanStr(parsedUrl.searchParams.get('action'), 80)
      const rows = action
        ? db.all('SELECT * FROM audit_logs WHERE hotel_id = ? AND action = ? ORDER BY id DESC LIMIT ?', [hotelId, action, limit])
        : db.all('SELECT * FROM audit_logs WHERE hotel_id = ? ORDER BY id DESC LIMIT ?', [hotelId, limit])
      sendJson(res, 200, { audit: rows })
      return
    }

    // On-demand SQLite backup snapshot
    if (method === 'POST' && pathname === '/api/v2/backup') {
      requirePerm(user, 'backup')
      const file = db.backupNow()
      db.logAudit({ hotelId, userId: user.id, action: 'backup', entityType: 'hotel', entityId: hotelId, detail: file || 'memory-mode' })
      sendJson(res, 200, { ok: true, backupFile: file })
      return
    }

    // Signed live .ics OTA calendar feed URLs for each room
    if (method === 'GET' && pathname === '/api/v2/ical/feeds') {
      requirePerm(user, 'settingsWrite', 'editStay')
      const basePublic = String(process.env.HELYS_HUB_PUBLIC_URL || `http://${req.headers.host || `127.0.0.1:${port}`}`).replace(/\/+$/, '')
      const rooms = db.all('SELECT id, number, condition FROM rooms WHERE hotel_id = ? ORDER BY number', [hotelId])
      const feeds = rooms.map((rm) => {
        const tok = signIcalToken(secret, hotelId, rm.id)
        const pathUrl = `/api/v2/ical/rooms/${encodeURIComponent(rm.id)}.ics?token=${encodeURIComponent(tok)}`
        return {
          roomId: rm.id,
          roomNumber: rm.number,
          condition: rm.condition,
          path: pathUrl,
          url: `${basePublic}${pathUrl}`,
        }
      })
      sendJson(res, 200, { ok: true, feeds })
      return
    }

    // SSRF-hardened server-side inbound iCal (.ics) fetch proxy (bypasses browser CORS safely)
    if (method === 'POST' && pathname === '/api/v2/ical/fetch') {
      requirePerm(user, 'settingsWrite', 'editStay')
      const body = await readJsonBody(req)
      const rawUrl = cleanStr(body.url, 1000)
      try {
        const fetched = await fetchExternalIcal(rawUrl, { fetchImpl, dnsLookup })
        sendJson(res, 200, { ok: true, url: fetched.url, text: fetched.text })
        return
      } catch (err) {
        const code = err?.code || 'ICAL_FETCH_ERROR'
        const status = ['INVALID_URL', 'INVALID_PROTOCOL', 'BLOCKED_HOST', 'REDIRECT_BLOCKED', 'INVALID_ICAL'].includes(code)
          ? 400
          : code === 'PAYLOAD_TOO_LARGE'
            ? 413
            : 502
        throw new HttpError(status, code, err?.message || 'Failed to fetch remote iCal feed')
      }
    }

    // Server-side SATIM Gateway (CIB / Edahabia — ISO 012 DZD, credentials strictly in process.env)
    if (method === 'GET' && pathname === '/api/v2/satim/status') {
      requirePerm(user, 'settingsWrite', 'billing', 'editStay')
      sendJson(res, 200, { ok: true, satim: getPublicSatimStatus(satimEnv) })
      return
    }

    if (method === 'GET' && pathname === '/api/v2/satim/orders') {
      requirePerm(user, 'billing', 'editStay', 'seeCa')
      const orders = db.all(
        `SELECT o.*, r.room_id, rm.number AS room_number, g.first_name, g.last_name
         FROM satim_orders o
         JOIN reservations r ON r.id = o.reservation_id
         LEFT JOIN rooms rm ON rm.id = r.room_id
         LEFT JOIN guests g ON g.id = r.guest_id
         WHERE o.hotel_id = ?
         ORDER BY o.created_at DESC
         LIMIT 200`,
        [hotelId],
      )
      sendJson(res, 200, { ok: true, orders })
      return
    }

    if (method === 'POST' && pathname === '/api/v2/satim/register') {
      requirePerm(user, 'billing', 'editStay')
      const body = await readJsonBody(req)
      const reservationId = cleanStr(body.reservationId, 64)
      const amountDzd = finitePosInt(body.amountDzd ?? body.amount)
      if (!reservationId || !amountDzd) {
        throw new HttpError(400, 'INVALID_INPUT', 'Valid reservationId and positive amountDzd are required')
      }
      const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [reservationId, hotelId])
      if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found')

      const cardNetwork = body.cardNetwork === 'EDAHABIA' ? 'EDAHABIA' : 'CIB'
      const todayKey = todayISO().replace(/-/g, '')
      const countToday = db.get(
        `SELECT COUNT(*) AS cnt FROM satim_orders WHERE hotel_id = ? AND order_number LIKE ?`,
        [hotelId, `SAT-${todayKey}-%`],
      )
      const seq = Number(countToday?.cnt || 0) + 1
      const orderNumber = `SAT-${todayKey}-${String(seq).padStart(4, '0')}`

      const reg = await registerSatimGatewayOrder({
        orderNumber,
        amountDzd,
        language: body.language || 'fr',
        returnUrl: cleanStr(body.returnUrl, 400),
        failUrl: cleanStr(body.failUrl, 400),
        terminalId: cleanStr(body.terminalId, 32),
        udf1: reservationId,
        env: satimEnv,
        fetchImpl,
        forceSandbox: body.mode === 'sandbox',
      })
      if (!reg.ok) {
        throw new HttpError(502, 'SATIM_REGISTER_FAILED', reg.errorMessage || 'SATIM order registration failed')
      }

      const id = uid('sat')
      db.transaction(() => {
        db.run(
          `INSERT INTO satim_orders (
             id, hotel_id, reservation_id, order_number, gateway_order_id, card_network,
             amount_dzd, mode, status, form_url, note, created_by
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
          [
            id, hotelId, stay.id, orderNumber, reg.orderId, cardNetwork,
            amountDzd, reg.mode, reg.formUrl || '', cleanStr(body.note || '', 180), user.id,
          ],
        )
        db.logAudit({
          hotelId,
          userId: user.id,
          action: 'satim_register',
          entityType: 'satim_order',
          entityId: id,
          detail: `${orderNumber} (${cardNetwork} ${amountDzd} DA, ${reg.mode})`,
        })
      })
      const order = db.get('SELECT * FROM satim_orders WHERE id = ?', [id])
      sendJson(res, 201, { ok: true, order, formUrl: reg.formUrl || '' })
      return
    }

    if (method === 'POST' && pathname === '/api/v2/satim/confirm') {
      requirePerm(user, 'billing', 'editStay')
      const body = await readJsonBody(req)
      const orderId = cleanStr(body.orderId || body.id, 80)
      if (!orderId) throw new HttpError(400, 'INVALID_INPUT', 'orderId or id is required')

      const existing = db.get(
        'SELECT * FROM satim_orders WHERE hotel_id = ? AND (id = ? OR gateway_order_id = ? OR order_number = ?)',
        [hotelId, orderId, orderId, orderId],
      )
      if (!existing) throw new HttpError(404, 'NOT_FOUND', 'SATIM order not found')
      if (existing.status === 'paid') {
        sendJson(res, 200, { ok: true, order: existing, replayed: true })
        return
      }

      const payDate = todayISO()
      if (isShiftClosed(hotelId, payDate)) {
        throw new HttpError(409, 'DAY_CLOSED', `Cash shift for ${payDate} is already closed`)
      }

      const conf = await confirmSatimGatewayOrder({
        orderId: existing.gateway_order_id || existing.id,
        mode: existing.mode,
        language: body.language || 'fr',
        env: satimEnv,
        fetchImpl,
      })

      if (!conf.paid) {
        db.run(
          `UPDATE satim_orders SET status = 'failed', resp_code = ? WHERE id = ?`,
          [cleanStr(conf.respCode || '99', 16), existing.id],
        )
        db.logAudit({
          hotelId,
          userId: user.id,
          action: 'satim_failed',
          entityType: 'satim_order',
          entityId: existing.id,
          detail: `${existing.order_number} resp:${conf.respCode || '99'}`,
        })
        sendJson(res, 200, { ok: false, paid: false, order: db.get('SELECT * FROM satim_orders WHERE id = ?', [existing.id]) })
        return
      }

      const settled = db.transaction(() => {
        const stay = db.get('SELECT * FROM reservations WHERE id = ? AND hotel_id = ?', [existing.reservation_id, hotelId])
        if (!stay) throw new HttpError(404, 'NOT_FOUND', 'Linked reservation not found')
        const fol = getOrCreateFolio(stay.id)
        const ik = `satim_${existing.id}`
        let payment = db.get('SELECT * FROM payments WHERE idempotency_key = ?', [ik])
        if (!payment) {
          const payId = uid('pay')
          db.run(
            `INSERT INTO payments (id, folio_id, idempotency_key, pay_date, method, amount, bank_ref, reason, created_by)
             VALUES (?, ?, ?, ?, 'card', ?, ?, ?, ?)`,
            [
              payId,
              fol.id,
              ik,
              payDate,
              existing.amount_dzd,
              `${existing.order_number}/${conf.authCode || 'OK'}`,
              `SATIM ${existing.card_network}`,
              user.id,
            ],
          )
          payment = db.get('SELECT * FROM payments WHERE id = ?', [payId])
        }
        if (stay.status === 'option') {
          db.run(
            `UPDATE reservations SET status = 'confirmed', version = version + 1, updated_at = datetime('now') WHERE id = ?`,
            [stay.id],
          )
        }
        db.run(
          `UPDATE satim_orders
           SET status = 'paid', auth_code = ?, resp_code = ?, paid_at = datetime('now')
           WHERE id = ?`,
          [cleanStr(conf.authCode || '', 32), cleanStr(conf.respCode || '00', 16), existing.id],
        )
        db.logAudit({
          hotelId,
          userId: user.id,
          action: 'satim_paid',
          entityType: 'satim_order',
          entityId: existing.id,
          detail: `${existing.order_number} ${existing.amount_dzd} DA auth:${conf.authCode || 'OK'}`,
        })
        return {
          order: db.get('SELECT * FROM satim_orders WHERE id = ?', [existing.id]),
          payment,
          reservation: db.get('SELECT * FROM reservations WHERE id = ?', [stay.id]),
        }
      })

      broadcast('payment.recorded', { reservationId: existing.reservation_id, satimOrderId: existing.id })
      sendJson(res, 200, { ok: true, paid: true, replayed: false, ...settled })
      return
    }

    // V1 JSON -> V2 SQLite migration endpoint (admin only)
    if (method === 'POST' && pathname === '/api/v2/migrate-v1') {
      requirePerm(user, 'migrateV1')
      const body = await readJsonBody(req)
      const summary = db.importV1HotelData(body, { hashPassword })
      broadcast('hotel.migrated', summary)
      sendJson(res, 200, { ok: true, summary })
      return
    }

    throw new HttpError(404, 'NOT_FOUND', `Route ${method} ${pathname} not found`)
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      if (res.headersSent) return
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.code, message: err.message })
      } else {
        sendJson(res, 500, { error: 'INTERNAL_ERROR', message: 'Internal server error' })
      }
    })
  })

  async function start() {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, () => {
        server.off('error', reject)
        resolve()
      })
    })
    const addr = server.address()
    return {
      host: typeof addr === 'object' && addr ? addr.address : host,
      port: typeof addr === 'object' && addr ? addr.port : port,
      url: `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : port}`,
    }
  }

  async function stop() {
    for (const client of sseClients) {
      try { client.end() } catch { /* ignore */ }
    }
    sseClients.clear()
    try { server.closeAllConnections?.() } catch { /* ignore */ }
    await new Promise((resolve) => server.close(() => resolve()))
    db.close()
  }

  return { server, db, start, stop }
}
