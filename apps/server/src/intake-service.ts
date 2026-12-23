// IntakeService — @vcs/server (M6.8, P6.8.2 docs/plans/P6.8.2.md).
// Upload archive PLC: inspect qua sidecar rung (archive guard trước
// spawn ở @vcs/importers), file gốc + snapshot viewer vào ArtifactStore
// `.vcs/` ngoài git, sổ nguồn kind plc-archive, audit append-only.
// Xóa mục sổ giữ artifact (orphan cho gc dry-run). Tag staging ở
// intake-staging.ts; route/quyền ở routes/v1/intake.ts.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { isMap, isSeq, parseDocument } from 'yaml';
import {
  SOURCES_FILE,
  parseSourcesFile,
  removeSource,
  removeIntakeBaseline,
  serializeSourcesFile,
  slugifySourceId,
  uniqueSourceId,
  upsertIntakeBaseline,
  upsertSource,
} from '@vcs/analysis';
import {
  buildIntakeDiffPackage,
  diffIntakeSnapshots,
  inspectArchiveWithViewer,
  parseIntakeSnapshot,
  renderIntakeDiffHtml,
  renderIntakeDiffJson,
  renderIntakeDiffXlsx,
  safetyNetCheck,
  serializeTags,
  type InspectArchiveOptions,
  type IntakeDiff,
  type IntakeDiffExportFormat,
  type IntakeDiffReportMeta,
  type IntakeInspectWithViewerResult,
  type IntakeTag,
  type IntakeViewerSnapshot,
} from '@vcs/importers';
import {
  INTAKE_CATALOG,
  TAGS_SHAPE,
  isProjectRelativePath,
  diag,
  hasErrors,
  parseYamlWithSchema,
  projectSchema,
  tagsFileSchema,
  type Diagnostic,
  type IntakeBaseline,
  type Role,
  type TagDef,
  type SourceEntry,
  type SourcesFile,
} from '@vcs/schemas';
import type { ArtifactStore } from '@vcs/store';
import type { AuditSink } from './auth.js';
import { previewTagStaging, type StagingPreview } from './intake-staging.js';

