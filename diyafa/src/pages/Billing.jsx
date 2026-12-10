import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { InvoiceSheet, ReceiptSheet } from '../ReservationModal.jsx'
import { formatDate, guestName, money } from '../utils.js'

export default function Billing({ onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [q, setQ] = useState('')
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [printRes, setPrintRes] = useState(null)
  const [printKind, setPrintKind] = useState('invoice')

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return state.reservations
      .filter((r) => r.status !== 'cancelled' || api.folioOf(r).due > 0)
      .map((r) => ({ r, fo: api.folioOf(r) }))
      .filter(({ r, fo }) => !onlyOpen || (['checked_in', 'confirmed', 'option', 'no_show'].includes(r.status) || fo.due > 0))
      .filter(({ r }) => {
        if (!s) return true
        const g = api.guestById(r.guestId)
        const rm = api.roomById(r.roomId)
        return `${guestName(g)} ${rm?.number} ${r.id}`.toLowerCase().includes(s)
      })
      .sort((a, b) => b.fo.due - a.fo.due)
  }, [state.reservations, q, onlyOpen, api])

  const totalDue = rows.reduce((s, x) => s + Math.max(0, x.fo.due), 0)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navBilling')}</h1>
          <p>{t(lang, 'due')}: <b className="num">{money(totalDue, lang)}</b></p>
          <p className="tiny muted" style={{ marginTop: 4 }}>{t(lang, 'autoBillHint')}</p>
        </div>
        <div className="row">
          <input className="input" style={{ width: 240 }} placeholder={t(lang, 'searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
          <button className={`btn ${onlyOpen ? 'gold' : 'ghost'}`} onClick={() => setOnlyOpen((v) => !v)}>
            {t(lang, 'openFolios')}
          </button>
        </div>
      </div>
      <div className="card">
        <table className="data">
          <thead>
            <tr>
              <th>{t(lang, 'guest')}</th>
              <th>{t(lang, 'room')}</th>
              <th>{t(lang, 'stay')}</th>
              <th className="right">{t(lang, 'extras')}</th>
              <th className="right">{t(lang, 'discount')}</th>
              <th className="right">{t(lang, 'totalTtc')}</th>
              <th className="right">{t(lang, 'paid')}</th>
              <th className="right">{t(lang, 'due')}</th>
              <th>{t(lang, 'status')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, fo }) => {
              const g = api.guestById(r.guestId)
              const rm = api.roomById(r.roomId)
              return (
                <tr key={r.id}>
                  <td><b>{guestName(g)}</b></td>
                  <td>{rm?.number}</td>
                  <td>{formatDate(r.checkIn, lang, { short: true })} → {formatDate(r.checkOut, lang, { short: true })}</td>
                  <td className="right num">{money(fo.extras, lang)}</td>
                  <td className="right num">{fo.discount ? `− ${money(fo.discount, lang)}` : '—'}</td>
                  <td className="right num">{money(fo.gross, lang)}</td>
                  <td className="right num">{money(fo.paid, lang)}</td>
                  <td className="right num">
                    {fo.due > 0 ? <span className="pill due">{money(fo.due, lang)}</span> : <span className="pill ok">{t(lang, 'okBadge')}</span>}
                  </td>
                  <td><StatusPill status={r.status} lang={lang} /></td>
                  <td>
                    <div className="row">
                      <button className="btn sm ghost" onClick={() => onOpen(r)}>{t(lang, 'folio')}</button>
                      <button className="btn sm ghost" onClick={() => { setPrintKind('receipt'); setPrintRes(r) }}><Icon name="print" size={14} /> {t(lang, 'receipt')}</button>
                      <button className="btn sm ghost" onClick={() => { setPrintKind('invoice'); setPrintRes(r) }}><Icon name="print" size={14} /> {t(lang, 'invoice')}</button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {printRes && printKind === 'receipt' && <ReceiptSheet res={api.resById(printRes.id) || printRes} onClose={() => setPrintRes(null)} />}
      {printRes && printKind === 'invoice' && <InvoiceSheet res={api.resById(printRes.id) || printRes} onClose={() => setPrintRes(null)} />}
    </div>
  )
}
