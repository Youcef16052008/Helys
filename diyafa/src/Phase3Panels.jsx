import { useEffect, useMemo, useState } from 'react'
import { Icon } from './icons.jsx'
import { Field } from './ui.jsx'
import { useStore } from './store.jsx'
import { can, roleLabelKey } from './roles.js'
import { t } from './i18n.js'
import { downloadText, formatDate, formatTime, isGuestRoom, money, roomTypeName, todayISO } from './utils.js'
import { downloadRoomIcal } from './ical.js'
import { printSatimReceipt } from './reports.js'
import { defaultV2Session } from './v2Client.js'
import {
  buildChannelMatrixCsv,
  buildReservationDepositSummary,
  buildSatimOrdersCsv,
  computeChannelAvailabilityMatrix,
  computeOperationalAdoptionScore,
  computeShiftChecklistProgress,
  computeStaffReadiness,
  DEFAULT_CHANNELS,
  normalizeChannelRules,
  normalizeSatimOrders,
  normalizeStopSells,
  ROLE_DRILLS,
  sanitizeSatimConfig,
  SHIFT_TEMPLATES,
} from './phase3Commercial.js'

const EMPTY_LIST = []

function tr3(lang, fr, en, ar) {
  return lang === 'ar' ? ar : lang === 'en' ? en : fr
}

function channelLabel(id, lang) {
  if (id === 'all') return tr3(lang, 'Tous les canaux', 'All channels', 'جميع القنوات')
  const found = DEFAULT_CHANNELS.find((c) => c.id === id)
  if (!found) return id
  return lang === 'ar' ? found.labelAr : lang === 'en' ? found.labelEn : found.labelFr
}

// ── Pillar 3A: Bidirectional iCal & Anti-Surbooking Channel Manager ──────────

