// Repo RunStore — @vcs/store (P6.0.2).
// Hàng rào bất biến ở tầng API: repo KHÔNG có update/delete cho
// fat_results/signatures/audit_log/punch_history/baseline đã khóa —
// sửa = insert bản mới `supersedes_id`, đọc hiện hành = bản không bị
// bản nào supersede. Trigger DB (migrations.ts) là hàng rào cuối.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { jobLaneSchema, jobStateSchema, roleSchema, type JobLane, type JobState, type Role } from '@vcs/schemas';
import type { SqlDriver, SqlParam } from './driver.js';
import { StoreError, asStoreError } from './errors.js';

/** Id bản ghi mới (metadata — ngẫu nhiên thật được phép ở store, F12). */
export function newRecordId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

function jsonOrNull(v: unknown): string | null {
  return v === undefined ? null : JSON.stringify(v);
}

function parseJson(text: string | null, context: string): unknown {
  if (text === null) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new StoreError('STO-E004', `${context}: JSON trong DB hỏng, không parse được`);
  }
}

const optStr = z.string().nullable().transform((v) => v ?? undefined);

// --- Jobs -----------------------------------------------------------------------

export interface JobRecord {
  id: string;
  kind: string;
  lane: JobLane;
  state: JobState;
  progress: number;
  params?: unknown;
  result?: unknown;
  logArtifact?: string | undefined;
  resultArtifact?: string | undefined;
  actor?: string | undefined;
  role?: Role | undefined;
  error?: unknown;
  createdAt: string;
  startedAt?: string | undefined;
  endedAt?: string | undefined;
}

const jobRowSchema = z.object({
  id: z.string(),
  kind: z.string(),
  lane: jobLaneSchema,
  state: jobStateSchema,
  progress: z.number(),
  params_json: z.string().nullable(),
  result_json: z.string().nullable(),
  log_artifact: optStr,
  result_artifact: optStr,
  actor: optStr,
  role: z
    .string()
    .nullable()
    .transform((v) => (v === null ? undefined : roleSchema.parse(v))),
  error_json: z.string().nullable(),
  created_at: z.string(),
  started_at: optStr,
  ended_at: optStr,
});

function toJobRecord(row: unknown): JobRecord {
  const r = jobRowSchema.parse(row);
  return {
    id: r.id,
    kind: r.kind,
    lane: r.lane,
    state: r.state,
    progress: r.progress,
    params: parseJson(r.params_json, `job ${r.id} params`),
    result: parseJson(r.result_json, `job ${r.id} result`),
    logArtifact: r.log_artifact,
    resultArtifact: r.result_artifact,
    actor: r.actor,
    role: r.role,
    error: parseJson(r.error_json, `job ${r.id} error`),
    createdAt: r.created_at,
    startedAt: r.started_at,
    endedAt: r.ended_at,
  };
}

// --- Audit ----------------------------------------------------------------------

export interface AuditRecord {
  id: number;
  at: string;
  actor: string;
  role: Role;
  action: string;
  entity: string;
  detail?: unknown;
}

const auditRowSchema = z.object({
  id: z.number(),
  at: z.string(),
  actor: z.string(),
  role: roleSchema,
  action: z.string(),
  entity: z.string(),
  detail_json: z.string().nullable(),
});

// --- Alarm history (P6.4.1 Q2=A, append-only) ------------------------------------

export type AlarmHistoryKind =
  | 'activated' | 'cleared' | 'acknowledged' | 'returned'
  | 'shelved' | 'unshelved' | 'suppressed' | 'unsuppressed';
export type AlarmHistoryState = 'normal' | 'active-unack' | 'active-ack' | 'cleared-unack';

export interface AlarmHistoryRecord {
  id: number;
  alarmId: string;
  kind: AlarmHistoryKind;
  fromState: AlarmHistoryState;
  toState: AlarmHistoryState;
  simMs: number;
  wallAt: string;
  actor?: string | undefined;
  role?: Role | undefined;
  value?: number | boolean | undefined;
  detail?: string | undefined;
}

const alarmHistoryRowSchema = z.object({
  id: z.number(),
  alarm_id: z.string(),
  kind: z.enum(['activated', 'cleared', 'acknowledged', 'returned', 'shelved', 'unshelved', 'suppressed', 'unsuppressed']),
  from_state: z.enum(['normal', 'active-unack', 'active-ack', 'cleared-unack']),
  to_state: z.enum(['normal', 'active-unack', 'active-ack', 'cleared-unack']),
  sim_ms: z.number(),
  wall_at: z.string(),
  actor: optStr,
  role: z.string().nullable().transform((v) => (v === null ? undefined : roleSchema.parse(v))),
  value_json: z.string().nullable(),
  detail: optStr,
});

// --- Operator action log (P6.4.3 Q2=A, append-only) ------------------------------

export type OperatorActionKind =
  | 'tag.write'
  | 'tag.momentary.press'
  | 'tag.momentary.release'
  | 'tag.pulse'
  | 'tag.release.disconnect'
  | 'tag.release.pulse-expired';

export interface OperatorActionRecord {
  id: number;
  actor: string;
  role: Role;
  kind: OperatorActionKind;
  tag: string;
  value: boolean | number | string;
  screenId?: string | undefined;
  simMs: number;
  wallAt: string;
}

const operatorActionRowSchema = z.object({
  id: z.number(),
  actor: z.string(),
  role: roleSchema,
  kind: z.enum([
    'tag.write', 'tag.momentary.press', 'tag.momentary.release',
    'tag.pulse', 'tag.release.disconnect', 'tag.release.pulse-expired',
  ]),
  tag: z.string(),
  value_json: z.string(),
  screen_id: optStr,
  sim_ms: z.number(),
  wall_at: z.string(),
});

// --- History trend (P6.4.4 Q2=A, append-only theo epoch) -------------------------

export type HistoryEpochReason = 'open' | 'reset' | 'restore' | 'time-backwards' | 'replay-end';

export interface HistoryEpochRecord {
  epoch: number;
  reason: HistoryEpochReason;
  startedWallAt: string;
}

const historyEpochRowSchema = z.object({
  epoch: z.number(),
  reason: z.enum(['open', 'reset', 'restore', 'time-backwards', 'replay-end']),
  started_wall_at: z.string(),
});

export interface HistoryPointRecord {
  t: number;
  v: number;
}

export interface HistorySeriesRecord {
  tag: string;
  /** Điểm gần nhất trước fromMs (neo step-fill), không tính totalInRange. */
  anchor?: HistoryPointRecord | undefined;
  points: HistoryPointRecord[];
  totalInRange: number;
  /** True khi points đã bị cắt trần raw (stride/earliest) so totalInRange. */
  rawTruncated?: boolean | undefined;
}

export interface HistoryStatsRecord {
  totalSamples: number;
  latestEpoch: number | null;
  /** Khoảng simMs của epoch mới nhất (null khi chưa có mẫu). */
  minSimMs: number | null;
  maxSimMs: number | null;
}

// --- Append-only entities ---------------------------------------------------------

export type BaselineGateVerdict = 'pass' | 'waived' | 'warn';

export interface BaselineRecord {
  id: string;
  label: string;
  created: string;
  actor?: string | undefined;
  role?: Role | undefined;
  projectHash: string;
  files?: unknown;
  programId?: unknown;
  toolVersions?: unknown;
  notes?: string | undefined;
  locked: boolean;
  signed?: unknown;
  supersedesId?: string | undefined;
  // Cột v4 (P6.3.6 Q1/Q2) — baseline cũ trước v4 undefined (thiếu
  // liên kết gate, không backfill giả).
  definitionHash?: string | undefined;
  gateRunId?: string | undefined;
  gateVerdict?: BaselineGateVerdict | undefined;
  gitCommit?: string | undefined;
  gitDirty?: boolean | undefined;
}

export interface FatSessionRecord {
  id: string;
  procedureId: string;
  procedureVersion?: string | undefined;
  kind: string;
  baselineId?: string | undefined;
  state: string;
  started?: string | undefined;
  ended?: string | undefined;
  participants?: unknown;
  // Cột v5 (P6.3.7 Q2) — phiên cũ trước v5 undefined.
  procedureHash?: string | undefined;
  snapshotArtifact?: string | undefined;
  definitionHash?: string | undefined;
  parentSessionId?: string | undefined;
  createdBy?: string | undefined;
}

export interface FatDeviationRecord {
  id: string;
  sessionId: string;
  stepId: string;
  resultId: string;
  reason: string;
  createdBy: string;
  createdRole: Role;
  created: string;
  decision?: 'approved' | 'rejected' | undefined;
  decidedBy?: string | undefined;
  decidedRole?: Role | undefined;
  decidedAt?: string | undefined;
  decisionReason?: string | undefined;
}

export interface FatResultRecord {
  id: string;
  sessionId: string;
  stepId: string;
  status: string;
  byName: string;
  byRole: Role;
  at: string;
  runId?: string | undefined;
  comment?: string | undefined;
  evidence?: unknown;
  supersedesId?: string | undefined;
  // Cột v5: giá trị đo measure + xác nhận chứng kiến.
  value?: unknown;
  witness?: unknown;
}

export interface SignatureRecord {
  id: string;
  sessionId: string;
  name: string;
  role: Role;
  company?: string | undefined;
  at: string;
  statement: string;
  hash: string;
  supersedesId?: string | undefined;
  // Cột v6 (P6.3.8 Q3): content hash ký lite + phiên bản tuyên bố;
  // chữ ký cũ trước v6 undefined, không backfill giả.
  contentHash?: string | undefined;
  statementVersion?: number | undefined;
}

export interface FatWitnessConfirmationRecord {
  id: string;
  sessionId: string;
  stepId: string;
  resultId: string;
  decision: 'confirmed' | 'withdrawn';
  reason?: string | undefined;
  comment?: string | undefined;
  byName: string;
  byRole: Role;
  at: string;
  supersedesId?: string | undefined;
}

export interface PunchItemRecord {
  id: string;
  title: string;
  severity: string;
  status: string;
  source?: unknown;
  assignee?: string | undefined;
  due?: string | undefined;
  created: string;
  closed?: string | undefined;
  // Cột v5 (P6.3.7 Q3).
  description?: string | undefined;
  evidence?: unknown;
  waiver?: unknown;
}

export interface PunchHistoryRecord {
  id: number;
  punchId: string;
  at: string;
  actor: string;
  role: Role;
  action: string;
  detail?: unknown;
}

export interface ArtifactRecord {
  id: string;
  kind: string;
  mime: string;
  size: number;
  created: string;
  meta?: unknown;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}


// --- Runs / recordings / run_traces (migration v2, P6.2.1 Q1) -------------------
// Recording giữ vô hạn tới khi xóa tường minh (deleteRecording); artifact
// file không tự xóa theo hàng DB — gcDryRun liệt kê orphan cho vận hành.

export type RunKind = 'record' | 'test' | 'replay' | 'equivalence' | 'calibration' | 'training' | 'mutation';

export type RunSource = 'live' | 'imported' | 'cli';
export type GateVerdict = 'pass' | 'warn' | 'fail' | 'waived';
export type RunTestStatus = 'PASS' | 'FAIL' | 'ERROR' | 'SKIP' | 'UNBOUND' | 'NOT_RUN';

export interface RunRecord {
  id: string;
  kind: RunKind;
  baselineId?: string | undefined;
  controllerMode?: string | undefined;
  seed?: number | undefined;
  started?: string | undefined;
  ended?: string | undefined;
  status: string;
  summary?: unknown;
  resultsHash?: string | undefined;
  // Cột v3 (P6.3.5 Q1) — nullable, run v2 cũ đọc được với undefined.
  actor?: string | undefined;
  role?: Role | undefined;
  projectHash?: string | undefined;
  gitCommit?: string | undefined;
  gitDirty?: boolean | undefined;
  setIds?: string[] | undefined;
  selection?: unknown;
  gateVerdict?: GateVerdict | undefined;
  gateDetail?: unknown;
  resultsArtifact?: string | undefined;
  source?: RunSource | undefined;
}

export interface RunTestRecord {
  runId: string;
  testId: string;
  suite?: string | undefined;
  file?: string | undefined;
  status: RunTestStatus;
  simMs?: number | undefined;
  wallMs?: number | undefined;
  hash?: string | undefined;
  generated?: unknown;
  requirement?: unknown;
  detail?: unknown;
}

export interface RunExpectationRecord {
  runId: string;
  testId: string;
  idx: number;
  status: string;
  kind?: string | undefined;
  expr?: string | undefined;
  message?: string | undefined;
  armedMs?: number | undefined;
  deadlineMs?: number | undefined;
  resolvedMs?: number | undefined;
  timeToMs?: number | undefined;
  ceCell?: unknown;
  requirement?: unknown;
  observed?: unknown;
}

export type WaiverScopeKind = 'coverage' | 'set' | 'test';

export interface GateWaiverRecord {
  id: string;
  scopeKind: WaiverScopeKind;
  scopeKey: string;
  reason: string;
  actor: string;
  role: Role;
  created: string;
  expires: string;
  revokedAt?: string | undefined;
  revokedBy?: string | undefined;
  revokeReason?: string | undefined;
}

export interface ListRunsOptions {
  kind?: RunKind | undefined;
  status?: string | undefined;
  source?: RunSource | undefined;
  controllerMode?: string | undefined;
  baselineId?: string | undefined;
  setId?: string | undefined;
  actor?: string | undefined;
  /** ISO — started >= from / started <= to. */
  from?: string | undefined;
  to?: string | undefined;
  /** Cursor: chỉ run đứng sau (started, id) này theo thứ tự giảm dần. */
  beforeStarted?: string | undefined;
  beforeId?: string | undefined;
  limit?: number;
  offset?: number;
}

export interface RecordingRecord {
  id: string;
  runId?: string | undefined;
  kind: string;
  artifactId?: string | undefined;
  label?: string | undefined;
  projectHash: string;
  seed: number;
  stepMs: number;
  startStep: number;
  endStep?: number | undefined;
  totalSteps?: number | undefined;
  eventCount: number;
  traceHash?: string | undefined;
  deterministic: boolean;
  created: string;
  ended?: string | undefined;
  meta?: unknown;
}

export interface RunTraceRecord {
  runId: string;
  testId: string;
  artifactId: string;
  kind: string;
  created: string;
  meta?: unknown;
}

// --- Mutation (migration v7, P6.3.12 Q2=A) -----------------------------------
// mutation_results ghi khi run đang chạy, đóng run là bất biến;
// mutation_classifications chỉ-thêm, sửa = supersedes bản mới.

export type MutationOperator =
  | 'M-NEG' | 'M-ANDOR' | 'M-DEL' | 'M-CONST' | 'M-EDGE' | 'M-NC' | 'M-ORD';
export type MutationResultStatus = 'killed' | 'alive' | 'invalid' | 'error';
export type MutationClassificationKind =
  | 'equivalent' | 'missing-test' | 'missing-binding' | 'accepted-risk';

export interface MutationResultRecord {
  runId: string;
  mutantId: string;
  operator: MutationOperator;
  file: string;
  line: number;
  col: number;
  description: string;
  spliceOffset: number;
  spliceLength: number;
  original: string;
  replacement: string;
  status: MutationResultStatus;
  exitCode?: number | undefined;
  failedTests?: number | undefined;
  wallMs?: number | undefined;
  reason?: string | undefined;
}

