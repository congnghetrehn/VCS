// AlarmService — @vcs/server (M6 §10.2, P6.4.1 Q1–Q3=A).
// Nạp alarms/alarms.yaml (vắng = 0 alarm; hỏng lúc mở chặn mở ở
// validateProject; sửa khi đang mở reload, hỏng giữ bản cũ +
// diagnostic), engine pha gateways đọc tag qua broker, sự kiện ghi
// alarms_history append-only + publish WS topic alarms; ack/shelve/
// commit gợi ý ghi audit. Gợi ý chỉ preview, tick + etag mới ghi file.

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import {
  AlarmEngine,
  AlarmError,
  computeAlarmStats,
  serializeAlarmsYaml,
  suggestAlarms,
  type AlarmStats,
  type AlarmEvent,
  type AlarmSuggestPreview,
} from '@vcs/alarms';
import {
  ALM_CATALOG,
  alarmStatistics,
  formatDiagnostic,
  EMPTY_ALARMS_FILE,
  diag,
  parseAlarmsYaml,
  type AlarmStatisticsConfig,
  type AlarmsFile,
  type Diagnostic,
  type EquipmentInstance,
  type Role,
  type TagDef,
  type TagValue,
} from '@vcs/schemas';
import { TagBroker, type SimulationBundle } from '@vcs/kernel';
import type { AlarmHistoryRecord, StoreRepo } from '@vcs/store';
import { ceMatrixSchema, type CeMatrix } from '@vcs/testing';
import type { AuditSink } from './auth.js';

export const ALARMS_REL_PATH = 'alarms/alarms.yaml';

export class AlarmServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    super(diagnostics[0]?.message ?? 'alarm error');
    this.name = 'AlarmServiceError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
}

function almDiag(code: string, message: string): Diagnostic {
  return diag(code, 'error', message, undefined, ALM_CATALOG.get(code)?.hint);
}

export interface AlarmActor {
  actor: string;
  role: Role;
}

export interface AlarmServiceOptions {
  dir: string;
  tags: readonly TagDef[];
  equipment: readonly EquipmentInstance[];
  repo: StoreRepo;
  audit: AuditSink;
  publish: (topic: string, type: string, data: unknown) => void;
  readTag: (name: string) => TagValue | undefined;
  writeTag: (name: string, value: TagValue) => void;
  /** Định nghĩa đã validate lúc mở (validateProject); vắng = rỗng. */
  initialFile?: AlarmsFile;
  /**
   * Ghi journal đầu vào khi ack/shelve/unshelve thành công (P6.4.2):
   * host nối InputJournal của bundle; journal tắt = no-op phía host.
   * Không gọi khi đang replay (suspendHistory) để tránh nhân đôi.
   */
  /**
   * Hàng alarms_history vừa ghi (P6.4.7 training nối alarm history):
   * không gọi khi replay suspendHistory (không nhân đôi sự kiện
   * training). Host tự bắt lỗi — lỗi nối không hủy transition alarm.
   */
  onHistory?: (record: AlarmHistoryRecord) => void;
  recordJournal?: (
    input:
      | { kind: 'alarm.ack' | 'alarm.unshelve'; alarmId: string; actor: string; role: Role }
      | { kind: 'alarm.shelve'; alarmId: string; actor: string; role: Role; durationMs: number },
  ) => void;
  initialEtag?: string | null;
}

/**
 * Đường alarms.yaml có nằm trong gốc dự án thật không (chặn symlink/
 * junction thoát gốc như files.ts/intake — gate P6.4.1: commit gợi ý
 * không được ghi ra ngoài dự án qua thư mục alarms là symlink).
 * Kiểm tổ tiên tồn tại gần nhất của đích.
 */
