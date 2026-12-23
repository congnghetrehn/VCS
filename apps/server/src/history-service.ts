// HistoryService — @vcs/server (M6 §10.3/§8.4, P6.4.4 Q1–Q3=A).
// Sampler SimComponent pha gateways: mẫu sim time theo sampleMs cấu
// hình, chỉ điểm đổi, bool→0/1, chuỗi không vào lịch sử số; epoch mới
// khi open/reset/restore/thời gian lùi/hết replay (không trộn trục,
// không ghi đè mẫu cũ). Định nghĩa trend + retention ở
// hmi/trends.json (định nghĩa = git, etag atomic, chặn symlink thoát
// gốc); mẫu bền ở SQLite v10 (kết quả = DB). Retention không tự xóa
// ngầm — xóa tường minh engineer + audit ở repo.

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import {
  compileHmiExpr,
  createHmiResolver,
  hmiTagTypeOf,
  parseTrendsFile,
  trendCsv,
  validateTrendPens,
  DEFAULT_TRENDS_FILE,
  type HmiTagInfo,
  type TrendsFile,
} from '@vcs/hmi';
import {
  downsampleLttb,
  downsampleMinMax,
  type HistoryMethod,
  type SimComponent,
  type TracePoint,
} from '@vcs/kernel';
import {
  HMI_CATALOG,
  diag,
  type Diagnostic,
  type EquipmentInstance,
  type Role,
  type TagDef,
  type TagValue,
} from '@vcs/schemas';
import type { HistoryEpochReason, StoreRepo } from '@vcs/store';
import type { AuditSink } from './auth.js';

export const TRENDS_REL_PATH = 'hmi/trends.json';

export class HistoryServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    super(diagnostics[0]?.message ?? 'history error');
    this.name = 'HistoryServiceError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
}

function hmiDiag(code: string, message: string): Diagnostic {
  return diag(code, 'error', message, undefined, HMI_CATALOG.get(code)?.hint);
}

export interface HistoryActor {
  actor: string;
  role: Role;
}

export interface HistoryServiceOptions {
  dir: string;
  tags: readonly TagDef[];
  equipment: readonly EquipmentInstance[];
  repo: StoreRepo;
  audit: AuditSink;
  readTag: (name: string) => TagValue | undefined;
  onDiagnostic?: (d: Diagnostic) => void;
  alarmIds?: () => readonly string[];
  initialFile?: TrendsFile;
  initialEtag?: string | null;
  initialDiagnostics?: Diagnostic[];
}

/** Kiểm toàn bộ định nghĩa trend: pen tag + compile pen expr. */
export function validateTrendsFile(
  file: TrendsFile,
  tags: readonly TagDef[],
  equipment: readonly EquipmentInstance[],
  alarmIds: readonly string[] = [],
): Diagnostic[] {
  const tagInfo: Record<string, HmiTagInfo> = {};
  for (const t of tags) tagInfo[t.name] = { type: hmiTagTypeOf(t.type), area: t.area };
  const equipmentMap: Record<string, Record<string, string>> = {};
  for (const inst of equipment) equipmentMap[inst.id] = { ...(inst.signals ?? {}) };
  const resolver = createHmiResolver(
    tagInfo,
    equipmentMap,
    alarmIds,
  );
  const diagnostics: Diagnostic[] = [];
  for (const trend of file.trends) {
    diagnostics.push(...validateTrendPens(trend.pens, tagInfo, `trend '${trend.id}'`));
    for (const pen of trend.pens) {
      if (pen.expr !== undefined) {
        const compiled = compileHmiExpr(pen.expr, resolver, {
          label: `trend '${trend.id}' pen '${pen.id}'.expr`,
        });
        if (!compiled.ok) diagnostics.push(...compiled.diagnostics);
      }
    }
  }
  return diagnostics;
}

