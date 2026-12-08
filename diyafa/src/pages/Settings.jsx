import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { can } from '../roles.js'
import { formatTime, isGuestRoom, money, uid, readHotelLogo } from '../utils.js'
import { listSnaps } from '../backup.js'
import { downloadExcel, downloadPdfReport } from '../reports.js'
import { bookLink, fetchIcs, parseIcs, waDigits } from '../ical.js'
import { hasSync, makeSyncCode, syncIps, syncPull, syncStartHub } from '../sync.js'
import { COLOR_THEMES, normalizeColorTheme } from '../colorThemes.js'

export default function Settings() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [s, setS] = useState(state.settings)
  const [types, setTypes] = useState(state.roomTypes)
  const [services, setServices] = useState(state.services)
  const [users, setUsers] = useState((state.users || []).filter((u) => ['admin', 'reception', 'accountant', 'restaurant', 'housekeeping', 'maintenance'].includes(u.role)))
  const [meName, setMeName] = useState(state.user?.name || '')
  const [meUser, setMeUser] = useState(state.user?.username || '')
  const [mePass, setMePass] = useState(state.user?.password || '')
  const [tab, setTab] = useState('hotel')
  const fileRef = useRef()
  const logoRef = useRef()

  const admin = state.user?.role === 'admin'
  const canWrite = can(state.user?.role, 'settingsWrite')
  const currentColorTheme = normalizeColorTheme(state.settings?.colorTheme ?? s.colorTheme)

  function chooseColorTheme(id) {
    if (!canWrite) return
    const colorTheme = normalizeColorTheme(id)
    if (colorTheme === currentColorTheme) return
    setS((prev) => ({ ...prev, colorTheme }))
    api.dispatch({ type: 'SET_SETTINGS', settings: { colorTheme } })
  }

  function saveHotel(silent) {
    api.dispatch({ type: 'SET_SETTINGS', settings: s })
    api.dispatch({ type: 'SET_ROOM_TYPES', roomTypes: types })
    api.dispatch({ type: 'SET_SERVICES', services })
    if (admin) api.dispatch({ type: 'SET_USERS', users })
    if (!silent) api.toast(t(lang, 'settingsSaved'))
  }

  const skipSave = useRef(true)
  useEffect(() => {
    if (skipSave.current) {
      skipSave.current = false
      return
    }
    if (!canWrite) return undefined
    const id = setTimeout(() => saveHotel(true), 700)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, types, services, users])

  function onImport(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result)
        api.importData(data)
      } catch {
        api.toast(t(lang, 'invalidFile'))
      }
    }
    reader.readAsText(file)
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navSettings')}</h1>
          <p>{t(lang, 'version')}</p>
        </div>
        {canWrite && <button className="btn gold" onClick={() => saveHotel()}>{t(lang, 'save')}</button>}
      </div>

      <div className="tabs" style={{ marginBottom: 14 }}>
        <button type="button" className={tab === 'hotel' ? 'on' : ''} onClick={() => setTab('hotel')}>{t(lang, 'hotel')}</button>
        <button type="button" className={tab === 'prices' ? 'on' : ''} onClick={() => setTab('prices')}>{t(lang, 'tabPrices')}</button>
        {admin && <button type="button" className={tab === 'team' ? 'on' : ''} onClick={() => setTab('team')}>{t(lang, 'users')}</button>}
      </div>

      {tab === 'hotel' && (
      <div>
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="card-h">{t(lang, 'myAccount')}</div>
        <div className="card-b fields">
          <p className="tiny muted">{t(lang, 'usersHint')}</p>
          <div className="fields two">
            <Field label={t(lang, 'displayName')}>
              <input className="input" value={meName} onChange={(e) => setMeName(e.target.value)} />
            </Field>
            <Field label={t(lang, 'usernameField')}>
              <input className="input" value={meUser} onChange={(e) => setMeUser(e.target.value)} />
            </Field>
          </div>
          <Field label={t(lang, 'newPassword')}>
            <input className="input" value={mePass} onChange={(e) => setMePass(e.target.value)} />
          </Field>
          <button
            type="button"
            className="btn gold sm"
            onClick={() => api.patchMe({ name: meName, username: meUser, password: mePass })}
          >
            {t(lang, 'save')}
          </button>
        </div>
      </div>
      <div className="card palette-settings-card" style={{ marginBottom: 12 }}>
        <div className="card-h">{t(lang, 'colorThemeTitle')}</div>
        <div className="card-b">
          <p className="tiny muted palette-help">{t(lang, 'colorThemeHint')}</p>
          <div className="palette-grid">
            {COLOR_THEMES.map((palette) => {
              const selected = currentColorTheme === palette.id
              return (
                <button
                  key={palette.id}
                  type="button"
                  className={`palette-choice ${selected ? 'selected' : ''}`}
                  aria-pressed={selected}
                  disabled={!canWrite}
                  onClick={() => chooseColorTheme(palette.id)}
                >
                  <span className="palette-swatches" aria-hidden="true">
                    {palette.swatches.map((color) => <i key={color} style={{ backgroundColor: color }} />)}
                  </span>
                  <span className="palette-choice-footer">
                    <b>{t(lang, palette.labelKey)}</b>
                    {selected && (
                      <span className="palette-selected">
                        <Icon name="check" size={14} /> {t(lang, 'paletteSelected')}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <div className="card-h">{t(lang, 'hotel')}</div>
          <div className="card-b fields">
            <div className="logo-pick">
              <img className="hotel-logo-preview" src={s.logo || './logo.png'} alt="" />
              <div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{t(lang, 'hotelLogo')}</div>
                <p className="tiny muted" style={{ marginBottom: 8 }}>{t(lang, 'hotelLogoHint')}</p>
                <div className="row">
                  <button type="button" className="btn sm ghost" onClick={() => logoRef.current?.click()}>{t(lang, 'changeLogo')}</button>
                  {s.logo && (
                    <button type="button" className="btn sm ghost" onClick={() => setS({ ...s, logo: '' })}>{t(lang, 'removeLogo')}</button>
                  )}
                </div>
                <input
                  ref={logoRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    try {
                      const data = await readHotelLogo(file)
                      setS({ ...s, logo: data })
                    } catch {
                      api.toast(t(lang, 'logoBad'))
                    }
                  }}
                />
              </div>
            </div>
            <div className="fields two">
              <Field label={t(lang, 'hotelNameFr')}><input className="input" value={s.hotelNameFr} onChange={(e) => setS({ ...s, hotelNameFr: e.target.value })} /></Field>
              <Field label={t(lang, 'hotelNameAr')}><input className="input" value={s.hotelNameAr} onChange={(e) => setS({ ...s, hotelNameAr: e.target.value })} /></Field>
            </div>
            <Field label={t(lang, 'addressFr')}><input className="input" value={s.addressFr} onChange={(e) => setS({ ...s, addressFr: e.target.value })} /></Field>
            <Field label={t(lang, 'addressAr')}><input className="input" value={s.addressAr} onChange={(e) => setS({ ...s, addressAr: e.target.value })} /></Field>
            <div className="fields two">
              <Field label={t(lang, 'phone')}><input className="input" value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} /></Field>
              <Field label={t(lang, 'email')}><input className="input" value={s.email} onChange={(e) => setS({ ...s, email: e.target.value })} /></Field>
            </div>
            <div className="fields two">
              <Field label={t(lang, 'checkInTime')}><input className="input" value={s.checkInTime} onChange={(e) => setS({ ...s, checkInTime: e.target.value })} /></Field>
              <Field label={t(lang, 'checkOutTime')}><input className="input" value={s.checkOutTime} onChange={(e) => setS({ ...s, checkOutTime: e.target.value })} /></Field>
            </div>
            <div className="fields two">
              <Field label={t(lang, 'wizStars')}>
                <select className="select" value={s.stars || 3} onChange={(e) => setS({ ...s, stars: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{t(lang, 'starsLabel', { n })}</option>
                  ))}
                </select>
              </Field>
              <Field label={t(lang, 'tableCount')}>
                <input className="input" type="number" min="1" max="80" value={s.tableCount || 12} onChange={(e) => setS({ ...s, tableCount: Number(e.target.value) || 12 })} />
              </Field>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-h">{t(lang, 'backup')}</div>
          <div className="card-b">
            <p>{t(lang, 'aboutText')}</p>
            <p style={{ marginTop: 8 }}>{t(lang, 'diskSaved')}</p>
            {state.diskPath ? (
              <p className="tiny num" style={{ marginTop: 4 }}>{t(lang, 'diskFile')} : {state.diskPath}</p>
            ) : (
              <p className="tiny muted" style={{ marginTop: 4 }}>{t(lang, 'diskBrowser')}</p>
            )}
            <p className="tiny muted" style={{ marginTop: 8 }}>{t(lang, 'autoBackupHint')}</p>
            <p className="tiny muted">{t(lang, 'restoreHelp')}</p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={s.autoBackup !== false}
                onChange={(e) => {
                  const autoBackup = e.target.checked
                  setS({ ...s, autoBackup })
                  api.dispatch({ type: 'SET_SETTINGS', settings: { ...s, autoBackup } })
                }}
              />
              {t(lang, 'autoBackup')}
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={s.autoDownload !== false}
                onChange={(e) => {
                  const autoDownload = e.target.checked
                  setS({ ...s, autoDownload })
                  api.dispatch({ type: 'SET_SETTINGS', settings: { ...s, autoDownload } })
                }}
              />
              {t(lang, 'autoDownload')}
            </label>
            <p className="tiny muted">{t(lang, 'autoDownloadHint')}</p>
            <p className="tiny" style={{ marginTop: 8 }}>
              {t(lang, 'lastBackup', { t: state.lastBackupAt ? formatTime(state.lastBackupAt, lang) : t(lang, 'never') })}
            </p>

            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn gold" onClick={() => { api.exportData(); api.toast(t(lang, 'backupOk')) }}>
                <Icon name="download" size={16} /> {t(lang, 'backupNow')}
              </button>
              <button className="btn ghost" onClick={() => { downloadExcel(state, t, lang); api.toast(t(lang, 'excelOk')) }}>
                {t(lang, 'exportExcel')}
              </button>
              <button className="btn ghost" onClick={() => { downloadPdfReport(state, t, lang); api.toast(t(lang, 'pdfReportOk')) }}>
                {t(lang, 'exportPdf')}
              </button>
              <button className="btn ghost" onClick={() => fileRef.current?.click()}>
                <Icon name="upload" size={16} /> {t(lang, 'importData')}
              </button>
              <input ref={fileRef} type="file" accept="application/json" hidden onChange={onImport} />
            </div>
            <div style={{ marginTop: 16 }}>
              <div className="tiny" style={{ fontWeight: 700, marginBottom: 8 }}>{t(lang, 'autoSnaps')}</div>
              {listSnaps().length === 0 && <p className="tiny muted">{t(lang, 'snapEmpty')}</p>}
              {listSnaps().map((snap) => (
                <div className="list-item" key={snap.id}>
                  <div className="grow">
                    <b>{formatTime(snap.at, lang)}</b>
                    <span>{t(lang, 'snapMeta', { res: snap.nRes, g: snap.nGuests })}</span>
                  </div>
                  <button
                    className="btn sm ghost"
                    onClick={() => {
                      if (!confirm(t(lang, 'restoreSnapConfirm'))) return
                      api.restoreSnap(snap.id)
                    }}
                  >
                    {t(lang, 'restoreSnap')}
                  </button>
                </div>
              ))}
            </div>
            {admin && (
              <div style={{ marginTop: 18 }}>
                <div className="tiny" style={{ color: 'var(--bad)', marginBottom: 8 }}>{t(lang, 'dangerZone')}</div>
                <div className="row">
                  <button
                    className="btn ghost"
                    onClick={() => { if (confirm(t(lang, 'newHotelConfirm'))) api.setPage('wizard') }}
                  >
                    {t(lang, 'newHotel')}
                  </button>
                  <button
                    className="btn danger"
                    onClick={() => { if (confirm(t(lang, 'resetConfirm'))) api.reset() }}
                  >
                    {t(lang, 'resetDemo')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <OnlineCard />
      {canWrite && <SyncCard s={s} setS={setS} saveHotel={saveHotel} />}

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'taxCard')}</div>
        <div className="card-b fields">
          <p className="tiny muted">{t(lang, 'taxHint')}</p>
          <label className="check-row">
            <input
              type="checkbox"
              checked={s.taxEnabled !== false}
              onChange={(e) => setS({ ...s, taxEnabled: e.target.checked })}
            />
            {t(lang, 'applyVat')}
          </label>
          {s.taxEnabled !== false && (
            <>
              <Field label={t(lang, 'taxRate')}>
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={s.taxRate ?? ''}
                  onChange={(e) => setS({ ...s, taxRate: e.target.value === '' ? 0 : Number(e.target.value) })}
                  placeholder={t(lang, 'taxRatePh')}
                />
              </Field>
              <p className="tiny muted">{t(lang, 'taxRateHint')}</p>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {[0, 9, 19].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`btn sm ${Number(s.taxRate) === n ? 'gold' : 'ghost'}`}
                    onClick={() => setS({ ...s, taxRate: n })}
                  >
                    {n} %
                  </button>
                ))}
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={s.taxIncluded !== false}
                  onChange={(e) => setS({ ...s, taxIncluded: e.target.checked })}
                />
                {t(lang, 'vatIncl')}
              </label>
              <p className="tiny muted">{t(lang, 'pricesAreTtc')}</p>
            </>
          )}
          <label className="check-row" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={s.stayTaxEnabled !== false}
              onChange={(e) => setS({ ...s, stayTaxEnabled: e.target.checked })}
            />
            {t(lang, 'applyStayTax')}
          </label>
          {s.stayTaxEnabled !== false && (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {[0, 50, 100, 200].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`btn sm ${Number(s.stayTax) === n ? 'gold' : 'ghost'}`}
                  onClick={() => setS({ ...s, stayTax: n })}
                >
                  {n} DA
                </button>
              ))}
              <Field label={t(lang, 'stayTaxUnit')}>
                <input
                  className="input"
                  type="number"
                  min="0"
                  value={s.stayTax || 0}
                  onChange={(e) => setS({ ...s, stayTax: Number(e.target.value) })}
                  style={{ width: 120 }}
                />
              </Field>
            </div>
          )}
          <label className="check-row" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={s.stampDutyEnabled === true}
              onChange={(e) => setS({
                ...s,
                stampDutyEnabled: e.target.checked,
                stampDutyRate: e.target.checked ? (Number(s.stampDutyRate) || 1) : (s.stampDutyRate || 0),
              })}
            />
            {t(lang, 'applyStampDuty')}
          </label>
          <p className="tiny muted">{t(lang, 'stampDutyHintSet')}</p>
          {s.stampDutyEnabled === true && (
            <>
              <div className="fields two">
                <Field label={t(lang, 'stampDutyRate')}>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={s.stampDutyRate ?? ''}
                    onChange={(e) => setS({ ...s, stampDutyRate: e.target.value === '' ? 0 : Number(e.target.value) })}
                    placeholder="1"
                  />
                </Field>
                <Field label={t(lang, 'stampDutyAmount')}>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="1"
                    value={s.stampDutyAmount ?? ''}
                    onChange={(e) => setS({ ...s, stampDutyAmount: e.target.value === '' ? 0 : Number(e.target.value) })}
                    placeholder="0"
                  />
                </Field>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {[0, 1, 2].map((n) => (
                  <button
                    key={`p${n}`}
                    type="button"
                    className={`btn sm ${Number(s.stampDutyRate) === n ? 'gold' : 'ghost'}`}
                    onClick={() => setS({ ...s, stampDutyRate: n })}
                  >
                    {n} %
                  </button>
                ))}
                {[0, 50, 100, 200].map((n) => (
                  <button
                    key={`a${n}`}
                    type="button"
                    className={`btn sm ${Number(s.stampDutyAmount) === n ? 'gold' : 'ghost'}`}
                    onClick={() => setS({ ...s, stampDutyAmount: n })}
                  >
                    {n} DA
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      </div>
      )}

      {tab === 'prices' && (
      <div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">
          {t(lang, 'roomTypes')}
          <button className="btn sm ghost" onClick={() => setTypes([...types, { id: uid('tp'), nameFr: '', nameAr: '', capacity: 2, baseRate: 8000, singleRate: 0, weekendRate: 0, seasonRate: 0, color: '#3d6b54' }])}>
            {t(lang, 'addType')}
          </button>
        </div>
        <p className="tiny muted" style={{ padding: '8px 14px 0' }}>{t(lang, 'pricesAreTtc')}</p>
        <table className="data">
          <thead>
            <tr>
              <th>{t(lang, 'nameFr')}</th>
              <th>{t(lang, 'nameAr')}</th>
              <th>{t(lang, 'capacity')}</th>
              <th className="right">{t(lang, 'baseRate')}</th>
              <th className="right">{t(lang, 'singleRate')}</th>
              <th className="right">{t(lang, 'weekendRate')}</th>
              <th className="right">{t(lang, 'seasonRate')}</th>
            </tr>
          </thead>
          <tbody>
            {types.map((tp, i) => (
              <tr key={tp.id}>
                <td><input className="input" value={tp.nameFr} onChange={(e) => setTypes(types.map((x, j) => j === i ? { ...x, nameFr: e.target.value } : x))} /></td>
                <td><input className="input" value={tp.nameAr} onChange={(e) => setTypes(types.map((x, j) => j === i ? { ...x, nameAr: e.target.value } : x))} /></td>
                <td><input className="input" type="number" value={tp.capacity} onChange={(e) => setTypes(types.map((x, j) => j === i ? { ...x, capacity: Number(e.target.value) } : x))} /></td>
                <td><input className="input" type="number" value={tp.baseRate} onChange={(e) => setTypes(types.map((x, j) => j === i ? { ...x, baseRate: Number(e.target.value) } : x))} /></td>
                <td><input className="input" type="number" value={tp.singleRate || 0} onChange={(e) => setTypes(types.map((x, j) => j === i ? { ...x, singleRate: Number(e.target.value) } : x))} /></td>
                <td><input className="input" type="number" value={tp.weekendRate || 0} onChange={(e) => setTypes(types.map((x, j) => j === i ? { ...x, weekendRate: Number(e.target.value) } : x))} /></td>
                <td><input className="input" type="number" value={tp.seasonRate || 0} onChange={(e) => setTypes(types.map((x, j) => j === i ? { ...x, seasonRate: Number(e.target.value) } : x))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'roomPrices')}</div>
        <div className="table-wrap">
          <p className="tiny muted" style={{ padding: '8px 14px 0' }}>{t(lang, 'roomPriceHint')}</p>
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'room')}</th>
                <th>{t(lang, 'roomType')}</th>
                <th className="right">{t(lang, 'nightlyRate')}</th>
              </tr>
            </thead>
            <tbody>
              {(state.rooms || []).filter(isGuestRoom).sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true })).map((rm) => {
                const tp = types.find((x) => x.id === rm.typeId)
                const name = lang === 'ar' ? (tp?.nameAr || tp?.nameFr) : (tp?.nameFr || tp?.nameAr)
                return (
                  <tr key={rm.id}>
                    <td><b>{rm.number}</b></td>
                    <td>{name || '—'}</td>
                    <td>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        placeholder={String(tp?.baseRate || '')}
                        value={rm.nightlyRate || ''}
                        onChange={(e) => {
                          const raw = e.target.value
                          api.setRoom({ id: rm.id, nightlyRate: raw === '' ? 0 : Number(raw) })
                        }}
                        disabled={!canWrite}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">
          {t(lang, 'remises')}
          <button
            className="btn sm ghost"
            onClick={() => setS({ ...s, remises: [...(s.remises || []), { id: uid('rm'), nameFr: '', nameAr: '', percent: 10, amount: 0 }] })}
          >
            {t(lang, 'addRemise')}
          </button>
        </div>
        <div className="card-b">
          <p className="tiny muted">{t(lang, 'remisesHint')}</p>
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'nameFr')}</th>
                <th>{t(lang, 'nameAr')}</th>
                <th className="right">{t(lang, 'discountPct')}</th>
                <th className="right">{t(lang, 'discountAmt')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {(s.remises || []).length === 0 && (
                <tr><td colSpan={5} className="muted">{t(lang, 'none')}</td></tr>
              )}
              {(s.remises || []).map((r, i) => (
                <tr key={r.id}>
                  <td><input className="input" value={r.nameFr || ''} onChange={(e) => setS({ ...s, remises: s.remises.map((x, j) => j === i ? { ...x, nameFr: e.target.value } : x) })} placeholder="Groupe, fidélité…" /></td>
                  <td><input className="input" value={r.nameAr || ''} onChange={(e) => setS({ ...s, remises: s.remises.map((x, j) => j === i ? { ...x, nameAr: e.target.value } : x) })} /></td>
                  <td><input className="input" type="number" min="0" max="100" value={r.percent || 0} onChange={(e) => setS({ ...s, remises: s.remises.map((x, j) => j === i ? { ...x, percent: Number(e.target.value) } : x) })} /></td>
                  <td><input className="input" type="number" min="0" value={r.amount || 0} onChange={(e) => setS({ ...s, remises: s.remises.map((x, j) => j === i ? { ...x, amount: Number(e.target.value) } : x) })} /></td>
                  <td>
                    <button className="btn sm ghost" onClick={() => setS({ ...s, remises: s.remises.filter((_, j) => j !== i) })}>{t(lang, 'delete')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'rateCard')}</div>
        <div className="card-b fields">
          <p className="tiny muted">{t(lang, 'rateHint')}</p>
          <p className="tiny muted">{t(lang, 'dzWeekend')}</p>
          <div className="fields four">
            <Field label={t(lang, 'weekendPct')}>
              <input className="input" type="number" min="0" max="100" value={s.weekendPct || 0} onChange={(e) => setS({ ...s, weekendPct: Number(e.target.value) })} />
            </Field>
            <Field label={t(lang, 'seasonPct')}>
              <input className="input" type="number" min="0" max="100" value={s.seasonPct || 0} onChange={(e) => setS({ ...s, seasonPct: Number(e.target.value) })} />
            </Field>
            <Field label={t(lang, 'seasonFrom')}>
              <input className="input" type="text" placeholder="06-15" value={s.seasonFrom || ''} onChange={(e) => setS({ ...s, seasonFrom: e.target.value })} />
            </Field>
            <Field label={t(lang, 'seasonTo')}>
              <input className="input" type="text" placeholder="09-15" value={s.seasonTo || ''} onChange={(e) => setS({ ...s, seasonTo: e.target.value })} />
            </Field>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'feeCard')}</div>
        <div className="card-b fields">
          <p className="tiny muted">{t(lang, 'feeHint')}</p>
          <div className="fields four">
            <Field label={t(lang, 'earlyFee')}>
              <input className="input" type="number" min="0" value={s.earlyCheckInFee || 0} onChange={(e) => setS({ ...s, earlyCheckInFee: Number(e.target.value) })} />
            </Field>
            <Field label={t(lang, 'lateFee')}>
              <input className="input" type="number" min="0" value={s.lateCheckOutFee || 0} onChange={(e) => setS({ ...s, lateCheckOutFee: Number(e.target.value) })} />
            </Field>
            <Field label={t(lang, 'cancelFeePct')}>
              <input className="input" type="number" min="0" max="100" value={s.cancelFeePct || 0} onChange={(e) => setS({ ...s, cancelFeePct: Number(e.target.value) })} />
            </Field>
            <Field label={t(lang, 'noShowFeePct')}>
              <input className="input" type="number" min="0" max="200" value={s.noShowFeePct ?? 100} onChange={(e) => setS({ ...s, noShowFeePct: Number(e.target.value) })} />
            </Field>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">
          {t(lang, 'services')}
          <button className="btn sm ghost" onClick={() => setServices([...services, { id: uid('s'), group: 'fb', nameFr: '', nameAr: '', price: 0 }])}>
            {t(lang, 'addService')}
          </button>
        </div>
        <table className="data">
          <thead>
            <tr>
              <th>{t(lang, 'group')}</th>
              <th>{t(lang, 'nameFr')}</th>
              <th>{t(lang, 'nameAr')}</th>
              <th className="right">{t(lang, 'price')}</th>
            </tr>
          </thead>
          <tbody>
            {services.map((sv, i) => (
              <tr key={sv.id}>
                <td>
                  <select className="select" value={sv.group || 'service'} onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, group: e.target.value } : x))}>
                    <option value="fb">{t(lang, 'groupFb')}</option>
                    <option value="service">{t(lang, 'groupService')}</option>
                  </select>
                </td>
                <td><input className="input" value={sv.nameFr} onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, nameFr: e.target.value } : x))} /></td>
                <td><input className="input" value={sv.nameAr} onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, nameAr: e.target.value } : x))} /></td>
                <td><input className="input" type="number" value={sv.price} onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, price: Number(e.target.value) } : x))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="card-b tiny muted">{t(lang, 'includingTax')} · ex. {money(1200, lang)}</div>
      </div>
      </div>
      )}

      {tab === 'team' && admin && (
        <>
        <div className="card" style={{ marginTop: 12 }}>
          <div className="card-h">
            {t(lang, 'users')}
            <button className="btn sm ghost" onClick={() => setUsers([...users, { id: uid('u'), username: '', password: '', name: '', role: 'reception' }])}>
              {t(lang, 'addUser')}
            </button>
          </div>
          <p className="tiny muted" style={{ padding: '8px 14px 0' }}>{t(lang, 'usersHint')}</p>
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'displayName')}</th>
                <th>{t(lang, 'usernameField')}</th>
                <th>{t(lang, 'newPassword')}</th>
                <th>{t(lang, 'role')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u, i) => (
                <tr key={u.id}>
                  <td><input className="input" value={u.name} onChange={(e) => setUsers(users.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /></td>
                  <td><input className="input" value={u.username} onChange={(e) => setUsers(users.map((x, j) => j === i ? { ...x, username: e.target.value } : x))} /></td>
                  <td><input className="input" value={u.password} onChange={(e) => setUsers(users.map((x, j) => j === i ? { ...x, password: e.target.value } : x))} /></td>
                  <td>
                    <select className="select" value={u.role} onChange={(e) => setUsers(users.map((x, j) => j === i ? { ...x, role: e.target.value } : x))}>
                      <option value="admin">{t(lang, 'roleAdmin')}</option>
                      <option value="reception">{t(lang, 'roleReception')}</option>
                      <option value="accountant">{t(lang, 'roleAccountant')}</option>
                      <option value="restaurant">{t(lang, 'roleRestaurant')}</option>
                      <option value="housekeeping">{t(lang, 'roleHousekeeping')}</option>
                      <option value="maintenance">{t(lang, 'roleMaintenance')}</option>
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={() => {
                        const next = users.filter((_, j) => j !== i)
                        if (!next.some((x) => x.role === 'admin')) {
                          api.toast(t(lang, 'lastAdmin'))
                          return
                        }
                        setUsers(next)
                      }}
                    >
                      {t(lang, 'removeUser')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'accessMatrix')}</div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th></th>
                <th>{t(lang, 'roleAdmin')}</th>
                <th>{t(lang, 'roleReception')}</th>
                <th>{t(lang, 'roleHousekeeping')}</th>
                <th>{t(lang, 'roleMaintenance')}</th>
                <th>{t(lang, 'roleAccountant')}</th>
                <th>{t(lang, 'roleRestaurant')}</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['spaceReception', '●', '●', '●', '●', '—', '—'],
                ['spaceAdmin', '●', '—', '—', '—', '●', '—'],
                ['spaceRestaurant', '●', '—', '—', '—', '—', '●'],
                ['navFront', '●', '●', '—', '—', '—', '—'],
                ['navBilling', '●', '●', '—', '—', '●', '—'],
                ['navCash', '●', '●', '—', '—', '●', '—'],
                ['caToday', '●', '—', '—', '—', '●', '—'],
                ['profit', '●', '—', '—', '—', '●', '—'],
                ['navRooms', '●', '●', '●', '—', '—', '—'],
                ['navMaintenance', '●', '●', '●', '●', '—', '●'],
                ['users', '●', '—', '—', '—', '—', '—'],
              ].map((row) => (
                <tr key={row[0]}>
                  <td>{t(lang, row[0])}</td>
                  <td>{row[1]}</td>
                  <td>{row[2]}</td>
                  <td>{row[3]}</td>
                  <td>{row[4]}</td>
                  <td>{row[5]}</td>
                  <td>{row[6]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">{t(lang, 'auditLog')} · {(state.audit || []).length}</div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'date')}</th>
                <th>{t(lang, 'users')}</th>
                <th>{t(lang, 'action')}</th>
                <th>{t(lang, 'desc')}</th>
              </tr>
            </thead>
            <tbody>
              {(state.audit || []).length === 0 && (
                <tr><td colSpan={4} className="muted">{t(lang, 'auditEmpty')}</td></tr>
              )}
              {(state.audit || []).slice(0, 80).map((a) => (
                <tr key={a.id}>
                  <td className="num">{formatTime(a.at, lang)}</td>
                  <td>{a.userName || '—'}</td>
                  <td>{t(lang, `audit_${a.action}`) === `audit_${a.action}` ? a.action : t(lang, `audit_${a.action}`)}</td>
                  <td className="tiny muted">{a.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  )
}

function OnlineCard() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const icsRef = useRef()
  const [icsRoom, setIcsRoom] = useState('')
  const [busy, setBusy] = useState(false)
  const rooms = [...(state.rooms || [])]
    .filter(isGuestRoom)
    .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }))
  const link = bookLink()
  const hotel = lang === 'ar' ? state.settings.hotelNameAr : state.settings.hotelNameFr

  async function importText(roomId, text) {
    const events = parseIcs(text)
    if (!events.length) {
      api.toast(t(lang, 'icalEmpty'))
      return
    }
    api.syncIcal(roomId, events)
  }

  async function importUrl(room) {
    const url = String(room.icalUrl || '').trim()
    if (!url) return
    setBusy(true)
    const r = await fetchIcs(url)
    setBusy(false)
    if (!r.ok) {
      api.toast(t(lang, r.error === 'cors' ? 'icalCors' : 'icalEmpty'))
      return
    }
    await importText(room.id, r.text)
  }

  function copy() {
    try {
      navigator.clipboard.writeText(link)
      api.toast(t(lang, 'copied'))
    } catch {
      api.toast(link)
    }
  }

  function shareWa() {
    const digits = waDigits(state.settings.phone)
    const msg = encodeURIComponent(`${hotel || 'HELYS'}\n${t(lang, 'bookTitle')}\n${link}`)
    window.open(digits ? `https://wa.me/${digits}?text=${msg}` : `https://wa.me/?text=${msg}`, '_blank')
  }

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-h">{t(lang, 'onlineCard')}</div>
      <div className="card-b">
        <p>{t(lang, 'bookHint')}</p>
        <p className="tiny muted" style={{ marginTop: 6 }}>{t(lang, 'icalHint')}</p>
        <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <input className="input" readOnly value={link} style={{ flex: 1, minWidth: 220 }} />
          <button type="button" className="btn gold" onClick={copy}>{t(lang, 'copyLink')}</button>
          <button type="button" className="btn ghost" onClick={() => { window.location.hash = '#/reserver' }}>{t(lang, 'bookOpen')}</button>
          <button type="button" className="btn ghost" onClick={shareWa}>{t(lang, 'bookWhatsapp')}</button>
        </div>
        <div className="tiny" style={{ fontWeight: 700, margin: '16px 0 8px' }}>{t(lang, 'icalTitle')}</div>
        <table className="data">
          <thead>
            <tr>
              <th>{t(lang, 'room')}</th>
              <th>{t(lang, 'icalUrl')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((room) => (
              <tr key={room.id}>
                <td><b>{room.number}</b></td>
                <td>
                  <input
                    className="input"
                    placeholder="https://ical.booking.com/…"
                    value={room.icalUrl || ''}
                    onChange={(e) => api.setRoom({ ...room, icalUrl: e.target.value })}
                  />
                </td>
                <td>
                  <div className="row">
                    <button type="button" className="btn sm ghost" disabled={busy || !room.icalUrl} onClick={() => importUrl(room)}>
                      {t(lang, 'icalImport')}
                    </button>
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={() => { setIcsRoom(room.id); icsRef.current?.click() }}
                    >
                      {t(lang, 'icalFile')}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <input
          ref={icsRef}
          type="file"
          accept=".ics,.ical,text/calendar"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file || !icsRoom) return
            const text = await file.text()
            importText(icsRoom, text)
          }}
        />
      </div>
    </div>
  )
}

function SyncCard({ s, setS, saveHotel }) {
  const api = useStore()
  const lang = api.state.lang
  const [ips, setIps] = useState([])
  const [msg, setMsg] = useState('')
  const desktop = hasSync()

  useEffect(() => {
    if (!desktop) return undefined
    syncIps().then((list) => setIps(Array.isArray(list) ? list : []))
    return undefined
  }, [desktop])

  function apply(next) {
    setS(next)
    api.dispatch({ type: 'SET_SETTINGS', settings: next })
  }

  async function becomeHub() {
    const code = s.syncCode && String(s.syncCode).length >= 6 ? s.syncCode : makeSyncCode()
    const next = { ...s, syncMode: 'hub', syncCode: code, syncHost: '' }
    apply(next)
    const r = await syncStartHub(code)
    setMsg(r?.ok ? t(lang, 'syncHubOn') : t(lang, 'syncNeedDesktop'))
  }

  async function becomeClient() {
    if (!s.syncHost || !s.syncCode) {
      setMsg(t(lang, 'syncNeedCode'))
      return
    }
    const r = await syncPull(s.syncHost, s.syncCode)
    if (!r?.ok) {
      setMsg(t(lang, 'syncFail'))
      return
    }
    apply({ ...s, syncMode: 'client' })
    setMsg(t(lang, 'syncClientOn'))
  }

  function stopSync() {
    apply({ ...s, syncMode: '', syncHost: '' })
    setMsg('')
  }

  async function newCode() {
    const code = makeSyncCode()
    const next = { ...s, syncCode: code }
    apply(next)
    if (next.syncMode === 'hub') {
      const r = await syncStartHub(code)
      setMsg(r?.ok ? `${t(lang, 'syncNewCodeOk')} ${t(lang, 'syncHubOn')}` : t(lang, 'syncNeedDesktop'))
    } else {
      setMsg(t(lang, 'syncNewCodeOk'))
    }
  }

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-h">{t(lang, 'syncCard')}</div>
      <div className="card-b fields">
        <p className="tiny muted">{t(lang, 'syncHint')}</p>
        <p className="tiny muted">{t(lang, 'syncPerHotel')}</p>
        {!desktop && <p className="tiny muted">{t(lang, 'syncNeedDesktop')}</p>}
        <div className="fields two">
          <Field label={t(lang, 'syncCodeHotel')}>
            <input className="input num" value={s.syncCode || ''} onChange={(e) => setS({ ...s, syncCode: e.target.value.replace(/\D/g, '').slice(0, 8) })} />
          </Field>
          <Field label={t(lang, 'syncHost')}>
            <input className="input num" placeholder="192.168.1.10" value={s.syncHost || ''} onChange={(e) => setS({ ...s, syncHost: e.target.value.trim() })} />
          </Field>
        </div>
        {ips.length > 0 && (
          <p className="tiny num">{t(lang, 'syncThisPc')}: {ips.join(' · ')}</p>
        )}
        <div className="row" style={{ marginTop: 8 }}>
          <button type="button" className="btn gold sm" disabled={!desktop} onClick={becomeHub}>{t(lang, 'syncAsHub')}</button>
          <button type="button" className="btn ghost sm" disabled={!desktop} onClick={becomeClient}>{t(lang, 'syncAsClient')}</button>
          <button type="button" className="btn ghost sm" onClick={newCode}>{t(lang, 'syncNewCode')}</button>
          {s.syncMode && <button type="button" className="btn ghost sm" onClick={stopSync}>{t(lang, 'syncStop')}</button>}
        </div>
        {s.syncMode === 'hub' && <p className="tiny" style={{ marginTop: 8 }}>{t(lang, 'syncHubOn')} · {t(lang, 'syncPort')} 17432</p>}
        {s.syncMode === 'client' && <p className="tiny" style={{ marginTop: 8 }}>{t(lang, 'syncClientOn')}</p>}
        {msg && <p className="tiny" style={{ marginTop: 6 }}>{msg}</p>}
      </div>
    </div>
  )
}