async function alarmsPathInsideProject(dir: string): Promise<boolean> {
  let rootReal: string;
  try {
    rootReal = await realpath(dir);
  } catch {
    return true; // gốc không đọc được: để readFile báo lỗi/ENOENT như cũ
  }
  let probe = join(dir, 'alarms', 'alarms.yaml');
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
  return almDiag('ALM-E001', `${ALARMS_REL_PATH} thoát gốc dự án qua symlink — bị chặn, không đọc/ghi`);
}

/** Đọc + parse + validate alarms.yaml; vắng file = rỗng + etag null. */
export async function loadAlarmsFile(
  dir: string,
  tags: readonly TagDef[],
  equipment: readonly EquipmentInstance[],
): Promise<{ file: AlarmsFile; etag: string | null; diagnostics: Diagnostic[] }> {
  if (!(await alarmsPathInsideProject(dir))) {
    return { file: EMPTY_ALARMS_FILE, etag: null, diagnostics: [symlinkDiag()] };
  }
  let text: string;
  try {
    text = await readFile(join(dir, 'alarms', 'alarms.yaml'), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { file: EMPTY_ALARMS_FILE, etag: null, diagnostics: [] };
    }
    return {
      file: EMPTY_ALARMS_FILE,
      etag: null,
      diagnostics: [
        almDiag(
          'ALM-E001',
          `không đọc được ${ALARMS_REL_PATH}: ${err instanceof Error ? err.message : String(err)}`,
        ),
      ],
    };
  }
  const etag = createHash('sha256').update(text, 'utf8').digest('hex');
  const parsed = parseAlarmsYaml(text, ALARMS_REL_PATH);
  if (parsed.file === undefined) return { file: EMPTY_ALARMS_FILE, etag, diagnostics: parsed.diagnostics };
  const diagnostics = AlarmEngine.validate(parsed.file, tags, equipment);
  return { file: parsed.file, etag, diagnostics };
}

/**
 * Đăng ký alarm engine vào bundle test/equivalence như phiên live
 * (P6.4.2 @ALM + snapshot component 'alarms'): nạp alarms.yaml, hỏng
 * = ném lỗi nêu diagnostic; host không onEvent nên không ghi
 * alarms_history/audit của dự án. Trả engine đã đăng ký.
 */
export async function attachAlarmEngine(
  bundle: SimulationBundle,
  dir: string,
  tags: readonly TagDef[],
  equipment: readonly EquipmentInstance[],
): Promise<AlarmEngine> {
  const loaded = await loadAlarmsFile(dir, tags, equipment);
  if (loaded.diagnostics.length > 0) {
    throw new Error(
      `không nạp được alarms/alarms.yaml: ${loaded.diagnostics.map((d) => formatDiagnostic(d)).join('; ')}`,
    );
  }
  const broker = new TagBroker(bundle, { now: () => 0 });
  const engine = new AlarmEngine(loaded.file, {
    tags,
    equipment,
    host: {
      readTag: (name) => {
        try {
          return broker.read(name).value;
        } catch {
          return undefined;
        }
      },
      writeTag: (name, value) => {
        const r = broker.write(name, value, 'gateway', { journalSource: 'gateway' });
        if (!r.ok) throw new Error(r.message);
      },
    },
  });
  bundle.sim.register('gateways', engine);
  return engine;
}

export class AlarmService {
  readonly engine: AlarmEngine;
  readonly #opts: AlarmServiceOptions;
  #etag: string | null;
  #diagnostics: Diagnostic[] = [];
  #historySuspended = 0;
  #writeChain: Promise<unknown> = Promise.resolve();

