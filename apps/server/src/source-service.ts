// SourceService — @vcs/server (M6 §7.1, P6.1.2): biên I/O sổ nguồn +
// staging preview/commit một giao dịch cho io-list/ce-matrix/tia-export
// (luồng sẵn có) và motor-list/instrument-list/scada-tags (importer mới).
// Q1=A file nguồn chép sources/files/<id>-<hash8>.<ext> ≤50MB; Q2=A
// preview diff+tác động rồi commit giao dịch temp+atomic, hash đổi giữa
// preview/commit → SRC-E002; Q3=A profile sources/profiles/<id>.yaml,
// header không khớp → SRC-E004 gợi ý mapping lại, không dùng lén.

import { randomUUID } from 'node:crypto';
import {
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  closeSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  headersMatch,
  impactOf,
  lineDiffText,
  parseSourcesFile,
  removeSource,
  serializeSourcesFile,
  slugifySourceId,
  sourceFilePath,
  sourceProfilePath,
  toSourceView,
  uniqueSourceId,
  upsertSource,
  SOURCES_FILE,
  type SourceView,
} from '@vcs/analysis';
import {
  applyCommit,
  applyFillDown,
  applyTransforms,
  buildProfile,
  buildTableProfile,
  decodeText,
  detectFillDownColumns,
  detectHeader,
  diffEquipmentParams,
  diffTags,
  gridHeaders,
  gridToRecords,
  ImportReadError,
  isTableKind,
  loadProfile,
  parseEquipmentList,
  parseScadaTags,
  parseTableProfile,
  readCsvText,
  readXlsxBuffer,
  recordRowNumbers,
  safetyNetCheck,
  saveProfile,
  serializeEquipment,
  serializeScadaEntities,
  serializeTableProfile,
  serializeTags,
  suggestMapping,
  suggestTableMapping,
  validateImport,
  type CanonicalField,
  type MappingSuggestion,
  type RawGrid,
} from '@vcs/importers';
import { loadProject, nodeFS } from '@vcs/project';
import {
  diag,
  hasErrors,
  isProjectRelativePath,
  sortDiagnostics,
  SOURCE_FILE_LIMIT_BYTES,
  SRC_CATALOG,
  type Diagnostic,
  type SourceEntry,
  type SourceKind,
  type SourcesFile,
  type TableProfile,
} from '@vcs/schemas';
import {
  loadCeProfile,
  parseCeMatrix,
  serializeCeMatrix,
  validateCeMatrix,
} from '@vcs/testing';
import { importSimaticML } from '@vcs/vendor-siemens';
import { DataService, sha256Hex, type TransactionHook } from './data-service.js';
import { computeTiaTagDiff } from './tia-routes.js';

export class SourceServiceError extends Error {
  readonly status: number;
  readonly diagnostic: Diagnostic;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? diag('SRC-E003', 'error', 'lỗi sổ nguồn');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostic = first;
    this.diagnostics = diagnostics;
  }
}

function plcArchiveGuard(kind: SourceKind): void {
  if (kind === 'plc-archive') {
    throw srcError(400, 'SRC-E006',
      'kind plc-archive không đi luồng sổ nguồn generic (không chép vào sources/files, không wizard cũ) — upload/xem/tag staging qua /api/v1/intake/archives (P6.8.2)');
  }
}

function srcError(status: number, code: string, message: string, file?: string): SourceServiceError {
  return new SourceServiceError(status, [
    diag(code, 'error', message, file !== undefined ? { file } : undefined, SRC_CATALOG.get(code)?.hint),
  ]);
}

export interface LegacySuggestion {
  kind: SourceKind;
  name: string;
  profilePath: string;
  diagnostic: Diagnostic;
}

export interface SourceListResult {
  sources: SourceView[];
  suggestions: LegacySuggestion[];
  diagnostics: Diagnostic[];
}

export interface SourcePreviewOptions {
  mapping?: Record<string, string>;
  overwriteManual?: string[];
  /** Hash lúc preview trước — commit kiểm SRC-E002 nếu file đã đổi. */
  expectedHash?: string;
}

export interface SourceFileDiff {
  file: string;
  diff: string;
  addedLines: number;
  removedLines: number;
}

export interface SourceImpact {
  entities: Array<{ kind: string; id: string; usedBy: number; files: string[] }>;
  affectedFiles: string[];
}

export interface SourcePreviewResult {
  source: SourceView;
  hash: string;
  headers: string[];
  mapping: Record<string, string>;
  suggestedMapping: Record<string, string>;
  unmatchedHeaders: string[];
  profileStatus: 'matched' | 'mismatch' | 'none' | 'provided' | 'not-applicable';
  blocked: boolean;
  diagnostics: Diagnostic[];
  files: SourceFileDiff[];
  summary: Record<string, number>;
  changes: unknown[];
  impact: SourceImpact;
}

export interface SourceCommitResult {
  source: SourceView;
  files: string[];
  summary: Record<string, number>;
  diagnostics: Diagnostic[];
  /** true khi đây là re-import (đã từng import trước). */
  reimport: boolean;
  profileSaved: boolean;
}

interface PlanWrite {
  rel: string;
  content: Buffer;
}

