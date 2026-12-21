// Lõi thuần baseline/definition hash/dirty/compare — @vcs/testing
// (M6 §9.9, P6.3.6 Q1–Q3=A docs/plans/P6.3.6.md). Không I/O: server/CLI
// quét cây dự án (bytes nguyên trạng, không chuẩn hóa EOL) rồi gọi;
// cùng lõi cho API/CLI parity. projectHash M3 tập hẹp giữ nguyên ngữ
// nghĩa cũ — definition hash phủ toàn bộ whitelist định nghĩa.

import { createHash } from 'node:crypto';

/** Thư mục định nghĩa thuộc baseline (Q2). */
export const DEFINITION_DIRS: readonly string[] = [
  'tags',
  'plant',
  'plc',
  'tests',
  'sequences',
  'verify',
  'sources',
  'hmi',
  'fat',
  'alarms',
  'training',
  'io',
  'comms',
  'scenarios',
];

/** Tệp gốc thuộc baseline ngoài các thư mục trên. */
export const DEFINITION_ROOT_FILES: readonly string[] = ['vcs.project.yaml', 'packs.lock.yaml'];

/** Đoạn đường dẫn luôn loại: kết quả/bí mật/dữ liệu thật không vào baseline. */
const EXCLUDED_SEGMENTS = new Set(['.vcs', '.git', 'fixtures-real', 'node_modules']);

/**
 * Tên tệp bí mật loại khỏi baseline dù nằm trong whitelist (gate
 * P6.3.6: token/password/.envrc/id_ed25519/api-key/auth từng lọt →
 * nội dung bị chép vào ArtifactStore lúc tạo baseline). Ranh giới
 * [._-] để author.yaml/tokenizer.yaml vẫn là định nghĩa hợp lệ.
 */
const SECRET_FILE_RE =
  /(^\.env(rc)?($|\.)|^\.(npmrc|netrc)$|\.(pem|key|p12|pfx)($|\.)|^credentials.*$|.*secret.*$|^id_(rsa|ed25519|ecdsa|dsa)($|\.)|(^|[._-])(token|password|passwd|api[-_]?key|private[-_]?key|auth)([._-]|$))/i;

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Tệp có thuộc definition whitelist không. `sources/` trừ tệp nguồn
 * gốc lớn đã có hash sổ nguồn: service truyền `sourceOriginals` (path
 * đã đăng ký sổ nguồn) để loại — sổ nguồn + hash của nó vẫn thuộc
 * baseline qua `sources/sources.yaml`.
 */
export function isDefinitionPath(
  path: string,
  opts?: { sourceOriginals?: ReadonlySet<string> },
): boolean {
  const p = normalizePath(path);
  const segments = p.split('/');
  if (segments.some((s) => EXCLUDED_SEGMENTS.has(s))) return false;
  const base = segments[segments.length - 1] as string;
  if (SECRET_FILE_RE.test(base)) return false;
  if (opts?.sourceOriginals?.has(p) === true) return false;
  if (DEFINITION_ROOT_FILES.includes(p)) return true;
  return segments.length > 1 && DEFINITION_DIRS.includes(segments[0] as string);
}

export interface DefinitionFile {
  path: string;
  sha256: string;
  size: number;
}

