import { useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { addDays, breakfastList, computeStats, formatDate, formatTime, foreignOccupants, guestName, money, nights, occupantComplete, stayOccupants } from '../utils.js'
import { printBreakfast, printDayLists, printEtrangerFichesPeriod, printPoliceFichesPeriod, printPoliceRegister, printStayEtranger, printStayPolice } from '../reports.js'
import { CheckInPay } from '../ReservationModal.jsx'

export default function FrontDesk({ onNew, onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today
  const stats = computeStats(state, today)
  const [relay, setRelay] = useState('')
  const [ci, setCi] = useState(null)
  const [lostDesc, setLostDesc] = useState('')
  const [lostRoom, setLostRoom] = useState('')
  const [lostWho, setLostWho] = useState('')
  const bfToday = breakfastList(state, addDays(today, -1))
  const bfTomorrow = breakfastList(state, today)
  const notes = (state.handovers || []).filter((h) => h.date === today).slice(0, 8)

  function policeOk(r) {
    const g = api.guestById(r.guestId)
    return stayOccupants(r, g).every(occupantComplete)
  }

  function doIn(r) {
    if (api.roomById(r.roomId)?.condition === 'ooo') {
      api.toast(t(lang, 'roomOutOfService'))
      return
    }
    if (!policeOk(r) && !confirm(t(lang, 'policeWarn'))) return
    setCi(r)
  }
  function doOut(r) {
    const fo = api.folioOf(r)
    if (fo.due > 0 && !confirm(t(lang, 'settleWarn'))) return
    if (!confirm(t(lang, 'confirmCheckOut', { name: guestName(api.guestById(r.guestId)), room: api.roomById(r.roomId)?.number }))) return
    api.checkOut(r.id)
    api.toast(t(lang, 'checkedOutOk'))
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'receptionDay')}</h1>
          <p>{formatDate(today, lang, { weekday: true })} · {state.settings.checkInTime} / {state.settings.checkOutTime}</p>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={() => printDayLists(state, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'printDayLists')}
          </button>
          <button className="btn ghost" onClick={() => printPoliceRegister(state, today, today, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policeRegister')}
          </button>
          <button className="btn ghost" onClick={() => printPoliceFichesPeriod(state, today, today, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policePrintAll')}
          </button>
          <button className="btn ghost" onClick={() => printEtrangerFichesPeriod(state, today, today, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'etrangerPrintAll')}
          </button>
          <button className="btn gold" onClick={() => onNew({ status: 'checked_in', source: 'walkin', checkIn: today })}>
            <Icon name="plus" size={16} /> {t(lang, 'walkIn')}
          </button>
        </div>
      </div>

      <div className="split">
        <div className="card">
          <div className="card-h">
            <span>{t(lang, 'arrivals')} · {stats.arrivals.length}</span>
          </div>
          <div className="card-b">
            {stats.arrivals.length === 0 && <div className="empty">{t(lang, 'noArrivals')}</div>}
            {stats.arrivals.map((r) => {
              const g = api.guestById(r.guestId)
              const rm = api.roomById(r.roomId)
              const fo = api.folioOf(r)
              return (
                <div className="list-item" key={r.id}>
                  <div className="grow">
                    <b>{guestName(g)}</b>
                    <span>
                      {t(lang, 'roomNo', { n: rm?.number })} · {nights(r.checkIn, r.checkOut)} {t(lang, 'nightsShort')}
                      {' · '}{t(lang, 'stayTotal')} {money(fo.gross, lang)}
                      {' · '}{fo.paid ? `${t(lang, 'paid')} ${money(fo.paid, lang)}` : t(lang, 'payNone')}
                      {fo.due > 0 ? ` · ${t(lang, 'restDue')} ${money(fo.due, lang)}` : ''}
                    </span>
                  </div>
                  <button className="btn sm ghost" onClick={() => printStayPolice(state, r, t, lang, g)}>{t(lang, 'policePrintAll')}</button>
                  {foreignOccupants(r, g).length > 0 && (
                    <button className="btn sm ghost" onClick={() => printStayEtranger(state, r, t, lang, g)}>{t(lang, 'ficheEtranger')}</button>
                  )}
                  <button className="btn sm ghost" onClick={() => onOpen(r)}>{t(lang, 'view')}</button>
                  <button className="btn sm good" onClick={() => doIn(r)}>{t(lang, 'doCheckIn')}</button>
                </div>
              )
            })}
          </div>
        </div>
        <div className="card">
          <div className="card-h">
            <span>{t(lang, 'departures')} · {stats.departures.length}</span>
          </div>
          <div className="card-b">
            {stats.departures.length === 0 && <div className="empty">{t(lang, 'noDepartures')}</div>}
            {stats.departures.map((r) => {
              const g = api.guestById(r.guestId)
              const rm = api.roomById(r.roomId)
              const fo = api.folioOf(r)
              return (
                <div className="list-item" key={r.id}>
                  <div className="grow">
                    <b>{guestName(g)}</b>
                    <span>
                      {t(lang, 'roomNo', { n: rm?.number })} · {fo.due > 0 ? `${t(lang, 'due')} ${money(fo.due, lang)}` : t(lang, 'okBadge')}
                    </span>
                  </div>
                  {fo.due > 0 && <span className="pill due">{money(fo.due, lang)}</span>}
                  <button className="btn sm ghost" onClick={() => onOpen(r)}>{t(lang, 'folio')}</button>
                  <button className="btn sm info" onClick={() => doOut(r)}>{t(lang, 'doCheckOut')}</button>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'inHouseList')} · {stats.inHouse.length}</div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'room')}</th>
                <th>{t(lang, 'guest')}</th>
                <th>{t(lang, 'persons')}</th>
                <th>{t(lang, 'nights')}</th>
                <th>{t(lang, 'checkOut')}</th>
                <th className="right">{t(lang, 'paid')}</th>
                <th className="right">{t(lang, 'due')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {stats.inHouse.map((r) => {
                const g = api.guestById(r.guestId)
                const rm = api.roomById(r.roomId)
                const fo = api.folioOf(r)
                const pax = (Number(r.adults) || 1) + (Number(r.children) || 0)
                return (
                  <tr key={r.id} className="clickable" onClick={() => onOpen(r)}>
                    <td><b>{rm?.number}</b></td>
                    <td>{guestName(g)}<div className="tiny muted">{g?.phone}</div></td>
                    <td className="num">{pax} {t(lang, 'pers')}</td>
                    <td className="num">{nights(r.checkIn, r.checkOut)}</td>
                    <td>{formatDate(r.checkOut, lang)}</td>
                    <td className="right num">{money(fo.paid, lang)}</td>
                    <td className="right num">{fo.due > 0 ? money(fo.due, lang) : '—'}</td>
                    <td><StatusPill status={r.status} lang={lang} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(() => {
        const asks = (state.reservations || []).filter((r) => (
          (r.wakeUp || r.requests)
          && r.status !== 'cancelled' && r.status !== 'no_show'
          && (r.status === 'checked_in' || r.checkIn === today)
        ))
        const lostOpen = (state.lostItems || []).filter((x) => x.status !== 'returned')
        return (
      <div className="grid-2" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-h">{t(lang, 'todayRequests')} · {asks.length}</div>
          <div className="card-b">
            {asks.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
            {asks.map((r) => {
              const g = api.guestById(r.guestId)
              const rm = api.roomById(r.roomId)
              return (
                <div className="list-item" key={r.id}>
                  <div className="grow">
                    <b>{t(lang, 'roomNo', { n: rm?.number })} · {guestName(g)}</b>
                    <span>{[r.wakeUp && `${t(lang, 'wakeUp')} ${r.wakeUp}`, r.requests].filter(Boolean).join(' · ')}</span>
                  </div>
                  <button className="btn sm ghost" onClick={() => onOpen(r)}>{t(lang, 'view')}</button>
                </div>
              )
            })}
          </div>
        </div>
        <div className="card">
          <div className="card-h">{t(lang, 'lostFound')} · {lostOpen.length}</div>
          <div className="card-b">
            <p className="tiny muted">{t(lang, 'lostHint')}</p>
            <div className="row" style={{ flexWrap: 'wrap', marginTop: 6 }}>
              <select className="select" value={lostRoom} onChange={(e) => setLostRoom(e.target.value)} style={{ width: 110 }}>
                <option value="">{t(lang, 'room')}</option>
                {state.rooms.filter((r) => r.typeId !== 'staff' && r.typeId !== 'depot').map((r) => (
                  <option key={r.id} value={r.id}>{r.number}</option>
                ))}
              </select>
              <input className="input" style={{ flex: 1, minWidth: 120 }} placeholder={t(lang, 'lostDesc')} value={lostDesc} onChange={(e) => setLostDesc(e.target.value)} />
              <input className="input" style={{ width: 140 }} placeholder={t(lang, 'lostWho')} value={lostWho} onChange={(e) => setLostWho(e.target.value)} />
              <button
                className="btn sm gold"
                onClick={() => {
                  if (!lostDesc.trim()) return
                  api.addLost({ desc: lostDesc.trim(), roomId: lostRoom, who: lostWho, date: today })
                  setLostDesc('')
                  setLostWho('')
                  api.toast(t(lang, 'saved'))
                }}
              >
                {t(lang, 'lostAdd')}
              </button>
            </div>
            {lostOpen.slice(0, 8).map((x) => (
              <div className="list-item" key={x.id}>
                <div className="grow">
                  <b>{x.desc}</b>
                  <span>{api.roomById(x.roomId)?.number || '—'}{x.who ? ` · ${x.who}` : ''} · {formatDate(x.date, lang)}</span>
                </div>
                <button className="btn sm ghost" onClick={() => api.setLost(x.id, { status: 'returned' })}>{t(lang, 'lostReturned')}</button>
              </div>
            ))}
            {lostOpen.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
          </div>
        </div>
      </div>
        )
      })()}

      <div className="grid-2" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-h">
            {t(lang, 'breakfastList')}
            <button className="btn sm ghost" onClick={() => printBreakfast(state, today, t, lang)}>
              <Icon name="print" size={14} /> {t(lang, 'print')}
            </button>
          </div>
          <div className="card-b">
            <p><b>{t(lang, 'breakfastMorning')}: {bfToday.total}</b> · {bfToday.adults} {t(lang, 'adults')} · {bfToday.children} {t(lang, 'children')}</p>
            <p><b>{t(lang, 'breakfastTomorrow')}: {bfTomorrow.total}</b></p>
            {bfTomorrow.rows.slice(0, 8).map((x) => (
              <div className="list-item" key={x.res.id}>
                <div className="grow">
                  <b>{x.room?.number}</b>
                  <span>{guestName(x.guest)} · {x.adults + x.children} {t(lang, 'pax')}</span>
                </div>
              </div>
            ))}
            {bfTomorrow.rows.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
          </div>
        </div>
        <div className="card">
          <div className="card-h">{t(lang, 'handover')}</div>
          <div className="card-b">
            <p className="tiny muted">{t(lang, 'handoverHint')}</p>
            <textarea className="textarea" value={relay} onChange={(e) => setRelay(e.target.value)} placeholder={t(lang, 'handoverPh')} />
            <button
              className="btn gold"
              style={{ marginTop: 8 }}
              onClick={() => {
                if (!relay.trim()) return
                api.addHandover(relay.trim(), today)
                setRelay('')
                api.toast(t(lang, 'saved'))
              }}
            >
              {t(lang, 'save')}
            </button>
            {notes.map((n) => (
              <div className="list-item" key={n.id}>
                <div className="grow">
                  <b>{n.userName}</b>
                  <span>{n.text}</span>
                </div>
                <span className="tiny muted">{formatTime(n.at, lang)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {ci && (
        <CheckInPay
          res={api.resById(ci.id) || ci}
          time={state.settings?.checkInTime}
          lang={lang}
          onCancel={() => setCi(null)}
          onConfirm={(pay) => {
            const result = api.checkIn(ci.id, { time: state.settings?.checkInTime })
            if (!result?.ok) {
              api.toast(t(lang, result?.error || 'roomOutOfService'))
              setCi(null)
              return
            }
            if (pay?.amount) api.addPayment(ci.id, pay)
            api.toast(t(lang, 'checkedInOk'))
            setCi(null)
          }}
        />
      )}
    </div>
  )
}
