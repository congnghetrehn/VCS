// TrainingService — @vcs/server (M6 §10.5 TR-01/TR-04, P6.4.6
// Q1–Q3=A, docs/plans/P6.4.6.md). Định nghĩa file YAML/git trong
// training/ (scenarios/*.yaml + actions.yaml + model.yaml), kết quả
// DB migration v11 append-only. Nạp lại từ đĩa mỗi snapshot (file là
// nguồn sự thật, không cache lệch); ghi etag + atomic + guard
// symlink/traversal; chấm điểm thuần @vcs/training theo sim time.
// UI instructor/trainee đầy đủ thuộc P6.4.7 — service này là engine
// + API/panel tối thiểu chứng minh.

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
  resolveTrainingAction,
  scoreTraining,
  trainingTimelineDue,
  type TrainingRawInput,
  type TrainingScoreResult,
} from '@vcs/training';
import type { StoreRepo, TrainingSessionRecord } from '@vcs/store';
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
  model: TrainingModelFile;
  modelEtag: string | null;
  /** Chưa duyệt → phiên practice không phải bằng chứng chính thức. */
  officialAllowed: boolean;
  actions: TrainingActionsFile;
  actionsEtag: string | null;
  scenarios: TrainingScenarioEntry[];
  diagnostics: Diagnostic[];
}

export interface TrainingServiceOptions {
  dir: string;
  repo: StoreRepo;
  audit: AuditSink;
  publish?: (topic: string, type: string, data: unknown) => void;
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
    return session;
  }

  listSessions(
    opts: { limit: number; offset: number; scenarioId?: string | undefined; state?: 'running' | 'finished' | 'aborted' | undefined },
    ctx: AuthContext,
  ): { items: TrainingSessionRecord[]; total: number; limit: number; offset: number } {
    return this.#opts.repo.listTrainingSessions({
      ...opts,
      ...(ctx.role === 'trainee' ? { trainee: ctx.actor } : {}),
    });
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
    timelineDue: ReturnType<typeof trainingTimelineDue>;
  } {
    const session = this.#mustSession(id);
    this.#assertCanView(session, ctx);
    const events = this.#storedEvents(id);
    const scenario = this.#scenarioOf(session);
    const maxSim = events.reduce((m, e) => Math.max(m, e.simMs), 0);
    return {
      session,
      events,
      liveScore: scoreTraining(scenario, events, { finished: session.state !== 'running' }),
      timelineDue: trainingTimelineDue(scenario, events, upToMs ?? maxSim),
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
        ...(input.eventId !== undefined ? { eventId: input.eventId } : {}),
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
    const liveScore = scoreTraining(this.#scenarioOf(session), events, { finished: false });
    this.#publish(session, 'training.session.events');
    return { inserted, duplicates, liveScore };
  }

  finishSession(
    id: string,
    ctx: AuthContext,
  ): { session: TrainingSessionRecord; result: TrainingScoreResult; alreadyFinished: boolean } {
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
      return { session, result: this.#storedResult(session), alreadyFinished: true };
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
    return { session: closed, result: stored, alreadyFinished };
  }

  abortSession(id: string, ctx: AuthContext): TrainingSessionRecord {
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
    return aborted;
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
      session,
      result,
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

  #publish(session: TrainingSessionRecord, type: string): void {
    this.#opts.publish?.(`training:${session.id}`, type, {
      sessionId: session.id,
      scenarioId: session.scenarioId,
      trainee: session.trainee,
      state: session.state,
      official: session.official,
      verdict: session.verdict ?? null,
      scorePercent: session.scorePercent ?? null,
    });
  }
}

export type { Role };
