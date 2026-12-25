// Snapshot run console — @vcs/server (M6 §8.2 RC-06, P6.2.4 Q1):
// artifact gzip content-addressed qua ArtifactStore + index
// `.vcs/snapshots/index.json` (không bảng DB mới). Restore qua
// restoreAll(source=api) nên journal nhúng snapshot nguyên trạng khi
// đang ghi. Controller ngoài capabilities.snapshot=false khóa cả tạo
// lẫn khôi phục (RUN-E002) — không giả lập trạng thái PLC ngoài.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  RUN_CATALOG,
  diag,
  EMPTY_SNAPSHOT_INDEX,
  parseSnapshotIndex,
  serializeSnapshotIndex,
  snapshotCapability,
  upsertSnapshotEntry,
  removeSnapshotEntry,
  type Diagnostic,
  type SnapshotController,
  type SnapshotEntry,
  type SnapshotIndex,
} from '@vcs/schemas';
import { newRecordId, type ArtifactStore } from '@vcs/store';
import type { SimSnapshot } from '@vcs/kernel';
import type { AuditSink, AuthContext } from './auth.js';
import type { SimulationService } from './sim-service.js';

export class SnapshotError extends Error {
  readonly diagnostic: Diagnostic;
  readonly status: number;
  constructor(diagnostic: Diagnostic, status: number) {
    super(`${diagnostic.code}: ${diagnostic.message}`);
    this.diagnostic = diagnostic;
    this.status = status;
  }
}

function runError(
  code: 'RUN-E001' | 'RUN-E002' | 'RUN-E003' | 'RUN-E004' | 'RUN-E005',
  message: string,
  status: number,
): SnapshotError {
  return new SnapshotError(diag(code, 'error', message, undefined, RUN_CATALOG.get(code)?.hint), status);
}

export interface SnapshotCapabilityView {
  allowed: boolean;
  blockers: string[];
  deterministic: boolean;
  controllers: SnapshotController[];
}

export interface SnapshotListView {
  items: SnapshotEntry[];
  capability: SnapshotCapabilityView;
  state: string;
  simTimeMs: number;
  stepCount: number;
  indexPath: string;
}

export class SnapshotService {
  readonly #dir: string;
  readonly #service: SimulationService;
  readonly #artifacts: ArtifactStore;
  readonly #audit: AuditSink | undefined;
  readonly #now: () => Date;

  constructor(opts: {
    dir: string;
    service: SimulationService;
    artifacts: ArtifactStore;
    audit?: AuditSink;
    now?: () => Date;
  }) {
    this.#dir = opts.dir;
    this.#service = opts.service;
    this.#artifacts = opts.artifacts;
    this.#audit = opts.audit;
    this.#now = opts.now ?? (() => new Date());
  }

  get indexPath(): string {
    return join(this.#dir, '.vcs', 'snapshots', 'index.json');
  }

  capability(): SnapshotCapabilityView {
    const { controllers } = this.#service.controllerData();
    const list: SnapshotController[] = controllers.map((c) => ({
      id: c.id,
      kind: c.kind,
      // Builtin snapshot được mặc định; external vắng capability = false (C4).
      snapshot: c.capabilities?.snapshot ?? c.kind === 'builtin',
      deterministic: c.capabilities?.deterministic ?? c.kind === 'builtin',
    }));
    return { ...snapshotCapability(list), controllers: list };
  }

  async #readIndex(): Promise<SnapshotIndex> {
    let text: string;
    try {
      text = await readFile(this.indexPath, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return EMPTY_SNAPSHOT_INDEX;
      throw runError(
        'RUN-E003',
        `không đọc được index snapshot '${this.indexPath}': ${err instanceof Error ? err.message : String(err)}`,
        500,
      );
    }
    try {
      return parseSnapshotIndex(text);
    } catch (err) {
      throw runError(
        'RUN-E003',
        `index snapshot '${this.indexPath}' hỏng/sai schema: ${err instanceof Error ? err.message : String(err)} — không ghi đè im lặng`,
        500,
      );
    }
  }

  async #writeIndex(index: SnapshotIndex): Promise<void> {
    await mkdir(dirname(this.indexPath), { recursive: true });
    const tmp = `${this.indexPath}.tmp-${randomUUID()}`;
    await writeFile(tmp, serializeSnapshotIndex(index), 'utf8');
    await rename(tmp, this.indexPath);
  }

