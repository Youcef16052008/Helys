import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field, Modal, StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { formatDate, guestName, isForeignGuest, money, nights } from '../utils.js'
import { printFicheEtranger } from '../reports.js'

export default function Guests({ onOpenRes }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null)

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return state.guests.filter((g) =>
      !s || `${g.firstName} ${g.lastName} ${g.phone} ${g.email} ${g.idNumber} ${g.nationality}`.toLowerCase().includes(s),
    )
  }, [state.guests, q])

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navGuests')}</h1>
          <p>{rows.length} {t(lang, 'guests')}</p>
        </div>
        <div className="row">
          <input className="input" style={{ width: 260 }} placeholder={t(lang, 'searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn gold" onClick={() => setEdit({ firstName: '', lastName: '', phone: '', email: '', idType: 'cin', idNumber: '', nationality: 'Algérienne', city: '', country: 'Algérie', notes: '' })}>
            <Icon name="plus" size={16} /> {t(lang, 'newGuest')}
          </button>
        </div>
      </div>
      <div className="card">
        <table className="data">
          <thead>
            <tr>
              <th>{t(lang, 'guest')}</th>
              <th>{t(lang, 'phone')}</th>
              <th>{t(lang, 'nationality')}</th>
              <th>{t(lang, 'idNumber')}</th>
              <th>{t(lang, 'stays')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => {
              const stays = state.reservations.filter((r) => r.guestId === g.id)
              return (
                <tr key={g.id} className="clickable" onClick={() => setEdit(g)}>
                  <td><b>{guestName(g)}</b><div className="tiny muted">{g.city}</div></td>
                  <td>{g.phone}{g.email ? <div className="tiny muted">{g.email}</div> : null}</td>
                  <td>{g.nationality}</td>
                  <td className="num">{g.idNumber}</td>
                  <td>{stays.length}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {edit && (
        <GuestEditor
          guest={edit}
          onClose={() => setEdit(null)}
          onOpenRes={onOpenRes}
        />
      )}
    </div>
  )
}

function GuestEditor({ guest, onClose, onOpenRes }) {
  const api = useStore()
  const lang = api.state.lang
  const [form, setForm] = useState(guest)
  const stays = api.state.reservations.filter((r) => r.guestId === guest.id)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  function save() {
    api.upsertGuest(form)
    api.toast(t(lang, 'guestSaved'))
    onClose()
  }

  return (
    <Modal
      title={guest.id ? t(lang, 'editGuest') : t(lang, 'newGuest')}
      onClose={onClose}
      footer={
        <>
          {guest.id && isForeignGuest(form) && (
            <button className="btn ghost" onClick={() => {
              const stay = stays[0]
              printFicheEtranger(api.state, form, stay || { checkIn: api.state.today, checkOut: api.state.today, adults: 1, children: 0 }, t, lang)
            }}>{t(lang, 'ficheEtranger')}</button>
          )}
          <button className="btn ghost" onClick={onClose}>{t(lang, 'cancel')}</button>
          <button className="btn gold" onClick={save}>{t(lang, 'save')}</button>
        </>
      }
    >
      <div className="fields two">
        <Field label={t(lang, 'lastName')}><input className="input" value={form.lastName} onChange={set('lastName')} /></Field>
        <Field label={t(lang, 'firstName')}><input className="input" value={form.firstName} onChange={set('firstName')} /></Field>
        <Field label={t(lang, 'phone')}><input className="input" value={form.phone} onChange={set('phone')} /></Field>
        <Field label={t(lang, 'email')}><input className="input" value={form.email} onChange={set('email')} /></Field>
        <Field label={t(lang, 'idType')}>
          <select className="select" value={form.idType} onChange={set('idType')}>
            <option value="cin">{t(lang, 'cin')}</option>
            <option value="passport">{t(lang, 'passport')}</option>
            <option value="other">{t(lang, 'otherId')}</option>
          </select>
        </Field>
        <Field label={t(lang, 'idNumber')}><input className="input" value={form.idNumber} onChange={set('idNumber')} /></Field>
        <Field label={t(lang, 'nationality')}><input className="input" value={form.nationality} onChange={set('nationality')} /></Field>
        <Field label={t(lang, 'gender')}>
          <select className="select" value={form.gender || ''} onChange={set('gender')}>
            <option value="">—</option>
            <option value="m">{t(lang, 'genderM')}</option>
            <option value="f">{t(lang, 'genderF')}</option>
          </select>
        </Field>
        <Field label={t(lang, 'birthDate')}><input className="input" type="date" value={form.birthDate || ''} onChange={set('birthDate')} /></Field>
        <Field label={t(lang, 'birthPlace')}><input className="input" value={form.birthPlace || ''} onChange={set('birthPlace')} /></Field>
        <Field label={t(lang, 'city')}><input className="input" value={form.city} onChange={set('city')} /></Field>
        <Field label={t(lang, 'comingFrom')}><input className="input" value={form.comingFrom || ''} onChange={set('comingFrom')} /></Field>
        <Field label={t(lang, 'goingTo')}><input className="input" value={form.goingTo || ''} onChange={set('goingTo')} /></Field>
        <Field label={t(lang, 'company')}><input className="input" value={form.company || ''} onChange={set('company')} /></Field>
        <Field label={t(lang, 'nif')}><input className="input" value={form.nif || ''} onChange={set('nif')} /></Field>
      </div>
      <div style={{ height: 12 }} />
      <Field label={t(lang, 'companyAddress')}>
        <input className="input" value={form.companyAddress || ''} onChange={set('companyAddress')} />
      </Field>
      <div style={{ height: 12 }} />
      <Field label={t(lang, 'notes')}>
        <textarea className="textarea" value={form.notes} onChange={set('notes')} />
      </Field>
      {guest.id && stays.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <b>{t(lang, 'history')}</b>
          <p className="tiny muted">{t(lang, 'staysCount', { n: stays.filter((r) => r.status !== 'cancelled').length })}</p>
          {stays
            .slice()
            .sort((a, b) => (b.checkIn || '').localeCompare(a.checkIn || ''))
            .map((r, i) => {
              const rm = api.roomById(r.roomId)
              const fo = api.folioOf(r)
              return (
                <div className="list-item" key={r.id}>
                  <div className="grow">
                    <b>{t(lang, 'roomNo', { n: rm?.number })}{i === 0 ? ` · ${t(lang, 'lastStay')}` : ''}</b>
                    <span>
                      {formatDate(r.checkIn, lang)} → {formatDate(r.checkOut, lang)}
                      {' · '}{nights(r.checkIn, r.checkOut)} {t(lang, 'nightsShort')}
                      {' · '}{money(fo.gross, lang)}
                    </span>
                  </div>
                  <StatusPill status={r.status} lang={lang} />
                  <button className="btn sm ghost" onClick={() => { onClose(); onOpenRes(r) }}>{t(lang, 'open')}</button>
                </div>
              )
            })}
        </div>
      )}
    </Modal>
  )
}
