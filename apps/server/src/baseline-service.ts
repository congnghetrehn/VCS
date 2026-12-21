// BaselineService — @vcs/server (M6 §9.9, P6.3.6 Q1–Q3=A
// docs/plans/P6.3.6.md): quét definition whitelist (bytes nguyên
// trạng, cache mtime/size), preview, tạo+khóa+audit một giao dịch chỉ
// khi gate run gần nhất pass/waived (warn ghi rõ) và definition hash
// gate run khớp cây hiện tại, dirty so baseline hiện hành, gắn
// baseline_id cho run/recording/replay, compare + diff text qua
// ArtifactStore content-addressed (sha256 tệp = artifact id).
// Dùng chung API/CLI parity. program_id controller ngoài là khai báo
// (declared:true), không giả verified; signed_json trống tới P6.3.8.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { lineDiffText, parseSourcesFile } from '@vcs/analysis';
import {
  VF_CATALOG,
  diag,
  type BaselineCompareDto,
  type BaselineCreateBody,
  type BaselineDetailDto,
  type BaselineDirtyDto,
  type BaselineDto,
  type BaselinePreviewBody,
  type BaselinePreviewDto,
  type Role,
} from '@vcs/schemas';
import {
  LATEST_SCHEMA_VERSION,
  StoreError,
  newRecordId,
  type ArtifactStore,
  type BaselineRecord,
  type RunRecord,
  type StoreRepo,
} from '@vcs/store';
import {
  affectedTests,
  baselineAttachment,
  compareBaselines,
  computeDirty,
  definitionHash,
  diffEntities,
  isDefinitionPath,
  sortDefinitionFiles,
  type DefinitionFile,
  type DirtyResult,
} from '@vcs/testing';
import { VerifyServiceError } from './verify-service.js';

export interface BaselineScan {
  files: DefinitionFile[];
  /** Tệp ngoài whitelist (hiện tường minh "không thuộc baseline"). */
  excludedFiles: string[];
  definitionHash: string;
}

export interface BaselineTestIndexEntry {
  testId: string;
  files: string[];
}

const MAX_EXCLUDED_LISTED = 500;
const MAX_DIFF_BYTES = 256 * 1024;
/** Thư mục định nghĩa dùng chung: đổi là ảnh hưởng mọi test (thận trọng). */
const SHARED_PREFIXES = [
  'tags/', 'plant/', 'plc/', 'sequences/', 'io/', 'comms/', 'verify/',
  'alarms/', 'fat/', 'training/', 'hmi/', 'scenarios/', 'sources/',
];

function vfError(status: number, code: string, message: string): VerifyServiceError {
  return new VerifyServiceError(status, [
    diag(code, 'error', message, undefined, VF_CATALOG.get(code)?.hint),
  ]);
}

