/**
 * HELYS Wave C (P3) — Commercial Accelerators:
 * - #99 Guided CSV / spreadsheet import with preview, duplicate detection & formula neutralization
 * - #93 Manual seasonal & event rate calendar (manager-approved periods, zero AI)
 * - #79, #82, #85 OTA / iCal sync freshness alert & manual conflict reconciliation
 */

import { isValidISODate, uid } from './utils.js'

// ── #99 Safe CSV Parser & Formula Neutralization ──────────────────────────
export function stripFormulaPrefix(val) {
  const s = String(val ?? '').trim()
  if (!s) return ''
  // Prevent CSV/Excel formula injection when importing or re-exporting untrusted spreadsheets
  if (/^[=+\-@\t\r]/.test(s)) return s.replace(/^[=+\-@\t\r]+/, '').trim()
  return s
}

export function detectDelimiter(headerLine) {
  const s = String(headerLine || '')
  const semi = (s.match(/;/g) || []).length
  const comma = (s.match(/,/g) || []).length
  const tab = (s.match(/\t/g) || []).length
  if (tab > semi && tab > comma) return '\t'
  if (semi >= comma && semi > 0) return ';'
  return ','
}

export function parseCsvText(rawText, { maxRows = 500 } = {}) {
  const clean = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!clean) return { headers: [], rows: [], delimiter: ',' }

  const lines = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        cur += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === '\n' && !inQuotes) {
      lines.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.length > 0) lines.push(cur)
  if (!lines.length) return { headers: [], rows: [], delimiter: ',' }

  const delimiter = detectDelimiter(lines[0])
  const splitLine = (line) => {
    const cols = []
    let cell = ''
    let q = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          q = !q
        }
      } else if (ch === delimiter && !q) {
        cols.push(cell.trim())
        cell = ''
      } else {
        cell += ch
      }
    }
    cols.push(cell.trim())
    return cols
  }

  const headers = splitLine(lines[0]).map((h) => h.trim())
  const rows = []
  for (let i = 1; i < lines.length && rows.length < maxRows; i += 1) {
    if (!lines[i].trim()) continue
    const cells = splitLine(lines[i])
    const rec = {}
    headers.forEach((h, idx) => {
      rec[h] = cells[idx] ?? ''
    })
    rows.push(rec)
  }
  return { headers, rows, delimiter }
}

function pickField(row, patterns) {
  for (const [k, v] of Object.entries(row || {})) {
    const norm = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (patterns.some((p) => p.test(norm))) {
      return stripFormulaPrefix(v)
    }
  }
  return ''
}

function normPhone(p) {
  return String(p || '').replace(/[^\d]/g, '')
}

export function previewGuestImport(rawText, existingGuests = []) {
  const { headers, rows } = parseCsvText(rawText)
  const existingPhones = new Set(existingGuests.map((g) => normPhone(g.phone)).filter((x) => x.length >= 6))
  const existingIds = new Set(existingGuests.map((g) => String(g.idNumber || '').trim().toLowerCase()).filter(Boolean))
  const existingNames = new Set(existingGuests.map((g) => `${g.firstName || ''} ${g.lastName || ''}`.trim().toLowerCase()).filter(Boolean))

  const seenInBatch = new Set()
  const items = rows.map((row, idx) => {
    const firstName = pickField(row, [/prenom/, /first/, /given/]).slice(0, 80)
    const lastName = pickField(row, [/^nom$/, /nom.*famille/, /last/, /surname/, /client/, /guest/]).slice(0, 80)
    const phone = pickField(row, [/tel/, /phone/, /mobile/, /gsm/]).slice(0, 40)
    const email = pickField(row, [/mail/, /courriel/]).slice(0, 120)
    const nationality = pickField(row, [/nation/, /pays/, /country/]).slice(0, 60)
    const idNumber = pickField(row, [/piece/, /passeport/, /cni/, /cin/, /id.?num/]).slice(0, 60)
    const city = pickField(row, [/ville/, /city/, /wilaya/]).slice(0, 60)

    const errors = []
    if (!firstName && !lastName) errors.push('missing_name')

    const phoneKey = normPhone(phone)
    const idKey = idNumber.toLowerCase()
    const nameKey = `${firstName} ${lastName}`.trim().toLowerCase()

    let duplicateOf = null
    if (phoneKey.length >= 6 && existingPhones.has(phoneKey)) duplicateOf = 'phone'
    else if (idKey && existingIds.has(idKey)) duplicateOf = 'idNumber'
    else if (nameKey && existingNames.has(nameKey)) duplicateOf = 'name'
    else if (nameKey && seenInBatch.has(nameKey)) duplicateOf = 'batch'
    if (nameKey) seenInBatch.add(nameKey)

    const status = errors.length > 0 ? 'error' : duplicateOf ? 'duplicate' : 'valid'
    return {
      rowNo: idx + 2,
      status,
      errors,
      duplicateOf,
      guest: {
        firstName,
        lastName: lastName || firstName,
        phone,
        email,
        nationality,
        idNumber,
        city,
      },
    }
  })

  return {
    headers,
    total: items.length,
    validCount: items.filter((x) => x.status === 'valid').length,
    duplicateCount: items.filter((x) => x.status === 'duplicate').length,
    errorCount: items.filter((x) => x.status === 'error').length,
    items,
  }
}

