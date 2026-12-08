import { useState } from 'react'
import { t } from './i18n.js'
import { Icon } from './icons.jsx'
import { Field, Modal } from './ui.jsx'
import { useStore } from './store.jsx'
import { emptyOccupant, guestName, isForeignGuest, stayOccupants } from './utils.js'
import { printStayEtranger, printStayPolice } from './reports.js'

export default function PoliceFormModal({ res, onClose }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const guest = api.guestById(res.guestId) || {}
  const [people, setPeople] = useState(() => stayOccupants(res, guest))

  function setPerson(index, key, value) {
    setPeople((current) => current.map((person, i) => (i === index ? { ...person, [key]: value } : person)))
  }

  function guestForPrint() {
    return { ...guest, ...(people[0] || {}) }
  }

  function printPolice() {
    printStayPolice(state, { ...res, occupants: people }, t, lang, guestForPrint())
  }

  function printForeign() {
    printStayEtranger(state, { ...res, occupants: people }, t, lang, guestForPrint())
  }

  function save() {
    const main = people[0] || emptyOccupant()
    if (guest.id) {
      api.upsertGuest({
        ...guest,
        firstName: main.firstName || guest.firstName || '',
        lastName: main.lastName || guest.lastName || '',
        gender: main.gender || '',
        nationality: main.nationality || '',
        idType: main.idType || 'cin',
        idNumber: main.idNumber || '',
        birthDate: main.birthDate || '',
        birthPlace: main.birthPlace || '',
        comingFrom: main.comingFrom || '',
        goingTo: main.goingTo || '',
      })
    }
    api.patchRes(res.id, { occupants: people })
    api.toast(t(lang, 'saved'))
    onClose()
  }

  return (
    <Modal
      wide
      title={`${t(lang, 'policeForm')} · ${guestName(guest)}`}
      onClose={onClose}
      footer={(
        <div className="row" style={{ width: '100%', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button className="btn ghost" onClick={onClose}>{t(lang, 'close')}</button>
          <button className="btn ghost" onClick={printPolice}>
            <Icon name="print" size={16} /> {t(lang, 'policePrintAll')}
          </button>
          {people.some(isForeignGuest) && (
            <button className="btn ghost" onClick={printForeign}>
              <Icon name="print" size={16} /> {t(lang, 'etrangerPrintAll')}
            </button>
          )}
          <button className="btn gold" onClick={save}>
            <Icon name="check" size={16} /> {t(lang, 'save')}
          </button>
        </div>
      )}
    >
      <p className="tiny muted" style={{ marginTop: 0 }}>{t(lang, 'policeFormHint')}</p>
      <p className="tiny muted">{t(lang, 'phone')}: {guest.phone || '—'}{guest.email ? ` · ${guest.email}` : ''}</p>
      {people.map((person, index) => (
        <div className="card" key={index} style={{ marginBottom: 12 }}>
          <div className="card-h">{t(lang, 'policePersonN', { n: index + 1 })}</div>
          <div className="card-b fields two">
            <Field label={t(lang, 'lastName')}>
              <input className="input" value={person.lastName || ''} onChange={(e) => setPerson(index, 'lastName', e.target.value)} />
            </Field>
            <Field label={t(lang, 'firstName')}>
              <input className="input" value={person.firstName || ''} onChange={(e) => setPerson(index, 'firstName', e.target.value)} />
            </Field>
            <Field label={t(lang, 'gender')}>
              <select className="select" value={person.gender || ''} onChange={(e) => setPerson(index, 'gender', e.target.value)}>
                <option value="">—</option>
                <option value="m">{t(lang, 'genderM')}</option>
                <option value="f">{t(lang, 'genderF')}</option>
              </select>
            </Field>
            <Field label={t(lang, 'nationality')}>
              <input className="input" value={person.nationality || ''} onChange={(e) => setPerson(index, 'nationality', e.target.value)} />
            </Field>
            <Field label={t(lang, 'idType')}>
              <select className="select" value={person.idType || 'cin'} onChange={(e) => setPerson(index, 'idType', e.target.value)}>
                <option value="cin">{t(lang, 'cin')}</option>
                <option value="passport">{t(lang, 'passport')}</option>
                <option value="other">{t(lang, 'otherId')}</option>
              </select>
            </Field>
            <Field label={t(lang, 'idNumber')}>
              <input className="input" value={person.idNumber || ''} onChange={(e) => setPerson(index, 'idNumber', e.target.value)} />
            </Field>
            <Field label={t(lang, 'birthDate')}>
              <input className="input" type="date" value={person.birthDate || ''} onChange={(e) => setPerson(index, 'birthDate', e.target.value)} />
            </Field>
            <Field label={t(lang, 'birthPlace')}>
              <input className="input" value={person.birthPlace || ''} onChange={(e) => setPerson(index, 'birthPlace', e.target.value)} />
            </Field>
            <Field label={t(lang, 'comingFrom')}>
              <input className="input" value={person.comingFrom || ''} onChange={(e) => setPerson(index, 'comingFrom', e.target.value)} />
            </Field>
            <Field label={t(lang, 'goingTo')}>
              <input className="input" value={person.goingTo || ''} onChange={(e) => setPerson(index, 'goingTo', e.target.value)} />
            </Field>
            {isForeignGuest(person) && (
              <label className="check-row" style={{ alignSelf: 'end' }}>
                <input
                  type="checkbox"
                  checked={person.etrangerFiche !== false}
                  onChange={(e) => setPerson(index, 'etrangerFiche', e.target.checked)}
                />
                {t(lang, 'etrangerPick')}
              </label>
            )}
          </div>
        </div>
      ))}
    </Modal>
  )
}