interface ImportPlan {
  entry: SourceEntry;
  hash: string;
  headers: string[];
  mapping: Record<string, string>;
  suggestedMapping: Record<string, string>;
  unmatchedHeaders: string[];
  profileStatus: SourcePreviewResult['profileStatus'];
  diagnostics: Diagnostic[];
  writes: PlanWrite[];
  targets: string[];
  summary: Record<string, number>;
  changes: unknown[];
  impactRefs: Array<{ kind: 'tag' | 'equipment'; id: string }>;
  profileText?: string;
}

const KIND_EXTENSIONS: Record<SourceKind, readonly string[]> = {
  'io-list': ['csv', 'xlsx'],
  'ce-matrix': ['csv', 'xlsx'],
  'tia-export': ['xml'],
  'motor-list': ['csv', 'xlsx'],
  'instrument-list': ['csv', 'xlsx'],
  'scada-tags': ['csv', 'xlsx'],
  'fat-procedure': ['xlsx', 'csv'],
  // plc-archive không đi luồng generic: upload qua /api/v1/intake (P6.8.2).
  'plc-archive': [],
};

/** Ngưỡng file lớn đi job lane io (route quyết định). */
export const SOURCE_JOB_THRESHOLD_BYTES = 5 * 1024 * 1024;

function writeAtomic(abs: string, data: Buffer): void {
  mkdirSync(dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp-${randomUUID()}`;
  try {
    const fd = openSync(tmp, 'w');
    try {
      writeFileSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, abs);
  } catch (err) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // Lỗi dọn tmp không che lỗi ghi gốc.
    }
    throw err;
  }
}

export class SourceService {
  readonly dir: string;
  readonly #data: DataService;
  readonly #hook: TransactionHook | undefined;
  readonly #now: () => Date;

  constructor(dir: string, opts: { data?: DataService; transactionHook?: TransactionHook; now?: () => Date } = {}) {
    this.dir = dir;
    this.#data = opts.data ?? new DataService(dir);
    this.#hook = opts.transactionHook;
    this.#now = opts.now ?? (() => new Date());
  }

  #abs(rel: string): string {
    // Phòng thủ traversal: mọi đường đọc/ghi của sổ phải ở trong dự án
    // (path/profile/targets đã bị schema chặn, config files.* cũng vậy).
    if (!isProjectRelativePath(rel)) {
      throw srcError(422, 'SRC-E003', `đường dẫn '${rel}' thoát thư mục dự án — bị chặn`, SOURCES_FILE);
    }
    return join(this.dir, ...rel.split('/'));
  }

  #readLedger(): { file: SourcesFile; diagnostics: Diagnostic[] } {
    const abs = this.#abs(SOURCES_FILE);
    const text = existsSync(abs) ? readFileSync(abs, 'utf8') : undefined;
    return parseSourcesFile(text);
  }

  #currentHash(entry: SourceEntry): string | null {
    const abs = this.#abs(entry.path);
    try {
      if (!statSync(abs).isFile()) return null;
    } catch {
      return null;
    }
    // plc-archive: path là artifact content-addressed (tên = hash), file
    // có thể tới trần intake — không đọc vào RAM ở list; verify hash sâu
    // ở intake get (INTAKE-E016). Thiếu artifact → null → error trung thực.
    if (entry.kind === 'plc-archive') return entry.hash ?? null;
    return sha256Hex(readFileSync(abs));
  }

  fileSize(id: string): number {
    const entry = this.#entry(id);
    try {
      return statSync(this.#abs(entry.path)).size;
    } catch {
      return 0;
    }
  }

  #entry(id: string): SourceEntry {
    const { file, diagnostics } = this.#readLedger();
    if (hasErrors(diagnostics)) throw new SourceServiceError(422, diagnostics);
    const entry = file.sources.find((s) => s.id === id);
    if (entry === undefined) {
      throw srcError(404, 'SRC-E003', `không tìm thấy nguồn '${id}' trong sổ`, SOURCES_FILE);
    }
    return entry;
  }

  list(): SourceListResult {
    const { file, diagnostics } = this.#readLedger();
    const sources = file.sources.map((e) => toSourceView(e, this.#currentHash(e)));
    return { sources, suggestions: this.#suggestions(file), diagnostics };
  }

  /** Dự án cũ: gợi ý đăng ký từ profile legacy, không bịa hash quá khứ. */
  #suggestions(file: SourcesFile): LegacySuggestion[] {
    const out: LegacySuggestion[] = [];
    const has = (kind: SourceKind): boolean => file.sources.some((s) => s.kind === kind);
    const suggestion = (kind: SourceKind, name: string, profilePath: string): LegacySuggestion => ({
      kind,
      name,
      profilePath,
      diagnostic: diag('SRC-W003', 'warning',
        `dự án cũ có ${profilePath} nhưng chưa có nguồn ${kind} trong sổ — đăng ký một bấm`,
        { file: profilePath }, SRC_CATALOG.get('SRC-W003')?.hint),
    });
    if (!has('io-list') && existsSync(this.#abs('io/import-profile.yaml'))) {
      out.push(suggestion('io-list', 'I/O list (legacy)', 'io/import-profile.yaml'));
    }
    if (!has('ce-matrix') && existsSync(this.#abs('io/ce-profile.yaml'))) {
      out.push(suggestion('ce-matrix', 'C&E matrix (legacy)', 'io/ce-profile.yaml'));
    }
    if (!has('tia-export')) {
      const importDir = this.#abs('plc/import');
      try {
        if (readdirSync(importDir).some((n) => n.toLowerCase().endsWith('.xml'))) {
          out.push(suggestion('tia-export', 'TIA export (legacy)', 'plc/import'));
        }
      } catch {
        // Không có plc/import — không gợi ý.
      }
    }
    return out;
  }

  /**
   * Thêm nguồn: chép file vào sources/files/<id>-<hash8>.<ext> + ghi sổ
   * một giao dịch. Chưa import (status new, không lastImportAt).
   */
  add(input: {
    kind: SourceKind;
    name: string;
    filename: string;
    bytes: Buffer;
    note?: string;
  }): SourceView {
    plcArchiveGuard(input.kind);
    const ext = /\.([A-Za-z0-9]+)$/.exec(input.filename)?.[1]?.toLowerCase() ?? '';
    if (!KIND_EXTENSIONS[input.kind].includes(ext)) {
      throw srcError(400, 'SRC-E006',
        `nguồn ${input.kind} không nhận file '.${ext}' (nhận: ${KIND_EXTENSIONS[input.kind].join(', ')})`);
    }
    if (input.bytes.length > SOURCE_FILE_LIMIT_BYTES) {
      throw srcError(413, 'SRC-E005',
        `file nguồn '${input.filename}' ${String(input.bytes.length)} byte vượt giới hạn 50MB`);
    }
    if (input.bytes.length === 0) {
      throw srcError(400, 'SRC-E006', `file nguồn '${input.filename}' rỗng`);
    }
    const { file, diagnostics } = this.#readLedger();
    if (hasErrors(diagnostics)) throw new SourceServiceError(422, diagnostics);
    const hash = sha256Hex(input.bytes);
    const id = uniqueSourceId(
      slugifySourceId(input.name !== '' ? input.name : input.filename, input.kind),
      new Set(file.sources.map((s) => s.id)),
    );
    const path = sourceFilePath(id, hash, input.filename);
    const entry: SourceEntry = {
      id,
      kind: input.kind,
      name: input.name !== '' ? input.name : input.filename,
      path,
      hash,
      status: 'new',
      targets: [],
      ...(input.note !== undefined ? { note: input.note } : {}),
    };
    this.#transact([
      { rel: path, content: input.bytes },
      { rel: SOURCES_FILE, content: Buffer.from(serializeSourcesFile(upsertSource(file, entry)), 'utf8') },
    ]);
    return toSourceView(entry, hash);
  }

  /**
   * Đăng ký một bấm nguồn legacy: chép profile legacy sang
   * sources/profiles/<id>.yaml; file nguồn gốc nếu còn trong io/ thì
   * chép vào sources/files + băm hiện tại, nếu không còn thì mục sổ
   * trỏ đường cũ và hiện error SRC-E001 (không bịa hash/lần import).
   */
  registerLegacy(kind: SourceKind): SourceView {
    plcArchiveGuard(kind);
    const { file, diagnostics } = this.#readLedger();
    if (hasErrors(diagnostics)) throw new SourceServiceError(422, diagnostics);
    if (file.sources.some((s) => s.kind === kind)) {
      throw srcError(409, 'SRC-E003', `đã có nguồn ${kind} trong sổ`, SOURCES_FILE);
    }
    const id = uniqueSourceId(slugifySourceId(kind, kind), new Set(file.sources.map((s) => s.id)));
    const writes: PlanWrite[] = [];
    let entry: SourceEntry;
    if (kind === 'io-list' || kind === 'ce-matrix') {
      const legacyProfile = kind === 'io-list' ? 'io/import-profile.yaml' : 'io/ce-profile.yaml';
      if (!existsSync(this.#abs(legacyProfile))) {
        throw srcError(404, 'SRC-E001', `không có ${legacyProfile} để đăng ký legacy`, legacyProfile);
      }
      const profileText = readFileSync(this.#abs(legacyProfile), 'utf8');
      const profilePath = sourceProfilePath(id);
      writes.push({ rel: profilePath, content: Buffer.from(profileText, 'utf8') });
      // Tên file gốc khai trong profile (nếu có) — chỉ dùng khi file còn thật.
      let originalName: string | undefined;
      try {
        originalName = kind === 'io-list' ? loadProfile(profileText).file : loadCeProfile(profileText).file;
      } catch {
        originalName = undefined;
      }
      // Chỉ tìm trong io/ theo basename: tên file trong profile legacy
      // không được trỏ ra ngoài dự án (../, tuyệt đối, backslash).
      const baseName = originalName?.split(/[\\/]/).pop();
      const candidates = baseName !== undefined && baseName !== '' ? [`io/${baseName}`] : [];
      const found = candidates.find((c) => existsSync(this.#abs(c)) && statSync(this.#abs(c)).isFile());
      if (found !== undefined) {
        const bytes = readFileSync(this.#abs(found));
        const hash = sha256Hex(bytes);
        const path = sourceFilePath(id, hash, found);
        writes.push({ rel: path, content: bytes });
        entry = {
          id, kind, name: originalName ?? kind, path, hash, profile: profilePath,
          status: 'new', targets: [],
          note: `Đăng ký từ ${legacyProfile}; hash là của file hiện tại, chưa import qua sổ.`,
        };
      } else {
        entry = {
          id, kind, name: originalName ?? kind,
          path: baseName !== undefined && baseName !== '' ? `io/${baseName}` : legacyProfile,
          profile: profilePath, status: 'new', targets: [],
          note: `Đăng ký từ ${legacyProfile}; file gốc không còn trong dự án — tải lại file nguồn.`,
        };
      }
    } else if (kind === 'tia-export') {
      const importDir = this.#abs('plc/import');
      let xmls: string[] = [];
      try {
        xmls = readdirSync(importDir).filter((n) => n.toLowerCase().endsWith('.xml')).sort();
      } catch {
        xmls = [];
      }
      const first = xmls[0];
      if (first === undefined) {
        throw srcError(404, 'SRC-E001', 'không có plc/import/*.xml để đăng ký legacy', 'plc/import');
      }
      const bytes = readFileSync(join(importDir, first));
      const hash = sha256Hex(bytes);
      const path = sourceFilePath(id, hash, first);
      writes.push({ rel: path, content: bytes });
      entry = {
        id, kind, name: first, path, hash, status: 'new', targets: [],
        note: 'Đăng ký từ plc/import; hash là của file hiện tại, chưa import qua sổ.',
      };
    } else {
      throw srcError(400, 'SRC-E006', `kind ${kind} không có luồng legacy để đăng ký một bấm`);
    }
    writes.push({
      rel: SOURCES_FILE,
      content: Buffer.from(serializeSourcesFile(upsertSource(file, entry)), 'utf8'),
    });
    this.#transact(writes);
    return toSourceView(entry, this.#currentHash(entry));
  }

  /** Xóa mục sổ (không xóa dữ liệu đã import, không xóa file nguồn/profile). */
  remove(id: string): SourceEntry {
    const { file, diagnostics } = this.#readLedger();
    if (hasErrors(diagnostics)) throw new SourceServiceError(422, diagnostics);
    const entry = file.sources.find((s) => s.id === id);
    if (entry === undefined) {
      throw srcError(404, 'SRC-E003', `không tìm thấy nguồn '${id}' trong sổ`, SOURCES_FILE);
    }
    // plc-archive xóa qua intake để audit intake.removed (gate P6.8.2).
    plcArchiveGuard(entry.kind);
    this.#transact([
      { rel: SOURCES_FILE, content: Buffer.from(serializeSourcesFile(removeSource(file, id)), 'utf8') },
    ]);
    return entry;
  }

  async preview(id: string, opts: SourcePreviewOptions = {}): Promise<SourcePreviewResult> {
    const plan = await this.#plan(id, opts);
    return this.#previewOf(plan);
  }

  /**
   * Commit một giao dịch mọi file đích + profile + sổ. Hash đổi so với
   * expectedHash (preview) → SRC-E002 không ghi gì. Chẩn đoán lỗi →
   * SRC-E007. Lỗi ghi giữa chừng → khôi phục toàn bộ byte gốc.
   */
  async commit(
    id: string,
    opts: SourcePreviewOptions & { actor: string },
  ): Promise<SourceCommitResult> {
    const plan = await this.#plan(id, opts);
    if (opts.expectedHash !== undefined && opts.expectedHash !== plan.hash) {
      throw srcError(412, 'SRC-E002',
        `file nguồn '${plan.entry.path}' đã đổi từ lúc preview (hash ${opts.expectedHash.slice(0, 8)} → ${plan.hash.slice(0, 8)})`,
        plan.entry.path);
    }
    if (hasErrors(plan.diagnostics)) {
      throw new SourceServiceError(422, [
        diag('SRC-E007', 'error', `import nguồn '${id}' bị chặn bởi chẩn đoán lỗi — chưa ghi file nào`,
          { file: plan.entry.path }, SRC_CATALOG.get('SRC-E007')?.hint),
        ...plan.diagnostics.filter((d) => d.severity === 'error'),
      ]);
    }
    // Kiểm lại hash ngay trước khi ghi (file có thể đổi trong lúc plan).
    const nowHash = this.#currentHash(plan.entry);
    if (nowHash !== plan.hash) {
      throw srcError(412, 'SRC-E002', `file nguồn '${plan.entry.path}' đã đổi trong lúc commit`, plan.entry.path);
    }
    const reimport = plan.entry.lastImportAt !== undefined;
    const profilePath = sourceProfilePath(id);
    const updated: SourceEntry = {
      ...plan.entry,
      hash: plan.hash,
      ...(plan.profileText !== undefined ? { profile: profilePath } : {}),
      lastImportAt: this.#now().toISOString(),
      lastImportBy: opts.actor,
      status: 'imported',
      targets: [...plan.targets].sort(),
    };
    const { file } = this.#readLedger();
    const writes: PlanWrite[] = [...plan.writes];
    if (plan.profileText !== undefined) {
      writes.push({ rel: profilePath, content: Buffer.from(plan.profileText, 'utf8') });
    }
    writes.push({
      rel: SOURCES_FILE,
      content: Buffer.from(serializeSourcesFile(upsertSource(file, updated)), 'utf8'),
    });
    this.#transact(writes);
    this.#data.invalidate();
    return {
      source: toSourceView(updated, plan.hash),
      files: writes.map((w) => w.rel),
      summary: plan.summary,
      diagnostics: plan.diagnostics,
      reimport,
      profileSaved: plan.profileText !== undefined,
    };
  }

  /**
   * Gắn luồng import cũ vào sổ (io/ce commit qua wizard cũ): chép file
   * gốc + ghi mục imported. Best-effort ở caller — lỗi sổ không làm hỏng
   * commit cũ đã thành công, nhưng caller phải lộ diagnostic.
   */
  registerImported(input: {
    kind: SourceKind;
    filename: string;
    bytes: Buffer;
    targets: string[];
    actor: string;
    profileText?: string;
  }): SourceView {
    plcArchiveGuard(input.kind);
    const { file, diagnostics } = this.#readLedger();
    if (hasErrors(diagnostics)) throw new SourceServiceError(422, diagnostics);
    const hash = sha256Hex(input.bytes);
    const existing = file.sources.find((s) => s.kind === input.kind && s.name === input.filename);
    const id = existing?.id ?? uniqueSourceId(
      slugifySourceId(input.filename, input.kind),
      new Set(file.sources.map((s) => s.id)),
    );
    const path = sourceFilePath(id, hash, input.filename);
    const entry: SourceEntry = {
      id,
      kind: input.kind,
      name: input.filename,
      path,
      hash,
      ...(input.profileText !== undefined ? { profile: sourceProfilePath(id) } : {}),
      lastImportAt: this.#now().toISOString(),
      lastImportBy: input.actor,
      status: 'imported',
      targets: [...input.targets].sort(),
    };
    const writes: PlanWrite[] = [{ rel: path, content: input.bytes }];
    if (input.profileText !== undefined) {
      writes.push({ rel: sourceProfilePath(id), content: Buffer.from(input.profileText, 'utf8') });
    }
    writes.push({
      rel: SOURCES_FILE,
      content: Buffer.from(serializeSourcesFile(upsertSource(file, entry)), 'utf8'),
    });
    this.#transact(writes);
    return toSourceView(entry, hash);
  }

  /** Ghi giao dịch: temp+atomic từng file, lỗi → khôi phục toàn bộ. */
  #transact(writes: PlanWrite[]): void {
    const done: Array<() => void> = [];
    let step = 0;
    try {
      for (const write of writes) {
        const abs = this.#abs(write.rel);
        const before = existsSync(abs) ? readFileSync(abs) : null;
        step += 1;
        this.#hook?.(step, `write:${write.rel}`);
        writeAtomic(abs, write.content);
        done.push(() => {
          if (before === null) {
            if (existsSync(abs)) unlinkSync(abs);
          } else {
            writeAtomic(abs, before);
          }
        });
      }
    } catch (err) {
      for (const rollback of [...done].reverse()) {
        try {
          rollback();
        } catch {
          // Tiếp tục khôi phục các file còn lại.
        }
      }
      if (err instanceof SourceServiceError) throw err;
      throw new SourceServiceError(500, [
        diag('SRC-E007', 'error',
          `ghi giao dịch sổ nguồn lỗi giữa chừng, đã khôi phục toàn bộ: ${err instanceof Error ? err.message : String(err)}`,
          undefined, 'Kiểm tra quyền ghi/đĩa rồi preview + commit lại.'),
      ]);
    }
  }

  #previewOf(plan: ImportPlan): SourcePreviewResult {
    const files: SourceFileDiff[] = plan.writes.map((w) => {
      const abs = this.#abs(w.rel);
      const oldText = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
      const newText = w.content.toString('utf8');
      const diff = lineDiffText(w.rel, oldText, newText);
      const lines = diff === '' ? [] : diff.split('\n');
      return {
        file: w.rel,
        diff,
        addedLines: lines.filter((l) => l.startsWith('+') && !l.startsWith('+++')).length,
        removedLines: lines.filter((l) => l.startsWith('-') && !l.startsWith('---')).length,
      };
    });
    // Tác động ref graph: entity sẽ đổi đang được dùng ở đâu.
    const graph = this.#data.graph();
    const entities: SourceImpact['entities'] = [];
    const affected = new Set<string>(plan.targets);
    for (const ref of plan.impactRefs.slice(0, 100)) {
      const impact = impactOf(graph, ref.kind, ref.id);
      if (impact.entity === undefined) continue;
      const filesOf = [...new Set(impact.usedBy.map((e) => e.file))].sort();
      entities.push({ kind: ref.kind, id: ref.id, usedBy: impact.usedBy.length, files: filesOf });
      for (const f of impact.affectedFiles) affected.add(f);
    }
    return {
      source: toSourceView(plan.entry, plan.hash),
      hash: plan.hash,
      headers: plan.headers,
      mapping: plan.mapping,
      suggestedMapping: plan.suggestedMapping,
      unmatchedHeaders: plan.unmatchedHeaders,
      profileStatus: plan.profileStatus,
      blocked: hasErrors(plan.diagnostics),
      diagnostics: sortDiagnostics(plan.diagnostics),
      files,
      summary: plan.summary,
      changes: plan.changes,
      impact: { entities, affectedFiles: [...affected].sort() },
    };
  }

  async #plan(id: string, opts: SourcePreviewOptions): Promise<ImportPlan> {
    const entry = this.#entry(id);
    plcArchiveGuard(entry.kind);
    const abs = this.#abs(entry.path);
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      throw srcError(422, 'SRC-E001', `file nguồn '${entry.path}' của '${id}' không tồn tại`, entry.path);
    }
    const bytes = readFileSync(abs);
    if (bytes.length > SOURCE_FILE_LIMIT_BYTES) {
      throw srcError(413, 'SRC-E005', `file nguồn '${entry.path}' vượt giới hạn 50MB`, entry.path);
    }
    const hash = sha256Hex(bytes);
    if (isTableKind(entry.kind)) return this.#planTable(entry, bytes, hash, opts);
    if (entry.kind === 'io-list') return this.#planIo(entry, bytes, hash, opts);
    if (entry.kind === 'ce-matrix') return this.#planCe(entry, bytes, hash);
    return this.#planTia(entry, bytes, hash);
  }

  async #readGrid(entry: SourceEntry, bytes: Buffer): Promise<RawGrid> {
    try {
      return entry.path.toLowerCase().endsWith('.xlsx')
        ? await readXlsxBuffer(bytes, { file: entry.path })
        : readCsvText(decodeText(bytes).text, { file: entry.path });
    } catch (err) {
      if (err instanceof ImportReadError) {
        throw srcError(422, 'SRC-E006', `không đọc được file nguồn '${entry.path}': ${err.message}`, entry.path);
      }
      throw err;
    }
  }

  async #planTable(entry: SourceEntry, bytes: Buffer, hash: string, opts: SourcePreviewOptions): Promise<ImportPlan> {
    const kind = entry.kind as 'motor-list' | 'instrument-list' | 'scada-tags';
    const grid = await this.#readGrid(entry, bytes);
    const headers = gridHeaders(grid, 1);
    const suggestion = suggestTableMapping(kind, headers);
    const diagnostics: Diagnostic[] = [];
    let profile: TableProfile;
    let profileStatus: ImportPlan['profileStatus'];
    let profileText: string | undefined;
    if (opts.mapping !== undefined) {
      profile = buildTableProfile(kind, entry.id, headers, opts.mapping);
      profileStatus = 'provided';
      profileText = serializeTableProfile(profile);
    } else {
      const profilePath = entry.profile ?? sourceProfilePath(entry.id);
      const profileAbs = this.#abs(profilePath);
      if (existsSync(profileAbs)) {
        const parsed = parseTableProfile(readFileSync(profileAbs, 'utf8'), profilePath);
        diagnostics.push(...parsed.diagnostics);
        if (parsed.profile === undefined) {
          profile = buildTableProfile(kind, entry.id, headers, suggestion.mapping);
          profileStatus = 'mismatch';
        } else if (!headersMatch(parsed.profile.headers, headers)) {
          // Header đổi: không dùng lén profile cũ — chặn + gợi ý mapping lại.
          diagnostics.push(
            diag('SRC-E004', 'error',
              `header file '${entry.path}' không khớp profile '${profilePath}' — mapping lại trong wizard`,
              { file: entry.path }, SRC_CATALOG.get('SRC-E004')?.hint),
          );
          profile = buildTableProfile(kind, entry.id, headers, suggestion.mapping);
          profileStatus = 'mismatch';
        } else {
          profile = parsed.profile;
          profileStatus = 'matched';
        }
      } else {
        profile = buildTableProfile(kind, entry.id, headers, suggestion.mapping);
        profileStatus = 'none';
        profileText = serializeTableProfile(profile);
      }
    }
    const base: Omit<ImportPlan, 'writes' | 'targets' | 'summary' | 'changes' | 'impactRefs' | 'diagnostics'> = {
      entry, hash, headers,
      mapping: profile.mapping,
      suggestedMapping: suggestion.mapping,
      unmatchedHeaders: suggestion.unmatchedHeaders,
      profileStatus,
      ...(profileText !== undefined ? { profileText } : {}),
    };
    if (kind === 'scada-tags') {
      const parsed = parseScadaTags(grid, profile);
      const rel = `sources/${entry.id}.entities.yaml`;
      return {
        ...base,
        diagnostics: [...diagnostics, ...parsed.diagnostics],
        writes: [{ rel, content: Buffer.from(serializeScadaEntities(entry.id, parsed.entities), 'utf8') }],
        targets: [rel],
        summary: { entities: parsed.entities.length },
        changes: parsed.entities.map((e) => ({ name: e.name, address: e.address ?? null })),
        impactRefs: parsed.entities.map((e) => ({ kind: 'tag' as const, id: e.name })),
      };
    }
    const parsed = parseEquipmentList(kind, grid, profile);
    const model = await loadProject(nodeFS(this.dir));
    const plantRel = model.config.files.plant;
    const diff = diffEquipmentParams(model.plant ?? [], parsed.rows, {
      overwriteManual: new Set(opts.overwriteManual ?? []),
    });
    return {
      ...base,
      diagnostics: [...diagnostics, ...parsed.diagnostics, ...diff.diagnostics],
      writes: [{ rel: plantRel, content: Buffer.from(serializeEquipment(diff.equipment), 'utf8') }],
      targets: [plantRel],
      summary: {
        rows: parsed.rows.length,
        addedEquipment: diff.addedEquipment.length,
        changedParams: diff.changes.filter((c) => c.action === 'added' || c.action === 'changed').length,
        keptManual: diff.changes.filter((c) => c.action === 'kept-manual').length,
        missingEquipment: diff.missingEquipment.length,
      },
      changes: diff.changes,
      impactRefs: parsed.rows.map((r) => ({ kind: 'equipment' as const, id: r.id })),
    };
  }

  async #planIo(entry: SourceEntry, bytes: Buffer, hash: string, opts: SourcePreviewOptions): Promise<ImportPlan> {
    const grid = await this.#readGrid(entry, bytes);
    const guess = detectHeader(grid);
    const diagnostics: Diagnostic[] = [];
    if (guess === null) {
      throw srcError(422, 'SRC-E006', `không dò được dòng header trong '${entry.path}'`, entry.path);
    }
    const headerRow = guess.headerRow;
    const firstDataRow = guess.firstDataRow;
    const headers = gridHeaders(grid, headerRow);
    const fillDown = detectFillDownColumns(grid, headerRow);
    const filled = fillDown.length > 0 ? applyFillDown(grid, fillDown) : grid;
    const auto = suggestMapping(filled, headerRow);
    const suggestedMapping: Record<string, string> = {};
    for (const s of auto.suggestions) suggestedMapping[s.field] = s.column;
    let mapping: Record<string, string>;
    let profileStatus: ImportPlan['profileStatus'];
    let profileText: string | undefined;
    let profile;
    if (opts.mapping !== undefined) {
      mapping = opts.mapping;
      const suggestions: MappingSuggestion[] = Object.entries(mapping).map(([field, column]) => ({
        field: field as CanonicalField, column, confidence: 'high' as const, reason: 'người dùng chọn',
      }));
      profile = buildProfile(filled, headerRow, firstDataRow, suggestions, { name: entry.id, file: entry.name });
      profileStatus = 'provided';
      profileText = saveProfile(profile);
    } else {
      const profilePath = entry.profile ?? sourceProfilePath(entry.id);
      const profileAbs = this.#abs(profilePath);
      if (existsSync(profileAbs)) {
        try {
          const loaded = loadProfile(readFileSync(profileAbs, 'utf8'));
          if (!headersMatch(loaded.headers, headers)) {
            diagnostics.push(
              diag('SRC-E004', 'error',
                `header file '${entry.path}' không khớp profile '${profilePath}' — mapping lại trong wizard`,
                { file: entry.path }, SRC_CATALOG.get('SRC-E004')?.hint),
            );
            mapping = suggestedMapping;
            profile = buildProfile(filled, headerRow, firstDataRow, auto.suggestions, { name: entry.id, file: entry.name });
            profileStatus = 'mismatch';
          } else {
            profile = loaded;
            mapping = { ...loaded.mapping };
            profileStatus = 'matched';
          }
        } catch (err) {
          diagnostics.push(
            diag('SRC-E004', 'error',
              `profile '${profilePath}' không đọc được: ${err instanceof Error ? err.message : String(err)}`,
              { file: profilePath }, SRC_CATALOG.get('SRC-E004')?.hint),
          );
          mapping = suggestedMapping;
          profile = buildProfile(filled, headerRow, firstDataRow, auto.suggestions, { name: entry.id, file: entry.name });
          profileStatus = 'mismatch';
        }
      } else {
        mapping = suggestedMapping;
        profile = buildProfile(filled, headerRow, firstDataRow, auto.suggestions, { name: entry.id, file: entry.name });
        profileStatus = 'none';
        profileText = saveProfile(profile);
      }
    }
    const records = gridToRecords(
      filled, headerRow, firstDataRow,
      mapping, profile.lastDataRow,
    );
    const { rows: transformed } = applyTransforms(records, profile.transforms);
    const model = await loadProject(nodeFS(this.dir));
    if (!model.valid) {
      diagnostics.push(...model.diagnostics);
    }
    const assignedTags = (model.plant ?? []).flatMap((eq) =>
      Object.entries(eq.signals ?? {}).map(([role, tag]) => ({ tag, equipment: eq.id, role })),
    );
    const validated = validateImport({
      records: transformed,
      rowNumbers: recordRowNumbers(filled, firstDataRow, profile.lastDataRow),
      origin: { file: entry.path },
      profile,
      ...(model.config.controllers.length > 0
        ? { declaredControllers: model.config.controllers.map((c) => c.id) }
        : {}),
      ...(assignedTags.length > 0 ? { assignedTags } : {}),
      ...(model.config.controllers[0] !== undefined
        ? { defaultController: model.config.controllers[0].id }
        : {}),
    });
    diagnostics.push(...validated.diagnostics);
    const overwriteManual = (opts.overwriteManual ?? []).length > 0;
    const diff = diffTags(model.tags, validated.signals, { overwriteManual });
    const newTags = applyCommit(model.tags, diff, validated.signals);
    const tagsRel = model.config.files.tags;
    diagnostics.push(...safetyNetCheck(newTags, tagsRel));
    const changedTags = [...new Set(diff.changed.map((c) => c.tag))];
    const changes = [
      ...diff.added.map((tag) => ({ tag, action: 'added' })),
      ...diff.changed.map((c) => ({ tag: c.tag, action: 'changed', field: c.field, from: c.old, to: c.next })),
      ...diff.removed.map((tag) => ({ tag, action: 'removed' })),
      ...diff.skippedManual.map((t) => ({ tag: t.tag, action: 'kept-manual' })),
    ];
    return {
      entry, hash, headers, mapping, suggestedMapping,
      unmatchedHeaders: headers.filter((h) => h !== '' && !Object.values(mapping).includes(h)),
      profileStatus,
      ...(profileText !== undefined ? { profileText } : {}),
      diagnostics,
      writes: [{ rel: tagsRel, content: Buffer.from(serializeTags(newTags), 'utf8') }],
      targets: [tagsRel],
      summary: {
        added: diff.added.length,
        changed: changedTags.length,
        removed: diff.removed.length,
        unchanged: diff.unchanged.length,
        keptManual: diff.skippedManual.length,
      },
      changes,
      impactRefs: changes.map((c) => ({ kind: 'tag' as const, id: c.tag })),
    };
  }

  async #planCe(entry: SourceEntry, bytes: Buffer, hash: string): Promise<ImportPlan> {
    const grid = await this.#readGrid(entry, bytes);
    const diagnostics: Diagnostic[] = [];
    const profilePath = entry.profile ?? sourceProfilePath(entry.id);
    const legacyPath = 'io/ce-profile.yaml';
    const profileRel = existsSync(this.#abs(profilePath))
      ? profilePath
      : existsSync(this.#abs(legacyPath))
        ? legacyPath
        : undefined;
    if (profileRel === undefined) {
      throw srcError(422, 'SRC-E004',
        `chưa có profile C&E (${profilePath} hoặc ${legacyPath}) — tạo profile trước khi import`, profilePath);
    }
    let profile;
    try {
      profile = loadCeProfile(readFileSync(this.#abs(profileRel), 'utf8'));
    } catch (err) {
      throw srcError(422, 'SRC-E004',
        `profile C&E '${profileRel}' không đọc được: ${err instanceof Error ? err.message : String(err)}`, profileRel);
    }
    const model = await loadProject(nodeFS(this.dir));
    const parsed = parseCeMatrix(grid, profile, { tags: model.tags, equipment: model.plant ?? [] });
    diagnostics.push(...parsed.diagnostics);
    if (parsed.matrix !== null) diagnostics.push(...validateCeMatrix(parsed.matrix).diagnostics);
    const rel = 'tests/ce-matrix.normalized.yaml';
    const writes: PlanWrite[] = parsed.matrix === null
      ? []
      : [{ rel, content: Buffer.from(serializeCeMatrix(parsed.matrix), 'utf8') }];
    // Profile legacy được chép sang sources/profiles khi commit (Q3).
    const profileText = profileRel === legacyPath
      ? readFileSync(this.#abs(legacyPath), 'utf8')
      : undefined;
    return {
      entry, hash,
      headers: gridHeaders(grid, 1),
      mapping: {},
      suggestedMapping: {},
      unmatchedHeaders: [],
      profileStatus: profileRel === legacyPath ? 'none' : 'matched',
      ...(profileText !== undefined ? { profileText } : {}),
      diagnostics,
      writes,
      targets: [rel],
      summary: {
        causes: parsed.matrix?.causes.length ?? 0,
        effects: parsed.matrix?.effects.length ?? 0,
        cells: parsed.matrix?.cells.length ?? 0,
      },
      changes: (parsed.matrix?.cells ?? []).slice(0, 200).map((c) => ({
        cause: c.cause, effect: c.effect, action: c.action,
      })),
      impactRefs: [...new Set((parsed.matrix?.effects ?? [])
        .map((e) => e.equipmentId)
        .filter((x): x is string => x !== undefined))]
        .map((id) => ({ kind: 'equipment' as const, id })),
    };
  }

  async #planTia(entry: SourceEntry, bytes: Buffer, hash: string): Promise<ImportPlan> {
    const model = await loadProject(nodeFS(this.dir));
    const controller = model.config.controllers[0]?.id;
    if (controller === undefined) {
      throw srcError(422, 'SRC-E007', 'dự án chưa khai controller để import TIA export', entry.path);
    }
    const content = bytes.toString('utf8');
    const result = importSimaticML([{ path: entry.name, content }], {
      controller,
      mode: 'symbols',
      onUnsupported: 'skip',
      existingTags: model.tags,
      generatedAt: this.#now().toISOString(),
    });
    const tagDiff = computeTiaTagDiff(model.tags, result.tags);
    // Hợp nhất: tag import thay tag cùng tên, tag khác giữ nguyên.
    const importedNames = new Set(result.tags.map((t) => t.name));
    const merged = [
      ...model.tags.filter((t) => !importedNames.has(t.name)),
      ...result.tags,
    ];
    const tagsRel = model.config.files.tags;
    const importRel = `plc/import/${entry.name.split('/').pop() as string}`;
    return {
      entry, hash,
      headers: [],
      mapping: {},
      suggestedMapping: {},
      unmatchedHeaders: [],
      profileStatus: 'not-applicable',
      diagnostics: [...result.diagnostics],
      writes: [
        { rel: tagsRel, content: Buffer.from(serializeTags(merged), 'utf8') },
        { rel: importRel, content: bytes },
      ],
      targets: [tagsRel, importRel],
      summary: {
        added: tagDiff.added.length,
        changed: tagDiff.changed.length,
        unchanged: tagDiff.unchanged,
        tags: result.tags.length,
      },
      changes: [
        ...tagDiff.added.map((tag) => ({ tag, action: 'added' })),
        ...tagDiff.changed.map((tag) => ({ tag, action: 'changed' })),
      ],
      impactRefs: [...tagDiff.added, ...tagDiff.changed].map((id) => ({ kind: 'tag' as const, id })),
    };
  }
}
