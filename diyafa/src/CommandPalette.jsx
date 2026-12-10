import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons.jsx'
import { t } from './i18n.js'
import { can, canPage } from './roles.js'
import { folio, formatDate, guestName, money } from './utils.js'

const CMD_COPY = {
  fr: {
    placeholder: 'Rechercher un client, une chambre, un séjour ou une action…',
    triggerPh: 'Client, chambre, séjour…',
    secActions: 'Actions rapides',
    secStays: 'Séjours & réservations',
    secRooms: 'Chambres',
    secPages: 'Navigation',
    actNewRes: 'Nouvelle réservation',
    actWalkIn: 'Check-in direct (Walk-in)',
    actTheme: 'Basculer thème clair / sombre',
    empty: 'Aucun résultat pour cette recherche.',
    hintNav: 'Naviguer',
    hintOpen: 'Ouvrir',
    hintClose: 'Fermer',
    roomBook: 'Réserver',
    paidOk: 'Soldé',
    due: 'dû',
  },
  en: {
    placeholder: 'Search a guest, room, reservation or action…',
    triggerPh: 'Guest, room, stay…',
    secActions: 'Quick actions',
    secStays: 'Reservations & stays',
    secRooms: 'Rooms',
    secPages: 'Navigation',
    actNewRes: 'New reservation',
    actWalkIn: 'Direct Check-in (Walk-in)',
    actTheme: 'Toggle Light / Dark theme',
    empty: 'No matching results found.',
    hintNav: 'Navigate',
    hintOpen: 'Open',
    hintClose: 'Close',
    roomBook: 'Book',
    paidOk: 'Settled',
    due: 'due',
  },
  ar: {
    placeholder: 'ابحث عن نزيل، غرفة، حجز أو إجراء سريع…',
    triggerPh: 'نزيل، غرفة، حجز…',
    secActions: 'إجراءات سريعة',
    secStays: 'الحجوزات والإقامات',
    secRooms: 'الغرف',
    secPages: 'التنقل',
    actNewRes: 'حجز جديد',
    actWalkIn: 'دخول مباشر (Walk-in)',
    actTheme: 'تبديل الوضع النهاري / الليلي',
    empty: 'لا توجد نتائج مطابقة.',
    hintNav: 'تنقل',
    hintOpen: 'فتح',
    hintClose: 'إغلاق',
    roomBook: 'حجز',
    paidOk: 'مسدد',
    due: 'متبقي',
  },
}

// eslint-disable-next-line react-refresh/only-export-components
export function cmdLabel(lang, key) {
  return (CMD_COPY[lang] || CMD_COPY.fr)[key] || CMD_COPY.fr[key]
}