export class IntakeServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0];
    super(first === undefined ? 'lỗi intake' : `${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostics = diagnostics;
  }
}

export function intakeError(status: number, code: string, message: string): IntakeServiceError {
  return new IntakeServiceError(status, [
    diag(code, 'error', message, undefined, INTAKE_CATALOG.get(code)?.hint),
  ]);
}

export interface IntakeActor {
  actor: string;
  role: Role;
}

export interface IntakeListItem {
  entry: SourceEntry;
  /** Artifact file gốc + snapshot còn trên đĩa (thiếu → error trung thực). */
  artifactsPresent: boolean;
}

export type IntakeInspectFn = (
  filePath: string,
  opts: InspectArchiveOptions,
) => Promise<IntakeInspectWithViewerResult>;

export interface IntakeServiceDeps {
  dir: string;
  artifacts: ArtifactStore;
  audit: AuditSink;
  inspect?: IntakeInspectFn;
  /** Tùy chọn sidecar (packagedSidecarDir/env/extraEnv/limits). */
  inspectOptions?: InspectArchiveOptions;
  now?: () => Date;
  onChanged?: () => void;
}

export class IntakeService {
  readonly #dir: string;
  readonly #artifacts: ArtifactStore;
  readonly #audit: AuditSink;
  readonly #inspect: IntakeInspectFn;
  readonly #inspectOptions: InspectArchiveOptions;
  readonly #now: () => Date;
  readonly #onChanged: (() => void) | undefined;

  constructor(deps: IntakeServiceDeps) {
    this.#dir = deps.dir;
    this.#artifacts = deps.artifacts;
    this.#audit = deps.audit;
    this.#inspect = deps.inspect ?? inspectArchiveWithViewer;
    this.#inspectOptions = deps.inspectOptions ?? {};
    this.#now = deps.now ?? (() => new Date());
    this.#onChanged = deps.onChanged;
  }

  /**
   * Đường tuyệt đối trong dự án. Chặn traversal/tuyệt đối/backslash/
   * `.vcs/` và symlink thoát gốc — `files.tags` trong vcs.project.yaml
   * là dữ liệu dự án (có thể từ repo người khác), commit staging không
   * được ghi ra ngoài dự án hay đè file cấu hình/sổ nguồn.
   */
  #abs(rel: string): string {
    if (
      !isProjectRelativePath(rel) ||
      rel.split('/').includes('.vcs')
    ) {
      throw intakeError(
        422,
        'INTAKE-E017',
        `đường dẫn '${rel}' không hợp lệ cho tag staging (phải tương đối trong dự án, không .., tuyệt đối, backslash hay .vcs/) — sửa files.tags trong vcs.project.yaml`,
      );
    }
    const root = resolve(this.#dir);
    const abs = join(root, ...rel.split('/'));
    let probe = abs;
    while (!existsSync(probe) && probe !== root) probe = dirname(probe);
    if (existsSync(probe)) {
      const rootReal = existsSync(root) ? realpathSync(root) : root;
      const relReal = relative(rootReal, realpathSync(probe));
      if (relReal === '..' || relReal.startsWith(`..${sep}`)) {
        throw intakeError(
          422,
          'INTAKE-E017',
          `đường dẫn '${rel}' thoát gốc dự án qua symlink — bị chặn, chưa ghi file nào`,
        );
      }
    }
    return abs;
  }

  readLedger(): SourcesFile {
    const abs = this.#abs(SOURCES_FILE);
    const text = existsSync(abs) ? readFileSync(abs, 'utf8') : undefined;
    const { file, diagnostics } = parseSourcesFile(text);
    if (hasErrors(diagnostics)) throw new IntakeServiceError(422, diagnostics);
    return file;
  }

  writeLedger(file: SourcesFile): void {
    const abs = this.#abs(SOURCES_FILE);
    mkdirSync(dirname(abs), { recursive: true });
    const tmp = `${abs}.tmp-${randomUUID()}`;
    writeFileSync(tmp, serializeSourcesFile(file), 'utf8');
    renameSync(tmp, abs);
    this.#onChanged?.();
  }

  /** Ghi nhiều file một giao dịch: lỗi giữa chừng khôi phục byte gốc. */
  transact(writes: Array<{ rel: string; content: Buffer }>): void {
    const done: Array<() => void> = [];
    try {
      for (const write of writes) {
        const abs = this.#abs(write.rel);
        mkdirSync(dirname(abs), { recursive: true });
        const before = existsSync(abs) ? readFileSync(abs) : null;
        const tmp = `${abs}.tmp-${randomUUID()}`;
        writeFileSync(tmp, write.content);
        renameSync(tmp, abs);
        done.push(() => {
          if (before === null) {
            if (existsSync(abs)) unlinkSync(abs);
          } else {
            const rollbackTmp = `${abs}.tmp-${randomUUID()}`;
            writeFileSync(rollbackTmp, before);
            renameSync(rollbackTmp, abs);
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
      throw err;
    }
    this.#onChanged?.();
  }

  async list(): Promise<IntakeListItem[]> {
    const file = this.readLedger();
    const items: IntakeListItem[] = [];
    for (const entry of file.sources) {
      if (entry.kind !== 'plc-archive' || entry.intake === undefined) continue;
      const [original, snapshot] = await Promise.all([
        this.#artifacts.has(entry.intake.originalArtifact),
        this.#artifacts.has(entry.intake.snapshotArtifact),
      ]);
      items.push({ entry, artifactsPresent: original && snapshot });
    }
    return items;
  }

  entry(id: string): SourceEntry {
    const entry = this.readLedger().sources.find((s) => s.id === id && s.kind === 'plc-archive');
    if (entry === undefined || entry.intake === undefined) {
      throw intakeError(404, 'INTAKE-E016', `không tìm thấy mục intake '${id}' trong sổ nguồn`);
    }
    return entry;
  }

  /**
   * Upload: inspect file tạm (guard + sidecar), readable mới lưu
   * artifact + ghi sổ + audit. Rejected/sidecar-unavailable không ghi
   * sổ/artifact nào. Caller sở hữu file tạm và dọn nó mọi đường.
   */
  async upload(input: {
    tempPath: string;
    filename: string;
    actor: IntakeActor;
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  }): Promise<{ entry: SourceEntry; snapshot: IntakeViewerSnapshot }> {
    const filename = sanitizeFilename(input.filename) || 'archive.bin';
    input.onProgress?.(`inspect ${filename} qua sidecar rung`);
    const result = await this.#inspect(input.tempPath, {
      ...this.#inspectOptions,
      displayName: filename,
      ...(input.signal !== undefined ? { signal: input.signal } : {}),
    });
    if (!result.ok || result.snapshot === undefined || result.counts === undefined) {
      throw new IntakeServiceError(
        result.outcome === 'sidecar-unavailable' ? 503 : 422,
        result.diagnostics,
      );
    }
    const snapshot = result.snapshot;
    if (
      snapshot.fingerprint !== (result.fingerprint ?? snapshot.fingerprint) ||
      snapshot.fileSha256 !== result.fileSha256 ||
      snapshot.fileSizeBytes !== result.fileSizeBytes ||
      !countsEqual(snapshot.counts, result.counts)
    ) {
      throw intakeError(
        422,
        'INTAKE-E010',
        'snapshot viewer không khớp kết quả inspect (fingerprint/hash/counts) — không ghi sổ/artifact',
      );
    }
    input.onProgress?.('lưu file gốc + snapshot vào ArtifactStore');
    const original = await this.#artifacts.putFile(input.tempPath, {
      kind: 'plc-archive',
      mime: 'application/octet-stream',
      expectedId: result.fileSha256,
      meta: { filename, fingerprint: result.fingerprint },
    });
    const snapshotArtifact = await this.#artifacts.put(JSON.stringify(snapshot), {
      kind: 'intake-snapshot',
      mime: 'application/json',
      meta: { filename, fingerprint: result.fingerprint },
    });
    const file = this.readLedger();
    const id = uniqueSourceId(
      slugifySourceId(filename, 'plc-archive'),
      new Set(file.sources.map((s) => s.id)),
    );
    const entry: SourceEntry = {
      id,
      kind: 'plc-archive',
      name: filename,
      path: `.vcs/artifacts/${result.fileSha256.slice(0, 2)}/${result.fileSha256}`,
      hash: result.fileSha256,
      lastImportAt: this.#now().toISOString(),
      lastImportBy: input.actor.actor,
      status: 'imported',
      targets: [],
      intake: {
        fingerprint: result.fingerprint ?? snapshot.fingerprint,
        ...(result.rungVersion !== undefined ? { rungVersion: result.rungVersion } : {}),
        modelVersion: result.modelVersion ?? snapshot.modelVersion,
        fileSizeBytes: result.fileSizeBytes,
        ...(result.archiveEntries !== undefined ? { archiveEntries: result.archiveEntries } : {}),
        originalArtifact: original.id,
        snapshotArtifact: snapshotArtifact.id,
        counts: result.counts,
        protectedBlocks: result.protectedBlocks ?? snapshot.coverage.protectedBlocks.length,
      },
    };
    this.writeLedger(upsertSource(file, entry));
    this.#audit({
      actor: input.actor.actor,
      role: input.actor.role,
      action: 'intake.uploaded',
      entity: id,
      detail: {
        filename,
        fileSizeBytes: result.fileSizeBytes,
        counts: result.counts,
        protectedBlocks: entry.intake?.protectedBlocks,
      },
    });
    return { entry, snapshot };
  }

  /** Snapshot viewer từ artifact (verify hash); thiếu/hỏng → INTAKE-E016. */
  async get(id: string): Promise<{ entry: SourceEntry; snapshot: IntakeViewerSnapshot }> {
    const entry = this.entry(id);
    const intake = entry.intake;
    if (intake === undefined) {
      throw intakeError(422, 'INTAKE-E016', `mục intake '${id}' thiếu khối intake trong sổ`);
    }
    let raw: Buffer;
    try {
      raw = await this.#artifacts.get(intake.snapshotArtifact);
    } catch {
      throw intakeError(
        422,
        'INTAKE-E016',
        `snapshot viewer của '${id}' thiếu/hỏng trong .vcs/artifacts (artifact ngoài git — khôi phục .vcs/ hoặc upload lại ${entry.name})`,
      );
    }
    let snapshot: IntakeViewerSnapshot;
    try {
      snapshot = parseIntakeSnapshot(JSON.parse(raw.toString('utf8')) as unknown);
    } catch (err) {
      throw intakeError(
        422,
        'INTAKE-E016',
        `snapshot viewer của '${id}' sai schema/không parse được (${err instanceof Error ? err.message : String(err)}) — upload lại archive`,
      );
    }
    if (
      snapshot.fingerprint !== intake.fingerprint ||
      snapshot.fileSha256 !== entry.hash ||
      snapshot.fileSizeBytes !== intake.fileSizeBytes ||
      snapshot.modelVersion !== intake.modelVersion ||
      !countsEqual(snapshot.counts, intake.counts) ||
      snapshot.coverage.protectedBlocks.length !== intake.protectedBlocks
    ) {
      throw intakeError(
        422,
        'INTAKE-E016',
        `snapshot viewer của '${id}' không khớp sổ (fingerprint/hash/counts/protected) — upload lại archive`,
      );
    }
    return { entry, snapshot };
  }

  /** Xóa mục sổ; artifact giữ nguyên (orphan gc dry-run), audit ghi rõ. */
  remove(id: string, actor: IntakeActor): SourceEntry {
    const entry = this.entry(id);
    this.writeLedger(removeSource(this.readLedger(), id));
    this.#audit({
      actor: actor.actor,
      role: actor.role,
      action: 'intake.removed',
      entity: id,
      detail: { filename: entry.name, artifactsRetained: true },
    });
    return entry;
  }

  audit(entry: Parameters<AuditSink>[0]): void {
    this.#audit(entry);
  }

  #stagingContext(): {
    controller: string;
    tagsFile: string;
    oldText: string;
    existing: TagDef[];
  } {
    let tagsFile = 'tags/tags.yaml';
    let controller: string | undefined;
    const projectAbs = this.#abs('vcs.project.yaml');
    if (existsSync(projectAbs)) {
      const parsed = parseYamlWithSchema(
        'vcs.project.yaml',
        readFileSync(projectAbs, 'utf8'),
        projectSchema,
      );
      if (parsed.value === undefined) throw new IntakeServiceError(422, parsed.diagnostics);
      tagsFile = parsed.value.files.tags;
      controller = parsed.value.controllers[0]?.id;
    }
    if (controller === undefined) {
      throw intakeError(
        422,
        'INTAKE-E017',
        'dự án chưa khai controller nào trong vcs.project.yaml — tag staging cần controller đích, khai controller rồi preview lại',
      );
    }
    if (tagsFile === 'vcs.project.yaml' || tagsFile === SOURCES_FILE) {
      throw intakeError(
        422,
        'INTAKE-E017',
        `files.tags trỏ vào '${tagsFile}' (file cấu hình/sổ nguồn) — tag staging không ghi đè file hệ thống, sửa files.tags trong vcs.project.yaml`,
      );
    }
    const tagsAbs = this.#abs(tagsFile);
    const oldText = existsSync(tagsAbs) ? readFileSync(tagsAbs, 'utf8') : '';
    let existing: TagDef[] = [];
    if (oldText.trim() !== '') {
      const parsed = parseYamlWithSchema(tagsFile, oldText, tagsFileSchema, {
        shape: TAGS_SHAPE,
      });
      if (parsed.value === undefined) throw new IntakeServiceError(422, parsed.diagnostics);
      existing = parsed.value.tags;
    }
    return { controller, tagsFile, oldText, existing };
  }

  async previewStaging(
    id: string,
  ): Promise<StagingPreview & { tagsFile: string; tagsHash: string; controller: string }> {
    const { entry, snapshot } = await this.get(id);
    const ctx = this.#stagingContext();
    const preview = previewTagStaging({
      snapshot,
      existing: ctx.existing,
      controller: ctx.controller,
      archiveName: entry.name,
      tagsFile: ctx.tagsFile,
      oldText: ctx.oldText,
      serialize: renderTagsYaml,
    });
    return {
      ...preview,
      tagsFile: ctx.tagsFile,
      tagsHash: createHash('sha256').update(ctx.oldText).digest('hex'),
      controller: ctx.controller,
    };
  }

  /**
   * Commit staging: re-preview, chỉ tick nhóm add, hash tags.yaml phải
   * khớp preview; ghi tags + sổ một giao dịch, audit. Xung đột/skipped/
   * không tồn tại trong selected → INTAKE-E017 chặn toàn bộ.
   */
  async commitStaging(
    id: string,
    input: { selected: string[]; expectedTagsHash: string; actor: IntakeActor },
  ): Promise<{
    committed: string[];
    tagsFile: string;
    tagsHash: string;
    summary: StagingPreview['summary'];
  }> {
    if (input.selected.length === 0) {
      throw intakeError(
        422,
        'INTAKE-E017',
        'chưa tick tag nào để commit — commit rỗng bị chặn, chưa ghi file nào',
      );
    }
    const preview = await this.previewStaging(id);
    if (input.expectedTagsHash !== preview.tagsHash) {
      throw intakeError(
        412,
        'INTAKE-E017',
        `${preview.tagsFile} đã đổi từ lúc preview (hash ${input.expectedTagsHash.slice(0, 8)} → ${preview.tagsHash.slice(0, 8)}) — preview lại rồi chọn lại, chưa ghi file nào`,
      );
    }
    const byName = new Map(preview.items.map((i) => [i.name, i]));
    const invalid = [...new Set(input.selected)].filter((name) => {
      const item = byName.get(name);
      return item === undefined || item.state !== 'add' || item.tag === undefined;
    });
    if (invalid.length > 0) {
      throw intakeError(
        422,
        'INTAKE-E017',
        `chỉ commit được tag nhóm add đã tick; các tên sau không thuộc nhóm add: ${invalid.join(', ')} — xung đột chờ quyết thủ công, chưa ghi file nào`,
      );
    }
    const selectedSet = new Set(input.selected);
    const addTags = preview.items
      .filter((i) => i.state === 'add' && i.tag !== undefined && selectedSet.has(i.name))
      .map((i) => i.tag as NonNullable<typeof i.tag>);
    const ctx = this.#stagingContext();
    // Kiểm lại hash trên bản đọc tươi ngay trước ghi: tags.yaml đổi
    // trong lúc commit (sau re-preview) thì chặn, không ghi đè lặng lẽ.
    const freshHash = createHash('sha256').update(ctx.oldText).digest('hex');
    if (freshHash !== input.expectedTagsHash) {
      throw intakeError(
        412,
        'INTAKE-E017',
        `${ctx.tagsFile} đã đổi trong lúc commit — preview lại rồi chọn lại, chưa ghi file nào`,
      );
    }
    const newTags = [...ctx.existing, ...addTags];
    const safety = safetyNetCheck(newTags, ctx.tagsFile);
    if (hasErrors(safety)) throw new IntakeServiceError(422, safety);
    const newText = renderTagsYaml(ctx.existing, addTags, ctx.oldText);
    const entry = this.entry(id);
    const updated: SourceEntry = {
      ...entry,
      targets: [...new Set([...entry.targets, ctx.tagsFile])].sort(),
    };
    this.transact([
      { rel: ctx.tagsFile, content: Buffer.from(newText, 'utf8') },
      {
        rel: SOURCES_FILE,
        content: Buffer.from(
          serializeSourcesFile(upsertSource(this.readLedger(), updated)),
          'utf8',
        ),
      },
    ]);
    const committed = addTags.map((t) => t.name);
    this.#audit({
      actor: input.actor.actor,
      role: input.actor.role,
      action: 'intake.tags_committed',
      entity: id,
      detail: { tagsFile: ctx.tagsFile, committed },
    });
    return {
      committed,
      tagsFile: ctx.tagsFile,
      tagsHash: createHash('sha256').update(newText).digest('hex'),
      summary: preview.summary,
    };
  }

  // ------------------------------------------------- baseline/diff P6.8.3

  /** Baseline tư vấn kèm trạng thái tham chiếu archive còn hay treo. */
  listBaselines(): Array<{ baseline: IntakeBaseline; archivePresent: boolean }> {
    const file = this.readLedger();
    const archiveIds = new Set(
      file.sources.filter((s) => s.kind === 'plc-archive').map((s) => s.id),
    );
    return (file.intakeBaselines ?? []).map((baseline) => ({
      baseline,
      archivePresent: archiveIds.has(baseline.archiveId),
    }));
  }

  /**
   * Đặt baseline tư vấn từ archive đã intake (Q2=A): ghim fingerprint/
   * hash tại thời điểm đặt vào sổ + audit; không khóa FAT, xóa được.
   */
  async createBaseline(input: {
    archiveId: string;
    name?: string;
    note?: string;
    actor: IntakeActor;
  }): Promise<IntakeBaseline> {
    const { entry, snapshot } = await this.get(input.archiveId);
    const intake = entry.intake;
    if (intake === undefined || entry.hash === undefined) {
      throw intakeError(422, 'INTAKE-E018', `archive '${input.archiveId}' thiếu khối intake/hash để đặt baseline tư vấn`);
    }
    const name = (input.name ?? `Baseline ${entry.name}`).trim().slice(0, 200);
    if (name === '') {
      throw intakeError(422, 'INTAKE-E018', 'tên baseline tư vấn không được rỗng');
    }
    const file = this.readLedger();
    const id = uniqueSourceId(
      slugifySourceId(name, 'plc-archive'),
      new Set([
        ...file.sources.map((s) => s.id),
        ...(file.intakeBaselines ?? []).map((b) => b.id),
      ]),
    );
    const baseline: IntakeBaseline = {
      id,
      name,
      archiveId: entry.id,
      fingerprint: intake.fingerprint,
      fileSha256: entry.hash,
      ...(intake.rungVersion !== undefined ? { rungVersion: intake.rungVersion } : {}),
      modelVersion: intake.modelVersion,
      ...(input.note !== undefined && input.note.trim() !== ''
        ? { note: input.note.trim().slice(0, 1000) }
        : {}),
      createdAt: this.#now().toISOString(),
      createdBy: input.actor.actor,
    };
    if (snapshot.fingerprint !== baseline.fingerprint) {
      throw intakeError(422, 'INTAKE-E018', `snapshot '${entry.id}' lệch fingerprint sổ — không đặt baseline`);
    }
    this.writeLedger(upsertIntakeBaseline(file, baseline));
    this.#audit({
      actor: input.actor.actor,
      role: input.actor.role,
      action: 'intake.baseline_created',
      entity: id,
      detail: { archiveId: entry.id, fingerprint: baseline.fingerprint, name },
    });
    return baseline;
  }

  removeBaseline(id: string, actor: IntakeActor): IntakeBaseline {
    const file = this.readLedger();
    const baseline = (file.intakeBaselines ?? []).find((b) => b.id === id);
    if (baseline === undefined) {
      throw intakeError(404, 'INTAKE-E018', `không tìm thấy baseline tư vấn '${id}' trong sổ nguồn`);
    }
    this.writeLedger(removeIntakeBaseline(file, id));
    this.#audit({
      actor: actor.actor,
      role: actor.role,
      action: 'intake.baseline_removed',
      entity: id,
      detail: { archiveId: baseline.archiveId, fingerprint: baseline.fingerprint },
    });
    return baseline;
  }

  /**
   * Diff tư vấn hai archive, hoặc baseline tư vấn (trái) vs archive
   * (phải). Baseline treo/lệch ghim fingerprint/hash → INTAKE-E018.
   */
  async diffArchives(input: {
    leftId?: string;
    baselineId?: string;
    rightId: string;
  }): Promise<{ diff: IntakeDiff; meta: IntakeDiffReportMeta }> {
    if (input.leftId !== undefined && input.baselineId !== undefined) {
      throw intakeError(
        422,
        'INTAKE-E018',
        'diff chỉ nhận một phía trái: leftId hoặc baselineId, không cả hai — bỏ một tham số rồi diff lại',
      );
    }
    let leftId = input.leftId;
    if (input.baselineId !== undefined) {
      const baseline = (this.readLedger().intakeBaselines ?? []).find(
        (b) => b.id === input.baselineId,
      );
      if (baseline === undefined) {
        throw intakeError(404, 'INTAKE-E018', `không tìm thấy baseline tư vấn '${input.baselineId}' trong sổ nguồn`);
      }
      const entry = this.readLedger().sources.find(
        (s) => s.id === baseline.archiveId && s.kind === 'plc-archive',
      );
      if (entry === undefined || entry.intake === undefined) {
        throw intakeError(
          422,
          'INTAKE-E018',
          `baseline tư vấn '${baseline.id}' treo: archive '${baseline.archiveId}' không còn trong sổ — đặt baseline mới từ archive còn hiện diện`,
        );
      }
      if (entry.intake.fingerprint !== baseline.fingerprint || entry.hash !== baseline.fileSha256) {
        throw intakeError(
          422,
          'INTAKE-E018',
          `archive '${entry.id}' lệch ghim baseline '${baseline.id}' (fingerprint/hash đã đổi) — không so với bản khác im lặng, đặt baseline mới`,
        );
      }
      leftId = entry.id;
    }
    if (leftId === undefined || leftId === '') {
      throw intakeError(422, 'INTAKE-E018', 'diff cần leftId (archive trái) hoặc baselineId');
    }
    if (leftId === input.rightId) {
      throw intakeError(
        422,
        'INTAKE-E018',
        `diff cùng một archive '${leftId}' ở cả hai phía không có ý nghĩa — chọn archive phải khác archive trái/baseline`,
      );
    }
    const [left, right] = await Promise.all([this.get(leftId), this.get(input.rightId)]);
    const result = diffIntakeSnapshots(left.snapshot, right.snapshot);
    if (!result.ok) throw new IntakeServiceError(422, result.diagnostics);
    return {
      diff: result.diff,
      meta: {
        leftId,
        rightId: input.rightId,
        ...(input.baselineId !== undefined ? { baselineId: input.baselineId } : {}),
      },
    };
  }

  /** Xuất change report HTML/XLSX/JSON/ZIP (verify được), có audit. */
  async exportDiff(
    input: { leftId?: string; baselineId?: string; rightId: string },
    format: IntakeDiffExportFormat,
    actor: IntakeActor,
  ): Promise<{ filename: string; mime: string; bytes: Buffer }> {
    const { diff, meta } = await this.diffArchives(input);
    const fullMeta: IntakeDiffReportMeta = { ...meta, generatedAt: this.#now().toISOString() };
    const base = `intake-diff-${sanitizeFilename(meta.leftId)}-vs-${sanitizeFilename(meta.rightId)}`;
    let bytes: Buffer;
    let mime: string;
    if (format === 'html') {
      bytes = Buffer.from(renderIntakeDiffHtml(diff, fullMeta), 'utf8');
      mime = 'text/html; charset=utf-8';
    } else if (format === 'json') {
      bytes = Buffer.from(renderIntakeDiffJson(diff, fullMeta), 'utf8');
      mime = 'application/json; charset=utf-8';
    } else if (format === 'xlsx') {
      bytes = await renderIntakeDiffXlsx(diff, fullMeta);
      mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else {
      bytes = (await buildIntakeDiffPackage(diff, fullMeta)).zip;
      mime = 'application/zip';
    }
    this.#audit({
      actor: actor.actor,
      role: actor.role,
      action: 'intake.diff_exported',
      entity: meta.rightId,
      detail: {
        format,
        leftId: meta.leftId,
        ...(meta.baselineId !== undefined ? { baselineId: meta.baselineId } : {}),
        label: diff.label.grade,
        summary: diff.summary,
      },
    });
    return { filename: `${base}.${format}`, mime, bytes };
  }

  /** Xuất bảng tag CSV/XLSX (controller + program + add-on), có audit. */
  async exportTags(
    id: string,
    format: 'csv' | 'xlsx',
    actor: IntakeActor,
  ): Promise<{ filename: string; mime: string; bytes: Buffer }> {
    const { entry, snapshot } = await this.get(id);
    const rows = tagRows(snapshot);
    const base = sanitizeFilename(entry.name.replace(/\.[^.]+$/, '')) || 'intake';
    let bytes: Buffer;
    let mime: string;
    if (format === 'csv') {
      bytes = Buffer.from(toCsv(rows), 'utf8');
      mime = 'text/csv; charset=utf-8';
    } else {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Tags');
      ws.addRows(rows);
      ws.columns.forEach((col) => {
        col.width = 22;
      });
      bytes = Buffer.from(await wb.xlsx.writeBuffer());
      mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    this.#audit({
      actor: actor.actor,
      role: actor.role,
      action: 'intake.tags_exported',
      entity: id,
      detail: { format, rows: rows.length - 1 },
    });
    return { filename: `${base}-tags.${format}`, mime, bytes };
  }
}

/** So counts theo từng trường (không phụ thuộc thứ tự khóa JSON/YAML). */
function countsEqual(
  a: IntakeViewerSnapshot['counts'],
  b: IntakeViewerSnapshot['counts'],
): boolean {
  return (
    a.programs === b.programs && a.dataTypes === b.dataTypes && a.tags === b.tags &&
    a.routines === b.routines && a.rungs === b.rungs && a.textLines === b.textLines &&
    a.modules === b.modules && a.tasks === b.tasks && a.addOns === b.addOns &&
    a.diagnostics.error === b.diagnostics.error &&
    a.diagnostics.warning === b.diagnostics.warning &&
    a.diagnostics.info === b.diagnostics.info
  );
}

/** Tên file hiển thị/xuất: bỏ đường dẫn + ký tự điều khiển, cắt 200 ký tự. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  let clean = '';
  for (let i = 0; i < base.length; i += 1) {
    const code = base.charCodeAt(i);
    if (code >= 32 && code !== 127) clean += base.charAt(i);
  }
  return clean.trim().slice(0, 200);
}

/**
 * Render tags.yaml sau staging: chỉ nối tag mới vào Document YAML cũ
 * (giữ comment/thứ tự/format của kỹ sư), file trống/không có seq tags
 * thì dump toàn bộ. Kết quả phải parse lại đúng existing+addTags,
 * lệch là lỗi ồn ào chứ không ghi file sai.
 */
export function renderTagsYaml(existing: TagDef[], addTags: TagDef[], oldText: string): string {
  if (oldText.trim() === '' || addTags.length === 0) {
    return oldText.trim() === '' ? serializeTags([...existing, ...addTags]) : oldText;
  }
  const doc = parseDocument(oldText, { strict: true, uniqueKeys: true });
  if (doc.errors.length > 0 || !isMap(doc.contents)) return serializeTags([...existing, ...addTags]);
  const seq = doc.get('tags', true);
  if (!isSeq(seq)) return serializeTags([...existing, ...addTags]);
  for (const tag of addTags) seq.add(doc.createNode(tag));
  const text = doc.toString();
  const parsed = parseYamlWithSchema('tags.yaml', text, tagsFileSchema, { shape: TAGS_SHAPE });
  if (parsed.value === undefined || parsed.value.tags.length !== existing.length + addTags.length) {
    throw intakeError(
      422,
      'INTAKE-E017',
      'render tags.yaml sau staging không parse lại khớp số tag — chưa ghi file nào, kiểm tra tags.yaml (anchor/alias lạ?)',
    );
  }
  return text;
}

const TAG_HEADER = ['scope', 'owner', 'name', 'type', 'address', 'usage', 'description'];

function tagRows(snapshot: IntakeViewerSnapshot): string[][] {
  const rows: string[][] = [TAG_HEADER];
  const push = (tag: IntakeTag): void => {
    rows.push([
      tag.scope,
      tag.owner ?? '',
      tag.name,
      tag.dataType,
      tag.address ?? '',
      tag.usage,
      tag.description ?? '',
    ]);
    for (const member of tag.members) push(member);
  };
  for (const tag of snapshot.controllerTags) push(tag);
  for (const program of snapshot.programs) for (const tag of program.tags) push(tag);
  for (const addOn of snapshot.addOns) {
    for (const tag of [...addOn.parameters, ...addOn.localTags]) push(tag);
  }
  return rows;
}

function toCsv(rows: string[][]): string {
  // Chống formula injection: ô từ archive không tin cậy bắt đầu bằng
  // = + - @ (kể cả sau khoảng trắng/tab) bị Excel/Sheets hiểu là công
  // thức — tiền tố dấu nháy đơn để hiện nguyên văn.
  const esc = (cell: string): string => {
    const safe = /^\s*[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `${rows.map((r) => r.map(esc).join(',')).join('\r\n')}\r\n`;
}