  #assertUsable(action: 'tạo' | 'khôi phục'): SnapshotCapabilityView {
    if (this.#service.state === 'RUNNING') {
      throw runError(
        'RUN-E005',
        `không ${action} snapshot khi mô phỏng đang RUNNING — tạm dừng trước`,
        409,
      );
    }
    const capability = this.capability();
    if (!capability.allowed) {
      throw runError(
        'RUN-E002',
        `snapshot bị khóa: controller ngoài không hỗ trợ snapshot (${capability.blockers.join(', ')})`,
        409,
      );
    }
    return capability;
  }

  async list(): Promise<SnapshotListView> {
    return {
      items: (await this.#readIndex()).items,
      capability: this.capability(),
      state: this.#service.state,
      simTimeMs: this.#service.simTimeMs,
      stepCount: this.#service.stepCount,
      indexPath: '.vcs/snapshots/index.json',
    };
  }

  async create(
    input: { name: string; note?: string | undefined },
    ctx: AuthContext,
  ): Promise<SnapshotEntry> {
    const capability = this.#assertUsable('tạo');
    const index = await this.#readIndex();
    let snapshot: SimSnapshot;
    try {
      snapshot = this.#service.createSimSnapshot();
    } catch (err) {
      throw runError(
        'RUN-E005',
        `không chụp được snapshot: ${err instanceof Error ? err.message : String(err)}`,
        409,
      );
    }
    const gz = gzipSync(Buffer.from(JSON.stringify(snapshot), 'utf8'));
    const artifact = await this.#artifacts.put(gz, {
      kind: 'snapshot',
      mime: 'application/gzip',
      meta: { name: input.name, simTimeMs: snapshot.simTimeMs, stepCount: snapshot.stepCount },
    });
    const meta = this.#service.snapshotMeta();
    const entry: SnapshotEntry = {
      id: newRecordId('snap'),
      name: input.name,
      ...(input.note !== undefined ? { note: input.note } : {}),
      artifactId: artifact.id,
      createdAt: this.#now().toISOString(),
      createdBy: ctx.actor,
      simTimeMs: snapshot.simTimeMs,
      stepCount: snapshot.stepCount,
      stepMs: meta.stepMs,
      seed: meta.seed,
      projectHash: meta.projectHash,
      sizeBytes: artifact.size,
      controllers: capability.controllers,
    };
    await this.#writeIndex(upsertSnapshotEntry(index, entry));
    this.#audit?.({
      actor: ctx.actor, role: ctx.role, action: 'snapshot.created', entity: entry.id,
      detail: {
        name: entry.name, artifactId: entry.artifactId,
        simTimeMs: entry.simTimeMs, stepCount: entry.stepCount, sizeBytes: entry.sizeBytes,
      },
    });
    return entry;
  }

  async restore(id: string, ctx: AuthContext): Promise<{
    entry: SnapshotEntry;
    before: { pending: number; active: number; total: number };
    after: { pending: number; active: number; total: number };
    diagnostics: Diagnostic[];
  }> {
    this.#assertUsable('khôi phục');
    const index = await this.#readIndex();
    const entry = index.items.find((x) => x.id === id);
    if (entry === undefined) {
      throw runError('RUN-E001', `không tìm thấy snapshot '${id}' trong index`, 404);
    }
    const entryBlockers = entry.controllers.filter(
      (c) => c.kind === 'external' && !c.snapshot,
    );
    if (entryBlockers.length > 0) {
      throw runError(
        'RUN-E002',
        `snapshot '${entry.name}' được tạo với controller ngoài không hỗ trợ snapshot (${entryBlockers.map((c) => c.id).join(', ')})`,
        409,
      );
    }
    let snapshot: SimSnapshot;
    try {
      const gz = await this.#artifacts.get(entry.artifactId);
      snapshot = JSON.parse(gunzipSync(gz).toString('utf8')) as SimSnapshot;
    } catch (err) {
      throw runError(
        'RUN-E004',
        `artifact snapshot '${entry.name}' (${entry.artifactId.slice(0, 12)}…) hỏng/không đọc được: ${err instanceof Error ? err.message : String(err)}`,
        422,
      );
    }
    let result: ReturnType<SimulationService['restoreSimSnapshot']>;
    try {
      result = this.#service.restoreSimSnapshot(snapshot);
    } catch (err) {
      throw runError(
        'RUN-E004',
        `snapshot '${entry.name}' không tương thích với mô phỏng hiện tại: ${err instanceof Error ? err.message : String(err)}`,
        422,
      );
    }
    const diagnostics: Diagnostic[] = [];
    if (result.before.total !== result.after.total) {
      diagnostics.push(
        diag(
          'RUN-W002', 'warning',
          `khôi phục snapshot '${entry.name}' đổi lịch lỗi: trước ${String(result.before.total)} (${String(result.before.pending)} pending, ${String(result.before.active)} active) → sau ${String(result.after.total)} (${String(result.after.pending)} pending, ${String(result.after.active)} active)`,
          undefined, RUN_CATALOG.get('RUN-W002')?.hint,
        ),
      );
    }
    this.#audit?.({
      actor: ctx.actor, role: ctx.role, action: 'snapshot.restored', entity: entry.id,
      detail: {
        name: entry.name, simTimeMs: entry.simTimeMs, stepCount: entry.stepCount,
        faultSchedulesBefore: result.before, faultSchedulesAfter: result.after,
      },
    });
    return { entry, before: result.before, after: result.after, diagnostics };
  }

  async remove(id: string, ctx: AuthContext): Promise<SnapshotEntry> {
    const index = await this.#readIndex();
    const entry = index.items.find((x) => x.id === id);
    if (entry === undefined) {
      throw runError('RUN-E001', `không tìm thấy snapshot '${id}' trong index`, 404);
    }
    await this.#writeIndex(removeSnapshotEntry(index, id).index);
    // Artifact giữ lại cho GC dry-run (như recording) — chỉ xóa mục index.
    this.#audit?.({
      actor: ctx.actor, role: ctx.role, action: 'snapshot.deleted', entity: entry.id,
      detail: { name: entry.name, artifactId: entry.artifactId, artifactRetained: true },
    });
    return entry;
  }
}
