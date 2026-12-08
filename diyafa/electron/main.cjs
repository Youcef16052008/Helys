const { app, BrowserWindow, ipcMain, shell } = require('electron')
const crypto = require('crypto')
const fs = require('fs')
const http = require('http')
const https = require('https')
const os = require('os')
const path = require('path')
const { createHotelDatabase } = require('./database.cjs')

/** Keep hotel data from Diyafa / ILVANCE / HELYS installs. */
function keepUserData() {
  try {
    const roaming = app.getPath('appData')
    const dirs = ['HELYS', 'ILVANCE', 'Diyafa'].map((n) => path.join(roaming, n))
    const hotel = (dir) => path.join(dir, 'diyafa-hotel.json')
    const database = (dir) => path.join(dir, 'HELYS.sqlite')
    for (const dir of dirs) {
      if (fs.existsSync(database(dir))) {
        app.setPath('userData', dir)
        return
      }
    }
    for (const dir of dirs) {
      if (fs.existsSync(hotel(dir))) {
        app.setPath('userData', dir)
        return
      }
    }
    for (const dir of dirs) {
      if (fs.existsSync(path.join(dir, 'Local Storage'))) {
        app.setPath('userData', dir)
        return
      }
    }
    if (fs.existsSync(dirs[2])) app.setPath('userData', dirs[2])
  } catch { /* default folder */ }
}
keepUserData()

/** Windows 7 = 6.1, 8 = 6.2, 8.1 = 6.3 */
function isWindows7or8() {
  if (process.platform !== 'win32') return false
  const major = Number(String(os.release()).split('.')[0])
  return major < 10
}

if (isWindows7or8()) {
  app.disableHardwareAcceleration()
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    if (!w) return
    if (w.isMinimized()) w.restore()
    w.focus()
  })
}

function hotelFile() {
  return path.join(app.getPath('userData'), 'HELYS.sqlite')
}

function legacyHotelFile() {
  return path.join(app.getPath('userData'), 'diyafa-hotel.json')
}

const hotelDatabase = createHotelDatabase({
  filePath: hotelFile(),
  legacyPath: legacyHotelFile(),
  wasmPath: app.isPackaged
    ? path.join(process.resourcesPath, 'sql-wasm.wasm')
    : path.join(__dirname, '../node_modules/sql.js/dist/sql-wasm.wasm'),
})

const SYNC_PORT = 17432
let syncServer = null
let syncCode = ''
const syncFails = new Map()

function lanIps() {
  const out = []
  const nets = os.networkInterfaces() || {}
  for (const list of Object.values(nets)) {
    for (const n of list || []) {
      if (n.family !== 'IPv4' && n.family !== 4) continue
      if (n.internal) continue
      out.push(n.address)
    }
  }
  return out
}

function codeOk(sent, real) {
  const s = String(sent || '')
  const r = String(real || '')
  if (s.length < 6 || s.length !== r.length) return false
  try {
    return crypto.timingSafeEqual(Buffer.from(s), Buffer.from(r))
  } catch {
    return false
  }
}

function blocked(ip) {
  const row = syncFails.get(ip)
  if (!row) return false
  if (row.until && Date.now() < row.until) return true
  if (row.until && Date.now() >= row.until) syncFails.delete(ip)
  return false
}

function failAuth(ip) {
  const row = syncFails.get(ip) || { n: 0, until: 0 }
  row.n += 1
  if (row.n >= 8) row.until = Date.now() + 60 * 1000
  syncFails.set(ip, row)
}

function stopHub() {
  if (!syncServer) return
  try { syncServer.close() } catch { /* ignore */ }
  syncServer = null
  syncCode = ''
}

