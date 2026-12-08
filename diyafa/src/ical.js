import { addDays } from './utils.js'

function grab(block, key) {
  const re = new RegExp(`^${key}[^:\\n]*:(.*)$`, 'mi')
  const m = String(block || '').match(re)
  return m ? m[1].trim() : ''
}

function icsDate(raw) {
  const m = String(raw || '').match(/(\d{4})(\d{2})(\d{2})/)
  if (!m) return ''
  return `${m[1]}-${m[2]}-${m[3]}`
}

/** Parse a Booking.com / Expedia .ics calendar into stay periods (DTEND exclusive). */
export function parseIcs(text) {
  if (!text) return []
  const unfolded = String(text).replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '')
  const parts = unfolded.split('BEGIN:VEVENT')
  const events = []
  for (const part of parts.slice(1)) {
    const status = grab(part, 'STATUS').toUpperCase()
    if (status === 'CANCELLED') continue
    const uid = grab(part, 'UID')
    const summary = grab(part, 'SUMMARY').replace(/\\,/g, ',').replace(/\\n/g, ' ')
    const checkIn = icsDate(grab(part, 'DTSTART'))
    let checkOut = icsDate(grab(part, 'DTEND'))
    if (!checkOut && checkIn) checkOut = addDays(checkIn, 1)
    if (!uid || !checkIn || !checkOut || checkOut <= checkIn) continue
    events.push({ uid, summary, checkIn, checkOut })
  }
  return events
}

export async function fetchIcs(url) {
  const u = String(url || '').trim()
  if (!/^https?:\/\//i.test(u)) return { ok: false, error: 'url' }
  if (typeof window !== 'undefined' && window.diyafaDisk?.fetchIcal) {
    try {
      const r = await window.diyafaDisk.fetchIcal(u)
      if (r?.ok && r.text) return { ok: true, text: r.text }
      return { ok: false, error: 'fetch' }
    } catch {
      return { ok: false, error: 'fetch' }
    }
  }
  try {
    const res = await fetch(u)
    if (!res.ok) return { ok: false, error: 'fetch' }
    return { ok: true, text: await res.text() }
  } catch {
    return { ok: false, error: 'cors' }
  }
}

export function bookLink() {
  const base = `${window.location.origin}${window.location.pathname || '/'}`
  return `${base}#/reserver`
}

export function waDigits(phone) {
  let d = String(phone || '').replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('0') && d.length >= 9) d = `213${d.slice(1)}`
  return d
}

export function isPublicBook() {
  return typeof location !== 'undefined' && String(location.hash || '').startsWith('#/reserver')
}
