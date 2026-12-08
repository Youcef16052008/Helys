import { useMemo, useState } from 'react'
import { t } from './i18n.js'
import { Icon } from './icons.jsx'
import { Field, Modal, StatusPill } from './ui.jsx'
import { useStore } from './store.jsx'
import { can } from './roles.js'
import PoliceFormModal from './PoliceFormModal.jsx'
import {
  addDays,
  amountForNights,
  billedParty,
  formatDate,
  guestName,
  occupantComplete,
  stayOccupants,
  downloadText,
  invoiceNumber,
  receiptNumber,
  isRoomFree,
  money,
  nights,
  paidByText,
  collectAmount,
  stampDutyText,
  roomBeds,
  roomTypeName,
  suggestedRate,
  todayISO,
  quoteStay,
} from './utils.js'
import { invoiceDoc, printInvoice, printProforma, printReceipt, receiptDoc } from './reports.js'
import { openMail } from './mail.js'

const MEALS = ['ro', 'bb', 'hb', 'fb']
const SOURCES = ['walkin', 'phone', 'booking', 'web', 'agency', 'other']
const STATUSES = ['option', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show']
const PAYS = ['cash', 'card', 'other', 'transfer', 'cheque']

const MEAL_KEY = { ro: 'mealRo', bb: 'mealBb', hb: 'mealHb', fb: 'mealFb' }
const SRC_KEY = { walkin: 'srcWalkin', phone: 'srcPhone', booking: 'srcBooking', web: 'srcWeb', agency: 'srcAgency', other: 'srcOther' }
const PAY_KEY = { cash: 'payCash', card: 'payCard', transfer: 'payTransfer', cheque: 'payCheque', other: 'payOther' }

export function CheckInPay({ res, time, lang, onConfirm, onCancel }) {
  const api = useStore()
  const fo = api.folioOf(res)
  const [kind, setKind] = useState('none')
  const [nPay, setNPay] = useState(1)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const maxN = Math.max(1, fo.nightsDue || fo.n || 1)
  const oneAmt = amountForNights(res, 1)
  const nAmt = amountForNights(res, Math.min(nPay, maxN))
  const fullAmt = collectAmount(fo, method)

  function confirm() {
    let pay = null
    if (kind === 'one' && oneAmt > 0) pay = { amount: oneAmt, nights: 1, method, cover: 'nights' }
    else if (kind === 'nights' && nAmt > 0) pay = { amount: nAmt, nights: Math.min(nPay, maxN), method, cover: 'nights' }
    else if (kind === 'full' && fullAmt > 0) pay = { amount: fullAmt, nights: fo.nightsDue || fo.n, method, cover: 'stay' }
    else if (kind === 'amount') {
      const v = Number(amount)
      if (!v) {
        onConfirm(null)
        return
      }
      pay = { amount: v, nights: 0, method, cover: 'deposit' }
    }
    onConfirm(pay)
  }

  return (
    <Modal title={t(lang, 'checkInPayTitle')} onClose={onCancel} footer={(
      <>
        <button className="btn ghost" onClick={onCancel}>{t(lang, 'close')}</button>
        <button className="btn good" onClick={confirm}>{t(lang, 'confirmArrival')}</button>
      </>
    )}
    >
      <p className="tiny muted">{t(lang, 'checkInNotPay')}{time ? ` · ${time}` : ''}</p>
      <div className="folio-box" style={{ marginTop: 10 }}>
        <div className="folio-line"><span>{t(lang, 'nightsPlanned')}</span><b className="num">{fo.n}</b></div>
        <div className="folio-line"><span>{t(lang, 'stayTotal')}</span><span className="num">{money(fo.gross, lang)}</span></div>
        <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(fo.paid, lang)}</span></div>
        <div className="folio-line"><span>{t(lang, 'nightsPaid')}</span><span className="num">{fo.nightsPaid} / {fo.n}</span></div>
        {fo.stamp > 0 && <div className="folio-line"><span>{stampDutyText(fo, t, lang)}</span><span className="num">{money(fo.stamp, lang)}</span></div>}
        <div className={`folio-line ${fo.due > 0 ? 'due' : 'ok'}`}><span>{t(lang, 'restDue')}</span><b className="num">{money(Math.max(0, fo.due), lang)}</b></div>
        {fo.stampEnabled && method === 'cash' && fo.stamp === 0 && (
          <div className="tiny muted" style={{ marginTop: 6 }}>{t(lang, 'stampDutyCashNote', { a: money(fo.stampIfCash, lang) })}</div>
        )}
      </div>
      <div className="fields" style={{ marginTop: 12 }}>
        <label className="check-row"><input type="radio" name="cipay" checked={kind === 'none'} onChange={() => setKind('none')} /> {t(lang, 'payNone')}</label>
        <label className="check-row"><input type="radio" name="cipay" checked={kind === 'one'} onChange={() => setKind('one')} /> {t(lang, 'payOneNight')} · {money(oneAmt, lang)}</label>
        <label className="check-row">
          <input type="radio" name="cipay" checked={kind === 'nights'} onChange={() => setKind('nights')} /> {t(lang, 'payNNights')}
          {kind === 'nights' && (
            <input className="input" type="number" min="1" max={maxN} value={nPay} onChange={(e) => setNPay(e.target.value)} style={{ width: 70, marginInlineStart: 8 }} />
          )}
          {kind === 'nights' && <span className="num" style={{ marginInlineStart: 8 }}>{money(nAmt, lang)}</span>}
        </label>
        <label className="check-row"><input type="radio" name="cipay" checked={kind === 'full'} onChange={() => setKind('full')} /> {t(lang, 'payFullStay')} · {money(fullAmt, lang)}</label>
        <label className="check-row">
          <input type="radio" name="cipay" checked={kind === 'amount'} onChange={() => setKind('amount')} /> {t(lang, 'payDeposit')}
          {kind === 'amount' && (
            <input className="input" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 120, marginInlineStart: 8 }} />
          )}
        </label>
        {kind !== 'none' && (
          <Field label={t(lang, 'method')}>
            <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYS.map((p) => <option key={p} value={p}>{t(lang, PAY_KEY[p])}</option>)}
            </select>
          </Field>
        )}
      </div>
    </Modal>
  )
}