/** Sắp xếp ổn định theo path (byte-wise) — files_json luôn dạng này. */
export function sortDefinitionFiles(files: readonly DefinitionFile[]): DefinitionFile[] {
  return [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * Definition hash (Q2): sha256 trên `"path\0sha256\0size\n"` đã sắp
 * xếp. Đổi tên/thêm/xóa/1 byte/CRLF (hash tệp đổi) đều đổi hash tổng.
 */
export function definitionHash(files: readonly DefinitionFile[]): string {
  const hash = createHash('sha256');
  for (const f of sortDefinitionFiles(files)) {
    hash.update(`${f.path}\0${f.sha256}\0${String(f.size)}\n`, 'utf8');
  }
  return hash.digest('hex');
}

export interface DefinitionDiff {
  added: DefinitionFile[];
  removed: DefinitionFile[];
  changed: Array<{ path: string; before: DefinitionFile; after: DefinitionFile }>;
}

/** Diff hai danh sách tệp định nghĩa (baseline → cây hiện tại/compare). */
export function diffDefinitionFiles(
  before: readonly DefinitionFile[],
  after: readonly DefinitionFile[],
): DefinitionDiff {
  const beforeMap = new Map(before.map((f) => [f.path, f]));
  const afterMap = new Map(after.map((f) => [f.path, f]));
  const added: DefinitionFile[] = [];
  const removed: DefinitionFile[] = [];
  const changed: DefinitionDiff['changed'] = [];
  for (const f of sortDefinitionFiles(after)) {
    const old = beforeMap.get(f.path);
    if (old === undefined) added.push(f);
    else if (old.sha256 !== f.sha256 || old.size !== f.size) {
      changed.push({ path: f.path, before: old, after: f });
    }
  }
  for (const f of sortDefinitionFiles(before)) {
    if (!afterMap.has(f.path)) removed.push(f);
  }
  return { added, removed, changed };
}

export type DirtyState = 'clean' | 'dirty' | 'noBaseline';

export interface DirtyResult {
  state: DirtyState;
  /** Hash cây hiện tại (luôn tính, kể cả noBaseline). */
  definitionHash: string;
  baselineId?: string;
  baselineLabel?: string;
  baselineHash?: string;
  added: string[];
  removed: string[];
  changed: string[];
}

/** Dirty so baseline hiện hành (Q2); chưa có baseline → noBaseline. */
export function computeDirty(
  baseline: { id: string; label: string; definitionHash?: string; files: readonly DefinitionFile[] } | undefined,
  currentFiles: readonly DefinitionFile[],
): DirtyResult {
  const hash = definitionHash(currentFiles);
  if (baseline === undefined) {
    return { state: 'noBaseline', definitionHash: hash, added: [], removed: [], changed: [] };
  }
  const diff = diffDefinitionFiles(baseline.files, currentFiles);
  const dirty = diff.added.length + diff.removed.length + diff.changed.length > 0;
  return {
    state: dirty ? 'dirty' : 'clean',
    definitionHash: hash,
    baselineId: baseline.id,
    baselineLabel: baseline.label,
    ...(baseline.definitionHash !== undefined ? { baselineHash: baseline.definitionHash } : {}),
    added: diff.added.map((f) => f.path),
    removed: diff.removed.map((f) => f.path),
    changed: diff.changed.map((c) => c.path),
  };
}

/**
 * Gắn run (Q2): chỉ khi hash lúc chạy khớp baseline hiện hành mới gắn
 * baseline_id; dirty/noBaseline ghi lý do vào selection_json.baseline.
 */
export function baselineAttachment(
  dirty: DirtyResult,
): { baselineId?: string; selectionBaseline: { state: DirtyState; definitionHash: string; baselineId?: string; baselineLabel?: string } } {
  const selectionBaseline = {
    state: dirty.state,
    definitionHash: dirty.definitionHash,
    ...(dirty.baselineId !== undefined ? { baselineId: dirty.baselineId } : {}),
    ...(dirty.baselineLabel !== undefined ? { baselineLabel: dirty.baselineLabel } : {}),
  };
  return {
    ...(dirty.state === 'clean' && dirty.baselineId !== undefined
      ? { baselineId: dirty.baselineId }
      : {}),
    selectionBaseline,
  };
}

// --- Compare hai baseline ---

export interface BaselineSnapshotLike {
  id: string;
  label: string;
  definitionHash?: string;
  files: readonly DefinitionFile[];
  gateVerdict?: string;
  gateRunId?: string;
  programId?: unknown;
  toolVersions?: unknown;
  /** Snapshot coverage % của gate run (nếu có). */
  coverage?: Record<string, number | null>;
}

export interface BaselineCompareResult {
  a: { id: string; label: string; definitionHash?: string };
  b: { id: string; label: string; definitionHash?: string };
  files: DefinitionDiff;
  gate: { a?: string; b?: string; changed: boolean };
  coverage: Array<{ kind: string; a: number | null; b: number | null; delta: number | null }>;
  programChanged: boolean;
  toolChanged: boolean;
}

function stableJson(v: unknown): string {
  if (v === undefined) return '';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  const obj = v as Record<string, unknown>;
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`).join(',')}}`;
}

export function compareBaselines(
  a: BaselineSnapshotLike,
  b: BaselineSnapshotLike,
): BaselineCompareResult {
  const kinds = new Set([
    ...Object.keys(a.coverage ?? {}),
    ...Object.keys(b.coverage ?? {}),
  ]);
  return {
    a: { id: a.id, label: a.label, ...(a.definitionHash !== undefined ? { definitionHash: a.definitionHash } : {}) },
    b: { id: b.id, label: b.label, ...(b.definitionHash !== undefined ? { definitionHash: b.definitionHash } : {}) },
    files: diffDefinitionFiles(a.files, b.files),
    gate: {
      ...(a.gateVerdict !== undefined ? { a: a.gateVerdict } : {}),
      ...(b.gateVerdict !== undefined ? { b: b.gateVerdict } : {}),
      changed: a.gateVerdict !== b.gateVerdict || a.gateRunId !== b.gateRunId,
    },
    coverage: [...kinds].sort().map((kind) => {
      const av = a.coverage?.[kind] ?? null;
      const bv = b.coverage?.[kind] ?? null;
      return { kind, a: av, b: bv, delta: av === null || bv === null ? null : bv - av };
    }),
    programChanged: stableJson(a.programId) !== stableJson(b.programId),
    toolChanged: stableJson(a.toolVersions) !== stableJson(b.toolVersions),
  };
}

/** Diff thực thể parse được (tag/thiết bị/test id → chữ ký nội dung). */
export function diffEntities(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
): { added: string[]; removed: string[]; changed: string[] } {
  const added = Object.keys(after).filter((k) => !(k in before)).sort();
  const removed = Object.keys(before).filter((k) => !(k in after)).sort();
  const changed = Object.keys(after)
    .filter((k) => k in before && before[k] !== after[k])
    .sort();
  return { added, removed, changed };
}

/**
 * Test bị ảnh hưởng bởi tập tệp đổi (qua ref graph do service dựng:
 * mỗi test kèm danh sách tệp định nghĩa nó phụ thuộc — file test,
 * tags/plant/plc/sequences nó tham chiếu).
 */
export function affectedTests(
  changedPaths: readonly string[],
  testIndex: ReadonlyArray<{ testId: string; files: readonly string[] }>,
): string[] {
  const changed = new Set(changedPaths.map(normalizePath));
  return testIndex
    .filter((t) => t.files.some((f) => changed.has(normalizePath(f))))
    .map((t) => t.testId)
    .sort();
}

/**
 * Khóa nhóm flaky/trend (Q2): có baseline_id thì khóa theo baseline,
 * không có giữ project_hash; hai khóa không trộn (tiền tố phân biệt).
 */
export function runIdentityKey(run: {
  baselineId?: string;
  projectHash?: string;
}): string | undefined {
  if (run.baselineId !== undefined) return `baseline:${run.baselineId}`;
  if (run.projectHash !== undefined) return `project:${run.projectHash}`;
  return undefined;
}
