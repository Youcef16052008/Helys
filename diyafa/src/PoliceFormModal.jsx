import { useState } from 'react'
import { t } from './i18n.js'
import { Icon } from './icons.jsx'
import { Field, Modal } from './ui.jsx'
import { useStore } from './store.jsx'
import { emptyOccupant, guestName, isForeignGuest, stayOccupants } from './utils.js'
import { printStayEtranger, printStayPolice } from './reports.js'

function tr(lang, fr, en, ar) {
  return lang === 'ar' ? ar : lang === 'en' ? en : fr
}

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
        fatherName: main.fatherName || '',
        motherName: main.motherName || '',
        profession: main.profession || '',
        gender: main.gender || '',
        nationality: main.nationality || '',
        idType: main.idType || 'cin',
        idNumber: main.idNumber || '',
        idIssueDate: main.idIssueDate || '',
        idIssuePlace: main.idIssuePlace || '',
        birthDate: main.birthDate || '',
        birthPlace: main.birthPlace || '',
        address: main.address || '',
        comingFrom: main.comingFrom || '',
        goingTo: main.goingTo || '',
        enteredWithForeignPassport: Boolean(main.enteredWithForeignPassport),
        entryDate: main.entryDate || '',
        borderPost: main.borderPost || '',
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
      <p className="tiny muted" style={{ marginTop: 0 }}>
        {t(lang, 'policeFormHint')} · {tr(lang, 'Loi n° 08-11 : filiation, profession, pièce d’identité et déclaration 24 h étrangers / binationaux.', 'Law 08-11: filiation, profession, ID delivery & 24h foreign/binational declaration.', 'قانون 08-11: النسب، المهنة، تاريخ ومكان إصدار الوثيقة والتصريح خلال 24 ساعة للأجانب.')}
      </p>
      <p className="tiny muted">{t(lang, 'phone')}: {guest.phone || '—'}{guest.email ? ` · ${guest.email}` : ''}</p>
      {people.map((person, index) => {
        const foreign = isForeignGuest(person)
        return (
          <div className="card" key={index} style={{ marginBottom: 12 }}>
            <div className="card-h" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span>{t(lang, 'policePersonN', { n: index + 1 })}</span>
              {foreign && (
                <span className="pill warn">
                  {tr(lang, 'Déclaration 24 h requise', '24h declaration required', 'تصريح 24 ساعة مطلوب')}
                </span>
              )}
            </div>
            <div className="card-b fields two">
              <Field label={t(lang, 'lastName')}>
                <input className="input" value={person.lastName || ''} onChange={(e) => setPerson(index, 'lastName', e.target.value)} />
              </Field>
              <Field label={t(lang, 'firstName')}>
                <input className="input" value={person.firstName || ''} onChange={(e) => setPerson(index, 'firstName', e.target.value)} />
              </Field>
              <Field label={tr(lang, 'Prénom du père (filiation)', "Father's first name", 'اسم الأب (النسب)')}>
                <input className="input" value={person.fatherName || ''} onChange={(e) => setPerson(index, 'fatherName', e.target.value)} />
              </Field>
              <Field label={tr(lang, 'Nom & prénom de la mère', "Mother's full name", 'اسم ولقب الأم')}>
                <input className="input" value={person.motherName || ''} onChange={(e) => setPerson(index, 'motherName', e.target.value)} />
              </Field>
              <Field label={tr(lang, 'Profession', 'Profession', 'المهنة')}>
                <input className="input" value={person.profession || ''} onChange={(e) => setPerson(index, 'profession', e.target.value)} />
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
              <Field label={tr(lang, 'Adresse habituelle', 'Habitual address', 'العنوان المعتاد')}>
                <input className="input" value={person.address || ''} onChange={(e) => setPerson(index, 'address', e.target.value)} />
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
              <Field label={tr(lang, 'Date délivrance pièce', 'ID issue date', 'تاريخ إصدار الوثيقة')}>
                <input className="input" type="date" value={person.idIssueDate || ''} onChange={(e) => setPerson(index, 'idIssueDate', e.target.value)} />
              </Field>
              <Field label={tr(lang, 'Lieu délivrance pièce', 'ID issue place', 'مكان إصدار الوثيقة')}>
                <input className="input" value={person.idIssuePlace || ''} onChange={(e) => setPerson(index, 'idIssuePlace', e.target.value)} />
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
              <label className="check-row" style={{ gridColumn: '1 / -1' }}>
                <input
                  type="checkbox"
                  checked={Boolean(person.enteredWithForeignPassport)}
                  onChange={(e) => setPerson(index, 'enteredWithForeignPassport', e.target.checked)}
                />
                {tr(
                  lang,
                  'Entré sur le territoire avec un passeport étranger (y compris ressortissant binational — déclaration 24 h)',
                  'Entered Algeria with a foreign passport (including dual nationals — 24h declaration)',
                  'دخل التراب الوطني بجواز سفر أجنبي (بما في ذلك مزدوجو الجنسية — تصريح 24 ساعة)',
                )}
              </label>
              {foreign && (
                <>
                  <Field label={tr(lang, 'Date d’entrée en Algérie', 'Date of entry', 'تاريخ الدخول إلى الجزائر')}>
                    <input className="input" type="date" value={person.entryDate || ''} onChange={(e) => setPerson(index, 'entryDate', e.target.value)} />
                  </Field>
                  <Field label={tr(lang, 'Poste frontière d’entrée', 'Border entry post', 'المركز الحدودي للدخول')}>
                    <input className="input" value={person.borderPost || ''} onChange={(e) => setPerson(index, 'borderPost', e.target.value)} />
                  </Field>
                  <label className="check-row" style={{ gridColumn: '1 / -1' }}>
                    <input
                      type="checkbox"
                      checked={person.etrangerFiche !== false}
                      onChange={(e) => setPerson(index, 'etrangerFiche', e.target.checked)}
                    />
                    {t(lang, 'etrangerPick')}
                  </label>
                </>
              )}
            </div>
          </div>
        )
      })}
    </Modal>
  )
}
