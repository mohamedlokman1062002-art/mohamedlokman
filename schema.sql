-- ONAS TECH - QC — Clean Zero-Seed PostgreSQL Schema (Neon / Supabase)
-- Run this SQL once against your Postgres database when setting DATABASE_URL.
-- Contains NO demo/test/seed records and NO hardcoded passwords.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('engineer', 'worker')),
  badge TEXT NOT NULL DEFAULT '👷‍♀️',
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS boards_3d (
  board_serial TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'قيد الإصلاح',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_at_ms BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS defects_3d (
  id TEXT PRIMARY KEY,
  board_serial TEXT NOT NULL REFERENCES boards_3d(board_serial) ON DELETE CASCADE,
  board_model TEXT NOT NULL,
  component_id TEXT NOT NULL,
  component_ref TEXT NOT NULL,
  component_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  channel_mode TEXT NOT NULL DEFAULT '',
  classification TEXT NOT NULL DEFAULT 'مشكلة' CHECK (classification IN ('تغيير', 'إصلاح', 'مشكلة')),
  defect_action TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  voice_note TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'متوسط' CHECK (severity IN ('حرج', 'متوسط', 'منخفض')),
  status TEXT NOT NULL DEFAULT 'قيد الإصلاح' CHECK (status IN ('قيد الإصلاح', 'تم الإصلاح', 'تالف', 'مرفوض')),
  logged_by TEXT NOT NULL,
  logged_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  repaired_by TEXT NOT NULL DEFAULT '',
  repaired_at TEXT NOT NULL DEFAULT '',
  repaired_notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_defects_board_serial ON defects_3d(board_serial);
CREATE INDEX IF NOT EXISTS idx_defects_status ON defects_3d(status);
CREATE INDEX IF NOT EXISTS idx_defects_updated_ms ON defects_3d(updated_at_ms DESC);

CREATE TABLE IF NOT EXISTS board_stages (
  id TEXT PRIMARY KEY,
  board_serial TEXT NOT NULL,
  product_name TEXT NOT NULL,
  project_id TEXT NOT NULL DEFAULT '',
  project_name TEXT NOT NULL DEFAULT '',
  technician_name TEXT NOT NULL,
  inspection_status TEXT NOT NULL,
  entry_time_str TEXT NOT NULL,
  modified_time_str TEXT NOT NULL,
  exit_time_str TEXT NOT NULL,
  smt_notes TEXT NOT NULL DEFAULT '',
  smt_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  tht_notes TEXT NOT NULL DEFAULT '',
  tht_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  func_notes TEXT NOT NULL DEFAULT '',
  func_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  issue_notes TEXT NOT NULL DEFAULT '',
  issue_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  photo TEXT,
  voice_note TEXT,
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  timestamp_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_board_stages_serial ON board_stages(board_serial);
CREATE INDEX IF NOT EXISTS idx_board_stages_ts ON board_stages(timestamp_ms DESC);

CREATE TABLE IF NOT EXISTS work_logs (
  id TEXT PRIMARY KEY,
  board_serial TEXT NOT NULL,
  action_type TEXT NOT NULL,
  product_name TEXT NOT NULL,
  project_name TEXT NOT NULL,
  technician_name TEXT NOT NULL,
  details TEXT NOT NULL,
  history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  time_str TEXT NOT NULL,
  date_str TEXT NOT NULL,
  timestamp_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_work_logs_ts ON work_logs(timestamp_ms DESC);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  client_or_location TEXT NOT NULL DEFAULT '',
  target_units INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS dispatches (
  id TEXT PRIMARY KEY,
  serial TEXT NOT NULL,
  model TEXT NOT NULL,
  destination TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  technician_name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  date_str TEXT NOT NULL,
  timestamp_ms BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS datasheets (
  id TEXT PRIMARY KEY,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_parts (
  model TEXT PRIMARY KEY,
  parts_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS qc_state_meta (
  key TEXT PRIMARY KEY,
  revision BIGINT NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb
);