export interface MutationClassificationRecord {
  id: string;
  runId: string;
  mutantId: string;
  kind: MutationClassificationKind;
  reason: string;
  actor: string;
  role: Role;
  at: string;
  supersedesId?: string | undefined;
}


// --- Training (migration v11, P6.4.6 Q2=A) -----------------------------------
// Phiên + sự kiện chỉ-thêm: repo không có update ngoài đóng phiên một
// lần (finish/abort), không delete ngoài permit engineer + lý do +
// audit. scenario_json là snapshot định nghĩa lúc tạo phiên để replay
// chấm lại đúng bản đã dùng dù file YAML sau đó đổi.

export type TrainingSessionState = 'running' | 'finished' | 'aborted';

export interface TrainingSessionRecord {
  id: string;
  scenarioId: string;
  scenarioHash: string;
  scenario: unknown;
  trainee: string;
  createdBy: string;
  createdRole: Role;
  state: TrainingSessionState;
  official: boolean;
  modelApproved: boolean;
  startedWallAt: string;
  endedWallAt?: string | undefined;
  verdict?: 'pass' | 'fail' | undefined;
  scorePercent?: number | undefined;
  result?: unknown;
  resultHash?: string | undefined;
}

export interface TrainingEventRecord {
  sessionId: string;
  seq: number;
  eventId?: string | undefined;
  simMs: number;
  kind: 'action' | 'alarm' | 'tag';
  payload: unknown;
  wallAt: string;
}

const trainingSessionRowSchema = z.object({
  id: z.string(),
  scenario_id: z.string(),
  scenario_hash: z.string(),
  scenario_json: z.string(),
  trainee: z.string(),
  created_by: z.string(),
  created_role: roleSchema,
  state: z.enum(['running', 'finished', 'aborted']),
  official: z.number(),
  model_approved: z.number(),
  started_wall_at: z.string(),
  ended_wall_at: z.string().nullable(),
  verdict: z.enum(['pass', 'fail']).nullable(),
  score_percent: z.number().nullable(),
  result_json: z.string().nullable(),
  result_hash: z.string().nullable(),
});

function toTrainingSession(row: unknown): TrainingSessionRecord {
  const r = trainingSessionRowSchema.parse(row);
  return {
    id: r.id,
    scenarioId: r.scenario_id,
    scenarioHash: r.scenario_hash,
    scenario: parseJson(r.scenario_json, `training_sessions ${r.id} scenario`),
    trainee: r.trainee,
    createdBy: r.created_by,
    createdRole: r.created_role,
    state: r.state,
    official: r.official === 1,
    modelApproved: r.model_approved === 1,
    startedWallAt: r.started_wall_at,
    endedWallAt: r.ended_wall_at ?? undefined,
    verdict: r.verdict ?? undefined,
    scorePercent: r.score_percent ?? undefined,
    result: parseJson(r.result_json, `training_sessions ${r.id} result`),
    resultHash: r.result_hash ?? undefined,
  };
}

export interface TrainingEventAppendInput {
  sessionId: string;
  eventId?: string | undefined;
  simMs: number;
  kind: 'action' | 'alarm' | 'tag';
  payload: unknown;
  wallAt?: string | undefined;
}


// --- Training instructor/checkpoint/debrief (migration v12, P6.4.7) --------
// Lệnh instructor/hệ thống + checkpoint + nhận xét + debrief + origin
// nhánh: append-only tuyệt đối (trigger v12), xóa chỉ qua permit
// engineer + lý do + audit. role 'system' cho lệnh hệ thống tự nối
// (session.start/journal) — không phải vai người dùng đăng nhập.
export type TrainingCommandKind =
  | 'session.start' | 'timeline.trigger' | 'timeline.defer' | 'timeline.skip'
  | 'fault.inject' | 'fault.clear' | 'source.set' | 'freeze' | 'unfreeze'
  | 'message' | 'journal' | 'checkpoint.create' | 'checkpoint.restore';

export interface TrainingCommandRecord {
  id: string;
  sessionId: string;
  commandId: string;
  kind: TrainingCommandKind;
  simMs: number;
  actor: string;
  role: Role | 'system';
  payload: unknown;
  payloadHash: string;
  wallAt: string;
}

export interface TrainingCheckpointRecord {
  id: string;
  sessionId: string;
  label: string;
  simMs: number;
  snapshot: unknown;
  scenarioHash: string;
  eventsHash: string;
  eventCount: number;
  liveScore: unknown;
  checkpointHash: string;
  createdBy: string;
  createdRole: Role;
  wallAt: string;
}

export interface TrainingCommentRecord {
  id: string;
  sessionId: string;
  author: string;
  role: Role;
  body: string;
  wallAt: string;
}

export interface TrainingDebriefRecord {
  id: string;
  sessionId: string;
  payload: unknown;
  payloadHash: string;
  html: string;
  htmlHash: string;
  resultHash: string;
  eventsHash: string;
  commentsCount: number;
  generatedBy: string;
  generatedRole: Role;
  wallAt: string;
}

export interface TrainingSessionOriginRecord {
  sessionId: string;
  parentSessionId: string;
  checkpointId: string;
  wallAt: string;
}

function toTrainingCommand(row: Record<string, unknown>): TrainingCommandRecord {
  return {
    id: String(row['id']),
    sessionId: String(row['session_id']),
    commandId: String(row['command_id']),
    kind: row['kind'] as TrainingCommandKind,
    simMs: Number(row['sim_ms']),
    actor: String(row['actor']),
    role: row['role'] as Role | 'system',
    payload: parseJson((row['payload_json'] as string | null) ?? null, `training_commands ${String(row['id'])} payload`),
    payloadHash: String(row['payload_hash']),
    wallAt: String(row['wall_at']),
  };
}

function toTrainingCheckpoint(row: Record<string, unknown>): TrainingCheckpointRecord {
  return {
    id: String(row['id']),
    sessionId: String(row['session_id']),
    label: String(row['label']),
    simMs: Number(row['sim_ms']),
    snapshot: parseJson((row['snapshot_json'] as string | null) ?? null, `training_checkpoints ${String(row['id'])} snapshot`),
    scenarioHash: String(row['scenario_hash']),
    eventsHash: String(row['events_hash']),
    eventCount: Number(row['event_count']),
    liveScore: parseJson((row['live_score_json'] as string | null) ?? null, `training_checkpoints ${String(row['id'])} liveScore`),
    checkpointHash: String(row['checkpoint_hash']),
    createdBy: String(row['created_by']),
    createdRole: row['created_role'] as Role,
    wallAt: String(row['wall_at']),
  };
}

function toTrainingDebrief(row: Record<string, unknown>): TrainingDebriefRecord {
  return {
    id: String(row['id']),
    sessionId: String(row['session_id']),
    payload: parseJson((row['payload_json'] as string | null) ?? null, `training_debriefs ${String(row['id'])} payload`),
    payloadHash: String(row['payload_hash']),
    html: String(row['html']),
    htmlHash: String(row['html_hash']),
    resultHash: String(row['result_hash']),
    eventsHash: String(row['events_hash']),
    commentsCount: Number(row['comments_count']),
    generatedBy: String(row['generated_by']),
    generatedRole: row['generated_role'] as Role,
    wallAt: String(row['wall_at']),
  };
}

export class StoreRepo {
  readonly #driver: SqlDriver;
  readonly #now: () => Date;

  constructor(driver: SqlDriver, now: () => Date = () => new Date()) {
    this.#driver = driver;
    this.#now = now;
  }

