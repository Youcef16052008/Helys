import { addDays, billedParty, breakfastList, downloadText, financeSummary, folio, formatDate, guestName, isForeignGuest, money, nights, paidByText, payMethodLabel, safeLogoUrl, sanitizeSpreadsheetCell, stayOccupants, stampDutyText, todayISO, invoiceNumber, receiptNumber, roomTypeName } from './utils.js'
import { splitBillingSummary, stayPurposeLabel } from './phase1Compliance.js'
import {
  buildApprovedRatesNoticeHtml,
  buildFireSafetyNoticeHtml,
  buildHouseRulesNoticeHtml,
  buildTpeReconciliationHtml,
} from './phase2Operations.js'
import { buildSatimReceiptHtml } from './phase3Commercial.js'
import { guideSections } from './guide.js'

function tr(lang, fr, en, ar) {
  return lang === 'ar' ? ar : lang === 'en' ? en : fr
}

function xmlEsc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function htmlEsc(s) {
  return xmlEsc(s)
}

function safeLang(lang) {
  return lang === 'ar' || lang === 'en' ? lang : 'fr'
}

function cell(v) {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return `<Cell><Data ss:Type="Number">${v}</Data></Cell>`
  }
  return `<Cell><Data ss:Type="String">${xmlEsc(sanitizeSpreadsheetCell(v))}</Data></Cell>`
}

function sheet(name, headers, rows) {
  const head = `<Row>${headers.map((h) => cell(h)).join('')}</Row>`
  const body = rows.map((r) => `<Row>${r.map((c) => cell(c)).join('')}</Row>`).join('')
  return `<Worksheet ss:Name="${xmlEsc(name)}"><Table>${head}${body}</Table></Worksheet>`
}

