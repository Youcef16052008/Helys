import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHubServer } from './server.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function lanAddresses() {
  const out = []
  const nets = os.networkInterfaces()
  for (const list of Object.values(nets)) {
    for (const item of list || []) {
      if (item.family === 'IPv4' && !item.internal) out.push(item.address)
    }
  }
  return out
}

async function main() {
  const host = process.env.HELYS_HUB_HOST || '0.0.0.0'
  const port = Number(process.env.HELYS_HUB_PORT) || 17432
  const dbPath = process.env.HELYS_HUB_DB || path.resolve(__dirname, '../../data/helys-v2.sqlite')
  const backupDir = process.env.HELYS_HUB_BACKUP_DIR || path.resolve(__dirname, '../../data/backups')

  const hub = await createHubServer({ host, port, dbPath, backupDir })
  const info = await hub.start()
  const ips = lanAddresses()

  console.log(`HELYS V2 LAN Hub listening on http://${host}:${info.port}`)
  if (ips.length) {
    console.log(`LAN URLs: ${ips.map((ip) => `http://${ip}:${info.port}`).join(', ')}`)
  }
  console.log(`SQLite database: ${hub.db.dbPath}`)

  const shutdown = async () => {
    console.log('\nStopping HELYS V2 LAN Hub and flushing SQLite database...')
    await hub.stop()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((err) => {
  console.error('Failed to start HELYS V2 LAN Hub:', err)
  process.exit(1)
})