  #iso(): string {
    return this.#now().toISOString();
  }

  /** Giao dịch nguyên tử cho service (kết quả+punch+audit cùng lúc). */
  transaction<T>(fn: () => T): T {
    return this.#driver.transaction(fn);
  }

  #run(context: string, sql: string, ...params: SqlParam[]): void {
    try {
      this.#driver.prepare(sql).run(...params);
    } catch (err) {
      throw asStoreError(err, context);
    }
  }

  // projects_meta
  getMeta(key: string): string | undefined {
    const row = this.#driver.prepare('SELECT value FROM projects_meta WHERE key=?').get(key) as
      | { value: string }
      | undefined;
    return row?.value;
  }

  setMeta(key: string, value: string): void {
    this.#run(
      `ghi projects_meta '${key}'`,
      'INSERT INTO projects_meta(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at',
      key,
      value,
      this.#iso(),
    );
  }

  // artifacts (hàng DB; file do ArtifactStore quản)
  upsertArtifactRow(rec: ArtifactRecord): void {
    this.#run(
      `ghi hàng artifact ${rec.id}`,
      'INSERT INTO artifacts(id,kind,mime,size,created,meta_json) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
      rec.id,
      rec.kind,
      rec.mime,
      rec.size,
      rec.created,
      jsonOrNull(rec.meta),
    );
  }

  getArtifact(id: string): ArtifactRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM artifacts WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (row === undefined) return undefined;
    return {
      id: String(row['id']),
      kind: String(row['kind']),
      mime: String(row['mime']),
      size: Number(row['size']),
      created: String(row['created']),
      meta: parseJson((row['meta_json'] as string | null) ?? null, `artifact ${id} meta`),
    };
  }

  listArtifacts(): ArtifactRecord[] {
    const rows = this.#driver.prepare('SELECT id FROM artifacts ORDER BY created, id').all() as Array<{
      id: string;
    }>;
    return rows
      .map((r) => this.getArtifact(r.id))
      .filter((r): r is ArtifactRecord => r !== undefined);
  }

  // jobs
  insertJob(rec: JobRecord): void {
    this.#run(
      `tạo job ${rec.id}`,
      `INSERT INTO jobs(id,kind,lane,state,progress,params_json,result_json,log_artifact,result_artifact,actor,role,error_json,created_at,started_at,ended_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.kind,
      rec.lane,
      rec.state,
      rec.progress,
      jsonOrNull(rec.params),
      jsonOrNull(rec.result),
      rec.logArtifact ?? null,
      rec.resultArtifact ?? null,
      rec.actor ?? null,
      rec.role ?? null,
      jsonOrNull(rec.error),
      rec.createdAt,
      rec.startedAt ?? null,
      rec.endedAt ?? null,
    );
  }

  updateJob(id: string, patch: Partial<Omit<JobRecord, 'id' | 'createdAt'>>): void {
    const cols: Array<[string, SqlParam]> = [];
    const push = (col: string, v: SqlParam | undefined): void => {
      if (v !== undefined) cols.push([col, v]);
    };
    push('kind', patch.kind);
    push('lane', patch.lane);
    push('state', patch.state);
    push('progress', patch.progress);
    if (patch.params !== undefined) push('params_json', jsonOrNull(patch.params));
    if (patch.result !== undefined) push('result_json', jsonOrNull(patch.result));
    push('log_artifact', patch.logArtifact);
    push('result_artifact', patch.resultArtifact);
    push('actor', patch.actor);
    push('role', patch.role);
    if (patch.error !== undefined) push('error_json', jsonOrNull(patch.error));
    push('started_at', patch.startedAt);
    push('ended_at', patch.endedAt);
    if (cols.length === 0) return;
    this.#run(
      `cập nhật job ${id}`,
      `UPDATE jobs SET ${cols.map(([c]) => `${c}=?`).join(', ')} WHERE id=?`,
      ...cols.map(([, v]) => v),
      id,
    );
  }

  getJob(id: string): JobRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM jobs WHERE id=?').get(id);
    return row === undefined ? undefined : toJobRecord(row);
  }

  listJobs(opts: { limit: number; offset: number; state?: JobState | undefined; kind?: string | undefined }): Page<JobRecord> {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (opts.state !== undefined) {
      where.push('state=?');
      params.push(opts.state);
    }
    if (opts.kind !== undefined) {
      where.push('kind=?');
      params.push(opts.kind);
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = (
      this.#driver.prepare(`SELECT COUNT(*) AS n FROM jobs ${clause}`).get(...params) as { n: number }
    ).n;
    const rows = this.#driver
      .prepare(`SELECT * FROM jobs ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, opts.offset);
    return { items: rows.map(toJobRecord), total, limit: opts.limit, offset: opts.offset };
  }

  /**
   * Restart: job queued/running/cancelling của tiến trình trước bị ngắt
   * → error JOB-E002, KHÔNG chạy lại im lặng. Trả danh sách id đã đánh dấu.
   */
  markInterruptedJobs(error: unknown): string[] {
    const rows = this.#driver
      .prepare("SELECT id FROM jobs WHERE state IN ('queued','running','cancelling') ORDER BY created_at")
      .all() as Array<{ id: string }>;
    const endedAt = this.#iso();
    for (const { id } of rows) {
      this.updateJob(id, { state: 'error', error, endedAt });
    }
    return rows.map((r) => r.id);
  }

  // audit (append-only: chỉ append + đọc)
  appendAudit(input: {
    actor: string;
    role: Role;
    action: string;
    entity: string;
    detail?: unknown;
    at?: string | undefined;
  }): AuditRecord {
    const at = input.at ?? this.#iso();
    let id = 0;
    try {
      const r = this.#driver
        .prepare('INSERT INTO audit_log(at,actor,role,action,entity,detail_json) VALUES (?,?,?,?,?,?)')
        .run(at, input.actor, input.role, input.action, input.entity, jsonOrNull(input.detail));
      id = r.lastInsertRowid;
    } catch (err) {
      throw asStoreError(err, `ghi audit '${input.action}' trên '${input.entity}'`);
    }
    return { id, at, actor: input.actor, role: input.role, action: input.action, entity: input.entity, detail: input.detail };
  }

  listAudit(opts: {
    limit: number;
    offset: number;
    action?: string | undefined;
    entity?: string | undefined;
    actor?: string | undefined;
    /** ISO — at >= from / at <= to (P6.3.6 lọc audit). */
    from?: string | undefined;
    to?: string | undefined;
  }): Page<AuditRecord> {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (opts.action !== undefined) {
      where.push('action=?');
      params.push(opts.action);
    }
    if (opts.entity !== undefined) {
      where.push('entity=?');
      params.push(opts.entity);
    }
    if (opts.actor !== undefined) {
      where.push('actor=?');
      params.push(opts.actor);
    }
    if (opts.from !== undefined) {
      where.push('at>=?');
      params.push(opts.from);
    }
    if (opts.to !== undefined) {
      where.push('at<=?');
      params.push(opts.to);
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = (
      this.#driver.prepare(`SELECT COUNT(*) AS n FROM audit_log ${clause}`).get(...params) as {
        n: number;
      }
    ).n;
    const rows = this.#driver
      .prepare(`SELECT * FROM audit_log ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, opts.offset);
    const items = rows.map((row) => {
      const r = auditRowSchema.parse(row);
      return {
        id: r.id,
        at: r.at,
        actor: r.actor,
        role: r.role,
        action: r.action,
        entity: r.entity,
        detail: parseJson(r.detail_json, `audit ${String(r.id)} detail`),
      };
    });
    return { items, total, limit: opts.limit, offset: opts.offset };
  }

  // alarms_history (append-only: chỉ append + đọc, trigger v8 chặn sửa/xóa)
  appendAlarmHistory(input: {
    alarmId: string;
    kind: AlarmHistoryKind;
    fromState: AlarmHistoryState;
    toState: AlarmHistoryState;
    simMs: number;
    wallAt?: string | undefined;
    actor?: string | undefined;
    role?: Role | undefined;
    value?: number | boolean | undefined;
    detail?: string | undefined;
  }): AlarmHistoryRecord {
    const wallAt = input.wallAt ?? this.#iso();
    let id = 0;
    try {
      const r = this.#driver
        .prepare(
          'INSERT INTO alarms_history(alarm_id,kind,from_state,to_state,sim_ms,wall_at,actor,role,value_json,detail) VALUES (?,?,?,?,?,?,?,?,?,?)',
        )
        .run(
          input.alarmId, input.kind, input.fromState, input.toState, input.simMs,
          wallAt, input.actor ?? null, input.role ?? null,
          input.value === undefined ? null : JSON.stringify(input.value),
          input.detail ?? null,
        );
      id = r.lastInsertRowid;
    } catch (err) {
      throw asStoreError(err, `ghi lịch sử alarm '${input.alarmId}' (${input.kind})`);
    }
    return {
      id,
      alarmId: input.alarmId,
      kind: input.kind,
      fromState: input.fromState,
      toState: input.toState,
      simMs: input.simMs,
      wallAt,
      actor: input.actor,
      role: input.role,
      ...(input.value !== undefined ? { value: input.value } : {}),
      detail: input.detail,
    };
  }

  listAlarmHistory(opts: {
    limit: number;
    offset: number;
    alarmId?: string | undefined;
    kind?: AlarmHistoryKind | undefined;
    simFromMs?: number | undefined;
    simToMs?: number | undefined;
  }): Page<AlarmHistoryRecord> {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (opts.alarmId !== undefined) { where.push('alarm_id=?'); params.push(opts.alarmId); }
    if (opts.kind !== undefined) { where.push('kind=?'); params.push(opts.kind); }
    if (opts.simFromMs !== undefined) { where.push('sim_ms>=?'); params.push(opts.simFromMs); }
    if (opts.simToMs !== undefined) { where.push('sim_ms<=?'); params.push(opts.simToMs); }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = (
      this.#driver.prepare(`SELECT COUNT(*) AS n FROM alarms_history ${clause}`).get(...params) as { n: number }
    ).n;
    const rows = this.#driver
      .prepare(`SELECT * FROM alarms_history ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, opts.offset);
    const items = rows.map((row) => {
      const r = alarmHistoryRowSchema.parse(row);
      const value = parseJson(r.value_json, `alarms_history ${String(r.id)} value`);
      return {
        id: r.id,
        alarmId: r.alarm_id,
        kind: r.kind,
        fromState: r.from_state,
        toState: r.to_state,
        simMs: r.sim_ms,
        wallAt: r.wall_at,
        actor: r.actor,
        role: r.role,
        ...(typeof value === 'number' || typeof value === 'boolean' ? { value } : {}),
        detail: r.detail,
      };
    });
    return { items, total, limit: opts.limit, offset: opts.offset };
  }

  // operator_actions (append-only: append + đọc; xóa tường minh qua
  // permit một lần + audit cùng transaction, trigger v9 là hàng rào cuối)
  appendOperatorAction(input: {
    actor: string;
    role: Role;
    kind: OperatorActionKind;
    tag: string;
    value: boolean | number | string;
    screenId?: string | undefined;
    simMs: number;
    wallAt?: string | undefined;
  }): OperatorActionRecord {
    const wallAt = input.wallAt ?? this.#iso();
    let id = 0;
    try {
      const r = this.#driver
        .prepare(
          'INSERT INTO operator_actions(actor,role,kind,tag,value_json,screen_id,sim_ms,wall_at) VALUES (?,?,?,?,?,?,?,?)',
        )
        .run(
          input.actor, input.role, input.kind, input.tag,
          JSON.stringify(input.value), input.screenId ?? null, input.simMs, wallAt,
        );
      id = r.lastInsertRowid;
    } catch (err) {
      throw asStoreError(err, `ghi operator log '${input.kind}' tag '${input.tag}'`);
    }
    return {
      id, actor: input.actor, role: input.role, kind: input.kind, tag: input.tag,
      value: input.value, screenId: input.screenId, simMs: input.simMs, wallAt,
    };
  }

  listOperatorActions(opts: {
    limit: number;
    offset: number;
    actor?: string | undefined;
    role?: Role | undefined;
    kind?: OperatorActionKind | undefined;
    tag?: string | undefined;
    simFromMs?: number | undefined;
    simToMs?: number | undefined;
  }): Page<OperatorActionRecord> {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (opts.actor !== undefined) { where.push('actor=?'); params.push(opts.actor); }
    if (opts.role !== undefined) { where.push('role=?'); params.push(opts.role); }
    if (opts.kind !== undefined) { where.push('kind=?'); params.push(opts.kind); }
    if (opts.tag !== undefined) { where.push('tag=?'); params.push(opts.tag); }
    if (opts.simFromMs !== undefined) { where.push('sim_ms>=?'); params.push(opts.simFromMs); }
    if (opts.simToMs !== undefined) { where.push('sim_ms<=?'); params.push(opts.simToMs); }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = (
      this.#driver.prepare(`SELECT COUNT(*) AS n FROM operator_actions ${clause}`).get(...params) as {
        n: number;
      }
    ).n;
    const rows = this.#driver
      .prepare(`SELECT * FROM operator_actions ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, opts.offset);
    const items = rows.map((row) => {
      const r = operatorActionRowSchema.parse(row);
      const value = parseJson(r.value_json, `operator_actions ${String(r.id)} value`);
      if (typeof value !== 'boolean' && typeof value !== 'number' && typeof value !== 'string') {
        throw new StoreError('STO-E004', `operator_actions ${String(r.id)}: value không phải bool/number/string`);
      }
      return {
        id: r.id, actor: r.actor, role: r.role, kind: r.kind, tag: r.tag,
        value, screenId: r.screen_id, simMs: r.sim_ms, wallAt: r.wall_at,
      };
    });
    return { items, total, limit: opts.limit, offset: opts.offset };
  }

  /**
   * Xóa tường minh operator log tới mốc (id < beforeId hoặc
   * wall_at < beforeWallAt): permit + audit + xóa + tiêu hủy permit
   * trong một transaction. Trả số hàng đã xóa. Không mốc nào →
   * STO-E002, không xóa gì (giữ vô hạn là mặc định Q2=A).
   */
  deleteOperatorActions(input: {
    actor: string;
    role: Role;
    reason: string;
    beforeId?: number | undefined;
    beforeWallAt?: string | undefined;
  }): number {
    if (input.beforeId === undefined && input.beforeWallAt === undefined) {
      throw new StoreError('STO-E002', 'xóa operator log cần mốc beforeId hoặc beforeWallAt tường minh');
    }
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (input.beforeId !== undefined) { where.push('id<?'); params.push(input.beforeId); }
    if (input.beforeWallAt !== undefined) { where.push('wall_at<?'); params.push(input.beforeWallAt); }
    const clause = where.join(' AND ');
    let deleted = 0;
    this.#driver.transaction(() => {
      const count = (
        this.#driver.prepare(`SELECT COUNT(*) AS n FROM operator_actions WHERE ${clause}`).get(...params) as {
          n: number;
        }
      ).n;
      deleted = count;
      this.#run(
        'permit xóa operator log',
        'INSERT INTO operator_delete_permits(id,actor,at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET actor=excluded.actor, at=excluded.at',
        input.actor,
        this.#iso(),
      );
      this.appendAudit({
        actor: input.actor,
        role: input.role,
        action: 'hmi.operator_log.deleted',
        entity: 'operator_actions',
        detail: {
          deleted: count,
          reason: input.reason,
          beforeId: input.beforeId ?? null,
          beforeWallAt: input.beforeWallAt ?? null,
        },
      });
      this.#run('xóa operator log', `DELETE FROM operator_actions WHERE ${clause}`, ...params);
      this.#run('tiêu hủy permit xóa operator log', 'DELETE FROM operator_delete_permits WHERE id=1');
    });
    return deleted;
  }

  // history_samples (P6.4.4 Q2=A: lịch sử trend sim time theo epoch,
  // chỉ-thêm; xóa tường minh qua permit + audit, retention không tự chạy)
  /** Mở epoch mới (max+1): open/reset/restore/time-backwards/replay-end. */
  openHistoryEpoch(reason: HistoryEpochReason, wallAt?: string): number {
    let epoch = 0;
    this.#driver.transaction(() => {
      const row = this.#driver
        .prepare('SELECT COALESCE(MAX(epoch),0) AS m FROM history_epochs')
        .get() as { m: number };
      epoch = row.m + 1;
      this.#run(
        'mở epoch lịch sử trend',
        'INSERT INTO history_epochs(epoch,reason,started_wall_at) VALUES (?,?,?)',
        epoch,
        reason,
        wallAt ?? this.#iso(),
      );
    });
    return epoch;
  }

  latestHistoryEpoch(): number | null {
    const row = this.#driver.prepare('SELECT MAX(epoch) AS m FROM history_epochs').get() as {
      m: number | null;
    };
    return row.m;
  }

  listHistoryEpochs(): HistoryEpochRecord[] {
    const rows = this.#driver
      .prepare('SELECT epoch,reason,started_wall_at FROM history_epochs ORDER BY epoch')
      .all();
    return rows.map((row) => {
      const r = historyEpochRowSchema.parse(row);
      return { epoch: r.epoch, reason: r.reason, startedWallAt: r.started_wall_at };
    });
  }

  /**
   * Ghi batch mẫu một mốc sim (một transaction). INSERT thường:
   * trùng (epoch,tag,sim_ms) là lỗi ồn ào STO-*, không ghi đè mẫu cũ.
   */
  appendHistorySamples(input: {
    epoch: number;
    simMs: number;
    samples: readonly { tag: string; value: number }[];
    wallAt?: string | undefined;
  }): number {
    if (input.samples.length === 0) return 0;
    // Giá trị không hữu hạn không vào lịch sử (gate P6.4.4: Infinity
    // lưu được ở SQLite REAL rồi JSON hóa thành null — đường cong
    // hỏng im lặng; NaN thành NULL lỗi khó hiểu).
    for (const sample of input.samples) {
      if (!Number.isFinite(sample.value)) {
        throw new StoreError(
          'STO-E002',
          `ghi mẫu lịch sử tag '${sample.tag}' epoch ${String(input.epoch)} sim ${String(input.simMs)}: giá trị không hữu hạn (${String(sample.value)}) bị từ chối`,
        );
      }
    }
    const wallAt = input.wallAt ?? this.#iso();
    this.#driver.transaction(() => {
      const stmt = this.#driver.prepare(
        'INSERT INTO history_samples(epoch,tag,sim_ms,value,wall_at) VALUES (?,?,?,?,?)',
      );
      for (const sample of input.samples) {
        try {
          stmt.run(input.epoch, sample.tag, input.simMs, sample.value, wallAt);
        } catch (err) {
          throw asStoreError(
            err,
            `ghi mẫu lịch sử tag '${sample.tag}' epoch ${String(input.epoch)} sim ${String(input.simMs)}`,
          );
        }
      }
    });
    return input.samples.length;
  }

  /**
   * Truy vấn điểm thô từng tag trong [fromMs,toMs] của một epoch,
   * kèm điểm neo gần nhất trước fromMs (step-fill mép cửa sổ, không
   * tính vào totalInRange). Downsample ở tầng server (@vcs/kernel).
   */
  queryHistory(input: {
    epoch: number;
    tags: readonly string[];
    fromMs: number;
    toMs: number;
    /**
     * Trần điểm thô nạp vào bộ nhớ mỗi tag (gate P6.4.4: cửa sổ 24 h
     * @100 ms × 8 tag nạp toàn bộ trước downsample là hàng triệu
     * hàng). 'stride' lấy đều mỗi N điểm + điểm cuối (trước LTTB/
     * min-max); 'earliest' lấy N điểm đầu (CSV trần hàng, chính xác
     * trong phần giữ). totalInRange vẫn là số thật, rawTruncated lộ rõ.
     */
    rawLimit?: { kind: 'stride' | 'earliest'; max: number } | undefined;
  }): HistorySeriesRecord[] {
    return input.tags.map((tag) => {
      const anchorRow = this.#driver
        .prepare(
          'SELECT sim_ms,value FROM history_samples WHERE epoch=? AND tag=? AND sim_ms<? ORDER BY sim_ms DESC LIMIT 1',
        )
        .get(input.epoch, tag, input.fromMs) as { sim_ms: number; value: number } | undefined;
      const total = (
        this.#driver
          .prepare(
            'SELECT COUNT(*) AS n FROM history_samples WHERE epoch=? AND tag=? AND sim_ms>=? AND sim_ms<=?',
          )
          .get(input.epoch, tag, input.fromMs, input.toMs) as { n: number }
      ).n;
      let rows: Array<{ sim_ms: number; value: number }>;
      const limit = input.rawLimit;
      if (limit === undefined || total <= limit.max) {
        rows = this.#driver
          .prepare(
            'SELECT sim_ms,value FROM history_samples WHERE epoch=? AND tag=? AND sim_ms>=? AND sim_ms<=? ORDER BY sim_ms',
          )
          .all(input.epoch, tag, input.fromMs, input.toMs) as Array<{
          sim_ms: number;
          value: number;
        }>;
      } else if (limit.kind === 'earliest') {
        rows = this.#driver
          .prepare(
            'SELECT sim_ms,value FROM history_samples WHERE epoch=? AND tag=? AND sim_ms>=? AND sim_ms<=? ORDER BY sim_ms LIMIT ?',
          )
          .all(input.epoch, tag, input.fromMs, input.toMs, limit.max) as Array<{
          sim_ms: number;
          value: number;
        }>;
      } else {
        const stride = Math.ceil(total / limit.max);
        rows = this.#driver
          .prepare(
            `SELECT sim_ms,value FROM (
               SELECT sim_ms,value,ROW_NUMBER() OVER (ORDER BY sim_ms) AS rn
               FROM history_samples
               WHERE epoch=? AND tag=? AND sim_ms>=? AND sim_ms<=?
             ) WHERE (rn - 1) % ? = 0 OR rn = ? ORDER BY sim_ms`,
          )
          .all(input.epoch, tag, input.fromMs, input.toMs, stride, total) as Array<{
          sim_ms: number;
          value: number;
        }>;
      }
      return {
        tag,
        ...(anchorRow !== undefined
          ? { anchor: { t: anchorRow.sim_ms, v: anchorRow.value } }
          : {}),
        points: rows.map((r) => ({ t: r.sim_ms, v: r.value })),
        totalInRange: total,
        ...(rows.length < total ? { rawTruncated: true } : {}),
      };
    });
  }

  historyStats(): HistoryStatsRecord {
    const total = (
      this.#driver.prepare('SELECT COUNT(*) AS n FROM history_samples').get() as { n: number }
    ).n;
    const latestEpoch = this.latestHistoryEpoch();
    let minSimMs: number | null = null;
    let maxSimMs: number | null = null;
    if (latestEpoch !== null) {
      const row = this.#driver
        .prepare(
          'SELECT MIN(sim_ms) AS lo, MAX(sim_ms) AS hi FROM history_samples WHERE epoch=?',
        )
        .get(latestEpoch) as { lo: number | null; hi: number | null };
      minSimMs = row.lo;
      maxSimMs = row.hi;
    }
    return { totalSamples: total, latestEpoch, minSimMs, maxSimMs };
  }

  /**
   * Xóa tường minh lịch sử trend: đúng một tiêu chí trong
   * beforeEpoch (epoch < mốc) / beforeSimMs (epoch chỉ định, mặc
   * định epoch mới nhất, sim_ms < mốc) / retention (maxAgeMs theo
   * mốc sim mới nhất của từng epoch và/hoặc maxPointsPerTag
   * giữ N điểm mới nhất mỗi (epoch,tag)). Permit + audit + xóa +
   * tiêu hủy permit một transaction. Không tiêu chí/retention rỗng
   * → STO-E002 không xóa gì (giữ vô hạn là mặc định Q2=A).
   */
  deleteHistory(input: {
    actor: string;
    role: Role;
    reason: string;
    beforeEpoch?: number | undefined;
    beforeSimMs?: number | undefined;
    epoch?: number | undefined;
    retention?:
      | { maxAgeMs: number | null; maxPointsPerTag: number | null }
      | undefined;
  }): number {
    const criteria =
      (input.beforeEpoch !== undefined ? 1 : 0) +
      (input.beforeSimMs !== undefined ? 1 : 0) +
      (input.retention !== undefined ? 1 : 0);
    if (criteria !== 1) {
      throw new StoreError(
        'STO-E002',
        'xóa lịch sử trend cần đúng một tiêu chí: beforeEpoch, beforeSimMs hoặc retention',
      );
    }
    if (
      input.retention !== undefined &&
      input.retention.maxAgeMs === null &&
      input.retention.maxPointsPerTag === null
    ) {
      throw new StoreError(
        'STO-E002',
        'retention chưa cấu hình (maxAgeMs/maxPointsPerTag đều null) — không xóa theo retention rỗng',
      );
    }
    let deleted = 0;
    this.#driver.transaction(() => {
      const clauses: string[] = [];
      const params: SqlParam[] = [];
      if (input.beforeEpoch !== undefined) {
        clauses.push('epoch<?');
        params.push(input.beforeEpoch);
      } else if (input.beforeSimMs !== undefined) {
        const epoch = input.epoch ?? this.latestHistoryEpoch();
        if (epoch === null) {
          deleted = 0;
          return;
        }
        clauses.push('epoch=? AND sim_ms<?');
        params.push(epoch, input.beforeSimMs);
      } else if (input.retention !== undefined) {
        const { maxAgeMs, maxPointsPerTag } = input.retention;
        if (maxAgeMs !== null) {
          // Mỗi epoch theo mốc sim mới nhất của chính nó (gate P6.4.4:
          // chỉ epoch mới nhất thì epoch cũ phình vô hạn dù đã áp
          // retention, trái mục đích chặn dung lượng; trục sim các
          // epoch độc lập nên tuổi tính trong từng epoch).
          const epochs = this.#driver
            .prepare(
              'SELECT epoch,MAX(sim_ms) AS hi FROM history_samples GROUP BY epoch',
            )
            .all() as Array<{ epoch: number; hi: number }>;
          for (const row of epochs) {
            clauses.push('(epoch=? AND sim_ms<?)');
            params.push(row.epoch, row.hi - maxAgeMs);
          }
        }
        if (maxPointsPerTag !== null) {
          // Ngưỡng sim_ms giữ lại mỗi (epoch,tag): điểm thứ N từ mới nhất.
          const groups = this.#driver
            .prepare(
              'SELECT epoch,tag,COUNT(*) AS n FROM history_samples GROUP BY epoch,tag HAVING n>?',
            )
            .all(maxPointsPerTag) as Array<{ epoch: number; tag: string; n: number }>;
          for (const group of groups) {
            const threshold = this.#driver
              .prepare(
                'SELECT sim_ms FROM history_samples WHERE epoch=? AND tag=? ORDER BY sim_ms DESC LIMIT 1 OFFSET ?',
              )
              .get(group.epoch, group.tag, maxPointsPerTag - 1) as { sim_ms: number };
            clauses.push('(epoch=? AND tag=? AND sim_ms<?)');
            params.push(group.epoch, group.tag, threshold.sim_ms);
          }
        }
        if (clauses.length === 0) {
          deleted = 0;
          return;
        }
      }
      const clause = clauses.join(' OR ');
      const count = (
        this.#driver
          .prepare(`SELECT COUNT(*) AS n FROM history_samples WHERE ${clause}`)
          .get(...params) as { n: number }
      ).n;
      deleted = count;
      this.#run(
        'permit xóa lịch sử trend',
        'INSERT INTO history_delete_permits(id,actor,at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET actor=excluded.actor, at=excluded.at',
        input.actor,
        this.#iso(),
      );
      this.appendAudit({
        actor: input.actor,
        role: input.role,
        action: 'hmi.history.deleted',
        entity: 'history_samples',
        detail: {
          deleted: count,
          reason: input.reason,
          beforeEpoch: input.beforeEpoch ?? null,
          beforeSimMs: input.beforeSimMs ?? null,
          epoch: input.epoch ?? null,
          retention: input.retention ?? null,
        },
      });
      this.#run('xóa lịch sử trend', `DELETE FROM history_samples WHERE ${clause}`, ...params);
      this.#run('tiêu hủy permit xóa lịch sử trend', 'DELETE FROM history_delete_permits WHERE id=1');
    });
    return deleted;
  }

  // baselines (append-only khi khóa; supersedes cho bản mới)
  insertBaseline(rec: BaselineRecord): void {
    this.#run(
      `tạo baseline ${rec.id}`,
      `INSERT INTO baselines(id,label,created,actor,role,project_hash,files_json,program_id_json,tool_versions_json,notes,locked,signed_json,supersedes_id,definition_hash,gate_run_id,gate_verdict,git_commit,git_dirty)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.label,
      rec.created,
      rec.actor ?? null,
      rec.role ?? null,
      rec.projectHash,
      jsonOrNull(rec.files),
      jsonOrNull(rec.programId),
      jsonOrNull(rec.toolVersions),
      rec.notes ?? null,
      rec.locked ? 1 : 0,
      jsonOrNull(rec.signed),
      rec.supersedesId ?? null,
      rec.definitionHash ?? null,
      rec.gateRunId ?? null,
      rec.gateVerdict ?? null,
      rec.gitCommit ?? null,
      rec.gitDirty === undefined ? null : rec.gitDirty ? 1 : 0,
    );
  }

  getBaselineByLabel(label: string): BaselineRecord | undefined {
    const row = this.#driver
      .prepare('SELECT * FROM baselines WHERE label=? ORDER BY created, id LIMIT 1')
      .get(label) as Record<string, unknown> | undefined;
    return row === undefined ? undefined : toBaseline(row);
  }

  /** Baseline hiện hành mới nhất = không bị supersede, created lớn nhất. */
  currentBaseline(): BaselineRecord | undefined {
    const row = this.#driver
      .prepare(
        `SELECT * FROM baselines b WHERE NOT EXISTS
           (SELECT 1 FROM baselines n WHERE n.supersedes_id = b.id)
         ORDER BY b.created DESC, b.id DESC LIMIT 1`,
      )
      .get() as Record<string, unknown> | undefined;
    return row === undefined ? undefined : toBaseline(row);
  }

  /**
   * Tạo + khóa + audit một giao dịch (Q1 P6.3.6): insert chưa khóa →
   * khóa 0→1 → audit; bất kỳ bước lỗi (nhãn trùng do service kiểm
   * trước, audit hỏng) đều rollback toàn bộ, không còn nháp sửa được.
   */
  createLockedBaseline(
    rec: BaselineRecord,
    audit: { actor: string; role: Role; action: string; detail?: unknown },
  ): BaselineRecord {
    return this.#driver.transaction(() => {
      // Nhãn duy nhất kiểm ngay trong transaction (gate P6.3.6: kiểm
      // ở service trước await artifact không nguyên tử — hai create
      // đồng thời cùng nhãn từng cùng thành công).
      const dup = this.#driver
        .prepare('SELECT id FROM baselines WHERE label=? LIMIT 1')
        .get(rec.label) as { id: string } | undefined;
      if (dup !== undefined) {
        throw new StoreError(
          'STO-E002',
          `nhãn baseline '${rec.label}' đã tồn tại (${dup.id}), nhãn phải duy nhất`,
        );
      }
      this.insertBaseline({ ...rec, locked: false });
      this.lockBaseline(rec.id);
      this.appendAudit({
        actor: audit.actor,
        role: audit.role,
        action: audit.action,
        entity: rec.id,
        detail: audit.detail,
      });
      return this.getBaseline(rec.id) as BaselineRecord;
    });
  }

  /** Runs mang baseline_id này (chi tiết V10 + chặn xóa). */
  listRunsByBaseline(baselineId: string, limit = 200): RunRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM runs WHERE baseline_id=? ORDER BY started DESC, id DESC LIMIT ?')
      .all(baselineId, limit) as Array<Record<string, unknown>>;
    return rows.map(toRun);
  }

  getBaseline(id: string): BaselineRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM baselines WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toBaseline(row);
  }

  listBaselines(): BaselineRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM baselines ORDER BY created, id')
      .all() as Array<Record<string, unknown>>;
    return rows.map(toBaseline);
  }

  /** Baseline hiện hành = không bị baseline nào supersede. */
  currentBaselines(): BaselineRecord[] {
    const rows = this.#driver
      .prepare(
        `SELECT * FROM baselines b WHERE NOT EXISTS
           (SELECT 1 FROM baselines n WHERE n.supersedes_id = b.id)
         ORDER BY b.created, b.id`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(toBaseline);
  }

  /** Khóa baseline 0→1 đúng một lần; đã khóa/không tồn tại → STO-E002. */
  lockBaseline(id: string): void {
    const existing = this.getBaseline(id);
    if (existing === undefined) {
      throw new StoreError('STO-E002', `khóa baseline '${id}': baseline không tồn tại`);
    }
    if (existing.locked) {
      throw new StoreError('STO-E002', `khóa baseline '${id}': baseline đã khóa từ trước`);
    }
    this.#run(`khóa baseline ${id}`, 'UPDATE baselines SET locked=1 WHERE id=?', id);
  }

  // fat sessions (trạng thái phiên sửa được theo FSM; snapshot bất biến
  // trigger v5; kết quả/chữ ký/deviation thì chỉ-thêm)
  insertFatSession(rec: FatSessionRecord): void {
    this.#run(
      `tạo phiên FAT ${rec.id}`,
      `INSERT INTO fat_sessions(id,procedure_id,procedure_version,kind,baseline_id,state,started,ended,participants_json,
        procedure_hash,snapshot_artifact,definition_hash,parent_session_id,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.procedureId,
      rec.procedureVersion ?? null,
      rec.kind,
      rec.baselineId ?? null,
      rec.state,
      rec.started ?? null,
      rec.ended ?? null,
      jsonOrNull(rec.participants),
      rec.procedureHash ?? null,
      rec.snapshotArtifact ?? null,
      rec.definitionHash ?? null,
      rec.parentSessionId ?? null,
      rec.createdBy ?? null,
    );
  }

  getFatSession(id: string): FatSessionRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM fat_sessions WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toFatSession(row);
  }

  listFatSessions(state?: string): FatSessionRecord[] {
    const rows = (
      state === undefined
        ? this.#driver.prepare('SELECT * FROM fat_sessions ORDER BY started, id').all()
        : this.#driver
            .prepare('SELECT * FROM fat_sessions WHERE state=? ORDER BY started, id')
            .all(state)
    ) as Array<Record<string, unknown>>;
    return rows.map(toFatSession);
  }

  updateFatSessionState(id: string, state: string, ended?: string): void {
    this.#run(
      `cập nhật trạng thái phiên FAT ${id}`,
      'UPDATE fat_sessions SET state=?, ended=COALESCE(?, ended) WHERE id=?',
      state,
      ended ?? null,
      id,
    );
  }

  /** Gắn baseline + definition hash lúc ready (một lần, service kiểm FSM). */
  attachFatSessionBaseline(id: string, baselineId: string, definitionHash: string): void {
    this.#run(
      `gắn baseline phiên FAT ${id}`,
      'UPDATE fat_sessions SET baseline_id=?, definition_hash=COALESCE(definition_hash, ?) WHERE id=?',
      baselineId,
      definitionHash,
      id,
    );
  }

  setFatSessionStarted(id: string, started: string): void {
    this.#run(
      `bắt đầu phiên FAT ${id}`,
      'UPDATE fat_sessions SET started=COALESCE(started, ?) WHERE id=?',
      started,
      id,
    );
  }

  // fat results (append-only)
  insertFatResult(rec: FatResultRecord): void {
    this.#run(
      `ghi kết quả FAT ${rec.id} (bước ${rec.stepId})`,
      `INSERT INTO fat_results(id,session_id,step_id,status,by_name,by_role,at,run_id,comment,evidence_json,supersedes_id,value_json,witness_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.sessionId,
      rec.stepId,
      rec.status,
      rec.byName,
      rec.byRole,
      rec.at,
      rec.runId ?? null,
      rec.comment ?? null,
      jsonOrNull(rec.evidence),
      rec.supersedesId ?? null,
      jsonOrNull(rec.value),
      jsonOrNull(rec.witness),
    );
  }

  getFatResult(id: string): FatResultRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM fat_results WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toFatResult(row);
  }

  listFatResults(sessionId: string): FatResultRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM fat_results WHERE session_id=? ORDER BY at, id')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toFatResult);
  }

  currentFatResults(sessionId: string): FatResultRecord[] {
    const rows = this.#driver
      .prepare(
        `SELECT * FROM fat_results r WHERE r.session_id=? AND NOT EXISTS
           (SELECT 1 FROM fat_results n WHERE n.supersedes_id = r.id)
         ORDER BY r.at, r.id`,
      )
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toFatResult);
  }

  // fat deviations (yêu cầu chỉ-thêm, duyệt một lần — trigger v5)
  insertFatDeviation(rec: FatDeviationRecord): void {
    this.#run(
      `tạo deviation ${rec.id}`,
      `INSERT INTO fat_deviations(id,session_id,step_id,result_id,reason,created_by,created_role,created)
       VALUES (?,?,?,?,?,?,?,?)`,
      rec.id, rec.sessionId, rec.stepId, rec.resultId, rec.reason,
      rec.createdBy, rec.createdRole, rec.created,
    );
  }

  getFatDeviation(id: string): FatDeviationRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM fat_deviations WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toFatDeviation(row);
  }

  listFatDeviations(sessionId: string): FatDeviationRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM fat_deviations WHERE session_id=? ORDER BY created, id')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toFatDeviation);
  }

  decideFatDeviation(
    id: string,
    decision: 'approved' | 'rejected',
    decidedBy: string,
    decidedRole: Role,
    decidedAt: string,
    decisionReason?: string,
  ): void {
    this.#run(
      `duyệt deviation ${id}`,
      `UPDATE fat_deviations SET decision=?, decided_by=?, decided_role=?, decided_at=?, decision_reason=?
       WHERE id=?`,
      decision, decidedBy, decidedRole, decidedAt, decisionReason ?? null, id,
    );
  }

  // fat witness confirmations (append-only tuyệt đối — trigger v6;
  // rút lại là bản supersedes có lý do, P6.3.8 Q2=A)
  insertFatWitnessConfirmation(rec: FatWitnessConfirmationRecord): void {
    this.#run(
      `ghi xác nhận chứng kiến ${rec.id}`,
      `INSERT INTO fat_witness_confirmations(id,session_id,step_id,result_id,decision,reason,comment,by_name,by_role,at,supersedes_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id, rec.sessionId, rec.stepId, rec.resultId, rec.decision,
      rec.reason ?? null, rec.comment ?? null, rec.byName, rec.byRole,
      rec.at, rec.supersedesId ?? null,
    );
  }

  getFatWitnessConfirmation(id: string): FatWitnessConfirmationRecord | undefined {
    const row = this.#driver
      .prepare('SELECT * FROM fat_witness_confirmations WHERE id=?')
      .get(id) as Record<string, unknown> | undefined;
    return row === undefined ? undefined : toFatWitnessConfirmation(row);
  }

  listFatWitnessConfirmations(sessionId: string): FatWitnessConfirmationRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM fat_witness_confirmations WHERE session_id=? ORDER BY at, id')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toFatWitnessConfirmation);
  }

  currentFatWitnessConfirmations(sessionId: string): FatWitnessConfirmationRecord[] {
    const rows = this.#driver
      .prepare(
        `SELECT * FROM fat_witness_confirmations c WHERE c.session_id=? AND NOT EXISTS
           (SELECT 1 FROM fat_witness_confirmations n WHERE n.supersedes_id = c.id)
         ORDER BY c.at, c.id`,
      )
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toFatWitnessConfirmation);
  }

  // signatures (append-only)
  insertSignature(rec: SignatureRecord): void {
    this.#run(
      `ghi chữ ký ${rec.id}`,
      `INSERT INTO signatures(id,session_id,name,role,company,at,statement,hash,supersedes_id,content_hash,statement_version)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.sessionId,
      rec.name,
      rec.role,
      rec.company ?? null,
      rec.at,
      rec.statement,
      rec.hash,
      rec.supersedesId ?? null,
      rec.contentHash ?? null,
      rec.statementVersion ?? null,
    );
  }

  listSignatures(sessionId: string): SignatureRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM signatures WHERE session_id=? ORDER BY at, id')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toSignature);
  }

  currentSignatures(sessionId: string): SignatureRecord[] {
    const rows = this.#driver
      .prepare(
        `SELECT * FROM signatures s WHERE s.session_id=? AND NOT EXISTS
           (SELECT 1 FROM signatures n WHERE n.supersedes_id = s.id)
         ORDER BY s.at, s.id`,
      )
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toSignature);
  }

  // punch (item sửa được nhưng mọi thay đổi ghi punch_history append-only)
  insertPunchItem(rec: PunchItemRecord, actor: string, role: Role): void {
    this.#driver.transaction(() => {
      this.#run(
        `tạo punch ${rec.id}`,
        `INSERT INTO punch_items(id,title,severity,status,source_json,assignee,due,created,closed,description,evidence_json,waiver_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        rec.id,
        rec.title,
        rec.severity,
        rec.status,
        jsonOrNull(rec.source),
        rec.assignee ?? null,
        rec.due ?? null,
        rec.created,
        rec.closed ?? null,
        rec.description ?? null,
        jsonOrNull(rec.evidence),
        jsonOrNull(rec.waiver),
      );
      this.#appendPunchHistory(rec.id, actor, role, 'created', { status: rec.status });
    });
  }

  updatePunchItem(
    id: string,
    patch: Partial<Pick<PunchItemRecord, 'title' | 'severity' | 'status' | 'assignee' | 'due' | 'closed' | 'description'>> & { evidence?: unknown; waiver?: unknown },
    actor: string,
    role: Role,
    action: string,
  ): void {
    const cols: Array<[string, SqlParam]> = [];
    if (patch.title !== undefined) cols.push(['title', patch.title]);
    if (patch.severity !== undefined) cols.push(['severity', patch.severity]);
    if (patch.status !== undefined) cols.push(['status', patch.status]);
    if (patch.assignee !== undefined) cols.push(['assignee', patch.assignee]);
    if (patch.due !== undefined) cols.push(['due', patch.due]);
    if (patch.closed !== undefined) cols.push(['closed', patch.closed]);
    if (patch.description !== undefined) cols.push(['description', patch.description]);
    if (patch.evidence !== undefined) cols.push(['evidence_json', jsonOrNull(patch.evidence)]);
    if (patch.waiver !== undefined) cols.push(['waiver_json', jsonOrNull(patch.waiver)]);
    if (cols.length === 0) return;
    this.#driver.transaction(() => {
      this.#run(
        `cập nhật punch ${id}`,
        `UPDATE punch_items SET ${cols.map(([c]) => `${c}=?`).join(', ')} WHERE id=?`,
        ...cols.map(([, v]) => v),
        id,
      );
      this.#appendPunchHistory(id, actor, role, action, patch);
    });
  }

  #appendPunchHistory(
    punchId: string,
    actor: string,
    role: Role,
    action: string,
    detail: unknown,
  ): void {
    this.#run(
      `ghi lịch sử punch ${punchId}`,
      'INSERT INTO punch_history(punch_id,at,actor,role,action,detail_json) VALUES (?,?,?,?,?,?)',
      punchId,
      this.#iso(),
      actor,
      role,
      action,
      jsonOrNull(detail),
    );
  }

  getPunchItem(id: string): PunchItemRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM punch_items WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toPunchItem(row);
  }

  listPunchItems(status?: string): PunchItemRecord[] {
    const rows = (
      status === undefined
        ? this.#driver.prepare('SELECT * FROM punch_items ORDER BY created, id').all()
        : this.#driver
            .prepare('SELECT * FROM punch_items WHERE status=? ORDER BY created, id')
            .all(status)
    ) as Array<Record<string, unknown>>;
    return rows.map(toPunchItem);
  }

  listPunchHistory(punchId: string): PunchHistoryRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM punch_history WHERE punch_id=? ORDER BY id')
      .all(punchId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: Number(row['id']),
      punchId: String(row['punch_id']),
      at: String(row['at']),
      actor: String(row['actor']),
      role: roleSchema.parse(row['role']),
      action: String(row['action']),
      detail: parseJson(
        (row['detail_json'] as string | null) ?? null,
        `punch history ${String(row['id'])} detail`,
      ),
    }));
  }
  /** Ghi history punch (comment/evidence) — chỉ-thêm. */
  appendPunchHistory(punchId: string, actor: string, role: Role, action: string, detail: unknown): void {
    this.#appendPunchHistory(punchId, actor, role, action, detail);
  }

  /** Đếm punch theo severity×status (gate rule + dashboard). */
  punchCounts(): Record<string, Record<string, number>> {
    const rows = this.#driver
      .prepare('SELECT severity, status, COUNT(*) AS n FROM punch_items GROUP BY severity, status')
      .all() as Array<Record<string, unknown>>;
    const out: Record<string, Record<string, number>> = {};
    for (const row of rows) {
      const sev = String(row['severity']);
      out[sev] = { ...(out[sev] ?? {}), [String(row['status'])]: Number(row['n']) };
    }
    return out;
  }

  // runs (migration v2; cột v3 P6.3.5)
  insertRun(rec: RunRecord): void {
    this.#run(
      `tạo run ${rec.id}`,
      `INSERT INTO runs(id,kind,baseline_id,controller_mode,seed,started,ended,status,summary_json,results_hash,
        actor,role,project_hash,git_commit,git_dirty,set_ids_json,selection_json,gate_verdict,gate_detail_json,results_artifact,source)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.kind,
      rec.baselineId ?? null,
      rec.controllerMode ?? null,
      rec.seed ?? null,
      rec.started ?? null,
      rec.ended ?? null,
      rec.status,
      jsonOrNull(rec.summary),
      rec.resultsHash ?? null,
      rec.actor ?? null,
      rec.role ?? null,
      rec.projectHash ?? null,
      rec.gitCommit ?? null,
      rec.gitDirty === undefined ? null : rec.gitDirty ? 1 : 0,
      jsonOrNull(rec.setIds),
      jsonOrNull(rec.selection),
      rec.gateVerdict ?? null,
      jsonOrNull(rec.gateDetail),
      rec.resultsArtifact ?? null,
      rec.source ?? 'live',
    );
  }

  updateRun(id: string, patch: Partial<Omit<RunRecord, 'id' | 'kind'>>): void {
    const cols: Array<[string, SqlParam]> = [];
    if (patch.baselineId !== undefined) cols.push(['baseline_id', patch.baselineId]);
    if (patch.controllerMode !== undefined) cols.push(['controller_mode', patch.controllerMode]);
    if (patch.seed !== undefined) cols.push(['seed', patch.seed]);
    if (patch.started !== undefined) cols.push(['started', patch.started]);
    if (patch.ended !== undefined) cols.push(['ended', patch.ended]);
    if (patch.status !== undefined) cols.push(['status', patch.status]);
    if (patch.summary !== undefined) cols.push(['summary_json', jsonOrNull(patch.summary)]);
    if (patch.resultsHash !== undefined) cols.push(['results_hash', patch.resultsHash]);
    if (patch.actor !== undefined) cols.push(['actor', patch.actor]);
    if (patch.role !== undefined) cols.push(['role', patch.role]);
    if (patch.projectHash !== undefined) cols.push(['project_hash', patch.projectHash]);
    if (patch.gitCommit !== undefined) cols.push(['git_commit', patch.gitCommit]);
    if (patch.gitDirty !== undefined) cols.push(['git_dirty', patch.gitDirty ? 1 : 0]);
    if (patch.setIds !== undefined) cols.push(['set_ids_json', jsonOrNull(patch.setIds)]);
    if (patch.selection !== undefined) cols.push(['selection_json', jsonOrNull(patch.selection)]);
    if (patch.gateVerdict !== undefined) cols.push(['gate_verdict', patch.gateVerdict]);
    if (patch.gateDetail !== undefined) cols.push(['gate_detail_json', jsonOrNull(patch.gateDetail)]);
    if (patch.resultsArtifact !== undefined) cols.push(['results_artifact', patch.resultsArtifact]);
    if (patch.source !== undefined) cols.push(['source', patch.source]);
    if (cols.length === 0) return;
    this.#run(
      `cập nhật run ${id}`,
      `UPDATE runs SET ${cols.map(([c]) => `${c}=?`).join(', ')} WHERE id=?`,
      ...cols.map(([, v]) => v),
      id,
    );
  }

  /**
   * Đóng run một lần trong transaction (Q1 hai pha): insert tests +
   * expectations khi run chưa ended, rồi UPDATE ended/status/summary/
   * verdict. Run đã đóng → STO-E002 (trigger là hàng rào cuối).
   */
  closeRun(
    id: string,
    patch: Partial<Omit<RunRecord, 'id' | 'kind'>> & { ended: string; status: string },
    tests: RunTestRecord[] = [],
    expectations: RunExpectationRecord[] = [],
  ): RunRecord {
    return this.#driver.transaction(() => {
      const existing = this.getRun(id);
      if (existing === undefined) {
        throw new StoreError('STO-E002', `đóng run ${id}: run không tồn tại`);
      }
      if (existing.ended !== undefined) {
        throw new StoreError('STO-E002', `đóng run ${id}: run đã đóng lúc ${existing.ended}, chỉ-thêm`);
      }
      for (const t of tests) {
        this.#run(
          `ghi test ${t.testId} vào run ${id}`,
          `INSERT INTO run_tests(run_id,test_id,suite,file,status,sim_ms,wall_ms,hash,generated_json,requirement_json,detail_json)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          id,
          t.testId,
          t.suite ?? null,
          t.file ?? null,
          t.status,
          t.simMs ?? null,
          t.wallMs ?? null,
          t.hash ?? null,
          jsonOrNull(t.generated),
          jsonOrNull(t.requirement),
          jsonOrNull(t.detail),
        );
      }
      for (const e of expectations) {
        this.#run(
          `ghi kỳ vọng ${e.testId}#${String(e.idx)} vào run ${id}`,
          `INSERT INTO run_expectations(run_id,test_id,idx,status,kind,expr,message,armed_ms,deadline_ms,resolved_ms,time_to_ms,ce_cell_json,requirement_json,observed_json)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          id,
          e.testId,
          e.idx,
          e.status,
          e.kind ?? null,
          e.expr ?? null,
          e.message ?? null,
          e.armedMs ?? null,
          e.deadlineMs ?? null,
          e.resolvedMs ?? null,
          e.timeToMs ?? null,
          jsonOrNull(e.ceCell),
          jsonOrNull(e.requirement),
          jsonOrNull(e.observed),
        );
      }
      this.updateRun(id, patch);
      return this.getRun(id) as RunRecord;
    });
  }

  getRun(id: string): RunRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM runs WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toRun(row);
  }

  /** Import idempotent (Q1): run đã có cùng results_hash + started. */
  findRunByHashStarted(resultsHash: string, started: string): RunRecord | undefined {
    const row = this.#driver
      .prepare('SELECT * FROM runs WHERE results_hash=? AND started=? ORDER BY id LIMIT 1')
      .get(resultsHash, started) as Record<string, unknown> | undefined;
    return row === undefined ? undefined : toRun(row);
  }

  listRuns(opts?: ListRunsOptions): Page<RunRecord> {
    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (opts?.kind !== undefined) { where.push('kind=?'); params.push(opts.kind); }
    if (opts?.status !== undefined) { where.push('status=?'); params.push(opts.status); }
    if (opts?.source !== undefined) { where.push('source=?'); params.push(opts.source); }
    if (opts?.controllerMode !== undefined) { where.push('controller_mode=?'); params.push(opts.controllerMode); }
    if (opts?.baselineId !== undefined) { where.push('baseline_id=?'); params.push(opts.baselineId); }
    if (opts?.actor !== undefined) { where.push('actor=?'); params.push(opts.actor); }
    if (opts?.from !== undefined) { where.push('started>=?'); params.push(opts.from); }
    if (opts?.to !== undefined) { where.push('started<=?'); params.push(opts.to); }
    if (opts?.setId !== undefined) {
      where.push('EXISTS (SELECT 1 FROM json_each(runs.set_ids_json) WHERE value=?)');
      params.push(opts.setId);
    }
    if (opts?.beforeStarted !== undefined && opts.beforeId !== undefined) {
      where.push('(started<? OR (started=? AND id<?))');
      params.push(opts.beforeStarted, opts.beforeStarted, opts.beforeId);
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = (
      this.#driver.prepare(`SELECT COUNT(*) AS n FROM runs ${clause}`).get(...params) as {
        n: number;
      }
    ).n;
    const rows = this.#driver
      .prepare(`SELECT * FROM runs ${clause} ORDER BY started DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as Array<Record<string, unknown>>;
    return { items: rows.map(toRun), total, limit, offset };
  }

  /**
   * Xóa run tường minh (Q2): permit + audit + xóa con trong một
   * transaction. Chặn khi FAT result tham chiếu hoặc baseline đã khóa
   * (ký) tham chiếu. Artifact file thành orphan cho gcDryRun.
   */
  deleteRun(id: string, actor: string, role: Role): boolean {
    const existing = this.getRun(id);
    if (existing === undefined) return false;
    const fatRef = this.#driver
      .prepare('SELECT COUNT(*) AS n FROM fat_results WHERE run_id=?')
      .get(id) as { n: number };
    if (fatRef.n > 0) {
      throw new StoreError('STO-E002', `xóa run ${id}: có ${String(fatRef.n)} FAT result tham chiếu, không xóa được`);
    }
    if (existing.baselineId !== undefined) {
      const base = this.getBaseline(existing.baselineId);
      if (base?.locked === true) {
        throw new StoreError('STO-E002', `xóa run ${id}: baseline ${existing.baselineId} đã khóa/ký tham chiếu, không xóa được`);
      }
    }
    // Đóng nợ Q2 P6.3.5: gate run của baseline là bằng chứng cổng lúc
    // tạo baseline — permit xóa không vượt được (trigger v4 là hàng
    // rào cuối, kiểm ở đây để lỗi nêu rõ baseline nào).
    const gateRef = this.#driver
      .prepare('SELECT id, label FROM baselines WHERE gate_run_id=? LIMIT 1')
      .get(id) as { id: string; label: string } | undefined;
    if (gateRef !== undefined) {
      throw new StoreError(
        'STO-E002',
        `xóa run ${id}: là gate run của baseline '${gateRef.label}' (${gateRef.id}), không xóa được`,
      );
    }
    this.#driver.transaction(() => {
      this.#run(
        `permit xóa run ${id}`,
        'INSERT INTO run_delete_permits(run_id,actor,at) VALUES (?,?,?) ON CONFLICT(run_id) DO NOTHING',
        id,
        actor,
        this.#iso(),
      );
      this.appendAudit({
        actor,
        role,
        action: 'verify.run.deleted',
        entity: id,
        detail: { status: existing.status, started: existing.started, source: existing.source },
      });
      this.#run(`xóa phân loại mutation run ${id}`, 'DELETE FROM mutation_classifications WHERE run_id=?', id);
      this.#run(`xóa kết quả mutation run ${id}`, 'DELETE FROM mutation_results WHERE run_id=?', id);
      this.#run(`xóa kỳ vọng run ${id}`, 'DELETE FROM run_expectations WHERE run_id=?', id);
      this.#run(`xóa test run ${id}`, 'DELETE FROM run_tests WHERE run_id=?', id);
      this.#run(`xóa trace run ${id}`, 'DELETE FROM run_traces WHERE run_id=?', id);
      this.#run(`gỡ recording khỏi run ${id}`, 'UPDATE recordings SET run_id=NULL WHERE run_id=?', id);
      this.#run(`xóa run ${id}`, 'DELETE FROM runs WHERE id=?', id);
      // Permit dùng đúng một lần trong transaction này rồi tiêu hủy:
      // giữ lại sẽ cho phép xóa ngoài một run khác tái dùng cùng id
      // mà không audit (gate độc lập). Vết lâu dài là audit_log.
      this.#run(`tiêu hủy permit xóa run ${id}`, 'DELETE FROM run_delete_permits WHERE run_id=?', id);
    });
    return true;
  }

  // run_tests / run_expectations (migration v3)
  listRunTests(runId: string): RunTestRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM run_tests WHERE run_id=? ORDER BY test_id')
      .all(runId) as Array<Record<string, unknown>>;
    return rows.map(toRunTest);
  }

  /** Tests của nhiều run một query (trend/flaky/compare, tránh N+1). */
  listRunTestsBulk(runIds: string[]): RunTestRecord[] {
    const out: RunTestRecord[] = [];
    for (let i = 0; i < runIds.length; i += 400) {
      const chunk = runIds.slice(i, i + 400);
      if (chunk.length === 0) continue;
      const rows = this.#driver
        .prepare(`SELECT * FROM run_tests WHERE run_id IN (${chunk.map(() => '?').join(',')}) ORDER BY run_id, test_id`)
        .all(...chunk) as Array<Record<string, unknown>>;
      out.push(...rows.map(toRunTest));
    }
    return out;
  }

  getRunTest(runId: string, testId: string): RunTestRecord | undefined {
    const row = this.#driver
      .prepare('SELECT * FROM run_tests WHERE run_id=? AND test_id=?')
      .get(runId, testId) as Record<string, unknown> | undefined;
    return row === undefined ? undefined : toRunTest(row);
  }

  listRunExpectations(runId: string, testId?: string): RunExpectationRecord[] {
    const rows = (testId === undefined
      ? this.#driver
          .prepare('SELECT * FROM run_expectations WHERE run_id=? ORDER BY test_id, idx')
          .all(runId)
      : this.#driver
          .prepare('SELECT * FROM run_expectations WHERE run_id=? AND test_id=? ORDER BY idx')
          .all(runId, testId)) as Array<Record<string, unknown>>;
    return rows.map(toRunExpectation);
  }

  /** Bằng chứng PASS cho coverage adapter RunStore (khớp id+generated.hash ở lõi). */
  listPassEvidence(): Array<{ testId: string; generated?: unknown; hash?: string | undefined }> {
    const rows = this.#driver
      .prepare(
        `SELECT rt.test_id AS test_id, rt.generated_json AS generated_json, rt.hash AS hash
         FROM run_tests rt JOIN runs r ON r.id = rt.run_id
         WHERE rt.status='PASS' AND r.ended IS NOT NULL`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      testId: String(row['test_id']),
      generated: parseJson((row['generated_json'] as string | null) ?? null, 'run test generated'),
      hash: (row['hash'] as string | null) ?? undefined,
    }));
  }

  /**
   * Mọi test của run test đã đóng thành công (evidence coverage):
   * run cancelled/error không phải bằng chứng phủ (gate độc lập).
   */
  listClosedRunTests(): RunTestRecord[] {
    const rows = this.#driver
      .prepare(
        `SELECT rt.* FROM run_tests rt JOIN runs r ON r.id = rt.run_id
         WHERE r.kind='test' AND r.ended IS NOT NULL AND r.status='done'
         ORDER BY rt.run_id, rt.test_id`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(toRunTest);
  }

  /** Mọi results_hash đã persist (dedupe evidence legacy, không trần 10k). */
  listRunResultsHashes(): string[] {
    const rows = this.#driver
      .prepare("SELECT DISTINCT results_hash FROM runs WHERE results_hash IS NOT NULL")
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => String(row['results_hash']));
  }

  listRunExpectationsBulk(runIds: string[]): RunExpectationRecord[] {
    const out: RunExpectationRecord[] = [];
    for (let i = 0; i < runIds.length; i += 400) {
      const chunk = runIds.slice(i, i + 400);
      if (chunk.length === 0) continue;
      const rows = this.#driver
        .prepare(`SELECT * FROM run_expectations WHERE run_id IN (${chunk.map(() => '?').join(',')}) ORDER BY run_id, test_id, idx`)
        .all(...chunk) as Array<Record<string, unknown>>;
      out.push(...rows.map(toRunExpectation));
    }
    return out;
  }

  /** Đếm run test đã đóng thành công (khớp listClosedRunTests). */
  countClosedTestRuns(): number {
    const row = this.#driver
      .prepare(
        "SELECT COUNT(*) AS n FROM runs WHERE kind='test' AND ended IS NOT NULL AND status='done'",
      )
      .get() as { n: number };
    return row.n;
  }

  // mutation_results / mutation_classifications (migration v7)
  insertMutationResult(rec: MutationResultRecord): void {
    this.#run(
      `ghi kết quả mutant ${rec.mutantId} vào run ${rec.runId}`,
      `INSERT INTO mutation_results(run_id,mutant_id,operator,file,line,col,description,splice_offset,splice_length,original,replacement,status,exit_code,failed_tests,wall_ms,reason)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.runId,
      rec.mutantId,
      rec.operator,
      rec.file,
      rec.line,
      rec.col,
      rec.description,
      rec.spliceOffset,
      rec.spliceLength,
      rec.original,
      rec.replacement,
      rec.status,
      rec.exitCode ?? null,
      rec.failedTests ?? null,
      rec.wallMs ?? null,
      rec.reason ?? null,
    );
  }

  listMutationResults(runId: string): MutationResultRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM mutation_results WHERE run_id=? ORDER BY mutant_id')
      .all(runId) as Array<Record<string, unknown>>;
    return rows.map(toMutationResult);
  }

  /** Kết quả mutation của nhiều run một query (trend, tránh N+1). */
  listMutationResultsBulk(runIds: string[]): MutationResultRecord[] {
    const out: MutationResultRecord[] = [];
    for (let i = 0; i < runIds.length; i += 400) {
      const chunk = runIds.slice(i, i + 400);
      if (chunk.length === 0) continue;
      const rows = this.#driver
        .prepare(
          `SELECT * FROM mutation_results WHERE run_id IN (${chunk.map(() => '?').join(',')}) ORDER BY run_id, mutant_id`,
        )
        .all(...chunk) as Array<Record<string, unknown>>;
      out.push(...rows.map(toMutationResult));
    }
    return out;
  }

  insertMutationClassification(rec: MutationClassificationRecord): void {
    this.#run(
      `ghi phân loại mutant ${rec.mutantId} run ${rec.runId}`,
      `INSERT INTO mutation_classifications(id,run_id,mutant_id,kind,reason,actor,role,at,supersedes_id)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.runId,
      rec.mutantId,
      rec.kind,
      rec.reason,
      rec.actor,
      rec.role,
      rec.at,
      rec.supersedesId ?? null,
    );
  }

  listMutationClassifications(runId: string): MutationClassificationRecord[] {
    const rows = this.#driver
      .prepare(
        'SELECT * FROM mutation_classifications WHERE run_id=? ORDER BY at, id',
      )
      .all(runId) as Array<Record<string, unknown>>;
    return rows.map(toMutationClassification);
  }

  /** Phân loại mutation của nhiều run một query (trend/gate). */
  listMutationClassificationsBulk(runIds: string[]): MutationClassificationRecord[] {
    const out: MutationClassificationRecord[] = [];
    for (let i = 0; i < runIds.length; i += 400) {
      const chunk = runIds.slice(i, i + 400);
      if (chunk.length === 0) continue;
      const rows = this.#driver
        .prepare(
          `SELECT * FROM mutation_classifications WHERE run_id IN (${chunk.map(() => '?').join(',')}) ORDER BY run_id, at, id`,
        )
        .all(...chunk) as Array<Record<string, unknown>>;
      out.push(...rows.map(toMutationClassification));
    }
    return out;
  }

  // gate_waivers (migration v3)
  insertWaiver(rec: GateWaiverRecord): void {
    this.#run(
      `tạo waiver ${rec.id}`,
      `INSERT INTO gate_waivers(id,scope_kind,scope_key,reason,actor,role,created,expires,revoked_at,revoked_by,revoke_reason)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.scopeKind,
      rec.scopeKey,
      rec.reason,
      rec.actor,
      rec.role,
      rec.created,
      rec.expires,
      rec.revokedAt ?? null,
      rec.revokedBy ?? null,
      rec.revokeReason ?? null,
    );
  }

  getWaiver(id: string): GateWaiverRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM gate_waivers WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toWaiver(row);
  }

  listWaivers(): GateWaiverRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM gate_waivers ORDER BY created DESC, id DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map(toWaiver);
  }

  /** Thu hồi một lần; đã thu hồi → false (trigger chặn sửa lần hai). */
  revokeWaiver(id: string, revokedBy: string, reason: string, at?: string): boolean {
    const existing = this.getWaiver(id);
    if (existing === undefined || existing.revokedAt !== undefined) return false;
    this.#run(
      `thu hồi waiver ${id}`,
      'UPDATE gate_waivers SET revoked_at=?, revoked_by=?, revoke_reason=? WHERE id=?',
      at ?? this.#iso(),
      revokedBy,
      reason,
      id,
    );
    return true;
  }

  // recordings (migration v2; giữ vô hạn tới xóa tường minh — Q1)
  insertRecording(rec: RecordingRecord): void {
    this.#run(
      `tạo recording ${rec.id}`,
      `INSERT INTO recordings(id,run_id,kind,artifact_id,label,project_hash,seed,step_ms,start_step,end_step,total_steps,event_count,trace_hash,deterministic,created,ended,meta_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.runId ?? null,
      rec.kind,
      rec.artifactId ?? null,
      rec.label ?? null,
      rec.projectHash,
      rec.seed,
      rec.stepMs,
      rec.startStep,
      rec.endStep ?? null,
      rec.totalSteps ?? null,
      rec.eventCount,
      rec.traceHash ?? null,
      rec.deterministic ? 1 : 0,
      rec.created,
      rec.ended ?? null,
      jsonOrNull(rec.meta),
    );
  }

  updateRecording(id: string, patch: Partial<Omit<RecordingRecord, 'id' | 'created'>>): void {
    const cols: Array<[string, SqlParam]> = [];
    if (patch.runId !== undefined) cols.push(['run_id', patch.runId]);
    if (patch.kind !== undefined) cols.push(['kind', patch.kind]);
    if (patch.artifactId !== undefined) cols.push(['artifact_id', patch.artifactId]);
    if (patch.label !== undefined) cols.push(['label', patch.label]);
    if (patch.projectHash !== undefined) cols.push(['project_hash', patch.projectHash]);
    if (patch.seed !== undefined) cols.push(['seed', patch.seed]);
    if (patch.stepMs !== undefined) cols.push(['step_ms', patch.stepMs]);
    if (patch.startStep !== undefined) cols.push(['start_step', patch.startStep]);
    if (patch.endStep !== undefined) cols.push(['end_step', patch.endStep]);
    if (patch.totalSteps !== undefined) cols.push(['total_steps', patch.totalSteps]);
    if (patch.eventCount !== undefined) cols.push(['event_count', patch.eventCount]);
    if (patch.traceHash !== undefined) cols.push(['trace_hash', patch.traceHash]);
    if (patch.deterministic !== undefined) cols.push(['deterministic', patch.deterministic ? 1 : 0]);
    if (patch.ended !== undefined) cols.push(['ended', patch.ended]);
    if (patch.meta !== undefined) cols.push(['meta_json', jsonOrNull(patch.meta)]);
    if (cols.length === 0) return;
    this.#run(
      `cập nhật recording ${id}`,
      `UPDATE recordings SET ${cols.map(([c]) => `${c}=?`).join(', ')} WHERE id=?`,
      ...cols.map(([, v]) => v),
      id,
    );
  }

  getRecording(id: string): RecordingRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM recordings WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toRecording(row);
  }

  listRecordings(opts?: { limit?: number; offset?: number }): Page<RecordingRecord> {
    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;
    const total = (
      this.#driver.prepare('SELECT COUNT(*) AS n FROM recordings').get() as { n: number }
    ).n;
    const rows = this.#driver
      .prepare('SELECT * FROM recordings ORDER BY created DESC, id DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as Array<Record<string, unknown>>;
    return { items: rows.map(toRecording), total, limit, offset };
  }

  /** Xóa tường minh duy nhất (Q1): chỉ hàng DB; artifact thành orphan cho gcDryRun. */
  deleteRecording(id: string): boolean {
    const existing = this.getRecording(id);
    if (existing === undefined) return false;
    this.#run(`xóa recording ${id}`, 'DELETE FROM recordings WHERE id=?', id);
    return true;
  }

  // run_traces (migration v2)
  insertRunTrace(rec: RunTraceRecord): void {
    this.#run(
      `gắn trace ${rec.kind} vào run ${rec.runId}`,
      `INSERT INTO run_traces(run_id,test_id,artifact_id,kind,created,meta_json)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(run_id,test_id,kind) DO UPDATE SET artifact_id=excluded.artifact_id, created=excluded.created, meta_json=excluded.meta_json`,
      rec.runId,
      rec.testId,
      rec.artifactId,
      rec.kind,
      rec.created,
      jsonOrNull(rec.meta),
    );
  }

  listRunTraces(runId: string): RunTraceRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM run_traces WHERE run_id=? ORDER BY test_id, kind')
      .all(runId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      runId: String(row['run_id']),
      testId: String(row['test_id']),
      artifactId: String(row['artifact_id']),
      kind: String(row['kind']),
      created: String(row['created']),
      meta: parseJson(
        (row['meta_json'] as string | null) ?? null,
        `run trace ${runId} meta`,
      ),
    }));
  }

  // training_sessions/training_events (P6.4.6 Q2=A: append-only,
  // đóng phiên một lần, xóa tường minh qua permit + audit)
  createTrainingSession(input: {
    id: string;
    scenarioId: string;
    scenarioHash: string;
    scenario: unknown;
    trainee: string;
    createdBy: string;
    createdRole: Role;
    official: boolean;
    modelApproved: boolean;
    startedWallAt?: string | undefined;
  }): TrainingSessionRecord {
    const startedWallAt = input.startedWallAt ?? this.#iso();
    this.#run(
      `tạo phiên training ${input.id}`,
      `INSERT INTO training_sessions(id,scenario_id,scenario_hash,scenario_json,trainee,created_by,created_role,state,official,model_approved,started_wall_at)
       VALUES (?,?,?,?,?,?,?,'running',?,?,?)`,
      input.id,
      input.scenarioId,
      input.scenarioHash,
      JSON.stringify(input.scenario),
      input.trainee,
      input.createdBy,
      input.createdRole,
      input.official ? 1 : 0,
      input.modelApproved ? 1 : 0,
      startedWallAt,
    );
    const rec = this.getTrainingSession(input.id);
    if (rec === undefined) throw new StoreError('STO-E004', `phiên training ${input.id} vừa tạo đã mất`);
    return rec;
  }

  getTrainingSession(id: string): TrainingSessionRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM training_sessions WHERE id=?').get(id);
    return row === undefined ? undefined : toTrainingSession(row);
  }

  listTrainingSessions(opts: {
    limit: number;
    offset: number;
    trainee?: string | undefined;
    scenarioId?: string | undefined;
    state?: TrainingSessionState | undefined;
  }): Page<TrainingSessionRecord> {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (opts.trainee !== undefined) { where.push('trainee=?'); params.push(opts.trainee); }
    if (opts.scenarioId !== undefined) { where.push('scenario_id=?'); params.push(opts.scenarioId); }
    if (opts.state !== undefined) { where.push('state=?'); params.push(opts.state); }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = (
      this.#driver.prepare(`SELECT COUNT(*) AS n FROM training_sessions ${clause}`).get(...params) as {
        n: number;
      }
    ).n;
    const rows = this.#driver
      .prepare(
        `SELECT * FROM training_sessions ${clause} ORDER BY rowid DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, opts.limit, opts.offset);
    return { items: rows.map(toTrainingSession), total, limit: opts.limit, offset: opts.offset };
  }

  /**
   * Thêm sự kiện vào phiên đang chạy. eventId trùng trong cùng phiên
   * → trả {inserted:false} (replay/journal gửi lại không nhân đôi),
   * không ném lỗi; phiên đã đóng → trigger STO-E002.
   */
  appendTrainingEvent(input: TrainingEventAppendInput): { inserted: boolean; seq: number } {
    let out = { inserted: false, seq: -1 };
    this.#driver.transaction(() => {
      out = this.#appendTrainingEventOne(input);
    });
    return out;
  }

  /**
   * Thêm cả lô sự kiện trong MỘT transaction: lỗi giữa lô (trigger
   * phiên đã đóng, DB) rollback toàn lô — không ghi một phần.
   */
  appendTrainingEventBatch(
    inputs: ReadonlyArray<TrainingEventAppendInput>,
  ): Array<{ inserted: boolean; seq: number }> {
    let out: Array<{ inserted: boolean; seq: number }> = [];
    this.#driver.transaction(() => {
      out = inputs.map((input) => this.#appendTrainingEventOne(input));
    });
    return out;
  }

  #appendTrainingEventOne(input: TrainingEventAppendInput): { inserted: boolean; seq: number } {
    if (input.eventId !== undefined) {
      const dup = this.#driver
        .prepare('SELECT seq FROM training_events WHERE session_id=? AND event_id=?')
        .get(input.sessionId, input.eventId) as { seq: number } | undefined;
      if (dup !== undefined) {
        return { inserted: false, seq: dup.seq };
      }
    }
    const row = this.#driver
      .prepare('SELECT COALESCE(MAX(seq),-1) AS m FROM training_events WHERE session_id=?')
      .get(input.sessionId) as { m: number };
    const seq = row.m + 1;
    this.#run(
      `thêm sự kiện training phiên ${input.sessionId}`,
      'INSERT INTO training_events(session_id,seq,event_id,sim_ms,kind,payload_json,wall_at) VALUES (?,?,?,?,?,?,?)',
      input.sessionId,
      seq,
      input.eventId ?? null,
      input.simMs,
      input.kind,
      JSON.stringify(input.payload),
      input.wallAt ?? this.#iso(),
    );
    return { inserted: true, seq };
  }

  listTrainingEvents(sessionId: string): TrainingEventRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM training_events WHERE session_id=? ORDER BY seq')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      sessionId: String(row['session_id']),
      seq: Number(row['seq']),
      eventId: (row['event_id'] as string | null) ?? undefined,
      simMs: Number(row['sim_ms']),
      kind: row['kind'] as TrainingEventRecord['kind'],
      payload: parseJson(
        (row['payload_json'] as string | null) ?? null,
        `training_events ${sessionId}/${String(row['seq'])} payload`,
      ),
      wallAt: String(row['wall_at']),
    }));
  }

  /** Đóng phiên finished một lần; đã đóng → trả bản hiện có (idempotent). */
  finishTrainingSession(input: {
    id: string;
    verdict: 'pass' | 'fail';
    scorePercent: number;
    result: unknown;
    resultHash: string;
    endedWallAt?: string | undefined;
  }): { session: TrainingSessionRecord; alreadyFinished: boolean } {
    const existing = this.getTrainingSession(input.id);
    if (existing === undefined) {
      throw new StoreError('STO-E004', `phiên training ${input.id} không tồn tại`);
    }
    if (existing.state !== 'running') return { session: existing, alreadyFinished: true };
    this.#run(
      `đóng phiên training ${input.id}`,
      `UPDATE training_sessions SET state='finished', ended_wall_at=?, verdict=?, score_percent=?, result_json=?, result_hash=?
       WHERE id=? AND state='running'`,
      input.endedWallAt ?? this.#iso(),
      input.verdict,
      input.scorePercent,
      JSON.stringify(input.result),
      input.resultHash,
      input.id,
    );
    const rec = this.getTrainingSession(input.id);
    if (rec === undefined) throw new StoreError('STO-E004', `phiên training ${input.id} vừa đóng đã mất`);
    return { session: rec, alreadyFinished: false };
  }

  abortTrainingSession(id: string, endedWallAt?: string): TrainingSessionRecord {
    const existing = this.getTrainingSession(id);
    if (existing === undefined) throw new StoreError('STO-E004', `phiên training ${id} không tồn tại`);
    if (existing.state !== 'running') return existing;
    this.#run(
      `hủy phiên training ${id}`,
      `UPDATE training_sessions SET state='aborted', ended_wall_at=? WHERE id=? AND state='running'`,
      endedWallAt ?? this.#iso(),
      id,
    );
    const rec = this.getTrainingSession(id);
    if (rec === undefined) throw new StoreError('STO-E004', `phiên training ${id} vừa hủy đã mất`);
    return rec;
  }

  /**
   * Xóa tường minh một phiên + sự kiện: permit + audit + xóa + tiêu
   * hủy permit trong một transaction (engineer + lý do ở tầng service).
   */
  deleteTrainingSession(input: {
    id: string;
    actor: string;
    role: Role;
    reason: string;
  }): boolean {
    let deleted = false;
    this.#driver.transaction(() => {
      const existing = this.getTrainingSession(input.id);
      if (existing === undefined) return;
      this.#run(
        'permit xóa training',
        'INSERT INTO training_delete_permits(id,actor,at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET actor=excluded.actor, at=excluded.at',
        input.actor,
        this.#iso(),
      );
      this.appendAudit({
        actor: input.actor,
        role: input.role,
        action: 'training.session.deleted',
        entity: `training_sessions/${input.id}`,
        detail: {
          reason: input.reason,
          scenarioId: existing.scenarioId,
          trainee: existing.trainee,
          state: existing.state,
          official: existing.official,
          verdict: existing.verdict ?? null,
          scorePercent: existing.scorePercent ?? null,
          resultHash: existing.resultHash ?? null,
        },
      });
      // Hàng con v12 xóa cùng permit/transaction (FK session_id).
      this.#run('xóa lệnh training', 'DELETE FROM training_commands WHERE session_id=?', input.id);
      this.#run('xóa checkpoint training', 'DELETE FROM training_checkpoints WHERE session_id=?', input.id);
      this.#run('xóa nhận xét training', 'DELETE FROM training_comments WHERE session_id=?', input.id);
      this.#run('xóa debrief training', 'DELETE FROM training_debriefs WHERE session_id=?', input.id);
      this.#run('xóa origin training', 'DELETE FROM training_session_origins WHERE session_id=?', input.id);
      this.#run('xóa sự kiện training', 'DELETE FROM training_events WHERE session_id=?', input.id);
      this.#run('xóa phiên training', 'DELETE FROM training_sessions WHERE id=?', input.id);
      this.#run('tiêu hủy permit xóa training', 'DELETE FROM training_delete_permits WHERE id=1');
      deleted = true;
    });
    return deleted;
  }

  // training_commands/checkpoints/comments/debriefs/origins (v12,
  // P6.4.7 Q2/Q3=A: append-only, khử trùng commandId, xóa permit).
  // Danh sách sắp theo rowid (thứ tự chèn thật): wall_at cùng ms +
  // id UUID ngẫu nhiên sẽ đảo freeze/unfreeze, trigger/skip, bản
  // debrief mới nhất (probe gate P6.4.7).
  appendTrainingCommand(input: {
    id: string;
    sessionId: string;
    commandId: string;
    kind: TrainingCommandKind;
    simMs: number;
    actor: string;
    role: Role | 'system';
    payload: unknown;
    payloadHash: string;
    wallAt?: string | undefined;
  }): { record: TrainingCommandRecord; inserted: boolean } {
    const existing = this.#driver
      .prepare('SELECT * FROM training_commands WHERE session_id=? AND command_id=?')
      .get(input.sessionId, input.commandId) as Record<string, unknown> | undefined;
    if (existing !== undefined) return { record: toTrainingCommand(existing), inserted: false };
    this.#run(
      `ghi lệnh training phiên ${input.sessionId}`,
      'INSERT INTO training_commands(id,session_id,command_id,kind,sim_ms,actor,role,payload_json,payload_hash,wall_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      input.id, input.sessionId, input.commandId, input.kind, input.simMs,
      input.actor, input.role, JSON.stringify(input.payload), input.payloadHash,
      input.wallAt ?? this.#iso(),
    );
    const row = this.#driver
      .prepare('SELECT * FROM training_commands WHERE id=?')
      .get(input.id) as Record<string, unknown>;
    return { record: toTrainingCommand(row), inserted: true };
  }

  listTrainingCommands(sessionId: string): TrainingCommandRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM training_commands WHERE session_id=? ORDER BY rowid')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toTrainingCommand);
  }

  createTrainingCheckpoint(input: {
    id: string;
    sessionId: string;
    label: string;
    simMs: number;
    snapshot: unknown;
    scenarioHash: string;
    eventsHash: string;
    eventCount: number;
    liveScore: unknown;
    checkpointHash: string;
    createdBy: string;
    createdRole: Role;
    wallAt?: string | undefined;
  }): TrainingCheckpointRecord {
    this.#run(
      `tạo checkpoint training ${input.id}`,
      `INSERT INTO training_checkpoints(id,session_id,label,sim_ms,snapshot_json,scenario_hash,events_hash,event_count,live_score_json,checkpoint_hash,created_by,created_role,wall_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      input.id, input.sessionId, input.label, input.simMs,
      JSON.stringify(input.snapshot), input.scenarioHash, input.eventsHash,
      input.eventCount, JSON.stringify(input.liveScore), input.checkpointHash,
      input.createdBy, input.createdRole, input.wallAt ?? this.#iso(),
    );
    const rec = this.getTrainingCheckpoint(input.id);
    if (rec === undefined) throw new StoreError('STO-E004', `checkpoint training ${input.id} vừa tạo đã mất`);
    return rec;
  }

  getTrainingCheckpoint(id: string): TrainingCheckpointRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM training_checkpoints WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toTrainingCheckpoint(row);
  }

  listTrainingCheckpoints(sessionId: string): TrainingCheckpointRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM training_checkpoints WHERE session_id=? ORDER BY rowid')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toTrainingCheckpoint);
  }

  appendTrainingComment(input: {
    id: string;
    sessionId: string;
    author: string;
    role: Role;
    body: string;
    wallAt?: string | undefined;
  }): TrainingCommentRecord {
    const wallAt = input.wallAt ?? this.#iso();
    this.#run(
      `nhận xét training phiên ${input.sessionId}`,
      'INSERT INTO training_comments(id,session_id,author,role,body,wall_at) VALUES (?,?,?,?,?,?)',
      input.id, input.sessionId, input.author, input.role, input.body, wallAt,
    );
    return { ...input, wallAt };
  }

  listTrainingComments(sessionId: string): TrainingCommentRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM training_comments WHERE session_id=? ORDER BY rowid')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row['id']),
      sessionId: String(row['session_id']),
      author: String(row['author']),
      role: row['role'] as Role,
      body: String(row['body']),
      wallAt: String(row['wall_at']),
    }));
  }

  createTrainingDebrief(input: {
    id: string;
    sessionId: string;
    payload: unknown;
    payloadHash: string;
    html: string;
    htmlHash: string;
    resultHash: string;
    eventsHash: string;
    commentsCount: number;
    generatedBy: string;
    generatedRole: Role;
    wallAt?: string | undefined;
  }): TrainingDebriefRecord {
    this.#run(
      `sinh debrief training ${input.id}`,
      `INSERT INTO training_debriefs(id,session_id,payload_json,payload_hash,html,html_hash,result_hash,events_hash,comments_count,generated_by,generated_role,wall_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      input.id, input.sessionId, JSON.stringify(input.payload), input.payloadHash,
      input.html, input.htmlHash, input.resultHash, input.eventsHash,
      input.commentsCount, input.generatedBy, input.generatedRole,
      input.wallAt ?? this.#iso(),
    );
    const rec = this.getTrainingDebrief(input.id);
    if (rec === undefined) throw new StoreError('STO-E004', `debrief training ${input.id} vừa sinh đã mất`);
    return rec;
  }

  getTrainingDebrief(id: string): TrainingDebriefRecord | undefined {
    const row = this.#driver.prepare('SELECT * FROM training_debriefs WHERE id=?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row === undefined ? undefined : toTrainingDebrief(row);
  }

  listTrainingDebriefs(sessionId: string): TrainingDebriefRecord[] {
    const rows = this.#driver
      .prepare('SELECT * FROM training_debriefs WHERE session_id=? ORDER BY rowid')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map(toTrainingDebrief);
  }

  setTrainingSessionOrigin(input: {
    sessionId: string;
    parentSessionId: string;
    checkpointId: string;
    wallAt?: string | undefined;
  }): TrainingSessionOriginRecord {
    const wallAt = input.wallAt ?? this.#iso();
    this.#run(
      `ghi origin phiên nhánh training ${input.sessionId}`,
      'INSERT INTO training_session_origins(session_id,parent_session_id,checkpoint_id,wall_at) VALUES (?,?,?,?)',
      input.sessionId, input.parentSessionId, input.checkpointId, wallAt,
    );
    return { ...input, wallAt };
  }

  getTrainingSessionOrigin(sessionId: string): TrainingSessionOriginRecord | undefined {
    const row = this.#driver
      .prepare('SELECT * FROM training_session_origins WHERE session_id=?')
      .get(sessionId) as Record<string, unknown> | undefined;
    if (row === undefined) return undefined;
    return {
      sessionId: String(row['session_id']),
      parentSessionId: String(row['parent_session_id']),
      checkpointId: String(row['checkpoint_id']),
      wallAt: String(row['wall_at']),
    };
  }

  /** Xóa tường minh checkpoint/debrief: permit + audit + xóa một transaction. */
  deleteTrainingCheckpoint(input: {
    id: string;
    actor: string;
    role: Role;
    reason: string;
  }): boolean {
    return this.#deleteTrainingChild('training_checkpoints', 'checkpoint', input);
  }

  deleteTrainingDebrief(input: {
    id: string;
    actor: string;
    role: Role;
    reason: string;
  }): boolean {
    return this.#deleteTrainingChild('training_debriefs', 'debrief', input);
  }

  #deleteTrainingChild(
    table: 'training_checkpoints' | 'training_debriefs',
    label: string,
    input: { id: string; actor: string; role: Role; reason: string },
  ): boolean {
    let deleted = false;
    this.#driver.transaction(() => {
      const existing = this.#driver
        .prepare(`SELECT id, session_id FROM ${table} WHERE id=?`)
        .get(input.id) as { id: string; session_id: string } | undefined;
      if (existing === undefined) return;
      this.#run(
        'permit xóa training',
        'INSERT INTO training_delete_permits(id,actor,at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET actor=excluded.actor, at=excluded.at',
        input.actor,
        this.#iso(),
      );
      this.appendAudit({
        actor: input.actor,
        role: input.role,
        action: `training.${label}.deleted`,
        entity: `${table}/${input.id}`,
        detail: { reason: input.reason, sessionId: existing.session_id },
      });
      this.#run(`xóa ${label} training`, `DELETE FROM ${table} WHERE id=?`, input.id);
      this.#run('tiêu hủy permit xóa training', 'DELETE FROM training_delete_permits WHERE id=1');
      deleted = true;
    });
    return deleted;
  }

}

function toBaseline(row: Record<string, unknown>): BaselineRecord {
  const id = String(row['id']);
  return {
    id,
    label: String(row['label']),
    created: String(row['created']),
    actor: (row['actor'] as string | null) ?? undefined,
    role:
      row['role'] === null || row['role'] === undefined
        ? undefined
        : roleSchema.parse(row['role']),
    projectHash: String(row['project_hash']),
    files: parseJson((row['files_json'] as string | null) ?? null, `baseline ${id} files`),
    programId: parseJson(
      (row['program_id_json'] as string | null) ?? null,
      `baseline ${id} programId`,
    ),
    toolVersions: parseJson(
      (row['tool_versions_json'] as string | null) ?? null,
      `baseline ${id} toolVersions`,
    ),
    notes: (row['notes'] as string | null) ?? undefined,
    locked: Number(row['locked']) === 1,
    signed: parseJson((row['signed_json'] as string | null) ?? null, `baseline ${id} signed`),
    supersedesId: (row['supersedes_id'] as string | null) ?? undefined,
    definitionHash: (row['definition_hash'] as string | null) ?? undefined,
    gateRunId: (row['gate_run_id'] as string | null) ?? undefined,
    gateVerdict: (row['gate_verdict'] as BaselineGateVerdict | null) ?? undefined,
    gitCommit: (row['git_commit'] as string | null) ?? undefined,
    gitDirty:
      row['git_dirty'] === null || row['git_dirty'] === undefined
        ? undefined
        : Number(row['git_dirty']) === 1,
  };
}

function toFatResult(row: Record<string, unknown>): FatResultRecord {
  const id = String(row['id']);
  return {
    id,
    sessionId: String(row['session_id']),
    stepId: String(row['step_id']),
    status: String(row['status']),
    byName: String(row['by_name']),
    byRole: roleSchema.parse(row['by_role']),
    at: String(row['at']),
    runId: (row['run_id'] as string | null) ?? undefined,
    comment: (row['comment'] as string | null) ?? undefined,
    evidence: parseJson((row['evidence_json'] as string | null) ?? null, `fat result ${id} evidence`),
    supersedesId: (row['supersedes_id'] as string | null) ?? undefined,
    value: parseJson((row['value_json'] as string | null) ?? null, `fat result ${id} value`),
    witness: parseJson((row['witness_json'] as string | null) ?? null, `fat result ${id} witness`),
  };
}

function toFatSession(row: Record<string, unknown>): FatSessionRecord {
  const id = String(row['id']);
  return {
    id,
    procedureId: String(row['procedure_id']),
    procedureVersion: (row['procedure_version'] as string | null) ?? undefined,
    kind: String(row['kind']),
    baselineId: (row['baseline_id'] as string | null) ?? undefined,
    state: String(row['state']),
    started: (row['started'] as string | null) ?? undefined,
    ended: (row['ended'] as string | null) ?? undefined,
    participants: parseJson(
      (row['participants_json'] as string | null) ?? null,
      `phiên FAT ${id} participants`,
    ),
    procedureHash: (row['procedure_hash'] as string | null) ?? undefined,
    snapshotArtifact: (row['snapshot_artifact'] as string | null) ?? undefined,
    definitionHash: (row['definition_hash'] as string | null) ?? undefined,
    parentSessionId: (row['parent_session_id'] as string | null) ?? undefined,
    createdBy: (row['created_by'] as string | null) ?? undefined,
  };
}

function toFatDeviation(row: Record<string, unknown>): FatDeviationRecord {
  return {
    id: String(row['id']),
    sessionId: String(row['session_id']),
    stepId: String(row['step_id']),
    resultId: String(row['result_id']),
    reason: String(row['reason']),
    createdBy: String(row['created_by']),
    createdRole: roleSchema.parse(row['created_role']),
    created: String(row['created']),
    decision: (row['decision'] as 'approved' | 'rejected' | null) ?? undefined,
    decidedBy: (row['decided_by'] as string | null) ?? undefined,
    decidedRole:
      row['decided_role'] === null || row['decided_role'] === undefined
        ? undefined
        : roleSchema.parse(row['decided_role']),
    decidedAt: (row['decided_at'] as string | null) ?? undefined,
    decisionReason: (row['decision_reason'] as string | null) ?? undefined,
  };
}

function toSignature(row: Record<string, unknown>): SignatureRecord {
  return {
    id: String(row['id']),
    sessionId: String(row['session_id']),
    name: String(row['name']),
    role: roleSchema.parse(row['role']),
    company: (row['company'] as string | null) ?? undefined,
    at: String(row['at']),
    statement: String(row['statement']),
    hash: String(row['hash']),
    supersedesId: (row['supersedes_id'] as string | null) ?? undefined,
    contentHash: (row['content_hash'] as string | null) ?? undefined,
    statementVersion:
      row['statement_version'] === null || row['statement_version'] === undefined
        ? undefined
        : Number(row['statement_version']),
  };
}

function toFatWitnessConfirmation(
  row: Record<string, unknown>,
): FatWitnessConfirmationRecord {
  return {
    id: String(row['id']),
    sessionId: String(row['session_id']),
    stepId: String(row['step_id']),
    resultId: String(row['result_id']),
    decision: row['decision'] as 'confirmed' | 'withdrawn',
    reason: (row['reason'] as string | null) ?? undefined,
    comment: (row['comment'] as string | null) ?? undefined,
    byName: String(row['by_name']),
    byRole: roleSchema.parse(row['by_role']),
    at: String(row['at']),
    supersedesId: (row['supersedes_id'] as string | null) ?? undefined,
  };
}

function toPunchItem(row: Record<string, unknown>): PunchItemRecord {
  const id = String(row['id']);
  return {
    id,
    title: String(row['title']),
    severity: String(row['severity']),
    status: String(row['status']),
    source: parseJson((row['source_json'] as string | null) ?? null, `punch ${id} source`),
    assignee: (row['assignee'] as string | null) ?? undefined,
    due: (row['due'] as string | null) ?? undefined,
    created: String(row['created']),
    closed: (row['closed'] as string | null) ?? undefined,
    description: (row['description'] as string | null) ?? undefined,
    evidence: parseJson((row['evidence_json'] as string | null) ?? null, `punch ${id} evidence`),
    waiver: parseJson((row['waiver_json'] as string | null) ?? null, `punch ${id} waiver`),
  };
}

function toRun(row: Record<string, unknown>): RunRecord {
  const id = String(row['id']);
  const numOrUndef = (v: unknown): number | undefined =>
    v === null || v === undefined ? undefined : Number(v);
  const setIds = parseJson((row['set_ids_json'] as string | null) ?? null, `run ${id} setIds`);
  return {
    id,
    kind: row['kind'] as RunKind,
    baselineId: (row['baseline_id'] as string | null) ?? undefined,
    controllerMode: (row['controller_mode'] as string | null) ?? undefined,
    seed: numOrUndef(row['seed']),
    started: (row['started'] as string | null) ?? undefined,
    ended: (row['ended'] as string | null) ?? undefined,
    status: String(row['status']),
    summary: parseJson((row['summary_json'] as string | null) ?? null, `run ${id} summary`),
    resultsHash: (row['results_hash'] as string | null) ?? undefined,
    actor: (row['actor'] as string | null) ?? undefined,
    role:
      row['role'] === null || row['role'] === undefined
        ? undefined
        : roleSchema.parse(row['role']),
    projectHash: (row['project_hash'] as string | null) ?? undefined,
    gitCommit: (row['git_commit'] as string | null) ?? undefined,
    gitDirty:
      row['git_dirty'] === null || row['git_dirty'] === undefined
        ? undefined
        : Number(row['git_dirty']) === 1,
    setIds: Array.isArray(setIds) ? setIds.map(String) : undefined,
    selection: parseJson((row['selection_json'] as string | null) ?? null, `run ${id} selection`),
    gateVerdict: (row['gate_verdict'] as GateVerdict | null) ?? undefined,
    gateDetail: parseJson((row['gate_detail_json'] as string | null) ?? null, `run ${id} gateDetail`),
    resultsArtifact: (row['results_artifact'] as string | null) ?? undefined,
    source: (row['source'] as RunSource | null) ?? undefined,
  };
}

function toRunTest(row: Record<string, unknown>): RunTestRecord {
  const numOrUndef = (v: unknown): number | undefined =>
    v === null || v === undefined ? undefined : Number(v);
  return {
    runId: String(row['run_id']),
    testId: String(row['test_id']),
    suite: (row['suite'] as string | null) ?? undefined,
    file: (row['file'] as string | null) ?? undefined,
    status: row['status'] as RunTestStatus,
    simMs: numOrUndef(row['sim_ms']),
    wallMs: numOrUndef(row['wall_ms']),
    hash: (row['hash'] as string | null) ?? undefined,
    generated: parseJson((row['generated_json'] as string | null) ?? null, 'run test generated'),
    requirement: parseJson((row['requirement_json'] as string | null) ?? null, 'run test requirement'),
    detail: parseJson((row['detail_json'] as string | null) ?? null, 'run test detail'),
  };
}

function toRunExpectation(row: Record<string, unknown>): RunExpectationRecord {
  const numOrUndef = (v: unknown): number | undefined =>
    v === null || v === undefined ? undefined : Number(v);
  return {
    runId: String(row['run_id']),
    testId: String(row['test_id']),
    idx: Number(row['idx']),
    status: String(row['status']),
    kind: (row['kind'] as string | null) ?? undefined,
    expr: (row['expr'] as string | null) ?? undefined,
    message: (row['message'] as string | null) ?? undefined,
    armedMs: numOrUndef(row['armed_ms']),
    deadlineMs: numOrUndef(row['deadline_ms']),
    resolvedMs: numOrUndef(row['resolved_ms']),
    timeToMs: numOrUndef(row['time_to_ms']),
    ceCell: parseJson((row['ce_cell_json'] as string | null) ?? null, 'run expectation ceCell'),
    requirement: parseJson((row['requirement_json'] as string | null) ?? null, 'run expectation requirement'),
    observed: parseJson((row['observed_json'] as string | null) ?? null, 'run expectation observed'),
  };
}

function toWaiver(row: Record<string, unknown>): GateWaiverRecord {
  return {
    id: String(row['id']),
    scopeKind: row['scope_kind'] as WaiverScopeKind,
    scopeKey: String(row['scope_key']),
    reason: String(row['reason']),
    actor: String(row['actor']),
    role: roleSchema.parse(row['role']),
    created: String(row['created']),
    expires: String(row['expires']),
    revokedAt: (row['revoked_at'] as string | null) ?? undefined,
    revokedBy: (row['revoked_by'] as string | null) ?? undefined,
    revokeReason: (row['revoke_reason'] as string | null) ?? undefined,
  };
}

function toRecording(row: Record<string, unknown>): RecordingRecord {
  const id = String(row['id']);
  const numOrUndef = (v: unknown): number | undefined =>
    v === null || v === undefined ? undefined : Number(v);
  return {
    id,
    runId: (row['run_id'] as string | null) ?? undefined,
    kind: String(row['kind']),
    artifactId: (row['artifact_id'] as string | null) ?? undefined,
    label: (row['label'] as string | null) ?? undefined,
    projectHash: String(row['project_hash']),
    seed: Number(row['seed']),
    stepMs: Number(row['step_ms']),
    startStep: Number(row['start_step']),
    endStep: numOrUndef(row['end_step']),
    totalSteps: numOrUndef(row['total_steps']),
    eventCount: Number(row['event_count']),
    traceHash: (row['trace_hash'] as string | null) ?? undefined,
    deterministic: Number(row['deterministic']) === 1,
    created: String(row['created']),
    ended: (row['ended'] as string | null) ?? undefined,
    meta: parseJson((row['meta_json'] as string | null) ?? null, `recording ${id} meta`),
  };
}

function toMutationResult(row: Record<string, unknown>): MutationResultRecord {
  const numOrUndef = (v: unknown): number | undefined =>
    v === null || v === undefined ? undefined : Number(v);
  return {
    runId: String(row['run_id']),
    mutantId: String(row['mutant_id']),
    operator: row['operator'] as MutationOperator,
    file: String(row['file']),
    line: Number(row['line']),
    col: Number(row['col']),
    description: String(row['description']),
    spliceOffset: Number(row['splice_offset']),
    spliceLength: Number(row['splice_length']),
    original: String(row['original']),
    replacement: String(row['replacement']),
    status: row['status'] as MutationResultStatus,
    exitCode: numOrUndef(row['exit_code']),
    failedTests: numOrUndef(row['failed_tests']),
    wallMs: numOrUndef(row['wall_ms']),
    reason: (row['reason'] as string | null) ?? undefined,
  };
}

function toMutationClassification(
  row: Record<string, unknown>,
): MutationClassificationRecord {
  return {
    id: String(row['id']),
    runId: String(row['run_id']),
    mutantId: String(row['mutant_id']),
    kind: row['kind'] as MutationClassificationKind,
    reason: String(row['reason']),
    actor: String(row['actor']),
    role: roleSchema.parse(row['role']),
    at: String(row['at']),
    supersedesId: (row['supersedes_id'] as string | null) ?? undefined,
  };
}
