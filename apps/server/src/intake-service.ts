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
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import {
  SOURCES_FILE,
  parseSourcesFile,
  removeSource,
  serializeSourcesFile,
  slugifySourceId,
  uniqueSourceId,
  upsertSource,
} from '@vcs/analysis';
import {
  inspectArchiveWithViewer,
  safetyNetCheck,
  serializeTags,
  type InspectArchiveOptions,
  type IntakeInspectWithViewerResult,
  type IntakeTag,
  type IntakeViewerSnapshot,
} from '@vcs/importers';
import {
  INTAKE_CATALOG,
  TAGS_SHAPE,
  diag,
  hasErrors,
  parseYamlWithSchema,
  projectSchema,
  tagsFileSchema,
  type Diagnostic,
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

  #abs(rel: string): string {
    return join(this.#dir, ...rel.split('/'));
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
    input.onProgress?.(`inspect ${input.filename} qua sidecar rung`);
    const result = await this.#inspect(input.tempPath, {
      ...this.#inspectOptions,
      displayName: input.filename,
      ...(input.signal !== undefined ? { signal: input.signal } : {}),
    });
    if (!result.ok || result.snapshot === undefined || result.counts === undefined) {
      throw new IntakeServiceError(
        result.outcome === 'sidecar-unavailable' ? 503 : 422,
        result.diagnostics,
      );
    }
    const snapshot = result.snapshot;
    input.onProgress?.('lưu file gốc + snapshot vào ArtifactStore');
    const original = await this.#artifacts.putFile(input.tempPath, {
      kind: 'plc-archive',
      mime: 'application/octet-stream',
      expectedId: result.fileSha256,
      meta: { filename: input.filename, fingerprint: result.fingerprint },
    });
    const snapshotArtifact = await this.#artifacts.put(JSON.stringify(snapshot), {
      kind: 'intake-snapshot',
      mime: 'application/json',
      meta: { filename: input.filename, fingerprint: result.fingerprint },
    });
    const file = this.readLedger();
    const id = uniqueSourceId(
      slugifySourceId(input.filename, 'plc-archive'),
      new Set(file.sources.map((s) => s.id)),
    );
    const entry: SourceEntry = {
      id,
      kind: 'plc-archive',
      name: input.filename,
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
        filename: input.filename,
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
      const parsed = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      if (parsed['schemaVersion'] !== 1 || parsed['fingerprint'] !== intake.fingerprint) {
        throw intakeError(
          422,
          'INTAKE-E016',
          `snapshot viewer của '${id}' không khớp sổ (schemaVersion/fingerprint) — upload lại archive`,
        );
      }
      snapshot = parsed as unknown as IntakeViewerSnapshot;
    } catch (err) {
      if (err instanceof IntakeServiceError) throw err;
      throw intakeError(422, 'INTAKE-E016', `snapshot viewer của '${id}' không parse được JSON`);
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
      serialize: serializeTags,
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
    const newTags = [...ctx.existing, ...addTags];
    const safety = safetyNetCheck(newTags, ctx.tagsFile);
    if (hasErrors(safety)) throw new IntakeServiceError(422, safety);
    const newText = serializeTags(newTags);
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

  /** Xuất bảng tag CSV/XLSX (controller + program + add-on), có audit. */
  async exportTags(
    id: string,
    format: 'csv' | 'xlsx',
    actor: IntakeActor,
  ): Promise<{ filename: string; mime: string; bytes: Buffer }> {
    const { entry, snapshot } = await this.get(id);
    const rows = tagRows(snapshot);
    const base = entry.name.replace(/\.[^.]+$/, '');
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
  const esc = (cell: string): string =>
    /[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return `${rows.map((r) => r.map(esc).join(',')).join('\r\n')}\r\n`;
}