export function ChannelManagerPanel() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today || todayISO()
  const canWrite = can(state.user?.role, 'settingsWrite')

  const [startDate, setStartDate] = useState(today)
  const [ssChannel, setSsChannel] = useState('booking')
  const [ssRoomType, setSsRoomType] = useState('')
  const [ssFrom, setSsFrom] = useState(today)
  const [ssTo, setSsTo] = useState(today)
  const [ssReason, setSsReason] = useState('')
  const [hubFeeds, setHubFeeds] = useState({})
  const [copiedRoomId, setCopiedRoomId] = useState('')
  const hubConnected = Boolean(api.v2Hub?.connected && defaultV2Session.isConnected())

  useEffect(() => {
    if (!hubConnected) return undefined
    let alive = true
    defaultV2Session.getIcalFeeds().then((res) => {
      if (!alive || !res?.ok) return
      const map = {}
      for (const f of res.feeds || []) map[f.roomId] = f.url
      setHubFeeds(map)
    })
    return () => { alive = false }
  }, [hubConnected])

  const activeHubFeeds = hubConnected ? hubFeeds : {}

  async function copyFeedUrl(roomId, url) {
    if (!url) return
    try {
      await navigator.clipboard?.writeText(url)
      setCopiedRoomId(roomId)
      setTimeout(() => setCopiedRoomId((cur) => (cur === roomId ? '' : cur)), 2200)
    } catch { /* clipboard unavailable */ }
  }

  const matrix = useMemo(
    () => computeChannelAvailabilityMatrix(state, startDate, 14),
    [state, startDate],
  )
  const rules = useMemo(() => normalizeChannelRules(state.channelRules), [state.channelRules])
  const stopSells = useMemo(() => normalizeStopSells(state.stopSells), [state.stopSells])
  const guestRooms = useMemo(
    () => (state.rooms || EMPTY_LIST)
      .filter(isGuestRoom)
      .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true })),
    [state.rooms],
  )
  const sellableTypes = useMemo(
    () => (state.roomTypes || EMPTY_LIST).filter((tp) => tp.id !== 'staff' && tp.id !== 'depot'),
    [state.roomTypes],
  )
  const openConflictsCount = (state.otaConflicts || EMPTY_LIST).filter((c) => c && c.status !== 'resolved').length
  const totalSellable = guestRooms.filter((r) => r.condition !== 'ooo').length

  function addStopSell(e) {
    e.preventDefault()
    if (!canWrite || !ssFrom || !ssTo || ssFrom > ssTo) return
    api.upsertStopSell({
      channel: ssChannel,
      roomTypeId: ssRoomType,
      from: ssFrom,
      to: ssTo,
      reason: ssReason.trim() || tr3(lang, 'Pic de demande / Anti-surbooking', 'Peak demand / Stop-sell', 'ذروة الطلب / إغلاق البيع'),
    })
    setSsReason('')
    api.toast('settingsSaved')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))' }}>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Chambres vendables', 'Sellable rooms', 'الغرف المتاحة للبيع')}</div>
          <div className="kpi-v num">{totalSellable}</div>
        </div>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Stop-Sell actifs', 'Active Stop-Sells', 'إغلاقات البيع النشطة')}</div>
          <div className="kpi-v num">{stopSells.length}</div>
        </div>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Jours en tension (14j)', 'Tight / risk days (14d)', 'أيام الضغط (14 يوماً)')}</div>
          <div className="kpi-v num" style={{ color: matrix.riskDays.length ? 'var(--warn)' : 'var(--good)' }}>
            {matrix.riskDays.length}
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Conflits OTA ouverts', 'Open OTA conflicts', 'تعارضات OTA المفتوحة')}</div>
          <div className="kpi-v num" style={{ color: openConflictsCount ? 'var(--bad)' : 'var(--good)' }}>
            {openConflictsCount}
          </div>
        </div>
      </div>

      {/* 14-Day Anti-Surbooking Matrix */}
      <div className="card">
        <div className="card-h" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span>{tr3(lang, 'Matrice de disponibilité & Anti-Surbooking (14 jours)', '14-Day Availability & Anti-Overbooking Matrix', 'مصفوفة التوفر ومنع الحجز المزدوج (14 يوماً)')}</span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input
              type="date"
              className="input"
              aria-label={tr3(lang, 'Date de début matrice', 'Matrix start date', 'تاريخ البداية')}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value || today)}
              style={{ width: 150 }}
            />
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                downloadText(`helys-canaux-${startDate}.csv`, buildChannelMatrixCsv(matrix, lang), 'text/csv;charset=utf-8')
                api.toast('excelOk')
              }}
            >
              <Icon name="download" size={14} /> CSV
            </button>
          </div>
        </div>
        <div className="card-b" style={{ paddingBottom: 6 }}>
          <p className="tiny muted">
            {tr3(
              lang,
              'Visualisez le stock réel libre par catégorie et repérez immédiatement les dates critiques (≤ 1 chambre libre) ou protégées par Stop-Sell.',
              'Track real net availability per room type and spot tight dates (≤ 1 free room) or active Stop-Sell protections.',
              'تابع التوفر الفعلي حسب نوع الغرفة واكتشف فوراً التواريخ الحرجة أو المحمية بإغلاق البيع.',
            )}
          </p>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{tr3(lang, 'Catégorie', 'Room Type', 'الفئة')}</th>
                {matrix.dates.map((d) => (
                  <th key={d} style={{ textAlign: 'center', fontSize: 11, whiteSpace: 'nowrap' }}>
                    {d.slice(8, 10)}/{d.slice(5, 7)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr key={row.roomTypeId}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <b>{lang === 'ar' ? row.nameAr : row.nameFr}</b>
                    <div className="tiny muted">{row.totalRooms} {tr3(lang, 'ch.', 'rm.', 'غ.')}</div>
                  </td>
                  {row.cells.map((cell) => {
                    const tone = cell.overbooked
                      ? 'bad'
                      : cell.stoppedChannels.length > 0
                        ? 'warn'
                        : cell.lowStock
                          ? 'warn'
                          : 'good'
                    return (
                      <td key={cell.date} style={{ textAlign: 'center', padding: '6px 4px' }}>
                        <span
                          className={`pill ${tone}`}
                          title={cell.stoppedChannels.length ? `Stop-Sell: ${cell.stoppedChannels.join(', ')}` : `${cell.bookedRooms}/${cell.sellable}`}
                          style={{ fontVariantNumeric: 'tabular-nums', minWidth: 28, justifyContent: 'center' }}
                        >
                          {cell.freeRooms}
                        </span>
                        {cell.stoppedChannels.length > 0 && (
                          <div className="tiny" style={{ fontSize: 9, color: 'var(--bad)', fontWeight: 700, marginTop: 2 }}>
                            STOP
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
              {matrix.rows.length === 0 && (
                <tr><td colSpan={15} className="muted">{t(lang, 'none')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Channel Rules + Stop-Sell Management */}
      <div className="grid-2">
        <div className="card">
          <div className="card-h">{tr3(lang, 'Canaux de distribution & Seuils anti-surbooking', 'Distribution Channels & Auto-Stop-Sell', 'قنوات التوزيع والحدود التلقائية')}</div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{tr3(lang, 'Canal', 'Channel', 'القناة')}</th>
                  <th>{tr3(lang, 'Actif', 'Active', 'مفعل')}</th>
                  <th className="right">{tr3(lang, 'Comm. %', 'Comm. %', 'العمولة %')}</th>
                  <th className="right">{tr3(lang, 'Auto-Stop ≤', 'Auto-Stop ≤', 'إغلاق تلقائي ≤')}</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td><b>{channelLabel(r.id, lang)}</b></td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${channelLabel(r.id, lang)} actif`}
                        checked={r.enabled}
                        disabled={!canWrite}
                        onChange={(e) => api.upsertChannelRule({ ...r, enabled: e.target.checked })}
                      />
                    </td>
                    <td className="right">
                      <input
                        className="input"
                        type="number"
                        min="0"
                        max="50"
                        step="0.5"
                        aria-label={`Commission ${channelLabel(r.id, lang)}`}
                        value={r.commissionPct}
                        disabled={!canWrite}
                        onChange={(e) => api.upsertChannelRule({ ...r, commissionPct: Number(e.target.value) || 0 })}
                        style={{ width: 72, textAlign: 'right' }}
                      />
                    </td>
                    <td className="right">
                      <input
                        className="input"
                        type="number"
                        min="0"
                        max="20"
                        aria-label={`Auto-stop ${channelLabel(r.id, lang)}`}
                        value={r.autoStopSellAt}
                        disabled={!canWrite}
                        onChange={(e) => api.upsertChannelRule({ ...r, autoStopSellAt: Number(e.target.value) || 0 })}
                        style={{ width: 64, textAlign: 'right' }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-h">{tr3(lang, 'Fermetures manuelles (Stop-Sell)', 'Manual Stop-Sell Rules', 'إغلاق البيع اليدوي (Stop-Sell)')}</div>
          <div className="card-b fields">
            {canWrite && (
              <form onSubmit={addStopSell} className="fields" style={{ gap: 8 }}>
                <div className="fields two">
                  <Field label={tr3(lang, 'Canal cible', 'Target Channel', 'القناة')}>
                    <select className="select" value={ssChannel} onChange={(e) => setSsChannel(e.target.value)}>
                      <option value="all">{channelLabel('all', lang)}</option>
                      {DEFAULT_CHANNELS.map((c) => (
                        <option key={c.id} value={c.id}>{channelLabel(c.id, lang)}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label={tr3(lang, 'Catégorie', 'Room Type', 'نوع الغرفة')}>
                    <select className="select" value={ssRoomType} onChange={(e) => setSsRoomType(e.target.value)}>
                      <option value="">{tr3(lang, 'Toutes catégories', 'All categories', 'جميع الفئات')}</option>
                      {sellableTypes.map((tp) => (
                        <option key={tp.id} value={tp.id}>{roomTypeName(tp, lang)}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="fields two">
                  <Field label={tr3(lang, 'Du', 'From', 'من')}>
                    <input className="input" type="date" value={ssFrom} onChange={(e) => setSsFrom(e.target.value)} />
                  </Field>
                  <Field label={tr3(lang, 'Au', 'To', 'إلى')}>
                    <input className="input" type="date" value={ssTo} min={ssFrom} onChange={(e) => setSsTo(e.target.value)} />
                  </Field>
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 180 }}
                    placeholder={tr3(lang, 'Motif (Aïd, Congrès, Groupe…)', 'Reason (Event, Group…)', 'السبب (العيد، مؤتمر...)')}
                    value={ssReason}
                    onChange={(e) => setSsReason(e.target.value)}
                  />
                  <button type="submit" className="btn gold sm" disabled={!ssFrom || !ssTo || ssFrom > ssTo}>
                    {tr3(lang, 'Appliquer Stop-Sell', 'Apply Stop-Sell', 'تفعيل الإغلاق')}
                  </button>
                </div>
              </form>
            )}
            <div style={{ marginTop: 8 }}>
              {stopSells.length === 0 ? (
                <p className="tiny muted">{tr3(lang, 'Aucun Stop-Sell manuel actif.', 'No manual Stop-Sell active.', 'لا يوجد إغلاق بيع يدوي نشط.')}</p>
              ) : (
                stopSells.map((s) => {
                  const tp = s.roomTypeId ? api.typeById(s.roomTypeId) : null
                  return (
                    <div className="list-item" key={s.id}>
                      <div className="grow">
                        <b>{channelLabel(s.channel, lang)} · {tp ? roomTypeName(tp, lang) : tr3(lang, 'Toutes catégories', 'All types', 'الكل')}</b>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {formatDate(s.from, lang)} → {formatDate(s.to, lang)}{s.reason ? ` · ${s.reason}` : ''}
                        </span>
                      </div>
                      {canWrite && (
                        <button
                          type="button"
                          className="btn sm ghost"
                          aria-label={`Supprimer Stop-Sell ${channelLabel(s.channel, lang)}`}
                          onClick={() => api.deleteStopSell(s.id)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Outbound RFC 5545 .ics Export per Room */}
      <div className="card">
        <div className="card-h">
          <span>{tr3(lang, 'Export Calendrier iCal Sortant (.ics — Bidirectionnel)', 'Outbound iCal Calendar Export (.ics — Bidirectional)', 'تصدير تقويم iCal الصادر (.ics)')}</span>
          <span className="pill good">{tr3(lang, 'Zéro donnée personnelle exportée', 'Zero guest PII exported', 'بدون تصدير بيانات شخصية')}</span>
        </div>
        <div className="card-b" style={{ paddingBottom: 8 }}>
          <p className="tiny muted">
            {tr3(
              lang,
              'Exportez le fichier .ics de chaque chambre (incluant réservations actives et blocages maintenance) pour le synchroniser dans votre extranet Booking.com, Expedia ou Airbnb.',
              'Export each room .ics feed (including active stays and out-of-order maintenance blocks) to import into Booking.com, Expedia, or Airbnb.',
              'قم بتصدير ملف .ics لكل غرفة (بما يشمل الحجوزات النشطة وحجب الصيانة) لاستيراده في Booking.com أو Expedia.',
            )}
          </p>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t(lang, 'room')}</th>
                <th>{t(lang, 'roomType')}</th>
                <th>{tr3(lang, 'État', 'Status', 'الحالة')}</th>
                <th className="right">{tr3(lang, 'Export .ics', 'Export .ics', 'تصدير .ics')}</th>
              </tr>
            </thead>
            <tbody>
              {guestRooms.map((room) => {
                const tp = api.typeById(room.typeId)
                const activeCount = (state.reservations || EMPTY_LIST).filter(
                  (r) => r.roomId === room.id && ['option', 'confirmed', 'checked_in'].includes(r.status),
                ).length
                return (
                  <tr key={room.id}>
                    <td><b>{room.number}</b></td>
                    <td>{roomTypeName(tp, lang) || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={`pill ${room.condition === 'ooo' ? 'bad' : 'info'}`}>
                        {room.condition === 'ooo'
                          ? tr3(lang, 'Hors service (bloqué .ics)', 'OOO (blocked in .ics)', 'خارج الخدمة')
                          : `${activeCount} ${tr3(lang, 'séjour(s) actif(s)', 'active stay(s)', 'حجز نشط')}`}
                      </span>
                    </td>
                    <td className="right" style={{ whiteSpace: 'nowrap' }}>
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                        {activeHubFeeds[room.id] && (
                          <button
                            type="button"
                            className="btn sm ghost"
                            onClick={() => copyFeedUrl(room.id, activeHubFeeds[room.id])}
                          >
                            {copiedRoomId === room.id
                              ? tr3(lang, 'URL copiée', 'URL copied', 'تم النسخ')
                              : tr3(lang, 'Copier URL .ics (Hub)', 'Copy live .ics URL', 'نسخ رابط .ics المباشر')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn sm ghost"
                          onClick={() => {
                            downloadRoomIcal(room, state.reservations, state.settings)
                            api.toast('saved')
                          }}
                        >
                          <Icon name="download" size={14} /> {tr3(lang, 'Télécharger .ics', 'Download .ics', 'تحميل .ics')}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Pillar 3B: SATIM Online Payment Gateway (CIB / Edahabia) ─────────────────

export function SatimGatewayPanel() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const canWrite = can(state.user?.role, 'settingsWrite')
  const canBill = can(state.user?.role, 'billing') || can(state.user?.role, 'editStay')

  const savedCfg = useMemo(() => sanitizeSatimConfig(state.settings?.satim), [state.settings?.satim])
  const [cfg, setCfg] = useState(savedCfg)
  const [pickedResId, setPickedResId] = useState('')
  const [customAmt, setCustomAmt] = useState('')
  const [network, setNetwork] = useState('CIB')
  const [note, setNote] = useState('')
  const [hubSatim, setHubSatim] = useState(null)
  const hubConnected = Boolean(api.v2Hub?.connected && defaultV2Session.isConnected())

  useEffect(() => {
    if (!hubConnected) return undefined
    let alive = true
    defaultV2Session.satimStatus().then((res) => {
      if (alive && res?.ok) setHubSatim(res.satim || null)
    })
    return () => { alive = false }
  }, [hubConnected])

  const activeHubSatim = hubConnected ? hubSatim : null

  const orders = useMemo(() => normalizeSatimOrders(state.satimOrders), [state.satimOrders])
  const activeReservations = useMemo(
    () => (state.reservations || EMPTY_LIST)
      .filter((r) => ['option', 'confirmed', 'checked_in'].includes(r.status))
      .map((r) => buildReservationDepositSummary(r, state))
      .filter(Boolean),
    [state],
  )

  const selectedSummary = activeReservations.find((x) => x.resId === pickedResId) || activeReservations[0] || null
  const effectiveAmount = customAmt !== '' ? Math.max(0, Math.round(Number(customAmt) || 0)) : (selectedSummary?.suggestedDeposit || 0)

  const paidOrders = orders.filter((o) => o.status === 'paid')
  const pendingOrders = orders.filter((o) => o.status === 'pending')
  const paidTotal = paidOrders.reduce((s, o) => s + o.amountDzd, 0)

  function saveConfig(e) {
    e.preventDefault()
    if (!canWrite) return
    api.saveSatimConfig(cfg)
    api.toast('settingsSaved')
  }

  function createOrder(e) {
    e.preventDefault()
    if (!canBill || !selectedSummary || effectiveAmount <= 0) return
    api.createSatimOrder({
      resId: selectedSummary.resId,
      guestName: selectedSummary.guestName,
      roomNumber: selectedSummary.roomNumber,
      amountDzd: effectiveAmount,
      cardNetwork: network,
      note: note.trim(),
    })
    setCustomAmt('')
    setNote('')
    api.toast('saved')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))' }}>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Passerelle SATIM', 'SATIM Gateway', 'بوابة الدفع SATIM')}</div>
          <div className="kpi-v" style={{ fontSize: 16 }}>
            <span className={`pill ${savedCfg.enabled ? 'good' : 'warn'}`}>
              {savedCfg.enabled ? (savedCfg.mode === 'production' ? 'PRODUCTION' : 'SANDBOX ACTIF') : tr3(lang, 'Désactivée', 'Disabled', 'معطلة')}
            </span>
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Encaissé en ligne (SATIM)', 'Collected online (SATIM)', 'المحصل إلكترونياً')}</div>
          <div className="kpi-v num">{money(paidTotal, lang)}</div>
        </div>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Ordres en attente', 'Pending orders', 'طلبات قيد الانتظار')}</div>
          <div className="kpi-v num">{pendingOrders.length}</div>
        </div>
        <div className="kpi">
          <div className="kpi-l">{tr3(lang, 'Transactions validées', 'Approved transactions', 'عمليات مقبولة')}</div>
          <div className="kpi-v num">{paidOrders.length}</div>
        </div>
      </div>

      <div className="grid-2">
        {/* Gateway Configuration */}
        <div className="card">
          <div className="card-h">
            <span>{tr3(lang, 'Configuration Passerelle SATIM (CIB / Edahabia)', 'SATIM Gateway Settings (CIB / Edahabia)', 'إعدادات بوابة SATIM (CIB / الذهبية)')}</span>
            <span className="pill info">DZD · ISO 012</span>
          </div>
          <form className="card-b fields" onSubmit={saveConfig}>
            <label className="check-row">
              <input
                type="checkbox"
                checked={cfg.enabled}
                disabled={!canWrite}
                onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })}
              />
              {tr3(lang, 'Activer le paiement d’acompte en ligne (CIB / Edahabia) sur le lien de réservation', 'Enable online CIB / Edahabia deposit on public booking page', 'تفعيل الدفع الإلكتروني للعربون على رابط الحجز')}
            </label>
            <div className="fields two">
              <Field label={tr3(lang, 'Environnement', 'Environment', 'البيئة')}>
                <select
                  className="select"
                  value={cfg.mode}
                  disabled={!canWrite}
                  onChange={(e) => setCfg({ ...cfg, mode: e.target.value })}
                >
                  <option value="sandbox">{tr3(lang, 'Sandbox / Simulation locale', 'Sandbox / Local test', 'وضع التجربة (Sandbox)')}</option>
                  <option value="production">{tr3(lang, 'Production (Passerelle bancaire)', 'Production (Live gateway)', 'وضع الإنتاج (Production)')}</option>
                </select>
              </Field>
              <Field label={tr3(lang, 'Acompte par défaut (%)', 'Default deposit (%)', 'نسبة العربون (%)')}>
                <input
                  className="input"
                  type="number"
                  min="5"
                  max="100"
                  disabled={!canWrite}
                  value={cfg.depositPct}
                  onChange={(e) => setCfg({ ...cfg, depositPct: Number(e.target.value) || 30 })}
                />
              </Field>
            </div>
            <div className="fields two">
              <Field label={tr3(lang, 'Code Marchand SATIM', 'SATIM Merchant ID', 'رمز التاجر SATIM')}>
                <input
                  className="input"
                  placeholder="EX: M0160001234"
                  disabled={!canWrite}
                  value={cfg.merchantId}
                  onChange={(e) => setCfg({ ...cfg, merchantId: e.target.value })}
                />
              </Field>
              <Field label={tr3(lang, 'Terminal ID (TID e-commerce)', 'Terminal ID (TID)', 'رقم المحطة TID')}>
                <input
                  className="input"
                  placeholder="EX: E0100045"
                  disabled={!canWrite}
                  value={cfg.terminalId}
                  onChange={(e) => setCfg({ ...cfg, terminalId: e.target.value })}
                />
              </Field>
            </div>
            <Field label={tr3(lang, 'URL de retour HTTPS (optionnel)', 'HTTPS Return URL (optional)', 'رابط العودة HTTPS')}>
              <input
                className="input"
                type="url"
                placeholder="https://mon-hotel.dz/paiement/retour"
                disabled={!canWrite}
                value={cfg.returnUrl}
                onChange={(e) => setCfg({ ...cfg, returnUrl: e.target.value })}
              />
            </Field>
            <label className="check-row">
              <input
                type="checkbox"
                checked={cfg.autoConfirmOnPaid}
                disabled={!canWrite}
                onChange={(e) => setCfg({ ...cfg, autoConfirmOnPaid: e.target.checked })}
              />
              {tr3(lang, 'Confirmer automatiquement les réservations en Option dès validation SATIM', 'Auto-confirm Option reservations once SATIM payment succeeds', 'تأكيد الحجز تلقائياً عند نجاح الدفع')}
            </label>
            <div className="folio-box tiny muted">
              <Icon name="lock" size={13} />{' '}
              {activeHubSatim
                ? tr3(
                    lang,
                    activeHubSatim.configured
                      ? `Hub V2 connecté — Passerelle SATIM Production prête côté serveur (Terminal ${activeHubSatim.terminalId} · ${activeHubSatim.apiHost}).`
                      : `Hub V2 connecté — Mode Sandbox serveur actif. Configurez SATIM_USER, SATIM_PASSWORD et SATIM_TERMINAL_ID dans .env côté serveur pour passer en Production.`,
                    activeHubSatim.configured
                      ? `V2 Hub connected — Server-side SATIM Production ready (Terminal ${activeHubSatim.terminalId} · ${activeHubSatim.apiHost}).`
                      : `V2 Hub connected — Server Sandbox active. Set SATIM_USER, SATIM_PASSWORD, and SATIM_TERMINAL_ID in server .env for live Production.`,
                    activeHubSatim.configured
                      ? `خادم Hub V2 متصل — بوابة SATIM للإنتاج جاهزة على الخادم (${activeHubSatim.terminalId}).`
                      : `خادم Hub V2 متصل — وضع التجربة نشط. أضف بيانات SATIM في ملف .env على الخادم للتفعيل الفعلي.`,
                  )
                : tr3(
                    lang,
                    'Sécurité : les identifiants privés SATIM (mot de passe API / certificat) ne sont jamais enregistrés dans le navigateur ; configurez-les uniquement en variables d’environnement côté serveur Hub V2.',
                    'Security: private SATIM API credentials are never stored in browser state; keep them strictly in server-side V2 Hub environment variables.',
                    'الأمان: لا تُحفظ مفاتيح SATIM السرية أبداً في المتصفح بل تبقى حصراً في خادم Hub V2.',
                  )}
            </div>
            {canWrite && (
              <div className="row">
                <button type="submit" className="btn gold sm">
                  {tr3(lang, 'Enregistrer la configuration SATIM', 'Save SATIM configuration', 'حفظ إعدادات SATIM')}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Create SATIM Deposit Order */}
        <div className="card">
          <div className="card-h">{tr3(lang, 'Générer une demande d’acompte SATIM', 'Create SATIM Deposit Payment Order', 'إنشاء طلب دفع عربون SATIM')}</div>
          <form className="card-b fields" onSubmit={createOrder}>
            <Field label={tr3(lang, 'Réservation concernée', 'Target Reservation', 'الحجز المعني')}>
              <select
                className="select"
                value={selectedSummary?.resId || ''}
                onChange={(e) => {
                  setPickedResId(e.target.value)
                  setCustomAmt('')
                }}
              >
                {activeReservations.length === 0 && (
                  <option value="">{tr3(lang, 'Aucune réservation active', 'No active reservation', 'لا يوجد حجز نشط')}</option>
                )}
                {activeReservations.map((s) => (
                  <option key={s.resId} value={s.resId}>
                    Ch. {s.roomNumber || '—'} · {s.guestName} (Reste: {money(s.due, lang)})
                  </option>
                ))}
              </select>
            </Field>
            {selectedSummary && (
              <div className="folio-box">
                <div className="folio-line">
                  <span>{tr3(lang, 'Total TTC / Reste dû', 'Total TTC / Balance due', 'المجموع / المتبقي')}</span>
                  <b className="num">{money(selectedSummary.gross, lang)} / {money(selectedSummary.due, lang)}</b>
                </div>
                <div className="folio-line">
                  <span>{tr3(lang, `Acompte suggéré (${savedCfg.depositPct}%)`, `Suggested deposit (${savedCfg.depositPct}%)`, `العربون المقترح (${savedCfg.depositPct}%)`)}</span>
                  <b className="num">{money(selectedSummary.suggestedDeposit, lang)}</b>
                </div>
              </div>
            )}
            <div className="fields two">
              <Field label={tr3(lang, 'Montant acompte (DA)', 'Deposit amount (DZD)', 'مبلغ العربون (دج)')}>
                <input
                  className="input"
                  type="number"
                  min="1"
                  placeholder={String(selectedSummary?.suggestedDeposit || '')}
                  value={customAmt}
                  onChange={(e) => setCustomAmt(e.target.value)}
                />
              </Field>
              <Field label={tr3(lang, 'Réseau carte', 'Card Network', 'شبكة البطاقة')}>
                <select className="select" value={network} onChange={(e) => setNetwork(e.target.value)}>
                  <option value="CIB">CIB (Interbancaire)</option>
                  <option value="EDAHABIA">Edahabia (Algérie Poste)</option>
                </select>
              </Field>
            </div>
            <Field label={tr3(lang, 'Note / référence', 'Note / reference', 'ملاحظة')}>
              <input
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr3(lang, 'Ex. Acompte envoyé par WhatsApp / email', 'e.g. Deposit link sent via WhatsApp', 'مثال: رابط دفع مرسل عبر واتساب')}
              />
            </Field>
            {canBill && (
              <div className="row">
                <button type="submit" className="btn gold sm" disabled={!selectedSummary || effectiveAmount <= 0}>
                  {tr3(lang, 'Créer l’ordre SATIM', 'Create SATIM Order', 'إنشاء طلب SATIM')}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* SATIM Orders Ledger */}
      <div className="card">
        <div className="card-h" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span>{tr3(lang, 'Journal des paiements en ligne SATIM (CIB / Edahabia)', 'SATIM Online Payments Ledger (CIB / Edahabia)', 'سجل المدفوعات الإلكترونية SATIM')}</span>
          <button
            type="button"
            className="btn sm ghost"
            disabled={orders.length === 0}
            onClick={() => {
              downloadText(`helys-satim-${todayISO()}.csv`, buildSatimOrdersCsv(orders, lang), 'text/csv;charset=utf-8')
              api.toast('excelOk')
            }}
          >
            <Icon name="download" size={14} /> CSV
          </button>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{tr3(lang, 'N° Commande', 'Order No', 'رقم الطلب')}</th>
                <th>{tr3(lang, 'Client / Ch.', 'Guest / Room', 'الزبون / الغرفة')}</th>
                <th>{tr3(lang, 'Réseau', 'Network', 'الشبكة')}</th>
                <th className="right">{tr3(lang, 'Montant', 'Amount', 'المبلغ')}</th>
                <th>{tr3(lang, 'Statut', 'Status', 'الحالة')}</th>
                <th>{tr3(lang, 'Code Auth', 'Auth Code', 'رمز الموافقة')}</th>
                <th className="right">{tr3(lang, 'Actions', 'Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 && (
                <tr><td colSpan={7} className="muted">{tr3(lang, 'Aucun ordre SATIM enregistré.', 'No SATIM orders yet.', 'لا توجد طلبات SATIM بعد.')}</td></tr>
              )}
              {orders.map((o) => {
                const pillTone = o.status === 'paid' ? 'good' : o.status === 'pending' ? 'warn' : 'bad'
                const stTxt = o.status === 'paid'
                  ? tr3(lang, 'Payé', 'Paid', 'مدفوع')
                  : o.status === 'pending'
                    ? tr3(lang, 'En attente', 'Pending', 'قيد الانتظار')
                    : o.status === 'failed'
                      ? tr3(lang, 'Refusé', 'Declined', 'مرفوض')
                      : tr3(lang, 'Annulé', 'Cancelled', 'ملغى')
                return (
                  <tr key={o.id}>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      <b>{o.orderNumber}</b>
                      <div className="tiny muted">{o.mode === 'sandbox' ? 'SANDBOX' : 'PROD'}</div>
                    </td>
                    <td>
                      {o.guestName || '—'}
                      {o.roomNumber ? <span className="tiny muted"> · Ch. {o.roomNumber}</span> : null}
                    </td>
                    <td><span className="pill info">{o.cardNetwork}</span></td>
                    <td className="right num"><b>{money(o.amountDzd, lang)}</b></td>
                    <td><span className={`pill ${pillTone}`}>{stTxt}</span></td>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{o.authCode || '—'}</td>
                    <td className="right" style={{ whiteSpace: 'nowrap' }}>
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        {o.status === 'pending' && canBill && (
                          <>
                            <button
                              type="button"
                              className="btn sm gold"
                              onClick={() => {
                                api.settleSatimOrder(o.id, { status: 'paid' })
                                api.toast('saved')
                              }}
                            >
                              {tr3(lang, 'Confirmer payé', 'Confirm paid', 'تأكيد الدفع')}
                            </button>
                            <button
                              type="button"
                              className="btn sm ghost"
                              onClick={() => api.settleSatimOrder(o.id, { status: 'failed' })}
                            >
                              {tr3(lang, 'Refusé', 'Decline', 'رفض')}
                            </button>
                          </>
                        )}
                        {o.status === 'paid' && (
                          <button
                            type="button"
                            className="btn sm ghost"
                            onClick={() => printSatimReceipt(state, o, lang)}
                          >
                            <Icon name="print" size={14} /> {tr3(lang, 'Reçu SATIM', 'SATIM Receipt', 'وصل SATIM')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Pillar 3C: Anti-Turnover Onboarding, Shift Checklists & Adoption Hub ─────

export function AntiTurnoverPanel() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today || todayISO()
  const canManage = can(state.user?.role, 'settingsWrite')

  const [shiftDate, setShiftDate] = useState(today)
  const [shiftId, setShiftId] = useState('morning')
  const [pickedUserId, setPickedUserId] = useState(state.user?.id || '')

  const adoption = useMemo(() => computeOperationalAdoptionScore(state, today), [state, today])
  const readiness = useMemo(() => computeStaffReadiness(state.users, state.staffOnboarding), [state.users, state.staffOnboarding])
  const shiftProgress = useMemo(
    () => computeShiftChecklistProgress(state.shiftChecklists, shiftDate, shiftId),
    [state.shiftChecklists, shiftDate, shiftId],
  )

  const users = state.users || EMPTY_LIST
  const activeTargetUser = canManage
    ? (users.find((u) => u.id === pickedUserId) || state.user || users[0])
    : (state.user || users[0])

  const targetDrills = ROLE_DRILLS[activeTargetUser?.role] || ROLE_DRILLS.reception
  const targetDoneMap = (state.staffOnboarding || {})[activeTargetUser?.id] || {}
  const targetDoneCount = targetDrills.filter((d) => Boolean(targetDoneMap[d.id])).length
  const targetPct = targetDrills.length ? Math.round((targetDoneCount / targetDrills.length) * 100) : 100

  const adoptionTone = adoption.level === 'strong' ? 'good' : adoption.level === 'watch' ? 'warn' : 'bad'
  const adoptionLabel = adoption.level === 'strong'
    ? tr3(lang, 'Adoption solide (Zéro retour papier)', 'Strong adoption (Paperless)', 'اعتماد قوي')
    : adoption.level === 'watch'
      ? tr3(lang, 'Adoption à consolider', 'Adoption needs consolidation', 'يحتاج تعزيزاً')
      : tr3(lang, 'Risque de retour au cahier papier', 'Risk of paper fallback', 'خطر العودة للورق')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 18 }}>
      {/* Adoption Score Banner & KPIs */}
      <div className="card">
        <div className="card-h" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span>{tr3(lang, 'Pilotage Adoption Numérique & Anti-Turnover', 'Digital Adoption & Anti-Turnover Hub', 'متابعة الاعتماد الرقمي والتأهيل السريع')}</span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className={`pill ${adoptionTone}`}>{adoption.score} / 100 · {adoptionLabel}</span>
            {!state.trainingMode ? (
              <button type="button" className="btn sm gold" onClick={() => api.enterTraining()}>
                {tr3(lang, 'Lancer le Mode Formation (Bac à sable)', 'Launch Training Sandbox', 'بدء وضع التدريب')}
              </button>
            ) : (
              <button type="button" className="btn sm danger" onClick={() => api.exitTraining()}>
                {tr3(lang, 'Quitter le Mode Formation', 'Exit Training Sandbox', 'إنهاء وضع التدريب')}
              </button>
            )}
          </div>
        </div>
        <div className="card-b">
          <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))' }}>
            <div className="kpi">
              <div className="kpi-l">{tr3(lang, 'Police Loi 08-11 complète', 'Police Law 08-11 Complete', 'اكتمال بيانات الشرطة 08-11')}</div>
              <div className="kpi-v num">{adoption.policePct}%</div>
            </div>
            <div className="kpi">
              <div className="kpi-l">{tr3(lang, 'Discipline clôture caisse', 'Cash Close Discipline', 'انضباط إغلاق الصندوق')}</div>
              <div className="kpi-v num">{adoption.cashDisciplinePct}%</div>
            </div>
            <div className="kpi">
              <div className="kpi-l">{tr3(lang, 'Équipe certifiée HELYS', 'Staff Certified on HELYS', 'تأهيل الفريق')}</div>
              <div className="kpi-v num">{adoption.certifiedCount} / {adoption.totalUsers} ({adoption.teamCertPct}%)</div>
            </div>
            <div className="kpi">
              <div className="kpi-l">{tr3(lang, 'Fiabilité Canaux OTA', 'OTA Channel Safety', 'موثوقية قنوات الحجز')}</div>
              <div className="kpi-v num">{adoption.channelSafetyPct}%</div>
            </div>
          </div>
        </div>
      </div>

      {/* Shift Checklists + Team Certification */}
      <div className="grid-2">
        <div className="card">
          <div className="card-h" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span>{tr3(lang, 'Checklists de Quart Quotidiennes', 'Daily Shift Checklists', 'قوائم التحقق لكل مناوبة')}</span>
            <span className={`pill ${shiftProgress.pct === 100 ? 'good' : 'info'}`}>
              {shiftProgress.done} / {shiftProgress.total} ({shiftProgress.pct}%)
            </span>
          </div>
          <div className="card-b fields">
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="input"
                type="date"
                aria-label={tr3(lang, 'Date du quart', 'Shift date', 'تاريخ المناوبة')}
                value={shiftDate}
                onChange={(e) => setShiftDate(e.target.value || today)}
                style={{ width: 150 }}
              />
              <div className="tabs" style={{ flexWrap: 'wrap' }}>
                {SHIFT_TEMPLATES.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    className={shiftId === sh.id ? 'on' : ''}
                    onClick={() => setShiftId(sh.id)}
                  >
                    {lang === 'ar' ? sh.labelAr : lang === 'en' ? sh.labelEn : sh.labelFr}
                  </button>
                ))}
              </div>
            </div>
            <div className="fields" style={{ gap: 8 }}>
              {shiftProgress.items.map((it) => (
                <label
                  key={it.id}
                  className="check-row"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={it.checked}
                      onChange={() => api.toggleShiftCheck(shiftDate, shiftId, it.id)}
                    />
                    <span style={{ textDecoration: it.checked ? 'line-through' : 'none', opacity: it.checked ? 0.65 : 1 }}>
                      {lang === 'ar' ? it.ar : lang === 'en' ? it.en : it.fr}
                    </span>
                  </span>
                  {it.checked && (
                    <span className="tiny muted" style={{ whiteSpace: 'nowrap' }}>
                      {it.by}{it.at ? ` · ${formatTime(it.at, lang)}` : ''}
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Team Onboarding & Certification Matrix */}
        <div className="card">
          <div className="card-h" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span>{tr3(lang, 'Intégration Express (15 min) & Certification', '15-Min Express Onboarding & Certification', 'التأهيل السريع والشهادة الداخلية')}</span>
            <span className={`pill ${targetPct >= 80 ? 'good' : 'warn'}`}>
              {targetDoneCount} / {targetDrills.length} ({targetPct}%)
            </span>
          </div>
          <div className="card-b fields">
            {canManage && users.length > 1 && (
              <Field label={tr3(lang, 'Membre de l’équipe à suivre / certifier', 'Team member to track / certify', 'عضو الفريق')}>
                <select
                  className="select"
                  value={activeTargetUser?.id || ''}
                  onChange={(e) => setPickedUserId(e.target.value)}
                >
                  {users.map((u) => {
                    const row = readiness.rows.find((x) => x.userId === u.id)
                    return (
                      <option key={u.id} value={u.id}>
                        {u.name || u.username} ({t(lang, roleLabelKey(u.role))}) — {row?.pct ?? 0}%
                      </option>
                    )
                  })}
                </select>
              </Field>
            )}
            <div className="fields" style={{ gap: 8 }}>
              {targetDrills.map((d) => {
                const checked = Boolean(targetDoneMap[d.id])
                return (
                  <label
                    key={d.id}
                    className="check-row"
                    style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => api.toggleStaffDrill(activeTargetUser?.id, d.id)}
                    />
                    <span style={{ textDecoration: checked ? 'line-through' : 'none', opacity: checked ? 0.65 : 1 }}>
                      {lang === 'ar' ? d.ar : lang === 'en' ? d.en : d.fr}
                    </span>
                  </label>
                )
              })}
            </div>
            {canManage && readiness.rows.length > 0 && (
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table className="data">
                  <thead>
                    <tr>
                      <th>{tr3(lang, 'Collaborateur', 'Staff Member', 'الموظف')}</th>
                      <th>{t(lang, 'role')}</th>
                      <th className="right">{tr3(lang, 'Score', 'Score', 'التقدم')}</th>
                      <th>{tr3(lang, 'Statut', 'Status', 'الحالة')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readiness.rows.map((r) => (
                      <tr key={r.userId}>
                        <td style={{ whiteSpace: 'nowrap' }}><b>{r.name}</b></td>
                        <td style={{ whiteSpace: 'nowrap' }}>{t(lang, roleLabelKey(r.role))}</td>
                        <td className="right num" style={{ whiteSpace: 'nowrap' }}>{r.done}/{r.total} ({r.pct}%)</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`pill ${r.certified ? 'good' : 'warn'}`}>
                            {r.certified
                              ? tr3(lang, 'Certifié', 'Certified', 'مؤهل')
                              : tr3(lang, 'En formation', 'In training', 'قيد التدريب')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
