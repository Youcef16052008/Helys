import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { CondPill, StatusPill } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { can } from '../roles.js'
import {
  addDays,
  breakfastList,
  computeStats,
  formatDate,
  formatTime,
  foreignOccupants,
  guestName,
  isGuestRoom,
  money,
  nights,
  occupantComplete,
  stayOccupants,
} from '../utils.js'
import {
  printBreakfast,
  printComplaintsRegister,
  printDayLists,
  printEtrangerFichesPeriod,
  printPoliceFichesPeriod,
  printPoliceRegister,
  printStayEtranger,
  printStayPolice,
} from '../reports.js'
import { CheckInPay } from '../ReservationModal.jsx'
import { COMPLAINT_CATEGORIES, COMPLAINT_DEPARTMENTS, pendingForeignDeclarations } from '../compliance.js'

const FD_TXT = {
  fr: {
    tape7: 'Planning 7j',
    tactile: 'Plan tactile',
    inHouseTab: 'En séjour',
    queueFlow: 'Flux du jour',
    queueOps: 'Ménage & 24h',
    allFloors: 'Tous',
    floor: 'Étage',
    occLabel: 'Occupation',
    flowLabel: 'Arrivées / Départs',
    opsLabel: 'Ménage & Police 24h',
    cashLabel: 'Encaissements du jour',
    readyLabel: 'Chambres prêtes',
    markReady: 'Prête',
    markDirty: 'À nettoyer',
    freeRoom: 'Disponible',
    bookCell: 'Réserver',
    filterInHouse: 'Filtrer client, chambre, téléphone…',
    cleanAllGood: 'Toutes les chambres sont prêtes.',
    foreignPending: 'décl. 24h en attente',
    toClean: 'à nettoyer',
    readyShort: 'prêtes',
    unpaidFolios: 'folios avec solde dû',
    docsMenu: 'Documents & Police',
    secExploit: 'Exploitation du jour',
    secPolice: 'Conformité Police',
    filterUnpaid: 'Impayés',
    cycleHkTitle: 'Cliquer pour changer le statut ménage',
  },
  en: {
    tape7: '7-Day Tape',
    tactile: 'Touch Rack',
    inHouseTab: 'In-House',
    queueFlow: 'Today Flow',
    queueOps: 'HK & 24h',
    allFloors: 'All',
    floor: 'Floor',
    occLabel: 'Occupancy',
    flowLabel: 'Arrivals / Departures',
    opsLabel: 'Housekeeping & 24h',
    cashLabel: 'Collected Today',
    readyLabel: 'Ready Rooms',
    markReady: 'Ready',
    markDirty: 'Dirty',
    freeRoom: 'Available',
    bookCell: 'Book',
    filterInHouse: 'Filter guest, room, phone…',
    cleanAllGood: 'All guest rooms are ready.',
    foreignPending: '24h decl. pending',
    toClean: 'to clean',
    readyShort: 'ready',
    unpaidFolios: 'folios with balance due',
    docsMenu: 'Documents & Police',
    secExploit: 'Daily Operations',
    secPolice: 'Police Compliance',
    filterUnpaid: 'Unpaid',
    cycleHkTitle: 'Click to cycle housekeeping status',
  },
  ar: {
    tape7: 'الجدول 7 أيام',
    tactile: 'مخطط الغرف',
    inHouseTab: 'المقيمون',
    queueFlow: 'حركة اليوم',
    queueOps: 'التنظيف و24سا',
    allFloors: 'الكل',
    floor: 'الطابق',
    occLabel: 'نسبة الإشغال',
    flowLabel: 'الوصول / المغادرة',
    opsLabel: 'التنظيف والشرطة 24سا',
    cashLabel: 'تحصيلات اليوم',
    readyLabel: 'الغرف الجاهزة',
    markReady: 'جاهزة',
    markDirty: 'للتنظيف',
    freeRoom: 'شاغرة',
    bookCell: 'حجز',
    filterInHouse: 'بحث عن نزيل أو غرفة أو هاتف…',
    cleanAllGood: 'جميع الغرف جاهزة للاستقبال.',
    foreignPending: 'تصريح 24سا معلق',
    toClean: 'للتنظيف',
    readyShort: 'جاهزة',
    unpaidFolios: 'فواتير برصيد مستحق',
    docsMenu: 'الوثائق والشرطة',
    secExploit: 'عمليات اليوم',
    secPolice: 'الامتثال للشرطة',
    filterUnpaid: 'غير مسدد',
    cycleHkTitle: 'انقر لتغيير حالة التنظيف',
  },
}

function fdt(lang, key) {
  return (FD_TXT[lang] || FD_TXT.fr)[key] || FD_TXT.fr[key]
}

const ACTIVE_TAPE_STATUSES = new Set(['option', 'confirmed', 'checked_in'])

