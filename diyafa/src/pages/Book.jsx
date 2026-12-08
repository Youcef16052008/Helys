import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Field, LangSwitch } from '../ui.jsx'
import { useStore } from '../store.jsx'
import {
  addDays,
  formatDate,
  isGuestRoom,
  isRoomFree,
  money,
  nights,
  roomTypeName,
  suggestedRate,
  todayISO,
} from '../utils.js'
import { waDigits } from '../ical.js'

export default function Book() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const hotel = state.settings || {}
  const name = lang === 'ar' ? (hotel.hotelNameAr || hotel.hotelNameFr) : (hotel.hotelNameFr || hotel.hotelNameAr)
  const today = todayISO()
  const [checkIn, setCheckIn] = useState(today)
  const [checkOut, setCheckOut] = useState(addDays(today, 1))
  const [adults, setAdults] = useState(2)
  const [children, setChildren] = useState(0)
  const [roomId, setRoomId] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(null)

  const n = nights(checkIn, checkOut)
  const free = useMemo(() => {
    if (!checkIn || !checkOut || checkOut <= checkIn) return []
    return (state.rooms || [])
      .filter(isGuestRoom)
      .filter((r) => r.condition !== 'ooo')
      .filter((r) => isRoomFree(state.reservations, r.id, checkIn, checkOut))
      .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }))
  }, [state.rooms, state.reservations, checkIn, checkOut])

  const picked = free.find((r) => r.id === roomId) || free[0]
  const tp = state.roomTypes.find((x) => x.id === picked?.typeId)
  const rate = suggestedRate(tp, adults, picked)

  function send() {
    setErr('')
    if (!lastName.trim() || !phone.trim()) {
      setErr(t(lang, 'bookNeedGuest'))
      return
    }
    if (!picked) {
      setErr(t(lang, 'bookNoRoom'))
      return
    }
    const g = api.upsertGuest({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      nationality: '',
      notes: 'web',
    })
    const res = api.saveReservation({
      guestId: g.id,
      roomId: picked.id,
      checkIn,
      checkOut,
      adults: Number(adults) || 1,
      children: Number(children) || 0,
      mealPlan: 'bb',
      rate,
      status: 'option',
      source: 'web',
    })
    if (!res.ok) {
      setErr(t(lang, res.error || 'bookNoRoom'))
      return
    }
    setDone({ room: picked.number, checkIn, checkOut, n })
  }

  function whatsapp() {
    const digits = waDigits(hotel.phone)
    const lines = [
      t(lang, 'bookWaTitle', { hotel: name || 'HELYS' }),
      `${lastName} ${firstName}`.trim(),
      phone,
      email,
      `${formatDate(checkIn, lang)} → ${formatDate(checkOut, lang)} · ${n} ${t(lang, 'nights')}`,
      `${t(lang, 'adults')}: ${adults} · ${t(lang, 'children')}: ${children} · ${t(lang, 'totalPersons')}: ${(Number(adults) || 0) + (Number(children) || 0)}`,
      picked ? `${t(lang, 'room')} ${picked.number}` : '',
    ].filter(Boolean)
    const text = encodeURIComponent(lines.join('\n'))
    const url = digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`
    window.open(url, '_blank')
  }

  if (!hotel.setupComplete) {
    return (
      <div className="book-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <p>{t(lang, 'bookNotReady')}</p>
      </div>
    )
  }

  return (
    <div className="book-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="book-head">
        {hotel.logo ? <img src={hotel.logo} alt="" className="doc-logo" /> : null}
        <div>
          <h1>{name}</h1>
          <p>{t(lang, 'bookTitle')}</p>
        </div>
        <LangSwitch lang={lang} setLang={api.setLang} />
      </header>

      {done ? (
        <div className="card">
          <div className="card-b">
            <h2>{t(lang, 'bookThanks')}</h2>
            <p>{t(lang, 'bookThanksHint')}</p>
            <p style={{ marginTop: 8 }}>
              {t(lang, 'roomNo', { n: done.room })} · {formatDate(done.checkIn, lang)} → {formatDate(done.checkOut, lang)} · {done.n} {t(lang, 'nights')}
            </p>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-b fields two">
            <Field label={t(lang, 'checkIn')}>
              <input className="input" type="date" value={checkIn} min={today} onChange={(e) => {
                const v = e.target.value
                setCheckIn(v)
                if (checkOut <= v) setCheckOut(addDays(v, 1))
                setRoomId('')
              }} />
            </Field>
            <Field label={t(lang, 'checkOut')}>
              <input className="input" type="date" value={checkOut} min={addDays(checkIn, 1)} onChange={(e) => { setCheckOut(e.target.value); setRoomId('') }} />
            </Field>
            <Field label={t(lang, 'adults')}>
              <input className="input" type="number" min="1" value={adults} onChange={(e) => setAdults(e.target.value)} />
            </Field>
            <Field label={t(lang, 'children')}>
              <input className="input" type="number" min="0" value={children} onChange={(e) => setChildren(e.target.value)} />
            </Field>
            <div className="folio-box" style={{ gridColumn: '1 / -1' }}>
              <div className="folio-line">
                <span>{t(lang, 'totalPersons')}</span>
                <b className="num">{(Number(adults) || 0) + (Number(children) || 0)}</b>
              </div>
            </div>
            <Field label={t(lang, 'lastName')}>
              <input className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </Field>
            <Field label={t(lang, 'firstName')}>
              <input className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </Field>
            <Field label={t(lang, 'phone')}>
              <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label={t(lang, 'email')}>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nom@exemple.com" />
            </Field>
          </div>
          <div className="card-b">
            <div className="tiny muted" style={{ marginBottom: 8 }}>{n} {t(lang, 'nights')} · {free.length} {t(lang, 'planFreeList')}</div>
            {free.length === 0 && <p className="tiny" style={{ color: 'var(--bad)' }}>{t(lang, 'bookNoRoom')}</p>}
            <div className="book-rooms">
              {free.map((r) => {
                const type = state.roomTypes.find((x) => x.id === r.typeId)
                const p = suggestedRate(type, adults, r)
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`book-room ${picked?.id === r.id ? 'on' : ''}`}
                    onClick={() => setRoomId(r.id)}
                  >
                    <b>{r.number}</b>
                    <span>{roomTypeName(type, lang)}</span>
                    <span className="num">{money(p, lang)}</span>
                  </button>
                )
              })}
            </div>
            {picked && (
              <p style={{ marginTop: 10 }}>
                {t(lang, 'totalTtc')} : <b className="num">{money(rate * n, lang)}</b>
              </p>
            )}
            {err && <p className="tiny" style={{ color: 'var(--bad)', marginTop: 8 }}>{err}</p>}
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn gold" type="button" onClick={send}>{t(lang, 'bookSend')}</button>
              <button className="btn ghost" type="button" onClick={whatsapp}>{t(lang, 'bookWhatsapp')}</button>
            </div>
            <p className="tiny muted" style={{ marginTop: 10 }}>{t(lang, 'bookHint')}</p>
          </div>
        </div>
      )}
    </div>
  )
}
