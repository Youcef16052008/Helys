import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { t } from './i18n.js'
import { Icon } from './icons.jsx'

const ST = {
  option: 'stOption',
  confirmed: 'stConfirmed',
  checked_in: 'stCheckedIn',
  checked_out: 'stCheckedOut',
  cancelled: 'stCancelled',
  no_show: 'stNoShow',
}
const CD = {
  ready: 'condReady',
  inspected: 'condInspected',
  dirty: 'condDirty',
  cleaning: 'condCleaning',
  ooo: 'condOoo',
}

export function StatusPill({ status, lang }) {
  return <span className={`pill ${status}`}>{t(lang, ST[status] || status)}</span>
}

export function CondPill({ condition, lang }) {
  return <span className={`pill ${condition}`}>{t(lang, CD[condition] || condition)}</span>
}

export function Modal({ title, onClose, children, wide, narrow, drawer, footer }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className={`modal-back ${drawer ? 'is-drawer' : ''}`.trim()} onMouseDown={onClose}>
      <div
        className={`modal ${wide ? 'wide' : ''} ${narrow ? 'narrow' : ''} ${drawer ? 'is-drawer' : ''}`.trim()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} style={{ color: 'inherit' }}>
            <Icon name="x" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  )
}

export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

export function ScrollPane({ children, lang, className = '' }) {
  const box = useRef(null)
  const mRef = useRef({ ratio: 1, top: 0 })
  const [m, setM] = useState({ ratio: 1, top: 0 })

  function measure() {
    const el = box.current
    if (!el) return
    const sh = el.scrollHeight || 1
    const ch = el.clientHeight || 1
    const next = {
      ratio: Math.min(1, ch / sh),
      top: el.scrollTop / sh,
    }
    const prev = mRef.current
    if (Math.abs(prev.ratio - next.ratio) < 0.002 && Math.abs(prev.top - next.top) < 0.002) return
    mRef.current = next
    setM(next)
  }

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      el.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [])

  function step(dir) {
    const el = box.current
    if (!el) return
    el.scrollBy({ top: dir * Math.max(140, el.clientHeight * 0.45), behavior: 'smooth' })
  }

  function onTrackDown(e) {
    const hit = e.target && e.target.closest ? e.target.closest('.scroll-thumb, .scroll-step') : null
    if (hit) return
    const el = box.current
    if (!el) return
    const rect = e.currentTarget.getBoundingClientRect()
    const pct = (e.clientY - rect.top) / rect.height
    el.scrollTop = pct * el.scrollHeight - el.clientHeight / 2
  }

  function onThumbDown(e) {
    e.preventDefault()
    e.stopPropagation()
    const el = box.current
    if (!el) return
    const startY = e.clientY
    const startTop = el.scrollTop
    const track = e.currentTarget.parentElement
    const onMove = (ev) => {
      const dy = ev.clientY - startY
      const range = el.scrollHeight - el.clientHeight
      const trackH = track.clientHeight
      const thumbH = Math.max(36, mRef.current.ratio * trackH)
      el.scrollTop = startTop + dy * (range / Math.max(1, trackH - thumbH))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div className={`content-with-bar ${className}`.trim()}>
      <div className="content" ref={box} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        {children}
      </div>
      <aside className="scroll-rail" aria-label={t(lang, 'scrollBar')}>
        <button type="button" className="scroll-step" title={t(lang, 'scrollUp')} onClick={() => step(-1)}>
          <Icon name="chevU" size={14} />
        </button>
        <div className="scroll-track" onPointerDown={onTrackDown}>
          <i
            className="scroll-thumb"
            style={{ height: `${Math.max(14, m.ratio * 100)}%`, top: `${m.top * 100}%` }}
            onPointerDown={onThumbDown}
          />
        </div>
        <button type="button" className="scroll-step down" title={t(lang, 'scrollDown')} onClick={() => step(1)}>
          <Icon name="chevD" size={14} />
        </button>
      </aside>
    </div>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const HELYS_LETTERS = [
  ['H', 'helysH'],
  ['E', 'helysE'],
  ['L', 'helysL'],
  ['Y', 'helysY'],
  ['S', 'helysS'],
]

export function HelysLetters({ lang, compact = false }) {
  return (
    <ul className={`helys-letters${compact ? ' compact' : ''}`}>
      {HELYS_LETTERS.map(([letter, key]) => (
        <li key={letter}>
          <b>{letter}</b>
          <span>= {t(lang, key)}</span>
        </li>
      ))}
    </ul>
  )
}

export function HelysMark({ lang, reveal = 5, size = 'md' }) {
  return (
    <div className={`helys-mark ${size}`} dir="ltr">
      {HELYS_LETTERS.map(([letter, key], i) => (
        <div key={letter} className={`helys-col${i <= reveal ? ' on' : ''}`}>
          <span className="helys-col-l">{letter}</span>
          <span className="helys-col-w">{t(lang, key)}</span>
        </div>
      ))}
    </div>
  )
}

export function LangSwitch({ lang, setLang, className = '' }) {
  return (
    <div className={`lang-switch ${className}`.trim()}>
      <button type="button" className={lang === 'fr' ? 'on' : ''} onClick={() => setLang('fr')}>FR</button>
      <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
      <button type="button" className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')}>ع</button>
    </div>
  )
}

export function UiToggle({ ui, setUi, lang, className = '' }) {
  const next = ui === 'md' ? 'lg' : ui === 'lg' ? 'xl' : 'md'
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      title={t(lang, 'uiSize')}
      onClick={() => setUi(next)}
    >
      {ui === 'xl' ? 'A+' : ui === 'lg' ? 'A' : 'A−'}
    </button>
  )
}

export function ThemeToggle({ theme, setTheme, lang, className = '' }) {
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      data-testid="theme-toggle"
      className={`theme-toggle ${className}`.trim()}
      title={t(lang, dark ? 'lightMode' : 'darkMode')}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <Icon name={dark ? 'sun' : 'moon'} size={16} />
    </button>
  )
}
