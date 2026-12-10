import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { formatDate, guestName, money, nights } from '../utils.js'
import { loadUserFilters, saveUserFilters } from '../p1p2Features.js'

const STATUSES = ['', 'option', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show']

export default function Reservations({ onNew, onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const userId = state.user?.id || 'anon'
  const [q, setQ] = useState('')
  const [st, setSt] = useState(() => loadUserFilters(userId, 'reservations', { st: '' }).st || '')

  function updateSt(next) {
    setSt(next)
    saveUserFilters(userId, 'reservations', { st: next })
  }

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return [...state.reservations]
      .filter((r) => !st || r.status === st)
      .filter((r) => {
        if (!s) return true
        const g = api.guestById(r.guestId)
        const rm = api.roomById(r.roomId)
        return `${guestName(g)} ${rm?.number} ${r.id} ${g?.phone}`.toLowerCase().includes(s)
      })
      .sort((a, b) => b.checkIn.localeCompare(a.checkIn) || b.id.localeCompare(a.id))
  }, [state.reservations, q, st, api])

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navReservations')}</h1>
          <p>{rows.length} {t(lang, 'of')} {state.reservations.length}</p>
        </div>
        <div className="row">
          <input className="input" style={{ width: 240 }} placeholder={t(lang, 'searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="select" style={{ width: 180 }} value={st} onChange={(e) => updateSt(e.target.value)}>
            <option value="">{t(lang, 'allStatus')}</option>
            {STATUSES.filter(Boolean).map((s) => (
              <option key={s} value={s}>{t(lang, ({
                option: 'stOption', confirmed: 'stConfirmed', checked_in: 'stCheckedIn',
                checked_out: 'stCheckedOut', cancelled: 'stCancelled', no_show: 'stNoShow',
              })[s])}</option>
            ))}
          </select>
          <button className="btn gold" onClick={() => onNew({})}><Icon name="plus" size={16} /> {t(lang, 'newReservation')}</button>
        </div>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'guest')}</th>
                <th>{t(lang, 'room')}</th>
                <th>{t(lang, 'checkIn')}</th>
                <th>{t(lang, 'checkOut')}</th>
                <th>{t(lang, 'persons')}</th>
                <th>{t(lang, 'nights')}</th>
                <th className="right">{t(lang, 'totalTtc')}</th>
                <th>{t(lang, 'status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={8} className="empty">{t(lang, 'noResults')}</td></tr>
              )}
              {rows.map((r) => {
                const g = api.guestById(r.guestId)
                const rm = api.roomById(r.roomId)
                const fo = api.folioOf(r)
                return (
                  <tr key={r.id} className="clickable" onClick={() => onOpen(r)}>
                    <td>
                      <b>{guestName(g)}</b>
                      <div className="tiny muted">{g?.phone}</div>
                    </td>
                    <td><b>{rm?.number}</b></td>
                    <td>{formatDate(r.checkIn, lang)}</td>
                    <td>{formatDate(r.checkOut, lang)}</td>
                    <td className="num">{(Number(r.adults) || 1) + (Number(r.children) || 0)} {t(lang, 'pers')}</td>
                    <td className="num">{nights(r.checkIn, r.checkOut)}</td>
                    <td className="right num">{money(fo.gross, lang)}</td>
                    <td><StatusPill status={r.status} lang={lang} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
