import { useRef, useState } from 'react'
import { t } from '../i18n.js'
import { Field, HelysMark, LangSwitch, ScrollPane, ThemeToggle, UiToggle } from '../ui.jsx'
import { useStore } from '../store.jsx'
import { generateHotel } from '../seed.js'
import { readHotelLogo } from '../utils.js'

const STAR_HINT = {
  1: { fr: 'Économique — chambres simples', en: 'Budget — simple rooms', ar: 'اقتصادي — غرف بسيطة' },
  2: { fr: 'Confort — standard et lits jumeaux', en: 'Comfort — standard and twin rooms', ar: 'مريح — عادية وسريران' },
  3: { fr: 'Standard — triples et familiales', en: 'Standard — triples and family rooms', ar: 'قياسي — ثلاثية وعائلية' },
  4: { fr: 'Supérieur — deluxe et suites', en: 'Superior — deluxe and suites', ar: 'فاخر — ديلوكس وأجنحة' },
  5: { fr: 'Luxe — suite présidentielle', en: 'Luxury — presidential suite', ar: 'فاخر جداً — جناح رئاسي' },
}

export default function Wizard() {
  const { state, setLang, setTheme, setUi, installHotel, goBack, toast } = useStore()
  const lang = state.lang
  const [step, setStep] = useState(0)
  const [stars, setStars] = useState(3)
  const [hotelNameFr, setHotelNameFr] = useState('')
  const [hotelNameAr, setHotelNameAr] = useState('')
  const [city, setCity] = useState('Tlemcen')
  const [phone, setPhone] = useState('')
  const [floors, setFloors] = useState(3)
  const [roomsPerFloor, setRoomsPerFloor] = useState(12)
  const [taxRate, setTaxRate] = useState('')
  const [stayTax, setStayTax] = useState('')
  const [stampOn, setStampOn] = useState(false)
  const [stampRate, setStampRate] = useState(1)
  const [stampAmt, setStampAmt] = useState(0)
  const [logo, setLogo] = useState('')
  const [err, setErr] = useState('')
  const logoRef = useRef()

  const total = floors * roomsPerFloor
  const hint = STAR_HINT[stars][lang] || STAR_HINT[stars].fr
  const canCancel = Boolean(state.settings?.setupComplete)

  function next() {
    setErr('')
    if (step === 1 && !hotelNameFr.trim()) {
      setErr(t(lang, 'required'))
      return
    }
    setStep((s) => s + 1)
  }

  function create() {
    if (!hotelNameFr.trim()) {
      setErr(t(lang, 'required'))
      setStep(1)
      return
    }
    if (taxRate === '' || Number.isNaN(Number(taxRate)) || Number(taxRate) < 0) {
      setErr(t(lang, 'taxRateRequired'))
      setStep(4)
      return
    }
    if (stayTax === '' || Number.isNaN(Number(stayTax)) || Number(stayTax) < 0) {
      setErr(t(lang, 'stayTaxRequired'))
      setStep(4)
      return
    }
    const rate = Number(taxRate)
    const stay = Number(stayTax)
    const data = generateHotel({
      hotelNameFr,
      hotelNameAr,
      city,
      phone,
      stars,
      floors,
      roomsPerFloor,
      taxRate: rate,
      stayTax: stay,
      taxEnabled: rate > 0,
      stayTaxEnabled: stay > 0,
      stampDutyEnabled: stampOn && (Number(stampRate) > 0 || Number(stampAmt) > 0),
      stampDutyRate: stampOn ? Number(stampRate) || 0 : 0,
      stampDutyAmount: stampOn ? Number(stampAmt) || 0 : 0,
      logo,
    })
    installHotel(data)
  }

  return (
    <div className="login-shell">
      <ScrollPane lang={lang}>
    <div className="login wizard-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="login-card wizard-card">
        <div className="login-langs">
          <UiToggle ui={state.ui} setUi={setUi} lang={lang} />
          <ThemeToggle theme={state.theme} setTheme={setTheme} lang={lang} />
          <LangSwitch lang={lang} setLang={setLang} />
        </div>
        <div className="login-brand">
          <div className="login-logo-wrap">
            <img className="logo" src="./logo.png" alt="" />
          </div>
          <h1>{t(lang, 'appName')}</h1>
          <HelysMark lang={lang} />
        </div>
        <p className="tag">{t(lang, 'wizTitle')}</p>
        <div className="step-dots">
          {[0, 1, 2, 3, 4].map((i) => <i key={i} className={step === i ? 'on' : step > i ? 'done' : ''} />)}
        </div>

        {step === 0 && (
          <div>
            <p style={{ textAlign: 'center', marginBottom: 16 }}>{t(lang, 'wizWelcome')}</p>
            <button className="btn gold" style={{ width: '100%', justifyContent: 'center', marginBottom: 8 }} onClick={() => setStep(1)}>
              {t(lang, 'wizNew')}
            </button>
          </div>
        )}

        {step === 1 && (
          <div className="fields">
            <div className="logo-pick">
              <img className="hotel-logo-preview" src={logo || './logo.png'} alt="" />
              <div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{t(lang, 'hotelLogo')}</div>
                <p className="tiny muted" style={{ marginBottom: 8 }}>{t(lang, 'hotelLogoHint')}</p>
                <button type="button" className="btn sm ghost" onClick={() => logoRef.current?.click()}>{t(lang, 'changeLogo')}</button>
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
                      setLogo(await readHotelLogo(file))
                    } catch {
                      setErr(t(lang, 'logoBad'))
                    }
                  }}
                />
              </div>
            </div>
            <Field label={t(lang, 'hotelNameFr')}>
              <input className="input" value={hotelNameFr} onChange={(e) => setHotelNameFr(e.target.value)} placeholder="Hôtel…" />
            </Field>
            <Field label={t(lang, 'hotelNameAr')}>
              <input className="input" value={hotelNameAr} onChange={(e) => setHotelNameAr(e.target.value)} placeholder="فندق…" />
            </Field>
            <div className="fields two">
              <Field label={t(lang, 'city')}>
                <input className="input" value={city} onChange={(e) => setCity(e.target.value)} />
              </Field>
              <Field label={t(lang, 'phone')}>
                <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <p style={{ textAlign: 'center', fontWeight: 700, marginBottom: 12 }}>{t(lang, 'wizStars')}</p>
            <div className="star-pick">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={stars >= n ? 'on' : ''}
                  onClick={() => setStars(n)}
                  aria-label={`${n} ★`}
                >
                  ★
                </button>
              ))}
            </div>
            <p className="tag" style={{ marginTop: 8 }}>{stars} ★ · {hint}</p>
          </div>
        )}

        {step === 3 && (
          <div className="fields">
            <div className="fields two">
              <Field label={t(lang, 'wizFloors')}>
                <input className="input" type="number" min="1" max="10" value={floors} onChange={(e) => setFloors(Number(e.target.value) || 1)} />
              </Field>
              <Field label={t(lang, 'wizPerFloor')}>
                <input className="input" type="number" min="1" max="40" value={roomsPerFloor} onChange={(e) => setRoomsPerFloor(Number(e.target.value) || 1)} />
              </Field>
            </div>
            <p className="tag">{t(lang, 'wizTotal', { n: total })}</p>
            <p className="tiny muted" style={{ textAlign: 'center' }}>{t(lang, 'wizRoomsHint')}</p>
          </div>
        )}

        {step === 4 && (
          <div className="fields">
            <p style={{ textAlign: 'center', fontWeight: 700 }}>{t(lang, 'wizTaxTitle')}</p>
            <p className="tiny muted" style={{ textAlign: 'center' }}>{t(lang, 'wizTaxHint')}</p>
            <Field label={t(lang, 'taxRate')}>
              <input
                className="input"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder={t(lang, 'taxRatePh')}
              />
            </Field>
            <p className="tiny muted">{t(lang, 'taxRateHint')}</p>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {[0, 9, 19].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`btn sm ${taxRate !== '' && Number(taxRate) === n ? 'gold' : 'ghost'}`}
                  onClick={() => setTaxRate(n)}
                >
                  {n} %
                </button>
              ))}
            </div>
            <Field label={t(lang, 'stayTaxUnit')}>
              <input
                className="input"
                type="number"
                min="0"
                value={stayTax}
                onChange={(e) => setStayTax(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="0"
              />
            </Field>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {[0, 50, 100, 200, 500].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`btn sm ${stayTax !== '' && Number(stayTax) === n ? 'gold' : 'ghost'}`}
                  onClick={() => setStayTax(n)}
                >
                  {n} DA
                </button>
              ))}
            </div>
            <p className="tiny muted" style={{ textAlign: 'center' }}>{t(lang, 'wizTaxLater')}</p>
            <label className="check-row" style={{ marginTop: 8 }}>
              <input type="checkbox" checked={stampOn} onChange={(e) => setStampOn(e.target.checked)} />
              {t(lang, 'applyStampDuty')}
            </label>
            <p className="tiny muted">{t(lang, 'stampDutyHintSet')}</p>
            {stampOn && (
              <>
                <Field label={t(lang, 'stampDutyRate')}>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={stampRate}
                    onChange={(e) => setStampRate(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                </Field>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  {[1, 2].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`btn sm ${Number(stampRate) === n ? 'gold' : 'ghost'}`}
                      onClick={() => setStampRate(n)}
                    >
                      {n} %
                    </button>
                  ))}
                </div>
                <Field label={t(lang, 'stampDutyAmount')}>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    value={stampAmt}
                    onChange={(e) => setStampAmt(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                </Field>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  {[0, 50, 100, 200].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`btn sm ${Number(stampAmt) === n ? 'gold' : 'ghost'}`}
                      onClick={() => setStampAmt(n)}
                    >
                      {n} DA
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {err && <p style={{ color: 'var(--bad)', fontSize: 13, marginTop: 8 }}>{err}</p>}

        {step > 0 && (
          <div className="wiz-nav">
            <button className="btn ghost" onClick={() => setStep((s) => s - 1)}>{t(lang, 'prev')}</button>
            {step < 4 ? (
              <button className="btn gold" onClick={next}>{t(lang, 'next')}</button>
            ) : (
              <button className="btn gold" onClick={create}>{t(lang, 'wizCreate')}</button>
            )}
          </div>
        )}

        {canCancel && step === 0 && (
          <button className="btn ghost" style={{ width: '100%', justifyContent: 'center', marginTop: 10 }} onClick={() => { goBack(); toast(null) }}>
            {t(lang, 'back')}
          </button>
        )}
      </div>
    </div>
      </ScrollPane>
    </div>
  )
}