export function CommandPalette({
  open,
  onClose,
  state,
  navItems,
  onSelectPage,
  onOpenRes,
  onOpenNew,
  onToggleTheme,
}) {
  const lang = state.lang
  const role = state.user?.role
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [open])

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = []

    const actions = []
    if (can(role, 'editStay')) {
      actions.push({
        id: 'act-new-res',
        icon: 'plus',
        title: cmdLabel(lang, 'actNewRes'),
        sub: t(lang, 'navFront'),
        badge: 'N',
        run: () => onOpenNew({ checkIn: state.today }),
      })
      actions.push({
        id: 'act-walkin',
        icon: 'desk',
        title: cmdLabel(lang, 'actWalkIn'),
        sub: t(lang, 'walkIn'),
        run: () => onOpenNew({ status: 'checked_in', source: 'walkin', checkIn: state.today }),
      })
    }
    actions.push({
      id: 'act-theme',
      icon: state.theme === 'dark' ? 'sun' : 'moon',
      title: cmdLabel(lang, 'actTheme'),
      sub: state.theme === 'dark' ? 'Light' : 'Dark',
      run: () => onToggleTheme(),
    })

    const matchedActions = q
      ? actions.filter((a) => `${a.title} ${a.sub}`.toLowerCase().includes(q))
      : actions
    if (matchedActions.length) out.push({ title: cmdLabel(lang, 'secActions'), items: matchedActions })

    const guestById = new Map((state.guests || []).map((g) => [g.id, g]))
    const roomById = new Map((state.rooms || []).map((r) => [r.id, r]))

    const stays = (state.reservations || [])
      .filter((r) => r.status !== 'cancelled' && r.status !== 'no_show')
      .map((r) => {
        const g = guestById.get(r.guestId)
        const rm = roomById.get(r.roomId)
        const fo = folio(r, state.settings)
        return { r, g, rm, fo }
      })
      .filter(({ r, g, rm }) => {
        if (!q) return r.status === 'checked_in' || r.checkIn === state.today
        const hay = `${guestName(g)} ${g?.phone || ''} ${rm?.number || ''} ${r.id}`.toLowerCase()
        return hay.includes(q)
      })
      .slice(0, q ? 6 : 4)
      .map(({ r, g, rm, fo }) => ({
        id: `stay-${r.id}`,
        icon: 'book',
        title: guestName(g) || r.id,
        sub: `${rm ? t(lang, 'roomNo', { n: rm.number }) : '—'} · ${formatDate(r.checkIn, lang, { short: true })} → ${formatDate(r.checkOut, lang, { short: true })}`,
        meta: fo.due > 0 ? `${money(fo.due, lang)} ${cmdLabel(lang, 'due')}` : cmdLabel(lang, 'paidOk'),
        metaTone: fo.due > 0 ? 'bad' : 'good',
        run: () => onOpenRes(r),
      }))
    if (stays.length) out.push({ title: cmdLabel(lang, 'secStays'), items: stays })

    if (q) {
      const rooms = (state.rooms || [])
        .filter((r) => r.typeId !== 'staff' && r.typeId !== 'depot')
        .filter((r) => `${r.number}`.toLowerCase().includes(q))
        .slice(0, 5)
        .map((r) => ({
          id: `room-${r.id}`,
          icon: 'bed',
          title: t(lang, 'roomNo', { n: r.number }),
          sub: `${t(lang, 'floor')} ${r.floor ?? 0}`,
          meta: r.condition === 'ready' ? cmdLabel(lang, 'roomBook') : t(lang, 'navRooms'),
          run: () => {
            if (r.condition === 'ready' && can(role, 'editStay')) {
              onOpenNew({ roomId: r.id, checkIn: state.today })
            } else if (canPage(role, 'rooms')) {
              onSelectPage('rooms')
            }
          },
        }))
      if (rooms.length) out.push({ title: cmdLabel(lang, 'secRooms'), items: rooms })
    }

    const pages = (navItems || [])
      .filter((n) => canPage(role, n.id))
      .map((n) => ({
        id: `page-${n.id}`,
        icon: n.icon,
        title: t(lang, n.label),
        sub: t(lang, 'appName'),
        run: () => onSelectPage(n.id),
      }))
      .filter((p) => !q || p.title.toLowerCase().includes(q))
      .slice(0, q ? 6 : 5)
    if (pages.length) out.push({ title: cmdLabel(lang, 'secPages'), items: pages })

    return out
  }, [query, state, role, lang, navItems, onOpenNew, onOpenRes, onSelectPage, onToggleTheme])

  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections])
  const safeIdx = flat.length ? Math.min(activeIdx, flat.length - 1) : 0

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setQuery('')
        setActiveIdx(0)
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIdx((i) => (flat.length ? (i + 1) % flat.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIdx((i) => (flat.length ? (i - 1 + flat.length) % flat.length : 0))
      } else if (e.key === 'Enter') {
        const picked = flat[safeIdx]
        if (picked) {
          e.preventDefault()
          picked.run()
          setQuery('')
          setActiveIdx(0)
          onClose()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, flat, safeIdx, onClose])

  if (!open) return null

  const closeClean = () => {
    setQuery('')
    setActiveIdx(0)
    onClose()
  }

  let runningIndex = -1

  return (
    <div className="cmd-back" onMouseDown={closeClean} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div
        className="cmd-box"
        role="dialog"
        aria-modal="true"
        aria-label={cmdLabel(lang, 'placeholder')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cmd-head">
          <Icon name="search" size={17} />
          <input
            ref={inputRef}
            className="cmd-input"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIdx(0) }}
            placeholder={cmdLabel(lang, 'placeholder')}
          />
          <kbd className="cmd-kbd">ESC</kbd>
        </div>

        <div className="cmd-list" role="listbox">
          {sections.length === 0 && (
            <div className="cmd-empty">{cmdLabel(lang, 'empty')}</div>
          )}
          {sections.map((sec) => (
            <div key={sec.title} className="cmd-sec">
              <div className="cmd-sec-title">{sec.title}</div>
              {sec.items.map((item) => {
                runningIndex += 1
                const idx = runningIndex
                const isOn = idx === safeIdx
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isOn}
                    className={`cmd-item ${isOn ? 'on' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      item.run()
                      closeClean()
                    }}
                  >
                    <span className="cmd-item-ico"><Icon name={item.icon} size={16} /></span>
                    <span className="cmd-item-main">
                      <span className="cmd-item-title">{item.title}</span>
                      {item.sub ? <span className="cmd-item-sub">{item.sub}</span> : null}
                    </span>
                    {item.meta && (
                      <span className={`cmd-item-meta num ${item.metaTone || ''}`}>{item.meta}</span>
                    )}
                    {item.badge && <kbd className="cmd-kbd">{item.badge}</kbd>}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        <div className="cmd-foot">
          <span><kbd className="cmd-kbd">↑↓</kbd> {cmdLabel(lang, 'hintNav')}</span>
          <span><kbd className="cmd-kbd">↵</kbd> {cmdLabel(lang, 'hintOpen')}</span>
          <span><kbd className="cmd-kbd">ESC</kbd> {cmdLabel(lang, 'hintClose')}</span>
        </div>
      </div>
    </div>
  )
}