async function trendsPathInsideProject(dir: string): Promise<boolean> {
  let rootReal: string;
  try {
    rootReal = await realpath(dir);
  } catch {
    return true;
  }
  let probe = join(dir, 'hmi', 'trends.json');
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

function symlinkDiag(): Diagnostic {
  return hmiDiag('HMI-E008', `${TRENDS_REL_PATH} thoát gốc dự án qua symlink — bị chặn, không đọc/ghi`);
}

/** Đọc + parse + validate trends.json; vắng file = mặc định + etag null. */
export async function loadTrendsFile(
  dir: string,
  tags: readonly TagDef[],
  equipment: readonly EquipmentInstance[],
  alarmIds: readonly string[] = [],
): Promise<{ file: TrendsFile; etag: string | null; diagnostics: Diagnostic[] }> {
  if (!(await trendsPathInsideProject(dir))) {
    return { file: DEFAULT_TRENDS_FILE, etag: null, diagnostics: [symlinkDiag()] };
  }
  let text: string;
  try {
    text = await readFile(join(dir, 'hmi', 'trends.json'), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { file: DEFAULT_TRENDS_FILE, etag: null, diagnostics: [] };
    }
    return {
      file: DEFAULT_TRENDS_FILE,
      etag: null,
      diagnostics: [
        hmiDiag(
          'HMI-E008',
          `không đọc được ${TRENDS_REL_PATH}: ${err instanceof Error ? err.message : String(err)}`,
        ),
      ],
    };
  }
  const etag = createHash('sha256').update(text, 'utf8').digest('hex');
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text) as unknown;
  } catch (err) {
    return {
      file: DEFAULT_TRENDS_FILE,
      etag,
      diagnostics: [
        hmiDiag(
          'HMI-E008',
          `${TRENDS_REL_PATH} không phải JSON hợp lệ: ${err instanceof Error ? err.message : String(err)}`,
        ),
      ],
    };
  }
  const parsed = parseTrendsFile(parsedJson);
  if (!parsed.ok) return { file: DEFAULT_TRENDS_FILE, etag, diagnostics: parsed.diagnostics };
  const diagnostics = validateTrendsFile(parsed.file, tags, equipment, alarmIds);
  return { file: parsed.file, etag, diagnostics };
}

export interface HistoryQueryResult {
  epoch: number | null;
  sampleMs: number;
  method: HistoryMethod;
  series: Array<{
    tag: string;
    points: TracePoint[];
    totalInRange: number;
    downsampled: boolean;
  }>;
}

export class HistoryService implements SimComponent {
  readonly id = 'history';
  // Quan sát viên ngoài trạng thái sim: không vào snapshot (gate
  // P6.4.4 — equivalence bundle tươi không sampler vẫn restore được
  // snapshot phiên live; snapshot cũ không có history vẫn restore
  // được, restore() mở epoch mới).
  readonly transient = true;
  readonly #opts: HistoryServiceOptions;
  readonly #numericTags: readonly TagDef[];
  #file: TrendsFile;
  #etag: string | null;
  #diagnostics: Diagnostic[];
  #epoch: number | null = null;
  #samplesInEpoch = 0;
  #lastSampleMs: number | null = null;
  #lastSimMs: number | null = null;
  #lastValues = new Map<string, number>();
  #suspended = 0;
  #suspendedSteps = 0;
  #errorReported = false;
  #writeChain: Promise<unknown> = Promise.resolve();

  constructor(opts: HistoryServiceOptions) {
    this.#opts = opts;
    this.#numericTags = opts.tags.filter((t) => t.type !== 'String');
    this.#file = opts.initialFile ?? DEFAULT_TRENDS_FILE;
    this.#etag = opts.initialEtag ?? null;
    this.#diagnostics = opts.initialDiagnostics ?? [];
  }

  get file(): TrendsFile {
    return this.#file;
  }

  get epoch(): number | null {
    return this.#epoch ?? this.#opts.repo.latestHistoryEpoch();
  }

  diagnostics(): Diagnostic[] {
    return this.#diagnostics;
  }

