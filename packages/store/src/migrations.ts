// Migration RunStore — @vcs/store (P6.0.2, Q2 docs/STATE.md/§43).
// Schema v1 đúng 11 bảng; v2 (P6.2.1, Q1=A) thêm đúng 3 bảng
// runs/recordings/run_traces; alarms_history/calibrations/
// training_sessions hoãn tới phase sở hữu. Forward-only:
// thêm migration mới vào cuối mảng, KHÔNG sửa SQL đã phát hành (checksum
// trong schema_migrations sẽ lệch → STO-E001 dừng ồn ào). Đổi schema là
// tầng C (docs/AUTONOMY.md mục 2.10).

import { createHash } from 'node:crypto';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created TEXT NOT NULL,
  meta_json TEXT
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  lane TEXT NOT NULL CHECK (lane IN ('sim','cpu','io')),
  state TEXT NOT NULL CHECK (state IN ('queued','running','cancelling','done','error','cancelled')),
  progress REAL NOT NULL DEFAULT 0,
  params_json TEXT,
  result_json TEXT,
  log_artifact TEXT REFERENCES artifacts(id),
  result_artifact TEXT REFERENCES artifacts(id),
  actor TEXT,
  role TEXT,
  error_json TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  ended_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  detail_json TEXT
);
CREATE TABLE IF NOT EXISTS baselines (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  created TEXT NOT NULL,
  actor TEXT,
  role TEXT,
  project_hash TEXT NOT NULL,
  files_json TEXT,
  program_id_json TEXT,
  tool_versions_json TEXT,
  notes TEXT,
  locked INTEGER NOT NULL DEFAULT 0 CHECK (locked IN (0,1)),
  signed_json TEXT,
  supersedes_id TEXT REFERENCES baselines(id)
);
CREATE TABLE IF NOT EXISTS fat_sessions (
  id TEXT PRIMARY KEY,
  procedure_id TEXT NOT NULL,
  procedure_version TEXT,
  kind TEXT NOT NULL,
  baseline_id TEXT REFERENCES baselines(id),
  state TEXT NOT NULL,
  started TEXT,
  ended TEXT,
  participants_json TEXT
);
CREATE TABLE IF NOT EXISTS fat_results (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES fat_sessions(id),
  step_id TEXT NOT NULL,
  status TEXT NOT NULL,
  by_name TEXT NOT NULL,
  by_role TEXT NOT NULL,
  at TEXT NOT NULL,
  run_id TEXT,
  comment TEXT,
  evidence_json TEXT,
  supersedes_id TEXT REFERENCES fat_results(id)
);
CREATE TABLE IF NOT EXISTS signatures (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES fat_sessions(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  company TEXT,
  at TEXT NOT NULL,
  statement TEXT NOT NULL,
  hash TEXT NOT NULL,
  supersedes_id TEXT REFERENCES signatures(id)
);
CREATE TABLE IF NOT EXISTS punch_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  source_json TEXT,
  assignee TEXT,
  due TEXT,
  created TEXT NOT NULL,
  closed TEXT
);
CREATE TABLE IF NOT EXISTS punch_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  punch_id TEXT NOT NULL REFERENCES punch_items(id),
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  detail_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_state_created ON jobs(state, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at);
CREATE INDEX IF NOT EXISTS idx_fat_results_session_step ON fat_results(session_id, step_id);
CREATE INDEX IF NOT EXISTS idx_punch_status ON punch_items(status);
CREATE INDEX IF NOT EXISTS idx_artifacts_kind ON artifacts(kind);

