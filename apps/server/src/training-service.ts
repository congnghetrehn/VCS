// TrainingService — @vcs/server (M6 §10.5 TR-01…TR-04, P6.4.6 +
// P6.4.7 Q1–Q3=A, docs/plans/P6.4.7.md). Định nghĩa file YAML/git
// trong training/, kết quả DB migration v11 + lệnh/checkpoint/
// nhận xét/debrief v12 append-only. Nạp lại từ đĩa mỗi snapshot;
// ghi etag + atomic + guard symlink/traversal; chấm điểm thuần
// @vcs/training theo sim time. P6.4.7: nguồn sự kiện tin cậy
// (trainee chỉ HMI thô, hệ thống tự nối operator log/alarm history/
// journal), ẩn đáp án mọi đường ra cho trainee, instructor station
// qua sim hooks thật (tiêm lỗi/freeze/snapshot/gương), checkpoint
// nhánh + debrief verify hash.

import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import {
  EMPTY_TRAINING_ACTIONS,
  TRAINING_ID_RE,
  TRN_CATALOG,
  UNAPPROVED_TRAINING_MODEL,
  can,
  diag,
  parseTrainingActionsYaml,
  parseTrainingModelYaml,
  parseTrainingScenarioYaml,
  trainingEventSchema,
  trainingScenarioSchema,
  trainingReferenceDiagnostics,
  type Diagnostic,
  type Role,
  type TrainingActionsFile,
  type TrainingEvent,
  type TrainingModelFile,
  type TrainingScenario,
} from '@vcs/schemas';
import {
  redactScenarioForTrainee,
  redactScoreForTrainee,
  renderTrainingDebriefHtml,
  resolveTrainingAction,
  scoreTraining,
  trainingCanonicalJson,
  trainingCheckpointCanonical,
  trainingDebriefCanonical,
  trainingEventsCanonical,
  trainingFrozen,
  trainingTimelineDue,
  trainingTimelineStates,
  type TrainingCommandLike,
  type TrainingDebriefData,
  type TrainingRawInput,
  type TrainingScoreResult,
  type TrainingTimelineState,
} from '@vcs/training';
import type {
  StoreRepo,
  TrainingCheckpointRecord,
  TrainingCommandRecord,
  TrainingCommentRecord,
  TrainingDebriefRecord,
  TrainingSessionOriginRecord,
  TrainingSessionRecord,
} from '@vcs/store';
import type { AuditSink, AuthContext } from './auth.js';

export class TrainingServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    super(diagnostics[0]?.message ?? 'training error');
    this.name = 'TrainingServiceError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
}