export function buildExcel(state, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const ST = {
    option: t(lang, 'stOption'),
    confirmed: t(lang, 'stConfirmed'),
    checked_in: t(lang, 'stCheckedIn'),
    checked_out: t(lang, 'stCheckedOut'),
    cancelled: t(lang, 'stCancelled'),
    no_show: t(lang, 'stNoShow'),
  }
  const guests = (state.guests || []).map((g) => [
    guestName(g), g.phone || '', g.idNumber || '', g.nationality || '', g.city || '',
  ])
  const rooms = (state.rooms || []).map((r) => {
    const tp = (state.roomTypes || []).find((x) => x.id === r.typeId)
    return [r.number, lang === 'ar' ? tp?.nameAr : tp?.nameFr, r.floor, r.condition, r.capacity]
  })
  const reservations = (state.reservations || []).map((r) => {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    const fo = folio(r, state.settings)
    return [
      r.id, guestName(g), rm?.number, r.checkIn, r.checkOut, ST[r.status] || r.status,
      Number(r.rate) || 0, Number(r.adults) || 0, Number(r.children) || 0,
      fo.gross, fo.paid, fo.due,
    ]
  })
  const payments = []
  for (const r of state.reservations || []) {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    for (const p of r.payments || []) {
      payments.push([p.date, guestName(g), rm?.number, p.method, Number(p.amount) || 0])
    }
  }
  const cash = (state.cashMoves || []).map((m) => [
    m.date, m.type, m.cat, Number(m.amount) || 0, m.method, m.note || '',
  ])
  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${sheet(t(lang, 'hotel'), [t(lang, 'hotel'), t(lang, 'date')], [[hotel, todayISO()]])}
${sheet(t(lang, 'navReservations'), [
  'ID', t(lang, 'guest'), t(lang, 'room'), t(lang, 'checkIn'), t(lang, 'checkOut'), t(lang, 'status'),
  t(lang, 'rate'), t(lang, 'adults'), t(lang, 'children'), t(lang, 'totalTtc'), t(lang, 'paid'), t(lang, 'due'),
], reservations)}
${sheet(t(lang, 'navGuests'), [t(lang, 'guest'), t(lang, 'phone'), t(lang, 'idNumber'), t(lang, 'nationality'), t(lang, 'city')], guests)}
${sheet(t(lang, 'navRooms'), [t(lang, 'room'), t(lang, 'roomTypes'), t(lang, 'floor'), t(lang, 'status'), t(lang, 'capacity')], rooms)}
${sheet(t(lang, 'payments'), [t(lang, 'date'), t(lang, 'guest'), t(lang, 'room'), t(lang, 'method'), t(lang, 'amount')], payments)}
${sheet(t(lang, 'navCash'), [t(lang, 'date'), t(lang, 'cashIn') + '/' + t(lang, 'cashOut'), t(lang, 'group'), t(lang, 'amount'), t(lang, 'method'), t(lang, 'notes')], cash)}
</Workbook>`
  return xml
}

export function downloadExcel(state, t, lang) {
  downloadText(`diyafa-excel-${todayISO()}.xls`, buildExcel(state, t, lang), 'application/vnd.ms-excel')
}

export function buildPdfHtml(state, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const logo = safeLogoUrl(state.settings?.logo)
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const rows = (state.reservations || []).filter((r) => r.status !== 'cancelled').slice(0, 80).map((r) => {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    const fo = folio(r, state.settings)
    return `<tr><td>${htmlEsc(guestName(g))}</td><td>${htmlEsc(rm?.number)}</td><td>${htmlEsc(r.checkIn)} → ${htmlEsc(r.checkOut)}</td><td>${htmlEsc(r.status)}</td><td>${htmlEsc(money(fo.gross, lang))}</td><td>${htmlEsc(money(fo.paid, lang))}</td></tr>`
  }).join('')
  return `<!doctype html><html lang="${safeLang(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${htmlEsc(hotel)}</title>
<style>body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;padding:28px;color:#111}h1{color:#122018}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:start;font-size:12px}th{text-transform:uppercase;font-size:11px;color:#6f675c}</style></head>
<body>
${logo ? `<p><img src="${htmlEsc(logo)}" alt="" style="height:64px;max-width:180px;object-fit:contain"></p>` : ''}
<h1>${htmlEsc(t(lang, 'pdfReport'))}</h1>
<p><b>${htmlEsc(hotel)}</b><br>${htmlEsc(formatDate(todayISO(), lang, { weekday: true }))}<br>${htmlEsc(state.settings?.phone || '')}</p>
<p>${htmlEsc(t(lang, 'navReservations'))}: ${(state.reservations || []).length} · ${htmlEsc(t(lang, 'navGuests'))}: ${(state.guests || []).length} · ${htmlEsc(t(lang, 'navRooms'))}: ${(state.rooms || []).length}</p>
<table><thead><tr><th>${htmlEsc(t(lang, 'guest'))}</th><th>${htmlEsc(t(lang, 'room'))}</th><th>${htmlEsc(t(lang, 'stay'))}</th><th>${htmlEsc(t(lang, 'status'))}</th><th>${htmlEsc(t(lang, 'totalTtc'))}</th><th>${htmlEsc(t(lang, 'paid'))}</th></tr></thead>
<tbody>${rows}</tbody></table>
<p style="margin-top:24px">${htmlEsc(t(lang, 'pdfHint'))}</p>
</body></html>`
}

export function downloadPdfReport(state, t, lang) {
  const html = buildPdfHtml(state, t, lang)
  downloadText(`diyafa-rapport-${todayISO()}.html`, html)
  printHtml(html)
}

export function printHtml(html) {
  const old = document.getElementById('diyafa-print-frame')
  if (old) old.remove()
  const iframe = document.createElement('iframe')
  iframe.id = 'diyafa-print-frame'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.setAttribute('title', 'print')
  iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;background:#fff'
  document.body.appendChild(iframe)
  const win = iframe.contentWindow
  const doc = win.document
  doc.open()
  doc.write(html)
  doc.close()
  let done = false
  const cleanup = () => { try { iframe.remove() } catch { /* ignore */ } }
  const go = () => {
    if (done) return
    done = true
    try {
      win.addEventListener('afterprint', cleanup)
      win.focus()
      win.print()
    } catch { cleanup() }
    setTimeout(cleanup, 4000)
  }
  const imgs = [...doc.images]
  if (!imgs.length) {
    setTimeout(go, 250)
    return
  }
  let left = imgs.length
  const one = () => { left -= 1; if (left <= 0) setTimeout(go, 200) }
  imgs.forEach((img) => {
    if (img.complete) one()
    else {
      img.onload = one
      img.onerror = one
    }
  })
  setTimeout(go, 1800)
}

function policeShell(title, body, lang) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  return `<!doctype html><html lang="${safeLang(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${htmlEsc(title)}</title>
<style>
body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;padding:24px;color:#111}
h1{font-size:20px;margin:0 0 8px;color:#122018}h2{font-size:15px;margin:16px 0 8px}
table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:start;font-size:12px}
th{background:#f4efe4;font-size:11px;text-transform:uppercase;color:#6f675c}
.meta{color:#555;font-size:13px;line-height:1.5}.box{border:1px solid #ccc;padding:12px;margin-top:12px}
.sign{display:flex;gap:40px;margin-top:36px}.sign div{flex:1}.line{border-bottom:1px solid #999;height:40px}
.fiche{page-break-after:always}.fiche:last-child{page-break-after:auto}
@media print{body{padding:12px}}
</style></head><body>${body}</body></html>`
}

function fichePoliceBody(state, person, res, t, lang, n, total, kind = 'police') {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const addr = lang === 'ar' ? state.settings.addressAr : state.settings.addressFr
  const rm = (state.rooms || []).find((x) => x.id === res?.roomId)
  const sex = person?.gender === 'f' ? t(lang, 'genderF') : person?.gender === 'm' ? t(lang, 'genderM') : ''
  const logo = safeLogoUrl(state.settings?.logo)
  const idLabel = person?.idType === 'passport' ? t(lang, 'passport') : person?.idType === 'other' ? t(lang, 'otherId') : t(lang, 'cin')
  const filiation = [
    person?.fatherName ? `${tr(lang, 'Père', 'Father', 'الأب')}: ${person.fatherName}` : '',
    person?.motherName ? `${tr(lang, 'Mère', 'Mother', 'الأم')}: ${person.motherName}` : '',
  ].filter(Boolean).join(' · ')
  const idDelivery = [person?.idIssueDate, person?.idIssuePlace].filter(Boolean).join(' · ')
  const foreign = isForeignGuest(person) || kind === 'etranger'
  const row = (label, val) => `<tr><th>${htmlEsc(label)}</th><td>${htmlEsc(val || '—')}</td></tr>`
  return `
<div class="fiche">
${logo ? `<p><img src="${htmlEsc(logo)}" alt="" style="height:56px;max-width:160px;object-fit:contain"></p>` : ''}
<h1>${htmlEsc(t(lang, kind === 'etranger' ? 'ficheEtranger' : 'fichePolice'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b><br>${htmlEsc(addr)}<br>${htmlEsc(state.settings.phone || '')}</p>
<p class="meta">${htmlEsc(t(lang, 'policePerson', { n, of: total }))} · ${htmlEsc(t(lang, 'room'))} ${htmlEsc(rm?.number || '—')}</p>
<table>
${row(t(lang, 'lastName'), person?.lastName)}
${row(t(lang, 'firstName'), person?.firstName)}
${row(tr(lang, 'Filiation (Père / Mère)', 'Filiation (Father / Mother)', 'النسب (الأب / الأم)'), filiation)}
${row(tr(lang, 'Profession', 'Profession', 'المهنة'), person?.profession)}
${row(t(lang, 'gender'), sex)}
${row(t(lang, 'nationality'), person?.nationality)}
${row(t(lang, 'birthDate'), person?.birthDate)}
${row(t(lang, 'birthPlace'), person?.birthPlace)}
${row(idLabel, person?.idNumber)}
${row(tr(lang, 'Délivrée le / à', 'Issued on / at', 'تاريخ ومكان الإصدار'), idDelivery)}
${row(tr(lang, 'Adresse habituelle', 'Habitual address', 'العنوان المعتاد'), person?.address)}
${row(t(lang, 'phone'), person?.phone)}
${row(t(lang, 'comingFrom'), person?.comingFrom)}
${row(t(lang, 'goingTo'), person?.goingTo)}
${foreign && person?.enteredWithForeignPassport ? row(tr(lang, 'Passeport étranger (binational)', 'Foreign passport (dual national)', 'جواز سفر أجنبي (مزدوج الجنسية)'), tr(lang, 'Oui — déclaration 24 h', 'Yes — 24h declaration', 'نعم — تصريح 24 ساعة')) : ''}
${foreign && (person?.entryDate || person?.borderPost) ? row(tr(lang, 'Entrée sur le territoire', 'Entry into Algeria', 'الدخول إلى التراب الوطني'), [person?.entryDate, person?.borderPost].filter(Boolean).join(' · ')) : ''}
${row(t(lang, 'room'), rm?.number)}
${row(t(lang, 'checkIn'), formatDate(res?.checkIn, lang))}
${row(t(lang, 'checkOut'), formatDate(res?.checkOut, lang))}
</table>
<div class="sign"><div><div class="tiny">${htmlEsc(t(lang, 'invoiceGuest'))}</div><div class="line"></div></div>
<div><div class="tiny">${htmlEsc(t(lang, 'hotelStamp'))}</div><div class="line"></div></div></div>
<p class="meta" style="margin-top:16px">${htmlEsc(t(lang, 'printedOn'))} ${htmlEsc(formatDate(todayISO(), lang))}</p>
</div>`
}

export function buildFicheEtranger(state, guest, res, t, lang) {
  const body = fichePoliceBody(state, guest, res, t, lang, 1, 1, 'etranger')
  return policeShell(`${t(lang, 'ficheEtranger')} — ${guestName(guest)}`, body, lang)
}

export function printFicheEtranger(state, guest, res, t, lang) {
  printHtml(buildFicheEtranger(state, guest, res, t, lang))
}

export function printStayEtranger(state, res, t, lang, guest) {
  const all = stayOccupants(res, guest)
  const people = all.filter((p) => isForeignGuest(p) && p?.etrangerFiche !== false)
  if (!people.length) return false
  const body = people.map((p) => {
    const n = all.indexOf(p) + 1
    return fichePoliceBody(state, p, res, t, lang, n || 1, all.length, 'etranger')
  }).join('')
  printHtml(policeShell(`${t(lang, 'ficheEtranger')} · ${people.length}`, body, lang))
  return true
}

export function printStayPolice(state, res, t, lang, guest) {
  const people = stayOccupants(res, guest)
  const body = people.map((p, i) => fichePoliceBody(state, p, res, t, lang, i + 1, people.length)).join('')
  const title = `${t(lang, 'fichePolice')} · ${people.length}`
  printHtml(policeShell(title, body, lang))
}

function staysForPolice(state, from, to) {
  const a = from || to
  const b = to || from
  return (state.reservations || []).filter((r) => {
    if (r.status === 'cancelled' || r.status === 'no_show') return false
    return r.checkIn <= b && r.checkOut > a
  })
}

export function buildPoliceRegisterHtml(state, from, to, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const list = staysForPolice(state, from, to)
  let seq = 0
  const rows = list.flatMap((r) => {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    const people = stayOccupants(r, g)
    return people.map((p, i) => {
      seq += 1
      const idLabel = p?.idType === 'passport' ? t(lang, 'passport') : t(lang, 'cin')
      const filiation = [p?.fatherName, p?.motherName].filter(Boolean).join(' / ')
      const idInfo = [
        `${idLabel} ${p?.idNumber || ''}`.trim(),
        [p?.idIssueDate, p?.idIssuePlace].filter(Boolean).join(' · '),
      ].filter(Boolean).join('<br>')
      const origin = [p?.address, p?.comingFrom].filter(Boolean).join(' · ')
      return `<tr>
      <td>${seq}</td>
      <td>${htmlEsc(rm?.number)}</td>
      <td>${htmlEsc(guestName(p))} <span style="color:#666">(${i + 1}/${people.length})</span>${p?.enteredWithForeignPassport ? ' · <b>24h</b>' : ''}</td>
      <td>${htmlEsc(filiation || '—')}</td>
      <td>${htmlEsc(p?.profession || '—')}</td>
      <td>${htmlEsc(p?.nationality || '—')}</td>
      <td>${idInfo ? idInfo.split('<br>').map((s) => htmlEsc(s)).join('<br>') : '—'}</td>
      <td>${htmlEsc(p?.birthDate || '')}${p?.birthPlace ? `<br>${htmlEsc(p.birthPlace)}` : ''}</td>
      <td>${htmlEsc(origin || '—')}</td>
      <td>${htmlEsc(r.checkIn)} → ${htmlEsc(r.checkOut)}</td>
    </tr>`
    })
  }).join('')
  const body = `
<h1>${htmlEsc(t(lang, 'policeRegister'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b><br>${htmlEsc(from === to ? formatDate(from, lang, { weekday: true }) : `${formatDate(from, lang)} → ${formatDate(to, lang)}`)} · ${htmlEsc(state.settings.phone || '')}</p>
<table><thead><tr>
<th>${htmlEsc(tr(lang, 'N°', 'No.', 'رقم'))}</th>
<th>${htmlEsc(t(lang, 'room'))}</th>
<th>${htmlEsc(t(lang, 'guest'))}</th>
<th>${htmlEsc(tr(lang, 'Filiation', 'Filiation', 'النسب'))}</th>
<th>${htmlEsc(tr(lang, 'Profession', 'Profession', 'المهنة'))}</th>
<th>${htmlEsc(t(lang, 'nationality'))}</th>
<th>${htmlEsc(t(lang, 'idNumber'))}</th>
<th>${htmlEsc(t(lang, 'birthDate'))}</th>
<th>${htmlEsc(tr(lang, 'Adresse / Provenance', 'Address / From', 'العنوان / القدوم'))}</th>
<th>${htmlEsc(t(lang, 'stay'))}</th>
</tr></thead><tbody>${rows || `<tr><td colspan="10">${htmlEsc(t(lang, 'none'))}</td></tr>`}</tbody></table>
<div class="sign"><div><div>${htmlEsc(t(lang, 'signature'))}</div><div class="line"></div></div></div>`
  return policeShell(t(lang, 'policeRegister'), body, lang)
}

export function printPoliceRegister(state, from, to, t, lang) {
  if (typeof to === 'function') {
    lang = t
    t = to
    to = from
  }
  printHtml(buildPoliceRegisterHtml(state, from, to, t, lang))
}

export function printPoliceFichesPeriod(state, from, to, t, lang) {
  const list = staysForPolice(state, from, to)
  const parts = []
  for (const r of list) {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const people = stayOccupants(r, g)
    people.forEach((p, i) => {
      parts.push(fichePoliceBody(state, p, r, t, lang, i + 1, people.length))
    })
  }
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const when = from === to ? formatDate(from, lang, { weekday: true }) : `${formatDate(from, lang)} → ${formatDate(to, lang)}`
  const empty = `<h1>${htmlEsc(t(lang, 'fichePolice'))}</h1><p class="meta">${htmlEsc(when)}</p><p>${htmlEsc(t(lang, 'none'))}</p>`
  const body = parts.length
    ? `<p class="meta"><b>${htmlEsc(hotel)}</b> · ${htmlEsc(when)} · ${parts.length}</p>${parts.join('')}`
    : empty
  printHtml(policeShell(`${t(lang, 'fichePolice')} · ${when}`, body, lang))
}

export function printEtrangerFichesPeriod(state, from, to, t, lang) {
  const list = staysForPolice(state, from, to)
  const parts = []
  for (const r of list) {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const people = stayOccupants(r, g)
    people.forEach((p, i) => {
      if (!isForeignGuest(p) || p?.etrangerFiche === false) return
      parts.push(fichePoliceBody(state, p, r, t, lang, i + 1, people.length, 'etranger'))
    })
  }
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const when = from === to ? formatDate(from, lang, { weekday: true }) : `${formatDate(from, lang)} → ${formatDate(to, lang)}`
  const empty = `<h1>${htmlEsc(t(lang, 'ficheEtranger'))}</h1><p class="meta">${htmlEsc(when)}</p><p>${htmlEsc(t(lang, 'etrangerNone'))}</p>`
  const body = parts.length
    ? `<p class="meta"><b>${htmlEsc(hotel)}</b> · ${htmlEsc(when)} · ${parts.length}</p>${parts.join('')}`
    : empty
  printHtml(policeShell(`${t(lang, 'ficheEtranger')} · ${when}`, body, lang))
}

export function printCloseDay(close, state, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const bm = close.byMethod || {}
  const seeCa = close.ca != null
  const body = `
<h1>${htmlEsc(t(lang, 'closeDay'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b><br>${htmlEsc(formatDate(close.date, lang, { weekday: true }))}<br>${htmlEsc(close.userName || '')}</p>
<table><tbody>
<tr><th>${htmlEsc(t(lang, 'cashOpening'))}</th><td class="num">${htmlEsc(money(close.opening || 0, lang))}</td></tr>
<tr><th>${htmlEsc(t(lang, 'cashIn'))}</th><td class="num">${htmlEsc(money(close.entries, lang))}</td></tr>
<tr><th>${htmlEsc(t(lang, 'cashOut'))}</th><td class="num">${htmlEsc(money(close.expenses, lang))}</td></tr>
<tr><th>${htmlEsc(t(lang, 'cashTheoretical'))}</th><td class="num">${htmlEsc(money(close.theoretical ?? close.balance, lang))}</td></tr>
<tr><th>${htmlEsc(t(lang, 'cashCounted'))}</th><td class="num">${htmlEsc(money(close.counted ?? close.balance, lang))}</td></tr>
<tr><th>${htmlEsc(t(lang, 'collected'))}</th><td class="num">${htmlEsc(money(close.paid, lang))}</td></tr>
${seeCa ? `<tr><th>${htmlEsc(t(lang, 'caPeriod'))}</th><td class="num">${htmlEsc(money(close.ca, lang))}</td></tr>` : ''}
<tr><th>${htmlEsc(t(lang, 'payCash'))}</th><td class="num">${htmlEsc(money(bm.cash, lang))}</td></tr>
<tr><th>${htmlEsc(t(lang, 'payCard'))}</th><td class="num">${htmlEsc(money(bm.card, lang))}</td></tr>
</tbody></table>
<div class="sign"><div><div>${htmlEsc(t(lang, 'signature'))}</div><div class="line"></div></div></div>`
  printHtml(policeShell(t(lang, 'closeDay'), body, lang))
}

const EXP_PRINT = { food: 'expFood', supply: 'expSupply', salary: 'expSalary', maint: 'expMaint', util: 'expUtil', other: 'expOther' }
const INC_PRINT = { extra: 'incExtra', other: 'incOther' }

function isFixedMove(m) {
  return m.nature === 'fixed' || (!m.nature && (m.cat === 'salary' || m.cat === 'util'))
}

export function printCashPeriod(state, from, to, t, lang, { seeCa = false } = {}) {
  const fin = financeSummary(state, from, to)
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const logo = safeLogoUrl(state.settings?.logo)
  const when = from === to
    ? formatDate(from, lang, { weekday: true })
    : `${formatDate(from, lang, { short: true })} → ${formatDate(to, lang, { short: true })}`
  const title = seeCa ? t(lang, 'printCashCa') : t(lang, 'printCash')
  const row = (label, val) => `<tr><th>${htmlEsc(label)}</th><td style="text-align:end">${htmlEsc(money(val, lang))}</td></tr>`
  const bm = fin.byMethod || {}
  const caBlock = seeCa ? `
<h2>${htmlEsc(t(lang, 'caPeriod'))}</h2>
<table><tbody>
${row(t(lang, 'caStay'), fin.caStay)}
${row(t(lang, 'caRestaurant'), fin.caRestaurant)}
${row(t(lang, 'caOther'), fin.caOther)}
${row(t(lang, 'caPeriod'), fin.ca)}
</tbody></table>` : ''
  const profitVal = seeCa ? fin.profit : fin.cashProfit
  const payRows = (fin.payments || []).map((p) => {
    const g = (state.guests || []).find((x) => x.id === p.guestId)
    const rm = (state.rooms || []).find((x) => x.id === p.roomId)
    const who = p.source === 'restaurant' ? t(lang, 'spaceRestaurant') : guestName(g)
    const room = rm ? t(lang, 'roomNo', { n: rm.number }) : ''
    return `<tr><td>${htmlEsc(formatDate(p.date, lang, { short: true }))}</td><td>${htmlEsc(who)}${room ? ` · ${htmlEsc(room)}` : ''}</td><td>${htmlEsc(payMethodLabel(p.method, t, lang))}</td><td style="text-align:end">${htmlEsc(money(p.amount, lang))}</td><td></td></tr>`
  }).join('')
  const moveRows = (fin.moves || []).map((m) => {
    const cat = m.type === 'out'
      ? t(lang, EXP_PRINT[m.cat] || 'expOther')
      : t(lang, INC_PRINT[m.cat] || 'incOther')
    const nat = m.type === 'out' ? (isFixedMove(m) ? t(lang, 'natureFixed') : t(lang, 'natureVariable')) : ''
    return `<tr><td>${htmlEsc(formatDate(m.date, lang, { short: true }))}</td><td>${htmlEsc(cat)}${nat ? ` · ${htmlEsc(nat)}` : ''}${m.note ? ` · ${htmlEsc(m.note)}` : ''}</td><td>${htmlEsc(payMethodLabel(m.method, t, lang))}</td><td style="text-align:end">${m.type === 'in' ? htmlEsc(money(m.amount, lang)) : ''}</td><td style="text-align:end">${m.type === 'out' ? htmlEsc(money(m.amount, lang)) : ''}</td></tr>`
  }).join('')
  const empty = `<tr><td colspan="5">${htmlEsc(t(lang, 'none'))}</td></tr>`
  const body = `
${logo ? `<p><img src="${htmlEsc(logo)}" alt="" style="height:56px;max-width:160px;object-fit:contain"></p>` : ''}
<h1>${htmlEsc(title)}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b><br>${htmlEsc(when)}</p>
<h2>${htmlEsc(t(lang, 'navCash'))}</h2>
<table><tbody>
${from === to ? row(t(lang, 'cashOpening'), fin.opening) : ''}
${row(t(lang, 'revenue'), fin.entries)}
${row(t(lang, 'expFixed'), fin.expFixed)}
${row(t(lang, 'expVar'), fin.expVar)}
${row(t(lang, 'cashOut'), fin.expenses)}
${from === to ? row(t(lang, 'cashTheoretical'), fin.theoretical) : row(t(lang, 'cashBalance'), fin.balance)}
${row(t(lang, 'collected'), fin.paid)}
${row(t(lang, 'payCash'), bm.cash)}
${row(t(lang, 'payCard'), bm.card)}
${row(t(lang, 'payTransfer'), bm.transfer)}
${row(t(lang, 'payCheque'), bm.cheque)}
</tbody></table>
${caBlock}
<h2>${htmlEsc(t(lang, 'profit'))}</h2>
<table><tbody>
${row(t(lang, 'profit'), profitVal)}
</tbody></table>
<h2>${htmlEsc(t(lang, 'payments'))}</h2>
<table><thead><tr><th>${htmlEsc(t(lang, 'date'))}</th><th>${htmlEsc(t(lang, 'desc'))}</th><th>${htmlEsc(t(lang, 'method'))}</th><th>${htmlEsc(t(lang, 'cashIn'))}</th><th>${htmlEsc(t(lang, 'cashOut'))}</th></tr></thead>
<tbody>${payRows || empty}</tbody></table>
<h2>${htmlEsc(t(lang, 'cashMoves'))}</h2>
<table><thead><tr><th>${htmlEsc(t(lang, 'date'))}</th><th>${htmlEsc(t(lang, 'desc'))}</th><th>${htmlEsc(t(lang, 'method'))}</th><th>${htmlEsc(t(lang, 'cashIn'))}</th><th>${htmlEsc(t(lang, 'cashOut'))}</th></tr></thead>
<tbody>${moveRows || empty}</tbody></table>
<div class="sign"><div><div>${htmlEsc(t(lang, 'signature'))}</div><div class="line"></div></div></div>
<p class="meta" style="margin-top:16px">${htmlEsc(t(lang, 'printedOn'))} ${htmlEsc(formatDate(todayISO(), lang))}</p>`
  printHtml(policeShell(title, body, lang))
}

export function printGroupInvoice(state, group, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const logo = safeLogoUrl(state.settings?.logo)
  const stays = (state.reservations || []).filter((r) => r.groupId === group.id && r.status !== 'cancelled')
  let ht = 0
  let tva = 0
  let stay = 0
  let gross = 0
  let paid = 0
  const allPays = []
  const rows = stays.map((r) => {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    const fo = folio(r, state.settings)
    ht += fo.ht
    tva += fo.tva
    stay += fo.stay
    gross += fo.gross
    paid += fo.paid
    for (const p of r.payments || []) allPays.push(p)
    return `<tr><td>${htmlEsc(guestName(g))}</td><td>${htmlEsc(rm?.number)}</td><td>${htmlEsc(r.checkIn)} → ${htmlEsc(r.checkOut)}</td><td>${htmlEsc(money(fo.gross, lang))}</td><td>${htmlEsc(money(fo.paid, lang))}</td></tr>`
  }).join('')
  const body = `
${logo ? `<p><img src="${htmlEsc(logo)}" alt="" style="height:64px;max-width:180px;object-fit:contain"></p>` : ''}
<h1>${htmlEsc(t(lang, 'groupInvoice'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b><br>${htmlEsc(formatDate(todayISO(), lang))}</p>
<div class="box">
<p><b>${htmlEsc(t(lang, 'billedTo'))}</b><br>
${htmlEsc(group.company || group.name)}<br>
${group.nif ? `${htmlEsc(t(lang, 'nif'))}: ${htmlEsc(group.nif)}<br>` : ''}
${htmlEsc(group.address || '')}<br>${htmlEsc(group.phone || '')}</p>
</div>
<table><thead><tr>
<th>${htmlEsc(t(lang, 'guest'))}</th><th>${htmlEsc(t(lang, 'room'))}</th><th>${htmlEsc(t(lang, 'stay'))}</th>
<th>${htmlEsc(t(lang, 'totalTtc'))}</th><th>${htmlEsc(t(lang, 'paid'))}</th>
</tr></thead><tbody>${rows}</tbody></table>
<p><b>HT ${htmlEsc(money(ht, lang))}</b> · ${htmlEsc(t(lang, 'vat'))} ${htmlEsc(money(tva, lang))} · ${htmlEsc(t(lang, 'stayTax'))} ${htmlEsc(money(stay, lang))}<br>
<b>${htmlEsc(t(lang, 'totalTtc'))} ${htmlEsc(money(gross, lang))}</b> · ${htmlEsc(t(lang, 'paid'))} ${htmlEsc(money(paid, lang))} · ${htmlEsc(t(lang, 'due'))} ${htmlEsc(money(gross - paid, lang))}</p>
<p><b>${htmlEsc(paidByText(allPays, t, lang))}</b></p>
${allPays.length ? `<table><thead><tr><th>${htmlEsc(t(lang, 'date'))}</th><th>${htmlEsc(t(lang, 'method'))}</th><th>${htmlEsc(t(lang, 'amount'))}</th></tr></thead><tbody>${allPays.map((p) => `<tr><td>${htmlEsc(formatDate(p.date, lang, { short: true }))}</td><td>${htmlEsc(payLabel(p.method, t, lang))}${p.ref ? ` · ${htmlEsc(p.ref)}` : ''}</td><td>${htmlEsc(money(p.amount, lang))}</td></tr>`).join('')}</tbody></table>` : ''}
<div class="sign"><div><div>${htmlEsc(t(lang, 'signature'))}</div><div class="line"></div></div></div>`
  printHtml(policeShell(t(lang, 'groupInvoice'), body, lang))
}

export function printBreakfast(state, nightDate, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const morning = addDays(nightDate, 1)
  const list = breakfastList(state, nightDate)
  const MEAL = { bb: t(lang, 'mealBb'), hb: t(lang, 'mealHb'), fb: t(lang, 'mealFb') }
  const rows = list.rows.map((x) => `<tr>
    <td>${htmlEsc(x.room?.number)}</td>
    <td>${htmlEsc(guestName(x.guest))}</td>
    <td>${htmlEsc(MEAL[x.mealPlan] || x.mealPlan)}</td>
    <td>${htmlEsc(x.adults)}</td>
    <td>${htmlEsc(x.children)}</td>
  </tr>`).join('')
  const body = `
<h1>${htmlEsc(t(lang, 'breakfastList'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b><br>${htmlEsc(t(lang, 'breakfastFor', { d: formatDate(morning, lang, { weekday: true }) }))}</p>
<table><thead><tr>
<th>${htmlEsc(t(lang, 'room'))}</th><th>${htmlEsc(t(lang, 'guest'))}</th><th>${htmlEsc(t(lang, 'mealPlan'))}</th>
<th>${htmlEsc(t(lang, 'adults'))}</th><th>${htmlEsc(t(lang, 'children'))}</th>
</tr></thead><tbody>${rows || `<tr><td colspan="5">${htmlEsc(t(lang, 'none'))}</td></tr>`}</tbody></table>
<p><b>${htmlEsc(t(lang, 'breakfastTotal'))}: ${list.total}</b> (${list.adults} ${htmlEsc(t(lang, 'adults'))} · ${list.children} ${htmlEsc(t(lang, 'children'))})</p>
<div class="sign"><div><div>${htmlEsc(t(lang, 'signature'))}</div><div class="line"></div></div></div>`
  printHtml(policeShell(t(lang, 'breakfastList'), body, lang))
}

function payLabel(method, t, lang) {
  return payMethodLabel(method, t, lang)
}

function stampBlock(fo, t, lang, withTotal) {
  if (fo.stamp > 0) {
    const extra = withTotal
      ? `<div class="line tot"><span>${htmlEsc(t(lang, 'totalToPay'))}</span><span>${htmlEsc(money(fo.gross + fo.stamp, lang))}</span></div>`
      : ''
    return `<div class="line"><span>${htmlEsc(stampDutyText(fo, t, lang))}</span><span>${htmlEsc(money(fo.stamp, lang))}</span></div>${extra}`
  }
  if (fo.stampEnabled) {
    return `<p class="meta">${htmlEsc(t(lang, 'stampDutyHint'))}</p>`
  }
  return ''
}

function paymentsHtml(res, t, lang) {
  const pays = res.payments || []
  const stamp = paidByText(pays, t, lang)
  const rows = pays.map((p) => `<tr><td>${htmlEsc(formatDate(p.date, lang, { short: true }))}</td><td>${htmlEsc(payLabel(p.method, t, lang))}${p.ref ? ` · ${htmlEsc(p.ref)}` : ''}</td><td>${htmlEsc(money(p.amount, lang))}</td></tr>`).join('')
  const table = pays.length
    ? `<table><thead><tr><th>${htmlEsc(t(lang, 'date'))}</th><th>${htmlEsc(t(lang, 'method'))}</th><th>${htmlEsc(t(lang, 'amount'))}</th></tr></thead><tbody>${rows}</tbody></table>`
    : ''
  return `<div class="line ${pays.length ? 'ok' : 'due'}"><span>${htmlEsc(stamp)}</span></div>${table}`
}

function hotelHeadHtml(state, lang) {
  const hotel = state.settings || {}
  const name = lang === 'ar' ? (hotel.hotelNameAr || hotel.hotelNameFr) : (hotel.hotelNameFr || hotel.hotelNameAr)
  const addr = lang === 'ar' ? (hotel.addressAr || hotel.addressFr) : (hotel.addressFr || hotel.addressAr)
  const logoSrc = safeLogoUrl(hotel.logo)
  const logo = logoSrc
    ? `<p><img src="${htmlEsc(logoSrc)}" alt="${htmlEsc(name || '')}" style="height:72px;max-width:200px;object-fit:contain"></p>`
    : ''
  const fiscal = [
    hotel.rc ? `RC: ${hotel.rc}` : '',
    hotel.nif ? `NIF: ${hotel.nif}` : '',
    hotel.nis ? `NIS: ${hotel.nis}` : '',
    hotel.ai ? `AI: ${hotel.ai}` : '',
  ].filter(Boolean).join(' · ')
  const contact = [hotel.phone, hotel.email].filter(Boolean).join(' · ')
  return `${logo}<h3>${htmlEsc(name || '')}</h3><p class="meta">${htmlEsc(addr || '')}${contact ? `<br>${htmlEsc(contact)}` : ''}${fiscal ? `<br>${htmlEsc(fiscal)}` : ''}</p>`
}

function docShell(title, body, lang) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  return `<!doctype html><html lang="${safeLang(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${htmlEsc(title)}</title>
<style>
@page{size:A4;margin:14mm}
body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#111;max-width:720px;margin:0 auto}
h1{font-size:22px;margin:8px 0 6px;color:#122018;letter-spacing:.1em}
h3{margin:0 0 4px;font-size:17px}
.meta{color:#555;font-size:13px;line-height:1.45;margin:0 0 12px}
.line{display:flex;flex-direction:row;direction:ltr;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid #eee;font-size:14px}
.line>span:last-child,b,td{direction:ltr;unicode-bidi:isolate}
.line.tot{border-top:2px solid #122018;border-bottom:0;margin-top:8px;padding-top:10px;font-weight:700;font-size:16px}
.line.ok{color:#1f6b48;font-weight:700}
.line.due{color:#9b2c2c;font-weight:700}
.sign{display:flex;gap:40px;margin-top:40px}.sign>div{flex:1}.bar{border-bottom:1px solid #999;height:44px;margin-top:6px}
table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:start;font-size:13px}
</style></head><body>${body}</body></html>`
}

export function receiptDoc(state, res, t, lang) {
  const hotel = state.settings || {}
  const guest = (state.guests || []).find((g) => g.id === res.guestId)
  const room = (state.rooms || []).find((r) => r.id === res.roomId)
  const fo = folio(res, hotel)
  const no = receiptNumber(res, hotel)
  const lastPay = [...(res.payments || [])].pop()
  const discLabel = `${t(lang, 'discount')}${fo.discPct > 0 ? ` ${fo.discPct} %` : ''}${res.discountReason ? ` · ${res.discountReason}` : ''}`
  const extraPays = (res.payments || []).length > 1
    ? `<div style="margin-top:12px">${(res.payments || []).map((p) => `<div class="line"><span>${htmlEsc(formatDate(p.date, lang, { short: true }))} · ${htmlEsc(payLabel(p.method, t, lang))}${p.ref ? ` · ${htmlEsc(p.ref)}` : ''}</span><span>${htmlEsc(money(p.amount, lang))}</span></div>`).join('')}</div>`
    : ''
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(t(lang, 'receiptTitle'))}</h1>
<p class="meta"><b>${htmlEsc(t(lang, 'receiptNo'))}</b> ${htmlEsc(no)}<br>${htmlEsc(t(lang, 'printedOn'))} ${htmlEsc(formatDate(todayISO(), lang))}</p>
<div class="line"><span>${htmlEsc(t(lang, 'guest'))}</span><b>${htmlEsc(guestName(guest))}</b></div>
${guest?.phone ? `<div class="line"><span>${htmlEsc(t(lang, 'phone'))}</span><span>${htmlEsc(guest.phone)}</span></div>` : ''}
<div class="line"><span>${htmlEsc(t(lang, 'room'))}</span><span>${htmlEsc(t(lang, 'roomNo', { n: room?.number }))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'stay'))}</span><span>${htmlEsc(formatDate(res.checkIn, lang))} → ${htmlEsc(formatDate(res.checkOut, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'nights'))}</span><span>${fo.n}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'priceNormal'))}</span><span>${htmlEsc(money(fo.subtotal, lang))}</span></div>
<div class="line ok"><span>${htmlEsc(discLabel)}</span><span>− ${htmlEsc(money(fo.discount, lang))}</span></div>
<div class="line tot"><span>${htmlEsc(t(lang, 'priceFinal'))}</span><span>${htmlEsc(money(fo.gross, lang))}</span></div>
${stampBlock(fo, t, lang, false)}
<div class="line ${(res.payments || []).length ? 'ok' : 'due'}"><span>${htmlEsc(paidByText(res.payments, t, lang))}</span></div>
${lastPay ? `<div class="line ok"><span>${htmlEsc(t(lang, 'amountReceived'))}</span><span>${htmlEsc(money(lastPay.amount, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'method'))}</span><span>${htmlEsc(payLabel(lastPay.method, t, lang))}${lastPay.ref ? ` · ${htmlEsc(lastPay.ref)}` : ''}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'date'))}</span><span>${htmlEsc(formatDate(lastPay.date, lang))}</span></div>` : ''}
<div class="line"><span>${htmlEsc(t(lang, 'paid'))}</span><span>${htmlEsc(money(fo.paid, lang))}</span></div>
<div class="line ${fo.due > 0 ? 'due' : 'ok'}"><span>${htmlEsc(t(lang, 'restDue'))}</span><b>${htmlEsc(money(Math.max(0, fo.due), lang))}</b></div>
${extraPays}
<p style="margin-top:18px">${htmlEsc(t(lang, 'thankYou'))}</p>
<div class="sign"><div><div class="meta">${htmlEsc(t(lang, 'invoiceGuest'))}</div><div class="bar"></div></div><div><div class="meta">${htmlEsc(t(lang, 'signature'))}</div><div class="bar"></div></div></div>`
  const hotelName = lang === 'ar' ? (hotel.hotelNameAr || hotel.hotelNameFr) : (hotel.hotelNameFr || hotel.hotelNameAr)
  return {
    no,
    html: docShell(no, body, lang),
    subject: `${t(lang, 'receiptTitle')} ${no}${hotelName ? ` — ${hotelName}` : ''}`,
    from: hotel.email || '',
  }
}

export function printReceipt(state, res, t, lang) {
  printHtml(receiptDoc(state, res, t, lang).html)
}

export function printGuide(lang, t) {
  const sections = guideSections(lang)
  const body = `
<h1>${htmlEsc(t(lang, 'navGuide'))}</h1>
<p class="meta">${htmlEsc(t(lang, 'guideIntro'))}</p>
${sections.map((s, i) => `
<h2 style="font-size:16px;margin:18px 0 6px;color:#122018">${i + 1}. ${htmlEsc(s.title)}</h2>
<ol style="padding-inline-start:22px;margin:0 0 8px">${s.steps.map((x) => `<li style="margin:5px 0">${htmlEsc(x)}</li>`).join('')}</ol>
${s.tip ? `<p class="meta"><b>${htmlEsc(t(lang, 'guideTip'))}</b> ${htmlEsc(s.tip)}</p>` : ''}
`).join('')}
`
  printHtml(docShell(t(lang, 'navGuide'), body, lang))
}

function billedClientBlockHtml(bill, guest, t, lang) {
  const hasCompany = Boolean(bill?.company || bill?.nif || bill?.nis || bill?.ai || bill?.rc)
  if (!hasCompany) return ''
  const fiscal = [
    bill.rc ? `RC: ${bill.rc}` : '',
    bill.nif ? `NIF: ${bill.nif}` : '',
    bill.nis ? `NIS: ${bill.nis}` : '',
    bill.ai ? `AI: ${bill.ai}` : '',
  ].filter(Boolean).join(' · ')
  return `<div style="border:1px solid #d4d4d4;border-radius:6px;padding:10px 12px;margin:10px 0 12px;font-size:13px;line-height:1.5">
<div style="font-size:11px;text-transform:uppercase;color:#666;letter-spacing:.06em">${htmlEsc(t(lang, 'billedTo'))}</div>
<div><b>${htmlEsc(bill.company || guestName(guest))}</b></div>
${bill.address ? `<div>${htmlEsc(bill.address)}</div>` : ''}
${fiscal ? `<div style="color:#333">${htmlEsc(fiscal)}</div>` : ''}
${guest ? `<div style="color:#666;font-size:12px">${htmlEsc(t(lang, 'guest'))}: ${htmlEsc(guestName(guest))}</div>` : ''}
</div>`
}

function vatLinesHtml(fo, t, lang) {
  const bd = Array.isArray(fo.vatBreakdown) ? fo.vatBreakdown : []
  if (bd.length > 1) {
    return bd.map((b) => {
      const label = b.rate > 0
        ? `${t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: b.rate })} (HT ${money(b.ht, lang)})`
        : `${tr(lang, 'Exonéré TVA 0 %', 'VAT Exempt 0%', 'معفى من الرسم 0%')} (HT ${money(b.ht, lang)})`
      return `<div class="line"><span>${htmlEsc(label)}</span><span>${htmlEsc(money(b.tva, lang))}</span></div>`
    }).join('')
  }
  return fo.tva > 0
    ? `<div class="line"><span>${htmlEsc(t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: fo.taxRate }))}</span><span>${htmlEsc(money(fo.tva, lang))}</span></div>`
    : ''
}

export function invoiceDoc(state, res, t, lang) {
  const hotel = state.settings || {}
  const guest = (state.guests || []).find((g) => g.id === res.guestId)
  const room = (state.rooms || []).find((r) => r.id === res.roomId)
  const tp = (state.roomTypes || []).find((x) => x.id === room?.typeId)
  const bill = billedParty(res, state)
  const fo = folio(res, hotel)
  const no = invoiceNumber(res, hotel)
  const mealRates = hotel.mealRates || {}
  const MEAL = { ro: t(lang, 'mealRo'), bb: t(lang, 'mealBb'), hb: t(lang, 'mealHb'), fb: t(lang, 'mealFb') }
  const rows = [
    `<tr><td>${htmlEsc(`${t(lang, 'roomNights')} ${t(lang, 'roomNo', { n: room?.number })} · ${roomTypeName(tp, lang)}`)}</td><td>${fo.n}</td><td>${htmlEsc(money(res.rate, lang))}</td><td>${htmlEsc(money(fo.room, lang))}</td></tr>`,
  ]
  if (fo.meal) {
    rows.push(`<tr><td>${htmlEsc(`${t(lang, 'meals')} · ${MEAL[res.mealPlan] || ''}`)}</td><td>${fo.n * (res.adults || 1)}</td><td>${htmlEsc(money(mealRates[res.mealPlan] || 0, lang))}</td><td>${htmlEsc(money(fo.meal, lang))}</td></tr>`)
  }
  if (fo.early) rows.push(`<tr><td>${htmlEsc(t(lang, 'earlyCheckIn'))}</td><td>1</td><td>${htmlEsc(money(fo.early, lang))}</td><td>${htmlEsc(money(fo.early, lang))}</td></tr>`)
  if (fo.late) rows.push(`<tr><td>${htmlEsc(t(lang, 'lateCheckOut'))}</td><td>1</td><td>${htmlEsc(money(fo.late, lang))}</td><td>${htmlEsc(money(fo.late, lang))}</td></tr>`)
  for (const c of res.charges || []) {
    const vatNote = c.vatRate !== undefined && c.vatRate !== null && c.vatRate !== '' && Number(c.vatRate) !== fo.taxRate
      ? ` (TVA ${Number(c.vatRate)} %)`
      : ''
    rows.push(`<tr><td>${htmlEsc(`${c.desc}${vatNote}`)}</td><td>${htmlEsc(c.qty)}</td><td>${htmlEsc(money(c.amount, lang))}</td><td>${htmlEsc(money(Number(c.amount) * (Number(c.qty) || 1), lang))}</td></tr>`)
  }
  const isCopy = Number(res.invoicePrintCount || 0) > 1
  const copyTag = isCopy
    ? `<span style="display:inline-block;margin-inline-start:10px;padding:2px 10px;border:2px solid #b7354a;color:#b7354a;font-size:12px;font-weight:800;letter-spacing:.12em;border-radius:4px">${htmlEsc(t(lang, 'invoiceCopyBadge'))}</span>`
    : ''
  const discLabel = `${t(lang, 'discount')}${fo.discPct > 0 ? ` ${fo.discPct} %` : ''}${res.discountReason ? ` · ${res.discountReason}` : ''}`
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(t(lang, 'invoiceTitle'))}${copyTag}</h1>
<p class="meta"><b>${htmlEsc(t(lang, 'invoiceNo'))}</b> ${htmlEsc(no)}<br>${htmlEsc(guestName(guest))} · ${htmlEsc(guest?.phone || '')}<br>${htmlEsc(formatDate(res.checkIn, lang))} → ${htmlEsc(formatDate(res.checkOut, lang))} · ${htmlEsc(t(lang, 'roomNo', { n: room?.number }))}</p>
${billedClientBlockHtml(bill, guest, t, lang)}
<table><thead><tr><th>${htmlEsc(t(lang, 'line'))}</th><th>${htmlEsc(t(lang, 'qty'))}</th><th>${htmlEsc(t(lang, 'unit'))}</th><th>${htmlEsc(t(lang, 'total'))}</th></tr></thead><tbody>${rows.join('')}</tbody></table>
<div class="line"><span>${htmlEsc(t(lang, 'priceNormal'))}</span><span>${htmlEsc(money(fo.subtotal, lang))}</span></div>
<div class="line ok"><span>${htmlEsc(discLabel)}</span><span>− ${htmlEsc(money(fo.discount, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, fo.taxIncluded ? 'htDont' : 'htLabel'))}</span><span>${htmlEsc(money(fo.ht, lang))}</span></div>
${vatLinesHtml(fo, t, lang)}
${fo.stay > 0 ? `<div class="line"><span>${htmlEsc(t(lang, fo.taxIncluded ? 'stayTaxDont' : 'stayTax'))}</span><span>${htmlEsc(money(fo.stay, lang))}</span></div>` : ''}
<div class="line tot"><span>${htmlEsc(t(lang, 'priceFinal'))}</span><span>${htmlEsc(money(fo.gross, lang))}</span></div>
${stampBlock(fo, t, lang, true)}
${paymentsHtml(res, t, lang)}
<div class="line"><span>${htmlEsc(t(lang, 'paid'))}</span><span>${htmlEsc(money(fo.paid, lang))}</span></div>
<div class="line ${fo.due > 0 ? 'due' : 'ok'}"><span>${htmlEsc(t(lang, 'restDue'))}</span><b>${htmlEsc(money(Math.max(0, fo.due), lang))}</b></div>
<p>${htmlEsc(t(lang, 'thankYou'))}</p>
<div class="sign"><div><div class="meta">${htmlEsc(t(lang, 'invoiceGuest'))}</div><div class="bar"></div></div><div><div class="meta">${htmlEsc(t(lang, 'signature'))}</div><div class="bar"></div></div></div>`
  const hotelName = lang === 'ar' ? (hotel.hotelNameAr || hotel.hotelNameFr) : (hotel.hotelNameFr || hotel.hotelNameAr)
  return {
    no,
    isCopy,
    html: docShell(no, body, lang),
    subject: `${t(lang, 'invoiceTitle')} ${no}${hotelName ? ` — ${hotelName}` : ''}`,
    from: hotel.email || '',
  }
}

export function printInvoice(state, res, t, lang) {
  printHtml(invoiceDoc(state, res, t, lang).html)
}

export function splitInvoiceDoc(state, res, target, t, lang) {
  const hotel = state.settings || {}
  const guest = (state.guests || []).find((g) => g.id === res.guestId)
  const room = (state.rooms || []).find((r) => r.id === res.roomId)
  const tp = (state.roomTypes || []).find((x) => x.id === room?.typeId)
  const summary = splitBillingSummary(res, hotel, state)
  const isCompany = target === 'company'
  const fo = isCompany ? summary.company : summary.guest
  const baseNo = invoiceNumber(res, hotel)
  const no = isCompany
    ? (res.companyInvoiceNo || `${baseNo}-SOC`)
    : (res.guestInvoiceNo || `${baseNo}-CLI`)
  const printCount = isCompany ? Number(res.companyInvoicePrintCount || 0) : Number(res.guestInvoicePrintCount || 0)
  const isCopy = printCount > 1
  const copyTag = isCopy
    ? `<span style="display:inline-block;margin-inline-start:10px;padding:2px 10px;border:2px solid #b7354a;color:#b7354a;font-size:12px;font-weight:800;letter-spacing:.12em;border-radius:4px">${htmlEsc(t(lang, 'invoiceCopyBadge'))}</span>`
    : ''
  const titleSuffix = isCompany
    ? tr(lang, 'FACTURE SOCIÉTÉ', 'CORPORATE INVOICE', 'فاتورة الشركة')
    : tr(lang, 'FACTURE CLIENT (EXTRAS)', 'GUEST INVOICE (EXTRAS)', 'فاتورة النزيل (إضافات)')
  const MEAL = { ro: t(lang, 'mealRo'), bb: t(lang, 'mealBb'), hb: t(lang, 'mealHb'), fb: t(lang, 'mealFb') }
  const rows = fo.items.map((it) => {
    let label = it.desc || ''
    if (it.kind === 'room') label = `${t(lang, 'roomNights')} ${t(lang, 'roomNo', { n: room?.number })} · ${roomTypeName(tp, lang)}`
    else if (it.kind === 'meal') label = `${t(lang, 'meals')} · ${MEAL[res.mealPlan] || ''}`
    else if (it.kind === 'early') label = t(lang, 'earlyCheckIn')
    else if (it.kind === 'late') label = t(lang, 'lateCheckOut')
    const vatNote = it.vatRate !== fo.taxRate ? ` (TVA ${it.vatRate} %)` : ''
    return `<tr><td>${htmlEsc(`${label}${vatNote}`)}</td><td>${htmlEsc(it.qty)}</td><td>${htmlEsc(money(it.unit, lang))}</td><td>${htmlEsc(money(it.amount, lang))}</td></tr>`
  })
  const clientBlock = isCompany
    ? billedClientBlockHtml(summary.party, guest, t, lang)
    : `<p class="meta"><b>${htmlEsc(guestName(guest))}</b>${guest?.phone ? ` · ${htmlEsc(guest.phone)}` : ''}</p>`
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(titleSuffix)}${copyTag}</h1>
<p class="meta"><b>${htmlEsc(t(lang, 'invoiceNo'))}</b> ${htmlEsc(no)}<br>${htmlEsc(formatDate(res.checkIn, lang))} → ${htmlEsc(formatDate(res.checkOut, lang))} · ${htmlEsc(t(lang, 'roomNo', { n: room?.number }))}</p>
${clientBlock}
<table><thead><tr><th>${htmlEsc(t(lang, 'line'))}</th><th>${htmlEsc(t(lang, 'qty'))}</th><th>${htmlEsc(t(lang, 'unit'))}</th><th>${htmlEsc(t(lang, 'total'))}</th></tr></thead><tbody>${rows.join('') || `<tr><td colspan="4">${htmlEsc(t(lang, 'none'))}</td></tr>`}</tbody></table>
<div class="line"><span>${htmlEsc(t(lang, 'priceNormal'))}</span><span>${htmlEsc(money(fo.subtotal, lang))}</span></div>
${fo.discount > 0 ? `<div class="line ok"><span>${htmlEsc(t(lang, 'discount'))}</span><span>− ${htmlEsc(money(fo.discount, lang))}</span></div>` : ''}
<div class="line"><span>${htmlEsc(t(lang, fo.taxIncluded ? 'htDont' : 'htLabel'))}</span><span>${htmlEsc(money(fo.ht, lang))}</span></div>
${vatLinesHtml(fo, t, lang)}
${fo.stay > 0 ? `<div class="line"><span>${htmlEsc(t(lang, fo.taxIncluded ? 'stayTaxDont' : 'stayTax'))}</span><span>${htmlEsc(money(fo.stay, lang))}</span></div>` : ''}
<div class="line tot"><span>${htmlEsc(t(lang, 'priceFinal'))}</span><span>${htmlEsc(money(fo.gross, lang))}</span></div>
${stampBlock(fo, t, lang, true)}
${paymentsHtml({ payments: fo.payments }, t, lang)}
<div class="line"><span>${htmlEsc(t(lang, 'paid'))}</span><span>${htmlEsc(money(fo.paid, lang))}</span></div>
<div class="line ${fo.due > 0 ? 'due' : 'ok'}"><span>${htmlEsc(t(lang, 'restDue'))}</span><b>${htmlEsc(money(Math.max(0, fo.due), lang))}</b></div>
<p>${htmlEsc(t(lang, 'thankYou'))}</p>
<div class="sign"><div><div class="meta">${htmlEsc(t(lang, 'invoiceGuest'))}</div><div class="bar"></div></div><div><div class="meta">${htmlEsc(t(lang, 'signature'))}</div><div class="bar"></div></div></div>`
  return { no, isCopy, html: docShell(no, body, lang), fo }
}

export function printSplitInvoice(state, res, target, t, lang) {
  printHtml(splitInvoiceDoc(state, res, target, t, lang).html)
}

export function proformaDoc(state, res, t, lang) {
  const hotel = state.settings || {}
  const guest = (state.guests || []).find((g) => g.id === res.guestId)
  const room = (state.rooms || []).find((r) => r.id === res.roomId)
  const tp = (state.roomTypes || []).find((x) => x.id === room?.typeId)
  const fo = folio(res, hotel)
  const y = (res.checkIn || todayISO()).slice(0, 4)
  const no = `PRO-${y}-${String(res.id || '0001').replace(/\D/g, '').slice(-4).padStart(4, '0')}`
  const MEAL = { ro: t(lang, 'mealRo'), bb: t(lang, 'mealBb'), hb: t(lang, 'mealHb'), fb: t(lang, 'mealFb') }
  const rows = [
    `<tr><td>${htmlEsc(`${t(lang, 'roomNights')} ${t(lang, 'roomNo', { n: room?.number })} · ${roomTypeName(tp, lang)}`)}</td><td>${fo.n}</td><td>${htmlEsc(money(res.rate, lang))}</td><td>${htmlEsc(money(fo.room, lang))}</td></tr>`,
  ]
  if (fo.meal) {
    rows.push(`<tr><td>${htmlEsc(`${t(lang, 'meals')} · ${MEAL[res.mealPlan] || ''}`)}</td><td>${fo.n * (res.adults || 1)}</td><td></td><td>${htmlEsc(money(fo.meal, lang))}</td></tr>`)
  }
  const discLabel = `${t(lang, 'discount')}${fo.discPct > 0 ? ` ${fo.discPct} %` : ''}${res.discountReason ? ` · ${res.discountReason}` : ''}`
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(t(lang, 'proformaTitle'))}</h1>
<p class="meta"><b>${htmlEsc(t(lang, 'proformaNo'))}</b> ${htmlEsc(no)}<br>${htmlEsc(guestName(guest))} · ${htmlEsc(guest?.phone || '')}<br>${htmlEsc(formatDate(res.checkIn, lang))} → ${htmlEsc(formatDate(res.checkOut, lang))} · ${htmlEsc(t(lang, 'roomNo', { n: room?.number }))}</p>
<table><thead><tr><th>${htmlEsc(t(lang, 'line'))}</th><th>${htmlEsc(t(lang, 'qty'))}</th><th>${htmlEsc(t(lang, 'unit'))}</th><th>${htmlEsc(t(lang, 'total'))}</th></tr></thead><tbody>${rows.join('')}</tbody></table>
${fo.discount > 0 ? `<div class="line ok"><span>${htmlEsc(discLabel)}</span><span>− ${htmlEsc(money(fo.discount, lang))}</span></div>` : ''}
<div class="line tot"><span>${htmlEsc(t(lang, 'priceFinal'))}</span><span>${htmlEsc(money(fo.gross, lang))}</span></div>
<p class="meta">${htmlEsc(t(lang, 'proformaNote'))}</p>
<div class="sign"><div><div class="meta">${htmlEsc(t(lang, 'invoiceGuest'))}</div><div class="bar"></div></div><div><div class="meta">${htmlEsc(t(lang, 'signature'))}</div><div class="bar"></div></div></div>`
  return { no, html: docShell(no, body, lang) }
}

export function printProforma(state, res, t, lang) {
  printHtml(proformaDoc(state, res, t, lang).html)
}

function dayListRows(state, list, t, lang, kind) {
  return list.map((r) => {
    const g = (state.guests || []).find((x) => x.id === r.guestId)
    const rm = (state.rooms || []).find((x) => x.id === r.roomId)
    const fo = folio(r, state.settings)
    const pax = (Number(r.adults) || 1) + (Number(r.children) || 0)
    const extra = kind === 'in'
      ? `${nights(r.checkIn, r.checkOut)} · ${r.checkInTime || state.settings?.checkInTime || ''} · ${fo.due > 0 ? t(lang, 'restDue') + ' ' + money(fo.due, lang) : t(lang, 'okBadge')}`
      : `${fo.due > 0 ? t(lang, 'due') + ' ' + money(fo.due, lang) : t(lang, 'okBadge')} · ${state.settings?.checkOutTime || ''}`
    return `<tr><td>${htmlEsc(rm?.number || '—')}</td><td>${htmlEsc(guestName(g))}<br><span class="meta">${htmlEsc(g?.phone || '')}</span></td><td>${pax}</td><td>${htmlEsc(extra)}</td></tr>`
  }).join('')
}

export function printDayLists(state, t, lang) {
  const today = state.today
  const live = (state.reservations || []).filter((r) => r.status !== 'cancelled' && r.status !== 'no_show')
  const arrivals = live.filter((r) => r.checkIn === today && (r.status === 'option' || r.status === 'confirmed'))
  const departures = live.filter((r) => r.checkOut === today && r.status === 'checked_in')
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const when = formatDate(today, lang, { weekday: true })
  const th = `<thead><tr><th>${htmlEsc(t(lang, 'room'))}</th><th>${htmlEsc(t(lang, 'guest'))}</th><th>${htmlEsc(t(lang, 'persons'))}</th><th>${htmlEsc(t(lang, 'notes'))}</th></tr></thead>`
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(t(lang, 'printDayLists'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b> · ${htmlEsc(when)}</p>
<h3>${htmlEsc(t(lang, 'arrivals'))} · ${arrivals.length}</h3>
<table>${th}<tbody>${dayListRows(state, arrivals, t, lang, 'in') || `<tr><td colspan="4">${htmlEsc(t(lang, 'noArrivals'))}</td></tr>`}</tbody></table>
<h3>${htmlEsc(t(lang, 'departures'))} · ${departures.length}</h3>
<table>${th}<tbody>${dayListRows(state, departures, t, lang, 'out') || `<tr><td colspan="4">${htmlEsc(t(lang, 'noDepartures'))}</td></tr>`}</tbody></table>`
  printHtml(docShell(`${t(lang, 'printDayLists')} · ${when}`, body, lang))
}

export function buildTourismStatsHtml(state, rep, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const rows = (rep.rows || []).map((r) => (
    `<tr><td>${htmlEsc(r.nationality)}</td><td>${htmlEsc(r.arrivals)}</td><td>${htmlEsc(r.guests)}</td><td>${htmlEsc(r.roomNights)}</td><td>${htmlEsc(r.paxNights)}</td><td>${htmlEsc(r.avgStay)}</td></tr>`
  )).join('')
  const purposeRows = (rep.byPurpose || []).map((p) => (
    `<tr><td>${htmlEsc(stayPurposeLabel(p.purpose, lang))}</td><td>${htmlEsc(p.arrivals)}</td><td>${htmlEsc(p.guests)}</td><td>${htmlEsc(p.roomNights)}</td><td>${htmlEsc(p.paxNights)}</td><td>${htmlEsc(p.avgStay)}</td></tr>`
  )).join('')
  const purposeSection = purposeRows
    ? `<h3 style="margin-top:20px">${htmlEsc(tr(lang, 'Ventilation par motif de séjour (DTA)', 'Breakdown by stay purpose (DTA)', 'التوزيع حسب غرض الإقامة'))}</h3>
<table><thead><tr><th>${htmlEsc(tr(lang, 'Motif de séjour', 'Stay purpose', 'غرض الإقامة'))}</th><th>${htmlEsc(t(lang, 'tourismArrivals'))}</th><th>${htmlEsc(t(lang, 'tourismGuests'))}</th><th>${htmlEsc(t(lang, 'tourismRoomNights'))}</th><th>${htmlEsc(t(lang, 'tourismPaxNights'))}</th><th>${htmlEsc(t(lang, 'tourismAvgStay'))}</th></tr></thead>
<tbody>${purposeRows}</tbody></table>`
    : ''
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(t(lang, 'tourismTitle'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b> · ${htmlEsc(formatDate(rep.from, lang))} → ${htmlEsc(formatDate(rep.to, lang))}<br>${htmlEsc(t(lang, 'tourismDomestic'))}: ${htmlEsc(rep.totals.domesticGuests)} · ${htmlEsc(t(lang, 'tourismForeign'))}: ${htmlEsc(rep.totals.foreignGuests)}</p>
<table><thead><tr><th>${htmlEsc(t(lang, 'tourismNationality'))}</th><th>${htmlEsc(t(lang, 'tourismArrivals'))}</th><th>${htmlEsc(t(lang, 'tourismGuests'))}</th><th>${htmlEsc(t(lang, 'tourismRoomNights'))}</th><th>${htmlEsc(t(lang, 'tourismPaxNights'))}</th><th>${htmlEsc(t(lang, 'tourismAvgStay'))}</th></tr></thead>
<tbody>${rows || `<tr><td colspan="6">${htmlEsc(t(lang, 'none'))}</td></tr>`}
<tr><td><b>TOTAL</b></td><td><b>${htmlEsc(rep.totals.arrivals)}</b></td><td><b>${htmlEsc(rep.totals.guests)}</b></td><td><b>${htmlEsc(rep.totals.roomNights)}</b></td><td><b>${htmlEsc(rep.totals.paxNights)}</b></td><td><b>${htmlEsc(rep.totals.avgStay)}</b></td></tr>
</tbody></table>
${purposeSection}
<div class="sign"><div><div class="meta">${htmlEsc(t(lang, 'date'))}: ${htmlEsc(formatDate(todayISO(), lang))}</div><div class="bar"></div></div><div><div class="meta">${htmlEsc(t(lang, 'signature'))}</div><div class="bar"></div></div></div>`
  return docShell(t(lang, 'tourismTitle'), body, lang)
}

export function printTourismStats(state, rep, t, lang) {
  printHtml(buildTourismStatsHtml(state, rep, t, lang))
}

export function buildMainCouranteHtml(state, mc, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const title = tr(lang, 'Main courante journalière', 'Daily hotel ledger (Main Courante)', 'اليومية الفندقية')
  const rows = (mc.stayRows || []).map((r) => (
    `<tr>
      <td>${htmlEsc(r.roomNumber)}</td>
      <td>${htmlEsc(r.guestName)}${r.company ? `<br><span style="color:#666;font-size:11px">${htmlEsc(r.company)}</span>` : ''}</td>
      <td>${htmlEsc(r.pax)}</td>
      <td style="text-align:end">${htmlEsc(money(r.roomCa, lang))}</td>
      <td style="text-align:end">${htmlEsc(money(r.mealCa, lang))}</td>
      <td style="text-align:end">${htmlEsc(money(r.extrasCa, lang))}</td>
      <td style="text-align:end"><b>${htmlEsc(money(r.dayCa, lang))}</b></td>
      <td style="text-align:end">${htmlEsc(money(r.paidDay, lang))}</td>
      <td style="text-align:end">${htmlEsc(money(r.debtorBalance, lang))}</td>
    </tr>`
  )).join('')
  const posRow = mc.totals.restoDirectCa > 0
    ? `<tr>
      <td>POS</td>
      <td>${htmlEsc(tr(lang, 'Restaurant (tickets directs)', 'Restaurant (direct tickets)', 'المطعم (مبيعات مباشرة)'))}</td>
      <td>—</td>
      <td style="text-align:end">0</td>
      <td style="text-align:end">0</td>
      <td style="text-align:end">${htmlEsc(money(mc.totals.restoDirectCa, lang))}</td>
      <td style="text-align:end"><b>${htmlEsc(money(mc.totals.restoDirectCa, lang))}</b></td>
      <td style="text-align:end">${htmlEsc(money(mc.totals.restoDirectPaid, lang))}</td>
      <td style="text-align:end">${htmlEsc(money(Math.max(0, mc.totals.restoDirectCa - mc.totals.restoDirectPaid), lang))}</td>
    </tr>`
    : ''
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(title)}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b> · ${htmlEsc(formatDate(mc.date, lang, { weekday: true }))}</p>
<table><thead><tr>
<th>${htmlEsc(t(lang, 'room'))}</th>
<th>${htmlEsc(t(lang, 'guest'))}</th>
<th>${htmlEsc(t(lang, 'pax'))}</th>
<th>${htmlEsc(tr(lang, 'CA Ch.', 'Room', 'الغرفة'))}</th>
<th>${htmlEsc(tr(lang, 'Repas', 'Meals', 'الوجبات'))}</th>
<th>${htmlEsc(tr(lang, 'Extras', 'Extras', 'إضافات'))}</th>
<th>${htmlEsc(tr(lang, 'Total Jour', 'Day Total', 'إجمالي اليوم'))}</th>
<th>${htmlEsc(tr(lang, 'Encaissé', 'Paid', 'المدفوع'))}</th>
<th>${htmlEsc(tr(lang, 'Débiteur', 'Debtor', 'الذمم'))}</th>
</tr></thead>
<tbody>
${rows || posRow ? `${rows}${posRow}` : `<tr><td colspan="9">${htmlEsc(t(lang, 'none'))}</td></tr>`}
<tr>
  <td colspan="3"><b>TOTAL (${htmlEsc(mc.totals.roomsActive)} ch.)</b></td>
  <td style="text-align:end"><b>${htmlEsc(money(mc.totals.roomCa, lang))}</b></td>
  <td style="text-align:end"><b>${htmlEsc(money(mc.totals.mealCa, lang))}</b></td>
  <td style="text-align:end"><b>${htmlEsc(money(mc.totals.extrasCa + mc.totals.restoDirectCa, lang))}</b></td>
  <td style="text-align:end"><b>${htmlEsc(money(mc.totals.totalDayCa, lang))}</b></td>
  <td style="text-align:end"><b>${htmlEsc(money(mc.totals.totalCollected, lang))}</b></td>
  <td style="text-align:end"><b>${htmlEsc(money(mc.totals.totalDebtors, lang))}</b></td>
</tr>
</tbody></table>
<h3 style="margin-top:16px">${htmlEsc(tr(lang, 'Récapitulatif caisse & modes de règlement', 'Cash & payment methods summary', 'ملخص الصندوق وطرق الدفع'))}</h3>
<div class="line"><span>${htmlEsc(t(lang, 'cashOpening'))}</span><span>${htmlEsc(money(mc.totals.openingCash, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'payCash'))}</span><span>${htmlEsc(money(mc.totals.cash, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'payCard'))}</span><span>${htmlEsc(money(mc.totals.card, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'payCheque'))}</span><span>${htmlEsc(money(mc.totals.cheque, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'payTransfer'))}</span><span>${htmlEsc(money(mc.totals.transfer, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'cashOut'))}</span><span>${htmlEsc(money(mc.totals.expenses, lang))}</span></div>
<div class="line tot"><span>${htmlEsc(t(lang, 'cashTheoretical'))}</span><span>${htmlEsc(money(mc.totals.closingCashTheoretical, lang))}</span></div>
<div class="sign"><div><div class="meta">${htmlEsc(t(lang, 'date'))}: ${htmlEsc(formatDate(todayISO(), lang))}</div><div class="bar"></div></div><div><div class="meta">${htmlEsc(t(lang, 'signature'))}</div><div class="bar"></div></div></div>`
  return policeShell(`${title} · ${mc.date}`, body, lang)
}

export function printMainCourante(state, mc, t, lang) {
  printHtml(buildMainCouranteHtml(state, mc, t, lang))
}

export function printComplaintsRegister(state, list, t, lang) {
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const rows = (list || []).map((c) => (
    `<tr><td>${htmlEsc(c.date)}</td><td>${htmlEsc(c.roomNumber || '—')}</td><td>${htmlEsc(c.guestName || '—')}</td><td>${htmlEsc(t(lang, `cmpCat_${c.category}`))}</td><td>${htmlEsc(c.description)}</td><td>${htmlEsc(c.actionTaken || '—')}</td><td>${htmlEsc(c.status)}</td><td>${htmlEsc(c.paperRegisterRef || '—')}</td></tr>`
  )).join('')
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(t(lang, 'complaintsTitle'))}</h1>
<p class="meta"><b>${htmlEsc(hotel)}</b> · ${htmlEsc(formatDate(todayISO(), lang))}</p>
<table><thead><tr><th>${htmlEsc(t(lang, 'date'))}</th><th>${htmlEsc(t(lang, 'room'))}</th><th>${htmlEsc(t(lang, 'guest'))}</th><th>${htmlEsc(t(lang, 'complaintCat'))}</th><th>${htmlEsc(t(lang, 'complaintDesc'))}</th><th>${htmlEsc(t(lang, 'complaintAction'))}</th><th>${htmlEsc(t(lang, 'status'))}</th><th>${htmlEsc(t(lang, 'complaintPaperRef'))}</th></tr></thead>
<tbody>${rows || `<tr><td colspan="8">${htmlEsc(t(lang, 'none'))}</td></tr>`}</tbody></table>`
  printHtml(docShell(t(lang, 'complaintsTitle'), body, lang))
}

export function printG50Report(state, g50, t, lang) {
  const body = `
${hotelHeadHtml(state, lang)}
<h1>${htmlEsc(t(lang, 'g50Title'))}</h1>
<p class="meta">${htmlEsc(formatDate(g50.from, lang))} → ${htmlEsc(formatDate(g50.to, lang))} · ${htmlEsc(t(lang, 'printedOn'))} ${htmlEsc(formatDate(todayISO(), lang))}</p>
<div class="line"><span>${htmlEsc(t(lang, 'g50CaHt'))}</span><b>${htmlEsc(money(g50.caHt, lang))}</b></div>
<div class="line"><span>${htmlEsc(t(lang, 'g50CaTtc'))}</span><b>${htmlEsc(money(g50.caTtc, lang))}</b></div>
<div class="line"><span>${htmlEsc(t(lang, 'g50Vat'))} (${htmlEsc(g50.taxRate)} %)</span><b>${htmlEsc(money(g50.tvaCollected, lang))}</b></div>
<div class="line"><span>${htmlEsc(t(lang, 'g50StayTax'))}</span><b>${htmlEsc(money(g50.stayTaxTotal, lang))}</b></div>
<div class="line"><span>${htmlEsc(t(lang, 'g50StampCash'))}</span><b>${htmlEsc(money(g50.stampDutyCashTotal, lang))}</b></div>
<div class="line tot"><span>${htmlEsc(t(lang, 'g50TotalTaxes'))}</span><span>${htmlEsc(money(g50.totalTaxesDue, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'g50CashTotal'))}</span><span>${htmlEsc(money(g50.cashTotal, lang))}</span></div>
<div class="line"><span>${htmlEsc(t(lang, 'g50BankTotal'))}</span><span>${htmlEsc(money(g50.bankTotal, lang))}</span></div>
<div class="sign"><div><div class="meta">${htmlEsc(t(lang, 'date'))}: ${htmlEsc(formatDate(todayISO(), lang))}</div><div class="bar"></div></div><div><div class="meta">${htmlEsc(t(lang, 'signature'))}</div><div class="bar"></div></div></div>`
  printHtml(docShell(t(lang, 'g50Title'), body, lang))
}

export function printApprovedRatesNotice(state, lang = 'fr') {
  printHtml(buildApprovedRatesNoticeHtml(state, lang))
}

export function printHouseRulesNotice(state, lang = 'fr') {
  printHtml(buildHouseRulesNoticeHtml(state, lang))
}

export function printFireSafetyNotice(state, lang = 'fr') {
  printHtml(buildFireSafetyNoticeHtml(state, lang))
}

export function printTpeReconciliation(state, summary, lang = 'fr') {
  printHtml(buildTpeReconciliationHtml(state, summary, lang))
}

export function printSatimReceipt(state, order, lang = 'fr') {
  printHtml(buildSatimReceiptHtml(state, order, lang))
}
