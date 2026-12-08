const fs = require('fs')
const path = require('path')

function createHotelDatabase({ filePath, legacyPath, wasmPath }) {
  let opening = null
  let database = null

  function writeFile(db) {
    const folder = path.dirname(filePath)
    fs.mkdirSync(folder, { recursive: true })
    const tempPath = `${filePath}.tmp`
    fs.writeFileSync(tempPath, Buffer.from(db.export()))
    try {
      fs.renameSync(tempPath, filePath)
    } catch (err) {
      try {
        fs.copyFileSync(tempPath, filePath)
        fs.unlinkSync(tempPath)
      } catch {
        try { fs.unlinkSync(tempPath) } catch { /* leave the original database intact */ }
        throw err
      }
    }
  }

  function readState(db) {
    const result = db.exec('SELECT payload FROM hotel_state WHERE id = 1')
    return result[0]?.values?.[0]?.[0] || null
  }

  function validHotel(data) {
    return Boolean(data && typeof data === 'object' && data.settings && Array.isArray(data.rooms))
  }

  function writeState(db, data, raw) {
    const json = raw || JSON.stringify(data)
    db.run('BEGIN TRANSACTION')
    let insert
    try {
      db.run(
        'INSERT OR REPLACE INTO hotel_state (id, schema_version, payload, updated_at) VALUES (1, 1, ?, ?)',
        [json, new Date().toISOString()],
      )
      db.run('DELETE FROM hotel_records')
      insert = db.prepare(
        'INSERT INTO hotel_records (collection, record_id, position, payload) VALUES (?, ?, ?, ?)',
      )
      for (const [collection, rows] of Object.entries(data)) {
        if (!Array.isArray(rows)) continue
        rows.forEach((row, position) => {
          if (!row || typeof row !== 'object') return
          const id = row.id == null ? String(position) : String(row.id)
          insert.run([collection, id, position, JSON.stringify(row)])
        })
      }
      insert.free()
      insert = null
      db.run('COMMIT')
      writeFile(db)
      return true
    } catch (err) {
      try { insert?.free() } catch { /* ignore */ }
      try { db.run('ROLLBACK') } catch { /* ignore */ }
      throw err
    }
  }

  async function open() {
    if (database) return database
    if (opening) return opening
    opening = (async () => {
      const initSqlJs = require('sql.js')
      const SQL = await initSqlJs({ locateFile: () => wasmPath })
      let db
      if (fs.existsSync(filePath)) {
        db = new SQL.Database(fs.readFileSync(filePath))
      } else if (fs.existsSync(`${filePath}.tmp`)) {
        try { fs.renameSync(`${filePath}.tmp`, filePath) } catch { /* temporary file may be unusable */ }
        if (fs.existsSync(filePath)) db = new SQL.Database(fs.readFileSync(filePath))
      }
      if (!db) db = new SQL.Database()
      db.run(`
        CREATE TABLE IF NOT EXISTS hotel_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          schema_version INTEGER NOT NULL,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS hotel_records (
          collection TEXT NOT NULL,
          record_id TEXT NOT NULL,
          position INTEGER NOT NULL,
          payload TEXT NOT NULL,
          PRIMARY KEY (collection, position)
        );
        CREATE INDEX IF NOT EXISTS idx_hotel_records_lookup
          ON hotel_records (collection, record_id);
      `)
      let current = readState(db)
      if (!current && fs.existsSync(legacyPath)) {
        try {
          const legacy = fs.readFileSync(legacyPath, 'utf8')
          const data = JSON.parse(legacy)
          if (validHotel(data)) {
            writeState(db, data, legacy)
            current = legacy
          }
        } catch { /* retain the legacy file if it cannot be migrated */ }
      }
      if (!fs.existsSync(filePath)) writeFile(db)
      database = db
      return database
    })()
    try {
      return await opening
    } catch (err) {
      opening = null
      throw err
    }
  }

  return {
    path: () => filePath,
    load: async () => {
      const db = await open()
      return readState(db)
    },
    save: async (raw) => {
      if (typeof raw !== 'string' || raw.length > 40 * 1024 * 1024) return false
      let data
      try { data = JSON.parse(raw) } catch { return false }
      if (!validHotel(data)) return false
      const db = await open()
      writeState(db, data, raw)
      return true
    },
  }
}

module.exports = { createHotelDatabase }