function trnDiag(code: string, message: string, file?: string): Diagnostic {
  return diag(
    code,
    'error',
    message,
    file !== undefined ? { file } : undefined,
    TRN_CATALOG.get(code)?.hint,
  );
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export interface TrainingScenarioEntry {
  scenario: TrainingScenario;
  path: string;
  etag: string;
}

export interface TrainingSnapshot {
  /** true khi bản trả cho trainee đã ẩn đáp án (Q1=A). */
  redacted?: boolean;
  model: TrainingModelFile;
  modelEtag: string | null;
  /** Chưa duyệt → phiên practice không phải bằng chứng chính thức. */
  officialAllowed: boolean;
  actions: TrainingActionsFile;
  actionsEtag: string | null;
  scenarios: TrainingScenarioEntry[];
  diagnostics: Diagnostic[];
}

export type TrainingSimResult =
  | { ok: true; id?: string | undefined }
  | { ok: false; code: string; message: string };

/**
 * Hook sim thật do ProjectSession tiêm (SimulationService +
 * AlarmService): tiêm lỗi qua journal plant, freeze pause/run,
 * snapshot/restore SimSnapshot, gương tag/alarm. Vắng hook (test
 * engine thuần/CLI) thì lệnh instructor cần sim bị 409 TRN-E008
 * nêu rõ — không giả vờ đã tiêm/freeze.
 */
export interface TrainingSimHooks {
  nowMs(): number;
  pause(): void;
  resume(): void;
  injectFault(equipment: string, fault: string): TrainingSimResult;
  clearFault(faultId: string): TrainingSimResult;
  writeTag(tag: string, value: boolean | number | string): TrainingSimResult;
  createSnapshot(): unknown;
  restoreSnapshot(snapshot: unknown): void;
  mirror(): unknown;
}

export interface TrainingServiceOptions {
  dir: string;
  repo: StoreRepo;
  audit: AuditSink;
  publish?: (topic: string, type: string, data: unknown) => void;
  sim?: TrainingSimHooks | undefined;
}

/** Operator action đã ghi bền (id operator_actions) để nối phiên. */
export interface TrainingOperatorIngest {
  id: number;
  actor: string;
  role: Role;
  kind: string;
  tag: string;
  value: boolean | number | string;
  screenId?: string | undefined;
  simMs: number;
  faceplate?: { equipment: string; command: string } | undefined;
}

/** Hàng alarms_history đã ghi bền để nối phiên. */
export interface TrainingAlarmIngest {
  id: number;
  alarmId: string;
  kind: string;
  simMs: number;
  actor?: string | undefined;
  role?: Role | undefined;
}

export type TrainingInstructorKind =
  | 'timeline.trigger'
  | 'timeline.defer'
  | 'timeline.skip'
  | 'fault.inject'
  | 'fault.clear'
  | 'source.set'
  | 'freeze'
  | 'unfreeze'
  | 'message';

export interface TrainingInstructorInput {
  commandId: string;
  kind: TrainingInstructorKind;
  simMs?: number | undefined;
  index?: number | undefined;
  deferMs?: number | undefined;
  equipment?: string | undefined;
  fault?: string | undefined;
  faultId?: string | undefined;
  tag?: string | undefined;
  value?: boolean | number | string | undefined;
  text?: string | undefined;
}

export interface TrainingCheckpointView {
  id: string;
  sessionId: string;
  label: string;
  simMs: number;
  scenarioHash: string;
  eventsHash: string;
  eventCount: number;
  checkpointHash: string;
  createdBy: string;
  createdRole: Role;
  wallAt: string;
  liveScore?: TrainingScoreResult | undefined;
}

export interface TrainingMessageView {
  id: string;
  simMs: number;
  actor: string;
  text: string;
  wallAt: string;
}

export interface TrainingDebriefSummary {
  id: string;
  sessionId: string;
  wallAt: string;
  generatedBy: string;
  commentsCount: number;
  commentsStale: boolean;
  payloadHash: string;
  htmlHash: string;
  resultHash: string;
  eventsHash: string;
}

/** Đầu vào sự kiện qua API: đã chuẩn hóa hoặc thô qua action map. */
export type TrainingEventInput =
  | TrainingEvent
  | (TrainingRawInput & {
      simMs: number;
      eventId?: string | undefined;
      actor?: string | undefined;
    });

export class TrainingService {
  readonly #opts: TrainingServiceOptions;
  #writeChain: Promise<unknown> = Promise.resolve();
  /** Tuần tự hóa ingest tự động: thứ tự operator/alarm giữ nguyên. */
  #ingestChain: Promise<unknown> = Promise.resolve();

  constructor(opts: TrainingServiceOptions) {
    this.#opts = opts;
  }

  // --- Đường dẫn an toàn ---------------------------------------------------
  /** rel trong training/ có thoát gốc dự án qua symlink không. */
  async #insideProject(relParts: string[]): Promise<boolean> {
    let rootReal: string;
    try {
      rootReal = await realpath(this.#opts.dir);
    } catch {
      return true;
    }
    let probe = join(this.#opts.dir, ...relParts);
    for (;;) {
      try {
        const real = await realpath(probe);
        const rel = relative(rootReal, real);
        return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return false;
        const parent = dirname(probe);
        if (parent === probe) return false;
        probe = parent;
      }
    }
  }

  /**
   * Thành phần nào của đường dẫn (training/, training/scenarios/,
   * file đích) là symlink/junction thì trả về đường dẫn tương đối
   * của nó. Guard gốc project thôi chưa đủ: training -> .vcs hoặc
   * scenarios -> docs vẫn nằm trong project nhưng ghi thoát khỏi
   * training/ vào file hệ thống/tài liệu (probe gate P6.4.6).
   */
  async #symlinkComponent(relParts: string[]): Promise<string | null> {
    for (let i = 1; i <= relParts.length; i += 1) {
      const parts = relParts.slice(0, i);
      try {
        const st = await lstat(join(this.#opts.dir, ...parts));
        if (st.isSymbolicLink()) return parts.join('/');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        return parts.join('/');
      }
    }
    return null;
  }

  async #readRel(
    relParts: string[],
    relPath: string,
  ): Promise<{ text: string; etag: string } | { missing: true } | { blocked: Diagnostic }> {
    const link = await this.#symlinkComponent(relParts);
    if (link !== null) {
      return {
        blocked: trnDiag('TRN-E006', `${link} là symlink/junction — bị chặn, không đọc/ghi xuyên qua`, relPath),
      };
    }
    if (!(await this.#insideProject(relParts))) {
      return {
        blocked: trnDiag('TRN-E006', `${relPath} thoát gốc dự án qua symlink — bị chặn, không đọc/ghi`, relPath),
      };
    }
    try {
      const abs = join(this.#opts.dir, ...relParts);
      const st = await lstat(abs);
      if (st.isSymbolicLink() || !st.isFile()) {
        return {
          blocked: trnDiag('TRN-E006', `${relPath} là symlink/không phải file thường — bị chặn`, relPath),
        };
      }
      const text = await readFile(abs, 'utf8');
      return { text, etag: sha256(text) };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { missing: true };
      return {
        blocked: trnDiag(
          'TRN-E001',
          `không đọc được ${relPath}: ${err instanceof Error ? err.message : String(err)}`,
          relPath,
        ),
      };
    }
  }

  // --- Nạp định nghĩa --------------------------------------------------------
  async snapshot(): Promise<TrainingSnapshot> {
    const diagnostics: Diagnostic[] = [];

    let model: TrainingModelFile = UNAPPROVED_TRAINING_MODEL;
    let modelEtag: string | null = null;
    const modelRead = await this.#readRel(['training', 'model.yaml'], 'training/model.yaml');
    if ('blocked' in modelRead) diagnostics.push(modelRead.blocked);
    else if (!('missing' in modelRead)) {
      modelEtag = modelRead.etag;
      const parsed = parseTrainingModelYaml(modelRead.text);
      if (parsed.value !== undefined) model = parsed.value;
      else diagnostics.push(...parsed.diagnostics);
    }

    let actions: TrainingActionsFile = EMPTY_TRAINING_ACTIONS;
    let actionsEtag: string | null = null;
    const actionsRead = await this.#readRel(['training', 'actions.yaml'], 'training/actions.yaml');
    if ('blocked' in actionsRead) diagnostics.push(actionsRead.blocked);
    else if (!('missing' in actionsRead)) {
      actionsEtag = actionsRead.etag;
      const parsed = parseTrainingActionsYaml(actionsRead.text);
      if (parsed.value !== undefined) actions = parsed.value;
      else diagnostics.push(...parsed.diagnostics);
    }

    const scenarios: TrainingScenarioEntry[] = [];
    const scenDirParts = ['training', 'scenarios'];
    if (!(await this.#insideProject(scenDirParts))) {
      diagnostics.push(
        trnDiag('TRN-E006', 'training/scenarios thoát gốc dự án qua symlink — bị chặn, không đọc', 'training/scenarios'),
      );
    } else {
      let names: string[] = [];
      try {
        const st = await lstat(join(this.#opts.dir, ...scenDirParts));
        if (st.isSymbolicLink() || !st.isDirectory()) {
          diagnostics.push(
            trnDiag('TRN-E006', 'training/scenarios là symlink/không phải thư mục — bị chặn', 'training/scenarios'),
          );
        } else {
          names = (await readdir(join(this.#opts.dir, ...scenDirParts)))
            .filter((n) => /\.ya?ml$/i.test(n))
            .sort();
        }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          diagnostics.push(
            trnDiag('TRN-E001', `không đọc được training/scenarios: ${err instanceof Error ? err.message : String(err)}`, 'training/scenarios'),
          );
        }
      }
      const seen = new Map<string, string>();
      for (const name of names) {
        // Chỉ file trực tiếp trong scenarios/, tên không chứa đường dẫn.
        if (name.includes('/') || name.includes('\\') || name.startsWith('.')) {
          diagnostics.push(trnDiag('TRN-E006', `tên file kịch bản '${name}' không an toàn — bỏ qua có nêu rõ`, `training/scenarios/${name}`));
          continue;
        }
        const relPath = `training/scenarios/${name}`;
        const read = await this.#readRel([...scenDirParts, name], relPath);
        if ('blocked' in read) {
          diagnostics.push(read.blocked);
          continue;
        }
        if ('missing' in read) continue;
        const parsed = parseTrainingScenarioYaml(read.text, relPath);
        if (parsed.value === undefined) {
          diagnostics.push(...parsed.diagnostics);
          continue;
        }
        const scenario = parsed.value;
        const prev = seen.get(scenario.id.toLowerCase());
        if (prev !== undefined) {
          diagnostics.push(
            trnDiag('TRN-E002', `trùng id kịch bản '${scenario.id}' ở ${relPath} và ${prev} — cả hai bị loại khỏi danh sách dùng được`, relPath),
          );
          const idx = scenarios.findIndex((s) => s.scenario.id.toLowerCase() === scenario.id.toLowerCase());
          if (idx >= 0) scenarios.splice(idx, 1);
          continue;
        }
        seen.set(scenario.id.toLowerCase(), relPath);
        const refDiags = trainingReferenceDiagnostics(scenario, actions, relPath);
        if (refDiags.length > 0) {
          diagnostics.push(...refDiags);
          continue;
        }
        scenarios.push({ scenario, path: relPath, etag: read.etag });
      }
    }

    return {
      model,
      modelEtag,
      officialAllowed: model.modelApproved,
      actions,
      actionsEtag,
      scenarios,
      diagnostics,
    };
  }

  /**
   * Snapshot theo vai (Q1=A): trainee nhận bản ẩn đáp án — kịch bản
   * redact, actions rỗng (tên action là đáp án), diagnostics rỗng
   * (message lỗi định nghĩa có thể nêu tên action/rule).
   */
  async snapshotFor(ctx: AuthContext): Promise<TrainingSnapshot> {
    const snap = await this.snapshot();
    if (ctx.role !== 'trainee') return snap;
    return {
      ...snap,
      redacted: true,
      actions: { actions: [] },
      actionsEtag: null,
      scenarios: snap.scenarios.map((e) => ({
        ...e,
        scenario: redactScenarioForTrainee(e.scenario),
      })),
      diagnostics: [],
    };
  }

  // --- Ghi định nghĩa (etag + atomic, tuần tự hóa) ---------------------------
  /** Tuần tự hóa mọi PUT định nghĩa: kiểm tra trùng/ref + etag + ghi là một khối. */
  #enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.#writeChain.then(fn);
    this.#writeChain = run.catch(() => undefined);
    return run;
  }

  /** Chỉ gọi trong #enqueueWrite (đã tuần tự hóa). */
  async #writeRel(
    relParts: string[],
    relPath: string,
    content: string,
    expectedEtag: string | null,
  ): Promise<{ etag: string }> {
    const linkBefore = await this.#symlinkComponent(relParts);
    if (linkBefore !== null) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E006', `${linkBefore} là symlink/junction — bị chặn, không ghi xuyên qua`, relPath),
      ]);
    }
    if (!(await this.#insideProject(relParts))) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E006', `${relPath} thoát gốc dự án qua symlink — bị chặn, không ghi`, relPath),
      ]);
    }
    const current = await this.#readRel(relParts, relPath);
    if ('blocked' in current) throw new TrainingServiceError(400, [current.blocked]);
    const diskEtag = 'missing' in current ? null : current.etag;
    if (diskEtag !== expectedEtag) {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E006', `${relPath} đã đổi từ lúc đọc (etag lệch) — đọc lại rồi ghi lại, chưa ghi đè`, relPath),
      ]);
    }
    const abs = join(this.#opts.dir, ...relParts);
    await mkdir(dirname(abs), { recursive: true });
    const linkAfter = await this.#symlinkComponent(relParts);
    if (linkAfter !== null) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E006', `${linkAfter} là symlink/junction — bị chặn, không ghi xuyên qua`, relPath),
      ]);
    }
    if (!(await this.#insideProject(relParts))) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E006', `${relPath} thoát gốc dự án qua symlink — bị chặn, không ghi`, relPath),
      ]);
    }
    // File đích đang là symlink thì rename sẽ thay symlink (không ghi
    // xuyên), nhưng vẫn chặn tường minh cho rõ ý định.
    try {
      const st = await lstat(abs);
      if (st.isSymbolicLink() || !st.isFile()) {
        throw new TrainingServiceError(400, [
          trnDiag('TRN-E006', `${relPath} là symlink/không phải file thường — bị chặn, không ghi`, relPath),
        ]);
      }
    } catch (err) {
      if (err instanceof TrainingServiceError) throw err;
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
    const tmp = `${abs}.tmp-${randomUUID()}`;
    await writeFile(tmp, content, 'utf8');
    await rename(tmp, abs);
    return { etag: sha256(content) };
  }

  putScenario(
    id: string,
    content: string,
    expectedEtag: string | null,
    ctx: AuthContext,
  ): Promise<{ etag: string; snapshot: TrainingSnapshot }> {
    return this.#enqueueWrite(() => this.#putScenarioLocked(id, content, expectedEtag, ctx));
  }

  putActions(
    content: string,
    expectedEtag: string | null,
    ctx: AuthContext,
  ): Promise<{ etag: string; snapshot: TrainingSnapshot }> {
    return this.#enqueueWrite(() => this.#putActionsLocked(content, expectedEtag, ctx));
  }

  putModel(
    content: string,
    expectedEtag: string | null,
    ctx: AuthContext,
  ): Promise<{ etag: string; snapshot: TrainingSnapshot }> {
    return this.#enqueueWrite(() => this.#putModelLocked(content, expectedEtag, ctx));
  }

  async #putScenarioLocked(
    id: string,
    content: string,
    expectedEtag: string | null,
    ctx: AuthContext,
  ): Promise<{ etag: string; snapshot: TrainingSnapshot }> {
    if (!TRAINING_ID_RE.test(id)) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E006', `id kịch bản '${id}' không hợp lệ — chỉ chữ/số/_/./- , không đường dẫn`),
      ]);
    }
    const relPath = `training/scenarios/${id}.yaml`;
    const parsed = parseTrainingScenarioYaml(content, relPath);
    if (parsed.value === undefined) throw new TrainingServiceError(400, parsed.diagnostics);
    if (parsed.value.id !== id) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E002', `id trong file '${parsed.value.id}' lệch id đường dẫn '${id}' — không ghi`, relPath),
      ]);
    }
    const before = await this.snapshot();
    const refDiags = trainingReferenceDiagnostics(parsed.value, before.actions, relPath);
    if (refDiags.length > 0) throw new TrainingServiceError(400, refDiags);
    const dup = before.scenarios.find(
      (s) => s.scenario.id.toLowerCase() === id.toLowerCase() && s.path !== relPath,
    );
    if (dup !== undefined) {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E002', `id kịch bản '${id}' đã có ở ${dup.path} — không tạo bản trùng`, relPath),
      ]);
    }
    const r = await this.#writeRel(['training', 'scenarios', `${id}.yaml`], relPath, content, expectedEtag);
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'training.scenario.updated',
      entity: relPath,
      detail: { scenarioId: id, etag: r.etag },
    });
    return { etag: r.etag, snapshot: await this.snapshot() };
  }

  async #putActionsLocked(
    content: string,
    expectedEtag: string | null,
    ctx: AuthContext,
  ): Promise<{ etag: string; snapshot: TrainingSnapshot }> {
    const parsed = parseTrainingActionsYaml(content);
    if (parsed.value === undefined) throw new TrainingServiceError(400, parsed.diagnostics);
    const nextActions = parsed.value;
    // Bỏ action mà kịch bản đang tham chiếu → chặn, không làm kịch bản
    // hỏng lặng sau khi ghi.
    const before = await this.snapshot();
    const refDiags = before.scenarios.flatMap((s) =>
      trainingReferenceDiagnostics(s.scenario, nextActions, s.path),
    );
    if (refDiags.length > 0) throw new TrainingServiceError(400, refDiags);
    const r = await this.#writeRel(['training', 'actions.yaml'], 'training/actions.yaml', content, expectedEtag);
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'training.actions.updated',
      entity: 'training/actions.yaml',
      detail: { actions: nextActions.actions.map((a) => a.name), etag: r.etag },
    });
    return { etag: r.etag, snapshot: await this.snapshot() };
  }

  async #putModelLocked(
    content: string,
    expectedEtag: string | null,
    ctx: AuthContext,
  ): Promise<{ etag: string; snapshot: TrainingSnapshot }> {
    const parsed = parseTrainingModelYaml(content);
    if (parsed.value === undefined) throw new TrainingServiceError(400, parsed.diagnostics);
    const r = await this.#writeRel(['training', 'model.yaml'], 'training/model.yaml', content, expectedEtag);
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: parsed.value.modelApproved ? 'training.model.approved' : 'training.model.updated',
      entity: 'training/model.yaml',
      detail: {
        modelApproved: parsed.value.modelApproved,
        approvedBy: parsed.value.approvedBy ?? null,
        approvedAt: parsed.value.approvedAt ?? null,
        etag: r.etag,
      },
    });
    return { etag: r.etag, snapshot: await this.snapshot() };
  }

  // --- Phiên -----------------------------------------------------------------
  #assertCanView(session: TrainingSessionRecord, ctx: AuthContext): void {
    if (ctx.role === 'trainee' && session.trainee !== ctx.actor) {
      throw new TrainingServiceError(403, [
        trnDiag('TRN-E003', `trainee chỉ xem phiên/điểm của mình — phiên ${session.id} không phải của '${ctx.actor}'`),
      ]);
    }
  }

  #assertCanRun(session: TrainingSessionRecord, ctx: AuthContext): void {
    if (can(ctx.role, 'manageTraining')) return;
    if (ctx.role === 'trainee' && session.trainee === ctx.actor) return;
    throw new TrainingServiceError(403, [
      trnDiag('TRN-E003', `vai '${ctx.role}' không chạy được phiên ${session.id} (trainee chỉ phiên của mình, witness chỉ xem)`),
    ]);
  }

  async createSession(
    input: { scenarioId: string; trainee?: string | undefined; official: boolean },
    ctx: AuthContext,
  ): Promise<TrainingSessionRecord> {
    let trainee: string;
    if (ctx.role === 'trainee' && input.official) {
      throw new TrainingServiceError(403, [
        trnDiag(
          'TRN-E005',
          'trainee không tự tạo phiên official — phiên chính thức do instructor/engineer tạo; trainee tự tạo chỉ practice (official=false)',
        ),
      ]);
    }
    if (ctx.role === 'trainee') {
      if (input.trainee !== undefined && input.trainee !== ctx.actor) {
        throw new TrainingServiceError(403, [
          trnDiag('TRN-E003', `trainee chỉ tạo phiên cho mình, không tạo cho '${input.trainee}'`),
        ]);
      }
      trainee = ctx.actor;
    } else if (can(ctx.role, 'manageTraining')) {
      if (input.trainee !== undefined && input.trainee.trim() === '') {
        throw new TrainingServiceError(400, [
          trnDiag('TRN-E003', 'trainee không được để trắng — khai tên học viên hoặc bỏ trống để lấy actor hiện tại'),
        ]);
      }
      trainee = input.trainee?.trim() !== undefined && input.trainee.trim() !== '' ? input.trainee.trim() : ctx.actor;
    } else {
      throw new TrainingServiceError(403, [
        trnDiag('TRN-E003', `vai '${ctx.role}' không tạo được phiên training (witness chỉ xem)`),
      ]);
    }
    const snap = await this.snapshot();
    const entry = snap.scenarios.find((s) => s.scenario.id === input.scenarioId);
    if (entry === undefined) {
      throw new TrainingServiceError(404, [
        trnDiag(
          'TRN-E002',
          `kịch bản '${input.scenarioId}' không tồn tại hoặc đang lỗi định nghĩa (xem diagnostics training)`,
        ),
      ]);
    }
    if (input.official && !snap.model.modelApproved) {
      throw new TrainingServiceError(409, [
        trnDiag(
          'TRN-E005',
          'mô hình chưa được phê duyệt (modelApproved=false) — không tạo phiên official; tạo phiên practice (official=false, không phải bằng chứng chính thức) hoặc engineer duyệt training/model.yaml trước',
          'training/model.yaml',
        ),
      ]);
    }
    const id = `tr-${randomUUID()}`;
    const session = this.#opts.repo.createTrainingSession({
      id,
      scenarioId: entry.scenario.id,
      scenarioHash: sha256(JSON.stringify(entry.scenario)),
      scenario: entry.scenario,
      trainee,
      createdBy: ctx.actor,
      createdRole: ctx.role,
      official: input.official,
      modelApproved: snap.model.modelApproved,
    });
    // Mốc sim tuyệt đối lúc tạo phiên: ingest operator/alarm/journal
    // đổi về simMs tương đối phiên từ đây (Q1=A). Phiên trước v12
    // không có lệnh này -> offset 0 như API sự kiện cũ.
    this.#opts.repo.appendTrainingCommand({
      id: `cmd-${randomUUID()}`,
      sessionId: id,
      commandId: 'session.start',
      kind: 'session.start',
      simMs: 0,
      actor: 'system',
      role: 'system',
      payload: { absSimMs: this.#opts.sim?.nowMs() ?? 0, scenarioId: entry.scenario.id, trainee },
      payloadHash: sha256(trainingCanonicalJson({ sessionId: id, kind: 'session.start' })),
    });
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'training.session.created',
      entity: `training_sessions/${id}`,
      detail: {
        scenarioId: entry.scenario.id,
        trainee,
        official: input.official,
        modelApproved: snap.model.modelApproved,
      },
    });
    this.#publish(session, 'training.session.created');
    return this.#redactSession(session, ctx);
  }

  listSessions(
    opts: { limit: number; offset: number; scenarioId?: string | undefined; state?: 'running' | 'finished' | 'aborted' | undefined },
    ctx: AuthContext,
  ): { items: TrainingSessionRecord[]; total: number; limit: number; offset: number } {
    const page = this.#opts.repo.listTrainingSessions({
      ...opts,
      ...(ctx.role === 'trainee' ? { trainee: ctx.actor } : {}),
    });
    return { ...page, items: page.items.map((it) => this.#redactSession(it, ctx)) };
  }

  #storedEvents(sessionId: string): TrainingEvent[] {
    return this.#opts.repo.listTrainingEvents(sessionId).map((r) => {
      const parsed = trainingEventSchema.safeParse(r.payload);
      if (!parsed.success) {
        throw new TrainingServiceError(500, [
          trnDiag('TRN-E004', `sự kiện đã lưu phiên ${sessionId} seq ${String(r.seq)} hỏng schema — không chấm trên dữ liệu hỏng`),
        ]);
      }
      return parsed.data;
    });
  }

  #scenarioOf(session: TrainingSessionRecord): TrainingScenario {
    // Snapshot định nghĩa lúc tạo phiên: replay chấm đúng bản đã dùng.
    // Validate lại schema thay vì cast mù: snapshot JSON hỏng trong DB
    // phải lỗi diagnostic có mã, không crash TypeError/chấm lặng
    // (probe gate P6.4.6).
    const parsed = trainingScenarioSchema.safeParse(session.scenario);
    if (!parsed.success || parsed.data.id !== session.scenarioId) {
      throw new TrainingServiceError(500, [
        trnDiag(
          'TRN-E001',
          `snapshot kịch bản của phiên ${session.id} trong DB hỏng schema/id lệch '${session.scenarioId}' — không chấm trên định nghĩa hỏng, kiểm tra DB/backup`,
        ),
      ]);
    }
    return parsed.data;
  }

  /** Kết quả đã đóng dấu trong DB: validate hình dạng, không cast mù. */
  #storedResult(session: TrainingSessionRecord): TrainingScoreResult {
    // boundary: result_json trong DB là unknown thật, có thể null/hỏng.
    const r = session.result as Partial<TrainingScoreResult> | null | undefined;
    if (
      r === undefined ||
      r === null ||
      typeof r !== 'object' ||
      (r.verdict !== 'pass' && r.verdict !== 'fail') ||
      typeof r.percent !== 'number' ||
      !Array.isArray(r.rules) ||
      typeof r.canonical !== 'string' ||
      r.scenarioId !== session.scenarioId
    ) {
      throw new TrainingServiceError(500, [
        trnDiag('TRN-E004', `kết quả đã đóng dấu của phiên ${session.id} trong DB hỏng — không trả/chấm đè kết quả rác`),
      ]);
    }
    return r as TrainingScoreResult;
  }

  sessionDetail(
    id: string,
    ctx: AuthContext,
    upToMs?: number,
  ): {
    session: TrainingSessionRecord;
    events: TrainingEvent[];
    liveScore: TrainingScoreResult;
    timelineDue: Array<{ index: number; dueMs: number; item?: TrainingScenario['timeline'][number] }>;
    commands: TrainingCommandRecord[];
    messages: TrainingMessageView[];
    timelineStates: TrainingTimelineState[];
    frozen: boolean;
    checkpoints: TrainingCheckpointView[];
    comments: TrainingCommentRecord[];
    debrief: TrainingDebriefSummary | null;
    origin: TrainingSessionOriginRecord | null;
  } {
    const session = this.#mustSession(id);
    this.#assertCanView(session, ctx);
    const events = this.#storedEvents(id);
    const scenario = this.#scenarioOf(session);
    const maxSim = events.reduce((m, e) => Math.max(m, e.simMs), 0);
    const commands = this.#opts.repo.listTrainingCommands(id);
    const isTrainee = ctx.role === 'trainee';
    const nowMs = upToMs ?? Math.max(maxSim, this.#nowRelativeMs(session));
    const comments = this.#opts.repo.listTrainingComments(id);
    const debriefs = this.#opts.repo.listTrainingDebriefs(id);
    const latestDebrief = debriefs[debriefs.length - 1];
    return {
      session: this.#redactSession(session, ctx),
      events: isTrainee ? this.#eventsForTrainee(events, session.trainee) : events,
      liveScore: this.#redactScore(
        scoreTraining(scenario, events, { finished: session.state !== 'running' }),
        ctx,
      ),
      // timelineDue.item chứa inject/instructorNote: trainee chỉ
      // nhận index/dueMs của message/end, không item đầy đủ (Q1).
      timelineDue: trainingTimelineDue(scenario, events, upToMs ?? maxSim)
        .filter((d) => !isTrainee || d.item.message !== undefined || d.item.end)
        .map((d) =>
          isTrainee ? { index: d.index, dueMs: d.dueMs } : { index: d.index, dueMs: d.dueMs, item: d.item },
        ),
      // Lệnh tiêm lỗi/timeline là đáp án vận hành: trainee không nhận
      // commands, chỉ messages đã gửi cho mình.
      commands: isTrainee ? [] : commands,
      messages: this.#messagesOf(commands),
      timelineStates: isTrainee
        ? []
        : trainingTimelineStates(scenario, events, this.#commandLikes(commands), nowMs),
      frozen: trainingFrozen(commands),
      checkpoints: this.#opts.repo
        .listTrainingCheckpoints(id)
        .map((c) => this.#checkpointView(c, ctx)),
      // Nhận xét giảng viên là ghi chú debrief: trainee chỉ thấy sau
      // khi phiên đóng (debrief rút gọn cũng chỉ sau finish); đang
      // running mà lộ có thể thành gợi ý/đáp án (probe gate P6.4.7).
      comments: isTrainee && session.state === 'running' ? [] : comments,
      debrief:
        latestDebrief === undefined
          ? null
          : this.#debriefSummary(latestDebrief, comments.length),
      origin: this.#opts.repo.getTrainingSessionOrigin(id) ?? null,
    };
  }

  #mustSession(id: string): TrainingSessionRecord {
    const session = this.#opts.repo.getTrainingSession(id);
    if (session === undefined) {
      throw new TrainingServiceError(404, [trnDiag('TRN-E003', `phiên training '${id}' không tồn tại`)]);
    }
    return session;
  }

  async appendEvents(
    id: string,
    inputs: readonly TrainingEventInput[],
    ctx: AuthContext,
  ): Promise<{ inserted: number; duplicates: number; liveScore: TrainingScoreResult }> {
    const session = this.#mustSession(id);
    this.#assertCanRun(session, ctx);
    if (session.state !== 'running') {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E003', `phiên ${id} đã ${session.state} (append-only) — không ghi thêm sự kiện, tạo phiên mới nếu chạy lại`),
      ]);
    }
    // Q1=A nguồn tin cậy: trainee không ghi sự kiện trực tiếp qua
    // API — kể cả kind "thô" tagWrite/ackAlarm/faceplate, vì khai
    // báo qua API không phải thao tác HMI thật và simMs do client
    // khai sẽ backdate được điểm response (probe gate P6.4.7).
    // Sự kiện trainee chỉ vào qua ingest tự động operator log/
    // alarm history/journal từ thao tác thật; instructor/engineer
    // ghi hộ/replay vẫn qua đường này và audit actor rõ.
    if (ctx.role === 'trainee') {
      throw new TrainingServiceError(403, [
        trnDiag(
          'TRN-E007',
          'trainee không ghi sự kiện trực tiếp qua API (kể cả tagWrite/ackAlarm/faceplate thô) — hãy thao tác HMI/faceplate/ack alarm thật, hệ thống tự nối operator log/alarm history/journal thành sự kiện; chưa ghi mục nào',
        ),
      ]);
    }
    if (inputs.length === 0 || inputs.length > 1000) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E004', `lô sự kiện phải có 1..1000 mục, nhận ${String(inputs.length)}`),
      ]);
    }
    const snap = await this.snapshot();
    const knownActions = new Set(snap.actions.actions.map((a) => a.name));
    // Validate + chuẩn hóa toàn bộ trước khi ghi: lô lỗi = không ghi mục nào.
    const normalized: TrainingEvent[] = inputs.map((input, i) => {
      const bad = (msg: string): TrainingServiceError =>
        new TrainingServiceError(400, [trnDiag('TRN-E004', `events[${String(i)}]: ${msg}`)]);
      if (!Number.isSafeInteger(input.simMs) || input.simMs < 0) {
        throw bad('simMs phải là số nguyên ≥0 (sim time, không wall-clock)');
      }
      const meta = {
        simMs: input.simMs,
        // Namespace eventId trainee: không chiếm được eventId hệ
        // thống (operator:<id>/alarm-history:<id>) để khử trùng
        // chặn sự kiện thật nối tự động sau đó.
        ...(input.eventId !== undefined
          ? {
              eventId:
                ctx.role === 'trainee'
                  ? `trainee:${ctx.actor}:${input.eventId}`
                  : input.eventId,
            }
          : {}),
        // Actor sự kiện: chỉ vai quản trị (instructor/engineer ghi hộ/
        // replay journal) mới khai actor khác; trainee bị ép actor xác
        // thực của mình — không giả mạo người thao tác (probe gate).
        actor:
          can(ctx.role, 'manageTraining') &&
          input.actor !== undefined &&
          input.actor.trim() !== ''
            ? input.actor.trim()
            : ctx.actor,
      };
      if (input.kind === 'action' || input.kind === 'alarm' || input.kind === 'tag') {
        const parsed = trainingEventSchema.safeParse({ ...input, ...meta });
        if (!parsed.success) throw bad(parsed.error.issues.map((x) => x.message).join('; '));
        if (parsed.data.kind === 'action' && !knownActions.has(parsed.data.name)) {
          throw bad(`action '${parsed.data.name}' chưa khai trong training/actions.yaml`);
        }
        return parsed.data;
      }
      const name = resolveTrainingAction(snap.actions, input);
      if (name === undefined) {
        throw bad('không khớp action nào trong training/actions.yaml — khai action map trước, không tự bịa tên từ tag');
      }
      return { kind: 'action', name, ...meta };
    });
    // Phiên có thể đã bị đóng trong lúc await snapshot ở trên: kiểm
    // lại trạng thái ngay trước khi ghi (vòng ghi đồng bộ, không chen).
    const fresh = this.#mustSession(id);
    this.#assertCanRun(fresh, ctx);
    if (fresh.state !== 'running') {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E003', `phiên ${id} đã ${fresh.state} (append-only) — không ghi thêm sự kiện, tạo phiên mới nếu chạy lại`),
      ]);
    }
    // Cả lô một transaction: lỗi giữa lô rollback toàn bộ.
    const results = this.#opts.repo.appendTrainingEventBatch(
      normalized.map((ev) => ({
        sessionId: id,
        ...(ev.eventId !== undefined ? { eventId: ev.eventId } : {}),
        simMs: ev.simMs,
        kind: ev.kind,
        payload: ev,
      })),
    );
    const inserted = results.filter((r) => r.inserted).length;
    const duplicates = results.length - inserted;
    const events = this.#storedEvents(id);
    const liveScore = this.#redactScore(
      scoreTraining(this.#scenarioOf(session), events, { finished: false }),
      ctx,
    );
    this.#publish(session, 'training.session.events');
    return { inserted, duplicates, liveScore };
  }

  async finishSession(
    id: string,
    ctx: AuthContext,
  ): Promise<{ session: TrainingSessionRecord; result: TrainingScoreResult; alreadyFinished: boolean }> {
    // Thao tác HMI/alarm đã xảy ra trước lệnh finish nhưng ingest
    // còn đang chờ đọc snapshot định nghĩa phải vào sự kiện trước
    // khi đóng dấu; không drain thì trigger chặn ghi sau đóng và
    // điểm đóng dấu thiếu thao tác cuối của trainee (probe gate).
    await this.#ingestChain;
    const session = this.#mustSession(id);
    this.#assertCanRun(session, ctx);
    if (session.state === 'aborted') {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E003', `phiên ${id} đã aborted — không chấm kết quả cho phiên đã hủy`),
      ]);
    }
    if (session.state === 'finished') {
      // Idempotent thật: trả kết quả đã đóng dấu, không chấm lại trên
      // sự kiện/snapshot (kể cả khi dữ liệu sau đó hỏng — lỗi có mã ở
      // #storedResult nếu chính kết quả đóng dấu hỏng).
      return {
        session: this.#redactSession(session, ctx),
        result: this.#redactScore(this.#storedResult(session), ctx),
        alreadyFinished: true,
      };
    }
    const events = this.#storedEvents(id);
    const result = scoreTraining(this.#scenarioOf(session), events, { finished: true });
    const { session: closed, alreadyFinished } = this.#opts.repo.finishTrainingSession({
      id,
      verdict: result.verdict,
      scorePercent: result.percent,
      result,
      resultHash: sha256(result.canonical),
    });
    if (!alreadyFinished) {
      this.#opts.audit({
        actor: ctx.actor,
        role: ctx.role,
        action: 'training.session.finished',
        entity: `training_sessions/${id}`,
        detail: {
          scenarioId: session.scenarioId,
          trainee: session.trainee,
          official: session.official,
          verdict: result.verdict,
          percent: result.percent,
          criticalViolations: result.criticalViolations,
          resultHash: closed.resultHash ?? null,
        },
      });
      this.#publish(closed, 'training.session.finished');
    }
    const stored = alreadyFinished ? this.#storedResult(closed) : result;
    return {
      session: this.#redactSession(closed, ctx),
      result: this.#redactScore(stored, ctx),
      alreadyFinished,
    };
  }

  async abortSession(id: string, ctx: AuthContext): Promise<TrainingSessionRecord> {
    await this.#ingestChain;
    const session = this.#mustSession(id);
    this.#assertCanRun(session, ctx);
    if (session.state === 'finished') {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E003', `phiên ${id} đã finished với kết quả đóng dấu — không hủy ngược được (xóa tường minh chỉ engineer + lý do)`),
      ]);
    }
    const aborted = this.#opts.repo.abortTrainingSession(id);
    if (session.state === 'running') {
      this.#opts.audit({
        actor: ctx.actor,
        role: ctx.role,
        action: 'training.session.aborted',
        entity: `training_sessions/${id}`,
        detail: { scenarioId: session.scenarioId, trainee: session.trainee, official: session.official },
      });
      this.#publish(aborted, 'training.session.aborted');
    }
    return this.#redactSession(aborted, ctx);
  }

  /**
   * Replay: chấm lại từ sự kiện DB + snapshot kịch bản, so hash với
   * kết quả đã đóng dấu. Không ghi hàng nào (không nhân đôi kết quả).
   */
  replaySession(
    id: string,
    ctx: AuthContext,
  ): {
    session: TrainingSessionRecord;
    result: TrainingScoreResult;
    replayHash: string;
    storedHash: string | null;
    matches: boolean | null;
  } {
    const session = this.#mustSession(id);
    this.#assertCanView(session, ctx);
    const events = this.#storedEvents(id);
    const result = scoreTraining(this.#scenarioOf(session), events, {
      finished: session.state !== 'running',
    });
    const replayHash = sha256(result.canonical);
    const storedHash = session.resultHash ?? null;
    return {
      session: this.#redactSession(session, ctx),
      result: this.#redactScore(result, ctx),
      replayHash,
      storedHash,
      matches: storedHash === null ? null : storedHash === replayHash,
    };
  }

  deleteSession(id: string, reason: string, ctx: AuthContext): { deleted: true } {
    if (reason.trim() === '') {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E003', 'xóa phiên training bắt buộc lý do tường minh (giữ vô hạn là mặc định)'),
      ]);
    }
    this.#mustSession(id);
    const deleted = this.#opts.repo.deleteTrainingSession({
      id,
      actor: ctx.actor,
      role: ctx.role,
      reason: reason.trim(),
    });
    if (!deleted) {
      throw new TrainingServiceError(404, [trnDiag('TRN-E003', `phiên training '${id}' không tồn tại`)]);
    }
    return { deleted: true };
  }

  // --- Ẩn đáp án + mốc sim phiên (P6.4.7 Q1=A) ------------------------------
  #redactScore(result: TrainingScoreResult, ctx: AuthContext): TrainingScoreResult {
    return ctx.role === 'trainee' ? redactScoreForTrainee(result) : result;
  }

  /**
   * Session trả ra ngoài: trainee nhận scenario đã redact + result
   * đã redact (list/detail/create/finish/replay dùng chung đường
   * này — không đường nào lộ expect/forbid/critical/canonical).
   * Result hỏng hình dạng thì bỏ hẳn với trainee, không trả thô.
   */
  #redactSession(session: TrainingSessionRecord, ctx: AuthContext): TrainingSessionRecord {
    if (ctx.role !== 'trainee') return session;
    const parsed = trainingScenarioSchema.safeParse(session.scenario);
    const scenario: unknown =
      parsed.success && parsed.data.id === session.scenarioId
        ? redactScenarioForTrainee(parsed.data)
        : { id: session.scenarioId };
    let result: unknown;
    const r = session.result as Partial<TrainingScoreResult> | null | undefined;
    if (
      r !== undefined &&
      r !== null &&
      typeof r === 'object' &&
      (r.verdict === 'pass' || r.verdict === 'fail') &&
      typeof r.percent === 'number' &&
      Array.isArray(r.rules) &&
      typeof r.canonical === 'string'
    ) {
      result = redactScoreForTrainee(r as TrainingScoreResult);
    }
    return { ...session, scenario, result };
  }

  #sessionStartAbs(sessionId: string): number {
    const start = this.#opts.repo
      .listTrainingCommands(sessionId)
      .find((c) => c.kind === 'session.start');
    const payload = start?.payload as { absSimMs?: unknown } | undefined;
    return typeof payload?.absSimMs === 'number' && Number.isFinite(payload.absSimMs)
      ? payload.absSimMs
      : 0;
  }

  #relativeMs(sessionId: string, absSimMs: number): number {
    return Math.max(0, Math.round(absSimMs - this.#sessionStartAbs(sessionId)));
  }

  /** Sự kiện ingest xảy ra trước mốc tạo phiên: không clamp về 0
   * để tính điểm tại mốc 0 cho thao tác tiền phiên (probe gate). */
  #beforeSessionStart(sessionId: string, absSimMs: number): boolean {
    return absSimMs < this.#sessionStartAbs(sessionId);
  }

  #isFrozen(sessionId: string): boolean {
    return trainingFrozen(
      this.#commandLikes(this.#opts.repo.listTrainingCommands(sessionId)),
    );
  }

  /** SimMs tương đối hiện tại; không hook sim thì mốc sự kiện cuối. */
  #nowRelativeMs(session: TrainingSessionRecord): number {
    if (this.#opts.sim !== undefined) {
      return this.#relativeMs(session.id, this.#opts.sim.nowMs());
    }
    return this.#storedEvents(session.id).reduce((m, e) => Math.max(m, e.simMs), 0);
  }

  #messagesOf(commands: readonly TrainingCommandRecord[]): TrainingMessageView[] {
    const out: TrainingMessageView[] = [];
    for (const c of commands) {
      const payload = c.payload as
        | { input?: { text?: unknown }; messageText?: unknown }
        | undefined;
      const text =
        c.kind === 'message' && typeof payload?.input?.text === 'string'
          ? payload.input.text
          : c.kind === 'timeline.trigger' && typeof payload?.messageText === 'string'
            ? payload.messageText
            : undefined;
      if (text !== undefined) {
        out.push({ id: c.id, simMs: c.simMs, actor: c.actor, text, wallAt: c.wallAt });
      }
    }
    return out;
  }

  /** Lệnh DB payload {input,result} -> dạng lõi thuần {index,deferMs}. */
  #commandLikes(commands: readonly TrainingCommandRecord[]): TrainingCommandLike[] {
    return commands.map((c) => {
      const rec =
        typeof c.payload === 'object' && c.payload !== null
          ? (c.payload as Record<string, unknown>)
          : undefined;
      return {
        kind: c.kind,
        simMs: c.simMs,
        payload: rec?.['input'] ?? c.payload,
      };
    });
  }

  /**
   * Sự kiện trainee được thấy: alarm (thấy trên HMI) + sự kiện của
   * chính mình. Tag hệ thống (điều kiện whileTag) và action người
   * khác ghi là đáp án vận hành — ẩn khỏi detail/debrief rút gọn.
   */
  #eventsForTrainee(events: readonly TrainingEvent[], trainee: string): TrainingEvent[] {
    return events.filter((ev) => ev.kind === 'alarm' || ev.actor === trainee);
  }

  #checkpointView(
    c: TrainingCheckpointRecord,
    ctx: AuthContext,
  ): TrainingCheckpointView {
    const base: TrainingCheckpointView = {
      id: c.id,
      sessionId: c.sessionId,
      label: c.label,
      simMs: c.simMs,
      scenarioHash: c.scenarioHash,
      eventsHash: c.eventsHash,
      eventCount: c.eventCount,
      checkpointHash: c.checkpointHash,
      createdBy: c.createdBy,
      createdRole: c.createdRole,
      wallAt: c.wallAt,
    };
    if (ctx.role === 'trainee') return base;
    const r = c.liveScore as Partial<TrainingScoreResult> | null | undefined;
    if (
      r !== undefined &&
      r !== null &&
      typeof r === 'object' &&
      Array.isArray(r.rules) &&
      typeof r.percent === 'number'
    ) {
      base.liveScore = r as TrainingScoreResult;
    }
    return base;
  }

  #debriefSummary(d: TrainingDebriefRecord, commentsNow: number): TrainingDebriefSummary {
    return {
      id: d.id,
      sessionId: d.sessionId,
      wallAt: d.wallAt,
      generatedBy: d.generatedBy,
      commentsCount: d.commentsCount,
      commentsStale: commentsNow !== d.commentsCount,
      payloadHash: d.payloadHash,
      htmlHash: d.htmlHash,
      resultHash: d.resultHash,
      eventsHash: d.eventsHash,
    };
  }

  #assertInstruct(ctx: AuthContext): void {
    if (!can(ctx.role, 'instructTraining')) {
      throw new TrainingServiceError(403, [
        trnDiag(
          'TRN-E008',
          `vai '${ctx.role}' không điều khiển được phiên training từ instructor station (chỉ engineer/instructor; witness xem gương, trainee chỉ HMI thô)`,
        ),
      ]);
    }
  }

  #runningSessions(): TrainingSessionRecord[] {
    return this.#opts.repo.listTrainingSessions({
      limit: 500,
      offset: 0,
      state: 'running',
    }).items;
  }

  #latestRunningForTrainee(trainee: string): TrainingSessionRecord | undefined {
    return this.#opts.repo.listTrainingSessions({
      limit: 1,
      offset: 0,
      trainee,
      state: 'running',
    }).items[0];
  }

  /** Trainee đang có phiên running của mình (ack alarm hẹp + kiosk). */
  hasRunningSessionForTrainee(actor: string): boolean {
    return this.#latestRunningForTrainee(actor) !== undefined;
  }

  /**
   * Trạng thái kiosk shell (Q2=A): trainee có phiên running thì khóa
   * vào HMI/training/help; phiên xong/abort hoặc vai khác mở khóa —
   * không khóa cứng người dùng.
   */
  kioskState(ctx: AuthContext): {
    locked: boolean;
    sessionId: string | null;
    scenarioId: string | null;
  } {
    if (ctx.role !== 'trainee') return { locked: false, sessionId: null, scenarioId: null };
    const session = this.#latestRunningForTrainee(ctx.actor);
    return session === undefined
      ? { locked: false, sessionId: null, scenarioId: null }
      : { locked: true, sessionId: session.id, scenarioId: session.scenarioId };
  }

  // --- Nối tự động operator log / alarm history / journal (Q1=A) ------------
  #enqueueIngest<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.#ingestChain.then(fn);
    this.#ingestChain = run.catch(() => undefined);
    return run;
  }

  /**
   * Operator action HMI thật của trainee -> sự kiện phiên running mới
   * nhất của trainee đó: tag event luôn ghi (whileTag), action qua
   * action map (faceplate equipment/command ưu tiên, fallback
   * tagWrite). eventId operator:<id> khử trùng replay/ingest lại.
   * Vai khác trainee không nối (instructor demo không tính điểm hộ).
   */
  ingestOperatorAction(
    entry: TrainingOperatorIngest,
  ): Promise<{ sessionId: string | null; inserted: number; duplicates: number }> {
    return this.#enqueueIngest(async () => {
      if (entry.role !== 'trainee') return { sessionId: null, inserted: 0, duplicates: 0 };
      const session = this.#latestRunningForTrainee(entry.actor);
      if (session === undefined) return { sessionId: null, inserted: 0, duplicates: 0 };
      const snap = await this.snapshot();
      // Phiên có thể đã đóng trong lúc chờ snapshot (thao tác sau
      // finish/abort): bỏ qua êm, không để trigger append-only ném
      // lỗi ingest và không ghi vào phiên đã đóng dấu.
      if (this.#opts.repo.getTrainingSession(session.id)?.state !== 'running') {
        return { sessionId: session.id, inserted: 0, duplicates: 0 };
      }
      // Thao tác trước khi tạo phiên không vào điểm; thao tác lúc
      // freeze (giảng giải, đồng hồ sim đứng) không tính response
      // miễn phí — ack/vận hành thật vẫn ở operator log/audit.
      if (this.#beforeSessionStart(session.id, entry.simMs) || this.#isFrozen(session.id)) {
        return { sessionId: session.id, inserted: 0, duplicates: 0 };
      }
      const simMs = this.#relativeMs(session.id, entry.simMs);
      const events: TrainingEvent[] = [
        {
          kind: 'tag',
          tag: entry.tag,
          value: entry.value,
          simMs,
          eventId: `operator-tag:${String(entry.id)}`,
          actor: entry.actor,
        },
      ];
      const systemRelease =
        entry.kind === 'tag.release.disconnect' || entry.kind === 'tag.release.pulse-expired';
      if (!systemRelease) {
        const name =
          (entry.faceplate !== undefined
            ? resolveTrainingAction(snap.actions, {
                kind: 'faceplate',
                equipment: entry.faceplate.equipment,
                command: entry.faceplate.command,
              })
            : undefined) ??
          resolveTrainingAction(snap.actions, {
            kind: 'tagWrite',
            tag: entry.tag,
            value: entry.value,
          });
        if (name !== undefined) {
          events.push({
            kind: 'action',
            name,
            simMs,
            eventId: `operator:${String(entry.id)}`,
            actor: entry.actor,
          });
        }
      }
      const results = this.#opts.repo.appendTrainingEventBatch(
        events.map((ev) => ({
          sessionId: session.id,
          ...(ev.eventId !== undefined ? { eventId: ev.eventId } : {}),
          simMs: ev.simMs,
          kind: ev.kind,
          payload: ev,
        })),
      );
      const inserted = results.filter((r) => r.inserted).length;
      if (inserted > 0) this.#publish(session, 'training.session.events');
      return { sessionId: session.id, inserted, duplicates: results.length - inserted };
    });
  }

  /**
   * Alarm history -> alarm event mọi phiên running (cùng một sim,
   * mọi trainee thấy cùng plant) + ack của trainee -> action qua
   * action map chỉ phiên của người ack. Shelve/suppress không vào
   * scoring (không kind tương ứng) nhưng vẫn ở alarms_history/audit.
   * Replay: AlarmService suspendHistory nên không gọi ingest, hàng
   * gốc không nhân đôi; gọi lại cùng record khử trùng eventId.
   */
  ingestAlarmHistory(
    record: TrainingAlarmIngest,
  ): Promise<{ sessions: number; inserted: number; duplicates: number }> {
    return this.#enqueueIngest(async () => {
      const state =
        record.kind === 'activated'
          ? ('active' as const)
          : record.kind === 'cleared' || record.kind === 'returned'
            ? ('cleared' as const)
            : record.kind === 'acknowledged'
              ? ('ack' as const)
              : undefined;
      if (state === undefined) return { sessions: 0, inserted: 0, duplicates: 0 };
      const sessions = this.#runningSessions();
      let inserted = 0;
      let duplicates = 0;
      for (const session of sessions) {
        if (this.#opts.repo.getTrainingSession(session.id)?.state !== 'running') continue;
        if (this.#beforeSessionStart(session.id, record.simMs)) continue;
        const ev: TrainingEvent = {
          kind: 'alarm',
          id: record.alarmId,
          state,
          simMs: this.#relativeMs(session.id, record.simMs),
          eventId: `alarm-history:${String(record.id)}`,
          ...(record.actor !== undefined ? { actor: record.actor } : {}),
        };
        const r = this.#opts.repo.appendTrainingEvent({
          sessionId: session.id,
          eventId: ev.eventId,
          simMs: ev.simMs,
          kind: ev.kind,
          payload: ev,
        });
        if (r.inserted) inserted += 1;
        else duplicates += 1;
      }
      if (state === 'ack' && record.actor !== undefined && record.role === 'trainee') {
        const session = this.#latestRunningForTrainee(record.actor);
        if (session !== undefined) {
          const snap = await this.snapshot();
          if (this.#opts.repo.getTrainingSession(session.id)?.state !== 'running') {
            return { sessions: sessions.length, inserted, duplicates };
          }
          if (this.#beforeSessionStart(session.id, record.simMs) || this.#isFrozen(session.id)) {
            return { sessions: sessions.length, inserted, duplicates };
          }
          const name = resolveTrainingAction(snap.actions, {
            kind: 'ackAlarm',
            alarmId: record.alarmId,
          });
          if (name !== undefined) {
            const ev: TrainingEvent = {
              kind: 'action',
              name,
              simMs: this.#relativeMs(session.id, record.simMs),
              eventId: `alarm-ack:${String(record.id)}`,
              actor: record.actor,
            };
            const r = this.#opts.repo.appendTrainingEvent({
              sessionId: session.id,
              eventId: ev.eventId,
              simMs: ev.simMs,
              kind: ev.kind,
              payload: ev,
            });
            if (r.inserted) inserted += 1;
            else duplicates += 1;
          }
        }
      }
      for (const session of sessions) {
        if (this.#opts.repo.getTrainingSession(session.id)?.state === 'running') {
          this.#publish(session, 'training.session.events');
        }
      }
      return { sessions: sessions.length, inserted, duplicates };
    });
  }

  /**
   * Journal tap -> lệnh hệ thống append-only mọi phiên running.
   * tag.write/plc.write bỏ qua (operator log đã nối kèm actor; journal
   * không actor sẽ nhân đôi). Khử trùng theo hash
   * kind/step/simTimeMs/source/applied/payload (không seq/offset):
   * replay áp lại cùng bước/simTime -> cùng hash, không nhân đôi.
   * snapshot.restore chỉ lưu hash snapshot, không nhúng cả snapshot.
   */
  ingestJournalEvent(event: unknown): { sessions: number; inserted: number } {
    if (typeof event !== 'object' || event === null) return { sessions: 0, inserted: 0 };
    const rec = event as Record<string, unknown>;
    const kind = rec['kind'];
    if (typeof kind !== 'string' || kind === 'tag.write' || kind === 'plc.write') {
      return { sessions: 0, inserted: 0 };
    }
    const simTimeMs = typeof rec['simTimeMs'] === 'number' ? rec['simTimeMs'] : 0;
    const journalPayload: Record<string, unknown> = { ...rec };
    delete journalPayload['seq'];
    delete journalPayload['offset'];
    const snapshot = journalPayload['snapshot'];
    delete journalPayload['snapshot'];
    if (snapshot !== undefined) {
      journalPayload['snapshotHash'] = sha256(trainingCanonicalJson(snapshot));
    }
    const payload = { journal: journalPayload };
    const payloadHash = sha256(trainingCanonicalJson(payload));
    const commandId = `journal:${payloadHash.slice(0, 32)}`;
    const sessions = this.#runningSessions();
    let inserted = 0;
    for (const session of sessions) {
      if (this.#beforeSessionStart(session.id, simTimeMs)) continue;
      const r = this.#opts.repo.appendTrainingCommand({
        id: `cmd-${randomUUID()}`,
        sessionId: session.id,
        commandId,
        kind: 'journal',
        simMs: this.#relativeMs(session.id, simTimeMs),
        actor: 'system',
        role: 'system',
        payload,
        payloadHash,
      });
      if (r.inserted) inserted += 1;
    }
    return { sessions: sessions.length, inserted };
  }

  // --- Instructor station (Q2=A) ----------------------------------------------
  #requireSim(action: string): TrainingSimHooks {
    if (this.#opts.sim === undefined) {
      throw new TrainingServiceError(409, [
        trnDiag(
          'TRN-E008',
          `${action}: server chưa nối sim hook cho phiên training này (project chưa mở/sim chưa sẵn sàng) — chưa áp dụng gì`,
        ),
      ]);
    }
    return this.#opts.sim;
  }

  #simOrThrow(action: string, r: TrainingSimResult): { faultId?: string } {
    if (!r.ok) {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E008', `${action} bị sim từ chối (${r.code}): ${r.message} — chưa ghi lệnh`),
      ]);
    }
    return r.id !== undefined ? { faultId: r.id } : {};
  }

  /**
   * Lệnh instructor append-only + hiệu lực sim thật. commandId khử
   * trùng: cùng id + cùng payload trả lệnh cũ không thực thi lại
   * (không tiêm lỗi hai lần), cùng id khác payload 409. Hiệu lực
   * sim chạy trước khi ghi lệnh: sim từ chối thì không có lệnh ma.
   */
  executeInstructorCommand(
    id: string,
    input: TrainingInstructorInput,
    ctx: AuthContext,
  ): {
    command: TrainingCommandRecord;
    inserted: boolean;
    frozen: boolean;
    timelineStates: TrainingTimelineState[];
    liveScore: TrainingScoreResult;
  } {
    this.#assertInstruct(ctx);
    const session = this.#mustSession(id);
    if (session.state !== 'running') {
      throw new TrainingServiceError(409, [
        trnDiag(
          'TRN-E008',
          `phiên ${id} đã ${session.state} — lệnh instructor chỉ cho phiên running (nhận xét/debrief dùng đường riêng)`,
        ),
      ]);
    }
    if (input.commandId.trim() === '' || input.commandId.length > 200) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E008', 'commandId bắt buộc 1..200 ký tự để khử trùng lệnh instructor'),
      ]);
    }
    const scenario = this.#scenarioOf(session);
    const events = this.#storedEvents(id);
    const commandsBefore = this.#opts.repo.listTrainingCommands(id);
    // Server đóng dấu simMs theo đồng hồ sim hiện tại; simMs client
    // khai bị bỏ qua — bằng chứng lệnh/message/freeze không backdate
    // được (probe gate P6.4.7). Audit vẫn giữ wall time.
    const simMs = this.#nowRelativeMs(session);
    const bad = (msg: string): TrainingServiceError =>
      new TrainingServiceError(400, [trnDiag('TRN-E008', msg)]);
    // Chuẩn hóa payload theo kind: dedupe ổn định, trường thừa bị bỏ.
    let normalized: Record<string, unknown>;
    switch (input.kind) {
      case 'timeline.trigger':
      case 'timeline.skip': {
        if (input.index === undefined || scenario.timeline[input.index] === undefined) {
          throw bad(`timeline index ${String(input.index)} không tồn tại trong kịch bản ${scenario.id}`);
        }
        normalized = { kind: input.kind, index: input.index };
        break;
      }
      case 'timeline.defer': {
        if (input.index === undefined || scenario.timeline[input.index] === undefined) {
          throw bad(`timeline index ${String(input.index)} không tồn tại trong kịch bản ${scenario.id}`);
        }
        if (input.deferMs === undefined || !Number.isSafeInteger(input.deferMs) || input.deferMs <= 0) {
          throw bad('timeline.defer bắt buộc deferMs nguyên dương (sim ms hoãn thêm)');
        }
        normalized = { kind: input.kind, index: input.index, deferMs: input.deferMs };
        break;
      }
      case 'fault.inject': {
        if (!input.equipment?.trim() || !input.fault?.trim()) {
          throw bad('fault.inject bắt buộc equipment + fault (khai trong model plant)');
        }
        normalized = { kind: input.kind, equipment: input.equipment.trim(), fault: input.fault.trim() };
        break;
      }
      case 'fault.clear': {
        if (!input.faultId?.trim()) throw bad('fault.clear bắt buộc faultId của lỗi đã tiêm');
        normalized = { kind: input.kind, faultId: input.faultId.trim() };
        break;
      }
      case 'source.set': {
        if (!input.tag?.trim() || input.value === undefined) {
          throw bad('source.set bắt buộc tag + value');
        }
        normalized = { kind: input.kind, tag: input.tag.trim(), value: input.value };
        break;
      }
      case 'message': {
        const text = input.text?.trim() ?? '';
        if (text === '' || text.length > 2000) throw bad('message bắt buộc text 1..2000 ký tự');
        normalized = { kind: input.kind, text };
        break;
      }
      case 'freeze':
      case 'unfreeze':
        normalized = { kind: input.kind };
        break;
      default:
        throw bad(`kind lệnh instructor '${String(input.kind)}' không hỗ trợ`);
    }
    const payloadHash = sha256(trainingCanonicalJson(normalized));
    const existing = commandsBefore.find((c) => c.commandId === input.commandId);
    if (existing !== undefined) {
      if (existing.payloadHash !== payloadHash) {
        throw new TrainingServiceError(409, [
          trnDiag(
            'TRN-E008',
            `commandId '${input.commandId}' đã dùng cho lệnh khác trong phiên ${id} — đổi commandId, chưa áp dụng gì`,
          ),
        ]);
      }
      return {
        command: existing,
        inserted: false,
        frozen: trainingFrozen(commandsBefore),
        timelineStates: trainingTimelineStates(scenario, events, this.#commandLikes(commandsBefore), simMs),
        liveScore: scoreTraining(scenario, events, { finished: false }),
      };
    }
    // Trạng thái timeline đã quyết: trigger/skip lại là lỗi rõ, không
    // tiêm lỗi lần hai lặng.
    if (input.kind === 'timeline.trigger' || input.kind === 'timeline.skip') {
      const state = trainingTimelineStates(scenario, events, this.#commandLikes(commandsBefore), simMs)[
        input.index as number
      ];
      if (state !== undefined && (state.state === 'triggered' || state.state === 'skipped')) {
        throw new TrainingServiceError(409, [
          trnDiag(
            'TRN-E008',
            `timeline[${String(input.index)}] đã ${state.state} tại simMs ${String(state.decidedMs)} — không kích/bỏ lại`,
          ),
        ]);
      }
    }
    if (input.kind === 'unfreeze' && !trainingFrozen(commandsBefore)) {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E008', `phiên ${id} không đang freeze — unfreeze bị từ chối để không tự chạy sim ngoài ý instructor`),
      ]);
    }
    // Hiệu lực sim thật trước khi ghi lệnh.
    let result: Record<string, unknown> = {};
    let messageText: string | undefined;
    switch (input.kind) {
      case 'timeline.trigger': {
        const item = scenario.timeline[input.index as number] as TrainingScenario['timeline'][number];
        // Source trước inject: ghi source là đặt giá trị (lặp lại vô
        // hại), tiêm lỗi thì không. Inject trước mà source fail sẽ
        // không ghi lệnh, retry cùng commandId tiêm lỗi lần hai
        // (probe gate P6.4.7).
        if (item.source !== undefined) {
          const sim = this.#requireSim('timeline.trigger source');
          result = {
            ...result,
            ...this.#simOrThrow(
              `đặt source ${item.source.tag}`,
              sim.writeTag(item.source.tag, item.source.value),
            ),
            source: item.source,
          };
        }
        if (item.inject !== undefined) {
          const sim = this.#requireSim('timeline.trigger inject');
          result = {
            ...result,
            ...this.#simOrThrow(
              `tiêm lỗi ${item.inject.equipment}/${item.inject.fault}`,
              sim.injectFault(item.inject.equipment, item.inject.fault),
            ),
            inject: item.inject,
          };
        }
        if (item.message !== undefined) messageText = item.message.vi;
        if (item.end) result = { ...result, end: true };
        break;
      }
      case 'fault.inject': {
        const sim = this.#requireSim('fault.inject');
        result = this.#simOrThrow(
          `tiêm lỗi ${String(normalized['equipment'])}/${String(normalized['fault'])}`,
          sim.injectFault(String(normalized['equipment']), String(normalized['fault'])),
        );
        break;
      }
      case 'fault.clear': {
        const sim = this.#requireSim('fault.clear');
        result = this.#simOrThrow(
          `clear lỗi ${String(normalized['faultId'])}`,
          sim.clearFault(String(normalized['faultId'])),
        );
        break;
      }
      case 'source.set': {
        const sim = this.#requireSim('source.set');
        result = this.#simOrThrow(
          `đặt tag ${String(normalized['tag'])}`,
          sim.writeTag(
            String(normalized['tag']),
            normalized['value'] as boolean | number | string,
          ),
        );
        break;
      }
      case 'freeze':
        this.#requireSim('freeze').pause();
        break;
      case 'unfreeze':
        this.#requireSim('unfreeze').resume();
        break;
      case 'timeline.defer':
      case 'timeline.skip':
      case 'message':
        break;
    }
    const payload: Record<string, unknown> = {
      input: normalized,
      result,
      absSimMs: this.#opts.sim?.nowMs() ?? null,
      ...(messageText !== undefined ? { messageText } : {}),
    };
    const { record, inserted } = this.#opts.repo.appendTrainingCommand({
      id: `cmd-${randomUUID()}`,
      sessionId: id,
      commandId: input.commandId,
      kind: input.kind,
      simMs,
      actor: ctx.actor,
      role: ctx.role,
      payload,
      payloadHash,
    });
    // Source instructor/timeline đặt phải vào sự kiện tag để rule
    // avoid whileTag chấm trên giá trị thật; journal tag.write bị
    // ingest bỏ qua nên không có đường nào khác (probe gate).
    const sourceSet =
      input.kind === 'source.set'
        ? { tag: String(normalized['tag']), value: normalized['value'] as boolean | number | string }
        : input.kind === 'timeline.trigger' && 'source' in result
          ? (result as { source: { tag: string; value: boolean | number | string } }).source
          : undefined;
    if (inserted && sourceSet !== undefined) {
      const ev: TrainingEvent = {
        kind: 'tag',
        tag: sourceSet.tag,
        value: sourceSet.value,
        simMs,
        eventId: `instructor-source:${input.commandId}`,
        actor: ctx.actor,
      };
      this.#opts.repo.appendTrainingEvent({
        sessionId: id,
        eventId: ev.eventId,
        simMs: ev.simMs,
        kind: ev.kind,
        payload: ev,
      });
    }
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: `training.instructor.${input.kind}`,
      entity: `training_sessions/${id}`,
      detail: { commandId: input.commandId, simMs, input: normalized, result },
    });
    // WS không mang đáp án: chỉ simMs; text chỉ khi là tin nhắn
    // gửi trainee (message hoặc timeline message).
    const publishText =
      input.kind === 'message' ? String(normalized['text']) : messageText;
    this.#opts.publish?.(`training:${id}`, 'training.instructor.command', {
      sessionId: id,
      simMs,
      // Không lộ kind lệnh (fault.inject/timeline.trigger...) cho
      // trainee đang subscribe topic phiên mình; chỉ text tin nhắn
      // là nội dung trainee được đọc (probe gate P6.4.7).
      ...(publishText !== undefined ? { text: publishText } : {}),
    });
    const commands = this.#opts.repo.listTrainingCommands(id);
    const freshEvents = this.#storedEvents(id);
    return {
      command: record,
      inserted,
      frozen: trainingFrozen(commands),
      timelineStates: trainingTimelineStates(scenario, freshEvents, this.#commandLikes(commands), simMs),
      liveScore: scoreTraining(scenario, freshEvents, { finished: false }),
    };
  }

  /**
   * Gương HMI trainee read-only (Q2=A): sim/tag/alarm snapshot +
   * operator log gần đây của trainee + điểm trực tiếp. Trainee bị
   * 403 (gương là màn instructor/witness), không có đường ghi nào.
   */
  mirror(
    id: string,
    ctx: AuthContext,
  ): {
    session: TrainingSessionRecord;
    frozen: boolean;
    timelineStates: TrainingTimelineState[];
    liveScore: TrainingScoreResult;
    messages: TrainingMessageView[];
    commands: TrainingCommandRecord[];
    operatorRecent: unknown[];
    lastScreenId: string | null;
    mirrorAvailable: boolean;
    mirror: unknown;
  } {
    if (ctx.role === 'trainee') {
      throw new TrainingServiceError(403, [
        trnDiag('TRN-E003', 'gương HMI là màn instructor/witness — trainee vận hành trên HMI của mình'),
      ]);
    }
    const session = this.#mustSession(id);
    const detail = this.sessionDetail(id, ctx);
    const operator = this.#opts.repo.listOperatorActions({
      limit: 50,
      offset: 0,
      actor: session.trainee,
    });
    const lastScreen =
      operator.items.find((o) => o.screenId !== undefined)?.screenId ?? null;
    return {
      session: detail.session,
      frozen: detail.frozen,
      timelineStates: detail.timelineStates,
      liveScore: detail.liveScore,
      messages: detail.messages,
      commands: detail.commands,
      operatorRecent: operator.items,
      lastScreenId: lastScreen,
      mirrorAvailable: this.#opts.sim !== undefined,
      mirror: this.#opts.sim?.mirror() ?? null,
    };
  }

  // --- Checkpoint + nhánh khôi phục (Q3=A) ------------------------------------
  async createCheckpoint(
    id: string,
    input: { label?: string | undefined },
    ctx: AuthContext,
  ): Promise<{ checkpoint: TrainingCheckpointView }> {
    // Ingest đang bay phải vào sự kiện trước khi chụp, nếu không
    // snapshot sim và eventsHash/eventCount lệch nhau một thao tác.
    await this.#ingestChain;
    this.#assertInstruct(ctx);
    const session = this.#mustSession(id);
    if (session.state !== 'running') {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E008', `phiên ${id} đã ${session.state} — checkpoint chỉ chụp phiên running (snapshot sim hiện tại không phải trạng thái lúc đóng)`),
      ]);
    }
    const sim = this.#requireSim('checkpoint');
    let snapshot: unknown;
    try {
      snapshot = sim.createSnapshot();
    } catch (err) {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E008', `chụp snapshot sim lỗi: ${err instanceof Error ? err.message : String(err)} — chưa tạo checkpoint`),
      ]);
    }
    const events = this.#storedEvents(id);
    const eventsHash = sha256(trainingEventsCanonical(events));
    const snapObj = snapshot as { simTimeMs?: unknown } | null;
    const snapMs =
      typeof snapObj?.simTimeMs === 'number' ? snapObj.simTimeMs : sim.nowMs();
    const simMs = this.#relativeMs(id, snapMs);
    const checkpointHash = sha256(
      trainingCheckpointCanonical({
        sessionId: id,
        scenarioHash: session.scenarioHash,
        simMs,
        snapshot,
        eventsHash,
        eventCount: events.length,
      }),
    );
    const checkpointId = `cp-${randomUUID()}`;
    const record = this.#opts.repo.createTrainingCheckpoint({
      id: checkpointId,
      sessionId: id,
      label: input.label?.trim() !== undefined && input.label.trim() !== '' ? input.label.trim() : `checkpoint@${String(simMs)}ms`,
      simMs,
      snapshot,
      scenarioHash: session.scenarioHash,
      eventsHash,
      eventCount: events.length,
      liveScore: scoreTraining(this.#scenarioOf(session), events, { finished: false }),
      checkpointHash,
      createdBy: ctx.actor,
      createdRole: ctx.role,
    });
    this.#opts.repo.appendTrainingCommand({
      id: `cmd-${randomUUID()}`,
      sessionId: id,
      commandId: `checkpoint:${checkpointId}`,
      kind: 'checkpoint.create',
      simMs,
      actor: ctx.actor,
      role: ctx.role,
      payload: { input: { checkpointId, label: record.label }, result: { checkpointHash } },
      payloadHash: sha256(trainingCanonicalJson({ checkpointId })),
    });
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'training.checkpoint.created',
      entity: `training_checkpoints/${checkpointId}`,
      detail: { sessionId: id, simMs, eventCount: events.length, checkpointHash },
    });
    this.#opts.publish?.(`training:${id}`, 'training.checkpoint.created', {
      sessionId: id,
      checkpointId,
      simMs,
    });
    return { checkpoint: this.#checkpointView(record, ctx) };
  }

  listCheckpoints(id: string, ctx: AuthContext): { items: TrainingCheckpointView[] } {
    const session = this.#mustSession(id);
    this.#assertCanView(session, ctx);
    return {
      items: this.#opts.repo
        .listTrainingCheckpoints(id)
        .map((c) => this.#checkpointView(c, ctx)),
    };
  }

  #mustCheckpoint(id: string): TrainingCheckpointRecord {
    const checkpoint = this.#opts.repo.getTrainingCheckpoint(id);
    if (checkpoint === undefined) {
      throw new TrainingServiceError(404, [
        trnDiag('TRN-E009', `checkpoint training '${id}' không tồn tại (đã xóa tường minh hoặc sai id)`),
      ]);
    }
    return checkpoint;
  }

  /** Verify checkpoint: tính lại eventsHash (eventCount đầu) + hash. */
  verifyCheckpoint(
    id: string,
    ctx: AuthContext,
  ): {
    checkpoint: TrainingCheckpointView;
    matches: boolean;
    eventsMatches: boolean;
    hashMatches: boolean;
  } {
    const checkpoint = this.#mustCheckpoint(id);
    const session = this.#mustSession(checkpoint.sessionId);
    this.#assertCanView(session, ctx);
    const events = this.#storedEvents(checkpoint.sessionId).slice(0, checkpoint.eventCount);
    const eventsHash = sha256(trainingEventsCanonical(events));
    const eventsMatches = eventsHash === checkpoint.eventsHash;
    const hash = sha256(
      trainingCheckpointCanonical({
        sessionId: checkpoint.sessionId,
        scenarioHash: checkpoint.scenarioHash,
        simMs: checkpoint.simMs,
        snapshot: checkpoint.snapshot,
        eventsHash: checkpoint.eventsHash,
        eventCount: checkpoint.eventCount,
      }),
    );
    const hashMatches = hash === checkpoint.checkpointHash;
    // Đối chiếu chéo với phiên: checkpoint tráo từ phiên/kịch bản
    // khác tự khớp hash vẫn phải lệch (probe gate P6.4.7).
    const scenarioMatches = checkpoint.scenarioHash === session.scenarioHash;
    return {
      checkpoint: this.#checkpointView(checkpoint, ctx),
      matches: eventsMatches && hashMatches && scenarioMatches,
      eventsMatches,
      hashMatches,
    };
  }

  /**
   * Khôi phục checkpoint = phiên nhánh mới liên kết gốc (Q3=A):
   * chép sự kiện tới eventCount, origin parent/checkpoint, pause +
   * restore SimSnapshot thật. Mặc định practice (không nhân bản bài
   * thi official); official tường minh vẫn qua cổng modelApproved.
   * Restore lỗi -> nhánh bị abort (vết rõ), phiên gốc không đổi.
   */
  async restoreCheckpoint(
    id: string,
    input: { official?: boolean | undefined },
    ctx: AuthContext,
  ): Promise<{
    session: TrainingSessionRecord;
    origin: TrainingSessionOriginRecord;
    checkpoint: TrainingCheckpointView;
    copiedEvents: number;
  }> {
    this.#assertInstruct(ctx);
    const checkpoint = this.#mustCheckpoint(id);
    const parent = this.#mustSession(checkpoint.sessionId);
    const verify = this.verifyCheckpoint(id, ctx);
    if (!verify.matches) {
      throw new TrainingServiceError(409, [
        trnDiag(
          'TRN-E009',
          `checkpoint ${id} lệch hash (eventsMatches=${String(verify.eventsMatches)}, hashMatches=${String(verify.hashMatches)}) — không khôi phục dữ liệu đã bị sửa ngoài append-only`,
        ),
      ]);
    }
    const official = input.official ?? false;
    const snap = await this.snapshot();
    if (official && !snap.model.modelApproved) {
      throw new TrainingServiceError(409, [
        trnDiag('TRN-E005', 'mô hình chưa được phê duyệt — nhánh khôi phục official bị từ chối, tạo nhánh practice hoặc engineer duyệt model trước', 'training/model.yaml'),
      ]);
    }
    const sim = this.#requireSim('checkpoint restore');
    const branchId = `tr-${randomUUID()}`;
    const branch = this.#opts.repo.createTrainingSession({
      id: branchId,
      scenarioId: parent.scenarioId,
      scenarioHash: parent.scenarioHash,
      scenario: parent.scenario,
      trainee: parent.trainee,
      createdBy: ctx.actor,
      createdRole: ctx.role,
      official,
      modelApproved: snap.model.modelApproved,
    });
    const origin = this.#opts.repo.setTrainingSessionOrigin({
      sessionId: branchId,
      parentSessionId: parent.id,
      checkpointId: checkpoint.id,
    });
    const copied = this.#storedEvents(parent.id).slice(0, checkpoint.eventCount);
    this.#opts.repo.appendTrainingEventBatch(
      copied.map((ev) => ({
        sessionId: branchId,
        ...(ev.eventId !== undefined ? { eventId: ev.eventId } : {}),
        simMs: ev.simMs,
        kind: ev.kind,
        payload: ev,
      })),
    );
    const snapObj = checkpoint.snapshot as { simTimeMs?: unknown } | null;
    const snapMs =
      typeof snapObj?.simTimeMs === 'number' ? snapObj.simTimeMs : sim.nowMs();
    this.#opts.repo.appendTrainingCommand({
      id: `cmd-${randomUUID()}`,
      sessionId: branchId,
      commandId: 'session.start',
      kind: 'session.start',
      simMs: checkpoint.simMs,
      actor: 'system',
      role: 'system',
      payload: {
        // Mốc ảo: sự kiện chép giữ simMs tương đối gốc, ingest sau
        // restore phải tiếp trục tương đối của checkpoint, không
        // quay về 0 (probe gate P6.4.7).
        absSimMs: snapMs - checkpoint.simMs,
        scenarioId: parent.scenarioId,
        trainee: parent.trainee,
        restoredFromCheckpoint: checkpoint.id,
        parentSessionId: parent.id,
      },
      payloadHash: sha256(trainingCanonicalJson({ sessionId: branchId, kind: 'session.start' })),
    });
    try {
      sim.pause();
      sim.restoreSnapshot(checkpoint.snapshot);
    } catch (err) {
      this.#opts.repo.abortTrainingSession(branchId);
      this.#opts.audit({
        actor: ctx.actor,
        role: ctx.role,
        action: 'training.checkpoint.restore_failed',
        entity: `training_checkpoints/${checkpoint.id}`,
        detail: {
          parentSessionId: parent.id,
          branchSessionId: branchId,
          error: err instanceof Error ? err.message : String(err),
        },
      });
      throw new TrainingServiceError(409, [
        trnDiag(
          'TRN-E008',
          `khôi phục snapshot checkpoint ${id} lỗi: ${err instanceof Error ? err.message : String(err)} — phiên nhánh ${branchId} đã abort, phiên gốc không đổi`,
        ),
      ]);
    }
    this.#opts.repo.appendTrainingCommand({
      id: `cmd-${randomUUID()}`,
      sessionId: branchId,
      commandId: `checkpoint-restore:${checkpoint.id}`,
      kind: 'checkpoint.restore',
      simMs: checkpoint.simMs,
      actor: ctx.actor,
      role: ctx.role,
      payload: {
        input: { checkpointId: checkpoint.id, parentSessionId: parent.id, official },
        result: { copiedEvents: copied.length },
      },
      payloadHash: sha256(trainingCanonicalJson({ checkpointId: checkpoint.id, branchId })),
    });
    // Restore để sim ở IDLE/PAUSED: ghi freeze cho nhánh để
    // frozen=true nhất quán và instructor unfreeze chạy tiếp được,
    // không kẹt "sim đứng mà không freeze" (probe gate P6.4.7).
    this.#opts.repo.appendTrainingCommand({
      id: `cmd-${randomUUID()}`,
      sessionId: branchId,
      commandId: `checkpoint-restore-freeze:${checkpoint.id}`,
      kind: 'freeze',
      simMs: checkpoint.simMs,
      actor: 'system',
      role: 'system',
      payload: { input: { checkpointId: checkpoint.id }, result: { restoredPaused: true } },
      payloadHash: sha256(
        trainingCanonicalJson({ checkpointId: checkpoint.id, branchId, kind: 'freeze' }),
      ),
    });
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'training.checkpoint.restored',
      entity: `training_checkpoints/${checkpoint.id}`,
      detail: {
        parentSessionId: parent.id,
        branchSessionId: branchId,
        copiedEvents: copied.length,
        official,
      },
    });
    this.#publish(branch, 'training.session.created');
    return {
      session: this.#redactSession(
        this.#opts.repo.getTrainingSession(branchId) ?? branch,
        ctx,
      ),
      origin,
      checkpoint: this.#checkpointView(checkpoint, ctx),
      copiedEvents: copied.length,
    };
  }

  deleteCheckpoint(id: string, reason: string, ctx: AuthContext): { deleted: true } {
    if (reason.trim() === '') {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E009', 'xóa checkpoint bắt buộc lý do tường minh (giữ vô hạn là mặc định)'),
      ]);
    }
    const checkpoint = this.#mustCheckpoint(id);
    const deleted = this.#opts.repo.deleteTrainingCheckpoint({
      id,
      actor: ctx.actor,
      role: ctx.role,
      reason: reason.trim(),
    });
    if (!deleted) {
      throw new TrainingServiceError(404, [
        trnDiag('TRN-E009', `checkpoint training '${id}' không tồn tại`),
      ]);
    }
    this.#opts.publish?.(`training:${checkpoint.sessionId}`, 'training.checkpoint.deleted', {
      sessionId: checkpoint.sessionId,
      checkpointId: id,
    });
    return { deleted: true };
  }

  // --- Nhận xét + debrief (Q2/Q3=A) -------------------------------------------
  addComment(
    id: string,
    input: { body: string },
    ctx: AuthContext,
  ): { comment: TrainingCommentRecord } {
    this.#assertInstruct(ctx);
    this.#mustSession(id);
    const body = input.body.trim();
    if (body === '' || body.length > 4000) {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E009', 'nhận xét giảng viên bắt buộc 1..4000 ký tự'),
      ]);
    }
    const comment = this.#opts.repo.appendTrainingComment({
      id: `cm-${randomUUID()}`,
      sessionId: id,
      author: ctx.actor,
      role: ctx.role,
      body,
    });
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'training.comment.added',
      entity: `training_sessions/${id}`,
      detail: { commentId: comment.id },
    });
    this.#opts.publish?.(`training:${id}`, 'training.comment.added', {
      sessionId: id,
      commentId: comment.id,
    });
    return { comment };
  }

  #commandSummary(c: TrainingCommandRecord): string {
    const payload = c.payload as
      | { input?: Record<string, unknown>; journal?: { kind?: unknown } }
      | undefined;
    const input = payload?.input ?? {};
    const str = (v: unknown): string =>
      typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
        ? String(v)
        : '';
    switch (c.kind) {
      case 'fault.inject':
        return `${str(input['equipment'])}/${str(input['fault'])}`;
      case 'fault.clear':
        return str(input['faultId']);
      case 'source.set':
        return `${str(input['tag'])} = ${JSON.stringify(input['value'] ?? null)}`;
      case 'timeline.trigger':
      case 'timeline.skip':
        return `timeline[${str(input['index'])}]`;
      case 'timeline.defer':
        return `timeline[${str(input['index'])}] +${str(input['deferMs'])}ms`;
      case 'message':
        return str(input['text']);
      case 'journal':
        return str(payload?.journal?.kind) || 'journal';
      default:
        return c.kind;
    }
  }

  #debriefData(session: TrainingSessionRecord, redacted: boolean): TrainingDebriefData {
    const scenario = this.#scenarioOf(session);
    const result = this.#storedResult(session);
    const events = this.#storedEvents(session.id);
    const commands = this.#opts.repo.listTrainingCommands(session.id);
    const comments = this.#opts.repo.listTrainingComments(session.id);
    const visibleCommands = redacted
      ? commands.filter((c) =>
          ['message', 'freeze', 'unfreeze', 'checkpoint.create', 'checkpoint.restore'].includes(c.kind),
        )
      : commands.filter((c) => c.kind !== 'session.start');
    return {
      sessionId: session.id,
      scenarioId: session.scenarioId,
      scenarioTitle: scenario.title,
      trainee: session.trainee,
      official: session.official,
      modelApproved: session.modelApproved,
      verdict: result.verdict,
      percent: result.percent,
      passScore: result.passScore,
      resultHash: session.resultHash ?? sha256(result.canonical),
      eventsHash: sha256(trainingEventsCanonical(events)),
      redacted,
      rules: result.rules.map((r) => {
        const rule = scenario.scoring.find((x) => x.id === r.id);
        return {
          id: r.id,
          title: rule?.title ?? { vi: r.id, en: r.id },
          kind: r.kind,
          critical: redacted ? false : r.critical,
          weight: r.weight,
          earned: r.earned,
          status: r.status,
          reason: r.reason,
          responseMs: r.responseMs,
          violatedMs: r.violatedMs,
        };
      }),
      criticalViolations: redacted ? [] : result.criticalViolations,
      events: redacted ? this.#eventsForTrainee(events, session.trainee) : events,
      commands: visibleCommands.map((c) => ({
        kind: c.kind,
        simMs: c.simMs,
        actor: c.actor,
        summary: this.#commandSummary(c),
      })),
      messages: this.#messagesOf(commands).map((m) => ({
        simMs: m.simMs,
        actor: m.actor,
        text: m.text,
      })),
      comments: comments.map((c) => ({
        author: c.author,
        role: c.role,
        body: c.body,
        wallAt: c.wallAt,
      })),
    };
  }

  /**
   * Sinh debrief HTML từ kết quả đóng dấu (chỉ phiên finished):
   * payload canonical + HTML + hash lưu append-only, sinh lại là bản
   * mới (nhận xét mới vào bản mới, bản cũ giữ nguyên).
   */
  generateDebrief(
    id: string,
    ctx: AuthContext,
    lang: 'vi' | 'en' = 'vi',
  ): { debrief: TrainingDebriefSummary; html: string } {
    this.#assertInstruct(ctx);
    const session = this.#mustSession(id);
    if (session.state !== 'finished') {
      throw new TrainingServiceError(409, [
        trnDiag(
          'TRN-E009',
          `phiên ${id} đang ${session.state} — debrief chỉ sinh từ kết quả đã đóng dấu (finished), kết thúc phiên trước`,
        ),
      ]);
    }
    const data = this.#debriefData(session, false);
    const payloadHash = sha256(trainingDebriefCanonical(data));
    const html = renderTrainingDebriefHtml(data, lang);
    const record = this.#opts.repo.createTrainingDebrief({
      id: `db-${randomUUID()}`,
      sessionId: id,
      payload: data,
      payloadHash,
      html,
      htmlHash: sha256(html),
      resultHash: data.resultHash,
      eventsHash: data.eventsHash,
      commentsCount: data.comments.length,
      generatedBy: ctx.actor,
      generatedRole: ctx.role,
    });
    this.#opts.audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'training.debrief.generated',
      entity: `training_debriefs/${record.id}`,
      detail: {
        sessionId: id,
        resultHash: data.resultHash,
        eventsHash: data.eventsHash,
        payloadHash,
        commentsCount: data.comments.length,
      },
    });
    this.#opts.publish?.(`training:${id}`, 'training.debrief.generated', {
      sessionId: id,
      debriefId: record.id,
    });
    return {
      debrief: this.#debriefSummary(record, data.comments.length),
      html,
    };
  }

  /**
   * Đọc debrief mới nhất: instructor/engineer/witness nhận HTML đã
   * lưu; trainee nhận bản rút gọn render lại từ dữ liệu phiên (không
   * chi tiết critical/lệnh tiêm lỗi) — HTML lưu đầy đủ không lộ.
   */
  getDebrief(
    id: string,
    ctx: AuthContext,
    lang: 'vi' | 'en' = 'vi',
  ): { debrief: TrainingDebriefSummary; html: string; redacted: boolean } {
    const session = this.#mustSession(id);
    this.#assertCanView(session, ctx);
    const debriefs = this.#opts.repo.listTrainingDebriefs(id);
    const latest = debriefs[debriefs.length - 1];
    if (latest === undefined) {
      throw new TrainingServiceError(404, [
        trnDiag('TRN-E009', `phiên ${id} chưa có debrief — instructor sinh debrief sau khi phiên finished`),
      ]);
    }
    const commentsNow = this.#opts.repo.listTrainingComments(id).length;
    if (ctx.role === 'trainee') {
      const data = this.#debriefData(session, true);
      return {
        debrief: this.#debriefSummary(latest, commentsNow),
        html: renderTrainingDebriefHtml(data, lang),
        redacted: true,
      };
    }
    // Render lại từ payload đóng dấu theo lang yêu cầu: bản HTML lưu
    // chỉ là một ngôn ngữ lúc sinh, xin lang khác không được trả
    // nhầm ngôn ngữ cũ. Payload hỏng hình dạng thì trả bản lưu.
    const payload = latest.payload as Partial<TrainingDebriefData> | null;
    const html =
      payload !== null &&
      typeof payload === 'object' &&
      typeof payload.sessionId === 'string' &&
      Array.isArray(payload.rules) &&
      Array.isArray(payload.events)
        ? renderTrainingDebriefHtml(payload as TrainingDebriefData, lang)
        : latest.html;
    return {
      debrief: this.#debriefSummary(latest, commentsNow),
      html,
      redacted: false,
    };
  }

  /**
   * Verify debrief: chấm lại từ events DB so resultHash đóng dấu +
   * eventsHash + payloadHash + htmlHash. Sửa HTML/payload/events
   * trong DB ngoài append-only đều lệch thành phần tương ứng.
   */
  verifyDebrief(
    id: string,
    ctx: AuthContext,
  ): {
    debrief: TrainingDebriefSummary;
    matches: boolean;
    resultMatches: boolean;
    eventsMatches: boolean;
    payloadMatches: boolean;
    htmlMatches: boolean;
    commentsStale: boolean;
  } {
    const session = this.#mustSession(id);
    this.#assertCanView(session, ctx);
    const debriefs = this.#opts.repo.listTrainingDebriefs(id);
    const latest = debriefs[debriefs.length - 1];
    if (latest === undefined) {
      throw new TrainingServiceError(404, [
        trnDiag('TRN-E009', `phiên ${id} chưa có debrief để verify`),
      ]);
    }
    const events = this.#storedEvents(id);
    const recomputed = scoreTraining(this.#scenarioOf(session), events, {
      finished: session.state !== 'running',
    });
    const resultMatches =
      sha256(recomputed.canonical) === latest.resultHash &&
      (session.resultHash === undefined || session.resultHash === latest.resultHash);
    const eventsMatches = sha256(trainingEventsCanonical(events)) === latest.eventsHash;
    const payload: unknown = latest.payload;
    const data =
      typeof payload === 'object' && payload !== null
        ? (payload as Partial<TrainingDebriefData>)
        : undefined;
    // Đối chiếu chéo payload với phiên/cột đóng dấu: tráo payload+
    // hash từ debrief phiên khác tự khớp vẫn phải lệch (probe gate).
    const payloadMatches =
      data !== undefined &&
      sha256(trainingDebriefCanonical(data as TrainingDebriefData)) === latest.payloadHash &&
      data.sessionId === id &&
      data.scenarioId === session.scenarioId &&
      data.trainee === session.trainee &&
      data.resultHash === latest.resultHash &&
      data.eventsHash === latest.eventsHash &&
      Array.isArray(data.comments) &&
      data.comments.length === latest.commentsCount;
    const htmlMatches =
      sha256(latest.html) === latest.htmlHash &&
      data !== undefined &&
      Array.isArray(data.rules) &&
      Array.isArray(data.events) &&
      (latest.html === renderTrainingDebriefHtml(data as TrainingDebriefData, 'vi') ||
        latest.html === renderTrainingDebriefHtml(data as TrainingDebriefData, 'en'));
    const commentsNow = this.#opts.repo.listTrainingComments(id).length;
    return {
      debrief: this.#debriefSummary(latest, commentsNow),
      matches: resultMatches && eventsMatches && payloadMatches && htmlMatches,
      resultMatches,
      eventsMatches,
      payloadMatches,
      htmlMatches,
      commentsStale: commentsNow !== latest.commentsCount,
    };
  }

  deleteDebrief(id: string, reason: string, ctx: AuthContext): { deleted: true } {
    if (reason.trim() === '') {
      throw new TrainingServiceError(400, [
        trnDiag('TRN-E009', 'xóa debrief bắt buộc lý do tường minh (giữ vô hạn là mặc định)'),
      ]);
    }
    const existing = this.#opts.repo.getTrainingDebrief(id);
    if (existing === undefined) {
      throw new TrainingServiceError(404, [
        trnDiag('TRN-E009', `debrief training '${id}' không tồn tại`),
      ]);
    }
    const deleted = this.#opts.repo.deleteTrainingDebrief({
      id,
      actor: ctx.actor,
      role: ctx.role,
      reason: reason.trim(),
    });
    if (!deleted) {
      throw new TrainingServiceError(404, [
        trnDiag('TRN-E009', `debrief training '${id}' không tồn tại`),
      ]);
    }
    this.#opts.publish?.(`training:${existing.sessionId}`, 'training.debrief.deleted', {
      sessionId: existing.sessionId,
      debriefId: id,
    });
    return { deleted: true };
  }

  #publish(session: TrainingSessionRecord, type: string): void {
    // WS topic chưa kiểm quyền theo phiên (kiến trúc chung): payload
    // chỉ id + trạng thái, không trainee/điểm/verdict — chi tiết qua
    // REST đã kiểm quyền xem (probe gate P6.4.7).
    this.#opts.publish?.(`training:${session.id}`, type, {
      sessionId: session.id,
      state: session.state,
    });
  }
}

export type { Role };
