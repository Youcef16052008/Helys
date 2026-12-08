import { useState } from 'react'
import { t } from '../i18n.js'
import { HelysMark, LangSwitch, ScrollPane, ThemeToggle, UiToggle } from '../ui.jsx'
import { useStore } from '../store.jsx'

const ROLES = [
  ['admin', 'admin123', 'roleAdmin'],
  ['reception', 'reception', 'roleReception'],
  ['restaurant', 'restaurant', 'roleRestaurant'],
  ['comptable', 'comptable', 'roleAccountant'],
]

export default function Login() {
  const { state, login, setLang, setTheme, setUi } = useStore()
  const lang = state.lang
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('admin123')
  const [err, setErr] = useState('')

  function onSubmit(e) {
    e.preventDefault()
    const user = state.users.find((u) => u.username === username.trim() && u.password === password)
    if (!user) {
      setErr(t(lang, 'badLogin'))
      return
    }
    login(username.trim(), password)
  }

  return (
    <div className="login-shell">
      <ScrollPane lang={lang}>
    <div className="login" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="login-card">
        <div className="login-langs">
          <UiToggle ui={state.ui} setUi={setUi} lang={lang} />
          <ThemeToggle theme={state.theme} setTheme={setTheme} lang={lang} />
          <LangSwitch lang={lang} setLang={setLang} />
        </div>
        <div className="login-brand">
          <div className="login-logo-wrap">
            <img className="logo" src="./logo.png?v=helys" alt="HELYS" />
          </div>
          <h1>{t(lang, 'appName')}</h1>
          <HelysMark lang={lang} />
        </div>
        <form onSubmit={onSubmit}>
          <div className="fields">
            <label className="field">
              <span>{t(lang, 'username')}</span>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
            </label>
            <label className="field">
              <span>{t(lang, 'password')}</span>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </label>
          </div>
          {err && <p style={{ color: 'var(--bad)', fontSize: 13, marginBottom: 10 }}>{err}</p>}
          <button className="btn gold" type="submit">{t(lang, 'signIn')}</button>
        </form>
        <div className="demo-box">
          <div style={{ marginBottom: 8 }}><b>{t(lang, 'demoAccounts')}</b></div>
          <p className="tiny muted" style={{ marginBottom: 10 }}>{t(lang, 'recNoCa')}</p>
          <div className="login-roles">
            {ROLES.map(([u, p, role]) => (
              <button
                key={u}
                type="button"
                className="login-role"
                onClick={() => { setUsername(u); setPassword(p); setErr(''); login(u, p) }}
              >
                <b>{u}</b>
                <span>{t(lang, role)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
      </ScrollPane>
    </div>
  )
}
