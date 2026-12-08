import { useEffect, useState } from 'react'
import { HelysMark } from '../ui.jsx'

export default function Splash({ lang, onDone }) {
  const [step, setStep] = useState(-1)
  const [out, setOut] = useState(false)

  useEffect(() => {
    const timers = [
      setTimeout(() => setStep(0), 280),
      setTimeout(() => setStep(1), 780),
      setTimeout(() => setStep(2), 1280),
      setTimeout(() => setStep(3), 1780),
      setTimeout(() => setStep(4), 2280),
      setTimeout(() => setOut(true), 3400),
      setTimeout(() => onDone(), 3900),
    ]
    return () => timers.forEach(clearTimeout)
  }, [onDone])

  return (
    <div className={`splash${out ? ' out' : ''}`} onClick={onDone} dir="ltr" role="img" aria-label="HELYS">
      <div className="splash-logo-wrap">
        <img className="splash-logo" src="./logo.png?v=helys" alt="HELYS" />
      </div>
      <HelysMark lang={lang} reveal={step} size="lg" />
    </div>
  )
}
