// Migration RunStore — @vcs/store (P6.0.2, Q2 docs/STATE.md/§43).
// Schema v1 đúng 11 bảng; v2 (P6.2.1, Q1=A) thêm đúng 3 bảng
// runs/recordings/run_traces; v3 (P6.3.5, Q1=A docs/plans/P6.3.5.md)
// thêm run_tests/run_expectations/gate_waivers/run_delete_permits +
// cột nullable trên runs + trigger chỉ-thêm run đã đóng;
// v4 (P6.3.6, Q1-Q3 docs/plans/P6.3.6.md) thêm cột definition_hash/
// gate_run_id/gate_verdict/git_* trên baselines + index + trigger khóa
// gồm cột mới + chặn xóa run thuộc baseline khóa/gate_run_id;
// v5 (P6.3.7, Q2-Q3 docs/plans/P6.3.7.md) thêm cột snapshot/hash phiên
// FAT, value/witness kết quả, description/evidence/waiver punch, bảng
// fat_deviations duyệt một lần + trigger chỉ-thêm;
// v6 (P6.3.8, Q2-Q3 docs/plans/P6.3.8.md) thêm bảng
// fat_witness_confirmations chỉ-thêm + cột signatures.content_hash/
// statement_version + trigger phiên signed/closed bất biến;
// v7 (P6.3.12, Q2=A docs/plans/P6.3.12.md) rebuild runs thêm kind
// 'mutation' vào CHECK (giữ dữ liệu/trigger/index, FK tắt ngoài
// transaction + foreign_key_check ở runner) + mutation_results +
// mutation_classifications chỉ-thêm;
// v8 (P6.4.1, Q2=A docs/plans/P6.4.1.md) thêm alarms_history
// chỉ-thêm + trigger chặn UPDATE/DELETE;
// v9 (P6.4.3, Q2=A docs/plans/P6.4.3.md) thêm operator_actions
// chỉ-thêm (UPDATE chặn tuyệt đối, DELETE chỉ qua permit một lần
// cùng transaction với audit) + operator_delete_permits;
// v10 (P6.4.4, Q2=A docs/plans/P6.4.4.md) thêm history_epochs +
// history_samples (lịch sử trend sim time theo epoch, UPDATE chặn
// tuyệt đối, DELETE chỉ qua permit một lần cùng transaction với
// audit — retention không tự xóa ngầm) + history_delete_permits;
// v11 (P6.4.6, Q2=A docs/plans/P6.4.6.md) thêm training_sessions +
// training_events chỉ-thêm (phiên đã đóng không UPDATE, sự kiện không
// UPDATE, DELETE chỉ qua permit engineer + lý do + audit) +
// training_delete_permits; calibrations hoãn tới phase sở hữu.
// v12 (P6.4.7, Q2/Q3=A docs/plans/P6.4.7.md) thêm training_commands
// (lệnh instructor/hệ thống + tin nhắn, khử trùng commandId) +
// training_checkpoints + training_comments + training_debriefs +
// training_session_origins — tất cả append-only (UPDATE chặn tuyệt
// đối, DELETE chỉ qua training_delete_permits engineer + lý do +
// audit như v11).
// Forward-only:
// thêm migration mới vào cuối mảng, KHÔNG sửa SQL đã phát hành (checksum
// trong schema_migrations sẽ lệch → STO-E001 dừng ồn ào). Đổi schema là
// tầng C (docs/AUTONOMY.md mục 2.10).

import { createHash } from 'node:crypto';

