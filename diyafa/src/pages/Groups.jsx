import { useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field, Modal, StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { formatDate, guestName, money } from '../utils.js'
import { printGroupInvoice } from '../reports.js'
import { companySummary } from '../compliance.js'

export default function Groups({ onNew, onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [subTab, setSubTab] = useState('groups')
  const [edit, setEdit] = useState(null)
  const [openId, setOpenId] = useState('')
  const [editCompany, setEditCompany] = useState(null)
  const [openCompanyId, setOpenCompanyId] = useState('')

  const groups = state.groups || []
  const open = groups.find((g) => g.id === openId)
  const companies = state.companies || []
  const openCompany = companies.find((c) => c.id === openCompanyId)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{subTab === 'companies' ? t(lang, 'companiesTab') : t(lang, 'navGroups')}</h1>
          <p>{t(lang, 'groupsHint')}</p>
        </div>
        <div className="row">
          {subTab === 'groups' ? (
            <button className="btn gold" onClick={() => setEdit({ name: '', company: '', nif: '', address: '', phone: '', notes: '' })}>
              <Icon name="plus" size={16} /> {t(lang, 'newGroup')}
            </button>
          ) : (
            <button className="btn gold" onClick={() => setEditCompany({ name: '', contact: '', phone: '', email: '', nif: '', rc: '', address: '', discountPct: 0, paymentTerms: '30j', notes: '' })}>
              <Icon name="plus" size={16} /> {t(lang, 'companyNew')}
            </button>
          )}
        </div>
      </div>

      <div className="tabs underline-tabs" style={{ marginBottom: 14 }}>
        <button className={subTab === 'groups' ? 'on' : ''} onClick={() => setSubTab('groups')}>
          {t(lang, 'groupsTab')} ({groups.length})
        </button>
        <button className={subTab === 'companies' ? 'on' : ''} onClick={() => setSubTab('companies')}>
          {t(lang, 'companiesTab')} ({companies.length})
        </button>
      </div>

      {subTab === 'groups' && (
        <>
          <div className="card">
            <table className="data">
              <thead>
                <tr>
                  <th>{t(lang, 'groupName')}</th>
                  <th>{t(lang, 'company')}</th>
                  <th>{t(lang, 'nif')}</th>
                  <th>{t(lang, 'navReservations')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {groups.length === 0 && <tr><td colSpan={5} className="muted">{t(lang, 'none')}</td></tr>}
                {groups.map((g) => {
                  const stays = state.reservations.filter((r) => r.groupId === g.id)
                  const tot = stays.reduce((s, r) => s + api.folioOf(r).gross, 0)
                  return (
                    <tr key={g.id} className="clickable" onClick={() => setOpenId(g.id)}>
                      <td><b>{g.name}</b></td>
                      <td>{g.company}</td>
                      <td className="num">{g.nif}</td>
                      <td>{stays.length} · {money(tot, lang)}</td>
                      <td>
                        <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); setEdit(g) }}>{t(lang, 'editGuest')}</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {open && (
            <div className="card" style={{ marginTop: 12 }}>
              <div className="card-h">
                {open.name}{open.company ? ` · ${open.company}` : ''}
                <div className="row">
                  <button className="btn sm gold" onClick={() => onNew({ groupId: open.id, source: 'agency' })}>
                    <Icon name="plus" size={14} /> {t(lang, 'addToGroup')}
                  </button>
                  <button className="btn sm ghost" onClick={() => printGroupInvoice(state, open, t, lang)}>
                    <Icon name="print" size={14} /> {t(lang, 'groupInvoice')}
                  </button>
                </div>
              </div>
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'guest')}</th>
                    <th>{t(lang, 'room')}</th>
                    <th>{t(lang, 'stay')}</th>
                    <th className="right">{t(lang, 'totalTtc')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {state.reservations.filter((r) => r.groupId === open.id).map((r) => {
                    const g = api.guestById(r.guestId)
                    const rm = api.roomById(r.roomId)
                    const fo = api.folioOf(r)
                    return (
                      <tr key={r.id} className="clickable" onClick={() => onOpen(r)}>
                        <td><b>{guestName(g)}</b></td>
                        <td>{rm?.number}</td>
                        <td>{formatDate(r.checkIn, lang, { short: true })} → {formatDate(r.checkOut, lang, { short: true })}</td>
                        <td className="right num">{money(fo.gross, lang)}</td>
                        <td><StatusPill status={r.status} lang={lang} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {subTab === 'companies' && (
        <>
          <div className="card">
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'company')}</th>
                    <th>{t(lang, 'companyContact')}</th>
                    <th>{t(lang, 'nif')} / RC</th>
                    <th className="right">{t(lang, 'companyDiscount')}</th>
                    <th>{t(lang, 'companyTerms')}</th>
                    <th className="right">{t(lang, 'stayTotal')}</th>
                    <th className="right">{t(lang, 'due')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {companies.length === 0 && <tr><td colSpan={8} className="muted">{t(lang, 'none')}</td></tr>}
                  {companies.map((c) => {
                    const sum = companySummary(c, state)
                    return (
                      <tr key={c.id} className="clickable" onClick={() => setOpenCompanyId(c.id)}>
                        <td><b>{c.name}</b><div className="tiny muted">{c.address}</div></td>
                        <td>{c.contact || '—'}<div className="tiny muted">{c.phone}</div></td>
                        <td className="tiny num">{c.nif || '—'}{c.rc ? <div>RC: {c.rc}</div> : null}</td>
                        <td className="right num">{c.discountPct ? `−${c.discountPct}%` : '—'}</td>
                        <td>{c.paymentTerms || '30j'}</td>
                        <td className="right num">{money(sum.gross, lang)}<div className="tiny muted">{sum.staysCount} {t(lang, 'stays')}</div></td>
                        <td className="right num">
                          {sum.due > 0 ? <span className="pill due">{money(sum.due, lang)}</span> : <span className="pill good">0</span>}
                        </td>
                        <td>
                          <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); setEditCompany(c) }}>{t(lang, 'editGuest')}</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {openCompany && (
            <div className="card" style={{ marginTop: 12 }}>
              <div className="card-h">
                <span>{openCompany.name}{openCompany.nif ? ` · NIF ${openCompany.nif}` : ''}</span>
                <button
                  className="btn sm gold"
                  onClick={() => onNew({ companyId: openCompany.id, discountPercent: openCompany.discountPct || 0, discountReason: openCompany.name, source: 'agency' })}
                >
                  <Icon name="plus" size={14} /> {t(lang, 'newReservation')}
                </button>
              </div>
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'guest')}</th>
                    <th>{t(lang, 'room')}</th>
                    <th>{t(lang, 'stay')}</th>
                    <th className="right">{t(lang, 'totalTtc')}</th>
                    <th className="right">{t(lang, 'due')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {state.reservations.filter((r) => r.companyId === openCompany.id).length === 0 && (
                    <tr><td colSpan={6} className="muted">{t(lang, 'none')}</td></tr>
                  )}
                  {state.reservations.filter((r) => r.companyId === openCompany.id).map((r) => {
                    const g = api.guestById(r.guestId)
                    const rm = api.roomById(r.roomId)
                    const fo = api.folioOf(r)
                    return (
                      <tr key={r.id} className="clickable" onClick={() => onOpen(r)}>
                        <td><b>{guestName(g)}</b></td>
                        <td>{rm?.number}</td>
                        <td>{formatDate(r.checkIn, lang, { short: true })} → {formatDate(r.checkOut, lang, { short: true })}</td>
                        <td className="right num">{money(fo.gross, lang)}</td>
                        <td className="right num">{fo.due > 0 ? money(fo.due, lang) : '0'}</td>
                        <td><StatusPill status={r.status} lang={lang} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {edit && (
        <GroupEditor
          group={edit}
          onClose={() => setEdit(null)}
          onSaved={(g) => setOpenId(g.id)}
        />
      )}
      {editCompany && (
        <CompanyEditor
          company={editCompany}
          onClose={() => setEditCompany(null)}
          onSaved={(c) => setOpenCompanyId(c.id)}
        />
      )}
    </div>
  )
}

function GroupEditor({ group, onClose, onSaved }) {
  const api = useStore()
  const lang = api.state.lang
  const [form, setForm] = useState(group)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  function save() {
    if (!form.name.trim()) return
    const g = api.upsertGroup(form)
    api.toast(t(lang, 'saved'))
    onSaved?.(g)
    onClose()
  }

  return (
    <Modal
      title={group.id ? t(lang, 'groupName') : t(lang, 'newGroup')}
      onClose={onClose}
      footer={
        <>
          {group.id && (
            <button className="btn danger" onClick={() => { if (confirm(t(lang, 'confirmCancel'))) { api.deleteGroup(group.id); onClose() } }}>{t(lang, 'cancelRes')}</button>
          )}
          <button className="btn ghost" onClick={onClose}>{t(lang, 'cancel')}</button>
          <button className="btn gold" onClick={save}>{t(lang, 'save')}</button>
        </>
      }
    >
      <div className="fields two">
        <Field label={t(lang, 'groupName')}><input className="input" value={form.name} onChange={set('name')} /></Field>
        <Field label={t(lang, 'company')}><input className="input" value={form.company || ''} onChange={set('company')} /></Field>
        <Field label={t(lang, 'nif')}><input className="input" value={form.nif || ''} onChange={set('nif')} /></Field>
        <Field label={t(lang, 'phone')}><input className="input" value={form.phone || ''} onChange={set('phone')} /></Field>
      </div>
      <div style={{ height: 12 }} />
      <Field label={t(lang, 'addressFr')}>
        <input className="input" value={form.address || ''} onChange={set('address')} />
      </Field>
      <div style={{ height: 12 }} />
      <Field label={t(lang, 'notes')}>
        <textarea className="textarea" value={form.notes || ''} onChange={set('notes')} />
      </Field>
    </Modal>
  )
}

function CompanyEditor({ company, onClose, onSaved }) {
  const api = useStore()
  const lang = api.state.lang
  const [form, setForm] = useState(company)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  function save() {
    if (!form.name.trim()) return
    const saved = api.upsertCompany({ ...form, discountPct: Number(form.discountPct) || 0 })
    onSaved?.(saved)
    onClose()
  }

  return (
    <Modal
      title={company.id ? company.name : t(lang, 'companyNew')}
      onClose={onClose}
      footer={
        <>
          {company.id && (
            <button className="btn danger" onClick={() => { if (confirm(t(lang, 'confirmCancel'))) { api.deleteCompany(company.id); onClose() } }}>
              {t(lang, 'delete')}
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>{t(lang, 'cancel')}</button>
          <button className="btn gold" onClick={save}>{t(lang, 'save')}</button>
        </>
      }
    >
      <div className="fields two">
        <Field label={t(lang, 'company')}><input className="input" value={form.name || ''} onChange={set('name')} /></Field>
        <Field label={t(lang, 'companyContact')}><input className="input" value={form.contact || ''} onChange={set('contact')} /></Field>
        <Field label={t(lang, 'phone')}><input className="input" value={form.phone || ''} onChange={set('phone')} /></Field>
        <Field label={t(lang, 'email')}><input className="input" value={form.email || ''} onChange={set('email')} /></Field>
        <Field label={t(lang, 'nif')}><input className="input" value={form.nif || ''} onChange={set('nif')} /></Field>
        <Field label={t(lang, 'companyRc')}><input className="input" value={form.rc || ''} onChange={set('rc')} /></Field>
        <Field label={lang === 'ar' ? 'الرقم الإحصائي (NIS)' : 'NIS'}><input className="input" value={form.nis || ''} onChange={set('nis')} placeholder="000000000000000" /></Field>
        <Field label={lang === 'ar' ? 'المادة الضريبية (AI)' : lang === 'en' ? 'Tax Article (AI)' : "Article d'imposition (AI)"}><input className="input" value={form.ai || ''} onChange={set('ai')} placeholder="16000000000" /></Field>
        <Field label={t(lang, 'companyDiscount')}><input className="input" type="number" min="0" max="100" value={form.discountPct || 0} onChange={set('discountPct')} /></Field>
        <Field label={t(lang, 'companyTerms')}><input className="input" value={form.paymentTerms || '30j'} onChange={set('paymentTerms')} placeholder="30j / virement" /></Field>
      </div>
      <div style={{ height: 12 }} />
      <Field label={t(lang, 'addressFr')}>
        <input className="input" value={form.address || ''} onChange={set('address')} />
      </Field>
      <div style={{ height: 12 }} />
      <Field label={t(lang, 'notes')}>
        <textarea className="textarea" value={form.notes || ''} onChange={set('notes')} />
      </Field>
    </Modal>
  )
}