function startHub(code) {
  stopHub()
  const c = String(code || '').replace(/\D/g, '')
  if (c.length < 6) return { ok: false }
  syncCode = c
  syncServer = http.createServer((req, res) => {
    const ip = String(req.socket.remoteAddress || '')
    res.setHeader('X-HELYS', '1')
    if (blocked(ip)) {
      res.writeHead(429)
      res.end()
      return
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    const sent = String(req.headers['x-helys-code'] || req.headers['x-ilvance-code'] || '')
    if (!codeOk(sent, syncCode)) {
      failAuth(ip)
      res.writeHead(401)
      res.end()
      return
    }
    if (req.method === 'GET' && req.url === '/hotel') {
      hotelDatabase.load().then((json) => {
        if (!json) {
          res.writeHead(404)
          res.end()
          return
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(json)
      }).catch(() => {
        res.writeHead(500)
        res.end()
      })
      return
    }
    if (req.method === 'PUT' && req.url === '/hotel') {
      let b = ''
      req.on('data', (ch) => {
        b += ch
        if (b.length > 40 * 1024 * 1024) req.destroy()
      })
      req.on('end', async () => {
        try {
          const saved = await hotelDatabase.save(b)
          if (!saved) {
            res.writeHead(400)
            res.end()
            return
          }
          res.writeHead(200)
          res.end('ok')
        } catch {
          res.writeHead(500)
          res.end()
        }
      })
      return
    }
    res.writeHead(404)
    res.end()
  })
  syncServer.listen(SYNC_PORT, '0.0.0.0')
  return { ok: true, port: SYNC_PORT, ips: lanIps() }
}

function nodeHttp(method, host, code, body, requestPath = '/hotel') {
  return new Promise((resolve) => {
    const h = String(host || '').replace(/^https?:\/\//, '').split('/')[0].split(':')[0]
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(h) && h !== 'localhost') {
      resolve({ ok: false })
      return
    }
    const req = http.request({
      host: h,
      port: SYNC_PORT,
      path: requestPath,
      method,
      timeout: 8000,
      headers: {
        'X-HELYS-Code': String(code || ''),
        'X-ILVANCE-Code': String(code || ''),
        'User-Agent': 'HELYS/1.0',
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body || ''),
      },
    }, (res) => {
      let d = ''
      res.setEncoding('utf8')
      res.on('data', (c) => { d += c })
      res.on('end', () => {
        if (res.statusCode === 200) resolve({ ok: true, text: d })
        else resolve({ ok: false, status: res.statusCode })
      })
    })
    req.on('error', () => resolve({ ok: false }))
    req.on('timeout', () => { req.destroy(); resolve({ ok: false }) })
    if (body) req.write(body)
    req.end()
  })
}

function fetchText(url, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > 5) {
      reject(new Error('redirect'))
      return
    }
    const lib = String(url).startsWith('https') ? https : http
    const req = lib.get(url, { timeout: 20000, headers: { 'User-Agent': 'HELYS/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = res.headers.location.startsWith('http') ? res.headers.location : new URL(res.headers.location, url).href
        fetchText(next, hops + 1).then(resolve, reject)
        return
      }
      if (res.statusCode && res.statusCode >= 400) {
        reject(new Error(String(res.statusCode)))
        return
      }
      let d = ''
      res.setEncoding('utf8')
      res.on('data', (c) => { d += c })
      res.on('end', () => resolve(d))
    })
    req.on('error', reject)
  })
}

function registerDisk() {
  ipcMain.handle('ical:fetch', async (_e, url) => {
    if (!/^https?:\/\//i.test(String(url || ''))) return { ok: false }
    try {
      const text = await fetchText(String(url).trim())
      return { ok: true, text }
    } catch {
      return { ok: false }
    }
  })
  ipcMain.handle('disk:path', () => hotelDatabase.path())
  ipcMain.handle('disk:load', async () => {
    try {
      return await hotelDatabase.load()
    } catch {
      return null
    }
  })
  ipcMain.handle('disk:save', async (_e, json) => {
    try {
      return await hotelDatabase.save(json)
    } catch {
      return false
    }
  })
  ipcMain.handle('disk:backupDay', async (_e, json, day) => {
    if (typeof json !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return false
    try {
      const dir = path.join(app.getPath('userData'), 'backups')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, `diyafa-${day}.json`), json, 'utf8')
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle('sync:ips', () => lanIps())
  ipcMain.handle('sync:startHub', (_e, code) => startHub(code))
  ipcMain.handle('sync:stopHub', () => { stopHub(); return true })
  ipcMain.handle('sync:status', () => ({ on: Boolean(syncServer), port: SYNC_PORT, ips: lanIps() }))
  ipcMain.handle('sync:pull', (_e, host, code) => nodeHttp('GET', host, code, ''))
  ipcMain.handle('sync:push', (_e, host, code, json) => {
    if (typeof json !== 'string' || json.length > 40 * 1024 * 1024) return { ok: false }
    return nodeHttp('PUT', host, code, json)
  })
  ipcMain.handle('mail:open', async (_e, msg) => {
    const to = String(msg?.to || '').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, err: 'bad' }
    const html = String(msg?.html || '')
    if (html.length > 2 * 1024 * 1024) return { ok: false }
    const subject = String(msg?.subject || 'HELYS')
    const from = String(msg?.from || '').trim()
    const sub = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`
    const eml = `MIME-Version: 1.0\r\n${from ? `From: ${from}\r\n` : ''}To: ${to}\r\nSubject: ${sub}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${html}`
    const safe = String(msg?.filename || 'helys').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'helys'
    const file = path.join(app.getPath('temp'), `${safe}.eml`)
    try {
      fs.writeFileSync(file, eml, 'utf8')
      const err = await shell.openPath(file)
      if (!err) return { ok: true, via: 'eml' }
    } catch { /* mailto */ }
    try {
      await shell.openExternal(`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}`)
      return { ok: true, via: 'mailto' }
    } catch {
      return { ok: false }
    }
  })
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0D1B2A',
    title: 'HELYS',
    icon: app.isPackaged
      ? path.join(__dirname, '../dist/logo.png')
      : path.join(__dirname, '../public/logo.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  } else {
    win.loadURL(process.env.DIYAFA_URL || 'http://127.0.0.1:5173')
  }
}

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('dz.diyafa.app')
  registerDisk()
  createWindow()
})
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
