-- ============================================================================
-- HELYS PMS V2 — Phase 1 Normalized Relational Schema (SQLite 3 / WAL)
-- Strict foreign keys, idempotent payments, sequential invoices, and
-- append-only audit trail designed for the standalone LAN Hub backend.
-- ============================================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

-- 1. Hotel establishment & Algerian legal/fiscal identity (Décret 05-468)
CREATE TABLE IF NOT EXISTS hotels (
  id                TEXT PRIMARY KEY,
  name_fr           TEXT NOT NULL,
  name_ar           TEXT NOT NULL DEFAULT '',
  address_fr        TEXT NOT NULL DEFAULT '',
  address_ar        TEXT NOT NULL DEFAULT '',
  phone             TEXT NOT NULL DEFAULT '',
  email             TEXT NOT NULL DEFAULT '',
  rc                TEXT NOT NULL DEFAULT '',
  nif               TEXT NOT NULL DEFAULT '',
  nis               TEXT NOT NULL DEFAULT '',
  ai                TEXT NOT NULL DEFAULT '',
  stars             INTEGER NOT NULL DEFAULT 3 CHECK (stars BETWEEN 1 AND 5),
  check_in_time     TEXT NOT NULL DEFAULT '14:00',
  check_out_time    TEXT NOT NULL DEFAULT '12:00',
  tax_enabled       INTEGER NOT NULL DEFAULT 1 CHECK (tax_enabled IN (0, 1)),
  tax_rate          REAL NOT NULL DEFAULT 9 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  tax_included      INTEGER NOT NULL DEFAULT 1 CHECK (tax_included IN (0, 1)),
  stay_tax_enabled  INTEGER NOT NULL DEFAULT 1 CHECK (stay_tax_enabled IN (0, 1)),
  stay_tax          INTEGER NOT NULL DEFAULT 100 CHECK (stay_tax >= 0),
  stamp_duty_enabled INTEGER NOT NULL DEFAULT 1 CHECK (stamp_duty_enabled IN (0, 1)),
  stamp_duty_mode   TEXT NOT NULL DEFAULT 'dz2026' CHECK (stamp_duty_mode IN ('dz2026', 'custom')),
  invoice_prefix    TEXT NOT NULL DEFAULT 'FAC',
  invoice_seq       INTEGER NOT NULL DEFAULT 0 CHECK (invoice_seq >= 0),
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Staff users & RBAC
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  hotel_id      TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'reception', 'accountant', 'housekeeping', 'maintenance', 'restaurant')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Physical inventory: floors, room types, rooms
CREATE TABLE IF NOT EXISTS floors (
  id         TEXT PRIMARY KEY,
  hotel_id   TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  number     INTEGER NOT NULL,
  label      TEXT NOT NULL DEFAULT '',
  UNIQUE (hotel_id, number)
);

CREATE TABLE IF NOT EXISTS room_types (
  id           TEXT PRIMARY KEY,
  hotel_id     TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  name_fr      TEXT NOT NULL,
  name_ar      TEXT NOT NULL DEFAULT '',
  capacity     INTEGER NOT NULL DEFAULT 2 CHECK (capacity >= 0),
  base_rate    INTEGER NOT NULL DEFAULT 0 CHECK (base_rate >= 0),
  single_rate  INTEGER NOT NULL DEFAULT 0 CHECK (single_rate >= 0),
  weekend_rate INTEGER NOT NULL DEFAULT 0 CHECK (weekend_rate >= 0),
  season_rate  INTEGER NOT NULL DEFAULT 0 CHECK (season_rate >= 0),
  color        TEXT NOT NULL DEFAULT '#3d6b54'
);

CREATE TABLE IF NOT EXISTS rooms (
  id          TEXT PRIMARY KEY,
  hotel_id    TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  floor_id    TEXT REFERENCES floors(id) ON DELETE SET NULL,
  type_id     TEXT NOT NULL REFERENCES room_types(id) ON DELETE RESTRICT,
  number      TEXT NOT NULL,
  capacity    INTEGER NOT NULL DEFAULT 2 CHECK (capacity >= 0),
  condition   TEXT NOT NULL DEFAULT 'ready' CHECK (condition IN ('ready', 'inspected', 'dirty', 'cleaning', 'ooo')),
  notes       TEXT NOT NULL DEFAULT '',
  UNIQUE (hotel_id, number)
);

