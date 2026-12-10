import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { useStore } from '../store.jsx'
import {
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
import { agedReceivablesReport, discountsAndReversalsReport, lossReport } from '../compliance.js'
import { occupancyBreakdown } from '../p1p2Features.js'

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
  const [subTab, setSubTab] = useState('summary')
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
  const aged = useMemo(() => agedReceivablesReport(state, today), [state, today])
  const discRev = useMemo(() => discountsAndReversalsReport(state, bounds.from, bounds.to), [state, bounds.from, bounds.to])
  const losses = useMemo(() => lossReport(state, bounds.from, bounds.to), [state, bounds.from, bounds.to])
  const occDetail = useMemo(() => occupancyBreakdown(state, today), [state, today])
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
    downloadText(`helys-${bounds.from}-${bounds.to}.xls`, buildExcel(state, t, lang), 'application/vnd.ms-excel')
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

      <div className="tabs underline-tabs" style={{ marginBottom: 14 }}>
        <button className={subTab === 'summary' ? 'on' : ''} onClick={() => setSubTab('summary')}>{t(lang, 'ownerTabSummary')}</button>
        <button className={subTab === 'receivables' ? 'on' : ''} onClick={() => setSubTab('receivables')}>
          {t(lang, 'ownerTabReceivables')} ({aged.rows.length})
        </button>
        <button className={subTab === 'discounts' ? 'on' : ''} onClick={() => setSubTab('discounts')}>
          {t(lang, 'ownerTabDiscounts')}
        </button>
        <button className={subTab === 'losses' ? 'on' : ''} onClick={() => setSubTab('losses')}>
          {t(lang, 'ownerTabLosses')}
        </button>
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
        {' · '}
        {lang === 'ar'
          ? `الإشغال اليوم: ${occDetail.occupiedRooms} / ${occDetail.sellableRooms} غرفة قابلة للبيع (${occDetail.oooRooms} خارج الخدمة، ${occDetail.staffOrDepot} داخلية مستبعدة)`
          : lang === 'en'
            ? `Today occupancy: ${occDetail.occupiedRooms} / ${occDetail.sellableRooms} sellable rooms (${occDetail.oooRooms} OOO, ${occDetail.staffOrDepot} internal excluded)`
            : `Occupation du jour : ${occDetail.occupiedRooms} / ${occDetail.sellableRooms} vendables (${occDetail.oooRooms} hors service, ${occDetail.staffOrDepot} internes exclues)`}
      </p>

      {subTab === 'summary' && (
        <>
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
        </>
      )}

      {subTab === 'receivables' && (
        <>
          <div className="kpis">
            <div className="kpi bad">
              <div className="lbl">{t(lang, 'unpaidInvoices')}</div>
              <div className="val num">{money(aged.totalDue, lang)}</div>
              <div className="sub">{aged.rows.length} {t(lang, 'navReservations')}</div>
            </div>
            <div className="kpi info">
              <div className="lbl">{t(lang, 'age0_7')}</div>
              <div className="val num">{money(aged.buckets.current, lang)}</div>
              <div className="sub">{aged.counts?.current ?? 0}</div>
            </div>
            <div className="kpi warn">
              <div className="lbl">{t(lang, 'age8_30')}</div>
              <div className="val num">{money(aged.buckets.d8_30, lang)}</div>
              <div className="sub">{aged.counts?.d8_30 ?? 0}</div>
            </div>
            <div className="kpi bad">
              <div className="lbl">{t(lang, 'age30p')}</div>
              <div className="val num">{money(aged.buckets.d30p, lang)}</div>
              <div className="sub">{aged.counts?.d30p ?? 0}</div>
            </div>
          </div>
          <div className="card">
            <div className="card-h">{t(lang, 'ownerTabReceivables')}</div>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'guest')} / {t(lang, 'companyAccount')}</th>
                    <th>{t(lang, 'room')}</th>
                    <th>{t(lang, 'checkOut')}</th>
                    <th>{t(lang, 'age30p')}</th>
                    <th className="right">{t(lang, 'stayTotal')}</th>
                    <th className="right">{t(lang, 'paid')}</th>
                    <th className="right">{t(lang, 'due')}</th>
                  </tr>
                </thead>
                <tbody>
                  {aged.rows.length === 0 && <tr><td colSpan={7} className="muted">{t(lang, 'none')}</td></tr>}
                  {aged.rows.map((r) => (
                    <tr key={r.resId} className="clickable" onClick={() => api.setPage?.('billing')}>
                      <td>
                        <b>{r.partyName}</b>
                        {r.company && <div className="tiny muted">{r.guestName}</div>}
                      </td>
                      <td>{r.roomNumber}</td>
                      <td>{formatDate(r.checkOut, lang, { short: true })}</td>
                      <td>
                        <span className={`pill ${r.bucket === 'd30p' ? 'bad' : r.bucket === 'd8_30' ? 'warn' : 'info'}`}>
                          {t(lang, 'daysLate', { n: r.daysLate })}
                        </span>
                      </td>
                      <td className="right num">{money(r.gross, lang)}</td>
                      <td className="right num">{money(r.paid, lang)}</td>
                      <td className="right num"><b>{money(r.due, lang)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'discounts' && (
        <>
          <div className="kpis">
            <div className="kpi warn">
              <div className="lbl">{t(lang, 'discount')}</div>
              <div className="val num">{money(discRev.totalDiscounts, lang)}</div>
              <div className="sub">{discRev.discounts.length}</div>
            </div>
            <div className="kpi bad">
              <div className="lbl">{t(lang, 'reversalBadge')}</div>
              <div className="val num">{money(discRev.totalReversals, lang)}</div>
              <div className="sub">{discRev.reversals.length}</div>
            </div>
          </div>
          <div className="grid-2">
            <div className="card">
              <div className="card-h">{t(lang, 'discount')} · {discRev.discounts.length}</div>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>{t(lang, 'date')}</th>
                      <th>{t(lang, 'guest')}</th>
                      <th>{t(lang, 'discountReason')}</th>
                      <th className="right">{t(lang, 'amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {discRev.discounts.length === 0 && <tr><td colSpan={4} className="muted">{t(lang, 'none')}</td></tr>}
                    {discRev.discounts.map((d) => (
                      <tr key={d.resId}>
                        <td>{formatDate(d.date, lang, { short: true })}</td>
                        <td><b>{d.guestName}</b> · {d.roomNumber}</td>
                        <td className="tiny muted">{d.reason || `${d.pct}%`}</td>
                        <td className="right num">− {money(d.amount, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <div className="card-h">{t(lang, 'reversalBadge')} · {discRev.reversals.length}</div>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>{t(lang, 'date')}</th>
                      <th>{t(lang, 'guest')}</th>
                      <th>{t(lang, 'desc')}</th>
                      <th className="right">{t(lang, 'amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {discRev.reversals.length === 0 && <tr><td colSpan={4} className="muted">{t(lang, 'none')}</td></tr>}
                    {discRev.reversals.map((rv) => (
                      <tr key={rv.id}>
                        <td>{formatDate(rv.date, lang, { short: true })}</td>
                        <td><b>{rv.guestName}</b> · {rv.roomNumber}</td>
                        <td className="tiny muted">{rv.reason || '—'}{rv.by ? ` · ${rv.by}` : ''}</td>
                        <td className="right num" style={{ color: 'var(--bad)' }}>− {money(rv.amount, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {subTab === 'losses' && (
        <div className="kpis">
          <div className="kpi warn">
            <div className="lbl">{t(lang, 'cancelledStays')}</div>
            <div className="val num">{losses.cancelledCount}</div>
            <div className="sub">{losses.cancelledNights} {t(lang, 'nights')} · {money(losses.cancelledValue, lang)}</div>
          </div>
          <div className="kpi bad">
            <div className="lbl">{t(lang, 'noShowStays')}</div>
            <div className="val num">{losses.noShowCount}</div>
            <div className="sub">{losses.noShowNights} {t(lang, 'nights')} · {money(losses.noShowValue, lang)}</div>
          </div>
          <div className="kpi bad">
            <div className="lbl">{t(lang, 'oooImpact')}</div>
            <div className="val num">{losses.oooRoomNights}</div>
            <div className="sub">{losses.currentOooRooms} {t(lang, 'condOoo')}</div>
          </div>
        </div>
      )}
    </div>
  )
}
