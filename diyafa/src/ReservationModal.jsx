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
  formatTime,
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
  uid,
  quoteStay,
} from './utils.js'
import { invoiceDoc, printInvoice, printProforma, printReceipt, printSplitInvoice, receiptDoc } from './reports.js'
import { openMail } from './mail.js'
import { foreignDeclarationStatus, formatSequentialInvoiceNo } from './compliance.js'
import {
  buildCheckInChecklist,
  buildCheckOutChecklist,
  canEditNoteScope,
  filterVisibleNotes,
  NOTE_SCOPES,
} from './p1p2Features.js'
import {
  STAY_PURPOSES,
  VAT_RATE_CHOICES,
  normalizeBillingSplit,
  normalizeStayPurpose,
  splitBillingSummary,
  stayPurposeLabel,
} from './phase1Compliance.js'

function tr(lang, fr, en, ar) {
  return lang === 'ar' ? ar : lang === 'en' ? en : fr
}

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
      if (!Number.isFinite(v) || v <= 0) {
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
  const { state } = api
  const lang = state.lang
  const today = state.today
  const [openedAtMs] = useState(() => Date.now())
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
  const [companyId, setCompanyId] = useState(initial?.companyId || '')
  const [delayedEntry, setDelayedEntry] = useState(Boolean(initial?.delayedEntry))
  const [delayedReason, setDelayedReason] = useState(initial?.delayedReason || '')
  const [delayedActualAt, setDelayedActualAt] = useState(initial?.delayedActualAt || '')
  const [fDeclOpen, setFDeclOpen] = useState(false)
  const [fDeclChannel, setFDeclChannel] = useState('police')
  const [fDeclRef, setFDeclRef] = useState('')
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
  const [stayPurpose, setStayPurpose] = useState(initial?.stayPurpose ? normalizeStayPurpose(initial.stayPurpose) : 'tourism')
  const [scopedNoteScope, setScopedNoteScope] = useState('ops')
  const [scopedNoteText, setScopedNoteText] = useState('')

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
  }, [state.rooms, state.reservations, typeId, checkIn, checkOut, initial?.id, roomId, editing])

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
      companyId,
      stayPurpose: normalizeStayPurpose(stayPurpose),
      billingSplit: liveRes?.billingSplit || initial?.billingSplit,
      delayedEntry,
      delayedReason: delayedEntry ? delayedReason : '',
      delayedActualAt: delayedEntry ? delayedActualAt : '',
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
      drawer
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
      {editing && liveRes && (
        <div className="res-hero no-print">
          <div className="res-hero-av">
            {(guestName(guest) || '?').split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
          </div>
          <div className="res-hero-info">
            <div className="res-hero-top">
              <strong>{guestName(guest) || t(lang, 'guest')}</strong>
              <StatusPill status={liveRes.status} lang={lang} />
            </div>
            <div className="res-hero-meta">
              {api.roomById(roomId)?.number ? (
                <>
                  <span className="num">{t(lang, 'roomNo', { n: api.roomById(roomId).number })}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span>{formatDate(checkIn, lang, { short: true })} → {formatDate(checkOut, lang, { short: true })}</span>
              <span aria-hidden="true">·</span>
              <span className="num">{fo.n} {t(lang, 'nightsShort')}</span>
              {guest?.phone ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="num">{guest.phone}</span>
                </>
              ) : null}
            </div>
          </div>
          <div className="res-hero-bal">
            <span className="res-hero-bal-lbl">{fo.due > 0 ? t(lang, 'restDue') : t(lang, 'paid')}</span>
            <strong className={`num ${fo.due > 0 ? 'bad' : 'good'}`}>
              {fo.due > 0 ? money(fo.due, lang) : money(fo.paid, lang)}
            </strong>
            {canStay && tab !== 'bill' && fo.due > 0 && (
              <button type="button" className="btn sm good" onClick={() => setTab('bill')}>
                {t(lang, 'folio')}
              </button>
            )}
          </div>
        </div>
      )}

      {editing && canStay && (
        <div className="tabs no-print" style={{ marginBottom: 14 }}>
          <button className={tab === 'stay' ? 'on' : ''} onClick={() => setTab('stay')}>{t(lang, 'stayInfo')}</button>
          <button className={tab === 'bill' ? 'on' : ''} onClick={() => setTab('bill')}>{t(lang, 'folio')}</button>
          <button className={tab === 'timeline' ? 'on' : ''} onClick={() => setTab('timeline')}>
            {t(lang, 'stayTimelineTab')} ({(liveRes?.timeline || []).length})
          </button>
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

          <div className="fields four">
            <Field label={t(lang, 'navGroups')}>
              <select className="select" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">—</option>
                {(state.groups || []).map((g) => (
                  <option key={g.id} value={g.id}>{g.name}{g.company ? ` · ${g.company}` : ''}</option>
                ))}
              </select>
            </Field>
            <Field label={t(lang, 'companyAccount')}>
              <select
                className="select"
                value={companyId}
                onChange={(e) => {
                  const id = e.target.value
                  setCompanyId(id)
                  const cmp = (state.companies || []).find((c) => c.id === id)
                  if (cmp && cmp.discountPct > 0 && !Number(discPct) && !Number(discAmt)) {
                    setDiscPct(cmp.discountPct)
                    setDiscReason(cmp.name)
                  }
                }}
              >
                <option value="">—</option>
                {(state.companies || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.discountPct ? ` (−${c.discountPct}%)` : ''}</option>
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
          </div>
          <div className="fields two" style={{ marginTop: 8 }}>
            <Field label={tr(lang, 'Motif de séjour (statistiques DTA)', 'Stay purpose (DTA stats)', 'غرض الإقامة (إحصائيات السياحة)')}>
              <select className="select" value={stayPurpose} onChange={(e) => setStayPurpose(e.target.value)}>
                {STAY_PURPOSES.map((p) => (
                  <option key={p} value={p}>{stayPurposeLabel(p, lang)}</option>
                ))}
              </select>
            </Field>
          </div>
          {editing && liveRes && (() => {
            const fd = foreignDeclarationStatus(liveRes, guest, openedAtMs, state.settings)
            if (!fd) return null
            const cls = fd.status === 'overdue' ? 'bad' : fd.status === 'soon' ? 'warn' : fd.status === 'declared' ? 'good' : 'info'
            const label = fd.status === 'declared'
              ? `${t(lang, 'foreignDeclared')} · ${fd.channel}${fd.ref ? ` (${fd.ref})` : ''}`
              : fd.status === 'overdue'
                ? t(lang, 'foreignOverdue', { h: Math.abs(fd.hoursLeft) })
                : fd.status === 'soon'
                  ? t(lang, 'foreignSoon', { h: fd.hoursLeft })
                  : t(lang, 'foreignOk', { h: fd.hoursLeft })
            return (
              <div className="folio-box" style={{ marginTop: 8 }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                  <div>
                    <b>{t(lang, 'foreignDeclTitle')}</b>
                    <span className={`pill ${cls}`} style={{ marginInlineStart: 8 }}>{label}</span>
                  </div>
                  {fd.status !== 'declared' && (
                    <button type="button" className="btn sm gold" onClick={() => setFDeclOpen((v) => !v)}>
                      {t(lang, 'foreignMarkBtn')}
                    </button>
                  )}
                </div>
                {fDeclOpen && fd.status !== 'declared' && (
                  <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                    <select className="select" value={fDeclChannel} onChange={(e) => setFDeclChannel(e.target.value)} style={{ width: 200 }}>
                      <option value="police">{t(lang, 'foreignPolice')}</option>
                      <option value="gendarmerie">{t(lang, 'foreignGendarmerie')}</option>
                      <option value="commune">{t(lang, 'foreignCommune')}</option>
                    </select>
                    <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder={t(lang, 'foreignRef')} value={fDeclRef} onChange={(e) => setFDeclRef(e.target.value)} />
                    <button
                      type="button"
                      className="btn sm good"
                      onClick={() => {
                        api.markForeignDeclared(liveRes.id, fDeclChannel, fDeclRef)
                        setFDeclOpen(false)
                        setFDeclRef('')
                      }}
                    >
                      {t(lang, 'save')}
                    </button>
                  </div>
                )}
              </div>
            )
          })()}
          <div className="fields two" style={{ marginTop: 8 }}>
            <Field label={t(lang, 'wakeUp')}>
              <input className="input" type="time" value={wakeUp} onChange={(e) => setWakeUp(e.target.value)} />
            </Field>
            <Field label={t(lang, 'requests')}>
              <input className="input" value={requests} onChange={(e) => setRequests(e.target.value)} placeholder={t(lang, 'requestsPh')} />
            </Field>
          </div>
          <div style={{ marginTop: 8 }}>
            <label className="check-row">
              <input type="checkbox" checked={delayedEntry} onChange={(e) => setDelayedEntry(e.target.checked)} />
              {t(lang, 'delayedEntryLabel')}
            </label>
            {delayedEntry && (
              <div className="fields two" style={{ marginTop: 6 }}>
                <Field label={t(lang, 'delayedEntryReason')}>
                  <input className="input" value={delayedReason} onChange={(e) => setDelayedReason(e.target.value)} placeholder="Coupure électrique / secours papier" />
                </Field>
                <Field label={t(lang, 'delayedEntryActual')}>
                  <input className="input" type="datetime-local" value={delayedActualAt} onChange={(e) => setDelayedActualAt(e.target.value)} />
                </Field>
              </div>
            )}
          </div>
          <Field label={t(lang, 'notes')}>
            <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t(lang, 'notesPh')} />
          </Field>

          {editing && liveRes && (() => {
            const roomObj = api.roomById(liveRes.roomId)
            const showIn = liveRes.status === 'option' || liveRes.status === 'confirmed'
            const showOut = liveRes.status === 'checked_in'
            const items = showIn
              ? buildCheckInChecklist(liveRes, guest, roomObj, state.settings)
              : showOut
                ? buildCheckOutChecklist(liveRes, fo, roomObj)
                : []
            const LABELS = {
              chkIdentity: lang === 'ar' ? 'التحقق من الهوية والجنسية' : lang === 'en' ? 'Identity & nationality verified' : 'Identité et nationalité vérifiées',
              chkOccupants: lang === 'ar' ? 'تسجيل النزلاء' : lang === 'en' ? 'Occupants recorded' : 'Occupants renseignés',
              chkRoomReady: lang === 'ar' ? 'الغرفة جاهزة / مفحوصة' : lang === 'en' ? 'Room ready / inspected' : 'Chambre prête / inspectée',
              chkPoliceForm: lang === 'ar' ? 'ورقة الشرطة / الأجنبي' : lang === 'en' ? 'Police / foreign form' : 'Fiche police / étranger',
              chkExtrasVerified: lang === 'ar' ? 'مراجعة الخدمات الإضافية' : lang === 'en' ? 'Extras & minibar checked' : 'Prestations / minibar vérifiés',
              chkBalanceSettled: lang === 'ar' ? 'مراجعة الرصيد المتبقي' : lang === 'en' ? 'Remaining balance reviewed' : 'Solde vérifié',
              chkDocumentIssued: lang === 'ar' ? 'إصدار الفاتورة / الوصل' : lang === 'en' ? 'Invoice / receipt issued' : 'Facture / reçu remis',
              chkHkHandoff: lang === 'ar' ? 'إحالة الغرفة للتنظيف بعد المغادرة' : lang === 'en' ? 'Room queued for housekeeping' : 'Remise au ménage prévue',
            }
            const visibleNotes = filterVisibleNotes(liveRes.scopedNotes, state.user?.role)
            const editableScopes = NOTE_SCOPES.filter((sc) => canEditNoteScope(state.user?.role, sc))
            const SCOPE_LBL = {
              ops: lang === 'ar' ? 'تشغيل (استقبال/تدبير)' : lang === 'en' ? 'Operations (desk/HK)' : 'Opérationnel (réception/ménage)',
              billing: lang === 'ar' ? 'فوترة (محاسبة)' : lang === 'en' ? 'Billing / Accounting' : 'Facturation / Comptabilité',
              management: lang === 'ar' ? 'الإدارة فقط' : lang === 'en' ? 'Management only' : 'Direction uniquement',
            }
            return (
              <>
                {items.length > 0 && (
                  <div className="folio-box" style={{ marginTop: 10 }}>
                    <b style={{ display: 'block', marginBottom: 6 }}>
                      {showIn
                        ? (lang === 'ar' ? 'قائمة التحقق عند الوصول (دون دفع تلقائي)' : lang === 'en' ? 'Arrival Checklist (no auto-payment)' : 'Liste de contrôle d’arrivée (sans paiement auto)')
                        : (lang === 'ar' ? 'قائمة التحقق عند المغادرة' : lang === 'en' ? 'Departure Checklist' : 'Liste de contrôle de départ')}
                    </b>
                    <div className="fields" style={{ gap: 4 }}>
                      {items.map((it) => (
                        <div key={it.id} className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                          <span>{it.done ? '✓' : '○'} {LABELS[it.labelKey] || it.labelKey}{it.meta ? ` (${it.meta})` : ''}</span>
                          <span className={`pill ${it.tone}`}>{it.done ? 'OK' : 'À vérifier'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="folio-box" style={{ marginTop: 10 }}>
                  <b style={{ display: 'block', marginBottom: 6 }}>
                    {lang === 'ar' ? 'ملاحظات محمية حسب الدور' : lang === 'en' ? 'Role-Scoped Notes' : 'Notes cloisonnées par catégorie'}
                  </b>
                  {editableScopes.length > 0 && (
                    <div className="row" style={{ gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                      <select
                        className="select"
                        style={{ width: 200 }}
                        value={editableScopes.includes(scopedNoteScope) ? scopedNoteScope : editableScopes[0]}
                        onChange={(e) => setScopedNoteScope(e.target.value)}
                      >
                        {editableScopes.map((sc) => <option key={sc} value={sc}>{SCOPE_LBL[sc]}</option>)}
                      </select>
                      <input
                        className="input"
                        style={{ flex: 1, minWidth: 160 }}
                        value={scopedNoteText}
                        onChange={(e) => setScopedNoteText(e.target.value)}
                        placeholder={lang === 'ar' ? 'إضافة ملاحظة…' : lang === 'en' ? 'Add scoped note…' : 'Ajouter une note protégée…'}
                      />
                      <button
                        type="button"
                        className="btn sm gold"
                        disabled={!scopedNoteText.trim()}
                        onClick={() => {
                          const sc = editableScopes.includes(scopedNoteScope) ? scopedNoteScope : editableScopes[0]
                          api.addScopedNote(liveRes.id, sc, scopedNoteText.trim())
                          setScopedNoteText('')
                        }}
                      >
                        +
                      </button>
                    </div>
                  )}
                  {visibleNotes.length === 0 ? (
                    <div className="tiny muted">{t(lang, 'none')}</div>
                  ) : (
                    visibleNotes.map((n) => (
                      <div key={n.id} className="tiny" style={{ padding: '4px 0', borderTop: '1px solid var(--border)' }}>
                        <span className={`pill ${n.scope === 'management' ? 'bad' : n.scope === 'billing' ? 'warn' : 'info'}`} style={{ marginInlineEnd: 6 }}>
                          {SCOPE_LBL[n.scope] || n.scope}
                        </span>
                        <span>{n.text}</span>
                        <span className="muted"> · {n.by}</span>
                      </div>
                    ))
                  )}
                </div>
              </>
            )
          })()}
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

      {tab === 'timeline' && liveRes && (
        <div className="fields">
          {liveRes.delayedEntry && (
            <div className="folio-box">
              <b>{t(lang, 'delayedEntryLabel')}</b>
              <div className="tiny muted">
                {liveRes.delayedReason || '—'}{liveRes.delayedActualAt ? ` · ${liveRes.delayedActualAt}` : ''}
              </div>
            </div>
          )}
          {(liveRes.timeline || []).length === 0 ? (
            <p className="muted">{t(lang, 'stayTimelineEmpty')}</p>
          ) : (
            <table className="data">
              <thead>
                <tr>
                  <th>{t(lang, 'date')}</th>
                  <th>{t(lang, 'action')}</th>
                  <th>{t(lang, 'desc')}</th>
                  <th>{t(lang, 'users')}</th>
                </tr>
              </thead>
              <tbody>
                {[...(liveRes.timeline || [])].reverse().map((ev, idx) => (
                  <tr key={`${ev.at}-${idx}`}>
                    <td className="num">{formatTime(ev.at, lang)}</td>
                    <td><b>{t(lang, `tl_${ev.type}`) === `tl_${ev.type}` ? ev.type : t(lang, `tl_${ev.type}`)}</b></td>
                    <td className="tiny muted">{ev.detail || '—'}</td>
                    <td className="tiny">{ev.by || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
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
  const splitCfg = normalizeBillingSplit(res.billingSplit)
  const splitSum = splitBillingSummary(res, state.settings, state)
  const [extraDesc, setExtraDesc] = useState('')
  const [extraAmt, setExtraAmt] = useState('')
  const [extraVat, setExtraVat] = useState('')
  const [extraBillTo, setExtraBillTo] = useState('guest')
  const [fbQty, setFbQty] = useState(1)
  const [payRef, setPayRef] = useState('')
  const [payTarget, setPayTarget] = useState('guest')
  const [discPct, setDiscPct] = useState(res.discountPercent || 0)
  const [discAmt, setDiscAmt] = useState(res.discountAmount || 0)
  const [discReason, setDiscReason] = useState(res.discountReason || '')
  const [revTargetId, setRevTargetId] = useState('')
  const [revReason, setRevReason] = useState('')

  function svcById(id) {
    return state.services.find((s) => s.id === id)
  }
  function addToBill(desc, amount, qty, kind) {
    const a = Number(amount)
    const d = String(desc || '').trim()
    if (!d || Number.isNaN(a) || a < 0) return
    const payload = {
      desc: d,
      amount: a,
      qty: Number(qty) || 1,
      kind: kind || 'fb',
      billTo: splitCfg.enabled ? extraBillTo : 'guest',
    }
    if (extraVat !== '') payload.vatRate = Number(extraVat)
    api.addCharge(res.id, payload)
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
  function addPay(amount, method, nightsCount = 0, cover = 'deposit', explicitTarget = null) {
    const v = Number(amount)
    if (!Number.isFinite(v) || v <= 0) return
    const m = method || payMethod
    const refTrim = payRef.trim()
    if ((m === 'cheque' || m === 'transfer') && !refTrim) {
      api.toast(t(lang, 'payRefRequired'))
      return
    }
    api.addPayment(res.id, {
      amount: v,
      method: m,
      ref: refTrim,
      nights: Number(nightsCount) || 0,
      cover,
      folioTarget: explicitTarget || (splitCfg.enabled ? payTarget : 'guest'),
      idempotencyKey: uid('ik'),
    })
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
  function updateSplit(patch) {
    api.setBillingSplit(res.id, { ...splitCfg, ...patch })
  }
  function printSplit(target) {
    const hotel = state.settings || {}
    const year = (state.today || todayISO()).slice(0, 4)
    const noKey = target === 'company' ? 'companyInvoiceNo' : 'guestInvoiceNo'
    const countKey = target === 'company' ? 'companyInvoicePrintCount' : 'guestInvoicePrintCount'
    const invNo = res[noKey] || formatSequentialInvoiceNo((Number(hotel.invoiceSeq) || 0) + 1, hotel, year)
    const nextCount = Number(res[countKey] || 0) + 1
    api.issueSplitInvoice(res.id, target)
    printSplitInvoice(state, { ...res, [noKey]: invNo, [countKey]: nextCount }, target, t, lang)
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
              <td>
                {t(lang, 'roomNights')} · {t(lang, 'roomNo', { n: room?.number })}
                {splitCfg.enabled && (
                  <span className={`pill ${splitCfg.companyCoversRoom ? 'info' : ''}`} style={{ marginInlineStart: 6 }}>
                    {splitCfg.companyCoversRoom ? tr(lang, 'Société', 'Company', 'الشركة') : tr(lang, 'Client', 'Guest', 'النزيل')}
                  </span>
                )}
              </td>
              <td className="right num">{fo.n}</td>
              <td className="right num">{money(fo.room, lang)}</td>
              <td></td>
            </tr>
            {fo.meal > 0 && (
              <tr>
                <td>
                  {t(lang, 'meals')} · {t(lang, MEAL_KEY[res.mealPlan])}
                  {splitCfg.enabled && (
                    <span className={`pill ${splitCfg.companyCoversMeal ? 'info' : ''}`} style={{ marginInlineStart: 6 }}>
                      {splitCfg.companyCoversMeal ? tr(lang, 'Société', 'Company', 'الشركة') : tr(lang, 'Client', 'Guest', 'النزيل')}
                    </span>
                  )}
                </td>
                <td className="right num">{fo.n} × {res.adults}</td>
                <td className="right num">{money(fo.meal, lang)}</td>
                <td></td>
              </tr>
            )}
            {(res.charges || []).map((c) => {
              const effVat = c.vatRate !== undefined && c.vatRate !== null ? Number(c.vatRate) : fo.taxRate
              const isCompanyCharge = splitCfg.enabled && c.billTo === 'company'
              return (
                <tr key={c.id}>
                  <td>
                    {c.desc}
                    <div className="tiny muted">
                      {t(lang, c.kind === 'service' ? 'groupService' : 'groupFb')}
                      {` · TVA ${effVat} %`}
                    </div>
                  </td>
                  <td className="right num">{c.qty}</td>
                  <td className="right num">{money(c.amount * c.qty, lang)}</td>
                  <td>
                    <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                      {splitCfg.enabled && (
                        <button
                          type="button"
                          className={`btn sm ${isCompanyCharge ? 'info' : 'ghost'}`}
                          title={tr(lang, 'Basculer payeur Société / Client', 'Toggle Company / Guest payer', 'تبديل الدافع')}
                          onClick={() => api.patchCharge(res.id, c.id, { billTo: isCompanyCharge ? 'guest' : 'company' })}
                        >
                          {isCompanyCharge ? tr(lang, 'Société', 'Company', 'الشركة') : tr(lang, 'Client', 'Guest', 'النزيل')}
                        </button>
                      )}
                      <button className="btn sm ghost" title={t(lang, 'removeLine')} onClick={() => api.removeCharge(res.id, c.id)}>
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <div className="fb-box">
          <div className="card-h" style={{ paddingLeft: 0, paddingRight: 0, border: 0 }}>{t(lang, 'fbTitle')}</div>
          <p className="tiny muted" style={{ marginBottom: 10 }}>{t(lang, 'fbHint')}</p>
          <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
            <label className="field" style={{ width: 74 }}>
              <span>{t(lang, 'qty')}</span>
              <input className="input" type="number" min="1" value={fbQty} onChange={(e) => setFbQty(e.target.value)} />
            </label>
            <label className="field" style={{ width: 120 }}>
              <span>{t(lang, 'amount')}</span>
              <input className="input" type="number" min="0" placeholder="DA" value={extraAmt} onChange={(e) => setExtraAmt(e.target.value)} />
            </label>
            <label className="field" style={{ flex: 1, minWidth: 140 }}>
              <span>{t(lang, 'extraDesc')}</span>
              <input className="input" placeholder={t(lang, 'fbOther')} value={extraDesc} onChange={(e) => setExtraDesc(e.target.value)} />
            </label>
            <label className="field" style={{ width: 120 }}>
              <span>{tr(lang, 'TVA ligne', 'Line VAT', 'نسبة TVA')}</span>
              <select className="select" value={extraVat} onChange={(e) => setExtraVat(e.target.value)}>
                <option value="">{tr(lang, `Défaut (${fo.taxRate}%)`, `Default (${fo.taxRate}%)`, `افتراضي (${fo.taxRate}%)`)}</option>
                {VAT_RATE_CHOICES.map((r) => (
                  <option key={r} value={String(r)}>{r} %</option>
                ))}
              </select>
            </label>
            {splitCfg.enabled && (
              <label className="field" style={{ width: 130 }}>
                <span>{tr(lang, 'Facturer à', 'Bill to', 'الفوترة على')}</span>
                <select className="select" value={extraBillTo} onChange={(e) => setExtraBillTo(e.target.value)}>
                  <option value="guest">{tr(lang, 'Client (extras)', 'Guest (extras)', 'النزيل')}</option>
                  <option value="company">{tr(lang, 'Société', 'Company', 'الشركة')}</option>
                </select>
              </label>
            )}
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

        <div className="folio-box" style={{ marginTop: 14 }}>
          <label className="check-row" style={{ fontWeight: 700 }}>
            <input
              type="checkbox"
              checked={splitCfg.enabled}
              onChange={(e) => updateSplit({ enabled: e.target.checked })}
            />
            {tr(
              lang,
              'Facturation scindée (Société / Extras client — 2 factures distinctes)',
              'Split billing (Company / Guest extras — 2 separate invoices)',
              'فوترة منفصلة (فاتورة الشركة / فاتورة إضافات النزيل)',
            )}
          </label>
          {splitCfg.enabled && (
            <>
              <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={splitCfg.companyCoversRoom}
                    onChange={(e) => updateSplit({ companyCoversRoom: e.target.checked })}
                  />
                  {tr(lang, 'Société paie la chambre', 'Company pays room', 'الشركة تدفع الغرفة')}
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={splitCfg.companyCoversMeal}
                    onChange={(e) => updateSplit({ companyCoversMeal: e.target.checked })}
                  />
                  {tr(lang, 'Société paie les repas', 'Company pays meals', 'الشركة تدفع الوجبات')}
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={splitCfg.companyCoversEarlyLate}
                    onChange={(e) => updateSplit({ companyCoversEarlyLate: e.target.checked })}
                  />
                  {tr(lang, 'Société paie Early / Late', 'Company pays Early / Late', 'الشركة تدفع الدخول المبكر / المغادرة المتأخرة')}
                </label>
              </div>
              <div className="fields two" style={{ marginTop: 10 }}>
                <div className="card" style={{ margin: 0 }}>
                  <div className="card-b" style={{ padding: 10 }}>
                    <div className="tiny muted">{tr(lang, 'Folio Société', 'Company Folio', 'ملف الشركة')}</div>
                    <b>{splitSum.party.company || tr(lang, 'Aucune société liée', 'No company linked', 'لا توجد شركة مرتبطة')}</b>
                    <div className="folio-line"><span>TTC</span><span className="num">{money(splitSum.company.gross, lang)}</span></div>
                    <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(splitSum.company.paid, lang)}</span></div>
                    <div className={`folio-line ${splitSum.company.due > 0 ? 'due' : 'ok'}`}>
                      <span>{t(lang, 'restDue')}</span>
                      <b className="num">{money(Math.max(0, splitSum.company.due), lang)}</b>
                    </div>
                    <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="btn sm gold" onClick={() => printSplit('company')}>
                        <Icon name="print" size={14} /> {tr(lang, 'Facture Société', 'Company Invoice', 'فاتورة الشركة')}
                      </button>
                      {splitSum.company.due > 0 && (
                        <button
                          type="button"
                          className="btn sm ghost"
                          onClick={() => addPay(splitSum.company.due, payMethod, 0, 'stay', 'company')}
                        >
                          {tr(lang, 'Solder Société', 'Settle Company', 'تسديد الشركة')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="card" style={{ margin: 0 }}>
                  <div className="card-b" style={{ padding: 10 }}>
                    <div className="tiny muted">{tr(lang, 'Folio Client (Extras)', 'Guest Folio (Extras)', 'ملف النزيل (إضافات)')}</div>
                    <b>{guestName(guest)}</b>
                    <div className="folio-line"><span>TTC</span><span className="num">{money(splitSum.guest.gross, lang)}</span></div>
                    <div className="folio-line"><span>{t(lang, 'paid')}</span><span className="num">{money(splitSum.guest.paid, lang)}</span></div>
                    <div className={`folio-line ${splitSum.guest.due > 0 ? 'due' : 'ok'}`}>
                      <span>{t(lang, 'restDue')}</span>
                      <b className="num">{money(Math.max(0, splitSum.guest.due), lang)}</b>
                    </div>
                    <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="btn sm gold" onClick={() => printSplit('guest')}>
                        <Icon name="print" size={14} /> {tr(lang, 'Facture Client', 'Guest Invoice', 'فاتورة النزيل')}
                      </button>
                      {splitSum.guest.due > 0 && (
                        <button
                          type="button"
                          className="btn sm ghost"
                          onClick={() => addPay(splitSum.guest.due, payMethod, 0, 'deposit', 'guest')}
                        >
                          {tr(lang, 'Solder Client', 'Settle Guest', 'تسديد النزيل')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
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
            {(res.payments || []).map((p) => {
              const isReversal = Number(p.amount) < 0 || Boolean(p.reversedPaymentId)
              const alreadyReversed = (res.payments || []).some((x) => x.reversedPaymentId === p.id)
              return (
                <tr key={p.id}>
                  <td>
                    {isReversal ? (
                      <div>
                        <span className="pill bad">{t(lang, 'reversalBadge')}</span>
                        <div className="tiny muted">{t(lang, PAY_KEY[p.method] || p.method)}</div>
                      </div>
                    ) : (
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <select
                          className="select"
                          style={{ width: 150 }}
                          value={p.method || 'cash'}
                          onChange={(e) => api.patchPayment(res.id, p.id, { method: e.target.value })}
                        >
                          {PAYS.map((m) => <option key={m} value={m}>{t(lang, PAY_KEY[m])}</option>)}
                        </select>
                        {splitCfg.enabled && (
                          <span className={`pill ${p.folioTarget === 'company' ? 'info' : ''}`}>
                            {p.folioTarget === 'company' ? tr(lang, 'Société', 'Company', 'الشركة') : tr(lang, 'Client', 'Guest', 'النزيل')}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td>
                    {isReversal ? (
                      <span className="tiny muted">{p.reason || p.note || p.ref || '—'}</span>
                    ) : (
                      <input
                        className="input"
                        style={{ width: 120 }}
                        value={p.ref || ''}
                        placeholder={p.method === 'cheque' || p.method === 'transfer' ? t(lang, 'payRef') : ''}
                        onChange={(e) => api.patchPayment(res.id, p.id, { ref: e.target.value })}
                      />
                    )}
                  </td>
                  <td>{formatDate(p.date, lang, { short: true })}</td>
                  <td className="right num" style={isReversal ? { color: 'var(--bad)' } : undefined}>{money(p.amount, lang)}</td>
                  <td className="num">{p.nights ? p.nights : '—'}</td>
                  <td>
                    {!isReversal && !alreadyReversed && (
                      <div className="row" style={{ gap: 4 }}>
                        <button
                          type="button"
                          className="btn sm ghost"
                          title={t(lang, 'reversePayment')}
                          onClick={() => { setRevTargetId(p.id); setRevReason('') }}
                        >
                          {t(lang, 'reversePayment')}
                        </button>
                        <button className="btn sm ghost" title={t(lang, 'removeLine')} onClick={() => api.removePayment(res.id, p.id)}>
                          <Icon name="x" size={14} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {revTargetId && (
          <div className="folio-box" style={{ marginTop: 8 }}>
            <div className="tiny" style={{ fontWeight: 700, marginBottom: 6 }}>{t(lang, 'reverseReasonPrompt')}</div>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 180 }}
                value={revReason}
                onChange={(e) => setRevReason(e.target.value)}
                placeholder={t(lang, 'reverseReasonPrompt')}
              />
              <button
                type="button"
                className="btn sm danger"
                disabled={!revReason.trim()}
                onClick={() => {
                  api.reversePayment(res.id, revTargetId, revReason.trim())
                  setRevTargetId('')
                  setRevReason('')
                }}
              >
                {t(lang, 'reversePayment')}
              </button>
              <button type="button" className="btn sm ghost" onClick={() => setRevTargetId('')}>{t(lang, 'close')}</button>
            </div>
          </div>
        )}
        <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
          <input className="input" type="number" placeholder={t(lang, 'amount')} style={{ width: 140 }} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          <select className="select" style={{ width: 160 }} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
            {PAYS.map((p) => <option key={p} value={p}>{t(lang, PAY_KEY[p])}</option>)}
          </select>
          {splitCfg.enabled && (
            <select className="select" style={{ width: 140 }} value={payTarget} onChange={(e) => setPayTarget(e.target.value)}>
              <option value="guest">{tr(lang, 'Folio Client', 'Guest Folio', 'ملف النزيل')}</option>
              <option value="company">{tr(lang, 'Folio Société', 'Company Folio', 'ملف الشركة')}</option>
            </select>
          )}
          {(payMethod === 'cheque' || payMethod === 'transfer') && (
            <input
              className="input"
              style={{ width: 175, borderColor: !payRef.trim() ? 'var(--warn)' : undefined }}
              placeholder={t(lang, 'payRefHint')}
              required
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
            />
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
          {(fo.vatBreakdown || []).length > 1 ? (
            fo.vatBreakdown.map((b) => (
              <div key={b.rate} className="folio-line">
                <span>{b.rate > 0 ? `${t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: b.rate })} (HT ${money(b.ht, lang)})` : tr(lang, 'Exonéré TVA 0 %', 'VAT Exempt 0%', 'معفى 0%')}</span>
                <span className="num">{money(b.tva, lang)}</span>
              </div>
            ))
          ) : (
            fo.tva > 0 && <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: fo.taxRate })}</span><span className="num">{money(fo.tva, lang)}</span></div>
          )}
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
        {(hotel.rc || hotel.nif || hotel.nis || hotel.ai) ? (
          <div className="tiny muted" style={{ marginTop: 2 }}>
            {[
              hotel.rc ? `RC: ${hotel.rc}` : '',
              hotel.nif ? `NIF: ${hotel.nif}` : '',
              hotel.nis ? `NIS: ${hotel.nis}` : '',
              hotel.ai ? `AI: ${hotel.ai}` : '',
            ].filter(Boolean).join(' · ')}
          </div>
        ) : null}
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
  const liveRes = api.resById(res.id) || res
  const guest = api.guestById(liveRes.guestId)
  const room = api.roomById(liveRes.roomId)
  const tp = api.typeById(room?.typeId)
  const fo = api.folioOf(liveRes)
  const hotel = state.settings
  const no = invoiceNumber(liveRes, hotel)
  const printCount = Number(liveRes.invoicePrintCount || 0)
  const isCopyPreview = printCount >= 1

  function prepareIssuedSnapshot() {
    const year = (state.today || todayISO()).slice(0, 4)
    const issuedNo = liveRes.invoiceNo || formatSequentialInvoiceNo((Number(hotel.invoiceSeq) || 0) + 1, hotel, year)
    const nextCount = printCount + 1
    api.issueInvoice(liveRes.id)
    return { ...liveRes, invoiceNo: issuedNo, invoicePrintCount: nextCount }
  }

  const lines = [
    { desc: `${t(lang, 'roomNights')} ${t(lang, 'roomNo', { n: room?.number })} · ${roomTypeName(tp, lang)}`, qty: fo.n, unit: liveRes.rate, total: fo.room },
  ]
  if (fo.meal) {
    lines.push({
      desc: `${t(lang, 'meals')} · ${t(lang, MEAL_KEY[liveRes.mealPlan])}`,
      qty: fo.n * (liveRes.adults || 1),
      unit: (state.settings.mealRates || {})[liveRes.mealPlan] || 0,
      total: fo.meal,
    })
  }
  if (fo.early) lines.push({ desc: t(lang, 'earlyCheckIn'), qty: 1, unit: fo.early, total: fo.early })
  if (fo.late) lines.push({ desc: t(lang, 'lateCheckOut'), qty: 1, unit: fo.late, total: fo.late })
  ;(liveRes.charges || []).forEach((c) => {
    lines.push({ desc: c.desc, qty: c.qty, unit: c.amount, total: c.amount * c.qty })
  })

  function savePdf() {
    const issued = prepareIssuedSnapshot()
    const doc = invoiceDoc(state, issued, t, lang)
    downloadText(`${doc.no}.html`, doc.html)
    api.toast(t(lang, 'pdfHint'))
  }

  function printNow() {
    const issued = prepareIssuedSnapshot()
    printInvoice(state, issued, t, lang)
  }

  return (
    <Modal
      title={`${t(lang, 'invoice')} · ${no}`}
      onClose={onClose}
      footer={
        <div className="no-print row" style={{ width: '100%', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <MailRow
            guestEmail={guest?.email}
            getDoc={() => invoiceDoc(state, prepareIssuedSnapshot(), t, lang)}
            lang={lang}
            toast={api.toast}
          />
          <button className="btn ghost" onClick={onClose}>{t(lang, 'close')}</button>
          <button className="btn ghost" onClick={savePdf}>
            <Icon name="download" size={16} /> {t(lang, 'savePdf')}
          </button>
          <button className="btn gold" onClick={printNow}>
            <Icon name="print" size={16} /> {t(lang, 'print')}
          </button>
        </div>
      }
    >
      <div className="invoice">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span className={`pill ${isCopyPreview ? 'bad' : 'good'}`}>
            {isCopyPreview ? t(lang, 'invoiceCopyBadge') : t(lang, 'invoiceOriginalBadge')}
          </span>
          {printCount > 0 && (
            <span className="tiny muted">{t(lang, 'invoiceIssuedCount', { n: printCount })}</span>
          )}
        </div>
        <HotelDocHead hotel={hotel} lang={lang} title={t(lang, 'invoiceTitle')} numberLabel={t(lang, 'invoiceNo')} number={no} />
        <div className="split">
          <div>
            <div className="tiny muted">{t(lang, 'billedTo')}</div>
            {(() => {
              const bill = billedParty(liveRes, state)
              return (
                <>
                  {bill.company ? <b>{bill.company}</b> : <b>{guestName(guest)}</b>}
                  {bill.company && <div className="tiny">{guestName(guest)}</div>}
                  {bill.rc && <div className="tiny">RC: {bill.rc}</div>}
                  {bill.nif && <div className="tiny">{t(lang, 'nif')}: {bill.nif}</div>}
                  {bill.nis && <div className="tiny">NIS: {bill.nis}</div>}
                  {bill.ai && <div className="tiny">AI: {bill.ai}</div>}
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
          {(fo.vatBreakdown || []).length > 1 ? (
            fo.vatBreakdown.map((b) => (
              <div key={b.rate} className="folio-line">
                <span>{b.rate > 0 ? `${t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: b.rate })} (HT ${money(b.ht, lang)})` : tr(lang, 'Exonéré TVA 0 %', 'VAT Exempt 0%', 'معفى 0%')}</span>
                <span className="num">{money(b.tva, lang)}</span>
              </div>
            ))
          ) : (
            fo.tva > 0 && <div className="folio-line"><span>{t(lang, fo.taxIncluded ? 'vatDont' : 'vatPct', { n: fo.taxRate })}</span><span className="num">{money(fo.tva, lang)}</span></div>
          )}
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
