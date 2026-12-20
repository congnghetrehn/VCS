// ArtifactStore content-addressed — @vcs/store (P6.0.2).
// File bằng chứng ở `.vcs/artifacts/<sha256[0:2]>/<sha256>`, ghi
// temp→fsync→rename (không bao giờ thấy file dở dang ở địa chỉ cuối),
// dedupe theo hash. GC không tự xóa: chỉ gcDryRun() liệt kê orphan.

import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { StoreError, asStoreError } from './errors.js';
import type { ArtifactRecord, StoreRepo } from './repo.js';
import type { RunStore } from './store.js';

export const ARTIFACT_ID_RE = /^[0-9a-f]{64}$/;

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

export interface PutArtifactResult extends ArtifactRecord {
  /** true khi nội dung đã có sẵn (không ghi lại file). */
  deduplicated: boolean;
}

export interface GcDryRunResult {
  orphans: Array<{ id: string; kind: string; size: number }>;
  totalBytes: number;
}

export class ArtifactStore {
  readonly #store: RunStore;
  readonly #repo: StoreRepo;
  readonly #root: string;
  readonly #now: () => Date;

  constructor(store: RunStore, repo: StoreRepo, now: () => Date = () => new Date()) {
    this.#store = store;
    this.#repo = repo;
    this.#root = join(store.projectDir, '.vcs', 'artifacts');
    this.#now = now;
  }

  get root(): string {
    return this.#root;
  }

  pathFor(id: string): string {
    if (!ARTIFACT_ID_RE.test(id)) {
      throw new StoreError('STO-E003', `artifact id '${id}' không phải sha256 hex 64 ký tự`);
    }
    return join(this.#root, id.slice(0, 2), id);
  }

  async put(
    data: Buffer | string,
    opts: { kind: string; mime: string; meta?: unknown },
  ): Promise<PutArtifactResult> {
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
    const id = sha256Hex(buf);
    const existing = this.#repo.getArtifact(id);
    const target = this.pathFor(id);
    if (existing !== undefined && existsSync(target)) {
      return { ...existing, deduplicated: true };
    }
    const dir = join(this.#root, id.slice(0, 2));
    try {
      await mkdir(dir, { recursive: true });
      if (!existsSync(target)) {
        const tmp = join(dir, `.tmp-${randomUUID()}`);
        const fh = await open(tmp, 'w');
        try {
          await fh.writeFile(buf);
          await fh.sync();
        } finally {
          await fh.close();
        }
        try {
          await rename(tmp, target);
        } catch (err) {
          // Đua ghi cùng hash: file đích đã có → bỏ temp, coi như dedupe.
          await unlink(tmp).catch(() => undefined);
          if (!existsSync(target)) throw err;
        }
      }
    } catch (err) {
      throw asStoreError(err, `ghi artifact ${id} (${opts.kind})`);
    }
    const rec: ArtifactRecord = {
      id,
      kind: opts.kind,
      mime: opts.mime,
      size: buf.length,
      created: existing?.created ?? this.#now().toISOString(),
      meta: opts.meta,
    };
    this.#repo.upsertArtifactRow(rec);
    const stored = this.#repo.getArtifact(id) ?? rec;
    return { ...stored, deduplicated: existing !== undefined };
  }

  /** Đọc artifact; verify hash mặc định bật (bằng chứng FAT). */
  async get(id: string, opts?: { verify?: boolean }): Promise<Buffer> {
    const target = this.pathFor(id);
    let buf: Buffer;
    try {
      buf = await readFile(target);
    } catch {
      throw new StoreError('STO-E003', `artifact ${id} thiếu file tại '${target}'`);
    }
    if (opts?.verify !== false && sha256Hex(buf) !== id) {
      throw new StoreError(
        'STO-E003',
        `artifact ${id} hash không khớp nội dung (file đã bị sửa/hỏng)`,
      );
    }
    return buf;
  }

  async has(id: string): Promise<boolean> {
    if (!ARTIFACT_ID_RE.test(id)) return false;
    try {
      await stat(this.pathFor(id));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Liệt kê artifact không còn tham chiếu từ jobs (log/result),
   * fat_results.evidence, baselines (files/signed), audit.detail.
   * KHÔNG xóa gì — xóa là quyết định riêng của người vận hành.
   */
  async gcDryRun(): Promise<GcDryRunResult> {
    const referenced = new Set<string>();
    const d = this.#store.driver;
    const collect = (sql: string): void => {
      const rows = d.prepare(sql).all() as Array<Record<string, unknown>>;
      for (const row of rows) {
        for (const v of Object.values(row)) {
          if (typeof v !== 'string') continue;
          if (ARTIFACT_ID_RE.test(v)) referenced.add(v);
          for (const m of v.matchAll(/[0-9a-f]{64}/g)) referenced.add(m[0]);
        }
      }
    };
    collect('SELECT log_artifact, result_artifact FROM jobs');
    collect('SELECT evidence_json FROM fat_results');
    collect('SELECT files_json, signed_json FROM baselines');
    collect('SELECT detail_json FROM audit_log');
    collect('SELECT artifact_id, meta_json FROM recordings');
    collect('SELECT artifact_id, meta_json FROM run_traces');
    collect('SELECT summary_json FROM runs');
    const orphans: GcDryRunResult['orphans'] = [];
    const known = new Set<string>();
    for (const rec of this.#repo.listArtifacts()) {
      known.add(rec.id);
      if (!referenced.has(rec.id)) {
        orphans.push({ id: rec.id, kind: rec.kind, size: rec.size });
      }
    }
    // File trên đĩa không có hàng DB cũng là orphan (kind unknown).
    let shards: string[] = [];
    try {
      shards = await readdir(this.#root);
    } catch {
      shards = [];
    }
    for (const shard of shards) {
      if (!/^[0-9a-f]{2}$/.test(shard)) continue;
      let names: string[] = [];
      try {
        names = await readdir(join(this.#root, shard));
      } catch {
        continue;
      }
      for (const name of names) {
        if (!ARTIFACT_ID_RE.test(name) || known.has(name) || referenced.has(name)) continue;
        const st = await stat(join(this.#root, shard, name)).catch(() => undefined);
        orphans.push({ id: name, kind: 'unknown', size: st?.size ?? 0 });
      }
    }
    orphans.sort((a, b) => (a.id < b.id ? -1 : 1));
    return { orphans, totalBytes: orphans.reduce((n, o) => n + o.size, 0) };
  }
}