export default function FrontDesk({ onNew, onOpen }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const role = state.user?.role
  const today = state.today
  const stats = computeStats(state, today)

  const [viewMode, setViewMode] = useState('tape') // 'tape' | 'tactile' | 'inhouse'
  const [queueTab, setQueueTab] = useState('flow') // 'flow' | 'ops'
  const [floorFilter, setFloorFilter] = useState('all')
  const [inHouseQuery, setInHouseQuery] = useState('')
  const [onlyUnpaid, setOnlyUnpaid] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)
  const docsRef = useRef(null)

  useEffect(() => {
    if (!docsOpen) return undefined
    const onDoc = (e) => {
      if (docsRef.current && !docsRef.current.contains(e.target)) setDocsOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setDocsOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [docsOpen])

  const [relay, setRelay] = useState('')
  const [ci, setCi] = useState(null)
  const [lostDesc, setLostDesc] = useState('')
  const [lostRoom, setLostRoom] = useState('')
  const [lostWho, setLostWho] = useState('')
  const [fDeclId, setFDeclId] = useState('')
  const [fDeclChan, setFDeclChan] = useState('police')
  const [fDeclRef, setFDeclRef] = useState('')
  const [cmpFilter, setCmpFilter] = useState('open')
  const [cmpRoom, setCmpRoom] = useState('')
  const [cmpGuest, setCmpGuest] = useState('')
  const [cmpCat, setCmpCat] = useState('room')
  const [cmpDept, setCmpDept] = useState('reception')
  const [cmpPaperRef, setCmpPaperRef] = useState('')
  const [cmpDesc, setCmpDesc] = useState('')
  const [cmpActionEdit, setCmpActionEdit] = useState({})

  const bfToday = breakfastList(state, addDays(today, -1))
  const bfTomorrow = breakfastList(state, today)
  const notes = (state.handovers || []).filter((h) => h.date === today).slice(0, 8)
  const foreignList = useMemo(
    () => pendingForeignDeclarations(state),
    [state],
  )
  const pendingForeign = useMemo(
    () => foreignList.filter((x) => x.status !== 'declared'),
    [foreignList],
  )

  const guestRooms = useMemo(
    () => (state.rooms || [])
      .filter(isGuestRoom)
      .slice()
      .sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true })),
    [state.rooms],
  )

  const floors = useMemo(() => {
    const set = new Set()
    guestRooms.forEach((r) => {
      if (r.floor !== undefined && r.floor !== null && r.floor !== '') set.add(String(r.floor))
    })
    return [...set].sort((a, b) => Number(a) - Number(b))
  }, [guestRooms])

  const filteredRooms = useMemo(() => {
    if (floorFilter === 'all') return guestRooms
    return guestRooms.filter((r) => String(r.floor) === floorFilter)
  }, [guestRooms, floorFilter])

  const dirtyRooms = useMemo(
    () => guestRooms.filter((r) => r.condition === 'dirty' || r.condition === 'cleaning'),
    [guestRooms],
  )

  const tapeDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(today, i)),
    [today],
  )

  // Map active stay per room for fast O(1) lookup in Mini Tape Chart & Tactile Room Rack
  const roomStaysMap = useMemo(() => {
    const map = new Map()
    const windowEnd = addDays(today, 7)
    for (const r of state.reservations || []) {
      if (!ACTIVE_TAPE_STATUSES.has(r.status)) continue
      if (r.checkOut <= today || r.checkIn >= windowEnd) continue
      if (!map.has(r.roomId)) map.set(r.roomId, [])
      map.get(r.roomId).push(r)
    }
    return map
  }, [state.reservations, today])

  const currentStayByRoom = useMemo(() => {
    const map = new Map()
    for (const r of state.reservations || []) {
      if (r.status === 'checked_in') {
        map.set(r.roomId, r)
      } else if ((r.status === 'confirmed' || r.status === 'option') && r.checkIn <= today && r.checkOut > today) {
        if (!map.has(r.roomId)) map.set(r.roomId, r)
      }
    }
    return map
  }, [state.reservations, today])

  const unpaidActiveCount = useMemo(
    () => stats.inHouse.filter((r) => (api.folioOf(r)?.due || 0) > 0).length,
    [stats.inHouse, api],
  )

  const filteredInHouse = useMemo(() => {
    const q = inHouseQuery.trim().toLowerCase()
    if (!q) return stats.inHouse
    return stats.inHouse.filter((r) => {
      const g = api.guestById(r.guestId)
      const rm = api.roomById(r.roomId)
      const hay = `${rm?.number || ''} ${guestName(g)} ${g?.phone || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [stats.inHouse, inHouseQuery, api])

  const complaintsAll = state.complaints || []
  const complaintsOpenCount = complaintsAll.filter((c) => c.status !== 'closed').length
  const complaintsFiltered = complaintsAll.filter((c) => {
    if (cmpFilter === 'all') return true
    if (cmpFilter === 'open') return c.status !== 'closed'
    return c.status === cmpFilter
  })

  function policeOk(r) {
    const g = api.guestById(r.guestId)
    return stayOccupants(r, g).every(occupantComplete)
  }

  function doIn(r) {
    if (api.roomById(r.roomId)?.condition === 'ooo') {
      api.toast(t(lang, 'roomOutOfService'))
      return
    }
    if (!policeOk(r) && !confirm(t(lang, 'policeWarn'))) return
    setCi(r)
  }

  function doOut(r) {
    const fo = api.folioOf(r)
    if (fo.due > 0 && !confirm(t(lang, 'settleWarn'))) return
    if (!confirm(t(lang, 'confirmCheckOut', { name: guestName(api.guestById(r.guestId)), room: api.roomById(r.roomId)?.number }))) return
    api.checkOut(r.id)
    api.toast(t(lang, 'checkedOutOk'))
  }

  function toggleRoomClean(rm, nextCondition) {
    api.setRoom({ ...rm, condition: nextCondition })
    api.toast(t(lang, 'saved'))
  }

  function cycleRoomCondition(rm) {
    if (rm.condition === 'ooo') return
    const next = rm.condition === 'dirty' ? 'cleaning' : rm.condition === 'cleaning' ? 'ready' : 'dirty'
    toggleRoomClean(rm, next)
  }

  const canSeeRevenue = can(role, 'seeCa')
  const occPct = Math.round((stats.occRate || 0) * 100)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t(lang, 'receptionDay')}</h1>
          <p>{formatDate(today, lang, { weekday: true })} · {state.settings.checkInTime} / {state.settings.checkOutTime}</p>
        </div>
        <div className="row">
          <div className="pop-wrap" ref={docsRef}>
            <button
              type="button"
              className="btn ghost sm"
              aria-expanded={docsOpen}
              onClick={() => setDocsOpen((v) => !v)}
            >
              <Icon name="print" size={15} /> {fdt(lang, 'docsMenu')} <Icon name="chevD" size={13} />
            </button>
            {docsOpen && (
              <div className="pop-menu" role="menu">
                <div className="pop-sec">{fdt(lang, 'secExploit')}</div>
                <button type="button" role="menuitem" onClick={() => { setDocsOpen(false); printDayLists(state, t, lang) }}>
                  <Icon name="print" size={14} /> {t(lang, 'printDayLists')}
                </button>
                <div className="pop-sep" />
                <div className="pop-sec">{fdt(lang, 'secPolice')}</div>
                <button type="button" role="menuitem" onClick={() => { setDocsOpen(false); printPoliceRegister(state, today, today, t, lang) }}>
                  <Icon name="book" size={14} /> {t(lang, 'policeRegister')}
                </button>
                <button type="button" role="menuitem" onClick={() => { setDocsOpen(false); printPoliceFichesPeriod(state, today, today, t, lang) }}>
                  <Icon name="receipt" size={14} /> {t(lang, 'policePrintAll')}
                </button>
                <button type="button" role="menuitem" onClick={() => { setDocsOpen(false); printEtrangerFichesPeriod(state, today, today, t, lang) }}>
                  <Icon name="users" size={14} /> {t(lang, 'etrangerPrintAll')}
                </button>
              </div>
            )}
          </div>
          <button className="btn gold sm" onClick={() => onNew({ status: 'checked_in', source: 'walkin', checkIn: today })}>
            <Icon name="plus" size={15} /> {t(lang, 'walkIn')}
          </button>
        </div>
      </div>

      {/* 4-Column Unified Hairline KPI Strip (Maquette 1 & 2) */}
      <div className="fd-kpis">
        <div className="fd-kpi">
          <span className="fd-kpi-lbl">{fdt(lang, 'occLabel')}</span>
          <span className={`fd-kpi-val ${occPct >= 75 ? 'good' : ''}`}>{occPct}%</span>
          <span className="fd-kpi-sub">
            {stats.occ + stats.reserved}/{stats.sellable} · {stats.available} {fdt(lang, 'readyShort')}
          </span>
        </div>
        <div className="fd-kpi">
          <span className="fd-kpi-lbl">{fdt(lang, 'flowLabel')}</span>
          <span className="fd-kpi-val info">{stats.arrivals.length} / {stats.departures.length}</span>
          <span className="fd-kpi-sub">
            {stats.inHouse.length} {fdt(lang, 'inHouseTab').toLowerCase()} · {stats.paxInHouse} {t(lang, 'pax')}
          </span>
        </div>
        <div className="fd-kpi">
          <span className="fd-kpi-lbl">{fdt(lang, 'opsLabel')}</span>
          <span className={`fd-kpi-val ${pendingForeign.length > 0 ? 'bad' : dirtyRooms.length > 0 ? 'warn' : 'good'}`}>
            {dirtyRooms.length} / {pendingForeign.length}
          </span>
          <span className="fd-kpi-sub">
            {dirtyRooms.length} {fdt(lang, 'toClean')} · {pendingForeign.length} {fdt(lang, 'foreignPending')}
          </span>
        </div>
        <div className="fd-kpi">
          <span className="fd-kpi-lbl">{canSeeRevenue ? fdt(lang, 'cashLabel') : fdt(lang, 'readyLabel')}</span>
          <span className="fd-kpi-val good">
            {canSeeRevenue ? money(stats.revenue, lang) : stats.available}
          </span>
          <span className="fd-kpi-sub">
            {unpaidActiveCount} {fdt(lang, 'unpaidFolios')}
          </span>
        </div>
      </div>

      {/* Split Front-Desk Command Center (Maquette 2 Principal + 1/3/4 Hybrid Modes) */}
      <div className="fd-command">
        <div className="card">
          <div className="card-h fd-mode-bar">
            <div className="fd-seg" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'tape'}
                className={viewMode === 'tape' ? 'on' : ''}
                onClick={() => setViewMode('tape')}
              >
                <Icon name="calendar" size={14} /> {fdt(lang, 'tape7')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'tactile'}
                className={viewMode === 'tactile' ? 'on' : ''}
                onClick={() => setViewMode('tactile')}
              >
                <Icon name="bed" size={14} /> {fdt(lang, 'tactile')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'inhouse'}
                className={viewMode === 'inhouse' ? 'on' : ''}
                onClick={() => setViewMode('inhouse')}
              >
                <Icon name="users" size={14} /> {fdt(lang, 'inHouseTab')} ({stats.inHouse.length})
              </button>
            </div>
            {viewMode === 'tape' && (
              <div className="fd-tape-tools">
                <div className="fd-legend">
                  <span><i className="sw in" />{t(lang, 'stCheckedIn')}</span>
                  <span><i className="sw conf" />{t(lang, 'stConfirmed')}</span>
                  <span><i className="sw opt" />{t(lang, 'stOption')}</span>
                </div>
                {unpaidActiveCount > 0 && (
                  <button
                    type="button"
                    className={`fd-floor-btn ${onlyUnpaid ? 'on-warn' : ''}`}
                    onClick={() => setOnlyUnpaid((v) => !v)}
                  >
                    {fdt(lang, 'filterUnpaid')} ({unpaidActiveCount})
                  </button>
                )}
              </div>
            )}
            {viewMode === 'inhouse' && (
              <input
                className="input"
                style={{ width: 230, height: 32, fontSize: 12.5 }}
                placeholder={fdt(lang, 'filterInHouse')}
                value={inHouseQuery}
                onChange={(e) => setInHouseQuery(e.target.value)}
              />
            )}
          </div>

          {(viewMode === 'tape' || viewMode === 'tactile') && floors.length > 1 && (
            <div className="fd-floor-bar">
              <button
                type="button"
                className={`fd-floor-btn ${floorFilter === 'all' ? 'on' : ''}`}
                onClick={() => setFloorFilter('all')}
              >
                {fdt(lang, 'allFloors')} ({guestRooms.length})
              </button>
              {floors.map((fl) => (
                <button
                  key={fl}
                  type="button"
                  className={`fd-floor-btn ${floorFilter === fl ? 'on' : ''}`}
                  onClick={() => setFloorFilter(fl)}
                >
                  {fdt(lang, 'floor')} {fl}
                </button>
              ))}
            </div>
          )}

          {/* MODE 1: 7-Day Interactive Mini Tape Chart (Maquette 1 & 2) */}
          {viewMode === 'tape' && (
            <div className="fd-tape-wrap">
              <table className="fd-tape-table">
                <thead>
                  <tr>
                    <th className="fd-room-col">{t(lang, 'room')}</th>
                    {tapeDays.map((d, idx) => (
                      <th key={d} className={idx === 0 ? 'is-today' : ''}>
                        {formatDate(d, lang, { short: true })}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredRooms.map((rm) => {
                    const rmType = api.typeById(rm.typeId)
                    const stays = roomStaysMap.get(rm.id) || []
                    const cells = []
                    let dayIdx = 0
                    while (dayIdx < tapeDays.length) {
                      const d = tapeDays[dayIdx]
                      const stay = stays.find((s) => s.checkIn <= d && s.checkOut > d)
                      if (stay) {
                        let span = 1
                        while (dayIdx + span < tapeDays.length && stay.checkOut > tapeDays[dayIdx + span]) {
                          span += 1
                        }
                        const g = api.guestById(stay.guestId)
                        const fo = api.folioOf(stay)
                        const dimmed = onlyUnpaid && fo.due <= 0
                        const unpaidFocus = onlyUnpaid && fo.due > 0
                        cells.push(
                          <td key={d} colSpan={span} className={`fd-tape-cell ${dayIdx === 0 ? 'is-today' : ''}`}>
                            <button
                              type="button"
                              className={`fd-stay-bar ${stay.status} ${dimmed ? 'is-dimmed' : ''} ${unpaidFocus ? 'is-unpaid-focus' : ''}`.trim()}
                              title={`${guestName(g)} · ${stay.checkIn} → ${stay.checkOut}${fo.due > 0 ? ` · ${money(fo.due, lang)}` : ''}`}
                              onClick={() => onOpen(stay)}
                            >
                              <span>{span === 1 ? (g?.lastName || guestName(g)) : guestName(g)}</span>
                              {span >= 2 && fo.due > 0 && (
                                <span className="num" style={{ fontSize: 10.5, opacity: 0.92, flexShrink: 0 }}>{money(fo.due, lang)}</span>
                              )}
                            </button>
                          </td>,
                        )
                        dayIdx += span
                      } else {
                        const isOoo = rm.condition === 'ooo'
                        cells.push(
                          <td
                            key={d}
                            className={`fd-tape-cell ${dayIdx === 0 ? 'is-today' : ''} ${isOoo ? 'is-ooo' : 'is-free'}`}
                            title={isOoo ? t(lang, 'condOoo') : `${fdt(lang, 'bookCell')} ${rm.number} · ${d}`}
                            onClick={() => {
                              if (!isOoo) onNew({ roomId: rm.id, checkIn: d, checkOut: addDays(d, 1) })
                            }}
                          />,
                        )
                        dayIdx += 1
                      }
                    }
                    return (
                      <tr key={rm.id}>
                        <td className="fd-tape-room">
                          <div className="fd-tape-room-top">
                            <span className="fd-tape-room-num">{rm.number}</span>
                            {rm.condition === 'ooo' ? (
                              <CondPill condition={rm.condition} lang={lang} />
                            ) : (
                              <button
                                type="button"
                                className="fd-hk-btn"
                                title={fdt(lang, 'cycleHkTitle')}
                                onClick={() => cycleRoomCondition(rm)}
                              >
                                <CondPill condition={rm.condition} lang={lang} />
                              </button>
                            )}
                          </div>
                          <div className="fd-tape-room-sub">{rmType?.nameFr || rmType?.code || ''}</div>
                        </td>
                        {cells}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* MODE 2: Tactile Touch-First Room Rack (Maquette 3 Stayntouch) */}
          {viewMode === 'tactile' && (
            <div className="fd-tactile-grid">
              {filteredRooms.map((rm) => {
                const rmType = api.typeById(rm.typeId)
                const stay = currentStayByRoom.get(rm.id)
                const g = stay ? api.guestById(stay.guestId) : null
                const fo = stay ? api.folioOf(stay) : null
                const isDirty = rm.condition === 'dirty' || rm.condition === 'cleaning'
                const isOoo = rm.condition === 'ooo'
                return (
                  <div
                    key={rm.id}
                    className={`fd-room-tile ${stay ? 'is-occupied' : ''} ${isDirty ? 'is-dirty' : ''} ${isOoo ? 'is-ooo' : ''}`.trim()}
                  >
                    <div className="fd-room-tile-head">
                      <span className="fd-room-tile-num">{rm.number}</span>
                      <CondPill condition={rm.condition} lang={lang} />
                    </div>
                    <div className="fd-room-tile-guest">
                      {stay ? guestName(g) : fdt(lang, 'freeRoom')}
                    </div>
                    <div className="fd-room-tile-meta">
                      <span>{rmType?.code || rmType?.nameFr || ''}</span>
                      {fo && fo.due > 0 ? (
                        <span className="num" style={{ color: 'var(--bad)', fontWeight: 700 }}>{money(fo.due, lang)}</span>
                      ) : stay ? (
                        <StatusPill status={stay.status} lang={lang} />
                      ) : null}
                    </div>
                    <div className="fd-room-tile-actions">
                      {stay ? (
                        <button type="button" className="btn sm ghost" onClick={() => onOpen(stay)}>
                          {t(lang, 'folio')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn sm gold"
                          disabled={isOoo}
                          onClick={() => onNew({ roomId: rm.id, status: 'checked_in', source: 'walkin', checkIn: today })}
                        >
                          + {fdt(lang, 'bookCell')}
                        </button>
                      )}
                      {!isOoo && (
                        <button
                          type="button"
                          className={`btn sm ${isDirty ? 'good' : 'ghost'}`}
                          onClick={() => toggleRoomClean(rm, isDirty ? 'ready' : 'dirty')}
                        >
                          {isDirty ? fdt(lang, 'markReady') : fdt(lang, 'markDirty')}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* MODE 3: Dense Searchable In-House Table (Maquette 4 OPERA) */}
          {viewMode === 'inhouse' && (
            <div className="table-wrap" style={{ maxHeight: 460 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(lang, 'room')}</th>
                    <th>{t(lang, 'guest')}</th>
                    <th>{t(lang, 'persons')}</th>
                    <th>{t(lang, 'nights')}</th>
                    <th>{t(lang, 'checkOut')}</th>
                    <th className="right">{t(lang, 'paid')}</th>
                    <th className="right">{t(lang, 'due')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInHouse.length === 0 && (
                    <tr>
                      <td colSpan={8}><div className="empty">{t(lang, 'none')}</div></td>
                    </tr>
                  )}
                  {filteredInHouse.map((r) => {
                    const g = api.guestById(r.guestId)
                    const rm = api.roomById(r.roomId)
                    const fo = api.folioOf(r)
                    const pax = (Number(r.adults) || 1) + (Number(r.children) || 0)
                    return (
                      <tr key={r.id} className="clickable" onClick={() => onOpen(r)}>
                        <td className="num"><b>{rm?.number}</b></td>
                        <td>{guestName(g)}<div className="tiny muted">{g?.phone}</div></td>
                        <td className="num">{pax} {t(lang, 'pers')}</td>
                        <td className="num">{nights(r.checkIn, r.checkOut)}</td>
                        <td>{formatDate(r.checkOut, lang)}</td>
                        <td className="right num">{money(fo.paid, lang)}</td>
                        <td className="right num" style={fo.due > 0 ? { color: 'var(--bad)', fontWeight: 700 } : undefined}>
                          {fo.due > 0 ? money(fo.due, lang) : '—'}
                        </td>
                        <td><StatusPill status={r.status} lang={lang} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Live Action Queue (Maquette 2 Cloudbeds Signature) */}
        <aside className="card fd-queue">
          <div className="fd-queue-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={queueTab === 'flow'}
              className={`fd-qtab ${queueTab === 'flow' ? 'on' : ''}`}
              onClick={() => setQueueTab('flow')}
            >
              {fdt(lang, 'queueFlow')} ({stats.arrivals.length + stats.departures.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={queueTab === 'ops'}
              className={`fd-qtab ${queueTab === 'ops' ? 'on' : ''}`}
              onClick={() => setQueueTab('ops')}
            >
              {fdt(lang, 'queueOps')} ({dirtyRooms.length + pendingForeign.length})
            </button>
          </div>

          {queueTab === 'flow' && (
            <div className="fd-queue-list">
              <div className="fd-q-sec">
                <span>{t(lang, 'arrivals')}</span>
                <span className="num">{stats.arrivals.length}</span>
              </div>
              {stats.arrivals.length === 0 && <div className="empty" style={{ padding: '12px 6px' }}>{t(lang, 'noArrivals')}</div>}
              {stats.arrivals.map((r) => {
                const g = api.guestById(r.guestId)
                const rm = api.roomById(r.roomId)
                const fo = api.folioOf(r)
                return (
                  <div className="fd-q-item" key={r.id}>
                    <div className="fd-q-top">
                      <span className="fd-q-name">{guestName(g)}</span>
                      <span className="fd-q-room">{t(lang, 'roomNo', { n: rm?.number })}</span>
                    </div>
                    <div className="fd-q-meta">
                      <span>{nights(r.checkIn, r.checkOut)} {t(lang, 'nightsShort')} · {money(fo.gross, lang)}</span>
                      {fo.due > 0 && <span className="num" style={{ color: 'var(--warn)', fontWeight: 700 }}>{money(fo.due, lang)}</span>}
                    </div>
                    <div className="fd-q-acts">
                      <button className="btn sm good" onClick={() => doIn(r)}>{t(lang, 'doCheckIn')}</button>
                      <button className="btn sm ghost" onClick={() => onOpen(r)}>{t(lang, 'folio')}</button>
                      <button className="btn sm ghost" onClick={() => printStayPolice(state, r, t, lang, g)}>{t(lang, 'policeForm')}</button>
                      {foreignOccupants(r, g).length > 0 && (
                        <button className="btn sm ghost" onClick={() => printStayEtranger(state, r, t, lang, g)}>{t(lang, 'ficheEtranger')}</button>
                      )}
                    </div>
                  </div>
                )
              })}

              <div className="fd-q-sec" style={{ marginTop: 6 }}>
                <span>{t(lang, 'departures')}</span>
                <span className="num">{stats.departures.length}</span>
              </div>
              {stats.departures.length === 0 && <div className="empty" style={{ padding: '12px 6px' }}>{t(lang, 'noDepartures')}</div>}
              {stats.departures.map((r) => {
                const g = api.guestById(r.guestId)
                const rm = api.roomById(r.roomId)
                const fo = api.folioOf(r)
                return (
                  <div className="fd-q-item" key={r.id}>
                    <div className="fd-q-top">
                      <span className="fd-q-name">{guestName(g)}</span>
                      <span className="fd-q-room">{t(lang, 'roomNo', { n: rm?.number })}</span>
                    </div>
                    <div className="fd-q-meta">
                      <span>{fo.due > 0 ? `${t(lang, 'due')} ${money(fo.due, lang)}` : t(lang, 'okBadge')}</span>
                      {fo.due > 0 && <span className="pill due num">{money(fo.due, lang)}</span>}
                    </div>
                    <div className="fd-q-acts">
                      <button className="btn sm info" onClick={() => doOut(r)}>{t(lang, 'doCheckOut')}</button>
                      <button className="btn sm ghost" onClick={() => onOpen(r)}>{t(lang, 'folio')}</button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {queueTab === 'ops' && (
            <div className="fd-queue-list">
              <div className="fd-q-sec">
                <span>{t(lang, 'navRooms')}</span>
                <span className="num">{dirtyRooms.length}</span>
              </div>
              {dirtyRooms.length === 0 && (
                <div className="empty" style={{ padding: '12px 6px' }}>{fdt(lang, 'cleanAllGood')}</div>
              )}
              {dirtyRooms.map((rm) => (
                <div className="fd-q-item" key={rm.id}>
                  <div className="fd-q-top">
                    <span className="fd-q-name num">{t(lang, 'roomNo', { n: rm.number })}</span>
                    <CondPill condition={rm.condition} lang={lang} />
                  </div>
                  <div className="fd-q-acts">
                    <button type="button" className="btn sm good" onClick={() => toggleRoomClean(rm, 'ready')}>
                      <Icon name="check" size={14} /> {fdt(lang, 'markReady')}
                    </button>
                  </div>
                </div>
              ))}

              <div className="fd-q-sec" style={{ marginTop: 6 }}>
                <span>{t(lang, 'foreignDeclTitle')}</span>
                <span className="num">{pendingForeign.length}</span>
              </div>
              {pendingForeign.length === 0 && (
                <div className="empty" style={{ padding: '12px 6px' }}>{t(lang, 'foreignNone')}</div>
              )}
              {pendingForeign.map((item) => {
                const cls = item.status === 'overdue' ? 'bad' : item.status === 'soon' ? 'warn' : 'info'
                return (
                  <div className="fd-q-item" key={item.res.id}>
                    <div className="fd-q-top">
                      <span className="fd-q-name">{guestName(item.guest)}</span>
                      <span className={`pill ${cls} num`}>{item.hoursLeft}h</span>
                    </div>
                    <div className="fd-q-meta">
                      <span>{t(lang, 'roomNo', { n: item.room?.number })} · {item.foreigners.map((f) => f.nationality).filter(Boolean).join(', ')}</span>
                    </div>
                    <div className="fd-q-acts">
                      <button className="btn sm ghost" onClick={() => printStayEtranger(state, item.res, t, lang, item.guest)}>
                        {t(lang, 'ficheEtranger')}
                      </button>
                      <button
                        className="btn sm gold"
                        onClick={() => {
                          setFDeclId(item.res.id)
                          setFDeclChan('police')
                          setFDeclRef('')
                        }}
                      >
                        {t(lang, 'foreignMarkBtn')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </aside>
      </div>

      {/* Foreign 24h Declarations Compliance Panel */}
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-h">
          <span>{t(lang, 'foreignDeclTitle')} · {pendingForeign.length}</span>
          <span className="tiny muted">{t(lang, 'foreignDeclHint')}</span>
        </div>
        <div className="card-b">
          {foreignList.length === 0 && <div className="empty">{t(lang, 'foreignNone')}</div>}
          {foreignList.map((item) => {
            const cls = item.status === 'overdue' ? 'bad' : item.status === 'soon' ? 'warn' : item.status === 'declared' ? 'good' : 'info'
            const badge = item.status === 'declared'
              ? `${t(lang, 'foreignDeclared')} · ${item.channel}${item.ref ? ` (${item.ref})` : ''}`
              : item.status === 'overdue'
                ? t(lang, 'foreignOverdue', { h: Math.abs(item.hoursLeft) })
                : item.status === 'soon'
                  ? t(lang, 'foreignSoon', { h: item.hoursLeft })
                  : t(lang, 'foreignOk', { h: item.hoursLeft })
            return (
              <div key={item.res.id} style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <b>{guestName(item.guest)}</b>
                    <span className="tiny muted" style={{ marginInlineStart: 8 }}>
                      {t(lang, 'roomNo', { n: item.room?.number })} · {item.foreigners.map((f) => f.nationality).filter(Boolean).join(', ')}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <span className={`pill ${cls}`}>{badge}</span>
                    <button className="btn sm ghost" onClick={() => printStayEtranger(state, item.res, t, lang, item.guest)}>
                      {t(lang, 'ficheEtranger')}
                    </button>
                    {item.status !== 'declared' && (
                      <button
                        className="btn sm gold"
                        onClick={() => {
                          setFDeclId(fDeclId === item.res.id ? '' : item.res.id)
                          setFDeclChan('police')
                          setFDeclRef('')
                        }}
                      >
                        {t(lang, 'foreignMarkBtn')}
                      </button>
                    )}
                  </div>
                </div>
                {fDeclId === item.res.id && item.status !== 'declared' && (
                  <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                    <select className="select" value={fDeclChan} onChange={(e) => setFDeclChan(e.target.value)} style={{ width: 200 }}>
                      <option value="police">{t(lang, 'foreignPolice')}</option>
                      <option value="gendarmerie">{t(lang, 'foreignGendarmerie')}</option>
                      <option value="commune">{t(lang, 'foreignCommune')}</option>
                    </select>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 160 }}
                      placeholder={t(lang, 'foreignRef')}
                      value={fDeclRef}
                      onChange={(e) => setFDeclRef(e.target.value)}
                    />
                    <button
                      className="btn sm good"
                      onClick={() => {
                        api.markForeignDeclared(item.res.id, fDeclChan, fDeclRef)
                        setFDeclId('')
                        setFDeclRef('')
                      }}
                    >
                      {t(lang, 'save')}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Today's Guest Requests & Lost/Found */}
      {(() => {
        const asks = (state.reservations || []).filter((r) => (
          (r.wakeUp || r.requests)
          && r.status !== 'cancelled' && r.status !== 'no_show'
          && (r.status === 'checked_in' || r.checkIn === today)
        ))
        const lostOpen = (state.lostItems || []).filter((x) => x.status !== 'returned')
        return (
          <div className="grid-2" style={{ marginTop: 14 }}>
            <div className="card">
              <div className="card-h">{t(lang, 'todayRequests')} · {asks.length}</div>
              <div className="card-b">
                {asks.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
                {asks.map((r) => {
                  const g = api.guestById(r.guestId)
                  const rm = api.roomById(r.roomId)
                  return (
                    <div className="list-item" key={r.id}>
                      <div className="grow">
                        <b>{t(lang, 'roomNo', { n: rm?.number })} · {guestName(g)}</b>
                        <span>{[r.wakeUp && `${t(lang, 'wakeUp')} ${r.wakeUp}`, r.requests].filter(Boolean).join(' · ')}</span>
                      </div>
                      <button className="btn sm ghost" onClick={() => onOpen(r)}>{t(lang, 'view')}</button>
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="card">
              <div className="card-h">{t(lang, 'lostFound')} · {lostOpen.length}</div>
              <div className="card-b">
                <p className="tiny muted">{t(lang, 'lostHint')}</p>
                <div className="row" style={{ flexWrap: 'wrap', marginTop: 6 }}>
                  <select className="select" value={lostRoom} onChange={(e) => setLostRoom(e.target.value)} style={{ width: 110 }}>
                    <option value="">{t(lang, 'room')}</option>
                    {guestRooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.number}</option>
                    ))}
                  </select>
                  <input className="input" style={{ flex: 1, minWidth: 120 }} placeholder={t(lang, 'lostDesc')} value={lostDesc} onChange={(e) => setLostDesc(e.target.value)} />
                  <input className="input" style={{ width: 140 }} placeholder={t(lang, 'lostWho')} value={lostWho} onChange={(e) => setLostWho(e.target.value)} />
                  <button
                    className="btn sm gold"
                    onClick={() => {
                      if (!lostDesc.trim()) return
                      api.addLost({ desc: lostDesc.trim(), roomId: lostRoom, who: lostWho, date: today })
                      setLostDesc('')
                      setLostWho('')
                      api.toast(t(lang, 'saved'))
                    }}
                  >
                    {t(lang, 'lostAdd')}
                  </button>
                </div>
                {lostOpen.slice(0, 8).map((x) => (
                  <div className="list-item" key={x.id}>
                    <div className="grow">
                      <b>{x.desc}</b>
                      <span>{api.roomById(x.roomId)?.number || '—'}{x.who ? ` · ${x.who}` : ''} · {formatDate(x.date, lang)}</span>
                    </div>
                    <button className="btn sm ghost" onClick={() => api.setLost(x.id, { status: 'returned' })}>{t(lang, 'lostReturned')}</button>
                  </div>
                ))}
                {lostOpen.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
              </div>
            </div>
          </div>
        )
      })()}

      {/* Breakfast & Shift Handover */}
      <div className="grid-2" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="card-h">
            {t(lang, 'breakfastList')}
            <button className="btn sm ghost" onClick={() => printBreakfast(state, today, t, lang)}>
              <Icon name="print" size={14} /> {t(lang, 'print')}
            </button>
          </div>
          <div className="card-b">
            <p><b>{t(lang, 'breakfastMorning')}: {bfToday.total}</b> · {bfToday.adults} {t(lang, 'adults')} · {bfToday.children} {t(lang, 'children')}</p>
            <p><b>{t(lang, 'breakfastTomorrow')}: {bfTomorrow.total}</b></p>
            {bfTomorrow.rows.slice(0, 8).map((x) => (
              <div className="list-item" key={x.res.id}>
                <div className="grow">
                  <b className="num">{x.room?.number}</b>
                  <span>{guestName(x.guest)} · {x.adults + x.children} {t(lang, 'pax')}</span>
                </div>
              </div>
            ))}
            {bfTomorrow.rows.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
          </div>
        </div>
        <div className="card">
          <div className="card-h">{t(lang, 'handover')}</div>
          <div className="card-b">
            <p className="tiny muted">{t(lang, 'handoverHint')}</p>
            <textarea className="textarea" value={relay} onChange={(e) => setRelay(e.target.value)} placeholder={t(lang, 'handoverPh')} />
            <button
              className="btn gold sm"
              style={{ marginTop: 8 }}
              onClick={() => {
                if (!relay.trim()) return
                api.addHandover(relay.trim(), today)
                setRelay('')
                api.toast(t(lang, 'saved'))
              }}
            >
              {t(lang, 'save')}
            </button>
            {notes.map((n) => (
              <div className="list-item" key={n.id}>
                <div className="grow">
                  <b>{n.userName}</b>
                  <span>{n.text}</span>
                </div>
                <span className="tiny muted">{formatTime(n.at, lang)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Complaints Register */}
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-h">
          <span>{t(lang, 'complaintsTitle')} · {complaintsOpenCount}</span>
          <div className="row">
            <div className="tabs">
              <button className={cmpFilter === 'open' ? 'on' : ''} onClick={() => setCmpFilter('open')}>{t(lang, 'complaintStatusOpen')}</button>
              <button className={cmpFilter === 'closed' ? 'on' : ''} onClick={() => setCmpFilter('closed')}>{t(lang, 'complaintStatusClosed')}</button>
              <button className={cmpFilter === 'all' ? 'on' : ''} onClick={() => setCmpFilter('all')}>{t(lang, 'all')}</button>
            </div>
            <button className="btn sm ghost" onClick={() => printComplaintsRegister(state, complaintsAll, t, lang)}>
              <Icon name="print" size={14} /> {t(lang, 'print')}
            </button>
          </div>
        </div>
        <div className="card-b">
          <p className="tiny muted" style={{ marginBottom: 10 }}>{t(lang, 'complaintsHint')}</p>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <select className="select" style={{ width: 136 }} value={cmpRoom} onChange={(e) => setCmpRoom(e.target.value)}>
              <option value="">{t(lang, 'room')}</option>
              {guestRooms.map((r) => (
                <option key={r.id} value={r.id}>{r.number}</option>
              ))}
            </select>
            <input className="input" style={{ width: 165 }} placeholder={t(lang, 'guest')} value={cmpGuest} onChange={(e) => setCmpGuest(e.target.value)} />
            <select className="select" style={{ width: 160 }} value={cmpCat} onChange={(e) => setCmpCat(e.target.value)}>
              {COMPLAINT_CATEGORIES.map((c) => <option key={c} value={c}>{t(lang, `cmpCat_${c}`)}</option>)}
            </select>
            <select className="select" style={{ width: 165 }} value={cmpDept} onChange={(e) => setCmpDept(e.target.value)}>
              {COMPLAINT_DEPARTMENTS.map((d) => <option key={d} value={d}>{t(lang, `cmpDept_${d}`)}</option>)}
            </select>
            <input className="input" style={{ width: 205 }} placeholder={t(lang, 'complaintPaperRef')} value={cmpPaperRef} onChange={(e) => setCmpPaperRef(e.target.value)} />
            <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder={t(lang, 'complaintDesc')} value={cmpDesc} onChange={(e) => setCmpDesc(e.target.value)} />
            <button
              className="btn sm gold"
              onClick={() => {
                if (!cmpDesc.trim()) return
                api.addComplaint({
                  roomId: cmpRoom,
                  guestName: cmpGuest.trim(),
                  category: cmpCat,
                  department: cmpDept,
                  paperRegisterRef: cmpPaperRef.trim(),
                  description: cmpDesc.trim(),
                })
                setCmpDesc('')
                setCmpGuest('')
                setCmpPaperRef('')
              }}
            >
              {t(lang, 'complaintNew')}
            </button>
          </div>
          {complaintsFiltered.length === 0 && <div className="empty">{t(lang, 'none')}</div>}
          {complaintsFiltered.slice(0, 15).map((c) => {
            const stCls = c.status === 'closed' ? 'good' : c.status === 'in_progress' ? 'warn' : 'bad'
            const stLbl = c.status === 'closed' ? 'complaintStatusClosed' : c.status === 'in_progress' ? 'complaintStatusProgress' : 'complaintStatusOpen'
            const draftAction = cmpActionEdit[c.id] ?? c.actionTaken ?? ''
            return (
              <div key={c.id} style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <b>{c.roomNumber ? `${t(lang, 'roomNo', { n: c.roomNumber })} · ` : ''}{c.guestName || t(lang, 'guest')}</b>
                    <span className="tiny muted" style={{ marginInlineStart: 8 }}>
                      {formatDate(c.date, lang, { short: true })} · {t(lang, `cmpCat_${c.category}`)} · {t(lang, `cmpDept_${c.department}`)}
                      {c.paperRegisterRef ? ` · #${c.paperRegisterRef}` : ''}
                    </span>
                    <div style={{ marginTop: 2 }}>{c.description}</div>
                    {c.actionTaken && <div className="tiny muted">{t(lang, 'complaintAction')} : {c.actionTaken}</div>}
                  </div>
                  <span className={`pill ${stCls}`}>{t(lang, stLbl)}</span>
                </div>
                {c.status !== 'closed' && (
                  <div className="row" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 180 }}
                      placeholder={t(lang, 'complaintAction')}
                      value={draftAction}
                      onChange={(e) => setCmpActionEdit((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    />
                    {c.status === 'open' && (
                      <button
                        className="btn sm ghost"
                        onClick={() => api.updateComplaint(c.id, { status: 'in_progress', actionTaken: draftAction })}
                      >
                        {t(lang, 'complaintStatusProgress')}
                      </button>
                    )}
                    <button
                      className="btn sm good"
                      onClick={() => api.updateComplaint(c.id, { status: 'closed', actionTaken: draftAction })}
                    >
                      {t(lang, 'complaintResolveBtn')}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {ci && (
        <CheckInPay
          res={api.resById(ci.id) || ci}
          time={state.settings?.checkInTime}
          lang={lang}
          onCancel={() => setCi(null)}
          onConfirm={(pay) => {
            const result = api.checkIn(ci.id, { time: state.settings?.checkInTime })
            if (!result?.ok) {
              api.toast(t(lang, result?.error || 'roomOutOfService'))
              setCi(null)
              return
            }
            if (pay?.amount) api.addPayment(ci.id, pay)
            api.toast(t(lang, 'checkedInOk'))
            setCi(null)
          }}
        />
      )}
    </div>
  )
}