-- Bất biến chỉ-thêm (AGENTS.md/§4 M6): trigger là hàng rào cuối kể cả
-- khi ai đó mở DB bằng công cụ ngoài; repo cũng không có update/delete.
CREATE TRIGGER IF NOT EXISTS trg_fat_results_no_update
BEFORE UPDATE ON fat_results
BEGIN SELECT RAISE(ABORT, 'STO-E002: fat_results là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_fat_results_no_delete
BEFORE DELETE ON fat_results
BEGIN SELECT RAISE(ABORT, 'STO-E002: fat_results là chỉ-thêm, không DELETE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_signatures_no_update
BEFORE UPDATE ON signatures
BEGIN SELECT RAISE(ABORT, 'STO-E002: signatures là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_signatures_no_delete
BEFORE DELETE ON signatures
BEGIN SELECT RAISE(ABORT, 'STO-E002: signatures là chỉ-thêm, không DELETE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_update
BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'STO-E002: audit_log là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_delete
BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'STO-E002: audit_log là chỉ-thêm, không DELETE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_punch_history_no_update
BEFORE UPDATE ON punch_history
BEGIN SELECT RAISE(ABORT, 'STO-E002: punch_history là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_punch_history_no_delete
BEFORE DELETE ON punch_history
BEGIN SELECT RAISE(ABORT, 'STO-E002: punch_history là chỉ-thêm, không DELETE được'); END;

-- Baseline: đã khóa thì bất biến; khóa 0→1 đúng một lần và không được
-- đổi cột nào khác trong cùng UPDATE (khóa là hành động riêng, có vết).
CREATE TRIGGER IF NOT EXISTS trg_baselines_locked_no_update
BEFORE UPDATE ON baselines WHEN OLD.locked = 1
BEGIN SELECT RAISE(ABORT, 'STO-E002: baseline đã khóa là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_baselines_locked_no_delete
BEFORE DELETE ON baselines WHEN OLD.locked = 1
BEGIN SELECT RAISE(ABORT, 'STO-E002: baseline đã khóa là chỉ-thêm, không DELETE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_baselines_lock_only
BEFORE UPDATE ON baselines
WHEN OLD.locked = 0 AND NEW.locked = 1 AND (
  NEW.id IS NOT OLD.id OR NEW.label IS NOT OLD.label OR
  NEW.created IS NOT OLD.created OR NEW.actor IS NOT OLD.actor OR
  NEW.role IS NOT OLD.role OR NEW.project_hash IS NOT OLD.project_hash OR
  NEW.files_json IS NOT OLD.files_json OR
  NEW.program_id_json IS NOT OLD.program_id_json OR
  NEW.tool_versions_json IS NOT OLD.tool_versions_json OR
  NEW.notes IS NOT OLD.notes OR NEW.signed_json IS NOT OLD.signed_json OR
  NEW.supersedes_id IS NOT OLD.supersedes_id
)
BEGIN SELECT RAISE(ABORT, 'STO-E002: khóa baseline chỉ được đổi locked 0→1, không đổi cột khác cùng UPDATE'); END;
`;

const SCHEMA_V2 = `
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('record','test','replay','equivalence','calibration','training')),
  baseline_id TEXT REFERENCES baselines(id),
  controller_mode TEXT,
  seed INTEGER,
  started TEXT,
  ended TEXT,
  status TEXT NOT NULL,
  summary_json TEXT,
  results_hash TEXT
);
CREATE TABLE IF NOT EXISTS recordings (
  id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES runs(id),
  kind TEXT NOT NULL,
  artifact_id TEXT REFERENCES artifacts(id),
  label TEXT,
  project_hash TEXT NOT NULL,
  seed INTEGER NOT NULL,
  step_ms INTEGER NOT NULL,
  start_step INTEGER NOT NULL,
  end_step INTEGER,
  total_steps INTEGER,
  event_count INTEGER NOT NULL DEFAULT 0,
  trace_hash TEXT,
  deterministic INTEGER NOT NULL DEFAULT 1 CHECK (deterministic IN (0,1)),
  created TEXT NOT NULL,
  ended TEXT,
  meta_json TEXT
);
CREATE TABLE IF NOT EXISTS run_traces (
  run_id TEXT NOT NULL REFERENCES runs(id),
  test_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id),
  kind TEXT NOT NULL,
  created TEXT NOT NULL,
  meta_json TEXT,
  PRIMARY KEY (run_id, test_id, kind)
);
CREATE INDEX IF NOT EXISTS idx_runs_kind_started ON runs(kind, started);
CREATE INDEX IF NOT EXISTS idx_recordings_created ON recordings(created);
CREATE INDEX IF NOT EXISTS idx_run_traces_run ON run_traces(run_id);
`;

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: 'schema-v1-11-tables', sql: SCHEMA_V1 },
  { version: 2, name: 'schema-v2-runs-recordings-traces', sql: SCHEMA_V2 },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

/** Checksum migration: sha256 của SQL đã chuẩn hóa khoảng trắng đầu/cuối. */
export function migrationChecksum(m: Migration): string {
  return createHash('sha256').update(m.sql.trim(), 'utf8').digest('hex');
}