  config(): {
    file: TrendsFile;
    etag: string | null;
    stats: ReturnType<StoreRepo['historyStats']>;
    epochs: ReturnType<StoreRepo['listHistoryEpochs']>;
    diagnostics: Diagnostic[];
  } {
    return {
      file: this.#file,
      etag: this.#etag,
      stats: this.#opts.repo.historyStats(),
      epochs: this.#opts.repo.listHistoryEpochs(),
      diagnostics: this.#diagnostics,
    };
  }

  /**
   * Reload trends.json sau files.changed: hỏng giữ bản cũ +
   * diagnostic. Tuần tự qua cùng hàng đợi ghi (gate P6.4.4: reload
   * đọc bản cũ chạy đua PUT ghi bản mới có thể đè ngược file/etag
   * trong bộ nhớ bằng bản cũ).
   */
  async reload(): Promise<void> {
    const run = this.#writeChain.then(async () => {
      const loaded = await loadTrendsFile(
        this.#opts.dir,
        this.#opts.tags,
        this.#opts.equipment,
        this.#opts.alarmIds?.() ?? [],
      );
      if (loaded.diagnostics.length > 0) {
        this.#diagnostics = loaded.diagnostics;
        return;
      }
      this.#file = loaded.file;
      this.#etag = loaded.etag;
      this.#diagnostics = [];
    });
    this.#writeChain = run.catch(() => undefined);
    return run;
  }

  #openEpoch(reason: HistoryEpochReason): void {
    // Epoch vừa mở chưa có mẫu nào thì dùng lại (reset lặp trước khi
    // chạy không sinh epoch rỗng hàng loạt); lý do giữ của lần mở đầu.
    if (this.#epoch !== null && this.#samplesInEpoch === 0) {
      this.#lastSampleMs = null;
      this.#lastValues.clear();
      return;
    }
    this.#epoch = this.#opts.repo.openHistoryEpoch(reason);
    this.#samplesInEpoch = 0;
    this.#lastSampleMs = null;
    this.#lastValues.clear();
    this.#errorReported = false;
  }

  step(simTimeMs: number): void {
    if (this.#suspended > 0) {
      this.#suspendedSteps += 1;
      return;
    }
    try {
      if (this.#epoch === null) this.#openEpoch('open');
      else if (this.#lastSimMs !== null && simTimeMs < this.#lastSimMs) {
        this.#openEpoch('time-backwards');
      }
      this.#lastSimMs = simTimeMs;
      const sampleMs = this.#file.retention.sampleMs;
      if (this.#lastSampleMs !== null && simTimeMs - this.#lastSampleMs < sampleMs) return;
      const samples: Array<{ tag: string; value: number }> = [];
      for (const def of this.#numericTags) {
        const raw = this.#opts.readTag(def.name);
        if (raw === undefined || typeof raw === 'string') continue;
        const value = typeof raw === 'boolean' ? (raw ? 1 : 0) : raw;
        if (!Number.isFinite(value)) continue;
        if (this.#lastValues.get(def.name) !== value) {
          samples.push({ tag: def.name, value });
        }
      }
      if (samples.length > 0 && this.#epoch !== null) {
        this.#opts.repo.appendHistorySamples({
          epoch: this.#epoch,
          simMs: simTimeMs,
          samples,
        });
        for (const s of samples) this.#lastValues.set(s.tag, s.value);
        this.#samplesInEpoch += samples.length;
      }
      this.#lastSampleMs = simTimeMs;
    } catch (err) {
      // Lỗi ghi lịch sử không làm hỏng bước sim nhưng không nuốt:
      // diagnostic một lần/epoch + giữ lastSample để thử lại bước sau.
      if (!this.#errorReported) {
        this.#errorReported = true;
        this.#opts.onDiagnostic?.(
          hmiDiag(
            'HMI-E008',
            `ghi lịch sử trend thất bại ở sim ${String(simTimeMs)} ms: ${err instanceof Error ? err.message : String(err)} — mẫu mốc này chưa được ghi, kiểm tra DB .vcs/vcs.db`,
          ),
        );
      }
    }
  }

  reset(): void {
    this.#lastSimMs = null;
    if (this.#epoch !== null) {
      try {
        this.#openEpoch('reset');
      } catch (err) {
        this.#opts.onDiagnostic?.(
          hmiDiag('HMI-E008', `mở epoch lịch sử sau reset thất bại: ${err instanceof Error ? err.message : String(err)}`),
        );
      }
    }
  }

  snapshot(): unknown {
    return { epoch: this.#epoch, lastSampleMs: this.#lastSampleMs };
  }

  restore(): void {
    // Restore về mốc cũ = trục mới: epoch mới, không ghi đè mẫu cũ.
    this.#lastSimMs = null;
    if (this.#epoch !== null) {
      try {
        this.#openEpoch('restore');
      } catch (err) {
        this.#opts.onDiagnostic?.(
          hmiDiag('HMI-E008', `mở epoch lịch sử sau restore thất bại: ${err instanceof Error ? err.message : String(err)}`),
        );
      }
    }
  }

  /** Ngưng lấy mẫu khi replay (như alarm history); hết replay epoch mới. */
  suspendHistory(): () => void {
    this.#suspended += 1;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.#suspended -= 1;
      if (this.#suspended === 0 && this.#suspendedSteps > 0) {
        this.#suspendedSteps = 0;
        this.#lastSimMs = null;
        if (this.#epoch !== null) {
          try {
            this.#openEpoch('replay-end');
          } catch (err) {
            this.#opts.onDiagnostic?.(
              hmiDiag('HMI-E008', `mở epoch lịch sử sau replay thất bại: ${err instanceof Error ? err.message : String(err)}`),
            );
          }
        }
      }
    };
  }

  /** Epoch chỉ định phải tồn tại (gate P6.4.4: epoch lạ trả rỗng im
   * lặng trông như "không có dữ liệu" — bằng chứng sai lệch). */
  #assertEpoch(epoch: number): void {
    if (!this.#opts.repo.listHistoryEpochs().some((e) => e.epoch === epoch)) {
      throw new HistoryServiceError(400, [
        hmiDiag('HMI-E008', `epoch lịch sử ${String(epoch)} không tồn tại — chọn epoch trong danh sách trends`),
      ]);
    }
  }

  #assertTags(tags: readonly string[]): void {
    const byName = new Map(this.#opts.tags.map((t) => [t.name, t]));
    for (const tag of tags) {
      const def = byName.get(tag);
      if (def === undefined) {
        throw new HistoryServiceError(400, [
          diag(
            'HMI-E002',
            'error',
            `tag '${tag}' không tồn tại`,
            undefined,
            'Kiểm tra tên tag trong tags.yaml (phân biệt hoa/thường).',
          ),
        ]);
      }
      if (def.type === 'String') {
        throw new HistoryServiceError(400, [
          hmiDiag('HMI-E008', `tag '${tag}' là chuỗi — lịch sử trend chỉ chứa bool/số`),
        ]);
      }
    }
  }

  query(input: {
    tags: readonly string[];
    fromMs: number;
    toMs: number;
    maxPoints: number;
    method: HistoryMethod;
    epoch?: number | undefined;
  }): HistoryQueryResult {
    this.#assertTags(input.tags);
    if (input.epoch !== undefined) this.#assertEpoch(input.epoch);
    const epoch = input.epoch ?? this.epoch;
    if (epoch === null) {
      return {
        epoch: null,
        sampleMs: this.#file.retention.sampleMs,
        method: input.method,
        series: input.tags.map((tag) => ({
          tag, points: [], totalInRange: 0, downsampled: false,
        })),
      };
    }
    const raw = this.#opts.repo.queryHistory({
      epoch,
      tags: input.tags,
      fromMs: input.fromMs,
      toMs: input.toMs,
      // Trần raw trước downsample (stride đều, totalInRange vẫn thật).
      rawLimit: { kind: 'stride', max: 60_000 },
    });
    return {
      epoch,
      sampleMs: this.#file.retention.sampleMs,
      method: input.method,
      series: raw.map((s) => {
        // Điểm neo tính trong trần maxPoints trả về (gate P6.4.4:
        // neo + maxPoints vượt trần hợp đồng API).
        const budget = s.anchor !== undefined ? Math.max(1, input.maxPoints - 1) : input.maxPoints;
        const down =
          input.method === 'lttb'
            ? downsampleLttb(s.points, budget)
            : downsampleMinMax(s.points, budget);
        const points =
          s.anchor !== undefined && (down[0] === undefined || down[0].t > s.anchor.t)
            ? [s.anchor, ...down]
            : down;
        return {
          tag: s.tag,
          points,
          totalInRange: s.totalInRange,
          downsampled: s.rawTruncated === true || down.length < s.points.length,
        };
      }),
    };
  }

  exportCsv(input: {
    tags: readonly string[];
    fromMs: number;
    toMs: number;
    epoch?: number | undefined;
  }): { body: string; filename: string; rows: number; truncated: boolean } {
    this.#assertTags(input.tags);
    if (input.epoch !== undefined) this.#assertEpoch(input.epoch);
    const epoch = input.epoch ?? this.epoch;
    const raw =
      epoch === null
        ? input.tags.map((tag) => ({
            tag,
            points: [] as TracePoint[],
            anchor: undefined as TracePoint | undefined,
            rawTruncated: false,
          }))
        : this.#opts.repo
            .queryHistory({
              epoch,
              tags: input.tags,
              fromMs: input.fromMs,
              toMs: input.toMs,
              // CSV trần 50.000 hàng: chỉ cần 50.000 điểm đầu mỗi tag
              // (điểm cần cho 50.000 mốc hợp đầu tiên có hạng ≤50.000
              // trong tag của nó) — không nạp toàn bộ lịch sử.
              rawLimit: { kind: 'earliest', max: 50_000 },
            })
            .map((s) => ({
              tag: s.tag,
              points: s.points,
              anchor: s.anchor,
              rawTruncated: s.rawTruncated === true,
            }));
    const out = trendCsv(
      raw.map((s) => ({ label: s.tag, points: s.points, anchor: s.anchor })),
    );
    return {
      body: out.csv,
      filename: `trend-history-epoch${String(epoch ?? 0)}.csv`,
      rows: out.rows,
      truncated: out.truncated || raw.some((s) => s.rawTruncated),
    };
  }

  deleteHistory(
    input: {
      confirm: boolean;
      reason: string;
      beforeEpoch?: number | undefined;
      beforeSimMs?: number | undefined;
      epoch?: number | undefined;
      applyRetention?: boolean | undefined;
    },
    actor: HistoryActor,
  ): { deleted: number } {
    if (!input.confirm || input.reason.trim() === '') {
      throw new HistoryServiceError(400, [
        hmiDiag('HMI-E008', 'xóa lịch sử trend cần confirm:true và lý do không rỗng — chưa xóa gì'),
      ]);
    }
    const criteria =
      (input.beforeEpoch !== undefined ? 1 : 0) +
      (input.beforeSimMs !== undefined ? 1 : 0) +
      (input.applyRetention === true ? 1 : 0);
    if (criteria !== 1) {
      throw new HistoryServiceError(400, [
        hmiDiag(
          'HMI-E008',
          'xóa lịch sử trend cần đúng một tiêu chí: beforeEpoch, beforeSimMs hoặc applyRetention — không xóa toàn bộ ngầm',
        ),
      ]);
    }
    if (input.beforeSimMs !== undefined && input.epoch !== undefined) {
      this.#assertEpoch(input.epoch);
    }
    try {
      const deleted = this.#opts.repo.deleteHistory({
        actor: actor.actor,
        role: actor.role,
        reason: input.reason.trim(),
        ...(input.beforeEpoch !== undefined ? { beforeEpoch: input.beforeEpoch } : {}),
        ...(input.beforeSimMs !== undefined
          ? {
              beforeSimMs: input.beforeSimMs,
              epoch: input.epoch ?? this.epoch ?? undefined,
            }
          : {}),
        ...(input.applyRetention === true
          ? {
              retention: {
                maxAgeMs: this.#file.retention.maxAgeMs,
                maxPointsPerTag: this.#file.retention.maxPointsPerTag,
              },
            }
          : {}),
      });
      if (deleted > 0) {
        // Sampler ghi lại baseline mọi tag ở mốc mẫu kế (gate
        // P6.4.4: xóa mẫu epoch hiện hành mà giữ cache giá trị cũ
        // thì trend trống vô hạn tới khi tag đổi — mất mốc hiện tại).
        this.#lastValues.clear();
      }
      return { deleted };
    } catch (err) {
      throw new HistoryServiceError(400, [
        hmiDiag('HMI-E008', err instanceof Error ? err.message : String(err)),
      ]);
    }
  }

  /** Ghi trends.json: hàng đợi tuần tự + etag bộ nhớ/đĩa + symlink + atomic. */
  async updateTrends(
    next: TrendsFile,
    expectedEtag: string | null,
    actor: HistoryActor,
  ): Promise<{ etag: string }> {
    const run = this.#writeChain.then(() =>
      this.#updateTrendsInner(next, expectedEtag, actor),
    );
    this.#writeChain = run.catch(() => undefined);
    return run;
  }

  async #updateTrendsInner(
    next: TrendsFile,
    expectedEtag: string | null,
    actor: HistoryActor,
  ): Promise<{ etag: string }> {
    if (expectedEtag !== this.#etag) {
      throw new HistoryServiceError(409, [
        hmiDiag('HMI-E008', `${TRENDS_REL_PATH} đã đổi từ lúc đọc (etag lệch) — đọc lại rồi sửa lại`),
      ]);
    }
    if (!(await trendsPathInsideProject(this.#opts.dir))) {
      throw new HistoryServiceError(400, [symlinkDiag()]);
    }
    let diskEtag: string | null = null;
    try {
      const diskText = await readFile(join(this.#opts.dir, 'hmi', 'trends.json'), 'utf8');
      diskEtag = createHash('sha256').update(diskText, 'utf8').digest('hex');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new HistoryServiceError(409, [
          hmiDiag(
            'HMI-E008',
            `không đọc được ${TRENDS_REL_PATH} trên đĩa để kiểm etag: ${err instanceof Error ? err.message : String(err)}`,
          ),
        ]);
      }
    }
    if (diskEtag !== expectedEtag) {
      throw new HistoryServiceError(409, [
        hmiDiag('HMI-E008', `${TRENDS_REL_PATH} trên đĩa đã đổi từ lúc đọc (etag đĩa lệch) — đọc lại rồi sửa lại, chưa ghi đè`),
      ]);
    }
    const diagnostics = validateTrendsFile(
      next,
      this.#opts.tags,
      this.#opts.equipment,
      this.#opts.alarmIds?.() ?? [],
    );
    if (diagnostics.length > 0) throw new HistoryServiceError(400, diagnostics);
    const text = `${JSON.stringify(next, null, 2)}\n`;
    const reparsed = parseTrendsFile(JSON.parse(text) as unknown);
    if (!reparsed.ok) throw new HistoryServiceError(400, reparsed.diagnostics);
    const abs = join(this.#opts.dir, 'hmi', 'trends.json');
    await mkdir(dirname(abs), { recursive: true });
    if (!(await trendsPathInsideProject(this.#opts.dir))) {
      throw new HistoryServiceError(400, [symlinkDiag()]);
    }
    const tmp = `${abs}.tmp-${randomUUID()}`;
    await writeFile(tmp, text, 'utf8');
    await rename(tmp, abs);
    this.#file = next;
    this.#etag = createHash('sha256').update(text, 'utf8').digest('hex');
    this.#diagnostics = [];
    this.#opts.audit({
      actor: actor.actor,
      role: actor.role,
      action: 'hmi.trends.updated',
      entity: TRENDS_REL_PATH,
      detail: {
        trends: next.trends.map((t) => t.id),
        retention: next.retention,
      },
    });
    return { etag: this.#etag };
  }
}
