import { useMemo, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { cashReport, formatDate, formatTime, guestName, isDayClosed, money, monthBounds, todayISO, yearBounds } from '../utils.js'
import { canSeeCa } from '../roles.js'
import { printCashPeriod, printCloseDay, printEtrangerFichesPeriod, printPoliceFichesPeriod, printPoliceRegister } from '../reports.js'

const PAY_KEY = { cash: 'payCash', card: 'payCard', transfer: 'payTransfer', cheque: 'payCheque', other: 'payOther' }
const EXP_CAT = {
  food: 'expFood',
  supply: 'expSupply',
  salary: 'expSalary',
  maint: 'expMaint',
  util: 'expUtil',
  other: 'expOther',
}
const INC_CAT = { extra: 'incExtra', other: 'incOther' }

export default function Cash({ onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [mode, setMode] = useState('day')
  const [day, setDay] = useState(state.today || todayISO())
  const [dir, setDir] = useState('out')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [cat, setCat] = useState('food')
  const [nature, setNature] = useState('variable')
  const [note, setNote] = useState('')
  const [moveDate, setMoveDate] = useState(state.today || todayISO())
  const [counted, setCounted] = useState('')

  const { from, to } = mode === 'month' ? monthBounds(day) : mode === 'year' ? yearBounds(day) : { from: day, to: day }
  const rep = useMemo(
    () => cashReport(state, from, to),
    [state.reservations, state.cashMoves, state.restaurantTickets, state.cashOpenings, state.dayCloses, from, to],
  )
  const closed = mode === 'day' && isDayClosed(state, day)
  const admin = state.user?.role === 'admin'

  function doClose() {
    if (!confirm(t(lang, 'closeConfirm', { d: formatDate(day, lang) }))) return
    const real = counted === '' ? rep.theoretical : Number(counted)
    api.closeDay(day, { counted: real, opening: rep.opening })
    setCounted('')
    api.toast(t(lang, 'closeDayOk'))
  }

  const lines = useMemo(() => {
    const payLines = rep.payments.map((p) => {
      const g = api.guestById(p.guestId)
      const rm = api.roomById(p.roomId)
      return {
        ...p,
        label: guestName(g),
        sub: `${t(lang, 'roomNo', { n: rm?.number })} · ${t(lang, PAY_KEY[p.method] || p.method)}`,
      }
    })
    const man = rep.moves.map((m) => ({
      ...m,
      label: m.type === 'out'
        ? t(lang, EXP_CAT[m.cat] || 'expOther')
        : t(lang, INC_CAT[m.cat] || 'incOther'),
      sub: [
        m.type === 'out' ? t(lang, m.nature === 'fixed' || (!m.nature && (m.cat === 'salary' || m.cat === 'util')) ? 'natureFixed' : 'natureVariable') : '',
        t(lang, PAY_KEY[m.method] || m.method),
        m.note,
      ].filter(Boolean).join(' · '),
    }))
    return [...payLines, ...man].sort((a, b) => String(b.date).localeCompare(a.date) || String(b.id).localeCompare(a.id))
  }, [rep, lang, state.guests, state.rooms])

  function addMove() {
    const v = Number(amount)
    if (!v) return
    api.addCash({
      date: moveDate || state.today,
      type: dir,
      kind: dir === 'out' ? 'expense' : 'income',
      cat,
      nature: dir === 'out' ? nature : '',
      method,
      amount: v,
      note: note.trim(),
    })
    setAmount('')
    setNote('')
    api.toast(t(lang, dir === 'out' ? 'expenseOk' : 'incomeOk'))
  }

  const seeCa = canSeeCa(state.user?.role)
  const kpis = [
    mode === 'day' && { cls: 'info', label: 'cashOpening', val: money(rep.opening, lang), sub: t(lang, 'cashOpeningHint') },
    { cls: 'good', label: 'revenue', val: money(rep.entries, lang), sub: `${t(lang, 'payments')} ${money(rep.paid, lang)}` },
    { cls: 'bad', label: 'expFixed', val: money(rep.expFixed, lang), sub: t(lang, 'natureFixed') },
    { cls: 'bad', label: 'expVar', val: money(rep.expVar, lang), sub: t(lang, 'natureVariable') },
    { cls: 'bad', label: 'cashOut', val: money(rep.expenses, lang), sub: t(lang, 'expenses') },
    mode === 'day'
      ? { cls: 'gold', label: 'cashTheoretical', val: money(rep.theoretical, lang), sub: t(lang, 'cashTheoreticalHint') }
      : { cls: 'gold', label: 'cashBalance', val: money(rep.balance, lang), sub: t(lang, 'periodMonth') },
    seeCa && { cls: 'gold', label: 'caPeriod', val: money(rep.ca, lang), sub: t(lang, 'salesNotCash') },
    { cls: 'info', label: 'profit', val: money(seeCa ? rep.profit : rep.cashProfit, lang), sub: t(lang, seeCa ? 'profitHint' : 'profitCashHint') },
  ].filter(Boolean)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navCash')}</h1>
          <p>{seeCa ? t(lang, 'cashHint') : t(lang, 'cashHintRec')}</p>
        </div>
        <div className="row">
          <div className="tabs">
            <button className={mode === 'day' ? 'on' : ''} onClick={() => setMode('day')}>{t(lang, 'periodDay')}</button>
            <button className={mode === 'month' ? 'on' : ''} onClick={() => setMode('month')}>{t(lang, 'periodMonth')}</button>
            <button className={mode === 'year' ? 'on' : ''} onClick={() => setMode('year')}>{t(lang, 'periodYear')}</button>
          </div>
          {mode === 'year' ? (
            <input className="input" type="number" min="2020" max="2100" value={day.slice(0, 4)} onChange={(e) => setDay(`${e.target.value}-01-01`)} style={{ width: 100 }} />
          ) : mode === 'month' ? (
            <input className="input" type="month" value={day.slice(0, 7)} onChange={(e) => setDay(`${e.target.value}-01`)} style={{ width: 160 }} />
          ) : (
            <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: 160 }} />
          )}
          <button className="btn ghost sm" onClick={() => printPoliceRegister(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policeRegister')}
          </button>
          <button className="btn ghost sm" onClick={() => printPoliceFichesPeriod(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'policePrintAll')}
          </button>
          <button className="btn ghost sm" onClick={() => printEtrangerFichesPeriod(state, from, to, t, lang)}>
            <Icon name="print" size={16} /> {t(lang, 'etrangerPrintAll')}
          </button>
          <button className="btn ghost sm" onClick={() => printCashPeriod(state, from, to, t, lang, { seeCa })}>
            <Icon name="print" size={16} /> {t(lang, seeCa ? 'printCashCa' : 'printCash')}
          </button>
          {mode === 'day' && !closed && (
            <>
              <input
                className="input"
                type="number"
                style={{ width: 140 }}
                placeholder={t(lang, 'cashCounted')}
                value={counted}
                onChange={(e) => setCounted(e.target.value)}
              />
              <button className="btn gold sm" onClick={doClose}>{t(lang, 'closeDay')}</button>
            </>
          )}
          {closed && <span className="pill due">{t(lang, 'dayClosedBadge')}</span>}
        </div>
      </div>
      {closed && (
        <p className="tiny muted" style={{ marginBottom: 10 }}>{t(lang, 'closeDayHint')}</p>
      )}

      <div className="kpis">
        {kpis.map((k) => (
          <div key={k.label} className={`kpi ${k.cls}`}>
            <div className="lbl">{t(lang, k.label)}</div>
            <div className="val num">{k.val}</div>
            <div className="sub">{k.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-h">{t(lang, 'cashMoves')}</div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t(lang, 'date')}</th>
                  <th>{t(lang, 'desc')}</th>
                  <th>{t(lang, 'method')}</th>
                  <th className="right">{t(lang, 'cashIn')}</th>
                  <th className="right">{t(lang, 'cashOut')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 && (
                  <tr><td colSpan={6} className="muted">{t(lang, 'none')}</td></tr>
                )}
                {lines.map((l) => (
                  <tr key={l.id} className={l.source === 'folio' ? 'clickable' : ''} onClick={() => l.resId && onOpen?.(api.resById(l.resId))}>
                    <td className="num">{formatDate(l.date, lang, { short: true })}</td>
                    <td>
                      <b>{l.label}</b>
                      <div className="tiny muted">{l.sub}</div>
                    </td>
                    <td>{t(lang, PAY_KEY[l.method] || l.method)}</td>
                    <td className="right num">{l.type === 'in' ? money(l.amount, lang) : '—'}</td>
                    <td className="right num">{l.type === 'out' ? money(l.amount, lang) : '—'}</td>
                    <td>
                      {l.source !== 'folio' && (
                        <button
                          className="btn sm ghost"
                          onClick={(e) => { e.stopPropagation(); api.deleteCash(l.id) }}
                        >
                          <Icon name="x" size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}><b>{t(lang, 'total')}</b></td>
                  <td className="right num"><b>{money(rep.entries, lang)}</b></td>
                  <td className="right num"><b>{money(rep.expenses, lang)}</b></td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-h">{t(lang, 'newMove')}</div>
          <div className="card-b">
          {closed && <p className="tiny" style={{ color: 'var(--bad)', marginBottom: 10 }}>{t(lang, 'dayClosed')}</p>}
            <div className="tabs" style={{ marginBottom: 12 }}>
              <button className={dir === 'in' ? 'on' : ''} onClick={() => { setDir('in'); setCat('extra') }}>{t(lang, 'cashIn')}</button>
              <button className={dir === 'out' ? 'on' : ''} onClick={() => { setDir('out'); setCat('food'); setNature('variable') }}>{t(lang, 'cashOut')}</button>
            </div>
            <div className="fields">
              <div className="fields two">
                <Field label={t(lang, 'date')}>
                  <input className="input" type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
                </Field>
                <Field label={t(lang, 'amount')}>
                  <input className="input" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </Field>
              </div>
              <div className="fields two">
                <Field label={t(lang, dir === 'out' ? 'expenses' : 'incomeCat')}>
                  <select className="select" value={cat} onChange={(e) => {
                    const k = e.target.value
                    setCat(k)
                    if (dir === 'out') setNature(k === 'salary' || k === 'util' ? 'fixed' : 'variable')
                  }}>
                    {Object.keys(dir === 'out' ? EXP_CAT : INC_CAT).map((k) => (
                      <option key={k} value={k}>{t(lang, (dir === 'out' ? EXP_CAT : INC_CAT)[k])}</option>
                    ))}
                  </select>
                </Field>
                {dir === 'out' && (
                  <Field label={t(lang, 'expNature')}>
                    <select className="select" value={nature} onChange={(e) => setNature(e.target.value)}>
                      <option value="fixed">{t(lang, 'natureFixed')}</option>
                      <option value="variable">{t(lang, 'natureVariable')}</option>
                    </select>
                  </Field>
                )}
                <Field label={t(lang, 'method')}>
                  <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
                    {['cash', 'card', 'other', 'transfer', 'cheque'].map((p) => (
                      <option key={p} value={p}>{t(lang, PAY_KEY[p])}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label={t(lang, 'notes')}>
                <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t(lang, 'cashNotePh')} />
              </Field>
              <button className={`btn ${dir === 'out' ? 'danger' : 'good'}`} onClick={addMove} disabled={isDayClosed(state, moveDate)}>
                {dir === 'out' ? t(lang, 'addExpense') : t(lang, 'addIncome')}
              </button>
            </div>
            {mode === 'day' && !closed && (
              <Field label={t(lang, 'cashOpening')}>
                <input
                  className="input"
                  type="number"
                  value={rep.opening}
                  onChange={(e) => api.setCashOpening(day, e.target.value)}
                />
              </Field>
            )}
            <p className="tiny muted" style={{ marginTop: 12 }}>{t(lang, 'cashAutoPay')}</p>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'closes')}</div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'date')}</th>
                <th>{t(lang, 'users')}</th>
                <th className="right">{t(lang, 'cashIn')}</th>
                <th className="right">{t(lang, 'cashOut')}</th>
                <th className="right">{t(lang, 'cashTheoretical')}</th>
                <th className="right">{t(lang, 'cashCounted')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {(state.dayCloses || []).length === 0 && (
                <tr><td colSpan={7} className="muted">{t(lang, 'none')}</td></tr>
              )}
              {(state.dayCloses || []).slice(0, 20).map((c) => (
                <tr key={c.id}>
                  <td>
                    <b>{formatDate(c.date, lang)}</b>
                    <div className="tiny muted">{formatTime(c.at, lang)}</div>
                  </td>
                  <td>{c.userName}{c.reopened ? ` · ${t(lang, 'reopenDay')}` : ''}</td>
                  <td className="right num">{money(c.entries, lang)}</td>
                  <td className="right num">{money(c.expenses, lang)}</td>
                  <td className="right num">{money(c.theoretical ?? c.balance, lang)}</td>
                  <td className="right num">{money(c.counted ?? c.balance, lang)}</td>
                  <td>
                    <div className="row">
                      <button className="btn sm ghost" onClick={() => printCloseDay(c, state, t, lang)}>{t(lang, 'print')}</button>
                      {admin && !c.reopened && (
                        <button
                          className="btn sm ghost"
                          onClick={() => { if (confirm(t(lang, 'reopenConfirm'))) { api.reopenDay(c.id); api.toast(t(lang, 'reopenDay')) } }}
                        >
                          {t(lang, 'reopenDay')}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
