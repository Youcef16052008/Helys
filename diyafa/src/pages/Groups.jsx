import { useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field, Modal, StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { formatDate, guestName, money } from '../utils.js'
import { printGroupInvoice } from '../reports.js'

export default function Groups({ onNew, onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [edit, setEdit] = useState(null)
  const [openId, setOpenId] = useState('')

  const groups = state.groups || []
  const open = groups.find((g) => g.id === openId)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navGroups')}</h1>
          <p>{t(lang, 'groupsHint')}</p>
        </div>
        <button className="btn gold" onClick={() => setEdit({ name: '', company: '', nif: '', address: '', phone: '', notes: '' })}>
          <Icon name="plus" size={16} /> {t(lang, 'newGroup')}
        </button>
      </div>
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

      {edit && (
        <GroupEditor
          group={edit}
          onClose={() => setEdit(null)}
          onSaved={(g) => setOpenId(g.id)}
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