function sha256Bytes(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function gitInfoOf(dir: string): { commit: string | null; dirty: boolean | null } {
  try {
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const status = execFileSync('git', ['-C', dir, 'status', '--porcelain'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return { commit: commit === '' ? null : commit, dirty: status !== '' };
  } catch {
    return { commit: null, dirty: null };
  }
}

function baselineFiles(rec: BaselineRecord): DefinitionFile[] {
  if (!Array.isArray(rec.files)) return [];
  return (rec.files as Array<Record<string, unknown>>)
    .filter(
      (f) =>
        typeof f['path'] === 'string' &&
        typeof f['sha256'] === 'string' &&
        typeof f['size'] === 'number',
    )
    .map((f) => ({
      path: f['path'] as string,
      sha256: f['sha256'] as string,
      size: f['size'] as number,
    }));
}

export class BaselineService {
  readonly dir: string;
  readonly #repo: StoreRepo;
  readonly #artifacts: ArtifactStore | undefined;
  readonly #testIndex: (() => BaselineTestIndexEntry[]) | undefined;
  readonly #now: () => Date;
  /** Cache hash theo mtime/size (dirty kiểm thường xuyên). */
  readonly #hashCache = new Map<string, { mtimeMs: number; size: number; sha256: string }>();

  constructor(
    dir: string,
    repo: StoreRepo,
    opts?: {
      artifacts?: ArtifactStore;
      testIndex?: () => BaselineTestIndexEntry[];
      now?: () => Date;
    },
  ) {
    this.dir = dir;
    this.#repo = repo;
    this.#artifacts = opts?.artifacts;
    this.#testIndex = opts?.testIndex;
    this.#now = opts?.now ?? (() => new Date());
  }

  get repo(): StoreRepo {
    return this.#repo;
  }

  /** files.changed: cache hash theo mtime/size tự đúng, không cần xóa. */
  invalidate(): void {
    // Hash cache khóa theo (mtime,size) nên tệp đổi tự hash lại.
  }

  /**
   * Tệp nguồn gốc đã đăng ký sổ nguồn. Sổ hỏng (parse/schema lỗi, đọc
   * lỗi khác ENOENT) → broken: scan loại toàn bộ sources/* trừ chính
   * sổ, thà dirty lộ ra còn hơn tệp gốc khách hàng lọt baseline +
   * artifact im lặng (gate P6.3.6).
   */
  #sourceOriginals(): { originals: Set<string>; broken: boolean } {
    let text: string;
    try {
      text = readFileSync(join(this.dir, 'sources', 'sources.yaml'), 'utf8');
    } catch (err) {
      const missing =
        typeof err === 'object' && err !== null && (err as { code?: string }).code === 'ENOENT';
      return { originals: new Set(), broken: !missing };
    }
    const parsed = parseSourcesFile(text);
    const broken =
      text.trim() !== '' &&
      parsed.file.sources.length === 0 &&
      parsed.diagnostics.some((d) => d.severity === 'error');
    return {
      originals: new Set(parsed.file.sources.map((s) => s.path.replace(/\\/g, '/'))),
      broken,
    };
  }

  /** Quét cây dự án: whitelist định nghĩa + danh sách ngoài whitelist. */
  scan(): BaselineScan {
    const { originals: sourceOriginals, broken: sourcesBroken } = this.#sourceOriginals();
    const files: DefinitionFile[] = [];
    const excluded: string[] = [];
    const rootReal = (() => {
      try {
        return realpathSync(this.dir);
      } catch {
        return resolve(this.dir);
      }
    })();
    const walk = (rel: string): void => {
      let entries;
      try {
        entries = readdirSync(rel === '' ? this.dir : join(this.dir, ...rel.split('/')), {
          withFileTypes: true,
        });
      } catch {
        return;
      }
      for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const child = rel === '' ? e.name : `${rel}/${e.name}`;
        // Kết quả/bí mật cây lớn: không đi vào, nhưng ghi nhận tường minh.
        if (e.isDirectory() && (e.name === '.vcs' || e.name === '.git' || e.name === 'node_modules' || e.name === 'fixtures-real')) {
          if (excluded.length < MAX_EXCLUDED_LISTED) excluded.push(`${child}/`);
          continue;
        }
        if (e.isDirectory()) {
          walk(child);
          continue;
        }
        const abs = join(this.dir, ...child.split('/'));
        let isFile = e.isFile();
        if (e.isSymbolicLink()) {
          // Symlink thoát gốc dự án không vào baseline (đối kháng).
          try {
            const real = realpathSync(abs);
            isFile = (real === rootReal || real.startsWith(rootReal + sep)) && statSync(abs).isFile();
          } catch {
            isFile = false;
          }
          if (!isFile) {
            if (excluded.length < MAX_EXCLUDED_LISTED) excluded.push(child);
            continue;
          }
        }
        if (!isFile) continue;
        if (sourcesBroken && child.startsWith('sources/') && child !== 'sources/sources.yaml') {
          if (excluded.length < MAX_EXCLUDED_LISTED) excluded.push(child);
          continue;
        }
        if (!isDefinitionPath(child, { sourceOriginals })) {
          if (excluded.length < MAX_EXCLUDED_LISTED) excluded.push(child);
          continue;
        }
        try {
          const st = statSync(abs);
          const cached = this.#hashCache.get(child);
          let sha: string;
          if (cached !== undefined && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
            sha = cached.sha256;
          } else {
            sha = sha256Bytes(readFileSync(abs));
            this.#hashCache.set(child, { mtimeMs: st.mtimeMs, size: st.size, sha256: sha });
          }
          files.push({ path: child, sha256: sha, size: st.size });
        } catch {
          // Tệp biến mất giữa quét: bỏ qua, dirty lần sau sẽ thấy removed.
        }
      }
    };
    walk('');
    const sorted = sortDefinitionFiles(files);
    const scan: BaselineScan = {
      files: sorted,
      excludedFiles: excluded.sort(),
      definitionHash: definitionHash(sorted),
    };
    return scan;
  }

  #current(): BaselineRecord | undefined {
    return this.#repo.currentBaseline();
  }

  dirty(scan: BaselineScan = this.scan()): BaselineDirtyDto {
    const current = this.#current();
    const result = computeDirty(
      current === undefined
        ? undefined
        : {
            id: current.id,
            label: current.label,
            ...(current.definitionHash !== undefined
              ? { definitionHash: current.definitionHash }
              : {}),
            files: baselineFiles(current),
          },
      scan.files,
    );
    return result;
  }

  /**
   * Gắn baseline cho run/recording/replay lúc bắt đầu (Q2): chỉ clean
   * mới có baselineId; selectionBaseline luôn ghi state+hash+lý do.
   */
  attachment(): {
    baselineId?: string;
    selectionBaseline: { state: string; definitionHash: string; baselineId?: string; baselineLabel?: string };
  } {
    const dirty: DirtyResult = this.dirty();
    return baselineAttachment(dirty);
  }

  /** Gate run gần nhất đã đóng có verdict (bằng chứng cổng Q1). */
  #latestGateRun(): RunRecord | undefined {
    return this.#repo
      .listRuns({ kind: 'test', limit: 200 })
      .items.find((r) => r.ended !== undefined && r.status === 'done' && r.gateVerdict !== undefined);
  }

  #gateEligibility(scan: BaselineScan): BaselinePreviewDto['gate'] {
    const gateRun = this.#latestGateRun();
    if (gateRun === undefined) {
      return {
        eligible: false,
        reasons: ['chưa có gate run nào — chạy Run gate (verify dashboard hoặc vcs verify gate --run) rồi tạo baseline'],
      };
    }
    const selection = gateRun.selection as
      | { baseline?: { definitionHash?: string } }
      | undefined;
    const gateHash = selection?.baseline?.definitionHash;
    const reasons: string[] = [];
    if (gateRun.gateVerdict === 'fail') {
      reasons.push(`gate run ${gateRun.id} verdict fail (mode block) — sửa mục gate đỏ rồi chạy lại Run gate`);
    }
    if (gateHash === undefined) {
      reasons.push(`gate run ${gateRun.id} chưa ghi definition hash (run trước P6.3.6) — chạy lại Run gate trên cây hiện tại`);
    } else if (gateHash !== scan.definitionHash) {
      reasons.push(
        `definition hash gate run ${gateRun.id} (${gateHash.slice(0, 12)}…) lệch cây hiện tại (${scan.definitionHash.slice(0, 12)}…) — tệp đã đổi sau gate, chạy lại Run gate`,
      );
    }
    if (gateRun.projectHash === undefined) {
      reasons.push(`gate run ${gateRun.id} thiếu projectHash — chạy lại Run gate`);
    }
    return {
      runId: gateRun.id,
      ...(gateRun.gateVerdict !== undefined ? { verdict: gateRun.gateVerdict } : {}),
      ...(gateHash !== undefined ? { definitionHash: gateHash } : {}),
      eligible: reasons.length === 0,
      reasons,
    };
  }

  #programId(input: BaselinePreviewBody, actor: string): Record<string, unknown> {
    return {
      declared: true,
      verified: false,
      programCode: input.programCode ?? null,
      cpu: input.cpu ?? null,
      firmware: input.firmware ?? null,
      manifestHash: input.manifestHash ?? null,
      declaredBy: actor,
    };
  }

  #toolVersions(scan: BaselineScan): Record<string, unknown> {
    let packs: unknown = null;
    const packsLock = scan.files.find((f) => f.path === 'packs.lock.yaml');
    if (packsLock !== undefined) {
      packs = { lockHash: packsLock.sha256 };
    }
    let unverified: unknown = null;
    try {
      const semantics = readFileSync(join(this.dir, 'docs', 'semantics.md'), 'utf8');
      unverified = { count: (semantics.match(/UNVERIFIED/g) ?? []).length };
    } catch {
      unverified = null;
    }
    return {
      vcs: '0.1.0',
      node: process.version,
      schemaDb: LATEST_SCHEMA_VERSION,
      packs,
      unverified,
      // Không biết thì null tường minh, không bịa phiên bản hãng.
      bridge: null,
      plcsim: null,
      tia: null,
    };
  }

  preview(input: BaselinePreviewBody = {}, actor = 'engineer'): BaselinePreviewDto {
    const scan = this.scan();
    return {
      definitionHash: scan.definitionHash,
      fileCount: scan.files.length,
      files: scan.files,
      excludedFiles: scan.excludedFiles,
      dirty: this.dirty(scan),
      gate: this.#gateEligibility(scan),
      git: gitInfoOf(this.dir),
      programId: this.#programId(input, actor),
      toolVersions: this.#toolVersions(scan),
    };
  }

  /**
   * Tạo + khóa + audit (Q1): nhãn duy nhất, gate đủ điều kiện, nội
   * dung tệp định nghĩa vào ArtifactStore (diff text compare sau),
   * supersede baseline hiện hành mặc định.
   */
  async create(
    input: BaselineCreateBody,
    ctx: { actor: string; role: Role },
  ): Promise<BaselineDetailDto> {
    const label = input.label.trim();
    if (label === '') throw vfError(400, 'VF-E019', 'nhãn baseline bắt buộc');
    if (this.#repo.getBaselineByLabel(label) !== undefined) {
      throw vfError(409, 'VF-E019', `nhãn baseline '${label}' đã tồn tại — nhãn phải duy nhất`);
    }
    const scan = this.scan();
    const gate = this.#gateEligibility(scan);
    if (!gate.eligible || gate.runId === undefined || gate.verdict === undefined || gate.verdict === 'fail') {
      throw vfError(
        422,
        'VF-E018',
        `chưa tạo được baseline '${label}': ${gate.reasons.join('; ')}`,
      );
    }
    const gateRun = this.#repo.getRun(gate.runId) as RunRecord;
    // Nội dung tệp → artifact content-addressed trước giao dịch khóa;
    // artifact orphan nếu giao dịch lỗi là vô hại (gcDryRun liệt kê).
    if (this.#artifacts !== undefined) {
      for (const f of scan.files) {
        try {
          await this.#artifacts.put(readFileSync(join(this.dir, ...f.path.split('/'))), {
            kind: 'baseline-file',
            mime: 'application/octet-stream',
            meta: { path: f.path },
          });
        } catch {
          // Tệp biến mất giữa chừng: hash scan đã chốt, diff sau thiếu
          // nội dung sẽ hiện rõ thay vì chặn tạo baseline.
        }
      }
    }
    const current = this.#current();
    const git = gitInfoOf(this.dir);
    const rec: BaselineRecord = {
      id: newRecordId('baseline'),
      label,
      created: this.#now().toISOString(),
      actor: ctx.actor,
      role: ctx.role,
      projectHash: gateRun.projectHash as string,
      files: scan.files,
      programId: this.#programId(input, ctx.actor),
      toolVersions: this.#toolVersions(scan),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      locked: true,
      definitionHash: scan.definitionHash,
      gateRunId: gate.runId,
      gateVerdict: gate.verdict,
      ...(git.commit !== null ? { gitCommit: git.commit } : {}),
      ...(git.dirty !== null ? { gitDirty: git.dirty } : {}),
      ...(input.supersede !== false && current !== undefined
        ? { supersedesId: current.id }
        : {}),
    };
    let created: BaselineRecord;
    try {
      created = this.#repo.createLockedBaseline(rec, {
        actor: ctx.actor,
        role: ctx.role,
        action: 'baseline.created',
        detail: {
          label,
          definitionHash: scan.definitionHash,
          gateRunId: gate.runId,
          gateVerdict: gate.verdict,
          fileCount: scan.files.length,
          supersedesId: rec.supersedesId ?? null,
          gitCommit: git.commit,
          gitDirty: git.dirty,
        },
      });
    } catch (err) {
      // Nhãn trùng do hai create đồng thời: kiểm trong transaction ở
      // repo là hàng rào nguyên tử, map về VF-E019 thay vì 500.
      if (err instanceof StoreError && err.message.includes('nhãn baseline')) {
        throw vfError(409, 'VF-E019', `nhãn baseline '${label}' đã tồn tại — nhãn phải duy nhất`);
      }
      throw err;
    }
    this.invalidate();
    return this.detail(created.id) as BaselineDetailDto;
  }

  #toDto(rec: BaselineRecord, currentId: string | undefined): BaselineDto {
    return {
      id: rec.id,
      label: rec.label,
      created: rec.created,
      ...(rec.actor !== undefined ? { actor: rec.actor } : {}),
      ...(rec.role !== undefined ? { role: rec.role } : {}),
      projectHash: rec.projectHash,
      ...(rec.definitionHash !== undefined ? { definitionHash: rec.definitionHash } : {}),
      ...(rec.gateRunId !== undefined ? { gateRunId: rec.gateRunId } : {}),
      ...(rec.gateVerdict !== undefined ? { gateVerdict: rec.gateVerdict } : {}),
      ...(rec.gitCommit !== undefined ? { gitCommit: rec.gitCommit } : {}),
      ...(rec.gitDirty !== undefined ? { gitDirty: rec.gitDirty } : {}),
      ...(rec.notes !== undefined ? { notes: rec.notes } : {}),
      locked: rec.locked,
      ...(rec.supersedesId !== undefined ? { supersedesId: rec.supersedesId } : {}),
      current: rec.id === currentId,
      legacyMissingGateLink: rec.definitionHash === undefined || rec.gateRunId === undefined,
      fileCount: baselineFiles(rec).length,
      ...(rec.programId !== undefined ? { programId: rec.programId } : {}),
      ...(rec.toolVersions !== undefined ? { toolVersions: rec.toolVersions } : {}),
    };
  }

  list(): BaselineDto[] {
    const currentId = this.#current()?.id;
    return this.#repo.listBaselines().map((r) => this.#toDto(r, currentId));
  }

  current(): BaselineDto | null {
    const current = this.#current();
    return current === undefined ? null : this.#toDto(current, current.id);
  }

  /** Tìm theo id hoặc nhãn (CLI show/compare nhận cả hai). */
  find(idOrLabel: string): BaselineRecord | undefined {
    return this.#repo.getBaseline(idOrLabel) ?? this.#repo.getBaselineByLabel(idOrLabel);
  }

  detail(idOrLabel: string): BaselineDetailDto | undefined {
    const rec = this.find(idOrLabel);
    if (rec === undefined) return undefined;
    const scan = this.scan();
    const dirtyVsCurrent = computeDirty(
      {
        id: rec.id,
        label: rec.label,
        ...(rec.definitionHash !== undefined ? { definitionHash: rec.definitionHash } : {}),
        files: baselineFiles(rec),
      },
      scan.files,
    );
    return {
      ...this.#toDto(rec, this.#current()?.id),
      files: baselineFiles(rec),
      runs: this.#repo.listRunsByBaseline(rec.id).map((r) => ({
        id: r.id,
        ...(r.started !== undefined ? { started: r.started } : {}),
        status: r.status,
        ...(r.actor !== undefined ? { actor: r.actor } : {}),
        ...(r.gateVerdict !== undefined ? { gateVerdict: r.gateVerdict } : {}),
      })),
      dirtyVsCurrent,
    };
  }

  #coverageOf(rec: BaselineRecord): Record<string, number | null> | undefined {
    if (rec.gateRunId === undefined) return undefined;
    const run = this.#repo.getRun(rec.gateRunId);
    const summary = run?.summary as { coverage?: Record<string, number | null> } | undefined;
    return summary?.coverage;
  }

  /** Test index tác động: file test riêng + thư mục dùng chung. */
  #affected(changedPaths: string[]): string[] {
    const index = this.#testIndex?.() ?? [];
    if (index.length === 0) return [];
    const sharedChanged = changedPaths.some(
      (p) => p === 'vcs.project.yaml' || SHARED_PREFIXES.some((prefix) => p.startsWith(prefix)),
    );
    if (sharedChanged) return index.map((t) => t.testId).sort();
    return affectedTests(changedPaths, index);
  }

  /** Thực thể test id parse được từ cây hiện tại theo file. */
  #currentTestEntities(): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const entry of this.#testIndex?.() ?? []) {
      for (const f of entry.files) {
        const list = out.get(f) ?? [];
        list.push(entry.testId);
        out.set(f, list);
      }
    }
    return out;
  }

  async #diffText(before: DefinitionFile, after: DefinitionFile): Promise<string | undefined> {
    if (this.#artifacts === undefined) return undefined;
    if (before.size > MAX_DIFF_BYTES || after.size > MAX_DIFF_BYTES) return undefined;
    try {
      const [a, b] = await Promise.all([
        this.#artifacts.get(before.sha256),
        this.#artifacts.get(after.sha256),
      ]);
      if (a.includes(0) || b.includes(0)) return undefined;
      return lineDiffText(before.path, a.toString('utf8'), b.toString('utf8'));
    } catch {
      return undefined;
    }
  }

  /** Compare hai baseline (id hoặc nhãn): tệp/diff/thực thể/test/gate. */
  async compare(aRef: string, bRef: string): Promise<BaselineCompareDto> {
    const a = this.find(aRef);
    const b = this.find(bRef);
    if (a === undefined) throw vfError(404, 'VF-E020', `baseline '${aRef}' không tìm thấy`);
    if (b === undefined) throw vfError(404, 'VF-E020', `baseline '${bRef}' không tìm thấy`);
    if (a.id === b.id) throw vfError(400, 'VF-E020', 'compare cần hai baseline khác nhau');
    const cmp = compareBaselines(
      {
        id: a.id, label: a.label, files: baselineFiles(a),
        ...(a.definitionHash !== undefined ? { definitionHash: a.definitionHash } : {}),
        ...(a.gateVerdict !== undefined ? { gateVerdict: a.gateVerdict } : {}),
        ...(a.gateRunId !== undefined ? { gateRunId: a.gateRunId } : {}),
        programId: a.programId, toolVersions: a.toolVersions,
        ...(this.#coverageOf(a) !== undefined ? { coverage: this.#coverageOf(a) as Record<string, number | null> } : {}),
      },
      {
        id: b.id, label: b.label, files: baselineFiles(b),
        ...(b.definitionHash !== undefined ? { definitionHash: b.definitionHash } : {}),
        ...(b.gateVerdict !== undefined ? { gateVerdict: b.gateVerdict } : {}),
        ...(b.gateRunId !== undefined ? { gateRunId: b.gateRunId } : {}),
        programId: b.programId, toolVersions: b.toolVersions,
        ...(this.#coverageOf(b) !== undefined ? { coverage: this.#coverageOf(b) as Record<string, number | null> } : {}),
      },
    );
    const changedPaths = [
      ...cmp.files.added.map((f) => f.path),
      ...cmp.files.removed.map((f) => f.path),
      ...cmp.files.changed.map((c) => c.path),
    ];
    // Thực thể: test id trong file test thêm/đổi parse từ cây hiện tại;
    // file test bị xóa không còn nội dung baseline dạng text ngoài
    // artifact — parse artifact khi có, else nêu path.
    const entitiesByFile = this.#currentTestEntities();
    const entityMap = async (
      files: DefinitionFile[],
    ): Promise<Record<string, string>> => {
      const out: Record<string, string> = {};
      for (const f of files) {
        if (!f.path.startsWith('tests/') || !f.path.endsWith('.test.yaml')) continue;
        let ids = entitiesByFile.get(f.path) ?? [];
        if (ids.length === 0 && this.#artifacts !== undefined && f.size <= MAX_DIFF_BYTES) {
          try {
            const text = (await this.#artifacts.get(f.sha256)).toString('utf8');
            ids = [...text.matchAll(/^\s*-?\s*id:\s*([A-Za-z0-9_.-]+)\s*$/gm)].map(
              (m) => m[1] as string,
            );
          } catch {
            ids = [];
          }
        }
        for (const id of ids) out[id] = f.sha256;
        if (ids.length === 0) out[f.path] = f.sha256;
      }
      return out;
    };
    const entities = diffEntities(
      await entityMap(baselineFiles(a)),
      await entityMap(baselineFiles(b)),
    );
    const changed = await Promise.all(
      cmp.files.changed.map(async (c) => {
        const diff = await this.#diffText(c.before, c.after);
        return { ...c, ...(diff !== undefined && diff !== '' ? { diff } : {}) };
      }),
    );
    return {
      a: cmp.a,
      b: cmp.b,
      files: { added: cmp.files.added, removed: cmp.files.removed, changed },
      entities,
      affectedTests: this.#affected(changedPaths),
      gate: cmp.gate,
      coverage: cmp.coverage,
      programChanged: cmp.programChanged,
      toolChanged: cmp.toolChanged,
    };
  }

  /** Dashboard thẻ baseline/dirty. */
  dashboardCard(): { current: BaselineDto | null; dirty: BaselineDirtyDto } {
    return { current: this.current(), dirty: this.dirty() };
  }
}

