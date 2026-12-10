import { useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { can, canPage, canSeeCa } from '../roles.js'
import {
  addDays,
  computeStats,
  coveringTonight,
  formatDate,
  guestName,
  money,
  monthBounds,
  periodStats,
  roomTypeName,
  yearBounds,
} from '../utils.js'
import { pendingForeignDeclarations } from '../compliance.js'

export default function Dashboard({ onNew, onOpen }) {
  const { state, setPage, folioOf } = useStore()
  const lang = state.lang
  const today = state.today
  const stats = computeStats(state, today)
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr
  const [period, setPeriod] = useState('day')

  const bounds = period === 'month'
    ? monthBounds(today)
    : period === 'year'
      ? yearBounds(today)
      : { from: today, to: today }
  const ps = periodStats(state, bounds.from, bounds.to)

  const spark = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i)
    const n = coveringTonight(state.reservations, d).length
    const sell = state.rooms.filter((r) => r.condition !== 'ooo').length
    return { d, n, pct: sell ? n / sell : 0 }
  })

  const recent = [...state.reservations]
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 6)

  const dueSoon = stats.departures.filter((r) => folioOf(r).due > 0)
  const urgentForeign = pendingForeignDeclarations(state).filter((x) => x.status === 'overdue' || x.status === 'soon')
  const openComplaints = (state.complaints || []).filter((c) => c.status !== 'closed')
  const alerts = []
  if (urgentForeign.length) alerts.push({ k: 'foreign', text: `${urgentForeign.length} · ${t(lang, 'foreignDeclTitle')}`, page: 'front' })
  if (openComplaints.length) alerts.push({ k: 'complaints', text: `${openComplaints.length} · ${t(lang, 'complaintsTitle')}`, page: 'front' })
  if (stats.dirty) alerts.push({ k: 'dirty', text: `${stats.dirty} ${t(lang, 'alertDirty')}`, page: 'rooms' })
  if (stats.ooo) alerts.push({ k: 'ooo', text: `${stats.ooo} ${t(lang, 'alertOoo')}`, page: 'maintenance' })
  if (dueSoon.length) alerts.push({ k: 'due', text: `${dueSoon.length} ${t(lang, 'alertDue')}`, page: 'front' })

  const arrivalsN = stats.arrivals.length + stats.arrivalsDone.length
  const departuresN = stats.departures.length + stats.departuresDone.length

  const seeCa = canSeeCa(state.user?.role)
  const kpis = [
    {
      cls: 'gold',
      label: 'occRate',
      val: `${Math.round(stats.occRate * 100)}%`,
      sub: `${stats.occ + stats.reserved} ${t(lang, 'of')} ${stats.sellable} · ${t(lang, 'tonight')}`,
      page: 'planning',
    },
    seeCa && {
      cls: 'gold',
      label: 'caToday',
      val: money(stats.ca, lang),
      sub: `${t(lang, 'collected')} ${money(stats.revenue, lang)}`,
      page: 'cash',
    },
    {
      cls: 'info',
      label: 'guestsNow',
      val: stats.paxInHouse,
      sub: `${stats.inHouse.length} ${t(lang, 'inHouse')}`,
      page: 'guests',
    },
    {
      cls: 'good',
      label: 'availableRooms',
      val: stats.available,
      sub: `${stats.sellable} ${t(lang, 'sellable')}`,
      page: 'rooms',
    },
    {
      cls: 'bad',
      label: 'occupiedRooms',
      val: stats.occ,
      sub: `${stats.paxInHouse} ${t(lang, 'pax')}`,
      page: 'front',
    },
    {
      cls: 'info',
      label: 'reservedRooms',
      val: stats.reserved,
      sub: t(lang, 'tonight'),
      page: 'reservations',
    },
    {
      cls: 'warn',
      label: 'cleaningRooms',
      val: stats.cleaning,
      sub: `${stats.dirtyOnly} ${t(lang, 'condDirty')} · ${stats.cleaningOnly} ${t(lang, 'condCleaning')}`,
      page: 'rooms',
    },
    {
      cls: 'info',
      label: 'arrivalsToday',
      val: arrivalsN,
      sub: `${stats.arrivals.length} ${t(lang, 'expected')} · ${stats.arrivalsDone.length} ${t(lang, 'arrived')}`,
      page: 'front',
    },
    {
      cls: 'warn',
      label: 'departuresToday',
      val: departuresN,
      sub: `${stats.departures.length} ${t(lang, 'expected')} · ${stats.departuresDone.length} ${t(lang, 'stCheckedOut')}`,
      page: 'front',
    },
  ].filter(Boolean)

  const periodRows = [
    { label: 'avgOcc', val: `${Math.round(ps.occRate * 100)}%`, sub: `${ps.roomNights} ${t(lang, 'nightsSold')}` },
    seeCa && { label: 'caPeriod', val: money(ps.ca, lang), sub: `${t(lang, 'collected')} ${money(ps.paid, lang)}` },
    { label: 'guestsUnique', val: ps.guests, sub: `${ps.paxNights} ${t(lang, 'pax')}` },
    { label: 'arrivals', val: ps.arrivals, sub: `${ps.days} ${t(lang, 'daysCount')}` },
  ].filter(Boolean)

  return (
    <div>
      <div className="page-head">
        <div className="dash-brand">
          <img className="dash-logo" src="./logo.png?v=helys" alt="HELYS" />
          <div>
            <h1>{t(lang, 'navDashboard')}</h1>
            <p>{hotel} · {formatDate(today, lang, { weekday: true })}</p>
          </div>
        </div>
        <div className="row">
          {canPage(state.user?.role, 'owner') && (
            <button className="btn gold" onClick={() => setPage('owner')}><Icon name="chart" size={16} /> {t(lang, 'navOwner')}</button>
          )}
          {can(state.user?.role, 'editStay') && (
            <button className="btn ghost" onClick={onNew}><Icon name="plus" size={16} /> {t(lang, 'newReservation')}</button>
          )}
          {can(state.user?.role, 'checkInOut') && (
            <button className="btn ghost" onClick={() => setPage('front')}><Icon name="desk" size={16} /> {t(lang, 'goFront')}</button>
          )}
          {canPage(state.user?.role, 'guide') && (
            <button className="btn ghost" onClick={() => setPage('guide')}><Icon name="info" size={16} /> {t(lang, 'navGuide')}</button>
          )}
          {canPage(state.user?.role, 'settings') && (
            <button className="btn ghost" onClick={() => setPage('settings')}><Icon name="settings" size={16} /> {t(lang, 'navSettings')}</button>
          )}
        </div>
      </div>

      <div className="kpis">
        {kpis.map((k) => (
          <button key={k.label} type="button" className={`kpi ${k.cls}`} onClick={() => setPage(k.page)}>
            <div className="lbl">{t(lang, k.label)}</div>
            <div className="val num">{k.val}</div>
            <div className="sub">{k.sub}</div>
          </button>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-h">
          {t(lang, 'statsPeriod')}
          <div className="tabs">
            <button className={period === 'day' ? 'on' : ''} onClick={() => setPeriod('day')}>{t(lang, 'periodDay')}</button>
            <button className={period === 'month' ? 'on' : ''} onClick={() => setPeriod('month')}>{t(lang, 'periodMonth')}</button>
            <button className={period === 'year' ? 'on' : ''} onClick={() => setPeriod('year')}>{t(lang, 'periodYear')}</button>
          </div>
        </div>
        <div className="card-b">
          <p className="tiny muted" style={{ marginBottom: 12 }}>
            {formatDate(ps.from, lang, { short: true })} → {formatDate(ps.to, lang, { short: true })}
          </p>
          <div className="kpis" style={{ marginBottom: 0 }}>
            {periodRows.map((k) => (
              <button key={k.label} type="button" className="kpi gold" onClick={() => setPage(k.label === 'caPeriod' ? 'cash' : 'planning')}>
                <div className="lbl">{t(lang, k.label)}</div>
                <div className="val num">{k.val}</div>
                <div className="sub">{k.sub}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-h">
            {t(lang, 'occupancy7')}
            <button className="btn sm ghost" onClick={() => setPage('planning')}>{t(lang, 'goPlanning')}</button>
          </div>
          <div className="card-b">
            <div className="spark">
              {spark.map((s) => (
                <i
                  key={s.d}
                  className={s.d === today ? 'today' : ''}
                  style={{ height: `${Math.max(8, s.pct * 100)}%` }}
                  title={`${formatDate(s.d, lang, { short: true })} · ${Math.round(s.pct * 100)}%`}
                />
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
              {spark.map((s) => (
                <span key={s.d} className="tiny muted num">{s.d.slice(-2)}</span>
              ))}
            </div>
          </div>
          <div className="card-h">{t(lang, 'recentRes')}</div>
          <div className="card-b" style={{ paddingTop: 0 }}>
            {recent.map((r) => {
              const g = state.guests.find((x) => x.id === r.guestId)
              const rm = state.rooms.find((x) => x.id === r.roomId)
              return (
                <div className="list-item clickable" key={r.id} onClick={() => onOpen(r)} style={{ cursor: 'pointer' }}>
                  <div className="grow">
                    <b>{guestName(g)}</b>
                    <span>{t(lang, 'roomNo', { n: rm?.number })} · {formatDate(r.checkIn, lang, { short: true })} → {formatDate(r.checkOut, lang, { short: true })}</span>
                  </div>
                  <StatusPill status={r.status} lang={lang} />
                </div>
              )
            })}
          </div>
        </div>

        <div>
          {canPage(state.user?.role, 'settings') && (
            <div className="card" style={{ marginBottom: 12 }}>
              <div className="card-h">{t(lang, 'navSettings')}</div>
              <div className="card-b">
                <div className="logo-pick" style={{ marginBottom: 10 }}>
                  <img className="hotel-logo-preview" src={state.settings?.logo || './logo.png'} alt="" />
                  <div>
                    <b>{hotel || t(lang, 'hotel')}</b>
                    {state.settings?.stars > 0 && (
                      <div className="tiny" style={{ color: 'var(--gold-dark)' }}>{'★'.repeat(state.settings.stars)}</div>
                    )}
                    <p className="tiny muted">{t(lang, 'dashSettingsHint')}</p>
                  </div>
                </div>
                <div className="row">
                  <button className="btn gold sm" onClick={() => setPage('settings')}>
                    <Icon name="settings" size={16} /> {t(lang, 'goSettings')}
                  </button>
                </div>
              </div>
            </div>
          )}
          <div className="card" style={{ marginBottom: 12 }}>
            <div className="card-h">{t(lang, 'alerts')}</div>
            <div className="card-b">
              {alerts.length === 0 && <div className="empty">{t(lang, 'noAlerts')}</div>}
              {alerts.map((a) => (
                <div
                  className="alert-row clickable"
                  key={a.k}
                  style={{ cursor: 'pointer' }}
                  onClick={() => a.page && setPage(a.page)}
                >
                  <Icon name="alert" size={16} /> {a.text}
                </div>
              ))}
              {stats.dirty > 0 && (
                <button className="btn sm ghost" onClick={() => setPage('rooms')}>{t(lang, 'hk')}</button>
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-h">{t(lang, 'arrivalsToday')}</div>
            <div className="card-b">
              {stats.arrivals.length === 0 && <div className="tiny muted">{t(lang, 'noArrivals')}</div>}
              {stats.arrivals.map((r) => {
                const g = state.guests.find((x) => x.id === r.guestId)
                const rm = state.rooms.find((x) => x.id === r.roomId)
                const tp = state.roomTypes.find((x) => x.id === rm?.typeId)
                return (
                  <div className="list-item" key={r.id}>
                    <div className="grow">
                      <b>{guestName(g)}</b>
                      <span>{t(lang, 'roomNo', { n: rm?.number })} · {roomTypeName(tp, lang)}</span>
                    </div>
                    <button className="btn sm good" onClick={() => onOpen(r)}>{t(lang, 'open')}</button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
