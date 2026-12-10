import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import {
  csvCell,
  downloadText,
  formatDate,
  formatTime,
  guestName,
  money,
  monthBounds,
  taxPeriodReport,
  todayISO,
  yearBounds,
} from '../utils.js'
import { canSeeCa } from '../roles.js'
import { printEtrangerFichesPeriod, printG50Report, printMainCourante, printPoliceFichesPeriod, printPoliceRegister, printTourismStats } from '../reports.js'
import { buildAccountingJournal, exportPcComptaCsv, exportSageCsv, g50MonthlyReport, tourismStatsReport } from '../compliance.js'
import { buildMainCourante, exportMainCouranteCsv, stayPurposeLabel } from '../phase1Compliance.js'
import { Decree19158Panel } from '../Phase2Panels.jsx'

function tr(lang, fr, en, ar) {
  return lang === 'ar' ? ar : lang === 'en' ? en : fr
}

export default function Reports({ onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [subTab, setSubTab] = useState('tax')
  const [mode, setMode] = useState('month')
  const [day, setDay] = useState(state.today || todayISO())
  const [depRef, setDepRef] = useState('')
  const [depChannel, setDepChannel] = useState('Direction du Tourisme')

  const { from, to } = mode === 'month'
    ? monthBounds(day)
    : mode === 'year'
      ? yearBounds(day)
      : { from: day, to: day }

  const rep = useMemo(() => taxPeriodReport(state, from, to), [state, from, to])
  const tour = useMemo(() => tourismStatsReport(state, from, to), [state, from, to])
  const g50 = useMemo(() => g50MonthlyReport(state, from, to), [state, from, to])
  const journal = useMemo(() => buildAccountingJournal(state, from, to), [state, from, to])
  const mc = useMemo(() => buildMainCourante(state, day), [state, day])
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr

  function exportCsv() {
    const head = [t(lang, 'guest'), t(lang, 'room'), t(lang, 'nights'), t(lang, 'pax'), 'HT', t(lang, 'vat'), t(lang, 'stayTax'), t(lang, 'totalTtc')]
      .map((c) => csvCell(c))
      .join(';')
    const lines = rep.rows.map((x) => {
      const g = api.guestById(x.res.guestId)
      const rm = api.roomById(x.res.roomId)
      return [guestName(g), rm?.number, x.nIn, x.pax, x.ht, x.tva, x.stay, x.gross].map((c) => csvCell(c)).join(';')
    })
    lines.push(['TOTAL', '', rep.tot.nIn, '', rep.tot.ht, rep.tot.tva, rep.tot.stay, rep.tot.gross].map((c) => csvCell(c)).join(';'))
    downloadText(`diyafa-tva-${from}_${to}.csv`, `\uFEFF${head}\n${lines.join('\n')}`, 'text/csv;charset=utf-8')
    api.toast(t(lang, 'excelOk'))
  }

  function exportTourismCsv() {
    const head = [
      t(lang, 'tourismNationality'),
      t(lang, 'tourismArrivals'),
      t(lang, 'tourismGuests'),
      t(lang, 'tourismRoomNights'),
      t(lang, 'tourismPaxNights'),
      t(lang, 'tourismAvgStay'),
    ].map((c) => csvCell(c)).join(';')
    const lines = tour.rows.map((r) => [
      r.nationality, r.arrivals, r.guests, r.roomNights, r.paxNights, r.avgStay,
    ].map((c) => csvCell(c)).join(';'))
    lines.push([
      'TOTAL',
      tour.totals.arrivals,
      tour.totals.guests,
      tour.totals.roomNights,
      tour.totals.paxNights,
      tour.totals.avgStay,
    ].map((c) => csvCell(c)).join(';'))
    if (Array.isArray(tour.byPurpose) && tour.byPurpose.length > 0) {
      lines.push('')
      lines.push([
        tr(lang, 'Motif de séjour', 'Stay purpose', 'غرض الإقامة'),
        t(lang, 'tourismArrivals'),
        t(lang, 'tourismGuests'),
        t(lang, 'tourismRoomNights'),
        t(lang, 'tourismPaxNights'),
        t(lang, 'tourismAvgStay'),
      ].map((c) => csvCell(c)).join(';'))
      for (const p of tour.byPurpose) {
        lines.push([
          stayPurposeLabel(p.purpose, lang),
          p.arrivals,
          p.guests,
          p.roomNights,
          p.paxNights,
          p.avgStay,
        ].map((c) => csvCell(c)).join(';'))
      }
    }
    downloadText(`helys-tourisme-${from}_${to}.csv`, `\uFEFF${head}\n${lines.join('\n')}`, 'text/csv;charset=utf-8')
    api.toast(t(lang, 'excelOk'))
  }

  function exportMainCourante() {
    downloadText(`helys-main-courante-${mc.date}.csv`, exportMainCouranteCsv(mc, lang), 'text/csv;charset=utf-8')
    api.toast(t(lang, 'excelOk'))
  }

  const seeCa = canSeeCa(state.user?.role)
  const kpis = [
    { cls: '', label: 'nightsSold', val: rep.tot.nIn, sub: `${rep.tot.paxNights} ${t(lang, 'pax')}` },
    seeCa && { cls: '', label: 'htLabel', val: money(rep.tot.ht, lang), sub: `${t(lang, 'extras')} ${money(rep.tot.extras, lang)}` },
    seeCa && { cls: 'gold', label: 'vat', val: money(rep.tot.tva, lang), sub: t(lang, 'vatPct', { n: rep.taxRate }) },
    seeCa && { cls: 'gold', label: 'stayTax', val: money(rep.tot.stay, lang), sub: `${money(rep.stayTax, lang)} / ${t(lang, 'pax')}` },
    seeCa && { cls: 'good', label: 'totalTtc', val: money(rep.tot.gross, lang), sub: `${rep.rows.length} ${t(lang, 'navReservations')}` },
  ].filter(Boolean)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navReports')}</h1>
          <p>{hotel} · {t(lang, 'taxReportHint')} · {t(lang, 'policePeriodHint')}</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <div className="tabs">
            <button className={mode === 'day' ? 'on' : ''} onClick={() => setMode('day')}>{t(lang, 'periodDay')}</button>
            <button className={mode === 'month' ? 'on' : ''} onClick={() => setMode('month')}>{t(lang, 'periodMonth')}</button>
            <button className={mode === 'year' ? 'on' : ''} onClick={() => setMode('year')}>{t(lang, 'periodYear')}</button>
          </div>
          {mode === 'year' ? (
            <input className="input" type="number" min="2020" max="2100" value={day.slice(0, 4)} onChange={(e) => setDay(`${e.target.value}-01-01`)} style={{ width: 100 }} />
          ) : mode === 'month' ? (
            <input className="input" type="month" value={day.slice(0, 7)} onChange={(e) => setDay(`${e.target.value}-01`)} style={{ width: 160 }} />
          ) : (
            <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: 160 }} />
          )}
          <button className="btn ghost sm" onClick={() => printPoliceRegister(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policeRegister')}
          </button>
          <button className="btn gold sm" onClick={() => printPoliceFichesPeriod(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policeFichesPeriod')}
          </button>
          <button className="btn ghost sm" onClick={() => printEtrangerFichesPeriod(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'etrangerPeriod')}
          </button>
        </div>
      </div>

      <div className="tabs underline-tabs" style={{ marginBottom: 14 }}>
        <button className={subTab === 'tax' ? 'on' : ''} onClick={() => setSubTab('tax')}>{t(lang, 'taxTab')}</button>
        <button className={subTab === 'mainCourante' ? 'on' : ''} onClick={() => setSubTab('mainCourante')}>
          {tr(lang, 'Main courante', 'Daily Ledger', 'اليومية الفندقية')}
        </button>
        <button className={subTab === 'tourism' ? 'on' : ''} onClick={() => setSubTab('tourism')}>{t(lang, 'tourismTab')}</button>
        {seeCa && <button className={subTab === 'g50' ? 'on' : ''} onClick={() => setSubTab('g50')}>{t(lang, 'g50Tab')}</button>}
        <button className={subTab === 'compliance19158' ? 'on' : ''} onClick={() => setSubTab('compliance19158')}>
          {tr(lang, 'Conformité 19-158', 'Decree 19-158', 'المطابقة 19-158')}
        </button>
      </div>

      <p className="tiny muted" style={{ marginBottom: 12 }}>
        {subTab === 'mainCourante' ? formatDate(mc.date, lang, { weekday: true }) : `${formatDate(from, lang)} → ${formatDate(to, lang)}`}
        {subTab === 'tax' && rep.taxIncluded ? ` · ${t(lang, 'taxIncl', { n: rep.taxRate })}` : ''}
      </p>

      {subTab === 'tax' && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            {seeCa && <button className="btn ghost sm" onClick={exportCsv}>{t(lang, 'exportExcel')}</button>}
            <button className="btn ghost sm" onClick={() => window.print()}>
              <Icon name="print" size={16} /> {t(lang, 'exportPdf')}
            </button>
          </div>
          <div className="kpis">
            {kpis.map((k) => (
              <div key={k.label} className={`kpi ${k.cls}`}>
                <div className="lbl">{t(lang, k.label)}</div>
                <div className="val num">{k.val}</div>
                <div className="sub">{k.sub}</div>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="card-h">{t(lang, 'taxDetail')}</div>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'guest')}</th>
                    <th>{t(lang, 'room')}</th>
                    <th>{t(lang, 'stay')}</th>
                    <th className="right">{t(lang, 'nights')}</th>
                    {seeCa && <th className="right">HT</th>}
                    {seeCa && <th className="right">{t(lang, 'vatPct', { n: rep.taxRate })}</th>}
                    {seeCa && <th className="right">{t(lang, 'stayTax')}</th>}
                    {seeCa && <th className="right">{t(lang, 'totalTtc')}</th>}
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rep.rows.length === 0 && (
                    <tr><td colSpan={9} className="muted">{t(lang, 'none')}</td></tr>
                  )}
                  {rep.rows.map((x) => {
                    const g = api.guestById(x.res.guestId)
                    const rm = api.roomById(x.res.roomId)
                    return (
                      <tr key={x.res.id} className="clickable" onClick={() => onOpen?.(x.res)}>
                        <td><b>{guestName(g)}</b></td>
                        <td>{rm?.number}</td>
                        <td>{formatDate(x.res.checkIn, lang, { short: true })} → {formatDate(x.res.checkOut, lang, { short: true })}</td>
                        <td className="right num">{x.nIn}</td>
                        {seeCa && <td className="right num">{money(x.ht, lang)}</td>}
                        {seeCa && <td className="right num">{money(x.tva, lang)}</td>}
                        {seeCa && <td className="right num">{money(x.stay, lang)}</td>}
                        {seeCa && <td className="right num">{money(x.gross, lang)}</td>}
                        <td><StatusPill status={x.res.status} lang={lang} /></td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}><b>{t(lang, 'total')}</b></td>
                    <td className="right num"><b>{rep.tot.nIn}</b></td>
                    {seeCa && <td className="right num"><b>{money(rep.tot.ht, lang)}</b></td>}
                    {seeCa && <td className="right num"><b>{money(rep.tot.tva, lang)}</b></td>}
                    {seeCa && <td className="right num"><b>{money(rep.tot.stay, lang)}</b></td>}
                    {seeCa && <td className="right num"><b>{money(rep.tot.gross, lang)}</b></td>}
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'mainCourante' && (
        <>
          <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="input"
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              style={{ width: 170 }}
            />
            <button type="button" className="btn ghost sm" onClick={exportMainCourante}>
              <Icon name="download" size={16} /> {t(lang, 'exportExcel')}
            </button>
            <button type="button" className="btn gold sm" onClick={() => printMainCourante(state, mc, t, lang)}>
              <Icon name="print" size={16} /> {tr(lang, 'Imprimer Main courante', 'Print Daily Ledger', 'طباعة اليومية')}
            </button>
          </div>
          <div className="kpis four">
            {seeCa && (
              <div className="kpi gold">
                <div className="lbl">{tr(lang, 'CA du jour', 'Day Revenue', 'رقم أعمال اليوم')}</div>
                <div className="val num">{money(mc.totals.totalDayCa, lang)}</div>
                <div className="sub">
                  {tr(lang, 'Ch.', 'Room', 'غرف')} {money(mc.totals.roomCa, lang)} · {tr(lang, 'Extras/POS', 'Extras/POS', 'إضافات')} {money(mc.totals.extrasCa + mc.totals.restoDirectCa, lang)}
                </div>
              </div>
            )}
            <div className="kpi good">
              <div className="lbl">{tr(lang, 'Encaissé jour', 'Collected Day', 'محصل اليوم')}</div>
              <div className="val num">{money(mc.totals.totalCollected, lang)}</div>
              <div className="sub">
                {t(lang, 'payCash')} {money(mc.totals.cash, lang)} · {t(lang, 'payCard')} {money(mc.totals.card, lang)}
              </div>
            </div>
            <div className="kpi">
              <div className="lbl">{t(lang, 'cashTheoretical')}</div>
              <div className="val num">{money(mc.totals.closingCashTheoretical, lang)}</div>
              <div className="sub">
                {t(lang, 'cashOpening')} {money(mc.totals.openingCash, lang)} · {t(lang, 'cashOut')} {money(mc.totals.expenses, lang)}
              </div>
            </div>
            <div className={`kpi ${mc.totals.totalDebtors > 0 ? 'warn' : 'good'}`}>
              <div className="lbl">{tr(lang, 'Total Débiteurs', 'Total Debtors', 'إجمالي الذمم')}</div>
              <div className="val num">{money(mc.totals.totalDebtors, lang)}</div>
              <div className="sub">{mc.totals.roomsActive} {t(lang, 'navRooms')}</div>
            </div>
          </div>

          <div className="card">
            <div className="card-h">
              <span>{tr(lang, 'Main courante journalière (Chambres + Restaurant)', 'Daily Hotel Ledger (Rooms + Restaurant)', 'اليومية الفندقية (الغرف + المطعم)')}</span>
              <span className="tiny muted">{formatDate(mc.date, lang, { weekday: true })}</span>
            </div>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'room')}</th>
                    <th>{t(lang, 'guest')}</th>
                    <th className="right">{t(lang, 'pax')}</th>
                    {seeCa && <th className="right">{tr(lang, 'CA Ch.', 'Room', 'الغرفة')}</th>}
                    {seeCa && <th className="right">{tr(lang, 'Repas', 'Meals', 'الوجبات')}</th>}
                    {seeCa && <th className="right">{tr(lang, 'Extras', 'Extras', 'إضافات')}</th>}
                    {seeCa && <th className="right">{tr(lang, 'Total Jour', 'Day Total', 'إجمالي اليوم')}</th>}
                    <th className="right">{tr(lang, 'Encaissé', 'Paid', 'المدفوع')}</th>
                    <th className="right">{tr(lang, 'Débiteur', 'Debtor', 'الذمم')}</th>
                  </tr>
                </thead>
                <tbody>
                  {mc.stayRows.length === 0 && mc.totals.restoDirectCa === 0 && (
                    <tr><td colSpan={9} className="muted">{t(lang, 'none')}</td></tr>
                  )}
                  {mc.stayRows.map((r) => {
                    const stay = api.resById(r.resId)
                    return (
                      <tr key={r.resId} className={stay ? 'clickable' : ''} onClick={() => stay && onOpen?.(stay)}>
                        <td><b>{r.roomNumber}</b></td>
                        <td>
                          <b>{r.guestName}</b>
                          {r.company && <div className="tiny muted">{r.company}</div>}
                        </td>
                        <td className="right num">{r.pax}</td>
                        {seeCa && <td className="right num">{money(r.roomCa, lang)}</td>}
                        {seeCa && <td className="right num">{money(r.mealCa, lang)}</td>}
                        {seeCa && <td className="right num">{money(r.extrasCa, lang)}</td>}
                        {seeCa && <td className="right num"><b>{money(r.dayCa, lang)}</b></td>}
                        <td className="right num">{money(r.paidDay, lang)}</td>
                        <td className="right num" style={r.debtorBalance > 0 ? { color: 'var(--bad)', fontWeight: 700 } : undefined}>
                          {money(r.debtorBalance, lang)}
                        </td>
                      </tr>
                    )
                  })}
                  {mc.totals.restoDirectCa > 0 && (
                    <tr>
                      <td><span className="pill gold">POS</span></td>
                      <td><b>{tr(lang, 'Restaurant (tickets directs)', 'Restaurant (direct tickets)', 'المطعم (مبيعات مباشرة)')}</b></td>
                      <td className="right num">—</td>
                      {seeCa && <td className="right num">0</td>}
                      {seeCa && <td className="right num">0</td>}
                      {seeCa && <td className="right num">{money(mc.totals.restoDirectCa, lang)}</td>}
                      {seeCa && <td className="right num"><b>{money(mc.totals.restoDirectCa, lang)}</b></td>}
                      <td className="right num">{money(mc.totals.restoDirectPaid, lang)}</td>
                      <td className="right num">{money(Math.max(0, mc.totals.restoDirectCa - mc.totals.restoDirectPaid), lang)}</td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}><b>{t(lang, 'total')} ({mc.totals.roomsActive} ch.)</b></td>
                    {seeCa && <td className="right num"><b>{money(mc.totals.roomCa, lang)}</b></td>}
                    {seeCa && <td className="right num"><b>{money(mc.totals.mealCa, lang)}</b></td>}
                    {seeCa && <td className="right num"><b>{money(mc.totals.extrasCa + mc.totals.restoDirectCa, lang)}</b></td>}
                    {seeCa && <td className="right num"><b>{money(mc.totals.totalDayCa, lang)}</b></td>}
                    <td className="right num"><b>{money(mc.totals.totalCollected, lang)}</b></td>
                    <td className="right num"><b>{money(mc.totals.totalDebtors, lang)}</b></td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="card-b row" style={{ flexWrap: 'wrap', gap: 16 }}>
              <span className="tiny"><b>{t(lang, 'payCash')}:</b> {money(mc.totals.cash, lang)}</span>
              <span className="tiny"><b>{t(lang, 'payCard')}:</b> {money(mc.totals.card, lang)}</span>
              <span className="tiny"><b>{t(lang, 'payCheque')}:</b> {money(mc.totals.cheque, lang)}</span>
              <span className="tiny"><b>{t(lang, 'payTransfer')}:</b> {money(mc.totals.transfer, lang)}</span>
              <span className="tiny"><b>{t(lang, 'cashOut')}:</b> {money(mc.totals.expenses, lang)}</span>
            </div>
          </div>
        </>
      )}

      {subTab === 'tourism' && (
        <>
          <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))' }}>
            <div className="kpi">
              <div className="lbl">{t(lang, 'tourismArrivals')}</div>
              <div className="val num">{tour.totals.arrivals}</div>
              <div className="sub">{tour.totals.guests} {t(lang, 'tourismGuests')}</div>
            </div>
            <div className="kpi good">
              <div className="lbl">{t(lang, 'tourismDomestic')}</div>
              <div className="val num">{tour.totals.domesticGuests}</div>
              <div className="sub">{t(lang, 'tourismGuests')}</div>
            </div>
            <div className="kpi gold">
              <div className="lbl">{t(lang, 'tourismForeign')}</div>
              <div className="val num">{tour.totals.foreignGuests}</div>
              <div className="sub">{t(lang, 'tourismGuests')}</div>
            </div>
            <div className="kpi">
              <div className="lbl">{t(lang, 'tourismRoomNights')}</div>
              <div className="val num">{tour.totals.roomNights}</div>
              <div className="sub">{tour.totals.paxNights} {t(lang, 'tourismPaxNights')}</div>
            </div>
            <div className="kpi">
              <div className="lbl">{t(lang, 'tourismAvgStay')}</div>
              <div className="val num">{tour.totals.avgStay}</div>
              <div className="sub">{t(lang, 'nights')}</div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-h">
              <span>{t(lang, 'tourismTitle')}</span>
              <div className="row">
                <button className="btn ghost sm" onClick={exportTourismCsv}>{t(lang, 'exportExcel')}</button>
                <button className="btn gold sm" onClick={() => printTourismStats(state, tour, t, lang)}>
                  <Icon name="print" size={16} /> {t(lang, 'print')}
                </button>
              </div>
            </div>
            <p className="tiny muted" style={{ padding: '8px 14px 0' }}>{t(lang, 'tourismHint')}</p>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'tourismNationality')}</th>
                    <th className="right">{t(lang, 'tourismArrivals')}</th>
                    <th className="right">{t(lang, 'tourismGuests')}</th>
                    <th className="right">{t(lang, 'tourismRoomNights')}</th>
                    <th className="right">{t(lang, 'tourismPaxNights')}</th>
                    <th className="right">{t(lang, 'tourismAvgStay')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tour.rows.length === 0 && (
                    <tr><td colSpan={6} className="muted">{t(lang, 'none')}</td></tr>
                  )}
                  {tour.rows.map((r) => (
                    <tr key={r.nationality}>
                      <td>
                        <b>{r.nationality}</b>
                        {r.isForeign && <span className="pill gold" style={{ marginInlineStart: 6 }}>{t(lang, 'tourismForeign')}</span>}
                      </td>
                      <td className="right num">{r.arrivals}</td>
                      <td className="right num">{r.guests}</td>
                      <td className="right num">{r.roomNights}</td>
                      <td className="right num">{r.paxNights}</td>
                      <td className="right num">{r.avgStay}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td><b>{t(lang, 'total')}</b></td>
                    <td className="right num"><b>{tour.totals.arrivals}</b></td>
                    <td className="right num"><b>{tour.totals.guests}</b></td>
                    <td className="right num"><b>{tour.totals.roomNights}</b></td>
                    <td className="right num"><b>{tour.totals.paxNights}</b></td>
                    <td className="right num"><b>{tour.totals.avgStay}</b></td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="card-b">
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ width: 220 }}
                  value={depChannel}
                  onChange={(e) => setDepChannel(e.target.value)}
                  placeholder="Direction du Tourisme"
                />
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 180 }}
                  value={depRef}
                  onChange={(e) => setDepRef(e.target.value)}
                  placeholder={t(lang, 'tourismDepositRef')}
                />
                <button
                  type="button"
                  className="btn good sm"
                  onClick={() => {
                    api.logTourismExport({
                      from,
                      to,
                      channel: depChannel,
                      ref: depRef,
                      arrivals: tour.totals.arrivals,
                      paxNights: tour.totals.paxNights,
                    })
                    setDepRef('')
                  }}
                >
                  {t(lang, 'tourismLogDeposit')}
                </button>
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-h">
              <span>{tr(lang, 'Ventilation par motif de séjour (DTA)', 'Breakdown by stay purpose (DTA)', 'التوزيع حسب غرض الإقامة')}</span>
            </div>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{tr(lang, 'Motif de séjour', 'Stay purpose', 'غرض الإقامة')}</th>
                    <th className="right">{t(lang, 'tourismArrivals')}</th>
                    <th className="right">{t(lang, 'tourismGuests')}</th>
                    <th className="right">{t(lang, 'tourismRoomNights')}</th>
                    <th className="right">{t(lang, 'tourismPaxNights')}</th>
                    <th className="right">{t(lang, 'tourismAvgStay')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(tour.byPurpose || []).length === 0 && (
                    <tr><td colSpan={6} className="muted">{t(lang, 'none')}</td></tr>
                  )}
                  {(tour.byPurpose || []).map((p) => (
                    <tr key={p.purpose}>
                      <td><b>{stayPurposeLabel(p.purpose, lang)}</b></td>
                      <td className="right num">{p.arrivals}</td>
                      <td className="right num">{p.guests}</td>
                      <td className="right num">{p.roomNights}</td>
                      <td className="right num">{p.paxNights}</td>
                      <td className="right num">{p.avgStay}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-h">{t(lang, 'tourismExportsTitle')} · {(state.tourismExports || []).length}</div>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'date')}</th>
                    <th>{t(lang, 'stay')}</th>
                    <th>{t(lang, 'foreignChannel')}</th>
                    <th>{t(lang, 'tourismDepositRef')}</th>
                    <th className="right">{t(lang, 'tourismArrivals')}</th>
                    <th className="right">{t(lang, 'tourismPaxNights')}</th>
                    <th>{t(lang, 'users')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(state.tourismExports || []).length === 0 && (
                    <tr><td colSpan={7} className="muted">{t(lang, 'none')}</td></tr>
                  )}
                  {(state.tourismExports || []).map((ex) => (
                    <tr key={ex.id}>
                      <td className="num">{formatTime(ex.at, lang)}</td>
                      <td>{formatDate(ex.from, lang, { short: true })} → {formatDate(ex.to, lang, { short: true })}</td>
                      <td>{ex.channel}</td>
                      <td>{ex.ref || '—'}</td>
                      <td className="right num">{ex.arrivals}</td>
                      <td className="right num">{ex.paxNights}</td>
                      <td>{ex.by || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'g50' && seeCa && (
        <>
          <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn gold sm"
              onClick={() => printG50Report(state, g50, t, lang)}
            >
              <Icon name="print" size={16} /> {t(lang, 'g50PrintBtn')}
            </button>
            <button
              type="button"
              className="btn good sm"
              onClick={() => {
                downloadText(`helys-pccompta-${from}_${to}.csv`, exportPcComptaCsv(state, from, to), 'text/csv;charset=utf-8')
                api.toast(t(lang, 'g50ExportOk'))
              }}
            >
              <Icon name="download" size={16} /> {t(lang, 'g50ExportPcCompta')}
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                downloadText(`helys-sage-${from}_${to}.csv`, exportSageCsv(state, from, to), 'text/csv;charset=utf-8')
                api.toast(t(lang, 'g50ExportOk'))
              }}
            >
              <Icon name="download" size={16} /> {t(lang, 'g50ExportSage')}
            </button>
            {journal.balanced && (
              <span className="pill good">{t(lang, 'g50BalancedOk')} · {money(journal.totalDebit, lang)}</span>
            )}
          </div>

          <div className="kpis">
            <div className="kpi">
              <div className="lbl">{t(lang, 'g50CaHt')}</div>
              <div className="val num">{money(g50.caHt, lang)}</div>
              <div className="sub">{t(lang, 'g50CaTtc')}: {money(g50.caTtc, lang)}</div>
            </div>
            <div className="kpi gold">
              <div className="lbl">{t(lang, 'g50Vat')}</div>
              <div className="val num">{money(g50.tvaCollected, lang)}</div>
              <div className="sub">{g50.taxRate} %</div>
            </div>
            <div className="kpi gold">
              <div className="lbl">{t(lang, 'g50StayTax')}</div>
              <div className="val num">{money(g50.stayTaxTotal, lang)}</div>
              <div className="sub">{g50.nightsSold} {t(lang, 'nights')}</div>
            </div>
            <div className="kpi gold">
              <div className="lbl">{t(lang, 'g50StampCash')}</div>
              <div className="val num">{money(g50.stampDutyCashTotal, lang)}</div>
              <div className="sub">{t(lang, 'g50CashTotal')}: {money(g50.cashTotal, lang)}</div>
            </div>
            <div className="kpi good">
              <div className="lbl">{t(lang, 'g50TotalTaxes')}</div>
              <div className="val num">{money(g50.totalTaxesDue, lang)}</div>
              <div className="sub">{t(lang, 'g50BankTotal')}: {money(g50.bankTotal, lang)}</div>
            </div>
          </div>

          <div className="card">
            <div className="card-h">
              <span>{t(lang, 'g50JournalPreview')} · {journal.entries.length}</span>
              <span className="tiny muted">{t(lang, 'g50Hint')}</span>
            </div>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'date')}</th>
                    <th>Jrn</th>
                    <th>{t(lang, 'g50Account')}</th>
                    <th>{t(lang, 'g50Piece')}</th>
                    <th>{t(lang, 'g50Label')}</th>
                    <th className="right">{t(lang, 'g50Debit')}</th>
                    <th className="right">{t(lang, 'g50Credit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {journal.entries.length === 0 && (
                    <tr><td colSpan={7} className="muted">{t(lang, 'none')}</td></tr>
                  )}
                  {journal.entries.slice(0, 80).map((e, idx) => (
                    <tr key={`${e.piece}-${e.account}-${idx}`}>
                      <td className="num">{formatDate(e.date, lang, { short: true })}</td>
                      <td><span className="pill">{e.journal}</span></td>
                      <td className="num"><b>{e.account}</b></td>
                      <td className="num">{e.piece}</td>
                      <td>{e.label}</td>
                      <td className="right num">{e.debit > 0 ? money(e.debit, lang) : ''}</td>
                      <td className="right num">{e.credit > 0 ? money(e.credit, lang) : ''}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5}><b>{t(lang, 'total')}</b></td>
                    <td className="right num"><b>{money(journal.totalDebit, lang)}</b></td>
                    <td className="right num"><b>{money(journal.totalCredit, lang)}</b></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'compliance19158' && <Decree19158Panel />}
    </div>
  )
}
