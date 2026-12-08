import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import {
  downloadText,
  formatDate,
  guestName,
  money,
  monthBounds,
  taxPeriodReport,
  todayISO,
  yearBounds,
} from '../utils.js'
import { canSeeCa } from '../roles.js'
import { printEtrangerFichesPeriod, printPoliceFichesPeriod, printPoliceRegister } from '../reports.js'

export default function Reports({ onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [mode, setMode] = useState('month')
  const [day, setDay] = useState(state.today || todayISO())

  const { from, to } = mode === 'month'
    ? monthBounds(day)
    : mode === 'year'
      ? yearBounds(day)
      : { from: day, to: day }

  const rep = useMemo(() => taxPeriodReport(state, from, to), [state.reservations, state.settings, from, to])
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr

  function exportCsv() {
    const head = [t(lang, 'guest'), t(lang, 'room'), t(lang, 'nights'), t(lang, 'pax'), 'HT', t(lang, 'vat'), t(lang, 'stayTax'), t(lang, 'totalTtc')].join(';')
    const lines = rep.rows.map((x) => {
      const g = api.guestById(x.res.guestId)
      const rm = api.roomById(x.res.roomId)
      return [guestName(g), rm?.number, x.nIn, x.pax, x.ht, x.tva, x.stay, x.gross].join(';')
    })
    lines.push(['TOTAL', '', rep.tot.nIn, '', rep.tot.ht, rep.tot.tva, rep.tot.stay, rep.tot.gross].join(';'))
    downloadText(`diyafa-tva-${from}_${to}.csv`, `\uFEFF${head}\n${lines.join('\n')}`, 'text/csv;charset=utf-8')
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
        <div className="row">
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
          {seeCa && <button className="btn ghost sm" onClick={exportCsv}>{t(lang, 'exportExcel')}</button>}
          <button className="btn ghost sm" onClick={() => printPoliceRegister(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policeRegister')}
          </button>
          <button className="btn gold sm" onClick={() => printPoliceFichesPeriod(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policeFichesPeriod')}
          </button>
          <button className="btn ghost sm" onClick={() => printEtrangerFichesPeriod(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'etrangerPeriod')}
          </button>
          <button className="btn ghost sm" onClick={() => window.print()}>
            <Icon name="print" size={16} /> {t(lang, 'exportPdf')}
          </button>
        </div>
      </div>

      <p className="tiny muted" style={{ marginBottom: 12 }}>
        {formatDate(from, lang)} → {formatDate(to, lang)}
        {rep.taxIncluded ? ` · ${t(lang, 'taxIncl', { n: rep.taxRate })}` : ''}
      </p>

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
    </div>
  )
}
