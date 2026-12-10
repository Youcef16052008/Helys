import { useState } from 'react'
import { t } from '../i18n.js'
import { Icon } from '../icons.jsx'
import { useStore } from '../store.jsx'
import { guideSections } from '../guide.js'
import { printGuide } from '../reports.js'
import { AntiTurnoverPanel } from '../Phase3Panels.jsx'

export default function Guide() {
  const { state } = useStore()
  const lang = state.lang
  const sections = guideSections(lang)
  const [cur, setCur] = useState(sections[0]?.id)

  function jump(id) {
    setCur(id)
    const el = document.getElementById(`guide-${id}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="guide-page">
      <div className="page-head">
        <div>
          <h1>{t(lang, 'navGuide')}</h1>
          <p>{t(lang, 'guideHint')}</p>
        </div>
        <button className="btn gold" onClick={() => printGuide(lang, t)}>
          <Icon name="print" size={16} /> {t(lang, 'printGuide')}
        </button>
      </div>

      <AntiTurnoverPanel />

      <p className="guide-intro">{t(lang, 'guideIntro')}</p>

      <div className="guide-toc">
        {sections.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className={`btn sm ${cur === s.id ? 'gold' : 'ghost'}`}
            onClick={() => jump(s.id)}
          >
            {i + 1}. {s.title}
          </button>
        ))}
      </div>

      {sections.map((s, i) => (
        <div className="card guide-sec" id={`guide-${s.id}`} key={s.id}>
          <div className="card-h">
            <span>{i + 1}. {s.title}</span>
          </div>
          <ol className="guide-steps">
            {s.steps.map((step, k) => (
              <li key={k}>{step}</li>
            ))}
          </ol>
          {s.tip && (
            <div className="guide-tip">
              <b>{t(lang, 'guideTip')}</b> {s.tip}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