// ── #93 Manual Seasonal & Event Rate Calendar ─────────────────────────────
export function normalizeRatePeriods(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((p) => p && typeof p === 'object' && isValidISODate(p.from) && isValidISODate(p.to) && p.from <= p.to)
    .map((p) => {
      const pct = Number(p.pct)
      return {
        id: String(p.id || uid('rp')),
        name: String(p.name || '').trim().slice(0, 80) || 'Saison',
        from: p.from,
        to: p.to,
        pct: Number.isFinite(pct) ? Math.max(-50, Math.min(300, Math.round(pct))) : 0,
        roomTypeId: String(p.roomTypeId || ''), // '' = all room types
        approvedBy: String(p.approvedBy || '').slice(0, 80),
        approvedAt: Number(p.approvedAt) || 0,
      }
    })
    .sort((a, b) => a.from.localeCompare(b.from))
}

export function findMatchingRatePeriod(isoDate, roomTypeId, periods = []) {
  if (!isValidISODate(isoDate) || !Array.isArray(periods) || !periods.length) return null
  // Prefer room-type-specific period over hotel-wide period; if multiple match, take highest pct
  const specific = periods.filter((p) => p.roomTypeId && p.roomTypeId === roomTypeId && isoDate >= p.from && isoDate <= p.to)
  if (specific.length) {
    return specific.sort((a, b) => b.pct - a.pct)[0]
  }
  const general = periods.filter((p) => !p.roomTypeId && isoDate >= p.from && isoDate <= p.to)
  if (general.length) {
    return general.sort((a, b) => b.pct - a.pct)[0]
  }
  return null
}

// ── #79, #82, #85 OTA / iCal Sync Freshness & Reconciliation ──────────────
export function otaSyncHealth(state, now = Date.now(), staleHours = 6) {
  const roomsWithIcal = (state?.rooms || []).filter((r) => String(r.icalUrl || '').trim().length > 0)
  const logs = Array.isArray(state?.otaSyncLog) ? state.otaSyncLog : []
  const lastLog = logs[0] || null
  const lastSyncAt = Number(lastLog?.at) || 0
  const ageHours = lastSyncAt ? Math.round(((now - lastSyncAt) / 3600000) * 10) / 10 : null
  const stale = roomsWithIcal.length > 0 && (!lastSyncAt || (now - lastSyncAt) > staleHours * 3600000)
  const openConflicts = (Array.isArray(state?.otaConflicts) ? state.otaConflicts : []).filter((c) => c.status !== 'resolved')

  return {
    configuredRooms: roomsWithIcal.length,
    lastSyncAt,
    ageHours,
    stale,
    openConflictsCount: openConflicts.length,
    recentLogs: logs.slice(0, 12),
  }
}

export function buildOtaReconciliation(state) {
  const reservations = Array.isArray(state?.reservations) ? state.reservations : []
  const externalStays = reservations.filter((r) => Boolean(r.icalUid) || r.source === 'booking')
  const conflicts = Array.isArray(state?.otaConflicts) ? state.otaConflicts : []
  const openConflicts = conflicts.filter((c) => c.status !== 'resolved')
  const resolvedConflicts = conflicts.filter((c) => c.status === 'resolved')
  return {
    externalStays,
    openConflicts,
    resolvedConflicts,
  }
}
