// JobService — @vcs/server (M6 §3.2/§14, P6.0.2): lanes sim(1 độc
// quyền)/cpu(1)/io(2), queued→running→done|error|cancelled(+cancelling),
// AbortSignal cho handler, tiến độ%+log throttle ≥1Hz topic jobs, log
// đầy đủ + kết quả vào ArtifactStore, lịch sử bảng jobs phân trang,
// restart job cũ chưa xong → error JOB-E002 không chạy lại im lặng.

import { randomUUID } from 'node:crypto';
import {
  JOB_CATALOG,
  PJ_CATALOG,
  diag,
  type Diagnostic,
  type JobLane,
  type JobState,
  type JobSummary,
  type Role,
} from '@vcs/schemas';
import type { ArtifactStore, JobRecord, StoreRepo } from '@vcs/store';
import type { AuditSink, AuthContext } from './auth.js';
import type { EventBus } from './event-bus.js';

export const LANE_CONCURRENCY: Record<JobLane, number> = { sim: 1, cpu: 1, io: 2 };
/** Nhịp phát tiến độ tối thiểu khi job chạy (≥1Hz theo brief). */
export const JOB_HEARTBEAT_MS = 500;

export interface JobContext {
  id: string;
  signal: AbortSignal;
  log(line: string): void;
  progress(pct: number, message?: string): void;
}

export interface JobOutcome {
  /** Tóm tắt JSON nhỏ lưu hàng jobs.result_json. */
  result?: unknown;
  /** Artifact kết quả đầy đủ (vd results.json của test job). */
  resultArtifact?: { data: Buffer | string; kind: string; mime: string };
}

export type JobHandler = (ctx: JobContext) => Promise<JobOutcome | undefined>;

export interface SubmitJobInput {
  kind: string;
  lane: JobLane;
  params?: unknown;
  actor?: string;
  role?: Role;
  handler: JobHandler;
}

export class JobError extends Error {
  readonly diagnostic: Diagnostic;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(`${code}: ${message}`);
    this.diagnostic = diag(code, 'error', message, undefined, JOB_CATALOG.get(code)?.hint ?? PJ_CATALOG.get(code)?.hint);
    this.status = status;
  }
}

interface QueuedJob {
  id: string;
  lane: JobLane;
  handler: JobHandler;
  controller: AbortController;
  logLines: string[];
  progress: number;
  lastLogPublishMs: number;
  heartbeat: ReturnType<typeof setInterval> | null;
  settle: Promise<void> | undefined;
}

export interface JobServiceOptions {
  repo: StoreRepo;
  artifacts: ArtifactStore;
  eventBus?: EventBus;
  audit?: AuditSink;
  now?: () => number;
}

export function toJobSummary(rec: JobRecord): JobSummary {
  const err = rec.error as Diagnostic | undefined;
  return {
    id: rec.id,
    kind: rec.kind,
    lane: rec.lane,
    state: rec.state,
    progress: rec.progress,
    ...(rec.actor !== undefined ? { actor: rec.actor } : {}),
    ...(rec.role !== undefined ? { role: rec.role } : {}),
    createdAt: rec.createdAt,
    ...(rec.startedAt !== undefined ? { startedAt: rec.startedAt } : {}),
    ...(rec.endedAt !== undefined ? { endedAt: rec.endedAt } : {}),
    ...(rec.logArtifact !== undefined ? { logArtifact: rec.logArtifact } : {}),
    ...(rec.resultArtifact !== undefined ? { resultArtifact: rec.resultArtifact } : {}),
    ...(err !== undefined && typeof err === 'object' && 'code' in err ? { error: err } : {}),
  };
}

export class JobService {
  readonly #repo: StoreRepo;
  readonly #artifacts: ArtifactStore;
  readonly #bus: EventBus | undefined;
  readonly #audit: AuditSink | undefined;
  readonly #now: () => number;
  readonly #queues: Record<JobLane, QueuedJob[]> = { sim: [], cpu: [], io: [] };
  readonly #running = new Map<string, QueuedJob>();
  readonly #queued = new Map<string, QueuedJob>();
  readonly #finishing = new Set<Promise<void>>();
  #closed = false;
  /** Job cũ bị đánh dấu error JOB-E002 lúc khởi động (restart). */
  readonly interruptedIds: string[];