export interface Migration {
  version: number;
  name: string;
  sql: string;
  /**
   * Rebuild bảng có FK tham chiếu (v7 runs): runner tắt
   * foreign_keys NGOÀI transaction (pragma trong transaction là
   * no-op), chạy migration, kiểm foreign_key_check rồi bật lại.
   */
  foreignKeysOff?: boolean;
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

const SCHEMA_V3 = `
ALTER TABLE runs ADD COLUMN actor TEXT;
ALTER TABLE runs ADD COLUMN role TEXT;
ALTER TABLE runs ADD COLUMN project_hash TEXT;
ALTER TABLE runs ADD COLUMN git_commit TEXT;
ALTER TABLE runs ADD COLUMN git_dirty INTEGER CHECK (git_dirty IN (0,1));
ALTER TABLE runs ADD COLUMN set_ids_json TEXT;
ALTER TABLE runs ADD COLUMN selection_json TEXT;
ALTER TABLE runs ADD COLUMN gate_verdict TEXT CHECK (gate_verdict IN ('pass','warn','fail','waived'));
ALTER TABLE runs ADD COLUMN gate_detail_json TEXT;
ALTER TABLE runs ADD COLUMN results_artifact TEXT REFERENCES artifacts(id);
ALTER TABLE runs ADD COLUMN source TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live','imported','cli'));
CREATE TABLE IF NOT EXISTS run_tests (
  run_id TEXT NOT NULL REFERENCES runs(id),
  test_id TEXT NOT NULL,
  suite TEXT,
  file TEXT,
  status TEXT NOT NULL CHECK (status IN ('PASS','FAIL','ERROR','SKIP','UNBOUND','NOT_RUN')),
  sim_ms INTEGER,
  wall_ms INTEGER,
  hash TEXT,
  generated_json TEXT,
  requirement_json TEXT,
  detail_json TEXT,
  PRIMARY KEY (run_id, test_id)
);
CREATE TABLE IF NOT EXISTS run_expectations (
  run_id TEXT NOT NULL,
  test_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  status TEXT NOT NULL,
  kind TEXT,
  expr TEXT,
  message TEXT,
  armed_ms INTEGER,
  deadline_ms INTEGER,
  resolved_ms INTEGER,
  time_to_ms INTEGER,
  ce_cell_json TEXT,
  requirement_json TEXT,
  observed_json TEXT,
  PRIMARY KEY (run_id, test_id, idx),
  FOREIGN KEY (run_id, test_id) REFERENCES run_tests(run_id, test_id)
);
CREATE TABLE IF NOT EXISTS gate_waivers (
  id TEXT PRIMARY KEY,
  scope_kind TEXT NOT NULL CHECK (scope_kind IN ('coverage','set','test')),
  scope_key TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  created TEXT NOT NULL,
  expires TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by TEXT,
  revoke_reason TEXT
);
-- Vết xóa run tường minh (Q2): repo ghi permit cùng transaction với
-- audit rồi mới DELETE; trigger dưới chặn mọi DELETE run đã đóng
-- không có permit (kể cả công cụ ngoài mở DB).
CREATE TABLE IF NOT EXISTS run_delete_permits (
  run_id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_status_ended ON runs(status, ended);
CREATE INDEX IF NOT EXISTS idx_runs_flaky ON runs(project_hash, seed, controller_mode, ended);
CREATE INDEX IF NOT EXISTS idx_runs_results_hash ON runs(results_hash, started);
CREATE INDEX IF NOT EXISTS idx_run_tests_test_status ON run_tests(test_id, status);
CREATE INDEX IF NOT EXISTS idx_run_tests_status ON run_tests(status);
CREATE INDEX IF NOT EXISTS idx_run_expectations_run_test ON run_expectations(run_id, test_id);
CREATE INDEX IF NOT EXISTS idx_gate_waivers_scope ON gate_waivers(scope_kind, scope_key, expires);

-- Run đã đóng là chỉ-thêm (Q1/Q2): UPDATE chặn tuyệt đối; DELETE chỉ
-- qua permit của repo. Đóng run = UPDATE khi OLD.ended còn NULL (một lần).
CREATE TRIGGER IF NOT EXISTS trg_runs_ended_no_update
BEFORE UPDATE ON runs WHEN OLD.ended IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'STO-E002: run đã đóng là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_runs_ended_no_delete
BEFORE DELETE ON runs WHEN OLD.ended IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM run_delete_permits WHERE run_id = OLD.id)
BEGIN SELECT RAISE(ABORT, 'STO-E002: run đã đóng chỉ xóa qua đường engineer confirm + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_run_tests_no_insert_ended
BEFORE INSERT ON run_tests
WHEN EXISTS (SELECT 1 FROM runs WHERE id = NEW.run_id AND ended IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'STO-E002: không thêm test vào run đã đóng'); END;
CREATE TRIGGER IF NOT EXISTS trg_run_tests_no_update
BEFORE UPDATE ON run_tests
BEGIN SELECT RAISE(ABORT, 'STO-E002: run_tests là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_run_tests_no_delete
BEFORE DELETE ON run_tests
WHEN NOT EXISTS (SELECT 1 FROM run_delete_permits WHERE run_id = OLD.run_id)
BEGIN SELECT RAISE(ABORT, 'STO-E002: run_tests chỉ xóa cùng run qua đường engineer confirm + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_run_expectations_no_insert_ended
BEFORE INSERT ON run_expectations
WHEN EXISTS (SELECT 1 FROM runs WHERE id = NEW.run_id AND ended IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'STO-E002: không thêm kỳ vọng vào run đã đóng'); END;
CREATE TRIGGER IF NOT EXISTS trg_run_expectations_no_update
BEFORE UPDATE ON run_expectations
BEGIN SELECT RAISE(ABORT, 'STO-E002: run_expectations là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_run_expectations_no_delete
BEFORE DELETE ON run_expectations
WHEN NOT EXISTS (SELECT 1 FROM run_delete_permits WHERE run_id = OLD.run_id)
BEGIN SELECT RAISE(ABORT, 'STO-E002: run_expectations chỉ xóa cùng run qua đường engineer confirm + audit'); END;

-- Waiver: chỉ thu hồi đúng một lần (set revoked_* từ NULL), không đổi
-- cột khác, không DELETE (vết audit gate).
CREATE TRIGGER IF NOT EXISTS trg_gate_waivers_revoke_only
BEFORE UPDATE ON gate_waivers
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR (
  NEW.id IS NOT OLD.id OR NEW.scope_kind IS NOT OLD.scope_kind OR
  NEW.scope_key IS NOT OLD.scope_key OR NEW.reason IS NOT OLD.reason OR
  NEW.actor IS NOT OLD.actor OR NEW.role IS NOT OLD.role OR
  NEW.created IS NOT OLD.created OR NEW.expires IS NOT OLD.expires
)
BEGIN SELECT RAISE(ABORT, 'STO-E002: waiver chỉ thu hồi một lần, không sửa cột khác'); END;
CREATE TRIGGER IF NOT EXISTS trg_gate_waivers_no_delete
BEFORE DELETE ON gate_waivers
BEGIN SELECT RAISE(ABORT, 'STO-E002: gate_waivers là chỉ-thêm, không DELETE được'); END;
`;

const SCHEMA_V4 = `
ALTER TABLE baselines ADD COLUMN definition_hash TEXT;
ALTER TABLE baselines ADD COLUMN gate_run_id TEXT REFERENCES runs(id);
ALTER TABLE baselines ADD COLUMN gate_verdict TEXT CHECK (gate_verdict IN ('pass','waived','warn'));
ALTER TABLE baselines ADD COLUMN git_commit TEXT;
ALTER TABLE baselines ADD COLUMN git_dirty INTEGER CHECK (git_dirty IN (0,1));
CREATE INDEX IF NOT EXISTS idx_baselines_created ON baselines(created, id);
CREATE INDEX IF NOT EXISTS idx_runs_baseline ON runs(baseline_id);

-- Khóa baseline chỉ đổi locked 0→1: tạo lại trigger gồm cột v4 để
-- không lén đổi definition_hash/gate/git trong cùng UPDATE khóa.
DROP TRIGGER IF EXISTS trg_baselines_lock_only;
CREATE TRIGGER trg_baselines_lock_only
BEFORE UPDATE ON baselines
WHEN OLD.locked = 0 AND NEW.locked = 1 AND (
  NEW.id IS NOT OLD.id OR NEW.label IS NOT OLD.label OR
  NEW.created IS NOT OLD.created OR NEW.actor IS NOT OLD.actor OR
  NEW.role IS NOT OLD.role OR NEW.project_hash IS NOT OLD.project_hash OR
  NEW.files_json IS NOT OLD.files_json OR
  NEW.program_id_json IS NOT OLD.program_id_json OR
  NEW.tool_versions_json IS NOT OLD.tool_versions_json OR
  NEW.notes IS NOT OLD.notes OR NEW.signed_json IS NOT OLD.signed_json OR
  NEW.supersedes_id IS NOT OLD.supersedes_id OR
  NEW.definition_hash IS NOT OLD.definition_hash OR
  NEW.gate_run_id IS NOT OLD.gate_run_id OR
  NEW.gate_verdict IS NOT OLD.gate_verdict OR
  NEW.git_commit IS NOT OLD.git_commit OR
  NEW.git_dirty IS NOT OLD.git_dirty
)
BEGIN SELECT RAISE(ABORT, 'STO-E002: khóa baseline chỉ được đổi locked 0→1, không đổi cột khác cùng UPDATE'); END;

-- Đóng nợ Q2 P6.3.5: run thuộc baseline đã khóa hoặc là gate_run_id
-- của baseline không xóa được — permit xóa của repo không vượt qua
-- được trigger này (kể cả công cụ ngoài mở DB).
CREATE TRIGGER IF NOT EXISTS trg_runs_baseline_no_delete
BEFORE DELETE ON runs
WHEN EXISTS (SELECT 1 FROM baselines WHERE gate_run_id = OLD.id)
  OR (OLD.baseline_id IS NOT NULL AND EXISTS
        (SELECT 1 FROM baselines WHERE id = OLD.baseline_id AND locked = 1))
BEGIN SELECT RAISE(ABORT, 'STO-E002: run thuộc baseline đã khóa hoặc là gate run của baseline, không xóa được'); END;
`;

const SCHEMA_V5 = `
ALTER TABLE fat_sessions ADD COLUMN procedure_hash TEXT;
ALTER TABLE fat_sessions ADD COLUMN snapshot_artifact TEXT REFERENCES artifacts(id);
ALTER TABLE fat_sessions ADD COLUMN definition_hash TEXT;
ALTER TABLE fat_sessions ADD COLUMN parent_session_id TEXT REFERENCES fat_sessions(id);
ALTER TABLE fat_sessions ADD COLUMN created_by TEXT;
ALTER TABLE fat_results ADD COLUMN value_json TEXT;
ALTER TABLE fat_results ADD COLUMN witness_json TEXT;
ALTER TABLE punch_items ADD COLUMN description TEXT;
ALTER TABLE punch_items ADD COLUMN evidence_json TEXT;
ALTER TABLE punch_items ADD COLUMN waiver_json TEXT;
CREATE TABLE IF NOT EXISTS fat_deviations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES fat_sessions(id),
  step_id TEXT NOT NULL,
  result_id TEXT NOT NULL REFERENCES fat_results(id),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_role TEXT NOT NULL,
  created TEXT NOT NULL,
  decision TEXT CHECK (decision IN ('approved','rejected')),
  decided_by TEXT,
  decided_role TEXT,
  decided_at TEXT,
  decision_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_fat_sessions_state ON fat_sessions(state, started);
CREATE INDEX IF NOT EXISTS idx_fat_sessions_procedure ON fat_sessions(procedure_id, started);
CREATE INDEX IF NOT EXISTS idx_punch_severity_status ON punch_items(severity, status);
CREATE INDEX IF NOT EXISTS idx_fat_deviations_session ON fat_deviations(session_id, step_id);

-- Deviation: yêu cầu chỉ-thêm, duyệt đúng một lần (decision NULL ->
-- approved/rejected kèm người duyệt), không đổi cột yêu cầu, không DELETE.
CREATE TRIGGER IF NOT EXISTS trg_fat_deviations_decide_once
BEFORE UPDATE ON fat_deviations
WHEN OLD.decision IS NOT NULL OR NEW.decision IS NULL OR (
  NEW.id IS NOT OLD.id OR NEW.session_id IS NOT OLD.session_id OR
  NEW.step_id IS NOT OLD.step_id OR NEW.result_id IS NOT OLD.result_id OR
  NEW.reason IS NOT OLD.reason OR NEW.created_by IS NOT OLD.created_by OR
  NEW.created_role IS NOT OLD.created_role OR NEW.created IS NOT OLD.created
)
BEGIN SELECT RAISE(ABORT, 'STO-E002: deviation chỉ duyệt một lần, không sửa cột yêu cầu'); END;
CREATE TRIGGER IF NOT EXISTS trg_fat_deviations_no_delete
BEFORE DELETE ON fat_deviations
BEGIN SELECT RAISE(ABORT, 'STO-E002: fat_deviations là chỉ-thêm, không DELETE được'); END;

-- Snapshot phiên bất biến: procedure_hash/snapshot_artifact/definition_hash
-- ghi lúc tạo, không đổi sau (kể cả công cụ ngoài); state/baseline/started/
-- ended/participants vẫn cập nhật theo FSM ở service.
CREATE TRIGGER IF NOT EXISTS trg_fat_sessions_snapshot_immutable
BEFORE UPDATE ON fat_sessions
WHEN (OLD.procedure_hash IS NOT NULL AND NEW.procedure_hash IS NOT OLD.procedure_hash)
  OR (OLD.snapshot_artifact IS NOT NULL AND NEW.snapshot_artifact IS NOT OLD.snapshot_artifact)
  OR (OLD.definition_hash IS NOT NULL AND NEW.definition_hash IS NOT OLD.definition_hash)
  OR (OLD.parent_session_id IS NOT NULL AND NEW.parent_session_id IS NOT OLD.parent_session_id)
  OR NEW.procedure_id IS NOT OLD.procedure_id
  OR NEW.kind IS NOT OLD.kind
BEGIN SELECT RAISE(ABORT, 'STO-E002: snapshot phiên FAT bất biến, không đổi procedure/hash/artifact'); END;
CREATE TRIGGER IF NOT EXISTS trg_fat_sessions_no_delete
BEFORE DELETE ON fat_sessions
BEGIN SELECT RAISE(ABORT, 'STO-E002: fat_sessions là bằng chứng FAT, không DELETE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_punch_items_no_delete
BEFORE DELETE ON punch_items
BEGIN SELECT RAISE(ABORT, 'STO-E002: punch_items là bằng chứng FAT, không DELETE được'); END;
`;

const SCHEMA_V6 = `
CREATE TABLE IF NOT EXISTS fat_witness_confirmations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES fat_sessions(id),
  step_id TEXT NOT NULL,
  result_id TEXT NOT NULL REFERENCES fat_results(id),
  decision TEXT NOT NULL CHECK (decision IN ('confirmed','withdrawn')),
  reason TEXT,
  comment TEXT,
  by_name TEXT NOT NULL,
  by_role TEXT NOT NULL,
  at TEXT NOT NULL,
  supersedes_id TEXT REFERENCES fat_witness_confirmations(id)
);
ALTER TABLE signatures ADD COLUMN content_hash TEXT;
ALTER TABLE signatures ADD COLUMN statement_version INTEGER;
CREATE INDEX IF NOT EXISTS idx_fat_witness_session_step ON fat_witness_confirmations(session_id, step_id);
CREATE INDEX IF NOT EXISTS idx_signatures_session_role ON signatures(session_id, role);

-- Witness confirmation chỉ-thêm tuyệt đối: rút lại là bản supersedes
-- có lý do, không sửa/xóa bản cũ (P6.3.8 Q2=A).
CREATE TRIGGER IF NOT EXISTS trg_fat_witness_no_update
BEFORE UPDATE ON fat_witness_confirmations
BEGIN SELECT RAISE(ABORT, 'STO-E002: fat_witness_confirmations là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_fat_witness_no_delete
BEFORE DELETE ON fat_witness_confirmations
BEGIN SELECT RAISE(ABORT, 'STO-E002: fat_witness_confirmations là chỉ-thêm, không DELETE được'); END;

-- Phiên signed/closed bất biến ở tầng DB (P6.3.8 Q3=A): không thêm
-- kết quả/witness/deviation/chữ ký; signed chỉ đi closed, closed đứng yên.
CREATE TRIGGER IF NOT EXISTS trg_fat_results_no_insert_signed
BEFORE INSERT ON fat_results
WHEN EXISTS (SELECT 1 FROM fat_sessions WHERE id = NEW.session_id AND state IN ('signed','closed'))
BEGIN SELECT RAISE(ABORT, 'STO-E002: phiên FAT đã signed/closed là bất biến, không thêm kết quả'); END;
CREATE TRIGGER IF NOT EXISTS trg_fat_witness_no_insert_signed
BEFORE INSERT ON fat_witness_confirmations
WHEN EXISTS (SELECT 1 FROM fat_sessions WHERE id = NEW.session_id AND state IN ('signed','closed'))
BEGIN SELECT RAISE(ABORT, 'STO-E002: phiên FAT đã signed/closed là bất biến, không thêm witness confirmation'); END;
CREATE TRIGGER IF NOT EXISTS trg_fat_deviations_no_insert_signed
BEFORE INSERT ON fat_deviations
WHEN EXISTS (SELECT 1 FROM fat_sessions WHERE id = NEW.session_id AND state IN ('signed','closed'))
BEGIN SELECT RAISE(ABORT, 'STO-E002: phiên FAT đã signed/closed là bất biến, không thêm deviation'); END;
CREATE TRIGGER IF NOT EXISTS trg_signatures_no_insert_signed
BEFORE INSERT ON signatures
WHEN EXISTS (SELECT 1 FROM fat_sessions WHERE id = NEW.session_id AND state IN ('signed','closed'))
BEGIN SELECT RAISE(ABORT, 'STO-E002: phiên FAT đã signed/closed là bất biến, không thêm chữ ký'); END;
CREATE TRIGGER IF NOT EXISTS trg_fat_sessions_signed_fsm
BEFORE UPDATE OF state ON fat_sessions
WHEN (OLD.state = 'closed' AND NEW.state IS NOT OLD.state)
  OR (OLD.state = 'signed' AND NEW.state NOT IN ('signed','closed'))
BEGIN SELECT RAISE(ABORT, 'STO-E002: phiên FAT signed chỉ đi closed, closed là bất biến'); END;
`;

const SCHEMA_V7 = `
-- Rebuild runs thêm kind 'mutation' vào CHECK (SQLite không ALTER
-- CHECK được): chép nguyên mọi cột v2+v3, trigger/index tạo lại
-- y hệt v2/v3/v4. FK tắt ở runner (foreignKeysOff) + kiểm
-- foreign_key_check sau migration.
CREATE TABLE runs_new (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('record','test','replay','equivalence','calibration','training','mutation')),
  baseline_id TEXT REFERENCES baselines(id),
  controller_mode TEXT,
  seed INTEGER,
  started TEXT,
  ended TEXT,
  status TEXT NOT NULL,
  summary_json TEXT,
  results_hash TEXT,
  actor TEXT,
  role TEXT,
  project_hash TEXT,
  git_commit TEXT,
  git_dirty INTEGER CHECK (git_dirty IN (0,1)),
  set_ids_json TEXT,
  selection_json TEXT,
  gate_verdict TEXT CHECK (gate_verdict IN ('pass','warn','fail','waived')),
  gate_detail_json TEXT,
  results_artifact TEXT REFERENCES artifacts(id),
  source TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live','imported','cli'))
);
INSERT INTO runs_new(id,kind,baseline_id,controller_mode,seed,started,ended,status,summary_json,results_hash,actor,role,project_hash,git_commit,git_dirty,set_ids_json,selection_json,gate_verdict,gate_detail_json,results_artifact,source)
  SELECT id,kind,baseline_id,controller_mode,seed,started,ended,status,summary_json,results_hash,actor,role,project_hash,git_commit,git_dirty,set_ids_json,selection_json,gate_verdict,gate_detail_json,results_artifact,source FROM runs;
-- Trigger bảng con tham chiếu runs: SQLite kiểm thân trigger khi
-- DROP TABLE runs nên gỡ trước, tạo lại y hệt v3 sau rename.
DROP TRIGGER IF EXISTS trg_run_tests_no_insert_ended;
DROP TRIGGER IF EXISTS trg_run_expectations_no_insert_ended;
DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;
CREATE TRIGGER trg_run_tests_no_insert_ended
BEFORE INSERT ON run_tests
WHEN EXISTS (SELECT 1 FROM runs WHERE id = NEW.run_id AND ended IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'STO-E002: không thêm test vào run đã đóng'); END;
CREATE TRIGGER trg_run_expectations_no_insert_ended
BEFORE INSERT ON run_expectations
WHEN EXISTS (SELECT 1 FROM runs WHERE id = NEW.run_id AND ended IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'STO-E002: không thêm kỳ vọng vào run đã đóng'); END;
CREATE INDEX idx_runs_kind_started ON runs(kind, started);
CREATE INDEX idx_runs_status_ended ON runs(status, ended);
CREATE INDEX idx_runs_flaky ON runs(project_hash, seed, controller_mode, ended);
CREATE INDEX idx_runs_results_hash ON runs(results_hash, started);
CREATE INDEX idx_runs_baseline ON runs(baseline_id);
CREATE TRIGGER trg_runs_ended_no_update
BEFORE UPDATE ON runs WHEN OLD.ended IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'STO-E002: run đã đóng là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER trg_runs_ended_no_delete
BEFORE DELETE ON runs WHEN OLD.ended IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM run_delete_permits WHERE run_id = OLD.id)
BEGIN SELECT RAISE(ABORT, 'STO-E002: run đã đóng chỉ xóa qua đường engineer confirm + audit'); END;
CREATE TRIGGER trg_runs_baseline_no_delete
BEFORE DELETE ON runs
WHEN EXISTS (SELECT 1 FROM baselines WHERE gate_run_id = OLD.id)
  OR (OLD.baseline_id IS NOT NULL AND EXISTS
        (SELECT 1 FROM baselines WHERE id = OLD.baseline_id AND locked = 1))
BEGIN SELECT RAISE(ABORT, 'STO-E002: run thuộc baseline đã khóa hoặc là gate run của baseline, không xóa được'); END;

-- Kết quả từng mutant (P6.3.12 Q2=A): ghi khi run đang chạy, đóng
-- run là bất biến; splice gốc/thay thế giữ để diff + gói verify.
CREATE TABLE IF NOT EXISTS mutation_results (
  run_id TEXT NOT NULL REFERENCES runs(id),
  mutant_id TEXT NOT NULL,
  operator TEXT NOT NULL CHECK (operator IN ('M-NEG','M-ANDOR','M-DEL','M-CONST','M-EDGE','M-NC','M-ORD')),
  file TEXT NOT NULL,
  line INTEGER NOT NULL,
  col INTEGER NOT NULL,
  description TEXT NOT NULL,
  splice_offset INTEGER NOT NULL,
  splice_length INTEGER NOT NULL,
  original TEXT NOT NULL,
  replacement TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('killed','alive','invalid','error')),
  exit_code INTEGER,
  failed_tests INTEGER,
  wall_ms INTEGER,
  reason TEXT,
  PRIMARY KEY (run_id, mutant_id)
);
CREATE INDEX IF NOT EXISTS idx_mutation_results_run_status ON mutation_results(run_id, status);

-- Phân loại mutant sống chỉ-thêm: sửa = bản supersedes mới có lý
-- do; hiện hành = bản không bị supersede (Q2=A).
CREATE TABLE IF NOT EXISTS mutation_classifications (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id),
  mutant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('equivalent','missing-test','missing-binding','accepted-risk')),
  reason TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  at TEXT NOT NULL,
  supersedes_id TEXT REFERENCES mutation_classifications(id),
  FOREIGN KEY (run_id, mutant_id) REFERENCES mutation_results(run_id, mutant_id)
);
CREATE INDEX IF NOT EXISTS idx_mutation_classifications_run ON mutation_classifications(run_id, mutant_id);

CREATE TRIGGER IF NOT EXISTS trg_mutation_results_no_insert_ended
BEFORE INSERT ON mutation_results
WHEN EXISTS (SELECT 1 FROM runs WHERE id = NEW.run_id AND ended IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'STO-E002: không thêm kết quả mutant vào run đã đóng'); END;
CREATE TRIGGER IF NOT EXISTS trg_mutation_results_no_update
BEFORE UPDATE ON mutation_results
BEGIN SELECT RAISE(ABORT, 'STO-E002: mutation_results là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_mutation_results_no_delete
BEFORE DELETE ON mutation_results
WHEN NOT EXISTS (SELECT 1 FROM run_delete_permits WHERE run_id = OLD.run_id)
BEGIN SELECT RAISE(ABORT, 'STO-E002: mutation_results chỉ xóa cùng run qua đường engineer confirm + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_mutation_classifications_no_update
BEFORE UPDATE ON mutation_classifications
BEGIN SELECT RAISE(ABORT, 'STO-E002: mutation_classifications là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_mutation_classifications_no_delete
BEFORE DELETE ON mutation_classifications
WHEN NOT EXISTS (SELECT 1 FROM run_delete_permits WHERE run_id = OLD.run_id)
BEGIN SELECT RAISE(ABORT, 'STO-E002: mutation_classifications chỉ xóa cùng run qua đường engineer confirm + audit'); END;
`;

const SCHEMA_V8 = `
CREATE TABLE IF NOT EXISTS alarms_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alarm_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('activated','cleared','acknowledged','returned','shelved','unshelved','suppressed','unsuppressed')),
  from_state TEXT NOT NULL CHECK (from_state IN ('normal','active-unack','active-ack','cleared-unack')),
  to_state TEXT NOT NULL CHECK (to_state IN ('normal','active-unack','active-ack','cleared-unack')),
  sim_ms INTEGER NOT NULL CHECK (sim_ms >= 0),
  wall_at TEXT NOT NULL,
  actor TEXT,
  role TEXT,
  value_json TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_alarms_history_alarm_sim ON alarms_history(alarm_id, sim_ms, id);
CREATE INDEX IF NOT EXISTS idx_alarms_history_kind_sim ON alarms_history(kind, sim_ms, id);

-- Lịch sử alarm chỉ-thêm tuyệt đối (P6.4.1 Q2=A): ack/shelve là hàng
-- mới, không sửa/xóa hàng cũ kể cả công cụ ngoài mở DB.
CREATE TRIGGER IF NOT EXISTS trg_alarms_history_no_update
BEFORE UPDATE ON alarms_history
BEGIN SELECT RAISE(ABORT, 'STO-E002: alarms_history là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_alarms_history_no_delete
BEFORE DELETE ON alarms_history
BEGIN SELECT RAISE(ABORT, 'STO-E002: alarms_history là chỉ-thêm, không DELETE được'); END;
`;

const SCHEMA_V9 = `
CREATE TABLE IF NOT EXISTS operator_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('engineer','witness','instructor','trainee')),
  kind TEXT NOT NULL CHECK (kind IN ('tag.write','tag.momentary.press','tag.momentary.release','tag.pulse','tag.release.disconnect','tag.release.pulse-expired')),
  tag TEXT NOT NULL,
  value_json TEXT NOT NULL,
  screen_id TEXT,
  sim_ms INTEGER NOT NULL CHECK (sim_ms >= 0),
  wall_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_operator_actions_tag_sim ON operator_actions(tag, sim_ms, id);
CREATE INDEX IF NOT EXISTS idx_operator_actions_actor_wall ON operator_actions(actor, wall_at, id);
CREATE TABLE IF NOT EXISTS operator_delete_permits (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  actor TEXT NOT NULL,
  at TEXT NOT NULL
);

-- Operator log chỉ-thêm (P6.4.3 Q2=A): UPDATE chặn tuyệt đối; DELETE
-- chỉ khi permit một lần tồn tại trong cùng transaction với audit
-- (repo deleteOperatorActions tiêu hủy permit ngay sau khi xóa).
CREATE TRIGGER IF NOT EXISTS trg_operator_actions_no_update
BEFORE UPDATE ON operator_actions
BEGIN SELECT RAISE(ABORT, 'STO-E002: operator_actions là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_operator_actions_no_delete
BEFORE DELETE ON operator_actions
WHEN NOT EXISTS (SELECT 1 FROM operator_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: operator_actions chỉ xóa qua đường engineer confirm + audit'); END;
`;

const SCHEMA_V10 = `
CREATE TABLE IF NOT EXISTS history_epochs (
  epoch INTEGER PRIMARY KEY,
  reason TEXT NOT NULL CHECK (reason IN ('open','reset','restore','time-backwards','replay-end')),
  started_wall_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS history_samples (
  epoch INTEGER NOT NULL REFERENCES history_epochs(epoch),
  tag TEXT NOT NULL,
  sim_ms INTEGER NOT NULL CHECK (sim_ms >= 0),
  value REAL NOT NULL,
  wall_at TEXT NOT NULL,
  PRIMARY KEY (epoch, tag, sim_ms)
);
CREATE INDEX IF NOT EXISTS idx_history_samples_epoch_sim ON history_samples(epoch, sim_ms);
CREATE TABLE IF NOT EXISTS history_delete_permits (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  actor TEXT NOT NULL,
  at TEXT NOT NULL
);

-- Lịch sử trend chỉ-thêm (P6.4.4 Q2=A): UPDATE chặn tuyệt đối (không
-- ghi đè mẫu cũ kể cả khi restore về mốc cũ — epoch mới thay thế);
-- DELETE chỉ khi permit một lần tồn tại trong cùng transaction với
-- audit (repo deleteHistory tiêu hủy permit ngay sau khi xóa).
CREATE TRIGGER IF NOT EXISTS trg_history_samples_no_update
BEFORE UPDATE ON history_samples
BEGIN SELECT RAISE(ABORT, 'STO-E002: history_samples là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_history_samples_no_delete
BEFORE DELETE ON history_samples
WHEN NOT EXISTS (SELECT 1 FROM history_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: history_samples chỉ xóa qua đường engineer confirm + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_history_epochs_no_update
BEFORE UPDATE ON history_epochs
BEGIN SELECT RAISE(ABORT, 'STO-E002: history_epochs là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_history_epochs_no_delete
BEFORE DELETE ON history_epochs
BEGIN SELECT RAISE(ABORT, 'STO-E002: history_epochs là vết epoch, không DELETE được'); END;
`;

const SCHEMA_V11 = `
CREATE TABLE IF NOT EXISTS training_sessions (
  id TEXT PRIMARY KEY,
  scenario_id TEXT NOT NULL,
  scenario_hash TEXT NOT NULL,
  scenario_json TEXT NOT NULL,
  trainee TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_role TEXT NOT NULL CHECK (created_role IN ('engineer','witness','instructor','trainee')),
  state TEXT NOT NULL CHECK (state IN ('running','finished','aborted')),
  official INTEGER NOT NULL CHECK (official IN (0,1)),
  model_approved INTEGER NOT NULL CHECK (model_approved IN (0,1)),
  started_wall_at TEXT NOT NULL,
  ended_wall_at TEXT,
  verdict TEXT CHECK (verdict IN ('pass','fail')),
  score_percent REAL,
  result_json TEXT,
  result_hash TEXT,
  CHECK (official = 0 OR model_approved = 1),
  CHECK ((state = 'running' AND ended_wall_at IS NULL AND verdict IS NULL AND score_percent IS NULL AND result_json IS NULL AND result_hash IS NULL)
      OR (state = 'finished' AND ended_wall_at IS NOT NULL AND verdict IS NOT NULL AND score_percent IS NOT NULL AND result_json IS NOT NULL AND result_hash IS NOT NULL)
      OR (state = 'aborted' AND ended_wall_at IS NOT NULL AND verdict IS NULL AND score_percent IS NULL AND result_json IS NULL AND result_hash IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_training_sessions_trainee ON training_sessions(trainee, started_wall_at, id);
CREATE INDEX IF NOT EXISTS idx_training_sessions_scenario ON training_sessions(scenario_id, started_wall_at, id);
CREATE TABLE IF NOT EXISTS training_events (
  session_id TEXT NOT NULL REFERENCES training_sessions(id),
  seq INTEGER NOT NULL CHECK (seq >= 0),
  event_id TEXT,
  sim_ms INTEGER NOT NULL CHECK (sim_ms >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('action','alarm','tag')),
  payload_json TEXT NOT NULL,
  wall_at TEXT NOT NULL,
  PRIMARY KEY (session_id, seq)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_training_events_event_id
  ON training_events(session_id, event_id) WHERE event_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS training_delete_permits (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  actor TEXT NOT NULL,
  at TEXT NOT NULL
);

-- Training chỉ-thêm (P6.4.6 Q2=A): sự kiện không UPDATE; không thêm
-- sự kiện vào phiên đã đóng; phiên chỉ UPDATE một lần running ->
-- finished/aborted (trigger chặn mọi UPDATE khi OLD đã đóng và chặn
-- đổi định danh/đóng dấu official/model_approved/scenario); DELETE
-- chỉ qua permit một lần cùng transaction với audit (engineer + lý do).
CREATE TRIGGER IF NOT EXISTS trg_training_events_no_update
BEFORE UPDATE ON training_events
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_events là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_events_no_insert_closed
BEFORE INSERT ON training_events
WHEN EXISTS (SELECT 1 FROM training_sessions WHERE id = NEW.session_id AND state != 'running')
BEGIN SELECT RAISE(ABORT, 'STO-E002: không thêm sự kiện vào phiên training đã đóng'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_events_no_delete
BEFORE DELETE ON training_events
WHEN NOT EXISTS (SELECT 1 FROM training_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_events chỉ xóa qua đường engineer + lý do + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_sessions_no_update_closed
BEFORE UPDATE ON training_sessions
WHEN OLD.state != 'running'
BEGIN SELECT RAISE(ABORT, 'STO-E002: phiên training đã đóng là append-only, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_sessions_no_rewrite_identity
BEFORE UPDATE ON training_sessions
WHEN NEW.id IS NOT OLD.id OR NEW.scenario_id IS NOT OLD.scenario_id
  OR NEW.scenario_hash IS NOT OLD.scenario_hash OR NEW.scenario_json IS NOT OLD.scenario_json
  OR NEW.trainee IS NOT OLD.trainee OR NEW.created_by IS NOT OLD.created_by
  OR NEW.created_role IS NOT OLD.created_role
  OR NEW.official IS NOT OLD.official OR NEW.model_approved IS NOT OLD.model_approved
  OR NEW.started_wall_at IS NOT OLD.started_wall_at OR NEW.state = 'running'
BEGIN SELECT RAISE(ABORT, 'STO-E002: không sửa định danh/đóng dấu phiên training, chỉ đóng phiên một lần'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_sessions_no_delete
BEFORE DELETE ON training_sessions
WHEN NOT EXISTS (SELECT 1 FROM training_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_sessions chỉ xóa qua đường engineer + lý do + audit'); END;
`;

const SCHEMA_V12 = `
CREATE TABLE IF NOT EXISTS training_commands (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES training_sessions(id),
  command_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('session.start','timeline.trigger','timeline.defer','timeline.skip','fault.inject','fault.clear','source.set','freeze','unfreeze','message','journal','checkpoint.create','checkpoint.restore')),
  sim_ms INTEGER NOT NULL CHECK (sim_ms >= 0),
  actor TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('engineer','witness','instructor','trainee','system')),
  payload_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  wall_at TEXT NOT NULL,
  UNIQUE (session_id, command_id)
);
CREATE INDEX IF NOT EXISTS idx_training_commands_session ON training_commands(session_id, sim_ms, id);
CREATE TABLE IF NOT EXISTS training_checkpoints (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES training_sessions(id),
  label TEXT NOT NULL,
  sim_ms INTEGER NOT NULL CHECK (sim_ms >= 0),
  snapshot_json TEXT NOT NULL,
  scenario_hash TEXT NOT NULL,
  events_hash TEXT NOT NULL,
  event_count INTEGER NOT NULL CHECK (event_count >= 0),
  live_score_json TEXT NOT NULL,
  checkpoint_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_role TEXT NOT NULL CHECK (created_role IN ('engineer','instructor')),
  wall_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_training_checkpoints_session ON training_checkpoints(session_id, wall_at, id);
CREATE TABLE IF NOT EXISTS training_comments (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES training_sessions(id),
  author TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('engineer','instructor')),
  body TEXT NOT NULL,
  wall_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_training_comments_session ON training_comments(session_id, wall_at, id);
CREATE TABLE IF NOT EXISTS training_debriefs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES training_sessions(id),
  payload_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  html TEXT NOT NULL,
  html_hash TEXT NOT NULL,
  result_hash TEXT NOT NULL,
  events_hash TEXT NOT NULL,
  comments_count INTEGER NOT NULL CHECK (comments_count >= 0),
  generated_by TEXT NOT NULL,
  generated_role TEXT NOT NULL CHECK (generated_role IN ('engineer','instructor')),
  wall_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_training_debriefs_session ON training_debriefs(session_id, wall_at, id);
CREATE TABLE IF NOT EXISTS training_session_origins (
  session_id TEXT PRIMARY KEY REFERENCES training_sessions(id),
  parent_session_id TEXT NOT NULL,
  checkpoint_id TEXT NOT NULL,
  wall_at TEXT NOT NULL
);

-- Instructor/checkpoint/debrief chỉ-thêm (P6.4.7 Q3=A): không UPDATE
-- bất kỳ hàng nào; DELETE chỉ qua permit một lần cùng transaction với
-- audit (engineer + lý do ở tầng service, mẫu v11). Origin không FK
-- tới phiên cha/checkpoint: xóa cha/checkpoint tường minh không xóa
-- vết liên kết của phiên nhánh.
CREATE TRIGGER IF NOT EXISTS trg_training_commands_no_update
BEFORE UPDATE ON training_commands
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_commands là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_commands_no_delete
BEFORE DELETE ON training_commands
WHEN NOT EXISTS (SELECT 1 FROM training_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_commands chỉ xóa qua đường engineer + lý do + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_checkpoints_no_update
BEFORE UPDATE ON training_checkpoints
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_checkpoints là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_checkpoints_no_delete
BEFORE DELETE ON training_checkpoints
WHEN NOT EXISTS (SELECT 1 FROM training_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_checkpoints chỉ xóa qua đường engineer + lý do + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_comments_no_update
BEFORE UPDATE ON training_comments
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_comments là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_comments_no_delete
BEFORE DELETE ON training_comments
WHEN NOT EXISTS (SELECT 1 FROM training_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_comments chỉ xóa qua đường engineer + lý do + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_debriefs_no_update
BEFORE UPDATE ON training_debriefs
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_debriefs là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_debriefs_no_delete
BEFORE DELETE ON training_debriefs
WHEN NOT EXISTS (SELECT 1 FROM training_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_debriefs chỉ xóa qua đường engineer + lý do + audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_origins_no_update
BEFORE UPDATE ON training_session_origins
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_session_origins là chỉ-thêm, không UPDATE được'); END;
CREATE TRIGGER IF NOT EXISTS trg_training_origins_no_delete
BEFORE DELETE ON training_session_origins
WHEN NOT EXISTS (SELECT 1 FROM training_delete_permits WHERE id = 1)
BEGIN SELECT RAISE(ABORT, 'STO-E002: training_session_origins chỉ xóa qua đường engineer + lý do + audit'); END;
`;

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: 'schema-v1-11-tables', sql: SCHEMA_V1 },
  { version: 2, name: 'schema-v2-runs-recordings-traces', sql: SCHEMA_V2 },
  { version: 3, name: 'schema-v3-run-tests-expectations-waivers', sql: SCHEMA_V3 },
  { version: 4, name: 'schema-v4-baseline-definition-gate-git', sql: SCHEMA_V4 },
  { version: 5, name: 'schema-v5-fat-session-snapshot-deviation-punch', sql: SCHEMA_V5 },
  { version: 6, name: 'schema-v6-fat-witness-signatures-lite', sql: SCHEMA_V6 },
  {
    version: 7,
    name: 'schema-v7-mutation-runs-results-classifications',
    sql: SCHEMA_V7,
    foreignKeysOff: true,
  },
  { version: 8, name: 'schema-v8-alarms-history-append-only', sql: SCHEMA_V8 },
  { version: 9, name: 'schema-v9-operator-actions-append-only', sql: SCHEMA_V9 },
  { version: 10, name: 'schema-v10-history-samples-append-only', sql: SCHEMA_V10 },
  { version: 11, name: 'schema-v11-training-sessions-events-append-only', sql: SCHEMA_V11 },
  { version: 12, name: 'schema-v12-training-instructor-checkpoint-debrief', sql: SCHEMA_V12 },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

/** Checksum migration: sha256 của SQL đã chuẩn hóa khoảng trắng đầu/cuối. */
export function migrationChecksum(m: Migration): string {
  return createHash('sha256').update(m.sql.trim(), 'utf8').digest('hex');
}
