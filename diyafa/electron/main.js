import { app, BrowserWindow, ipcMain, shell } from 'electron'
import fs from 'fs'
import http from 'http'
import https from 'https'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** Windows 7 = 6.1, 8 = 6.2, 8.1 = 6.3 — old GPU, safer without acceleration */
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
  return path.join(app.getPath('userData'), 'diyafa-hotel.json')
}

function fetchText(url, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > 5) {
      reject(new Error('redirect'))
      return
    }
    const lib = String(url).startsWith('https') ? https : http
    const req = lib.get(url, { timeout: 20000, headers: { 'User-Agent': 'Diyafa/1.0' } }, (res) => {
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
  ipcMain.handle('disk:path', () => hotelFile())
  ipcMain.handle('disk:load', async () => {
    try {
      return fs.readFileSync(hotelFile(), 'utf8')
    } catch {
      return null
    }
  })
  ipcMain.handle('disk:save', async (_e, json) => {
    if (typeof json !== 'string' || json.length > 40 * 1024 * 1024) return false
    try {
      fs.writeFileSync(hotelFile(), json, 'utf8')
      return true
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
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0c1812',
    title: 'Diyafa',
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