  constructor(opts: JobServiceOptions) {
    this.#repo = opts.repo;
    this.#artifacts = opts.artifacts;
    this.#bus = opts.eventBus;
    this.#audit = opts.audit;
    this.#now = opts.now ?? (() => Date.now());
    this.interruptedIds = this.#repo.markInterruptedJobs(
      diag(
        'JOB-E002',
        'error',
        'job bị ngắt do server khởi động lại — không tự chạy lại',
        undefined,
        JOB_CATALOG.get('JOB-E002')?.hint,
      ),
    );
  }

  #iso(): string {
    return new Date(this.#now()).toISOString();
  }

  #publish(type: string, data: unknown): void {
    this.#bus?.publish('jobs', type, data);
  }

  submit(input: SubmitJobInput): JobSummary {
    if (this.#closed) {
      throw new JobError('PJ-E011', 409, 'dự án đang đóng — không nhận job mới');
    }
    const id = `job-${randomUUID()}`;
    const rec: JobRecord = {
      id,
      kind: input.kind,
      lane: input.lane,
      state: 'queued',
      progress: 0,
      ...(input.params !== undefined ? { params: input.params } : {}),
      ...(input.actor !== undefined ? { actor: input.actor } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      createdAt: this.#iso(),
    };
    this.#repo.insertJob(rec);
    const job: QueuedJob = {
      id,
      lane: input.lane,
      handler: input.handler,
      controller: new AbortController(),
      logLines: [],
      progress: 0,
      lastLogPublishMs: 0,
      heartbeat: null,
      settle: undefined,
    };
    this.#queued.set(id, job);
    this.#queues[input.lane].push(job);
    const summary = toJobSummary(rec);
    this.#publish('job.queued', summary);
    this.#pump(input.lane);
    return summary;
  }

  /** Chờ job tới trạng thái cuối (route file lớn lane io, P6.1.2). */
  async waitFor(id: string, timeoutMs = 600_000): Promise<JobSummary | undefined> {
    const deadline = this.#now() + timeoutMs;
    for (;;) {
      const summary = this.get(id);
      if (summary === undefined) return undefined;
      if (summary.state === 'done' || summary.state === 'error' || summary.state === 'cancelled') {
        return summary;
      }
      if (this.#now() > deadline) return summary;
      await new Promise((r) => setTimeout(r, 25));
    }
  }

  get(id: string): JobSummary | undefined {
    const rec = this.#repo.getJob(id);
    return rec === undefined ? undefined : toJobSummary(rec);
  }

  /** Kết quả job: summary + result artifact JSON đã parse (P6.2.5 preview). */
  async result(id: string): Promise<{ job: JobSummary; result: unknown } | undefined> {
    const rec = this.#repo.getJob(id);
    if (rec === undefined) return undefined;
    let result: unknown = rec.result ?? null;
    if (rec.resultArtifact !== undefined) {
      try {
        const raw = await this.#artifacts.get(rec.resultArtifact);
        result = JSON.parse(raw.toString('utf8')) as unknown;
      } catch {
        // Artifact hỏng/không JSON: giữ result tóm tắt, không bịa.
        result = rec.result ?? null;
      }
    }
    return { job: toJobSummary(rec), result };
  }

  list(opts: { limit: number; offset: number; state?: JobState | undefined; kind?: string | undefined }): {
    items: JobSummary[];
    total: number;
    limit: number;
    offset: number;
  } {
    const page = this.#repo.listJobs(opts);
    return {
      items: page.items.map(toJobSummary),
      total: page.total,
      limit: opts.limit,
      offset: opts.offset,
    };
  }

  snapshot(): { items: JobSummary[] } {
    return { items: this.list({ limit: 50, offset: 0 }).items };
  }

  /**
   * Hủy job: queued → cancelled ngay (handler không chạy); running →
   * cancelling + abort signal (handler tôn trọng signal dừng ≤2s với
   * test runner giữa các test). Không tồn tại/đã xong → JOB-E001.
   */
  cancel(id: string, ctx?: AuthContext): JobSummary {
    const rec = this.#repo.getJob(id);
    if (rec === undefined) {
      throw new JobError('JOB-E001', 404, `job '${id}' không tồn tại`);
    }
    const queued = this.#queued.get(id);
    if (queued !== undefined) {
      this.#queued.delete(id);
      const laneQueue = this.#queues[queued.lane];
      const i = laneQueue.indexOf(queued);
      if (i >= 0) laneQueue.splice(i, 1);
      queued.logLines.push('job bị hủy khi đang xếp hàng');
      const finishing = this.#finish(queued, 'cancelled', undefined, undefined, true);
      this.#finishing.add(finishing);
      void finishing.finally(() => this.#finishing.delete(finishing));
      this.#auditCancel(id, ctx);
      return this.get(id) as JobSummary;
    }
    const running = this.#running.get(id);
    if (running !== undefined) {
      this.#repo.updateJob(id, { state: 'cancelling' });
      running.controller.abort();
      this.#publish('job.cancelling', this.get(id));
      this.#auditCancel(id, ctx);
      return this.get(id) as JobSummary;
    }
    throw new JobError(
      'JOB-E001',
      409,
      `job '${id}' ở trạng thái ${rec.state} — chỉ job queued/running mới hủy được`,
    );
  }

  #auditCancel(id: string, ctx: AuthContext | undefined): void {
    if (ctx !== undefined) {
      this.#audit?.({ actor: ctx.actor, role: ctx.role, action: 'job.cancel', entity: id });
    }
  }

  #pump(lane: JobLane): void {
    const runningInLane = [...this.#running.values()].filter((j) => j.lane === lane).length;
    let slots = LANE_CONCURRENCY[lane] - runningInLane;
    while (slots > 0 && this.#queues[lane].length > 0) {
      const job = this.#queues[lane].shift() as QueuedJob;
      this.#queued.delete(job.id);
      this.#running.set(job.id, job);
      slots -= 1;
      job.settle = this.#run(job).finally(() => {
        this.#running.delete(job.id);
        this.#pump(lane);
      });
    }
  }

  async #run(job: QueuedJob): Promise<void> {
    this.#repo.updateJob(job.id, { state: 'running', startedAt: this.#iso() });
    this.#publish('job.running', this.get(job.id));
    job.heartbeat = setInterval(() => {
      this.#publish('job.progress', { id: job.id, state: 'running', progress: job.progress });
    }, JOB_HEARTBEAT_MS);
    const ctx: JobContext = {
      id: job.id,
      signal: job.controller.signal,
      log: (line) => {
        if (this.#closed) return;
        job.logLines.push(line);
        const now = this.#now();
        if (now - job.lastLogPublishMs >= 200) {
          job.lastLogPublishMs = now;
          this.#publish('job.log', { id: job.id, line });
        }
      },
      progress: (pct, message) => {
        if (this.#closed) return;
        job.progress = Math.min(100, Math.max(0, pct));
        this.#repo.updateJob(job.id, { progress: job.progress });
        this.#publish('job.progress', {
          id: job.id,
          state: 'running',
          progress: job.progress,
          ...(message !== undefined ? { message } : {}),
        });
      },
    };
    try {
      const outcome = (await job.handler(ctx)) ?? {};
      if (job.controller.signal.aborted) {
        await this.#finish(job, 'cancelled', outcome, undefined);
      } else {
        await this.#finish(job, 'done', outcome, undefined);
      }
    } catch (err) {
      if (job.controller.signal.aborted) {
        job.logLines.push(`hủy: ${err instanceof Error ? err.message : String(err)}`);
        await this.#finish(job, 'cancelled', undefined, undefined);
      } else {
        const message = err instanceof Error ? err.message : String(err);
        job.logLines.push(`lỗi: ${message}`);
        await this.#finish(
          job,
          'error',
          undefined,
          diag('JOB-E003', 'error', `job '${job.id}' thất bại: ${message}`, undefined, JOB_CATALOG.get('JOB-E003')?.hint),
        );
      }
    } finally {
      clearInterval(job.heartbeat);
      job.heartbeat = null;
    }
  }

  async #finish(
    job: QueuedJob,
    state: 'done' | 'error' | 'cancelled',
    outcome: JobOutcome | undefined,
    error: Diagnostic | undefined,
    stateFirst = false,
  ): Promise<void> {
    // Handler ghi muộn sau khi đóng dự án (quá trần chờ): lỗi cô lập,
    // không sập tiến trình, không ghi vào store đã đóng (P6.0.3).
    try {
      await this.#finishInner(job, state, outcome, error, stateFirst);
    } catch {
      job.logLines.push('ghi kết quả job sau khi đóng dự án bị bỏ qua (cô lập)');
    }
  }

  async #finishInner(
    job: QueuedJob,
    state: 'done' | 'error' | 'cancelled',
    outcome: JobOutcome | undefined,
    error: Diagnostic | undefined,
    stateFirst = false,
  ): Promise<void> {
    const writeState = (logArtifact?: string, resultArtifact?: string): void => {
      this.#repo.updateJob(job.id, {
        state,
        progress: state === 'done' ? 100 : job.progress,
        ...(outcome?.result !== undefined ? { result: outcome.result } : {}),
        ...(logArtifact !== undefined ? { logArtifact } : {}),
        ...(resultArtifact !== undefined ? { resultArtifact } : {}),
        ...(error !== undefined ? { error } : {}),
        endedAt: this.#iso(),
      });
    };
    // Cancel queued: state cuối ghi ngay để summary trả về đúng; các
    // trường hợp khác gắn artifact trước rồi mới ghi state cuối một lần
    // (người đọc thấy done là thấy đủ log/result artifact).
    if (stateFirst) writeState();
    const log = await this.#artifacts.put(Buffer.from(job.logLines.join('\n') + '\n', 'utf8'), {
      kind: 'job-log',
      mime: 'text/plain',
      meta: { jobId: job.id },
    });
    let resultArtifact: string | undefined;
    if (outcome?.resultArtifact !== undefined) {
      resultArtifact = (
        await this.#artifacts.put(outcome.resultArtifact.data, {
          kind: outcome.resultArtifact.kind,
          mime: outcome.resultArtifact.mime,
          meta: { jobId: job.id },
        })
      ).id;
    }
    if (stateFirst) {
      this.#repo.updateJob(job.id, {
        logArtifact: log.id,
        ...(resultArtifact !== undefined ? { resultArtifact } : {}),
      });
    } else {
      writeState(log.id, resultArtifact);
    }
    this.#publish(`job.${state}`, this.get(job.id));
  }

  get closed(): boolean {
    return this.#closed;
  }

  /**
   * Đóng: hủy job xếp hàng, abort job đang chạy, chờ settle tới trần
   * `timeoutMs` (mặc định 5 s, tiêm được khi test). Quá trần: job còn
   * chạy bị đánh dấu error JOB-E002 (đóng dự án, job không dừng), phát
   * PJ-W001 và việc đóng tiếp tục — handler ghi muộn bị cô lập ở
   * #finish/log/progress. Idempotent.
   */
  async close(timeoutMs = 5000): Promise<Diagnostic[]> {
    if (this.#closed) return [];
    this.#closed = true;
    for (const id of [...this.#queued.keys()]) {
      try {
        this.cancel(id);
      } catch {
        // Job vừa chuyển trạng thái — bỏ qua khi đóng.
      }
    }
    const running = [...this.#running.values()];
    for (const job of running) job.controller.abort();
    const settled = Promise.allSettled([
      ...running.map((j) => j.settle ?? Promise.resolve()),
      ...this.#finishing,
    ]);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = await Promise.race([
      settled.then(() => false),
      new Promise<boolean>((resolveRace) => {
        timer = setTimeout(() => { resolveRace(true); }, timeoutMs);
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
    if (!timedOut) return [];
    const diagnostics: Diagnostic[] = [];
    for (const job of running) {
      const rec = this.#repo.getJob(job.id);
      if (rec !== undefined && (rec.state === 'running' || rec.state === 'cancelling')) {
        this.#repo.updateJob(job.id, {
          state: 'error',
          error: diag(
            'JOB-E002',
            'error',
            `job '${job.id}' bị ngắt do đóng dự án — handler không dừng trong trần ${String(timeoutMs)} ms`,
            undefined,
            JOB_CATALOG.get('JOB-E002')?.hint,
          ),
          endedAt: this.#iso(),
        });
      }
      diagnostics.push(
        diag(
          'PJ-W001',
          'warning',
          `đóng dự án: job '${job.id}' không dừng trong trần ${String(timeoutMs)} ms — đã đánh dấu error, đóng tiếp tục`,
          undefined,
          PJ_CATALOG.get('PJ-W001')?.hint,
        ),
      );
    }
    return diagnostics;
  }
}