export function ReservationModal({ initial, onClose }) {
  const api = useStore()
  const { state, mealRates } = api
  const lang = state.lang
  const today = state.today
  const editing = Boolean(initial?.id && state.reservations.some((r) => r.id === initial.id))

  const canStay = can(state.user?.role, 'editStay')
  const canCIO = can(state.user?.role, 'checkInOut')
  const [tab, setTab] = useState(canStay ? 'stay' : 'bill')
  const [guestId, setGuestId] = useState(initial?.guestId || '')
  const [creatingGuest, setCreatingGuest] = useState(!initial?.guestId)
  const [gFirst, setGFirst] = useState('')
  const [gLast, setGLast] = useState('')
  const [gPhone, setGPhone] = useState('')
  const [gEmail, setGEmail] = useState('')
  const [rateTouched, setRateTouched] = useState(Boolean(initial?.id))
  const [q, setQ] = useState('')
  const [checkIn, setCheckIn] = useState(initial?.checkIn || today)
  const [checkOut, setCheckOut] = useState(initial?.checkOut || addDays(today, 1))
  const [checkInTime, setCheckInTime] = useState(initial?.checkInTime || state.settings?.checkInTime || '14:00')
  const [ciPay, setCiPay] = useState(null)
  const [typeId, setTypeId] = useState(() => {
    const rm = api.roomById(initial?.roomId)
    return rm?.typeId || 'std'
  })
  const [roomId, setRoomId] = useState(initial?.roomId || '')
  const [adults, setAdults] = useState(initial?.adults || 2)
  const [children, setChildren] = useState(initial?.children || 0)
  const [rate, setRate] = useState(initial?.rate || api.typeById('std')?.baseRate || 8500)
  const [mealPlan, setMealPlan] = useState(initial?.mealPlan || 'bb')
  const [source, setSource] = useState(initial?.source || 'phone')
  const [status, setStatus] = useState(initial?.status || 'confirmed')
  const [notes, setNotes] = useState(initial?.notes || '')
  const [wakeUp, setWakeUp] = useState(initial?.wakeUp || '')
  const [requests, setRequests] = useState(initial?.requests || '')
  const [moveTo, setMoveTo] = useState('')
  const [noVat, setNoVat] = useState(Boolean(initial?.noVat))
  const [noStayTax, setNoStayTax] = useState(Boolean(initial?.noStayTax))
  const [groupId, setGroupId] = useState(initial?.groupId || '')
  const [earlyCheckIn, setEarlyCheckIn] = useState(Boolean(initial?.earlyCheckIn))
  const [lateCheckOut, setLateCheckOut] = useState(Boolean(initial?.lateCheckOut))
  const [policeOpen, setPoliceOpen] = useState(false)
  const [discPct, setDiscPct] = useState(initial?.discountPercent || 0)
  const [discAmt, setDiscAmt] = useState(initial?.discountAmount || 0)
  const [discReason, setDiscReason] = useState(initial?.discountReason || '')
  const [error, setError] = useState('')
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('cash')
  const [chargeId, setChargeId] = useState(state.services[0]?.id || '')
  const [chargeQty, setChargeQty] = useState(1)
  const [printMode, setPrintMode] = useState(null)

  const guest = api.guestById(guestId)
  const liveRes = editing ? api.resById(initial.id) : null
  const resForFolio = liveRes
    ? { ...liveRes, checkIn, checkOut, rate, adults, mealPlan, noVat, noStayTax, earlyCheckIn, lateCheckOut, groupId, discountPercent: discPct, discountAmount: discAmt, discountReason: discReason }
    : { checkIn, checkOut, rate, adults, mealPlan, charges: [], payments: [], noVat, noStayTax, earlyCheckIn, lateCheckOut, groupId, discountPercent: discPct, discountAmount: discAmt, discountReason: discReason }
  const fo = api.folioOf(resForFolio)

  const available = useMemo(() => {
    return state.rooms.filter((r) => {
      if ((r.typeId === 'staff' || r.typeId === 'depot') && r.id !== roomId) return false
      if (r.condition === 'ooo' && !(editing && r.id === roomId)) return false
      if (typeId && r.typeId !== typeId && r.typeId !== 'staff') return false
      return isRoomFree(state.reservations, r.id, checkIn, checkOut, initial?.id)
    })
  }, [state.rooms, state.reservations, typeId, checkIn, checkOut, initial?.id, roomId])

  const hits = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return state.guests.slice(0, 8)
    return state.guests
      .filter((g) =>
        `${g.firstName} ${g.lastName} ${g.phone} ${g.email}`.toLowerCase().includes(s),
      )
      .slice(0, 8)
  }, [q, state.guests])

  function quoteFor(nextType, nextAdults, nextIn, nextOut, nextRoom) {
    const tp = api.typeById(nextType)
    const rm = api.roomById(nextRoom)
    return quoteStay(tp, nextAdults, rm, nextIn, nextOut, state.settings)
  }

  function applyAutoRate(nextType = typeId, nextAdults = adults, nextIn = checkIn, nextOut = checkOut, nextRoom = roomId) {
    const q = quoteFor(nextType, nextAdults, nextIn, nextOut, nextRoom)
    if (q.avg) setRate(q.avg)
    setRateTouched(false)
  }

  function applyType(id) {
    setTypeId(id)
    setRoomId('')
    if (!rateTouched) applyAutoRate(id, adults, checkIn, checkOut, '')
    else {
      const tp = api.typeById(id)
      if (tp) setRate(suggestedRate(tp, adults))
    }
  }

  const quote = quoteFor(typeId, adults, checkIn, checkOut, roomId)

  function resolveGuest() {
    if (guestId) return guestId
    if (!gLast.trim() && !gFirst.trim()) return null
    const g = api.upsertGuest({
      firstName: gFirst.trim(),
      lastName: gLast.trim(),
      phone: gPhone.trim(),
      email: gEmail.trim(),
      notes: '',
    })
    setGuestId(g.id)
    setCreatingGuest(false)
    return g.id
  }

  function save(extra = {}) {
    setError('')
    const gid = resolveGuest()
    if (!gid) {
      setError(t(lang, 'guestRequired'))
      return false
    }
    const res = {
      id: initial?.id,
      guestId: gid,
      roomId,
      checkIn,
      checkOut,
      adults: Number(adults) || 1,
      children: Number(children) || 0,
      rate: Number(rate) || 0,
      rateLocked: rateTouched,
      checkInTime,
      mealPlan,
      status: extra.status || status,
      source,
      notes,
      charges: liveRes?.charges || initial?.charges || [],
      payments: liveRes?.payments || initial?.payments || [],
      discountPercent: Math.max(0, Number(discPct) || 0),
      discountAmount: Math.max(0, Number(discAmt) || 0),
      discountReason: discReason,
      noVat,
      noStayTax,
      groupId,
      earlyCheckIn,
      lateCheckOut,
      occupants: liveRes?.occupants || initial?.occupants || [],
      wakeUp,
      requests,
      createdAt: liveRes?.createdAt || initial?.createdAt,
    }
    const result = api.saveReservation(res)
    if (!result.ok) {
      setError(t(lang, result.error))
      return false
    }
    api.toast(t(lang, 'saved'))
    return { ...res, id: result.id }
  }

  function onSave() {
    const saved = save()
    if (!saved) return
    if (!editing && (saved.status === 'checked_in' || status === 'checked_in')) {
      setCiPay(saved)
      return
    }
    onClose()
  }

  function onCheckIn() {
    if (api.roomById(roomId)?.condition === 'ooo') {
      setError(t(lang, 'roomOutOfService'))
      return
    }
    const g = guest || { lastName: gLast, firstName: gFirst }
    const people = stayOccupants({ adults, occupants: liveRes?.occupants || initial?.occupants || [] }, g)
    if (people.some((p) => !occupantComplete(p)) && !confirm(t(lang, 'policeWarn'))) return
    const saved = save({ status: 'confirmed' })
    if (!saved) return
    setCiPay(saved)
  }

  function finishCheckIn(pay) {
    const id = ciPay?.id || liveRes?.id || initial?.id
    if (!id) return
    const result = api.checkIn(id, { time: checkInTime })
    if (!result?.ok) {
      setCiPay(null)
      setError(t(lang, result?.error || 'roomOutOfService'))
      return
    }
    if (pay?.amount) api.addPayment(id, pay)
    api.toast(t(lang, 'checkedInOk'))
    setCiPay(null)
    onClose()
  }

  function onCheckOut() {
    if (!liveRes) return
    const f = api.folioOf(liveRes)
    if (f.due > 0 && !confirm(t(lang, 'settleWarn'))) return
    api.checkOut(liveRes.id)
    api.toast(t(lang, 'checkedOutOk'))
    onClose()
  }

  if (ciPay) {
    const stay = api.resById(ciPay.id) || ciPay
    return (
      <CheckInPay
        res={stay}
        time={checkInTime}
        lang={lang}
        onCancel={() => setCiPay(null)}
        onConfirm={finishCheckIn}
      />
    )
  }

  if (policeOpen && liveRes) {
    return <PoliceFormModal res={liveRes} onClose={() => setPoliceOpen(false)} />
  }

  if (printMode === 'invoice' && liveRes) {
    return (
      <InvoiceSheet
        res={liveRes}
        onClose={() => setPrintMode(null)}
      />
    )
  }
  if (printMode === 'receipt' && liveRes) {
    return (
      <ReceiptSheet
        res={liveRes}
        onClose={() => setPrintMode(null)}
      />
    )
  }

  return (
    <Modal
      wide
      title={editing ? t(lang, 'reservation') + (liveRes ? ` · ${liveRes.id}` : '') : t(lang, 'newReservation')}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>{t(lang, 'close')}</button>
          {canCIO && editing && liveRes?.status === 'confirmed' && liveRes.checkIn <= today && (
            <button className="btn good" onClick={onCheckIn}>
              <Icon name="door" size={16} /> {t(lang, 'doCheckIn')}
            </button>
          )}
          {canCIO && editing && liveRes?.status === 'checked_in' && (
            <button className="btn info" onClick={onCheckOut}>
              <Icon name="check" size={16} /> {t(lang, 'doCheckOut')}
            </button>
          )}
          {canStay && editing && liveRes && (
            <button className="btn ghost" onClick={() => setPoliceOpen(true)}>
              {t(lang, 'policeForm')}
            </button>
          )}
          <button
            className="btn ghost"
            onClick={() => {
              const draft = liveRes || {
                checkIn,
                checkOut,
                adults,
                children,
                roomId,
                occupants: initial?.occupants || [],
                rate,
                mealPlan,
                guestId,
                discountPercent: Number(discPct) || 0,
                discountAmount: Number(discAmt) || 0,
                discountReason: discReason,
              }
              printProforma(state, draft, t, lang)
            }}
          >
            <Icon name="print" size={16} /> {t(lang, 'printProforma')}
          </button>
          {editing && liveRes && (
            <>
              <button className="btn ghost" onClick={() => setPrintMode('receipt')}>
                <Icon name="print" size={16} /> {t(lang, 'receipt')}
              </button>
              <button className="btn ghost" onClick={() => setPrintMode('invoice')}>
                <Icon name="print" size={16} /> {t(lang, 'invoice')}
              </button>
            </>
          )}
          {canStay && editing && liveRes && ['option', 'confirmed'].includes(liveRes.status) && (
            <>
              <button className="btn ghost" onClick={() => {
                if (!confirm(t(lang, 'confirmCancel'))) return
                api.setResStatus(liveRes.id, 'cancelled')
                api.toast(t(lang, 'cancelledOk'))
                onClose()
              }}>{t(lang, 'cancelRes')}</button>
              <button className="btn ghost" onClick={() => {
                if (!confirm(t(lang, 'confirmNoShow'))) return
                api.setResStatus(liveRes.id, 'no_show')
                api.toast(t(lang, 'noShowOk'))
                onClose()
              }}>{t(lang, 'markNoShow')}</button>
            </>
          )}
          {canStay && (
            <button className="btn gold" onClick={onSave}>
              <Icon name="check" size={16} /> {t(lang, 'save')}
            </button>
          )}
        </>
      }
    >
      {editing && canStay && (
        <div className="tabs no-print" style={{ marginBottom: 14 }}>
          <button className={tab === 'stay' ? 'on' : ''} onClick={() => setTab('stay')}>{t(lang, 'stayInfo')}</button>
          <button className={tab === 'bill' ? 'on' : ''} onClick={() => setTab('bill')}>{t(lang, 'folio')}</button>
        </div>
      )}

      {error && (
        <div className="alert-row" style={{ color: 'var(--bad)', marginTop: 0 }}>
          <Icon name="alert" size={16} /> {error}
        </div>
      )}

      {tab === 'stay' && (
        <div className="fields">
          <div className="fields two">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <b>{t(lang, 'guest')}</b>
                <button className="btn sm ghost" onClick={() => { setCreatingGuest((v) => !v); setGuestId('') }}>
                  {creatingGuest ? t(lang, 'pickGuest') : t(lang, 'newGuest')}
                </button>
              </div>
              {creatingGuest ? (
                <div className="fields two">
                  <Field label={t(lang, 'lastName')}>
                    <input className="input" value={gLast} onChange={(e) => setGLast(e.target.value)} placeholder={t(lang, 'namePh')} />
                  </Field>
                  <Field label={t(lang, 'firstName')}>
                    <input className="input" value={gFirst} onChange={(e) => setGFirst(e.target.value)} placeholder={t(lang, 'firstPh')} />
                  </Field>
                  <Field label={t(lang, 'phone')}>
                    <input className="input" type="tel" value={gPhone} onChange={(e) => setGPhone(e.target.value)} placeholder={t(lang, 'phonePh')} />
                  </Field>
                  <Field label={t(lang, 'email')}>
                    <input className="input" type="email" value={gEmail} onChange={(e) => setGEmail(e.target.value)} placeholder="nom@exemple.com" />
                  </Field>
                </div>
              ) : (
                <div className="typeahead">
                  <input
                    className="input"
                    value={guest ? guestName(guest) : q}
                    onChange={(e) => { setGuestId(''); setQ(e.target.value) }}
                    placeholder={t(lang, 'typeToSearch')}
                  />
                  {!guestId && (
                    <div className="drop">
                      {hits.map((g) => (
                        <button key={g.id} onClick={() => { setGuestId(g.id); setQ('') }}>
                          <div className="guest-search-hit">
                          <span><b>{guestName(g)}</b>{g.phone ? ` · ${g.phone}` : ''}</span>
                          <span className="muted">{g.email}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {guest && (
                    <div className="tiny muted" style={{ marginTop: 6 }}>
                      {guest.phone || ''}{guest.phone && guest.email ? ' · ' : ''}{guest.email || ''}
                      {(() => {
                        const past = state.reservations.filter((r) => r.guestId === guest.id && r.id !== initial?.id && r.status !== 'cancelled')
                          .sort((a, b) => (b.checkIn || '').localeCompare(a.checkIn || ''))
                        if (!past.length) return null
                        const last = api.roomById(past[0].roomId)
                        return ` · ${t(lang, 'guestHistoryHint', { n: past.length, r: last?.number || '—' })}`
                      })()}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="folio-box">
              <div className="folio-line"><span>{t(lang, 'nightsPlanned')}</span><b className="num">{fo.n}</b></div>
              <div className="folio-line"><span>{t(lang, 'stayTotal')}</span><span className="num">{money(fo.gross, lang)}</span></div>
              <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(fo.paid, lang)}</span></div>
              <div className="folio-line"><span>{t(lang, 'nightsPaid')}</span><span className="num">{fo.nightsPaid} / {fo.n}</span></div>
              <div className="folio-line"><span>{t(lang, 'nightsUnpaid')}</span><span className="num">{fo.nightsDue}</span></div>
              <div className={`folio-line ${fo.due > 0 ? 'due' : 'ok'}`}>
                <span>{t(lang, 'restDue')}</span><b className="num">{money(Math.max(0, fo.due), lang)}</b>
              </div>
              <div className="tiny muted" style={{ marginTop: 8 }}>{t(lang, 'checkInNotPay')}</div>
              {fo.meal > 0 && <div className="folio-line"><span>{t(lang, 'meals')}</span><span className="num">{money(fo.meal, lang)}</span></div>}
              {fo.extras > 0 && <div className="folio-line"><span>{t(lang, 'extras')}</span><span className="num">{money(fo.extras, lang)}</span></div>}
              {fo.discount > 0 && <div className="folio-line ok"><span>{t(lang, 'discount')}{discReason ? ` · ${discReason}` : ''}</span><span className="num">− {money(fo.discount, lang)}</span></div>}
              <div className="tiny muted" style={{ marginTop: 6 }}>{t(lang, 'bbIncl')}</div>
            </div>
          </div>

          <div className="fields four">
            <Field label={t(lang, 'checkIn')}>
              <input className="input" type="date" value={checkIn} onChange={(e) => {
                const v = e.target.value
                const n = nights(checkIn, checkOut)
                const out = addDays(v, n)
                setCheckIn(v)
                setCheckOut(out)
                if (!rateTouched) applyAutoRate(typeId, adults, v, out, roomId)
              }} />
            </Field>
            <Field label={t(lang, 'arrivalTime')}>
              <input className="input" type="time" value={checkInTime} onChange={(e) => setCheckInTime(e.target.value)} />
            </Field>
            <Field label={t(lang, 'nightsField')}>
              <input className="input" type="number" min="1" value={nights(checkIn, checkOut)} onChange={(e) => {
                const n = Math.max(1, Number(e.target.value) || 1)
                const out = addDays(checkIn, n)
                setCheckOut(out)
                if (!rateTouched) applyAutoRate(typeId, adults, checkIn, out, roomId)
              }} />
            </Field>
            <Field label={t(lang, 'checkOut')}>
              <input className="input" type="date" value={checkOut} onChange={(e) => {
                const v = e.target.value
                setCheckOut(v)
                if (!rateTouched) applyAutoRate(typeId, adults, checkIn, v, roomId)
              }} />
            </Field>
            <Field label={t(lang, 'adults')}>
              <input className="input" type="number" min="1" max="6" value={adults} onChange={(e) => {
                const v = e.target.value
                setAdults(v)
                if (!rateTouched) applyAutoRate(typeId, v, checkIn, checkOut, roomId)
                else {
                  const tp = api.typeById(typeId)
                  const rm = api.roomById(roomId)
                  if (tp) setRate(suggestedRate(tp, v, rm))
                }
              }} />
            </Field>
            <Field label={t(lang, 'children')}>
              <input className="input" type="number" min="0" value={children} onChange={(e) => setChildren(e.target.value)} />
            </Field>
            <div className="folio-box" style={{ alignSelf: 'end' }}>
              <div className="folio-line"><span>{t(lang, 'totalPersons')}</span><b className="num">{(Number(adults) || 0) + (Number(children) || 0)}</b></div>
            </div>
          </div>


          <div className="fields four">
            <Field label={t(lang, 'roomType')}>
              <select className="select" value={typeId} onChange={(e) => applyType(e.target.value)}>
                {state.roomTypes.map((tp) => (
                  <option key={tp.id} value={tp.id}>{roomTypeName(tp, lang)}</option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, 'room')}>
              <select className="select" value={roomId} onChange={(e) => {
                  const id = e.target.value
                  setRoomId(id)
                  const rm = api.roomById(id)
                  if (rm) {
                    setTypeId(rm.typeId)
                    if (!rateTouched) applyAutoRate(rm.typeId, adults, checkIn, checkOut, id)
                    else {
                      const tp = api.typeById(rm.typeId)
                      if (tp) setRate(suggestedRate(tp, adults, rm))
                    }
                  }
                }}>
                <option value="">{t(lang, 'select')}</option>
                {available.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.number}{roomBeds(r, lang) ? ` · ${roomBeds(r, lang)}` : ''} · {r.capacity || 2} {t(lang, 'pers')}
                  </option>
                ))}
                {editing && roomId && !available.some((r) => r.id === roomId) && (
                  <option value={roomId}>{api.roomById(roomId)?.number}</option>
                )}
              </select>
            </Field>
            <Field label={t(lang, 'rate')}>
              <input className="input" type="number" value={rate} onChange={(e) => { setRateTouched(true); setRate(e.target.value) }} />
            </Field>
            <Field label={t(lang, 'mealPlan')}>
              <select className="select" value={mealPlan} onChange={(e) => setMealPlan(e.target.value)}>
                {MEALS.map((m) => <option key={m} value={m}>{t(lang, MEAL_KEY[m])}</option>)}
              </select>
            </Field>
          </div>
          {editing && liveRes && canStay && (
            <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <Field label={t(lang, 'moveTo')}>
                <select className="select" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} style={{ minWidth: 140 }}>
                  <option value="">{t(lang, 'select')}</option>
                  {available.filter((r) => r.id !== roomId).map((r) => (
                    <option key={r.id} value={r.id}>{r.number}</option>
                  ))}
                </select>
              </Field>
              <button
                type="button"
                className="btn sm ghost"
                disabled={!moveTo}
                onClick={() => {
                  if (!moveTo) return
                  if (api.roomById(moveTo)?.condition === 'ooo') {
                    api.toast(t(lang, 'roomOutOfService'))
                    return
                  }
                  if (!isRoomFree(state.reservations, moveTo, checkIn, checkOut, liveRes.id)) {
                    api.toast(t(lang, 'roomTaken'))
                    return
                  }
                  const rm = api.roomById(moveTo)
                  const tp = api.typeById(rm?.typeId)
                  const nextRate = !rateTouched && tp ? suggestedRate(tp, adults, rm) : Number(rate)
                  api.moveRoom(liveRes.id, moveTo, nextRate)
                  setRoomId(moveTo)
                  if (rm) setTypeId(rm.typeId)
                  if (!rateTouched && nextRate) setRate(nextRate)
                  setMoveTo('')
                  api.toast(t(lang, 'movedOk'))
                }}
              >
                {t(lang, 'moveRoom')}
              </button>
              <button
                type="button"
                className="btn sm gold"
                onClick={() => {
                  const nextOut = addDays(checkOut, 1)
                  if (api.roomById(roomId)?.condition === 'ooo') {
                    api.toast(t(lang, 'roomOutOfService'))
                    return
                  }
                  if (!isRoomFree(state.reservations, roomId, checkIn, nextOut, liveRes.id)) {
                    api.toast(t(lang, 'roomTaken'))
                    return
                  }
                  setCheckOut(nextOut)
                  api.patchRes(liveRes.id, { checkOut: nextOut })
                  api.toast(t(lang, 'extendOk', { n: nights(checkIn, nextOut), p: money(Number(rate) || 0, lang) }))
                }}
              >
                {t(lang, 'extendNight')} · {money(Number(rate) || 0, lang)}
              </button>
            </div>
          )}
          <div className="fields three" style={{ marginTop: 10 }}>
            <Field label={t(lang, 'discountPct')}>
              <input className="input" type="number" min="0" max="100" value={discPct} onChange={(e) => setDiscPct(e.target.value)} />
            </Field>
            <Field label={t(lang, 'discountAmt')}>
              <input className="input" type="number" min="0" value={discAmt} onChange={(e) => setDiscAmt(e.target.value)} />
            </Field>
            <Field label={t(lang, 'discountReason')}>
              <input className="input" value={discReason} onChange={(e) => setDiscReason(e.target.value)} placeholder={t(lang, 'discountReasonPh')} />
            </Field>
          </div>
          <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            {[5, 10, 15, 20].map((n) => (
              <button
                key={n}
                type="button"
                className={`btn sm ${Number(discPct) === n && !Number(discAmt) ? 'gold' : 'ghost'}`}
                onClick={() => { setDiscPct(n); setDiscAmt(0); setDiscReason(`${n} %`) }}
              >
                − {n} %
              </button>
            ))}
            {(state.settings.remises || []).filter((r) => r.nameFr || r.nameAr || r.percent || r.amount).map((r) => {
              const label = lang === 'ar' ? (r.nameAr || r.nameFr) : (r.nameFr || r.nameAr)
              return (
                <button
                  key={r.id}
                  type="button"
                  className="btn sm ghost"
                  onClick={() => {
                    setDiscPct(r.percent || 0)
                    setDiscAmt(r.amount || 0)
                    setDiscReason(label)
                  }}
                >
                  {label || t(lang, 'discount')}{r.percent ? ` − ${r.percent} %` : ''}{r.amount ? ` − ${r.amount} DA` : ''}
                </button>
              )
            })}
          </div>
          <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            <label className="check-row">
              <input
                type="checkbox"
                checked={!noVat && state.settings.taxEnabled !== false}
                disabled={state.settings.taxEnabled === false}
                onChange={(e) => {
                  const v = !e.target.checked
                  setNoVat(v)
                  if (liveRes) api.patchRes(liveRes.id, { noVat: v })
                }}
              />
              {t(lang, 'applyVat')}{state.settings.taxEnabled !== false ? ` (${state.settings.taxRate || 0} %)` : ''}
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={!noStayTax && state.settings.stayTaxEnabled !== false}
                disabled={state.settings.stayTaxEnabled === false}
                onChange={(e) => {
                  const v = !e.target.checked
                  setNoStayTax(v)
                  if (liveRes) api.patchRes(liveRes.id, { noStayTax: v })
                }}
              />
              {t(lang, 'applyStayTax')}
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={earlyCheckIn}
                onChange={(e) => {
                  setEarlyCheckIn(e.target.checked)
                  if (liveRes) api.patchRes(liveRes.id, { earlyCheckIn: e.target.checked })
                }}
              />
              {t(lang, 'earlyCheckIn')}
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={lateCheckOut}
                onChange={(e) => {
                  setLateCheckOut(e.target.checked)
                  if (liveRes) api.patchRes(liveRes.id, { lateCheckOut: e.target.checked })
                }}
              />
              {t(lang, 'lateCheckOut')}
            </label>
          </div>
          <div className="row" style={{ marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="tiny muted">
              {t(lang, 'autoRateHint', { n: quote.n, w: quote.weekendN, p: money(quote.avg, lang) })}
              {quote.seasonN ? ` · ${t(lang, 'seasonRate')}` : ''}
            </span>
            <button type="button" className="btn sm ghost" onClick={() => applyAutoRate()}>{t(lang, 'applyAutoRate')}</button>
          </div>
          {editing && liveRes && (
            <Field label={t(lang, 'moveRoom')}>
              <select
                className="select"
                value=""
                onChange={(e) => {
                  const id = e.target.value
                  if (!id) return
                  const rm = api.roomById(id)
                  const tp = api.typeById(rm?.typeId)
                  const keep = confirm(t(lang, 'keepRate'))
                  const newRate = keep ? liveRes.rate : (quoteStay(tp, adults, rm, checkIn, checkOut, state.settings).avg || liveRes.rate)
                  api.moveRoom(liveRes.id, id, newRate)
                  setRoomId(id)
                  if (rm) setTypeId(rm.typeId)
                  if (!keep) setRate(newRate)
                  api.toast(t(lang, 'movedOk'))
                }}
              >
                <option value="">{t(lang, 'moveTo')}</option>
                {state.rooms.filter((r) => {
                  if (r.id === roomId) return false
                  if (r.typeId === 'staff' || r.typeId === 'depot') return false
                  if (r.condition === 'ooo') return false
                  return isRoomFree(state.reservations, r.id, checkIn, checkOut, liveRes.id)
                }).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.number} · {roomTypeName(api.typeById(r.typeId), lang)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {!available.length && (
            <div className="tiny" style={{ color: 'var(--bad)' }}>{t(lang, 'noRoomAvail')}</div>
          )}

          <div className="fields three">
            <Field label={t(lang, 'navGroups')}>
              <select className="select" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">—</option>
                {(state.groups || []).map((g) => (
                  <option key={g.id} value={g.id}>{g.name}{g.company ? ` · ${g.company}` : ''}</option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, 'source')}>
              <select className="select" value={source} onChange={(e) => setSource(e.target.value)}>
                {SOURCES.map((s) => <option key={s} value={s}>{t(lang, SRC_KEY[s])}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'status')}>
              <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
                {STATUSES.map((s) => <option key={s} value={s}>{t(lang, ST_LABEL[s])}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'nights')}>
              <input className="input" readOnly value={nights(checkIn, checkOut)} />
            </Field>
          </div>
          <div className="fields two" style={{ marginTop: 8 }}>
            <Field label={t(lang, 'wakeUp')}>
              <input className="input" type="time" value={wakeUp} onChange={(e) => setWakeUp(e.target.value)} />
            </Field>
            <Field label={t(lang, 'requests')}>
              <input className="input" value={requests} onChange={(e) => setRequests(e.target.value)} placeholder={t(lang, 'requestsPh')} />
            </Field>
          </div>
          <Field label={t(lang, 'notes')}>
            <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t(lang, 'notesPh')} />
          </Field>
        </div>
      )}

      {tab === 'bill' && liveRes && (
        <FolioEditor
          res={liveRes}
          lang={lang}
          chargeId={chargeId}
          setChargeId={setChargeId}
          chargeQty={chargeQty}
          setChargeQty={setChargeQty}
          payAmount={payAmount}
          setPayAmount={setPayAmount}
          payMethod={payMethod}
          setPayMethod={setPayMethod}
          onReceipt={() => setPrintMode('receipt')}
        />
      )}
    </Modal>
  )
}

const ST_LABEL = {
  option: 'stOption',
  confirmed: 'stConfirmed',
  checked_in: 'stCheckedIn',
  checked_out: 'stCheckedOut',
  cancelled: 'stCancelled',
  no_show: 'stNoShow',
}

function FolioEditor({ res, lang, chargeId, setChargeId, chargeQty, setChargeQty, payAmount, setPayAmount, payMethod, setPayMethod, onReceipt }) {
  const api = useStore()
  const { state } = api
  const fo = api.folioOf(res)
  const guest = api.guestById(res.guestId)
  const room = api.roomById(res.roomId)
  const [extraDesc, setExtraDesc] = useState('')
  const [extraAmt, setExtraAmt] = useState('')
  const [fbQty, setFbQty] = useState(1)
  const [payRef, setPayRef] = useState('')
  const [discPct, setDiscPct] = useState(res.discountPercent || 0)
  const [discAmt, setDiscAmt] = useState(res.discountAmount || 0)
  const [discReason, setDiscReason] = useState(res.discountReason || '')

  function svcById(id) {
    return state.services.find((s) => s.id === id)
  }
  function addToBill(desc, amount, qty, kind) {
    const a = Number(amount)
    const d = String(desc || '').trim()
    if (!d || Number.isNaN(a) || a < 0) return
    api.addCharge(res.id, { desc: d, amount: a, qty: Number(qty) || 1, kind: kind || 'fb' })
    api.toast(t(lang, 'extraOk'))
  }
  function addQuick(id) {
    const svc = svcById(id)
    if (!svc) return
    const override = Number(extraAmt)
    addToBill(
      lang === 'ar' ? svc.nameAr : svc.nameFr,
      override > 0 ? override : svc.price,
      fbQty,
      svc.group || 'fb',
    )
  }
  function addCharge() {
    const svc = state.services.find((s) => s.id === chargeId)
    if (!svc) return
    addToBill(lang === 'ar' ? svc.nameAr : svc.nameFr, svc.price, chargeQty, svc.group || 'service')
  }
  function addCustom() {
    if (!extraDesc.trim() || extraAmt === '') return
    addToBill(extraDesc.trim(), extraAmt, fbQty, 'fb')
    setExtraDesc('')
    setExtraAmt('')
  }
  function addPay(amount, method, nightsCount = 0, cover = 'deposit') {
    const v = Number(amount)
    if (!v) return
    const m = method || payMethod
    api.addPayment(res.id, { amount: v, method: m, ref: payRef.trim(), nights: Number(nightsCount) || 0, cover })
    setPayAmount('')
    if (m !== 'cheque' && m !== 'transfer') setPayRef('')
    api.toast(t(lang, 'paymentOk'))
  }
  function applyDisc() {
    api.patchRes(res.id, {
      discountPercent: Math.max(0, Number(discPct) || 0),
      discountAmount: Math.max(0, Number(discAmt) || 0),
      discountReason: discReason,
    })
    api.toast(t(lang, 'discountOk'))
  }

  return (
    <div className="split">
      <div>
        <p className="tiny muted" style={{ marginBottom: 8 }}>{t(lang, 'autoBillHint')}</p>
        <div className="card-h" style={{ paddingLeft: 0, paddingRight: 0 }}>{t(lang, 'charges')}</div>
        <table className="data">
          <thead>
            <tr>
              <th>{t(lang, 'desc')}</th>
              <th className="right">{t(lang, 'qty')}</th>
              <th className="right">{t(lang, 'amount')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t(lang, 'roomNights')} · {t(lang, 'roomNo', { n: room?.number })}</td>
              <td className="right num">{fo.n}</td>
              <td className="right num">{money(fo.room, lang)}</td>
              <td></td>
            </tr>
            {fo.meal > 0 && (
              <tr>
                <td>{t(lang, 'meals')} · {t(lang, MEAL_KEY[res.mealPlan])}</td>
                <td className="right num">{fo.n} × {res.adults}</td>
                <td className="right num">{money(fo.meal, lang)}</td>
                <td></td>
              </tr>
            )}
            {(res.charges || []).map((c) => (
              <tr key={c.id}>
                <td>
                  {c.desc}
                  <div className="tiny muted">{t(lang, c.kind === 'service' ? 'groupService' : 'groupFb')}</div>
                </td>
                <td className="right num">{c.qty}</td>
                <td className="right num">{money(c.amount * c.qty, lang)}</td>
                <td>
                  <button className="btn sm ghost" title={t(lang, 'removeLine')} onClick={() => api.removeCharge(res.id, c.id)}>
                    <Icon name="x" size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="fb-box">
          <div className="card-h" style={{ paddingLeft: 0, paddingRight: 0, border: 0 }}>{t(lang, 'fbTitle')}</div>
          <p className="tiny muted" style={{ marginBottom: 10 }}>{t(lang, 'fbHint')}</p>
          <div className="row" style={{ marginBottom: 8 }}>
            <label className="field" style={{ width: 80 }}>
              <span>{t(lang, 'qty')}</span>
              <input className="input" type="number" min="1" value={fbQty} onChange={(e) => setFbQty(e.target.value)} />
            </label>
            <label className="field" style={{ width: 130 }}>
              <span>{t(lang, 'amount')}</span>
              <input className="input" type="number" min="0" placeholder="DA" value={extraAmt} onChange={(e) => setExtraAmt(e.target.value)} />
            </label>
            <label className="field" style={{ flex: 1 }}>
              <span>{t(lang, 'extraDesc')}</span>
              <input className="input" placeholder={t(lang, 'fbOther')} value={extraDesc} onChange={(e) => setExtraDesc(e.target.value)} />
            </label>
          </div>
          <div className="row">
            <button className="btn sm gold" onClick={() => addQuick('s_bf')}>{t(lang, 'fbBreakfast')}</button>
            <button className="btn sm gold" onClick={() => addQuick('s_rest')}>{t(lang, 'fbRestaurant')}</button>
            <button className="btn sm gold" onClick={() => addQuick('s_drink')}>{t(lang, 'fbDrink')}</button>
            <button className="btn sm ghost" onClick={addCustom}>{t(lang, 'fbOther')}</button>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <select className="select" style={{ maxWidth: 240 }} value={chargeId} onChange={(e) => setChargeId(e.target.value)}>
              <optgroup label={t(lang, 'groupFb')}>
                {state.services.filter((s) => (s.group || 'service') === 'fb').map((s) => (
                  <option key={s.id} value={s.id}>{(lang === 'ar' ? s.nameAr : s.nameFr)} · {money(s.price, lang)}</option>
                ))}
              </optgroup>
              <optgroup label={t(lang, 'groupService')}>
                {state.services.filter((s) => (s.group || 'service') !== 'fb').map((s) => (
                  <option key={s.id} value={s.id}>{(lang === 'ar' ? s.nameAr : s.nameFr)} · {money(s.price, lang)}</option>
                ))}
              </optgroup>
            </select>
            <input className="input" type="number" min="1" style={{ width: 70 }} value={chargeQty} onChange={(e) => setChargeQty(e.target.value)} />
            <button className="btn sm ghost" onClick={addCharge}>{t(lang, 'addToInvoice')}</button>
          </div>
        </div>

        <div className="card-h" style={{ paddingLeft: 0, paddingRight: 0, marginTop: 16 }}>{t(lang, 'discount')}</div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="field" style={{ width: 110 }}>
            <span>{t(lang, 'discountPct')}</span>
            <input className="input" type="number" min="0" max="100" value={discPct} onChange={(e) => setDiscPct(e.target.value)} />
          </label>
          <label className="field" style={{ width: 140 }}>
            <span>{t(lang, 'discountAmt')}</span>
            <input className="input" type="number" min="0" value={discAmt} onChange={(e) => setDiscAmt(e.target.value)} />
          </label>
          <label className="field" style={{ minWidth: 160, flex: 1 }}>
            <span>{t(lang, 'discountReason')}</span>
            <input className="input" value={discReason} onChange={(e) => setDiscReason(e.target.value)} placeholder={t(lang, 'discountReasonPh')} />
          </label>
          <button className="btn sm gold" style={{ alignSelf: 'end' }} onClick={applyDisc}>{t(lang, 'applyDiscount')}</button>
        </div>
        <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
          {[5, 10, 15, 20].map((n) => (
            <button key={n} type="button" className="btn sm ghost" onClick={() => { setDiscPct(n); setDiscAmt(0); setDiscReason(`${n} %`) }}>− {n} %</button>
          ))}
          {(state.settings.remises || []).filter((r) => r.nameFr || r.nameAr).map((r) => {
            const label = lang === 'ar' ? (r.nameAr || r.nameFr) : (r.nameFr || r.nameAr)
            return (
              <button key={r.id} type="button" className="btn sm ghost" onClick={() => { setDiscPct(r.percent || 0); setDiscAmt(r.amount || 0); setDiscReason(label) }}>
                {label}{r.percent ? ` − ${r.percent} %` : ''}{r.amount ? ` − ${r.amount} DA` : ''}
              </button>
            )
          })}
        </div>

        <div className="card-h" style={{ paddingLeft: 0, paddingRight: 0, marginTop: 16 }}>{t(lang, 'taxCard')}</div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="check-row">
            <input
              type="checkbox"
              checked={!res.noVat && state.settings.taxEnabled !== false}
              disabled={state.settings.taxEnabled === false}
              onChange={(e) => api.patchRes(res.id, { noVat: !e.target.checked })}
            />
            {t(lang, 'applyVat')}{state.settings.taxEnabled !== false ? ` (${state.settings.taxRate || 0} %)` : ''}
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={!res.noStayTax && state.settings.stayTaxEnabled !== false}
              disabled={state.settings.stayTaxEnabled === false}
              onChange={(e) => api.patchRes(res.id, { noStayTax: !e.target.checked })}
            />
            {t(lang, 'applyStayTax')}
          </label>
        </div>

        <div className="card-h" style={{ paddingLeft: 0, paddingRight: 0, marginTop: 16 }}>{t(lang, 'payments')}</div>
        <table className="data">
          <thead>
            <tr>
              <th>{t(lang, 'method')}</th>
              <th>{t(lang, 'payRef')}</th>
              <th>{t(lang, 'today')}</th>
              <th className="right">{t(lang, 'amount')}</th>
              <th>{t(lang, 'nights')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {(res.payments || []).length === 0 && (
              <tr><td colSpan={6} className="muted">{t(lang, 'none')}</td></tr>
            )}
            {(res.payments || []).map((p) => (
              <tr key={p.id}>
                <td>
                  <select
                    className="select"
                    style={{ width: 150 }}
                    value={p.method || 'cash'}
                    onChange={(e) => api.patchPayment(res.id, p.id, { method: e.target.value })}
                  >
                    {PAYS.map((m) => <option key={m} value={m}>{t(lang, PAY_KEY[m])}</option>)}
                  </select>
                </td>
                <td>
                  <input
                    className="input"
                    style={{ width: 120 }}
                    value={p.ref || ''}
                    placeholder={p.method === 'cheque' || p.method === 'transfer' ? t(lang, 'payRef') : ''}
                    onChange={(e) => api.patchPayment(res.id, p.id, { ref: e.target.value })}
                  />
                </td>
                <td>{formatDate(p.date, lang, { short: true })}</td>
                <td className="right num">{money(p.amount, lang)}</td>
                <td className="num">{p.nights ? p.nights : '—'}</td>
                <td>
                  <button className="btn sm ghost" title={t(lang, 'removeLine')} onClick={() => api.removePayment(res.id, p.id)}>
                    <Icon name="x" size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 10 }}>
          <input className="input" type="number" placeholder={t(lang, 'amount')} style={{ width: 140 }} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          <select className="select" style={{ width: 160 }} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
            {PAYS.map((p) => <option key={p} value={p}>{t(lang, PAY_KEY[p])}</option>)}
          </select>
          {(payMethod === 'cheque' || payMethod === 'transfer') && (
            <input className="input" style={{ width: 140 }} placeholder={t(lang, 'payRef')} value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          )}
          <button className="btn sm gold" onClick={() => addPay(payAmount, payMethod)}>{t(lang, 'collect')}</button>
          {onReceipt && (
            <button className="btn sm ghost" onClick={onReceipt}>
              <Icon name="print" size={14} /> {t(lang, 'printReceipt')}
            </button>
          )}
        </div>
        {fo.due > 0 && (
          <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            <span className="tiny muted">{t(lang, 'payRest')}</span>
            <button className="btn sm ghost" onClick={() => addPay(amountForNights(res, 1), payMethod, 1, 'nights')}>{t(lang, 'payOneNight')} · {money(amountForNights(res, 1), lang)}</button>
            <button className="btn sm good" onClick={() => addPay(collectAmount(fo, payMethod), payMethod, fo.nightsDue, 'stay')}>{t(lang, 'payFullStay')}</button>
            <button className="btn sm info" onClick={() => addPay(collectAmount(fo, 'card'), 'card', fo.nightsDue, 'stay')}>{t(lang, 'payCard')}</button>
            <button className="btn sm ghost" onClick={() => addPay(collectAmount(fo, 'cash'), 'cash', fo.nightsDue, 'stay')}>{t(lang, 'payCash')}</button>
          </div>
        )}
      </div>
      <div>
        <div className="folio-box">
          <div className="tiny muted">{guestName(guest)}</div>
          <h3 style={{ margin: '4px 0 10px' }}>{t(lang, 'folio')}</h3>
          <div className="folio-line"><span>{t(lang, 'roomNights')} TTC</span><span className="num">{money(fo.room, lang)}</span></div>
          {fo.meal > 0 && <div className="folio-line"><span>{t(lang, 'meals')}</span><span className="num">{money(fo.meal, lang)}</span></div>}
          {fo.early > 0 && <div className="folio-line"><span>{t(lang, 'earlyCheckIn')}</span><span className="num">{money(fo.early, lang)}</span></div>}
          {fo.late > 0 && <div className="folio-line"><span>{t(lang, 'lateCheckOut')}</span><span className="num">{money(fo.late, lang)}</span></div>}
          <div className="folio-line"><span>{t(lang, 'extras')}</span><span className="num">{money(fo.extras, lang)}</span></div>
          {fo.discount > 0 && <div className="folio-line ok"><span>{t(lang, 'discount')}{res.discountReason ? ` · ${res.discountReason}` : ''}</span><span className="num">− {money(fo.discount, lang)}</span></div>}
          <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'htDont' : 'htLabel')}</span><span className="num">{money(fo.ht, lang)}</span></div>
          {fo.tva > 0 && <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: fo.taxRate })}</span><span className="num">{money(fo.tva, lang)}</span></div>}
          {fo.stay > 0 && <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'stayTaxDont' : 'stayTax')}</span><span className="num">{money(fo.stay, lang)}</span></div>}
          <div className="folio-line"><span>{t(lang, 'nightsPlanned')}</span><b className="num">{fo.n}</b></div>
          <div className="folio-line total"><span>{t(lang, 'stayTotal')}</span><span className="num">{money(fo.gross, lang)}</span></div>
          {fo.stamp > 0 && <div className="folio-line"><span>{stampDutyText(fo, t, lang)}</span><span className="num">{money(fo.stamp, lang)}</span></div>}
          {fo.stampEnabled && fo.stamp === 0 && <p className="tiny muted">{t(lang, 'stampDutyHint')}</p>}
          <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(fo.paid, lang)}</span></div>
          <div className="folio-line"><span>{t(lang, 'nightsPaid')}</span><span className="num">{fo.nightsPaid} / {fo.n}</span></div>
          <div className="folio-line"><span>{t(lang, 'nightsUnpaid')}</span><span className="num">{fo.nightsDue}</span></div>
          <div className={`folio-line ${fo.due > 0 ? 'due' : 'ok'}`}>
            <span>{t(lang, 'restDue')}</span><b className="num">{money(Math.max(0, fo.due), lang)}</b>
          </div>
          <p className="tiny muted" style={{ marginTop: 8 }}>{t(lang, 'checkInNotPay')}</p>
          <StatusPill status={res.status} lang={lang} />
        </div>
      </div>
    </div>
  )
}

function HotelDocHead({ hotel, lang, title, numberLabel, number }) {
  const name = lang === 'ar' ? (hotel.hotelNameAr || hotel.hotelNameFr) : (hotel.hotelNameFr || hotel.hotelNameAr)
  const addr = lang === 'ar' ? (hotel.addressAr || hotel.addressFr) : (hotel.addressFr || hotel.addressAr)
  return (
    <div className="inv-head">
      <div>
        {hotel.logo ? (
          <img className="doc-logo" src={hotel.logo} alt={name || ''} />
        ) : null}
        <h3>{name}</h3>
        {addr ? <div className="tiny muted">{addr}</div> : null}
        <div className="tiny muted">{[hotel.phone, hotel.email].filter(Boolean).join(' · ')}</div>
      </div>
      <div style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
        <h1>{title}</h1>
        <div><b>{numberLabel}</b> {number}</div>
        <div className="tiny">{t(lang, 'printedOn')} {formatDate(todayISO(), lang)}</div>
      </div>
    </div>
  )
}

function MailRow({ guestEmail, getDoc, lang, toast }) {
  const [to, setTo] = useState(guestEmail || '')
  const [busy, setBusy] = useState(false)
  async function send() {
    setBusy(true)
    const d = getDoc()
    const r = await openMail({
      to,
      from: d.from,
      subject: d.subject,
      html: d.html,
      filename: d.no,
    })
    setBusy(false)
    if (!r?.ok && r?.err === 'bad') toast(t(lang, 'mailNeedEmail'))
    else if (!r?.ok) toast(t(lang, 'mailFail'))
    else toast(t(lang, r.via === 'download' ? 'mailOkDownload' : 'mailOk'))
  }
  return (
    <>
      <input
        className="input"
        style={{ width: 220 }}
        placeholder={t(lang, 'email')}
        value={to}
        onChange={(e) => setTo(e.target.value)}
      />
      <button type="button" className="btn ghost" disabled={busy} onClick={send}>
        <Icon name="mail" size={16} /> {t(lang, 'sendMail')}
      </button>
    </>
  )
}

export function InvoiceSheet({ res, onClose }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const guest = api.guestById(res.guestId)
  const room = api.roomById(res.roomId)
  const tp = api.typeById(room?.typeId)
  const fo = api.folioOf(res)
  const hotel = state.settings
  const no = invoiceNumber(res, hotel)

  const lines = [
    { desc: `${t(lang, 'roomNights')} ${t(lang, 'roomNo', { n: room?.number })} · ${roomTypeName(tp, lang)}`, qty: fo.n, unit: res.rate, total: fo.room },
  ]
  if (fo.meal) {
    lines.push({
      desc: `${t(lang, 'meals')} · ${t(lang, MEAL_KEY[res.mealPlan])}`,
      qty: fo.n * (res.adults || 1),
      unit: (state.settings.mealRates || {})[res.mealPlan] || 0,
      total: fo.meal,
    })
  }
  if (fo.early) lines.push({ desc: t(lang, 'earlyCheckIn'), qty: 1, unit: fo.early, total: fo.early })
  if (fo.late) lines.push({ desc: t(lang, 'lateCheckOut'), qty: 1, unit: fo.late, total: fo.late })
  ;(res.charges || []).forEach((c) => {
    lines.push({ desc: c.desc, qty: c.qty, unit: c.amount, total: c.amount * c.qty })
  })

  function esc(s) {
    return String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  }
  function savePdf() {
    const hotelName = lang === 'ar' ? hotel.hotelNameAr : hotel.hotelNameFr
    const addr = lang === 'ar' ? hotel.addressAr : hotel.addressFr
    const dir = lang === 'ar' ? 'rtl' : 'ltr'
    const rows = lines.map((l) => `<tr><td>${esc(l.desc)}</td><td>${l.qty}</td><td>${esc(money(l.unit, lang))}</td><td>${esc(money(l.total, lang))}</td></tr>`).join('')
    const pays = (res.payments || []).map((p) => `${t(lang, PAY_KEY[p.method] || p.method)}${p.ref ? ` ${p.ref}` : ''} — ${money(p.amount, lang)}`).join('<br>')
    const stamp = paidByText(res.payments, t, lang)
    const html = `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>${esc(no)}</title>
<style>body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;padding:28px;color:#111}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border-bottom:1px solid #ddd;padding:8px;text-align:start}h1{color:#122018;letter-spacing:.08em} .tot{font-weight:700}</style></head>
<body>
${hotel.logo ? `<p><img src="${hotel.logo}" alt="${esc(hotelName)}" style="height:72px;max-width:200px;object-fit:contain"></p>` : ''}
<p><b>${esc(hotelName)}</b><br>${esc(addr)}<br>${esc(hotel.phone || '')}${hotel.email ? `<br>${esc(hotel.email)}` : ''}</p>
<h1>${esc(t(lang, 'invoiceTitle'))}</h1>
<p><b>${esc(t(lang, 'invoiceNo'))}</b> ${esc(no)}<br>${esc(guestName(guest))} · ${esc(guest?.phone || '')}<br>${esc(formatDate(res.checkIn, lang))} → ${esc(formatDate(res.checkOut, lang))} · ${esc(t(lang, 'roomNo', { n: room?.number }))}</p>
<table><thead><tr><th>${esc(t(lang, 'line'))}</th><th>${esc(t(lang, 'qty'))}</th><th>${esc(t(lang, 'unit'))}</th><th>${esc(t(lang, 'total'))}</th></tr></thead><tbody>${rows}</tbody></table>
<p>${fo.discount > 0 ? `${esc(t(lang, 'discount'))}${res.discountReason ? ` · ${esc(res.discountReason)}` : ''}: − ${esc(money(fo.discount, lang))}<br>` : ''}${esc(t(lang, fo.taxIncluded ? 'htDont' : 'htLabel'))} ${esc(money(fo.ht, lang))}<br>${fo.tva > 0 ? `${esc(t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: fo.taxRate }))} ${esc(money(fo.tva, lang))}<br>` : ''}${fo.stay > 0 ? `${esc(t(lang, fo.taxIncluded ? 'stayTaxDont' : 'stayTax'))} ${esc(money(fo.stay, lang))}<br>` : ''}<span class="tot"><b>${esc(t(lang, 'totalTtc'))} ${esc(money(fo.gross, lang))}</b></span>${fo.stamp > 0 ? `<br>${esc(stampDutyText(fo, t, lang))} ${esc(money(fo.stamp, lang))}<br><span class="tot"><b>${esc(t(lang, 'totalToPay'))} ${esc(money(fo.gross + fo.stamp, lang))}</b></span>` : fo.stampEnabled ? `<br>${esc(t(lang, 'stampDutyHint'))}` : ''}<br><b>${esc(stamp)}</b><br>${esc(t(lang, 'paid'))} ${esc(money(fo.paid, lang))}<br>${esc(t(lang, 'restDue'))} ${esc(money(Math.max(0, fo.due), lang))}</p>
<p>${pays ? `${esc(t(lang, 'payments'))}<br>${pays}` : ''}</p>
<p>${esc(t(lang, 'thankYou'))}</p>
</body></html>`
    downloadText(`${no}.html`, html)
    api.toast(t(lang, 'pdfHint'))
  }

  return (
    <Modal
      title={t(lang, 'invoice')}
      onClose={onClose}
      footer={
        <div className="no-print row" style={{ width: '100%', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <MailRow
            guestEmail={guest?.email}
            getDoc={() => invoiceDoc(state, res, t, lang)}
            lang={lang}
            toast={api.toast}
          />
          <button className="btn ghost" onClick={onClose}>{t(lang, 'close')}</button>
          <button className="btn ghost" onClick={savePdf}>
            <Icon name="download" size={16} /> {t(lang, 'savePdf')}
          </button>
          <button className="btn gold" onClick={() => printInvoice(state, res, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'print')}
          </button>
        </div>
      }
    >
      <div className="invoice">
        <HotelDocHead hotel={hotel} lang={lang} title={t(lang, 'invoiceTitle')} numberLabel={t(lang, 'invoiceNo')} number={no} />
        <div className="split">
          <div>
            <div className="tiny muted">{t(lang, 'billedTo')}</div>
            {(() => {
              const bill = billedParty(res, state)
              return (
                <>
                  {bill.company ? <b>{bill.company}</b> : <b>{guestName(guest)}</b>}
                  {bill.company && <div className="tiny">{guestName(guest)}</div>}
                  {bill.nif && <div className="tiny">{t(lang, 'nif')} {bill.nif}</div>}
                  {bill.address && <div className="tiny">{bill.address}</div>}
                  <div className="tiny">{guest?.phone}</div>
                </>
              )
            })()}
          </div>
          <div>
            <div className="tiny muted">{t(lang, 'stay')}</div>
            <b>{formatDate(res.checkIn, lang)} → {formatDate(res.checkOut, lang)}</b>
            <div className="tiny">{t(lang, 'nightsCount', { n: fo.n })} · {t(lang, 'roomNo', { n: room?.number })}</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>{t(lang, 'line')}</th>
              <th className="right">{t(lang, 'qty')}</th>
              <th className="right">{t(lang, 'unit')}</th>
              <th className="right">{t(lang, 'total')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>{l.desc}</td>
                <td className="right num">{l.qty}</td>
                <td className="right num">{money(l.unit, lang)}</td>
                <td className="right num">{money(l.total, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ maxWidth: 280, marginInlineStart: 'auto' }}>
          {fo.discount > 0 && <div className="folio-line ok"><span>{t(lang, 'discount')}{res.discountReason ? ` · ${res.discountReason}` : ''}</span><span className="num">− {money(fo.discount, lang)}</span></div>}
          <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'htDont' : 'htLabel')}</span><span className="num">{money(fo.ht, lang)}</span></div>
          {fo.tva > 0 && <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: fo.taxRate })}</span><span className="num">{money(fo.tva, lang)}</span></div>}
          {fo.stay > 0 && <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'stayTaxDont' : 'stayTax')}</span><span className="num">{money(fo.stay, lang)}</span></div>}
          <div className="folio-line total"><span>{t(lang, 'totalTtc')}</span><b className="num">{money(fo.gross, lang)}</b></div>
          {fo.stamp > 0 && <div className="folio-line"><span>{stampDutyText(fo, t, lang)}</span><span className="num">{money(fo.stamp, lang)}</span></div>}
          {fo.stamp > 0 && <div className="folio-line total"><span>{t(lang, 'totalToPay')}</span><b className="num">{money(fo.gross + fo.stamp, lang)}</b></div>}
          {fo.stampEnabled && fo.stamp === 0 && <p className="tiny muted">{t(lang, 'stampDutyHint')}</p>}
          <div className="folio-line"><span>{t(lang, 'nightsPaid')}</span><span className="num">{fo.nightsPaid} / {fo.n}</span></div>
          <div className={`folio-line ${(res.payments || []).length ? 'ok' : 'due'}`}>
            <span>{paidByText(res.payments, t, lang)}</span>
          </div>
          <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(fo.paid, lang)}</span></div>
          <div className={`folio-line ${fo.due > 0 ? 'due' : 'ok'}`}>
            <span>{t(lang, 'restDue')}</span><b className="num">{money(Math.max(0, fo.due), lang)}</b>
          </div>
          {(res.payments || []).length > 0 && (
            <div className="tiny" style={{ marginTop: 8 }}>
              {(res.payments || []).map((p) => (
                <div key={p.id} className="folio-line">
                  <span>{t(lang, PAY_KEY[p.method] || p.method)}{p.ref ? ` · ${p.ref}` : ''} · {formatDate(p.date, lang, { short: true })}</span>
                  <span className="num">{money(p.amount, lang)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="tiny muted">{t(lang, 'bbIncl')}</div>
        </div>
        <p style={{ marginTop: 24 }}>{t(lang, 'thankYou')}</p>
        <div className="split" style={{ marginTop: 36 }}>
          <div>
            <div className="tiny muted">{t(lang, 'invoiceGuest')}</div>
            <div style={{ height: 48, borderBottom: '1px solid #ccc' }} />
          </div>
          <div>
            <div className="tiny muted">{t(lang, 'signature')}</div>
            <div style={{ height: 48, borderBottom: '1px solid #ccc' }} />
          </div>
        </div>
      </div>
    </Modal>
  )
}

export function ReceiptSheet({ res, onClose }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const guest = api.guestById(res.guestId)
  const room = api.roomById(res.roomId)
  const fo = api.folioOf(res)
  const hotel = state.settings
  const no = receiptNumber(res, hotel)
  const lastPay = [...(res.payments || [])].pop()

  function printNow() {
    printReceipt(state, res, t, lang)
  }

  return (
    <Modal
      title={t(lang, 'receipt')}
      onClose={onClose}
      footer={
        <div className="no-print row" style={{ width: '100%', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <MailRow
            guestEmail={guest?.email}
            getDoc={() => receiptDoc(state, res, t, lang)}
            lang={lang}
            toast={api.toast}
          />
          <button className="btn ghost" onClick={onClose}>{t(lang, 'close')}</button>
          <button className="btn gold" onClick={printNow}>
            <Icon name="print" size={16} /> {t(lang, 'printReceipt')}
          </button>
        </div>
      }
    >
      <div className="invoice receipt">
        <HotelDocHead hotel={hotel} lang={lang} title={t(lang, 'receiptTitle')} numberLabel={t(lang, 'receiptNo')} number={no} />
        <p className="tiny muted">{t(lang, 'receiptHint')}</p>
        <div className="folio-box" style={{ marginTop: 12 }}>
          <div className="folio-line"><span>{t(lang, 'guest')}</span><b>{guestName(guest)}</b></div>
          {guest?.phone && <div className="folio-line"><span>{t(lang, 'phone')}</span><span>{guest.phone}</span></div>}
          <div className="folio-line"><span>{t(lang, 'room')}</span><span>{t(lang, 'roomNo', { n: room?.number })}</span></div>
          <div className="folio-line"><span>{t(lang, 'stay')}</span><span>{formatDate(res.checkIn, lang)} → {formatDate(res.checkOut, lang)}</span></div>
          <div className="folio-line"><span>{t(lang, 'nights')}</span><span className="num">{fo.n}</span></div>
          <div className="folio-line"><span>{t(lang, 'priceNormal')}</span><span className="num">{money(fo.subtotal, lang)}</span></div>
          <div className="folio-line ok">
            <span>
              {t(lang, 'discount')}
              {fo.discPct > 0 ? ` ${fo.discPct} %` : ''}
              {res.discountReason ? ` · ${res.discountReason}` : ''}
            </span>
            <span className="num">− {money(fo.discount, lang)}</span>
          </div>
          <div className="folio-line total"><span>{t(lang, 'priceFinal')}</span><b className="num">{money(fo.gross, lang)}</b></div>
          {fo.stamp > 0 && <div className="folio-line"><span>{stampDutyText(fo, t, lang)}</span><span className="num">{money(fo.stamp, lang)}</span></div>}
          <div className={`folio-line ${(res.payments || []).length ? 'ok' : 'due'}`}>
            <span>{paidByText(res.payments, t, lang)}</span>
          </div>
          {lastPay && (
            <>
              <div className="folio-line ok"><span>{t(lang, 'amountReceived')}</span><b className="num">{money(lastPay.amount, lang)}</b></div>
              <div className="folio-line"><span>{t(lang, 'method')}</span><span>{t(lang, PAY_KEY[lastPay.method] || lastPay.method)}{lastPay.ref ? ` · ${lastPay.ref}` : ''}</span></div>
              <div className="folio-line"><span>{t(lang, 'date')}</span><span>{formatDate(lastPay.date, lang)}</span></div>
            </>
          )}
          <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(fo.paid, lang)}</span></div>
          <div className={`folio-line ${fo.due > 0 ? 'due' : 'ok'}`}>
            <span>{t(lang, 'restDue')}</span><b className="num">{money(Math.max(0, fo.due), lang)}</b>
          </div>
        </div>
        {(res.payments || []).length > 1 && (
          <div style={{ marginTop: 12 }}>
            <div className="tiny muted">{t(lang, 'payments')}</div>
            {(res.payments || []).map((p) => (
              <div key={p.id} className="folio-line">
                <span>{formatDate(p.date, lang, { short: true })} · {t(lang, PAY_KEY[p.method] || p.method)}</span>
                <span className="num">{money(p.amount, lang)}</span>
              </div>
            ))}
          </div>
        )}
        <p style={{ marginTop: 20 }}>{t(lang, 'thankYou')}</p>
        <div className="split" style={{ marginTop: 36 }}>
          <div>
            <div className="tiny muted">{t(lang, 'invoiceGuest')}</div>
            <div style={{ height: 48, borderBottom: '1px solid #ccc' }} />
          </div>
          <div>
            <div className="tiny muted">{t(lang, 'signature')}</div>
            <div style={{ height: 48, borderBottom: '1px solid #ccc' }} />
          </div>
        </div>
      </div>
    </Modal>
  )
}
