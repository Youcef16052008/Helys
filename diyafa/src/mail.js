import { downloadText } from './utils.js'

function b64utf8(s) {
  try {
    return btoa(unescape(encodeURIComponent(String(s || ''))))
  } catch {
    return ''
  }
}

export function buildEml({ to, from, subject, html }) {
  const sub = `=?UTF-8?B?${b64utf8(subject || '')}?=`
  const fromLine = from ? `From: ${from}\r\n` : ''
  return `MIME-Version: 1.0\r\n${fromLine}To: ${to}\r\nSubject: ${sub}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${html || ''}`
}

export function hasMail() {
  return typeof window !== 'undefined' && window.diyafaDisk && typeof window.diyafaDisk.openMail === 'function'
}

export async function openMail({ to, from, subject, html, filename }) {
  const dest = String(to || '').trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest)) return { ok: false, err: 'bad' }
  if (hasMail()) {
    try {
      return await window.diyafaDisk.openMail({ to: dest, from: from || '', subject: subject || '', html: html || '', filename: filename || 'helys' })
    } catch {
      return { ok: false }
    }
  }
  try {
    downloadText(`${filename || 'message'}.eml`, buildEml({ to: dest, from, subject, html }), 'message/rfc822')
  } catch { /* ignore */ }
  try {
    const href = `mailto:${encodeURIComponent(dest)}?subject=${encodeURIComponent(subject || '')}`
    window.open(href, '_self')
  } catch { /* ignore */ }
  return { ok: true, via: 'download' }
}