-- 4. Corporate accounts & guests
CREATE TABLE IF NOT EXISTS corporate_accounts (
  id            TEXT PRIMARY KEY,
  hotel_id      TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  contact       TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  rc            TEXT NOT NULL DEFAULT '',
  nif           TEXT NOT NULL DEFAULT '',
  discount_pct  REAL NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 100),
  payment_terms TEXT NOT NULL DEFAULT '30j',
  notes         TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS guests (
  id            TEXT PRIMARY KEY,
  hotel_id      TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  phone         TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  id_type       TEXT NOT NULL DEFAULT 'cin' CHECK (id_type IN ('cin', 'passport', 'driver', 'other')),
  id_number     TEXT NOT NULL DEFAULT '',
  nationality   TEXT NOT NULL DEFAULT 'Algérienne',
  birth_date    TEXT NOT NULL DEFAULT '',
  city          TEXT NOT NULL DEFAULT '',
  country       TEXT NOT NULL DEFAULT 'Algérie',
  notes         TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Reservations & room allocations
CREATE TABLE IF NOT EXISTS reservations (
  id                TEXT PRIMARY KEY,
  hotel_id          TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  guest_id          TEXT NOT NULL REFERENCES guests(id) ON DELETE RESTRICT,
  company_id        TEXT REFERENCES corporate_accounts(id) ON DELETE SET NULL,
  room_id           TEXT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  check_in          TEXT NOT NULL,
  check_out         TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('option', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show')),
  adults            INTEGER NOT NULL DEFAULT 1 CHECK (adults >= 1),
  children          INTEGER NOT NULL DEFAULT 0 CHECK (children >= 0),
  meal_plan         TEXT NOT NULL DEFAULT 'bb' CHECK (meal_plan IN ('ro', 'bb', 'hb', 'fb')),
  nightly_rate      INTEGER NOT NULL DEFAULT 0 CHECK (nightly_rate >= 0),
  discount_pct      REAL NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 100),
  discount_amount   INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  discount_reason   TEXT NOT NULL DEFAULT '',
  source            TEXT NOT NULL DEFAULT 'direct',
  notes             TEXT NOT NULL DEFAULT '',
  checked_in_at     TEXT,
  checked_out_at    TEXT,
  version           INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (check_out > check_in)
);

CREATE TABLE IF NOT EXISTS room_allocations (
  id              TEXT PRIMARY KEY,
  reservation_id  TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  room_id         TEXT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  stay_date       TEXT NOT NULL,
  UNIQUE (room_id, stay_date)
);

-- 6. Folios, charges, idempotent payments, sequential invoices, cash shifts
CREATE TABLE IF NOT EXISTS folios (
  id              TEXT PRIMARY KEY,
  reservation_id  TEXT NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled', 'void')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS folio_lines (
  id          TEXT PRIMARY KEY,
  folio_id    TEXT NOT NULL REFERENCES folios(id) ON DELETE CASCADE,
  line_date   TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'extra' CHECK (category IN ('room', 'meal', 'fb', 'extra', 'fee', 'discount')),
  description TEXT NOT NULL,
  qty         REAL NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_amount INTEGER NOT NULL CHECK (unit_amount >= 0),
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_shifts (
  id               TEXT PRIMARY KEY,
  hotel_id         TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  shift_date       TEXT NOT NULL,
  opened_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
  closed_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
  opening_cash     INTEGER NOT NULL DEFAULT 0,
  expected_cash    INTEGER NOT NULL DEFAULT 0,
  counted_cash     INTEGER,
  variance         INTEGER,
  status           TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  closed_at        TEXT,
  UNIQUE (hotel_id, shift_date)
);

CREATE TABLE IF NOT EXISTS payments (
  id                  TEXT PRIMARY KEY,
  folio_id            TEXT NOT NULL REFERENCES folios(id) ON DELETE RESTRICT,
  cash_shift_id       TEXT REFERENCES cash_shifts(id) ON DELETE SET NULL,
  idempotency_key     TEXT NOT NULL UNIQUE,
  pay_date            TEXT NOT NULL,
  method              TEXT NOT NULL CHECK (method IN ('cash', 'card', 'cheque', 'transfer', 'other')),
  amount              INTEGER NOT NULL CHECK (amount != 0),
  bank_ref            TEXT NOT NULL DEFAULT '',
  reversed_payment_id TEXT REFERENCES payments(id) ON DELETE RESTRICT,
  reason              TEXT NOT NULL DEFAULT '',
  created_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (method NOT IN ('cheque', 'transfer') OR length(trim(bank_ref)) > 0)
);

CREATE TABLE IF NOT EXISTS invoices (
  id              TEXT PRIMARY KEY,
  hotel_id        TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  folio_id        TEXT NOT NULL REFERENCES folios(id) ON DELETE RESTRICT,
  invoice_no      TEXT NOT NULL UNIQUE,
  issued_at       TEXT NOT NULL DEFAULT (datetime('now')),
  issued_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
  total_ht        INTEGER NOT NULL CHECK (total_ht >= 0),
  total_tva       INTEGER NOT NULL CHECK (total_tva >= 0),
  stay_tax        INTEGER NOT NULL CHECK (stay_tax >= 0),
  stamp_duty      INTEGER NOT NULL DEFAULT 0 CHECK (stamp_duty >= 0),
  total_ttc       INTEGER NOT NULL CHECK (total_ttc >= 0),
  print_count     INTEGER NOT NULL DEFAULT 1 CHECK (print_count >= 1)
);

-- 7. Operations & regulatory registers (Housekeeping, Maintenance, Complaints, Law 08-11 24h)
CREATE TABLE IF NOT EXISTS housekeeping_tasks (
  id          TEXT PRIMARY KEY,
  room_id     TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  task_date   TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done', 'inspected')),
  assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
  notes       TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS maintenance_tickets (
  id          TEXT PRIMARY KEY,
  room_id     TEXT REFERENCES rooms(id) ON DELETE SET NULL,
  category    TEXT NOT NULL DEFAULT 'other',
  priority    TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'urgent')),
  blocks_room INTEGER NOT NULL DEFAULT 0 CHECK (blocks_room IN (0, 1)),
  description TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS complaints (
  id                 TEXT PRIMARY KEY,
  hotel_id           TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  reservation_id     TEXT REFERENCES reservations(id) ON DELETE SET NULL,
  guest_id           TEXT REFERENCES guests(id) ON DELETE SET NULL,
  category           TEXT NOT NULL DEFAULT 'other',
  department         TEXT NOT NULL DEFAULT 'reception',
  description        TEXT NOT NULL,
  action_taken       TEXT NOT NULL DEFAULT '',
  paper_register_ref TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed')),
  created_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at          TEXT
);

CREATE TABLE IF NOT EXISTS foreigner_declarations (
  id             TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
  channel        TEXT NOT NULL CHECK (channel IN ('police', 'gendarmerie', 'commune')),
  filing_ref     TEXT NOT NULL DEFAULT '',
  declared_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  declared_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. Immutable append-only audit trail
CREATE TABLE IF NOT EXISTS audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  hotel_id    TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT '',
  entity_id   TEXT NOT NULL DEFAULT '',
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

-- 9. Server-side SATIM online payment orders (CIB / Edahabia, ISO 012 DZD)
CREATE TABLE IF NOT EXISTS satim_orders (
  id              TEXT PRIMARY KEY,
  hotel_id        TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  reservation_id  TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  order_number    TEXT NOT NULL UNIQUE,
  gateway_order_id TEXT NOT NULL DEFAULT '',
  card_network    TEXT NOT NULL DEFAULT 'CIB' CHECK (card_network IN ('CIB', 'EDAHABIA')),
  amount_dzd      INTEGER NOT NULL CHECK (amount_dzd > 0),
  mode            TEXT NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'production')),
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled')),
  auth_code       TEXT NOT NULL DEFAULT '',
  resp_code       TEXT NOT NULL DEFAULT '',
  form_url        TEXT NOT NULL DEFAULT '',
  note            TEXT NOT NULL DEFAULT '',
  created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at         TEXT
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_reservations_dates ON reservations (hotel_id, check_in, check_out, status);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments (pay_date, method);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (hotel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_satim_orders_hotel ON satim_orders (hotel_id, created_at);