  constructor(opts: AlarmServiceOptions) {
    this.#opts = opts;
    this.#etag = opts.initialEtag ?? null;
    this.engine = new AlarmEngine(opts.initialFile ?? EMPTY_ALARMS_FILE, {
      tags: opts.tags,
      equipment: opts.equipment,
      host: {
        readTag: opts.readTag,
        writeTag: opts.writeTag,
        onEvent: (event) => { this.#onEvent(event); },
      },
    });
  }

  /**
   * Tạm ngưng ghi lịch sử khi replay bản ghi trong phiên live (P6.4.2
   * journal ack/shelve): mọi transition kể cả ack có actor đều không
   * ghi hàng mới — hàng gốc đã có lúc ghi thật, replay chỉ tái tạo
   * trạng thái. Replay áp ack/shelve thẳng vào engine (applier),
   * không qua ack()/shelve()/unshelve() của service: thao tác thật
   * qua API trong lúc replay bị chặn 409 (gate P6.4.2) thay vì bị
   * nuốt lịch sử/journal mà vẫn ghi audit. Trả hàm khôi phục
   * (idempotent).
   */
  suspendHistory(): () => void {
    this.#historySuspended += 1;
    let done = false;
    return () => {
      if (!done) {
        done = true;
        this.#historySuspended -= 1;
      }
    };
  }

  #onEvent(event: AlarmEvent): void {
    if (this.#historySuspended > 0) {
      this.#opts.publish('alarms', 'alarm.snapshot', this.snapshot());
      return;
    }
    const record = this.#opts.repo.appendAlarmHistory({
      alarmId: event.alarmId,
      kind: event.kind,
      fromState: event.fromState,
      toState: event.toState,
      simMs: event.simMs,
      ...(event.actor !== undefined ? { actor: event.actor } : {}),
      ...(event.role !== undefined ? { role: event.role } : {}),
      ...(event.value !== undefined ? { value: event.value } : {}),
      ...(event.detail !== undefined ? { detail: event.detail } : {}),
    });
    this.#opts.onHistory?.(record);
    this.#opts.publish('alarms', 'alarm.event', event);
    this.#opts.publish('alarms', 'alarm.snapshot', this.snapshot());
  }

  snapshot(): {
    alarms: ReturnType<AlarmEngine['views']>;
    counts: ReturnType<AlarmEngine['counts']>;
    simMs: number;
    etag: string | null;
    diagnostics: Diagnostic[];
  } {
    return {
      alarms: this.engine.views(),
      counts: this.engine.counts(),
      simMs: this.engine.simMs,
      etag: this.#etag,
      diagnostics: this.#diagnostics,
    };
  }

  diagnostics(): Diagnostic[] {
    return this.#diagnostics;
  }

  /** Reload sau files.changed: hỏng giữ bản cũ + diagnostic, không sập sim. */
  async reload(): Promise<void> {
    const loaded = await loadAlarmsFile(this.#opts.dir, this.#opts.tags, this.#opts.equipment);
    if (loaded.diagnostics.length > 0) {
      this.#diagnostics = loaded.diagnostics;
      this.#opts.publish('alarms', 'alarm.snapshot', this.snapshot());
      return;
    }
    const diags = this.engine.replace(loaded.file);
    this.#diagnostics = diags;
    if (diags.length === 0) this.#etag = loaded.etag;
    this.#opts.publish('alarms', 'alarm.snapshot', this.snapshot());
  }

  #wrap<T>(fn: () => T): T {
    try {
      return fn();
    } catch (err) {
      if (err instanceof AlarmError) {
        const code = err.diagnostic.code;
        const status = code === 'ALM-E007' ? 404 : code === 'ALM-E006' ? 409 : 400;
        throw new AlarmServiceError(status, [err.diagnostic]);
      }
      throw err;
    }
  }

  #assertNotReplaying(op: string, id: string): void {
    if (this.#historySuspended > 0) {
      throw new AlarmServiceError(409, [
        almDiag('ALM-E009', `${op} alarm ${id} bị chặn: phiên đang replay bản ghi (lịch sử alarm tạm ngưng) — chờ replay xong rồi thao tác lại, chưa áp dụng gì`),
      ]);
    }
  }

  ack(id: string, actor: AlarmActor): { diagnostics: Diagnostic[] } {
    this.#assertNotReplaying('ack', id);
    const r = this.#wrap(() => this.engine.ack(id, actor.actor, actor.role));
    this.#opts.recordJournal?.({ kind: 'alarm.ack', alarmId: id, actor: actor.actor, role: actor.role });
    this.#opts.audit({
      actor: actor.actor, role: actor.role, action: 'alarm.ack', entity: id,
      detail: { kind: r.event.kind, simMs: r.event.simMs },
    });
    return { diagnostics: r.diagnostics };
  }

  shelve(id: string, durationMs: number, actor: AlarmActor): void {
    this.#assertNotReplaying('shelve', id);
    const event = this.#wrap(() => this.engine.shelve(id, durationMs, actor.actor, actor.role));
    this.#opts.recordJournal?.({
      kind: 'alarm.shelve', alarmId: id, actor: actor.actor, role: actor.role, durationMs,
    });
    this.#opts.audit({
      actor: actor.actor, role: actor.role, action: 'alarm.shelve', entity: id,
      detail: { durationMs, simMs: event.simMs },
    });
  }

  unshelve(id: string, actor: AlarmActor): void {
    this.#assertNotReplaying('unshelve', id);
    const event = this.#wrap(() => this.engine.unshelve(id, actor.actor, actor.role));
    this.#opts.recordJournal?.({ kind: 'alarm.unshelve', alarmId: id, actor: actor.actor, role: actor.role });
    this.#opts.audit({
      actor: actor.actor, role: actor.role, action: 'alarm.unshelve', entity: id,
      detail: { simMs: event.simMs },
    });
  }

  history(opts: {
    limit: number;
    offset: number;
    alarmId?: string | undefined;
    kind?: string | undefined;
    simFromMs?: number | undefined;
    simToMs?: number | undefined;
  }): ReturnType<StoreRepo['listAlarmHistory']> {
    return this.#opts.repo.listAlarmHistory({
      limit: opts.limit,
      offset: opts.offset,
      ...(opts.alarmId !== undefined ? { alarmId: opts.alarmId } : {}),
      ...(opts.kind !== undefined
        ? { kind: opts.kind as Parameters<StoreRepo['listAlarmHistory']>[0]['kind'] }
        : {}),
      ...(opts.simFromMs !== undefined ? { simFromMs: opts.simFromMs } : {}),
      ...(opts.simToMs !== undefined ? { simToMs: opts.simToMs } : {}),
    });
  }

  /** Kết quả từng mục của thao tác hàng loạt (P6.4.2). */
  #bulk(
    ids: readonly string[],
    actor: AlarmActor,
    op: 'ack' | 'shelve' | 'unshelve',
    durationMs?: number,
  ): { results: Array<{ id: string; ok: boolean; error?: Diagnostic }>; snapshot: ReturnType<AlarmService['snapshot']> } {
    if (ids.length === 0 || ids.some((id) => id.trim() === '')) {
      throw new AlarmServiceError(400, [
        almDiag('ALM-E009', `bulk ${op}: danh sách id rỗng hoặc chứa id trống — chọn ít nhất một alarm`),
      ]);
    }
    if (new Set(ids).size !== ids.length) {
      throw new AlarmServiceError(400, [
        almDiag('ALM-E009', `bulk ${op}: danh sách chứa id trùng — bỏ trùng rồi gửi lại, chưa áp dụng mục nào`),
      ]);
    }
    const results: Array<{ id: string; ok: boolean; error?: Diagnostic }> = [];
    for (const id of ids) {
      try {
        if (op === 'ack') this.ack(id, actor);
        else if (op === 'shelve') this.shelve(id, durationMs as number, actor);
        else this.unshelve(id, actor);
        results.push({ id, ok: true });
      } catch (err) {
        if (err instanceof AlarmServiceError) {
          results.push({ id, ok: false, error: err.diagnostics[0] as Diagnostic });
        } else {
          throw err;
        }
      }
    }
    return { results, snapshot: this.snapshot() };
  }

  bulkAck(ids: readonly string[], actor: AlarmActor) {
    return this.#bulk(ids, actor, 'ack');
  }

  bulkShelve(ids: readonly string[], durationMs: number, actor: AlarmActor) {
    return this.#bulk(ids, actor, 'shelve', durationMs);
  }

  bulkUnshelve(ids: readonly string[], actor: AlarmActor) {
    return this.#bulk(ids, actor, 'unshelve');
  }

  /** Cấu hình hiện hành cho UI sửa trực tiếp (P6.4.2 Q3). */
  config(): { file: AlarmsFile; etag: string | null; statistics: AlarmStatisticsConfig } {
    return {
      file: this.engine.file,
      etag: this.#etag,
      statistics: alarmStatistics(this.engine.file),
    };
  }

  /**
   * Thống kê chattering/standing/flood từ alarms_history (Q2): đọc
   * tối đa 50.000 hàng mới nhất, chạm trần lộ historyTruncated.
   */
  stats(): AlarmStats {
    const page = this.#opts.repo.listAlarmHistory({ limit: 50_000, offset: 0 });
    return computeAlarmStats({
      history: page.items.map((r) => ({ alarmId: r.alarmId, kind: r.kind, simMs: r.simMs })),
      views: this.engine.views(),
      config: alarmStatistics(this.engine.file),
      simMs: this.engine.simMs,
      historyTruncated: page.total > page.items.length,
    });
  }

  /** Xuất lịch sử đúng bộ lọc, trần 5.000 hàng + truncated tường minh. */
  historyExport(
    format: 'csv' | 'json',
    filters: {
      alarmId?: string | undefined;
      kind?: string | undefined;
      simFromMs?: number | undefined;
      simToMs?: number | undefined;
    },
  ): { contentType: string; filename: string; body: string; total: number; truncated: boolean } {
    const page = this.history({ limit: 5000, offset: 0, ...filters });
    const truncated = page.total > page.items.length;
    if (format === 'json') {
      return {
        contentType: 'application/json',
        filename: 'alarms-history.json',
        body: JSON.stringify({ total: page.total, truncated, items: page.items }, null, 2),
        total: page.total,
        truncated,
      };
    }
    const esc = (v: string | number | boolean | undefined | null): string => {
      const raw = v === undefined || v === null ? '' : String(v);
      // Chống CSV formula injection (gate P6.4.2): actor lấy từ header
      // x-vcs-actor do người gọi đặt — chuỗi bắt đầu =/+/-/@ (kể cả
      // sau khoảng trắng/tab) mở bằng Excel/Sheets sẽ thành công thức.
      // Tiền tố dấu nháy đơn giữ nguyên văn hiển thị; số âm thật
      // (kiểu number) không bị đụng.
      const text = typeof v === 'string' && /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw;
      return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    const lines = [
      'id,alarmId,kind,fromState,toState,simMs,wallAt,actor,role,value,detail',
      ...page.items.map((r) =>
        [r.id, r.alarmId, r.kind, r.fromState, r.toState, r.simMs, r.wallAt, r.actor, r.role, r.value, r.detail]
          .map(esc)
          .join(','),
      ),
    ];
    return {
      contentType: 'text/csv',
      filename: 'alarms-history.csv',
      body: `${lines.join('\n')}\n`,
      total: page.total,
      truncated,
    };
  }

  async #loadCe(): Promise<CeMatrix | undefined> {
    try {
      const text = await readFile(
        join(this.#opts.dir, 'tests', 'ce-matrix.normalized.yaml'),
        'utf8',
      );
      const parsed = ceMatrixSchema.safeParse(parseYaml(text) as unknown);
      return parsed.success ? (parsed.data as CeMatrix) : undefined;
    } catch {
      return undefined;
    }
  }

  /** Preview gợi ý — không ghi gì (Q3). Kèm etag hiện tại để commit kiểm. */
  async suggest(): Promise<AlarmSuggestPreview & { etag: string | null; ceLoaded: boolean }> {
    const ce = await this.#loadCe();
    const preview = suggestAlarms({
      tags: this.#opts.tags,
      existing: this.engine.file,
      ...(ce !== undefined ? { ce } : {}),
    });
    return { ...preview, etag: this.#etag, ceLoaded: ce !== undefined };
  }

  /**
   * Hàng đợi ghi cấu hình (gate P6.4.2): hai PUT/commit đồng thời
   * cùng expectedEtag phải tuần tự — nếu không cả hai cùng qua kiểm
   * etag trước khi ghi và bản ghi sau đè lặng bản trước, phá đúng
   * mục đích etag. Lỗi của lượt trước không chặn lượt sau.
   */
  async #writeConfig(
    buildNext: () => { next: AlarmsFile; auditDetail: Record<string, unknown> } | Promise<{ next: AlarmsFile; auditDetail: Record<string, unknown> }>,
    expectedEtag: string | null,
    actor: AlarmActor,
    auditAction: string,
  ): Promise<{ etag: string }> {
    const run = this.#writeChain.then(() =>
      this.#writeConfigInner(buildNext, expectedEtag, actor, auditAction),
    );
    this.#writeChain = run.catch(() => undefined);
    return run;
  }

  /**
   * Ghi alarms.yaml atomic dùng chung commit gợi ý + sửa cấu hình
   * (P6.4.2 Q3): etag bộ nhớ + etag đĩa + symlink thoát gốc + validate
   * compile + parse lại file ghi ra; bất kỳ lỗi nào = không ghi gì.
   */
  async #writeConfigInner(
    buildNext: () => { next: AlarmsFile; auditDetail: Record<string, unknown> } | Promise<{ next: AlarmsFile; auditDetail: Record<string, unknown> }>,
    expectedEtag: string | null,
    actor: AlarmActor,
    auditAction: string,
  ): Promise<{ etag: string }> {
    if (expectedEtag !== this.#etag) {
      throw new AlarmServiceError(409, [
        almDiag('ALM-E008', `${ALARMS_REL_PATH} đã đổi từ lúc đọc (etag lệch) — đọc lại rồi sửa lại`),
      ]);
    }
    if (!(await alarmsPathInsideProject(this.#opts.dir))) {
      throw new AlarmServiceError(400, [symlinkDiag()]);
    }
    // Etag phải khớp file TRÊN ĐĨA hiện tại, không chỉ etag trong bộ
    // nhớ: file sửa ngoài (watcher chưa reload) mà ghi đè là mất
    // thay đổi lặng (gate P6.4.1).
    let diskEtag: string | null = null;
    try {
      const diskText = await readFile(join(this.#opts.dir, 'alarms', 'alarms.yaml'), 'utf8');
      diskEtag = createHash('sha256').update(diskText, 'utf8').digest('hex');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new AlarmServiceError(409, [
          almDiag('ALM-E008', `không đọc được ${ALARMS_REL_PATH} trên đĩa để kiểm etag: ${err instanceof Error ? err.message : String(err)}`),
        ]);
      }
    }
    if (diskEtag !== expectedEtag) {
      throw new AlarmServiceError(409, [
        almDiag('ALM-E008', `${ALARMS_REL_PATH} trên đĩa đã đổi từ lúc đọc (etag đĩa lệch) — đọc lại rồi sửa lại, chưa ghi đè`),
      ]);
    }
    const { next, auditDetail } = await buildNext();
    const diags = AlarmEngine.validate(next, this.#opts.tags, this.#opts.equipment);
    if (diags.length > 0) throw new AlarmServiceError(400, diags);
    const text = serializeAlarmsYaml(next);
    // File ghi ra phải parse lại được ngay: chặn ghi định nghĩa mà
    // lần mở sau tự chặn mở dự án (gate P6.4.1).
    const reparsed = parseAlarmsYaml(text, ALARMS_REL_PATH);
    if (reparsed.file === undefined || reparsed.diagnostics.length > 0) {
      throw new AlarmServiceError(400, reparsed.diagnostics);
    }
    const abs = join(this.#opts.dir, 'alarms', 'alarms.yaml');
    await mkdir(dirname(abs), { recursive: true });
    if (!(await alarmsPathInsideProject(this.#opts.dir))) {
      throw new AlarmServiceError(400, [symlinkDiag()]);
    }
    const tmp = `${abs}.tmp-${randomUUID()}`;
    await writeFile(tmp, text, 'utf8');
    await rename(tmp, abs);
    this.#etag = createHash('sha256').update(text, 'utf8').digest('hex');
    const replaceDiags = this.engine.replace(next);
    this.#diagnostics = replaceDiags;
    this.#opts.audit({
      actor: actor.actor, role: actor.role, action: auditAction,
      entity: ALARMS_REL_PATH,
      detail: auditDetail,
    });
    this.#opts.publish('alarms', 'alarm.snapshot', this.snapshot());
    return { etag: this.#etag };
  }

  /**
   * Sửa cấu hình trực tiếp từ UI (Q3): toàn bộ định nghĩa mới +
   * expectedEtag; engine reload giữ trạng thái alarm còn tồn tại.
   */
  async updateConfig(
    next: AlarmsFile,
    expectedEtag: string | null,
    actor: AlarmActor,
  ): Promise<{ etag: string; snapshot: ReturnType<AlarmService['snapshot']> }> {
    const r = await this.#writeConfig(
      () => ({
        next,
        auditDetail: { alarms: next.alarms.map((a) => a.id), classes: Object.keys(next.classes) },
      }),
      expectedEtag,
      actor,
      'alarm.config_updated',
    );
    return { etag: r.etag, snapshot: this.snapshot() };
  }

  /**
   * Commit mục tick chọn: etag lệch/conflict/id lạ → ALM-E008 409,
   * không ghi gì; đạt → ghi atomic alarms.yaml + audit + reload engine.
   */
  async commitSuggest(
    selectedIds: readonly string[],
    expectedEtag: string | null,
    actor: AlarmActor,
  ): Promise<{ committed: string[]; etag: string }> {
    if (new Set(selectedIds).size !== selectedIds.length) {
      throw new AlarmServiceError(409, [
        almDiag('ALM-E008', 'danh sách tick chứa id trùng — bỏ tick trùng rồi commit lại, chưa ghi file'),
      ]);
    }
    let committed: string[] = [];
    const r = await this.#writeConfig(
      async () => {
        const preview = await this.suggest();
        const byId = new Map(preview.suggestions.map((s) => [s.def.id, s]));
        const chosen = [];
        for (const id of selectedIds) {
          const s = byId.get(id);
          if (s === undefined) {
            throw new AlarmServiceError(409, [
              almDiag('ALM-E008', `gợi ý '${id}' không có trong preview hiện tại — preview lại`),
            ]);
          }
          if (s.conflict !== undefined) {
            throw new AlarmServiceError(409, [
              almDiag('ALM-E008', `gợi ý '${id}' conflict: ${s.conflict} — bỏ tick mục này`),
            ]);
          }
          chosen.push(s);
        }
        if (chosen.length === 0) {
          throw new AlarmServiceError(400, [
            almDiag('ALM-E008', 'chưa tick mục gợi ý nào — không ghi file'),
          ]);
        }
        committed = chosen.map((s) => s.def.id);
        const next: AlarmsFile = {
          classes: { ...this.engine.file.classes, ...preview.classesToAdd },
          alarms: [...this.engine.file.alarms, ...chosen.map((s) => s.def)],
          ...(this.engine.file.statistics !== undefined
            ? { statistics: this.engine.file.statistics }
            : {}),
        };
        return { next, auditDetail: { committed } };
      },
      expectedEtag,
      actor,
      'alarm.suggest_committed',
    );
    return { committed, etag: r.etag };
  }
}
