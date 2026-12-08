import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { useStore } from '../store.jsx'
import {
  addDays,
  downloadText,
  financeSummary,
  formatDate,
  guestName,
  money,
  monthBounds,
  todayISO,
  weekBounds,
  yearBounds,
} from '../utils.js'
import { buildExcel, printCashPeriod } from '../reports.js'
import { canSeeCa } from '../roles.js'

const EXP_CAT = {
  food: 'expFood',
  supply: 'expSupply',
  salary: 'expSalary',
  maint: 'expMaint',
  util: 'expUtil',
  other: 'expOther',
}

export default function Owner() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today || todayISO()
  const [focus, setFocus] = useState('month')
  const [customFrom, setCustomFrom] = useState(monthBounds(today).from)
  const [customTo, setCustomTo] = useState(today)

  const bounds = useMemo(() => {
    if (focus === 'day') return { from: today, to: today }
    if (focus === 'week') return weekBounds(today)
    if (focus === 'year') return yearBounds(today)
    if (focus === 'range') return { from: customFrom || today, to: customTo || today }
    return monthBounds(today)
  }, [focus, today, customFrom, customTo])

  const view = useMemo(() => financeSummary(state, bounds.from, bounds.to), [state, bounds.from, bounds.to])
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr

  const kpis = [
    { cls: 'gold', label: 'caPeriod', val: money(view.ca, lang), sub: t(lang, 'salesNotCash') },
    { cls: 'good', label: 'revenue', val: money(view.entries, lang), sub: t(lang, 'cashIn') },
    { cls: 'bad', label: 'expFixed', val: money(view.expFixed, lang), sub: t(lang, 'natureFixed') },
    { cls: 'bad', label: 'expVar', val: money(view.expVar, lang), sub: t(lang, 'natureVariable') },
    { cls: 'info', label: 'profit', val: money(view.profit, lang), sub: t(lang, 'profitHint') },
    { cls: 'info', label: 'occRate', val: `${Math.round(view.occRate * 100)}%`, sub: `${view.roomNights} ${t(lang, 'nightsSold')}` },
    { cls: 'gold', label: 'adr', val: money(view.adr, lang), sub: t(lang, 'adrHint') },
  ]

  const mix = [
    ['caStay', view.caStay],
    ['caRestaurant', view.caRestaurant],
    ['caOther', view.caOther],
  ]

  function exportXls() {
    downloadText(`helys-${bounds.from}-${bounds.to}.xls`, buildExcel(state, t, lang))
    api.toast(t(lang, 'backupOk'))
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'spaceAdmin')}</h1>
          <p>{hotel} · {t(lang, 'ownerHint')}</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <div className="tabs">
            <button className={focus === 'day' ? 'on' : ''} onClick={() => setFocus('day')}>{t(lang, 'periodDay')}</button>
            <button className={focus === 'week' ? 'on' : ''} onClick={() => setFocus('week')}>{t(lang, 'periodWeek')}</button>
            <button className={focus === 'month' ? 'on' : ''} onClick={() => setFocus('month')}>{t(lang, 'periodMonth')}</button>
            <button className={focus === 'year' ? 'on' : ''} onClick={() => setFocus('year')}>{t(lang, 'periodYear')}</button>
            <button className={focus === 'range' ? 'on' : ''} onClick={() => setFocus('range')}>{t(lang, 'periodRange')}</button>
          </div>
          <button className="btn ghost sm" onClick={exportXls}><Icon name="download" size={16} /> Excel</button>
          <button className="btn ghost sm" onClick={() => printCashPeriod(state, bounds.from, bounds.to, t, lang, { seeCa: canSeeCa(state.user?.role) })}><Icon name="print" size={16} /> {t(lang, 'printCashCa')}</button>
        </div>
      </div>

      {focus === 'range' && (
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input" type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
          <input className="input" type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
        </div>
      )}

      <p className="tiny muted" style={{ marginBottom: 12 }}>
        {formatDate(view.from, lang, { short: true })} → {formatDate(view.to, lang, { short: true })}
        {' · '}{t(lang, 'netHint')}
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

      <div className="grid-2">
        <div className="card">
          <div className="card-h">{t(lang, 'caByActivity')}</div>
          <div className="card-b">
            <table className="data">
              <tbody>
                {mix.map(([key, val]) => (
                  <tr key={key}>
                    <td>{t(lang, key)}</td>
                    <td className="right num"><b>{money(val, lang)}</b></td>
                  </tr>
                ))}
                <tr>
                  <td><b>{t(lang, 'caPeriod')}</b></td>
                  <td className="right num"><b>{money(view.ca, lang)}</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-h">{t(lang, 'expenses')}</div>
          <div className="card-b">
            <table className="data">
              <tbody>
                {Object.keys(EXP_CAT).map((k) => (
                  <tr key={k}>
                    <td>{t(lang, EXP_CAT[k])}</td>
                    <td className="right num">{money(view.expByCat[k] || 0, lang)}</td>
                  </tr>
                ))}
                <tr>
                  <td>{t(lang, 'expFixed')}</td>
                  <td className="right num">{money(view.expFixed, lang)}</td>
                </tr>
                <tr>
                  <td>{t(lang, 'expVar')}</td>
                  <td className="right num">{money(view.expVar, lang)}</td>
                </tr>
                <tr>
                  <td><b>{t(lang, 'total')}</b></td>
                  <td className="right num"><b>{money(view.expenses, lang)}</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-h">{t(lang, 'unpaidInvoices')} · {money(view.unpaidTotal, lang)}</div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t(lang, 'guest')}</th>
                  <th className="right">{t(lang, 'due')}</th>
                </tr>
              </thead>
              <tbody>
                {view.unpaid.length === 0 && <tr><td colSpan={2} className="muted">{t(lang, 'none')}</td></tr>}
                {view.unpaid.slice(0, 12).map((u) => {
                  const g = u.guestId ? api.guestById(u.guestId) : null
                  const rm = u.roomId ? api.roomById(u.roomId) : null
                  const label = u.kind === 'restaurant'
                    ? `${t(lang, 'spaceRestaurant')} ${u.table || ''}`
                    : `${guestName(g)}${rm ? ` · ${rm.number}` : ''}`
                  return (
                    <tr key={u.id} className="clickable" onClick={() => u.resId && api.setPage?.('billing')}>
                      <td>{label}</td>
                      <td className="right num"><span className="pill due">{money(u.due, lang)}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-h">{t(lang, 'closes')}</div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t(lang, 'date')}</th>
                  <th>{t(lang, 'users')}</th>
                  <th className="right">{t(lang, 'cashTheoretical')}</th>
                  <th className="right">{t(lang, 'cashCounted')}</th>
                </tr>
              </thead>
              <tbody>
                {(state.dayCloses || []).length === 0 && <tr><td colSpan={4} className="muted">{t(lang, 'none')}</td></tr>}
                {(state.dayCloses || []).slice(0, 10).map((c) => (
                  <tr key={c.id}>
                    <td>{formatDate(c.date, lang, { short: true })}</td>
                    <td>{c.userName}</td>
                    <td className="right num">{money(c.theoretical ?? c.balance, lang)}</td>
                    <td className="right num">{money(c.counted ?? c.balance, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
