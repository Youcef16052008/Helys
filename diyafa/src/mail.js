import { downloadText } from './utils.js'

function b64utf8(s) {
  try {
    return btoa(unescape(encodeURIComponent(String(s || ''))))
  } catch {
    return ''
  }
}

function cleanHeader(s) {
  return String(s ?? '').replace(/[\r\n\0]+/g, ' ').trim()
}

function validEmail(s) {
  const v = String(s ?? '').trim()
  if (!v || v.length > 254 || /[\r\n\0\s<>]/.test(v)) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
}

export function buildEml({ to, from, subject, html }) {
  const cleanTo = cleanHeader(to)
  const cleanFrom = cleanHeader(from)
  const safeFrom = cleanFrom && validEmail(cleanFrom) ? cleanFrom : ''
  const cleanSubject = cleanHeader(subject || '')
  const sub = `=?UTF-8?B?${b64utf8(cleanSubject)}?=`
  const fromLine = safeFrom ? `From: ${safeFrom}\r\n` : ''
  return `MIME-Version: 1.0\r\n${fromLine}To: ${cleanTo}\r\nSubject: ${sub}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${html || ''}`
}

export function hasMail() {
  return typeof window !== 'undefined' && window.diyafaDisk && typeof window.diyafaDisk.openMail === 'function'
}

export async function openMail({ to, from, subject, html, filename }) {
  const dest = cleanHeader(to)
  if (!validEmail(dest)) return { ok: false, err: 'bad' }
  const cleanFrom = cleanHeader(from)
  const safeFrom = cleanFrom && validEmail(cleanFrom) ? cleanFrom : ''
  const cleanSubject = cleanHeader(subject || '')
  const safeName = String(filename || 'helys').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || 'helys'
  if (hasMail()) {
    try {
      return await window.diyafaDisk.openMail({ to: dest, from: safeFrom, subject: cleanSubject, html: html || '', filename: safeName })
    } catch {
      return { ok: false }
    }
  }
  try {
    downloadText(`${safeName}.eml`, buildEml({ to: dest, from: safeFrom, subject: cleanSubject, html }), 'message/rfc822')
  } catch { /* ignore */ }
  try {
    const href = `mailto:${encodeURIComponent(dest)}?subject=${encodeURIComponent(cleanSubject)}`
    window.open(href, '_self')
  } catch { /* ignore */ }
  return { ok: true, via: 'download' }
}
