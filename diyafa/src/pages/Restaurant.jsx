import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Field } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { formatDate, formatTime, guestName, money, todayISO } from '../utils.js'
import { guessService, ticketGross, ticketPaid } from '../tables.js'
import { EconomatStockPanel, RecipesAndShrinkagePanel } from '../Phase2Panels.jsx'

const SVC = ['breakfast', 'lunch', 'dinner']
const SVC_KEY = { breakfast: 'serviceBreakfast', lunch: 'serviceLunch', dinner: 'serviceDinner' }
const ST_KEY = { free: 'tblFree', busy: 'tblBusy', reserved: 'tblReserved', dirty: 'tblDirty' }

export default function Restaurant() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today || todayISO()
  const [sel, setSel] = useState(null)
  const [covers, setCovers] = useState(2)
  const [service, setService] = useState(guessService())
  const [lineId, setLineId] = useState('')
  const [payAmt, setPayAmt] = useState('')
  const [payMethod, setPayMethod] = useState('cash')
  const [roomId, setRoomId] = useState('')
  const [subTab, setSubTab] = useState('pos')

  const tables = state.tables || []
  const table = tables.find((x) => x.id === sel) || null
  const ticket = (state.restaurantTickets || []).find((x) => x.id === table?.ticketId && x.status === 'open')
    || (state.restaurantTickets || []).find((x) => x.id === table?.ticketId)
  const fbServices = (state.services || []).filter((s) => s.group === 'fb')
  const inHouse = (state.reservations || []).filter((r) => r.status === 'checked_in')

  const dayTickets = useMemo(
    () => (state.restaurantTickets || []).filter((x) => x.date === today && x.status !== 'cancelled'),
    [state.restaurantTickets, today],
  )

  const coversBy = { breakfast: 0, lunch: 0, dinner: 0 }
  for (const tk of dayTickets) {
    const k = SVC.includes(tk.service) ? tk.service : 'lunch'
    coversBy[k] += Number(tk.covers) || 0
  }
  const totalCovers = coversBy.breakfast + coversBy.lunch + coversBy.dinner
  const sales = dayTickets.reduce((s, tk) => s + ticketGross(tk), 0)

  function pick(id) {
    const tb = tables.find((x) => x.id === id)
    setSel(id)
    setCovers(tb?.covers || 2)
    setService(tb?.service || guessService())
    setLineId(fbServices[0]?.id || '')
    setPayAmt('')
    setRoomId('')
  }

  function addLine() {
    if (!ticket) return
    const svc = fbServices.find((s) => s.id === lineId) || fbServices[0]
    if (!svc) return
    api.addTicketLine(ticket.id, {
      serviceId: svc.id,
      desc: lang === 'ar' ? svc.nameAr : svc.nameFr,
      amount: svc.price,
      qty: 1,
      group: 'fb',
    })
  }

  function collect() {
    if (!ticket) return
    const due = Math.max(0, ticketGross(ticket) - ticketPaid(ticket))
    const v = Number(payAmt) || due
    if (!v) return
    api.payTicket(ticket.id, { amount: v, method: payMethod })
    setPayAmt('')
    api.toast(t(lang, 'paymentOk'))
  }

  function toRoom() {
    if (!ticket || !roomId) return
    api.chargeTicketRoom(ticket.id, roomId)
    api.toast(t(lang, 'chargedRoom'))
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'spaceRestaurant')}</h1>
          <p>{t(lang, 'restHint')}</p>
        </div>
      </div>

      <div className="tabs underline-tabs" style={{ marginBottom: 14 }}>
        <button className={subTab === 'pos' ? 'on' : ''} onClick={() => setSubTab('pos')}>
          {lang === 'ar' ? 'القاعة والمبيعات (POS)' : lang === 'en' ? 'Floor & POS' : 'Salle & POS'}
        </button>
        <button className={subTab === 'stock' ? 'on' : ''} onClick={() => setSubTab('stock')}>
          {lang === 'ar' ? 'المخزن والاقتصاد' : lang === 'en' ? 'Stockroom (Économat)' : 'Économat & Stocks'}
        </button>
        <button className={subTab === 'recipes' ? 'on' : ''} onClick={() => setSubTab('recipes')}>
          {lang === 'ar' ? 'البطاقات التقنية والفاقد' : lang === 'en' ? 'Recipes & Shrinkage' : 'Fiches techniques & Coulage'}
        </button>
      </div>

      {subTab === 'stock' && <EconomatStockPanel />}
      {subTab === 'recipes' && <RecipesAndShrinkagePanel />}

      {subTab === 'pos' && (
      <>
      <div className="kpis">
        <div className="kpi good">
          <div className="lbl">{t(lang, 'covers')}</div>
          <div className="val num">{totalCovers}</div>
          <div className="sub">{t(lang, 'periodDay')}</div>
        </div>
        {SVC.map((s) => (
          <div className="kpi info" key={s}>
            <div className="lbl">{t(lang, SVC_KEY[s])}</div>
            <div className="val num">{coversBy[s]}</div>
            <div className="sub">{t(lang, 'covers')}</div>
          </div>
        ))}
        <div className="kpi gold">
          <div className="lbl">{t(lang, 'caRestaurant')}</div>
          <div className="val num">{money(sales, lang)}</div>
          <div className="sub">{t(lang, 'periodDay')}</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-h">{t(lang, 'tables')}</div>
          <div className="card-b">
            <div className="table-grid">
              {tables.map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  className={`tbl-card ${tb.status} ${sel === tb.id ? 'on' : ''}`}
                  onClick={() => pick(tb.id)}
                >
                  <b>{t(lang, 'tableNo', { n: tb.number })}</b>
                  <span>{t(lang, ST_KEY[tb.status] || tb.status)}</span>
                  {tb.covers > 0 && <span className="tiny">{tb.covers} {t(lang, 'covers')}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-h">{table ? t(lang, 'tableNo', { n: table.number }) : t(lang, 'tables')}</div>
          <div className="card-b fields">
            {!table && <p className="tiny muted">{t(lang, 'pickTable')}</p>}
            {table && table.status === 'free' && (
              <>
                <div className="fields two">
                  <Field label={t(lang, 'covers')}>
                    <input className="input" type="number" min="1" value={covers} onChange={(e) => setCovers(e.target.value)} />
                  </Field>
                  <Field label={t(lang, 'serviceMeal')}>
                    <select className="select" value={service} onChange={(e) => setService(e.target.value)}>
                      {SVC.map((s) => <option key={s} value={s}>{t(lang, SVC_KEY[s])}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="row">
                  <button className="btn gold" onClick={() => api.openTable(table.id, covers, service)}>{t(lang, 'openTable')}</button>
                  <button className="btn ghost" onClick={() => api.setTableStatus(table.id, { status: 'reserved' })}>{t(lang, 'tblReserved')}</button>
                </div>
              </>
            )}
            {table && table.status === 'reserved' && (
              <div className="row">
                <button className="btn gold" onClick={() => api.openTable(table.id, covers, service)}>{t(lang, 'openTable')}</button>
                <button className="btn ghost" onClick={() => api.setTableStatus(table.id, { status: 'free' })}>{t(lang, 'tblFree')}</button>
              </div>
            )}
            {table && table.status === 'dirty' && (
              <button className="btn good" onClick={() => api.closeTable(table.id, 'free')}>{t(lang, 'tblFree')}</button>
            )}
            {table && ticket && table.status === 'busy' && (
              <>
                <p className="tiny">{t(lang, SVC_KEY[ticket.service] || ticket.service)} · {ticket.covers} {t(lang, 'covers')}</p>
                <table className="data">
                  <thead>
                    <tr>
                      <th>{t(lang, 'line')}</th>
                      <th className="right">{t(lang, 'amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ticket.lines || []).length === 0 && <tr><td colSpan={2} className="muted">{t(lang, 'none')}</td></tr>}
                    {(ticket.lines || []).map((l) => (
                      <tr key={l.id}>
                        <td>{l.desc} × {l.qty}</td>
                        <td className="right num">{money(Number(l.amount) * (Number(l.qty) || 1), lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="row" style={{ marginTop: 8 }}>
                  <select className="select" value={lineId} onChange={(e) => setLineId(e.target.value)}>
                    {fbServices.map((s) => (
                      <option key={s.id} value={s.id}>{lang === 'ar' ? s.nameAr : s.nameFr} · {money(s.price, lang)}</option>
                    ))}
                  </select>
                  <button className="btn sm gold" onClick={addLine}>{t(lang, 'addToInvoice')}</button>
                </div>
                <div className="folio-box" style={{ marginTop: 12 }}>
                  <div className="folio-line total"><span>{t(lang, 'totalTtc')}</span><b className="num">{money(ticketGross(ticket), lang)}</b></div>
                  <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(ticketPaid(ticket), lang)}</span></div>
                  <div className={`folio-line ${ticketGross(ticket) - ticketPaid(ticket) > 0 ? 'due' : 'ok'}`}>
                    <span>{t(lang, 'restDue')}</span><b className="num">{money(Math.max(0, ticketGross(ticket) - ticketPaid(ticket)), lang)}</b>
                  </div>
                </div>
                <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
                  <input className="input" type="number" style={{ width: 120 }} placeholder={t(lang, 'amount')} value={payAmt} onChange={(e) => setPayAmt(e.target.value)} />
                  <select className="select" style={{ width: 140 }} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                    {['cash', 'card', 'other', 'transfer', 'cheque'].map((p) => (
                      <option key={p} value={p}>{t(lang, p === 'cash' ? 'payCash' : p === 'card' ? 'payCard' : p === 'transfer' ? 'payTransfer' : p === 'cheque' ? 'payCheque' : 'payOther')}</option>
                    ))}
                  </select>
                  <button className="btn sm gold" onClick={collect}>{t(lang, 'collect')}</button>
                </div>
                {inHouse.length > 0 && (
                  <div className="row" style={{ marginTop: 8 }}>
                    <select className="select" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                      <option value="">{t(lang, 'chargeToRoom')}</option>
                      {inHouse.map((r) => {
                        const g = api.guestById(r.guestId)
                        const rm = api.roomById(r.roomId)
                        return <option key={r.id} value={r.id}>{t(lang, 'roomNo', { n: rm?.number })} · {guestName(g)}</option>
                      })}
                    </select>
                    <button className="btn sm ghost" disabled={!roomId} onClick={toRoom}>{t(lang, 'chargeToRoom')}</button>
                  </div>
                )}
                <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => api.closeTable(table.id, 'dirty')}>{t(lang, 'closeTable')}</button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'restHistory')}</div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'date')}</th>
                <th>{t(lang, 'tables')}</th>
                <th>{t(lang, 'serviceMeal')}</th>
                <th>{t(lang, 'covers')}</th>
                <th className="right">{t(lang, 'totalTtc')}</th>
                <th>{t(lang, 'status')}</th>
                <th>{t(lang, 'users')}</th>
              </tr>
            </thead>
            <tbody>
              {(state.restaurantTickets || []).slice().reverse().slice(0, 40).map((tk) => (
                <tr key={tk.id}>
                  <td>{formatDate(tk.date, lang, { short: true })}{tk.openedAt ? ` · ${formatTime(tk.openedAt, lang)}` : ''}</td>
                  <td>{tk.tableNo}</td>
                  <td>{t(lang, SVC_KEY[tk.service] || tk.service)}</td>
                  <td className="num">{tk.covers}</td>
                  <td className="right num">{money(ticketGross(tk), lang)}</td>
                  <td>{tk.status === 'room' ? t(lang, 'chargeToRoom') : tk.status === 'closed' ? t(lang, 'paid') : tk.status === 'open' ? t(lang, 'tblBusy') : tk.status}</td>
                  <td>{tk.userName}</td>
                </tr>
              ))}
              {(state.restaurantTickets || []).length === 0 && (
                <tr><td colSpan={7} className="muted">{t(lang, 'none')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}
    </div>
  )
}
