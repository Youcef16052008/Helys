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
import { computeSatimDeposit, sanitizeSatimConfig } from '../phase3Commercial.js'
import { printSatimReceipt } from '../reports.js'

export default function Book() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const hotel = state.settings || {}
  const satim = sanitizeSatimConfig(hotel.satim)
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
  const [payWithSatim, setPayWithSatim] = useState(false)
  const [cardNetwork, setCardNetwork] = useState('CIB')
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
  const stayTotal = rate * n
  const depositAmount = satim.enabled ? computeSatimDeposit(stayTotal, satim.depositPct) : 0

  const createdOrder = done?.satimOrderId
    ? (state.satimOrders || []).find((o) => o.id === done.satimOrderId) || null
    : null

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
    let satimOrderId = ''
    if (satim.enabled && payWithSatim && depositAmount > 0) {
      satimOrderId = api.createSatimOrder({
        resId: res.id,
        guestName: `${lastName.trim()} ${firstName.trim()}`.trim(),
        roomNumber: picked.number,
        amountDzd: depositAmount,
        cardNetwork,
        note: 'Réservation directe Web',
      })
    }
    setDone({ room: picked.number, checkIn, checkOut, n, satimOrderId, depositAmount })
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
    window.open(url, '_blank', 'noopener,noreferrer')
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
          <div className="card-b fields">
            <h2>{t(lang, 'bookThanks')}</h2>
            <p>{t(lang, 'bookThanksHint')}</p>
            <p style={{ marginTop: 4 }}>
              {t(lang, 'roomNo', { n: done.room })} · {formatDate(done.checkIn, lang)} → {formatDate(done.checkOut, lang)} · {done.n} {t(lang, 'nights')}
            </p>
            {createdOrder && (
              <div className="folio-box" style={{ marginTop: 10 }}>
                <div className="folio-line">
                  <span>{lang === 'ar' ? 'طلب الدفع الإلكتروني SATIM' : 'Ordre SATIM (CIB / Edahabia)'}</span>
                  <b>{createdOrder.orderNumber}</b>
                </div>
                <div className="folio-line">
                  <span>{lang === 'ar' ? 'المبلغ المطلوب' : 'Acompte en ligne'}</span>
                  <b className="num">{money(createdOrder.amountDzd, lang)} · {createdOrder.cardNetwork}</b>
                </div>
                <div className="folio-line">
                  <span>{t(lang, 'status')}</span>
                  <span className={`pill ${createdOrder.status === 'paid' ? 'good' : 'warn'}`}>
                    {createdOrder.status === 'paid'
                      ? (lang === 'ar' ? 'مدفوع ومؤكد' : lang === 'en' ? 'Paid & Confirmed' : 'Payé & Confirmé')
                      : (lang === 'ar' ? 'قيد الانتظار' : lang === 'en' ? 'Pending payment' : 'En attente de paiement')}
                  </span>
                </div>
                <div className="row" style={{ marginTop: 10, flexWrap: 'wrap', gap: 8 }}>
                  {createdOrder.status === 'pending' && createdOrder.mode === 'sandbox' && (
                    <button
                      type="button"
                      className="btn gold sm"
                      onClick={() => api.settleSatimOrder(createdOrder.id, { status: 'paid' })}
                    >
                      {lang === 'ar'
                        ? 'محاكاة نجاح الدفع SATIM (Sandbox)'
                        : lang === 'en'
                          ? 'Simulate SATIM Approved Payment (Sandbox)'
                          : 'Simuler paiement SATIM accepté (Sandbox)'}
                    </button>
                  )}
                  {createdOrder.status === 'paid' && (
                    <button
                      type="button"
                      className="btn gold sm"
                      onClick={() => printSatimReceipt(state, createdOrder, lang)}
                    >
                      {lang === 'ar' ? 'طباعة وصل SATIM' : lang === 'en' ? 'Print SATIM Receipt' : 'Imprimer le reçu SATIM'}
                    </button>
                  )}
                </div>
              </div>
            )}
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
            <div className="book-rooms" style={{ maxHeight: 240, overflowY: 'auto', paddingRight: 4 }}>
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
              <div className="folio-box" style={{ marginTop: 12 }}>
                <div className="folio-line">
                  <span>{t(lang, 'totalTtc')}</span>
                  <b className="num">{money(stayTotal, lang)}</b>
                </div>
                {satim.enabled && depositAmount > 0 && (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={payWithSatim}
                        onChange={(e) => setPayWithSatim(e.target.checked)}
                      />
                      <span>
                        {lang === 'ar'
                          ? `دفع العربون عبر الإنترنت SATIM (${satim.depositPct}%) : ${money(depositAmount, lang)}`
                          : lang === 'en'
                            ? `Pay online deposit via SATIM CIB / Edahabia (${satim.depositPct}%): ${money(depositAmount, lang)}`
                            : `Régler l’acompte en ligne par carte CIB / Edahabia — SATIM (${satim.depositPct}%) : ${money(depositAmount, lang)}`}
                      </span>
                    </label>
                    {payWithSatim && (
                      <div className="row" style={{ marginTop: 8, gap: 8 }}>
                        <button
                          type="button"
                          className={`btn sm ${cardNetwork === 'CIB' ? 'gold' : 'ghost'}`}
                          onClick={() => setCardNetwork('CIB')}
                        >
                          Carte CIB
                        </button>
                        <button
                          type="button"
                          className={`btn sm ${cardNetwork === 'EDAHABIA' ? 'gold' : 'ghost'}`}
                          onClick={() => setCardNetwork('EDAHABIA')}
                        >
                          Carte Edahabia
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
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
