import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { Field, Modal } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { can } from '../roles.js'
import { csvCell, downloadJson, downloadText, formatTime, isGuestRoom, money, todayISO, uid, readHotelLogo } from '../utils.js'
import { getSnap, listSnaps } from '../backup.js'
import { downloadExcel, downloadPdfReport } from '../reports.js'
import { bookLink, downloadRoomIcal, fetchIcs, parseIcs, waDigits } from '../ical.js'
import { hasSync, makeSyncCode, syncIps, syncPull, syncStartHub } from '../sync.js'
import { COLOR_THEMES, normalizeColorTheme } from '../colorThemes.js'
import { backupHealth, buildDiagnosticReport, filterAuditLog, previewSnapshot } from '../compliance.js'
import {
  CsvImportCard,
  EncryptedBackupControls,
  LocalHealthCard,
  OtaReconciliationPanel,
  SeasonalRatesCard,
} from '../RoadmapPanels.jsx'
import { ChannelManagerPanel, SatimGatewayPanel } from '../Phase3Panels.jsx'

export default function Settings() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const [s, setS] = useState(state.settings)
  const [types, setTypes] = useState(state.roomTypes)
  const [services, setServices] = useState(state.services)
  const [users, setUsers] = useState((state.users || []).filter((u) => ['admin', 'manager', 'reception', 'accountant', 'restaurant', 'housekeeping', 'maintenance'].includes(u.role)))
  const [meName, setMeName] = useState(state.user?.name || '')
  const [meUser, setMeUser] = useState(state.user?.username || '')
  const [mePass, setMePass] = useState(state.user?.password || '')
  const [tab, setTab] = useState('hotel')
  const [restorePreviewId, setRestorePreviewId] = useState('')
  const [auditQ, setAuditQ] = useState('')
  const [auditUser, setAuditUser] = useState('')
  const [auditAction, setAuditAction] = useState('')
  const [auditFrom, setAuditFrom] = useState('')
  const [auditTo, setAuditTo] = useState('')
  const [onlineNet, setOnlineNet] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const fileRef = useRef()
  const logoRef = useRef()

  useEffect(() => {
    const up = () => setOnlineNet(true)
    const down = () => setOnlineNet(false)
    try {
      window.addEventListener('online', up)
      window.addEventListener('offline', down)
    } catch { /* ignore */ }
    return () => {
      try {
        window.removeEventListener('online', up)
        window.removeEventListener('offline', down)
      } catch { /* ignore */ }
    }
  }, [])

  const latestSnapAt = listSnaps()[0]?.at || state.lastBackupAt || 0
  const bHealth = backupHealth({ lastBackupAt: latestSnapAt })
  const auditUsers = useMemo(
    () => [...new Set((state.audit || []).map((a) => a.userName).filter(Boolean))],
    [state.audit],
  )
  const auditActions = useMemo(
    () => [...new Set((state.audit || []).map((a) => a.action).filter(Boolean))],
    [state.audit],
  )
  const filteredAudit = useMemo(
    () => filterAuditLog(state.audit, { q: auditQ, user: auditUser, action: auditAction, from: auditFrom, to: auditTo }),
    [state.audit, auditQ, auditUser, auditAction, auditFrom, auditTo],
  )
  const previewSnap = restorePreviewId ? getSnap(restorePreviewId) : null
  const previewInfo = previewSnap ? previewSnapshot(previewSnap) : null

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

      <div className="tabs underline-tabs" style={{ marginBottom: 14 }}>
        <button type="button" className={tab === 'hotel' ? 'on' : ''} onClick={() => setTab('hotel')}>{t(lang, 'hotel')}</button>
        <button type="button" className={tab === 'prices' ? 'on' : ''} onClick={() => setTab('prices')}>{t(lang, 'tabPrices')}</button>
        <button type="button" className={tab === 'channels' ? 'on' : ''} onClick={() => setTab('channels')}>{t(lang, 'tabChannelsSatim')}</button>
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
            <input className="input" type="password" value={mePass} onChange={(e) => setMePass(e.target.value)} />
          </Field>
          <button
            type="button"
            className="btn gold sm"
            onClick={() => {
              const cleanName = String(meName || '').trim() || state.user?.name || ''
              const cleanUser = String(meUser || '').trim() || state.user?.username || ''
              const cleanPass = String(mePass ?? '').trim() || state.user?.password || ''
              api.patchMe({ name: cleanName, username: cleanUser, password: cleanPass })
              setUsers((prev) => prev.map((u) => (
                u.id === state.user?.id ? { ...u, name: cleanName, username: cleanUser, password: cleanPass } : u
              )))
            }}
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
            <div style={{ marginTop: 6, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 2 }}>{t(lang, 'hotelFiscalTitle')}</div>
              <p className="tiny muted" style={{ marginBottom: 8 }}>{t(lang, 'hotelFiscalHint')}</p>
              <div className="fields two">
                <Field label={t(lang, 'hotelRc')}><input className="input" placeholder="16/00-0123456B00" value={s.rc || ''} onChange={(e) => setS({ ...s, rc: e.target.value })} /></Field>
                <Field label={t(lang, 'hotelNif')}><input className="input" placeholder="000116001234567" value={s.nif || ''} onChange={(e) => setS({ ...s, nif: e.target.value })} /></Field>
              </div>
              <div className="fields two" style={{ marginTop: 8 }}>
                <Field label={t(lang, 'hotelNis')}><input className="input" placeholder="000116001234567" value={s.nis || ''} onChange={(e) => setS({ ...s, nis: e.target.value })} /></Field>
                <Field label={t(lang, 'hotelAi')}><input className="input" placeholder="16010123456" value={s.ai || ''} onChange={(e) => setS({ ...s, ai: e.target.value })} /></Field>
              </div>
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
            <Field label={t(lang, 'autoLockLabel')}>
              <select
                className="select"
                value={Number(s.autoLockMin) || 0}
                onChange={(e) => setS({ ...s, autoLockMin: Number(e.target.value) || 0 })}
              >
                <option value={0}>{t(lang, 'autoLockOff')}</option>
                {[5, 15, 30, 60].map((m) => (
                  <option key={m} value={m}>{t(lang, 'autoLockMin', { n: m })}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        <div className="card">
          <div className="card-h">
            <span>{t(lang, 'backup')}</span>
            <span className={`pill ${bHealth.level === 'ok' ? 'good' : bHealth.level === 'warn' ? 'warn' : 'bad'}`}>
              {bHealth.level === 'ok'
                ? t(lang, 'backupHealthOk', { h: bHealth.ageHours })
                : bHealth.level === 'warn'
                  ? t(lang, 'backupHealthWarn', { h: bHealth.ageHours })
                  : t(lang, 'backupHealthCritical')}
            </span>
          </div>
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

            <div className="row" style={{ marginTop: 16, flexWrap: 'wrap' }}>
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
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  downloadJson(`helys-diagnostic-${todayISO()}.json`, buildDiagnosticReport(state))
                  api.toast(t(lang, 'diagExportOk'))
                }}
              >
                {t(lang, 'diagExportBtn')}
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
                    onClick={() => setRestorePreviewId(snap.id)}
                  >
                    {t(lang, 'restoreSnap')}
                  </button>
                </div>
              ))}
            </div>
            <EncryptedBackupControls lang={lang} />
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

      <LocalHealthCard lang={lang} />
      <CsvImportCard lang={lang} />

      <div className="grid-2" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-h">{t(lang, 'trainingTitle')}</div>
          <div className="card-b fields">
            <p className="tiny muted">{t(lang, 'trainingHint')}</p>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {!state.trainingMode ? (
                <button type="button" className="btn gold" onClick={() => api.enterTraining()}>
                  {t(lang, 'trainingEnter')}
                </button>
              ) : (
                <button type="button" className="btn danger" onClick={() => api.exitTraining()}>
                  {t(lang, 'trainingExit')}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-h">{t(lang, 'mobileOpsTitle')}</div>
          <div className="card-b fields">
            <p className="tiny muted">{t(lang, 'mobileOpsHint')}</p>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="pill good">{t(lang, 'connLocalOk')}</span>
              <span className={`pill ${onlineNet ? 'info' : 'warn'}`}>
                {onlineNet ? t(lang, 'connNetOnline') : t(lang, 'connNetOffline')}
              </span>
              {s.syncMode === 'hub' && <span className="pill gold">{t(lang, 'connHubMode')}</span>}
              {s.syncMode === 'client' && <span className="pill info">{t(lang, 'connClientMode')}</span>}
              {(state.pendingSyncCount || 0) > 0 && (
                <span className="pill bad">{t(lang, 'connOfflineQueue', { n: state.pendingSyncCount })}</span>
              )}
            </div>
            <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn gold sm"
                onClick={() => {
                  const u = new URL(window.location.href)
                  u.searchParams.set('mobile', 'ops')
                  window.location.href = u.toString()
                }}
              >
                {t(lang, 'mobileOpsOpen')}
              </button>
            </div>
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
                stampDutyMode: s.stampDutyMode || ((Number(s.stampDutyRate) > 0 || Number(s.stampDutyAmount) > 0) ? 'custom' : 'dz2026'),
              })}
            />
            {t(lang, 'applyStampDuty')}
          </label>
          <p className="tiny muted">{t(lang, 'stampDutyHintSet')}</p>
          {s.stampDutyEnabled === true && (() => {
            const stampMode = s.stampDutyMode === 'custom'
              ? 'custom'
              : (s.stampDutyMode === 'dz2026' ? 'dz2026' : ((Number(s.stampDutyRate) > 0 || Number(s.stampDutyAmount) > 0) ? 'custom' : 'dz2026'))
            return (
              <>
                <div className="row" style={{ flexWrap: 'wrap', marginTop: 6 }}>
                  <button
                    type="button"
                    className={`btn sm ${stampMode === 'dz2026' ? 'gold' : 'ghost'}`}
                    onClick={() => setS({ ...s, stampDutyMode: 'dz2026' })}
                  >
                    {t(lang, 'stampDutyModeDz2026')}
                  </button>
                  <button
                    type="button"
                    className={`btn sm ${stampMode === 'custom' ? 'gold' : 'ghost'}`}
                    onClick={() => setS({ ...s, stampDutyMode: 'custom', stampDutyRate: Number(s.stampDutyRate) || 1 })}
                  >
                    {t(lang, 'stampDutyModeCustom')}
                  </button>
                </div>
                {stampMode === 'dz2026' ? (
                  <p className="tiny muted" style={{ marginTop: 6 }}>{t(lang, 'stampDutyDz2026Hint')}</p>
                ) : (
                  <>
                    <div className="fields two" style={{ marginTop: 8 }}>
                      <Field label={t(lang, 'stampDutyRate')}>
                        <input
                          className="input"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={s.stampDutyRate ?? ''}
                          onChange={(e) => setS({ ...s, stampDutyMode: 'custom', stampDutyRate: e.target.value === '' ? 0 : Number(e.target.value) })}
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
                          onChange={(e) => setS({ ...s, stampDutyMode: 'custom', stampDutyAmount: e.target.value === '' ? 0 : Number(e.target.value) })}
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
                          onClick={() => setS({ ...s, stampDutyMode: 'custom', stampDutyRate: n })}
                        >
                          {n} %
                        </button>
                      ))}
                      {[0, 50, 100, 200].map((n) => (
                        <button
                          key={`a${n}`}
                          type="button"
                          className={`btn sm ${Number(s.stampDutyAmount) === n ? 'gold' : 'ghost'}`}
                          onClick={() => setS({ ...s, stampDutyMode: 'custom', stampDutyAmount: n })}
                        >
                          {n} DA
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </>
            )
          })()}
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

      <SeasonalRatesCard lang={lang} />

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

      {tab === 'channels' && (
        <div>
          <ChannelManagerPanel />
          <SatimGatewayPanel />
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
                  <td><input className="input" type="password" value={u.password} onChange={(e) => setUsers(users.map((x, j) => j === i ? { ...x, password: e.target.value } : x))} /></td>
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
        <div className="card-h">
          <span>{t(lang, 'auditLog')} · {filteredAudit.length} / {(state.audit || []).length}</span>
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => {
              const head = [t(lang, 'date'), t(lang, 'users'), t(lang, 'action'), t(lang, 'desc')].map(csvCell).join(';')
              const rows = filteredAudit.map((a) => [
                formatTime(a.at, lang),
                a.userName || '',
                t(lang, `audit_${a.action}`) === `audit_${a.action}` ? a.action : t(lang, `audit_${a.action}`),
                a.detail || '',
              ].map(csvCell).join(';'))
              downloadText(`helys-audit-${todayISO()}.csv`, `\uFEFF${head}\n${rows.join('\n')}`, 'text/csv;charset=utf-8')
              api.toast(t(lang, 'excelOk'))
            }}
          >
            {t(lang, 'auditExportCsv')}
          </button>
        </div>
        <div className="card-b" style={{ paddingBottom: 0 }}>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 180 }}
              placeholder={t(lang, 'auditSearchPh')}
              value={auditQ}
              onChange={(e) => setAuditQ(e.target.value)}
            />
            <select className="select" style={{ width: 170 }} value={auditUser} onChange={(e) => setAuditUser(e.target.value)}>
              <option value="">{t(lang, 'auditAllUsers')}</option>
              {auditUsers.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
            <select className="select" style={{ width: 170 }} value={auditAction} onChange={(e) => setAuditAction(e.target.value)}>
              <option value="">{t(lang, 'auditAllActions')}</option>
              {auditActions.map((ac) => (
                <option key={ac} value={ac}>{t(lang, `audit_${ac}`) === `audit_${ac}` ? ac : t(lang, `audit_${ac}`)}</option>
              ))}
            </select>
            <input className="input" type="date" style={{ width: 145 }} value={auditFrom} onChange={(e) => setAuditFrom(e.target.value)} />
            <input className="input" type="date" style={{ width: 145 }} value={auditTo} onChange={(e) => setAuditTo(e.target.value)} />
          </div>
        </div>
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
              {filteredAudit.length === 0 && (
                <tr><td colSpan={4} className="muted">{t(lang, 'auditEmpty')}</td></tr>
              )}
              {filteredAudit.slice(0, 120).map((a) => (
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

      {previewInfo && (
        <Modal
          title={t(lang, 'restorePreviewTitle')}
          onClose={() => setRestorePreviewId('')}
          footer={(
            <>
              <button className="btn ghost" onClick={() => setRestorePreviewId('')}>{t(lang, 'close')}</button>
              <button
                className="btn danger"
                onClick={() => {
                  api.restoreSnap(restorePreviewId)
                  setRestorePreviewId('')
                }}
              >
                {t(lang, 'restorePreviewConfirm')}
              </button>
            </>
          )}
        >
          <p className="tiny muted" style={{ marginBottom: 12 }}>{t(lang, 'restorePreviewWarn')}</p>
          <div className="folio-box">
            <div className="folio-line"><span>{t(lang, 'hotel')}</span><b>{previewInfo.hotelName || '—'}</b></div>
            <div className="folio-line"><span>{t(lang, 'date')}</span><span className="num">{previewInfo.at ? formatTime(previewInfo.at, lang) : '—'}</span></div>
            <div className="folio-line"><span>{t(lang, 'navRooms')}</span><span className="num">{previewInfo.rooms}</span></div>
            <div className="folio-line"><span>{t(lang, 'navGuests')}</span><span className="num">{previewInfo.guests}</span></div>
            <div className="folio-line"><span>{t(lang, 'navReservations')}</span><span className="num">{previewInfo.reservations}</span></div>
            <div className="folio-line"><span>{t(lang, 'complaintsTitle')}</span><span className="num">{previewInfo.complaints}</span></div>
            <div className="folio-line"><span>{t(lang, 'companiesTab')}</span><span className="num">{previewInfo.companies}</span></div>
            {previewInfo.latestDate && (
              <div className="folio-line"><span>{t(lang, 'stay')}</span><span className="num">{previewInfo.latestDate}</span></div>
            )}
          </div>
        </Modal>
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
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={() => downloadRoomIcal(room, state.reservations, state.settings)}
                    >
                      Export .ics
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
        <OtaReconciliationPanel lang={lang} />
      </div>
    </div>
  )
}

const V2_TXT = {
  fr: {
    title: 'Hub LAN SQLite V2 (Multi-postes temps réel)',
    hint: 'Connectez plusieurs postes (réception, direction, restaurant) sur le réseau local via le serveur SQLite V2 (npm run hub). Fonctionne directement dans le navigateur avec bascule hors-ligne automatique.',
    url: 'Adresse du Hub V2',
    user: 'Identifiant Hub',
    pass: 'Mot de passe Hub',
    test: 'Tester le Hub',
    connect: 'Connecter au Hub V2',
    bootstrap: 'Initialiser ce Hub V2',
    pull: 'Synchroniser maintenant',
    migrate: 'Migrer vers SQLite V2',
    disconnect: 'Déconnecter',
    statusOn: 'Connecté au Hub V2',
    statusOff: 'Mode local (non connecté au Hub V2)',
    needInit: 'Hub détecté mais vide — choisissez un mot de passe (6+ car.) puis cliquez sur Initialiser.',
    reachable: 'Hub joignable',
    unreachable: 'Hub injoignable à cette adresse (lancez npm run hub sur le PC serveur).',
    badCreds: 'Identifiant ou mot de passe refusé par le Hub V2.',
    passShort: 'Mot de passe requis (6 caractères minimum pour initialiser).',
    connectedOk: 'Connecté au Hub V2 — synchronisation temps réel active.',
    syncedOk: 'Synchronisation effectuée.',
    migratedOk: 'Données migrées dans SQLite V2',
  },
  en: {
    title: 'V2 SQLite LAN Hub (Real-Time Multi-Desk)',
    hint: 'Connect multiple workstations (front desk, admin, restaurant) over your local network via the V2 SQLite server (npm run hub). Works directly in the browser with automatic offline fallback.',
    url: 'V2 Hub URL',
    user: 'Hub Username',
    pass: 'Hub Password',
    test: 'Test Hub',
    connect: 'Connect to V2 Hub',
    bootstrap: 'Initialize this V2 Hub',
    pull: 'Sync Now',
    migrate: 'Migrate to V2 SQLite',
    disconnect: 'Disconnect',
    statusOn: 'Connected to V2 Hub',
    statusOff: 'Local mode (not connected to V2 Hub)',
    needInit: 'Hub reachable but uninitialized — enter a password (6+ chars) and click Initialize.',
    reachable: 'Hub reachable',
    unreachable: 'Hub unreachable at this address (start npm run hub on the server PC).',
    badCreds: 'Username or password rejected by the V2 Hub.',
    passShort: 'Password required (at least 6 characters to initialize).',
    connectedOk: 'Connected to V2 Hub — live real-time sync active.',
    syncedOk: 'Synced with V2 Hub.',
    migratedOk: 'Hotel data migrated to V2 SQLite',
  },
  ar: {
    title: 'خادم الشبكة المحلية SQLite V2 (متعدد الأجهزة)',
    hint: 'اربط عدة أجهزة (الاستقبال، الإدارة، المطعم) عبر الشبكة المحلية باستخدام خادم SQLite V2 مع حفظ تلقائي عند انقطاع الاتصال.',
    url: 'عنوان خادم V2',
    user: 'اسم المستخدم',
    pass: 'كلمة المرور',
    test: 'اختبار الاتصال',
    connect: 'اتصال بالخادم V2',
    bootstrap: 'تهيئة الخادم V2',
    pull: 'مزامنة الآن',
    migrate: 'ترحيل إلى SQLite V2',
    disconnect: 'قطع الاتصال',
    statusOn: 'متصل بالخادم V2',
    statusOff: 'الوضع المحلي (غير متصل بالخادم V2)',
    needInit: 'الخادم متصل لكنه فارغ — أدخل كلمة مرور (6 أحرف+) ثم اضغط تهيئة.',
    reachable: 'الخادم متاح',
    unreachable: 'تعذر الوصول إلى الخادم على هذا العنوان.',
    badCreds: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
    passShort: 'كلمة المرور مطلوبة (6 أحرف على الأقل للتهيئة).',
    connectedOk: 'تم الاتصال بالخادم V2 — المزامنة الفورية مفعلة.',
    syncedOk: 'تمت المزامنة بنجاح.',
    migratedOk: 'تم ترحيل البيانات إلى SQLite V2',
  },
}

function SyncCard({ s, setS }) {
  const api = useStore()
  const lang = api.state.lang
  const v2 = api.v2Hub
  const txt = V2_TXT[lang] || V2_TXT.fr
  const [ips, setIps] = useState([])
  const [msg, setMsg] = useState('')
  const [hubUrl, setHubUrl] = useState(v2?.url || 'http://127.0.0.1:17432')
  const [hubUser, setHubUser] = useState(v2?.username || 'admin')
  const [hubPass, setHubPass] = useState('')
  const [hubProbe, setHubProbe] = useState(null)
  const [hubMsg, setHubMsg] = useState('')
  const [hubBusy, setHubBusy] = useState(false)
  const desktop = hasSync()

  useEffect(() => {
    if (!desktop) return undefined
    syncIps().then((list) => setIps(Array.isArray(list) ? list : []))
    return undefined
  }, [desktop])

  async function testV2() {
    setHubBusy(true)
    setHubMsg('')
    const r = await api.v2TestHealth(hubUrl)
    setHubBusy(false)
    if (!r.ok) {
      setHubProbe(null)
      setHubMsg(txt.unreachable)
      return
    }
    setHubProbe(r)
    setHubMsg(
      r.initialized
        ? `${txt.reachable} · ${r.hotelName || 'HELYS V2'} (v${r.version || '2.0'})`
        : txt.needInit,
    )
  }

  async function connectV2() {
    if (!hubPass) {
      setHubMsg(txt.badCreds)
      return
    }
    setHubBusy(true)
    setHubMsg('')
    const r = await api.v2Connect({ url: hubUrl, username: hubUser, password: hubPass })
    setHubBusy(false)
    if (!r.ok) {
      setHubMsg(r.error === 'NETWORK_ERROR' ? txt.unreachable : txt.badCreds)
      return
    }
    setHubPass('')
    setHubMsg(txt.connectedOk)
  }

  async function bootstrapV2() {
    if (hubPass.length < 6) {
      setHubMsg(txt.passShort)
      return
    }
    setHubBusy(true)
    setHubMsg('')
    const r = await api.v2BootstrapAndConnect({ url: hubUrl, adminUsername: hubUser || 'admin', adminPassword: hubPass })
    setHubBusy(false)
    if (!r.ok) {
      setHubMsg(r.message || txt.unreachable)
      return
    }
    setHubPass('')
    setHubProbe({ ok: true, initialized: true })
    setHubMsg(txt.connectedOk)
  }

  async function pullV2() {
    setHubBusy(true)
    const r = await api.v2PullNow()
    setHubBusy(false)
    setHubMsg(r.ok ? `${txt.syncedOk} (v${r.version})` : txt.unreachable)
  }

  async function migrateV2() {
    setHubBusy(true)
    const r = await api.v2MigrateNow()
    setHubBusy(false)
    if (r.ok) {
      const sum = r.summary
      setHubMsg(`${txt.migratedOk}${sum ? ` (${sum.rooms} ch · ${sum.guests} cl · ${sum.reservations} rés)` : ''}`)
    } else {
      setHubMsg(r.message || r.error || txt.unreachable)
    }
  }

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
    <>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-h">
          <span>{txt.title}</span>
          <span className={`pill ${v2?.connected ? (v2.online ? 'good' : 'warn') : ''}`}>
            {v2?.connected ? `${txt.statusOn}${v2.version ? ` · v${v2.version}` : ''}` : txt.statusOff}
          </span>
        </div>
        <div className="card-b fields">
          <p className="tiny muted">{txt.hint}</p>
          {!v2?.connected ? (
            <>
              <div className="fields three">
                <Field label={txt.url}>
                  <input
                    className="input num"
                    placeholder="http://192.168.1.10:17432"
                    value={hubUrl}
                    onChange={(e) => setHubUrl(e.target.value)}
                  />
                </Field>
                <Field label={txt.user}>
                  <input
                    className="input"
                    value={hubUser}
                    onChange={(e) => setHubUser(e.target.value)}
                  />
                </Field>
                <Field label={txt.pass}>
                  <input
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    value={hubPass}
                    onChange={(e) => setHubPass(e.target.value)}
                  />
                </Field>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button type="button" className="btn ghost sm" disabled={hubBusy} onClick={testV2}>{txt.test}</button>
                <button type="button" className="btn gold sm" disabled={hubBusy} onClick={connectV2}>{txt.connect}</button>
                {hubProbe && !hubProbe.initialized && (
                  <button type="button" className="btn ghost sm" disabled={hubBusy} onClick={bootstrapV2}>{txt.bootstrap}</button>
                )}
              </div>
            </>
          ) : (
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="tiny">
                <b className="num">{v2.url}</b> · {v2.user?.username} ({v2.user?.role})
              </div>
              <div className="row">
                <button type="button" className="btn ghost sm" disabled={hubBusy} onClick={pullV2}>{txt.pull}</button>
                {v2.user?.role === 'admin' && (
                  <button type="button" className="btn ghost sm" disabled={hubBusy} onClick={migrateV2}>{txt.migrate}</button>
                )}
                <button type="button" className="btn ghost sm" disabled={hubBusy} onClick={() => api.v2Disconnect()}>{txt.disconnect}</button>
              </div>
            </div>
          )}
          {hubMsg && <p className="tiny" style={{ marginTop: 6 }}>{hubMsg}</p>}
        </div>
      </div>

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
    </>
  )
}
