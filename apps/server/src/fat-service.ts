// FatService — @vcs/server (M6 §9.8/§9.10, P6.3.7 Q1–Q3=A
// docs/plans/P6.3.7.md): procedure CRUD FileService etag + validate
// treo chặn lưu, import Excel staging preview→commit (tệp gốc vào sổ
// nguồn fat-procedure), phiên snapshot bất biến + baseline khóa/cây
// sạch mới ready + dirty chặn ghi kết quả, kết quả chỉ-thêm supersedes
// (auto từ run đúng baseline, measure hệ thống kết luận, Fail bắt
// buộc punch cùng giao dịch), evidence artifact, deviation duyệt một
// lần, punch FSM/waiver/history, audit mọi thao tác ghi. Luật thuần ở
// @vcs/fat; vai ép ở routes + kiểm lại deviation/waiver ở lõi.

import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import {
  DEFAULT_PUNCH_CONFIG,
  FAT_STATEMENT,
  FAT_STATEMENT_VERSION,
  autoStatusFromRunTest,
  checkSignLite,
  checkWitnessConfirm,
  checkWitnessWithdraw,
  currentSignatures,
  currentWitnessConfirmations,
  fatContentHash,
  selectDeltaSteps,
  sessionGateDetail,
  witnessCoverage,
  canTransitionPunch,
  checkExecuteStep,
  canTransitionSession,
  checkDeviationDecision,
  checkResultWrite,
  concludeLoopPoints,
  checkWaiver,
  evaluateGateRule,
  expandProcedure,
  fatDiag,
  generateLoopcheck,
  loopDiag,
  loopPointsFor,
  parseLoopcheckConfig,
  resolveLoopTolerance,
  fatProcedureSchema,
  parseGateRule,
  parseProcedure,
  parsePunchConfig,
  procedureHash,
  serializeProcedure,
  sessionGate,
  validateProcedure,
  waiverExpired,
  type ExpandedProcedure,
  type ExpandedStep,
  type FatContextIndex,
  type FatProcedure,
  type LoopcheckConfig,
  type LoopData,
  type LoopEquipmentInput,
  type LoopTagInput,
  type PunchConfig,
  type PunchStatus,
  type ResultStatus,
  type SessionState,
} from '@vcs/fat';
import type {
  Diagnostic,
  FatCaptureBody,
  FatCaptureDto,
  FatDashboardDto,
  FatExecuteBody,
  FatDeltaBody,
  FatDeltaDto,
  FatExecuteDto,
  FatGateDto,
  FatRetestBody,
  FatRetestDto,
  FatSignBody,
  FatSignDto,
  FatSignatureDto,
  FatWitnessConfirmationDto,
  FatWitnessConfirmBody,
  FatWitnessWithdrawBody,
  FatDeviationDto,
  FatEvidenceInput,
  FatEvidenceRef,
  FatImportPreviewBody,
  FatImportPreviewDto,
  FatProcedureDetailDto,
  FatProcedureDto,
  FatPunchCreateBody,
  FatPunchDto,
  FatPunchTransitionBody,
  FatResultDto,
  FatResultWriteBody,
  FatSessionCreateBody,
  FatSessionDetailDto,
  FatSessionDto,
  LoopGenerateBody,
  LoopGeneratePreviewDto,
  LoopImportPreviewBody,
  LoopImportPreviewDto,
  LoopBulkWriteBody,
  LoopBulkWriteDto,
  LoopResultWriteBody,
  Role,
} from '@vcs/schemas';
import {
  equipmentFileSchema,
  isProjectRelativePath,
  parseYamlWithSchema,
  projectSchema,
  tagsFileSchema,
  TAGS_SHAPE,
} from '@vcs/schemas';
import {
  newRecordId,
  type ArtifactStore,
  type FatDeviationRecord,
  type FatResultRecord,
  type FatSessionRecord,
  type FatWitnessConfirmationRecord,
  type PunchItemRecord,
  type SignatureRecord,
  type StoreRepo,
} from '@vcs/store';
import type { BaselineService } from './baseline-service.js';
import { FileServiceError, type FileService } from './files.js';
import type { SourceService } from './source-service.js';
import type { VerifyService } from './verify-service.js';

export class FatServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    super(diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
    this.name = 'FatServiceError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
  get diagnostic(): Diagnostic {
    return this.diagnostics[0] as Diagnostic;
  }
}

export interface FatActor {
  actor: string;
  role: Role;
}

export interface FatPublish {
  (topic: string, type: string, data: unknown): void;
}

/** Run engine chính thức (RunStoreService.executeRun) — interface cấu
 * trúc để FatService không vòng import; selection đúng test bước con,
 * baselineId là baseline của phiên (P6.3.8 Q1=A). */
export interface FatRunExecutor {
  executeRun(
    input: {
      testIds: string[];
      actor: string;
      role: Role;
      baselineId?: string;
      selectionExtra?: Record<string, unknown>;
    },
    hooks: {
      signal?: AbortSignal;
      runId?: string;
      onProgress?: (done: number, total: number, lastId: string, lastStatus: string) => void;
    },
  ): Promise<{
    run: { id: string; status: string; baselineId?: string | undefined };
    results: {
      summary: unknown;
      tests: ReadonlyArray<{
        id: string;
        status: string;
        expectations: readonly unknown[];
        trace: { events: readonly unknown[]; truncated?: boolean };
      }>;
    };
  }>;
}

/** JobService.submit (lane sim) — interface cấu trúc như trên. */
export interface FatJobSubmitter {
  submit(input: {
    kind: string;
    lane: 'sim';
    params?: unknown;
    actor?: string;
    role?: Role;
    handler: (ctx: {
      signal: AbortSignal;
      progress: (pct: number, message?: string) => void;
      log: (line: string) => void;
    }) => Promise<{ result?: unknown } | undefined>;
  }): { id: string; state: string };
}

const PROCEDURES_DIR = 'fat/procedures';
const PUNCH_CONFIG_PATH = 'fat/punch.yaml';
const LOOPCHECK_CONFIG_PATH = 'fat/loopcheck.yaml';
const MAX_EVIDENCE_BYTES = 20 * 1024 * 1024;
const MAX_IMPORT_BYTES = 50 * 1024 * 1024;
const EVIDENCE_MIMES = new Set([
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf',
  'text/plain', 'text/csv', 'application/json',
]);

function fail(status: number, code: string, message: string, file?: string): never {
  throw new FatServiceError(status, [fatDiag(code, message, file)]);
}

/** Magic bytes cho mime nhị phân; text/csv/json không kiểm nội dung. */
function evidenceMagicOk(mime: string, bytes: Buffer): boolean {
  switch (mime) {
    case 'image/png':
      return bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    case 'image/jpeg':
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/gif':
      return bytes.subarray(0, 4).toString('latin1') === 'GIF8';
    case 'image/webp':
      return bytes.length >= 12
        && bytes.subarray(0, 4).toString('latin1') === 'RIFF'
        && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
    case 'application/pdf':
      return bytes.subarray(0, 4).toString('latin1') === '%PDF';
    default:
      return true;
  }
}

interface ImportStaging {
  procedure: FatProcedure;
  yaml: string;
  sourceId: string;
  diagnostics: Diagnostic[];
  createdAt: number;
}

export class FatService {
  readonly dir: string;
  readonly #repo: StoreRepo;
  readonly #artifacts: ArtifactStore;
  readonly #files: FileService;
  readonly #baseline: BaselineService;
  readonly #verify: VerifyService;
  readonly #sources: SourceService;
  readonly #runStore: FatRunExecutor | undefined;
  readonly #jobs: FatJobSubmitter | undefined;
  readonly #publish: FatPublish | undefined;
  readonly #now: () => Date;
  readonly #staging = new Map<string, ImportStaging>();
  readonly #loopStaging = new Map<string, ImportStaging & { sourceId?: string }>();

  constructor(
    dir: string,
    deps: {
      repo: StoreRepo;
      artifacts: ArtifactStore;
      files: FileService;
      baseline: BaselineService;
      verify: VerifyService;
      sources: SourceService;
      runStore?: FatRunExecutor;
      jobs?: FatJobSubmitter;
      publish?: FatPublish;
      now?: () => Date;
    },
  ) {
    this.dir = dir;
    this.#repo = deps.repo;
    this.#artifacts = deps.artifacts;
    this.#files = deps.files;
    this.#baseline = deps.baseline;
    this.#verify = deps.verify;
    this.#sources = deps.sources;
    this.#runStore = deps.runStore;
    this.#jobs = deps.jobs;
    this.#publish = deps.publish;
    this.#now = deps.now ?? (() => new Date());
  }

  #iso(): string {
    return this.#now().toISOString();
  }

  #audit(actor: FatActor, action: string, entity: string, detail?: unknown): void {
    this.#repo.appendAudit({
      actor: actor.actor, role: actor.role, action, entity,
      ...(detail !== undefined ? { detail } : {}),
    });
  }

  #index(): FatContextIndex {
    const idx = this.#verify.fatIndex();
    return {
      testIds: idx.testIds,
      sets: idx.sets,
      testTags: idx.testTags,
      requirementIds: idx.requirementIds,
    };
  }

  #validate(proc: FatProcedure, file?: string, index?: FatContextIndex): Diagnostic[] {
    return validateProcedure(proc, index ?? this.#index(), {
      ...(file !== undefined ? { file } : {}),
      gateRuleOk: (rule) => parseGateRule(rule) !== undefined,
    });
  }

  // --- Procedure ---------------------------------------------------------------

  #procedureFiles(): string[] {
    const abs = join(this.dir, 'fat', 'procedures');
    if (!existsSync(abs)) return [];
    return readdirSync(abs)
      .filter((n) => /\.ya?ml$/i.test(n))
      .sort()
      .map((n) => `${PROCEDURES_DIR}/${n}`);
  }

  #readProcedureFile(path: string, index?: FatContextIndex): {
    text: string;
    etag: string;
    procedure?: FatProcedure;
    diagnostics: Diagnostic[];
  } {
    const read = this.#files.read(path);
    const text = read.content ?? '';
    const parsed = parseProcedure(text, path);
    const diagnostics = [...parsed.diagnostics];
    if (parsed.procedure !== undefined) {
      diagnostics.push(...this.#validate(parsed.procedure, path, index));
      const fileId = path.split('/').pop()?.replace(/\.ya?ml$/i, '');
      if (fileId !== parsed.procedure.id) {
        diagnostics.push(
          fatDiag('FAT-E001', `id procedure '${parsed.procedure.id}' không khớp tên file '${path}'`, path),
        );
      }
    }
    return {
      text,
      etag: read.etag,
      ...(parsed.procedure !== undefined ? { procedure: parsed.procedure } : {}),
      diagnostics,
    };
  }

  #toProcedureDto(path: string, index?: FatContextIndex): FatProcedureDto {
    let read: {
      text: string; etag: string; procedure?: FatProcedure; diagnostics: Diagnostic[];
    };
    try {
      read = this.#readProcedureFile(path, index);
    } catch (err) {
      // File hỏng/quá lớn/symlink thoát gốc: hiện diagnostic ở hàng đó,
      // không làm sập list/Problems toàn dự án (gate P6.3.7).
      const fileId = path.split('/').pop()?.replace(/\.ya?ml$/i, '') ?? path;
      return {
        id: fileId, kind: 'fat', version: 0, title: fileId, path,
        etag: '', hash: '', sectionCount: 0, stepCount: 0,
        diagnostics: [fatDiag('FAT-E001',
          `không đọc được procedure ${path}: ${err instanceof Error ? err.message : String(err)}`, path)],
      };
    }
    const { etag, procedure, diagnostics } = read;
    const fileId = path.split('/').pop()?.replace(/\.ya?ml$/i, '') ?? path;
    return {
      id: procedure?.id ?? fileId,
      kind: procedure?.kind ?? 'fat',
      version: procedure?.version ?? 0,
      title: procedure?.title ?? fileId,
      path,
      etag,
      hash: etag,
      sectionCount: procedure?.sections.length ?? 0,
      stepCount: procedure?.sections.reduce((n, s) => n + s.steps.length, 0) ?? 0,
      diagnostics,
    };
  }

  listProcedures(): FatProcedureDto[] {
    const files = this.#procedureFiles();
    if (files.length === 0) return [];
    const index = this.#index();
    return files.map((p) => this.#toProcedureDto(p, index));
  }

  getProcedure(id: string): FatProcedureDetailDto {
    const path = `${PROCEDURES_DIR}/${id}.yaml`;
    let read: { text: string; etag: string; procedure?: FatProcedure; diagnostics: Diagnostic[] };
    try {
      read = this.#readProcedureFile(path);
    } catch (err) {
      if (err instanceof FileServiceError && err.status === 404) {
        fail(404, 'FAT-E007', `procedure '${id}' không tìm thấy tại ${path}`, path);
      }
      if (err instanceof FileServiceError) {
        fail(err.status, 'FAT-E007', err.diagnostic.message, path);
      }
      throw err;
    }
    const dto = this.#toProcedureDto(path);
    return { ...dto, procedure: read.procedure ?? null, text: read.text };
  }

  /** Validate không ghi (builder trực tiếp). */
  validateProcedureInput(input: unknown): { procedure?: FatProcedure; diagnostics: Diagnostic[] } {
    const parsed = fatProcedureSchema.safeParse(input);
    if (!parsed.success) {
      return {
        diagnostics: parsed.error.issues.map((i) =>
          fatDiag('FAT-E001', `procedure ${i.path.join('.') || '(gốc)'}: ${i.message}`),
        ),
      };
    }
    return { procedure: parsed.data, diagnostics: this.#validate(parsed.data) };
  }

  saveProcedure(
    input: unknown,
    etag: string | null | undefined,
    actor: FatActor,
  ): FatProcedureDetailDto {
    const { procedure, diagnostics } = this.validateProcedureInput(input);
    if (procedure === undefined || diagnostics.some((d) => d.severity === 'error')) {
      throw new FatServiceError(422, diagnostics);
    }
    const path = `${PROCEDURES_DIR}/${procedure.id}.yaml`;
    const existing = existsSync(join(this.dir, ...path.split('/')))
      ? this.#readProcedureFile(path)
      : undefined;
    if (existing?.procedure !== undefined) {
      const sameContent =
        serializeProcedure({ ...procedure, version: existing.procedure.version }) ===
        serializeProcedure(existing.procedure);
      if (!sameContent && procedure.version < existing.procedure.version) {
        fail(
          422, 'FAT-E007',
          `version ${String(procedure.version)} nhỏ hơn version hiện tại ${String(existing.procedure.version)} của ${procedure.id} — tăng version khi nội dung đổi`,
          path,
        );
      }
      if (!sameContent && procedure.version === existing.procedure.version) {
        fail(
          422, 'FAT-E007',
          `nội dung ${procedure.id} đã đổi nhưng version vẫn ${String(procedure.version)} — tăng version lên ${String(existing.procedure.version + 1)}`,
          path,
        );
      }
    }
    const text = serializeProcedure(procedure);
    try {
      this.#files.write(path, Buffer.from(text, 'utf8'), etag ?? undefined);
    } catch (err) {
      if (err instanceof FileServiceError) {
        fail(err.status, 'FAT-E007', err.diagnostic.message, path);
      }
      throw err;
    }
    this.#audit(actor, 'fat.procedure.saved', path, {
      id: procedure.id, version: procedure.version, hash: procedureHash(text),
    });
    return this.getProcedure(procedure.id);
  }

  deleteProcedure(id: string, etag: string | undefined, actor: FatActor): void {
    const path = `${PROCEDURES_DIR}/${id}.yaml`;
    const inUse = this.#repo.listFatSessions().some((s) => s.procedureId === id);
    if (inUse) {
      fail(409, 'FAT-E007', `procedure '${id}' đã có phiên FAT — không xóa định nghĩa đã dùng làm bằng chứng`, path);
    }
    try {
      this.#files.delete(path, etag);
    } catch (err) {
      if (err instanceof FileServiceError) fail(err.status, 'FAT-E007', err.diagnostic.message, path);
      throw err;
    }
    this.#audit(actor, 'fat.procedure.deleted', path, { id });
  }

  punchConfig(): { config: PunchConfig; diagnostics: Diagnostic[] } {
    let text: string;
    try {
      text = this.#files.read(PUNCH_CONFIG_PATH).content ?? '';
    } catch (err) {
      if (err instanceof FileServiceError && err.status === 404) {
        return { config: DEFAULT_PUNCH_CONFIG, diagnostics: [] };
      }
      // Symlink thoát gốc/quá lớn: chặn ồn ào, không lặng lẽ về mặc định.
      throw new FatServiceError(422, [fatDiag('PUN-E001',
        `không đọc được ${PUNCH_CONFIG_PATH}: ${err instanceof Error ? err.message : String(err)}`,
        PUNCH_CONFIG_PATH)]);
    }
    const parsed = parsePunchConfig(text, PUNCH_CONFIG_PATH);
    if (parsed.config === undefined) {
      throw new FatServiceError(422, parsed.diagnostics);
    }
    return { config: parsed.config, diagnostics: [] };
  }

  diagnostics(): Diagnostic[] {
    const out: Diagnostic[] = [];
    for (const dto of this.listProcedures()) out.push(...dto.diagnostics);
    try {
      this.punchConfig();
    } catch (err) {
      if (err instanceof FatServiceError) out.push(...err.diagnostics);
      else throw err;
    }
    try {
      this.loopcheckConfig();
    } catch (err) {
      if (err instanceof FatServiceError) out.push(...err.diagnostics);
      else throw err;
    }
    return out;
  }

  // --- Import Excel staging ------------------------------------------------------

  async importPreview(body: FatImportPreviewBody, actor: FatActor): Promise<FatImportPreviewDto> {
    const bytes = Buffer.from(body.contentBase64, 'base64');
    if (bytes.length === 0 || bytes.length > MAX_IMPORT_BYTES) {
      fail(413, 'FAT-E006', `file import '${body.filename}' ${String(bytes.length)} byte — cần 1..50MB`);
    }
    if (/[\\/]/.test(body.filename) || body.filename.includes('\0')) {
      throw new FatServiceError(400, [loopDiag('LOOP-E005', `tên file import '${body.filename}' chứa đường dẫn — chỉ nhận tên tệp .xlsx`)]);
    }
    if (!/\.xlsx$/i.test(body.filename)) {
      fail(400, 'FAT-E006', `import procedure chỉ nhận .xlsx, nhận '${body.filename}'`);
    }
    // Tệp gốc vào sổ nguồn trước (staging): preview hỏng vẫn còn vết nguồn.
    const source = this.#sources.add({
      kind: 'fat-procedure',
      name: body.title,
      filename: body.filename,
      bytes,
      note: 'Import procedure FAT (P6.3.7) — mẫu tổng hợp khi X-009 chưa có mẫu thật',
    });
    for (const [t, st] of this.#staging) {
      if (this.#now().getTime() - st.createdAt > 60 * 60 * 1000) this.#staging.delete(t);
    }
    const { procedure, diagnostics, headers, rowCount } = await this.#parseExcelProcedure(body, bytes);
    const yaml = procedure !== undefined ? serializeProcedure(procedure) : '';
    const token = randomUUID();
    if (procedure !== undefined) {
      this.#staging.set(token, {
        procedure, yaml, sourceId: source.id, diagnostics, createdAt: this.#now().getTime(),
      });
    }
    this.#audit(actor, 'fat.procedure.import_preview', source.id, {
      procedureId: body.procedureId, diagnostics: diagnostics.map((d) => d.code),
    });
    return {
      token,
      sourceId: source.id,
      procedure: procedure ?? null,
      yaml,
      diagnostics,
      rowCount,
      headers,
    };
  }

  async #parseExcelProcedure(
    body: FatImportPreviewBody,
    bytes: Buffer,
  ): Promise<{
    procedure?: FatProcedure;
    diagnostics: Diagnostic[];
    headers: string[];
    rowCount: number;
  }> {
    const diagnostics: Diagnostic[] = [];
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer);
    } catch (err) {
      return {
        diagnostics: [fatDiag('FAT-E006', `không đọc được XLSX: ${err instanceof Error ? err.message : String(err)}`)],
        headers: [], rowCount: 0,
      };
    }
    const sheet =
      body.mapping.sheet !== undefined ? wb.getWorksheet(body.mapping.sheet) : wb.worksheets[0];
    if (sheet === undefined) {
      return {
        diagnostics: [fatDiag('FAT-E006', `sheet '${body.mapping.sheet ?? ''}' không tồn tại trong file`)],
        headers: [], rowCount: 0,
      };
    }
    const headerRow = body.mapping.headerRow ?? 1;
    const cellText = (value: unknown): string => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'object') {
        const v = value as Record<string, unknown>;
        if (typeof v['result'] !== 'undefined') return cellText(v['result']);
        if (Array.isArray(v['richText'])) {
          return (v['richText'] as Array<Record<string, unknown>>)
            .map((r) => (typeof r['text'] === 'string' ? r['text'] : '')).join('');
        }
        if (value instanceof Date) return value.toISOString().slice(0, 10);
        return '';
      }
      return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value).trim()
        : '';
    };
    const headers: string[] = [];
    sheet.getRow(headerRow).eachCell({ includeEmpty: true }, (cell, col) => {
      headers[col - 1] = cellText(cell.value);
    });
    const colOf = (name: string): number | undefined => {
      const byHeader = headers.findIndex((h) => h === name);
      if (byHeader >= 0) return byHeader + 1;
      if (/^[A-Za-z]{1,2}$/.test(name)) {
        let n = 0;
        for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
        return n;
      }
      return undefined;
    };
    const cols: Record<string, number | undefined> = {};
    const colOwner = new Map<number, string>();
    for (const [field, name] of Object.entries(body.mapping.columns)) {
      if (name === undefined) continue;
      if (headers.filter((h) => h === name).length > 1) {
        diagnostics.push(loopDiag('LOOP-E005', `mapping cột '${field}' → header '${name}' trùng nhiều cột trong sheet — đổi tên header cho duy nhất`));
        continue;
      }
      cols[field] = colOf(name);
      const col = cols[field];
      if (col !== undefined) {
        const owner = colOwner.get(col);
        if (owner !== undefined) {
          diagnostics.push(loopDiag('LOOP-E005', `mapping cột '${field}' và '${owner}' cùng trỏ cột ${String(col)} — mỗi trường một cột riêng`));
        } else {
          colOwner.set(col, field);
        }
      }
      if (cols[field] === undefined) {
        diagnostics.push(fatDiag('FAT-E006', `mapping cột '${field}' → '${name}' không khớp header nào (${headers.filter(Boolean).join(', ')})`));
      }
    }
    if (diagnostics.length > 0) return { diagnostics, headers, rowCount: 0 };

    const sections = new Map<string, { id: string; title: string; steps: FatProcedure['sections'][number]['steps'] }>();
    const seenSteps = new Set<string>();
    let rowCount = 0;
    for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const get = (field: string): string => {
        const col = cols[field];
        return col === undefined ? '' : cellText(row.getCell(col).value);
      };
      const stepId = get('stepId');
      const title = get('title');
      if (stepId === '' && title === '') continue;
      rowCount++;
      if (stepId === '' || title === '') {
        diagnostics.push(fatDiag('FAT-E006', `dòng ${String(r)}: thiếu số mục hoặc tiêu đề (stepId='${stepId}', title='${title}')`));
        continue;
      }
      if (seenSteps.has(stepId)) {
        diagnostics.push(fatDiag('FAT-E006', `dòng ${String(r)}: trùng số mục '${stepId}'`));
        continue;
      }
      seenSteps.add(stepId);
      const sectionTitle = get('section');
      const sectionId = sectionTitle !== '' ? sectionTitle : (stepId.split('.')[0] ?? '1');
      let section = sections.get(sectionId);
      if (section === undefined) {
        section = { id: sectionId.replace(/\s+/g, '-'), title: sectionTitle !== '' ? sectionTitle : `Mục ${sectionId}`, steps: [] };
        sections.set(sectionId, section);
      }
      const kindRaw = get('kind').toLowerCase();
      const kind = (['manual', 'measure', 'auto', 'note', 'gate'] as const).includes(
        kindRaw as 'manual',
      )
        ? (kindRaw as 'manual' | 'measure' | 'auto' | 'note' | 'gate')
        : 'manual';
      if (kindRaw !== '' && kind === 'manual' && kindRaw !== 'manual') {
        diagnostics.push(fatDiag('FAT-E006', `dòng ${String(r)}: loại bước '${kindRaw}' không thuộc manual|measure|auto|note|gate`));
        continue;
      }
      const requirement = get('requirement')
        .split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      const base = {
        id: stepId,
        title,
        ...(get('instruction') !== '' ? { instruction: get('instruction') } : {}),
        ...(get('acceptance') !== '' ? { acceptance: get('acceptance') } : {}),
        ...(requirement.length > 0 ? { requirement } : {}),
      };
      if (kind === 'measure' || kind === 'auto' || kind === 'gate') {
        diagnostics.push(
          fatDiag('FAT-E006', `dòng ${String(r)}: bước ${kind} cần khai bổ sung (measure min/max/unit, auto test/set, gate rule) trong builder sau import — import Excel chỉ tạo manual/note`),
        );
        continue;
      }
      section.steps.push({ ...base, kind });
    }
    if (sections.size === 0) {
      diagnostics.push(fatDiag('FAT-E006', 'không có dòng bước hợp lệ nào trong sheet'));
    }
    if (diagnostics.some((d) => d.severity === 'error')) {
      return { diagnostics, headers, rowCount };
    }
    const procedure: FatProcedure = {
      kind: body.kind ?? 'fat',
      id: body.procedureId,
      version: body.version ?? 1,
      title: body.title,
      sections: [...sections.values()],
    };
    const validation = this.#validate(procedure);
    return {
      ...(validation.some((d) => d.severity === 'error') ? {} : { procedure }),
      diagnostics: [...diagnostics, ...validation],
      headers,
      rowCount,
    };
  }

  importCommit(token: string, etag: string | null | undefined, actor: FatActor): FatProcedureDetailDto {
    const staging = this.#staging.get(token);
    if (staging !== undefined && this.#now().getTime() - staging.createdAt > 60 * 60 * 1000) {
      this.#staging.delete(token);
      fail(409, 'FAT-E006', 'token import đã hết hạn (1 giờ) — preview lại rồi commit');
    }
    if (staging === undefined) {
      fail(409, 'FAT-E006', 'token import không còn hiệu lực — preview lại rồi commit');
    }
    const saved = this.saveProcedure(staging.procedure, etag, actor);
    this.#staging.delete(token);
    this.#audit(actor, 'fat.procedure.import_committed', staging.sourceId, {
      procedureId: staging.procedure.id, version: staging.procedure.version,
    });
    return saved;
  }

  // --- Loop-check/SAT sinh + import (P6.3.10 Q1/Q3=A) ---------------------------

  /** Cấu hình dung sai fat/loopcheck.yaml; vắng = mặc định 1% span. */
  loopcheckConfig(): { config?: LoopcheckConfig; diagnostics: Diagnostic[] } {
    let text: string;
    try {
      text = this.#files.read(LOOPCHECK_CONFIG_PATH).content ?? '';
    } catch (err) {
      if (err instanceof FileServiceError && err.status === 404) {
        return { diagnostics: [] };
      }
      throw new FatServiceError(422, [loopDiag(
        'LOOP-E006',
        `không đọc được ${LOOPCHECK_CONFIG_PATH}: ${err instanceof Error ? err.message : String(err)}`,
        LOOPCHECK_CONFIG_PATH,
      )]);
    }
    const parsed = parseLoopcheckConfig(text, LOOPCHECK_CONFIG_PATH);
    if (parsed.config === undefined) {
      throw new FatServiceError(422, parsed.diagnostics);
    }
    return { config: parsed.config, diagnostics: [] };
  }

  #assertLoopEngineer(actor: FatActor, action: string): void {
    if (actor.role !== 'engineer') {
      throw new FatServiceError(403, [loopDiag(
        'LOOP-E007',
        `vai ${actor.role} không ${action} loopcheck được — chỉ engineer (witness xem/xác nhận/tạo punch, instructor xem, trainee 403)`,
      )]);
    }
  }

  /** Tag + equipment đầu vào sinh checklist từ file định nghĩa dự án. */
  #loopInputs(): {
    tags: LoopTagInput[];
    equipment: LoopEquipmentInput[];
    diagnostics: Diagnostic[];
  } {
    const diagnostics: Diagnostic[] = [];
    let tagsRel = 'tags/tags.yaml';
    let plantRel = 'plant/equipment.yaml';
    try {
      const projectText = this.#files.read('vcs.project.yaml').content ?? '';
      const parsed = parseYamlWithSchema('vcs.project.yaml', projectText, projectSchema);
      if (parsed.value !== undefined) {
        tagsRel = parsed.value.files.tags;
        plantRel = parsed.value.files.plant;
      }
    } catch {
      // Thiếu vcs.project.yaml: đường mặc định, lỗi thật lộ ở tags/plant.
    }
    const readRel = (rel: string): string | undefined => {
      if (!isProjectRelativePath(rel)) {
        diagnostics.push(loopDiag('LOOP-E002', `đường dẫn định nghĩa '${rel}' không hợp lệ trong dự án`, rel));
        return undefined;
      }
      try {
        return this.#files.read(rel).content ?? '';
      } catch (err) {
        diagnostics.push(loopDiag(
          'LOOP-E002',
          `không đọc được ${rel}: ${err instanceof Error ? err.message : String(err)}`,
          rel,
        ));
        return undefined;
      }
    };
    const tags: LoopTagInput[] = [];
    const tagsText = readRel(tagsRel);
    if (tagsText !== undefined) {
      const parsed = parseYamlWithSchema(tagsRel, tagsText, tagsFileSchema, { shape: TAGS_SHAPE });
      diagnostics.push(...parsed.diagnostics);
      for (const tag of parsed.value?.tags ?? []) {
        tags.push({
          name: tag.name,
          controller: tag.controller,
          address: tag.address,
          ...(tag.description !== undefined ? { description: tag.description } : {}),
          ...(tag.equipment !== undefined ? { equipment: tag.equipment } : {}),
          ...(tag.role !== undefined ? { role: tag.role } : {}),
          ...(tag.signal !== undefined
            ? {
                signal: {
                  kind: tag.signal.kind,
                  ...(tag.signal.scaling !== undefined ? { scaling: tag.signal.scaling } : {}),
                  ...(tag.signal.polarity !== undefined ? { polarity: tag.signal.polarity } : {}),
                },
              }
            : {}),
        });
      }
    }
    const equipment: LoopEquipmentInput[] = [];
    const plantText = readRel(plantRel);
    if (plantText !== undefined) {
      const parsed = parseYamlWithSchema(plantRel, plantText, equipmentFileSchema);
      diagnostics.push(...parsed.diagnostics);
      for (const inst of parsed.value ?? []) {
        equipment.push({
          id: inst.id,
          model: inst.model,
          ...(inst.controller !== undefined ? { controller: inst.controller } : {}),
          ...(inst.signals !== undefined ? { signals: inst.signals } : {}),
        });
      }
    }
    return { tags, equipment, diagnostics };
  }

  #pruneLoopStaging(): void {
    for (const [t, st] of this.#loopStaging) {
      if (this.#now().getTime() - st.createdAt > 60 * 60 * 1000) this.#loopStaging.delete(t);
    }
  }

  /** Preview sinh checklist: không ghi file; commit mới ghi procedure. */
  loopGeneratePreview(body: LoopGenerateBody, actor: FatActor): LoopGeneratePreviewDto {
    this.#assertLoopEngineer(actor, 'sinh');
    this.#pruneLoopStaging();
    const { config } = this.loopcheckConfig();
    const inputs = this.#loopInputs();
    const diagnostics: Diagnostic[] = [...inputs.diagnostics];
    let procedure: FatProcedure | undefined;
    let generated = 0;
    let unbound = 0;
    let skipped: Array<{ tag: string; reason: string }> = [];
    if (!diagnostics.some((d) => d.severity === 'error')) {
      const result = generateLoopcheck({
        id: body.procedureId,
        title: body.title,
        version: body.version ?? 1,
        kind: body.kind ?? 'loopcheck',
        tags: inputs.tags,
        equipment: inputs.equipment,
        ...(config !== undefined ? { config } : {}),
        ...(body.witnessRequired !== undefined ? { witnessRequired: body.witnessRequired } : {}),
        ...(body.evidenceRequired !== undefined ? { evidenceRequired: body.evidenceRequired } : {}),
      });
      diagnostics.push(...result.diagnostics);
      generated = result.generated;
      unbound = result.unbound;
      skipped = result.skipped;
      if (result.procedure !== undefined) {
        const validation = this.#validate(result.procedure);
        diagnostics.push(...validation);
        if (!validation.some((d) => d.severity === 'error')) procedure = result.procedure;
      }
    }
    const yaml = procedure !== undefined ? serializeProcedure(procedure) : '';
    const token = randomUUID();
    if (procedure !== undefined) {
      this.#loopStaging.set(token, {
        procedure, yaml, sourceId: '', diagnostics, createdAt: this.#now().getTime(),
      });
    }
    this.#audit(actor, 'fat.loopcheck.generate_preview', body.procedureId, {
      kind: body.kind ?? 'loopcheck', generated, unbound,
      diagnostics: diagnostics.map((d) => d.code),
    });
    return {
      token,
      procedure: procedure ?? null,
      yaml,
      diagnostics,
      generated,
      unbound,
      skipped,
    };
  }

  #loopStagingCommit(
    token: string,
    etag: string | null | undefined,
    actor: FatActor,
    action: string,
  ): FatProcedureDetailDto {
    this.#assertLoopEngineer(actor, 'ghi');
    const staging = this.#loopStaging.get(token);
    if (staging !== undefined && this.#now().getTime() - staging.createdAt > 60 * 60 * 1000) {
      this.#loopStaging.delete(token);
      throw new FatServiceError(409, [loopDiag('LOOP-E002', 'token loopcheck đã hết hạn (1 giờ) — preview lại rồi commit')]);
    }
    if (staging === undefined) {
      throw new FatServiceError(409, [loopDiag('LOOP-E002', 'token loopcheck không còn hiệu lực — preview lại rồi commit')]);
    }
    const saved = this.saveProcedure(staging.procedure, etag, actor);
    this.#loopStaging.delete(token);
    this.#audit(actor, action, staging.sourceId !== '' ? staging.sourceId : staging.procedure.id, {
      procedureId: staging.procedure.id, version: staging.procedure.version,
    });
    return saved;
  }

  loopGenerateCommit(
    token: string,
    etag: string | null | undefined,
    actor: FatActor,
  ): FatProcedureDetailDto {
    return this.#loopStagingCommit(token, etag, actor, 'fat.loopcheck.generate_committed');
  }

  loopImportCommit(
    token: string,
    etag: string | null | undefined,
    actor: FatActor,
  ): FatProcedureDetailDto {
    return this.#loopStagingCommit(token, etag, actor, 'fat.loopcheck.import_committed');
  }

  /**
   * Import Excel bổ sung tủ/module/kênh/terminal/polarity/scaling cho
   * procedure loopcheck/sat đã sinh: staging preview lỗi từng dòng,
   * tệp gốc vào sổ nguồn trước preview, commit tăng version.
   */
  async loopImportPreview(
    body: LoopImportPreviewBody,
    actor: FatActor,
  ): Promise<LoopImportPreviewDto> {
    this.#assertLoopEngineer(actor, 'import');
    this.#pruneLoopStaging();
    const bytes = Buffer.from(body.contentBase64, 'base64');
    if (bytes.length === 0 || bytes.length > MAX_IMPORT_BYTES) {
      throw new FatServiceError(413, [loopDiag('LOOP-E005', `file import '${body.filename}' ${String(bytes.length)} byte — cần 1..50MB`)]);
    }
    if (!/\.xlsx$/i.test(body.filename)) {
      throw new FatServiceError(400, [loopDiag('LOOP-E005', `import loopcheck chỉ nhận .xlsx, nhận '${body.filename}'`)]);
    }
    const detail = this.getProcedure(body.procedureId);
    if (detail.procedure === null || (detail.kind !== 'loopcheck' && detail.kind !== 'sat')) {
      throw new FatServiceError(422, [loopDiag(
        'LOOP-E005',
        `procedure '${body.procedureId}' kind=${detail.kind} — import loopcheck chỉ bổ sung procedure loopcheck|sat đã sinh`,
      )]);
    }
    const source = this.#sources.add({
      kind: 'fat-procedure',
      name: `Loopcheck import ${body.procedureId}`,
      filename: body.filename,
      bytes,
      note: 'Import bổ sung tủ/module/kênh/terminal loopcheck (P6.3.10) — mẫu tổng hợp khi X-009 chưa có mẫu thật',
    });
    const { config } = this.loopcheckConfig();
    const equipmentById = new Map(this.#loopInputs().equipment.map((e) => [e.id, e]));
    const diagnostics: Diagnostic[] = [];
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer);
    } catch (err) {
      diagnostics.push(loopDiag('LOOP-E005', `không đọc được XLSX: ${err instanceof Error ? err.message : String(err)}`));
      return {
        token: randomUUID(), sourceId: source.id, procedure: null, yaml: '',
        diagnostics, rowCount: 0, headers: [], updatedTags: [],
      };
    }
    const sheet =
      body.mapping.sheet !== undefined ? wb.getWorksheet(body.mapping.sheet) : wb.worksheets[0];
    if (sheet === undefined) {
      diagnostics.push(loopDiag('LOOP-E005', `sheet '${body.mapping.sheet ?? ''}' không tồn tại trong file`));
      return {
        token: randomUUID(), sourceId: source.id, procedure: null, yaml: '',
        diagnostics, rowCount: 0, headers: [], updatedTags: [],
      };
    }
    const headerRow = body.mapping.headerRow ?? 1;
    const cellText = (value: unknown): string => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'object') {
        const v = value as Record<string, unknown>;
        if (typeof v['result'] !== 'undefined') return cellText(v['result']);
        if (Array.isArray(v['richText'])) {
          return (v['richText'] as Array<Record<string, unknown>>)
            .map((r) => (typeof r['text'] === 'string' ? r['text'] : '')).join('');
        }
        if (value instanceof Date) return value.toISOString().slice(0, 10);
        return '';
      }
      return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value).trim()
        : '';
    };
    const headers: string[] = [];
    sheet.getRow(headerRow).eachCell({ includeEmpty: true }, (cell, col) => {
      headers[col - 1] = cellText(cell.value);
    });
    const colOf = (name: string): number | undefined => {
      const byHeader = headers.findIndex((h) => h === name);
      if (byHeader >= 0) return byHeader + 1;
      if (/^[A-Za-z]{1,2}$/.test(name)) {
        let n = 0;
        for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
        return n;
      }
      return undefined;
    };
    const cols: Record<string, number | undefined> = {};
    for (const [field, name] of Object.entries(body.mapping.columns)) {
      if (name === undefined) continue;
      cols[field] = colOf(name);
      if (cols[field] === undefined) {
        diagnostics.push(loopDiag(
          'LOOP-E005',
          `mapping cột '${field}' → '${name}' không khớp header nào (${headers.filter(Boolean).join(', ')})`,
        ));
      }
    }
    if (diagnostics.length > 0) {
      return {
        token: randomUUID(), sourceId: source.id, procedure: null, yaml: '',
        diagnostics, rowCount: 0, headers, updatedTags: [],
      };
    }

    const procedure = structuredClone(detail.procedure) as FatProcedure;
    const stepByTag = new Map<string, { stepId: string; loop: LoopData }>();
    for (const section of procedure.sections) {
      for (const step of section.steps) {
        if (step.kind === 'loop') stepByTag.set(step.loop.tag, { stepId: step.id, loop: step.loop });
      }
    }
    const seenTags = new Set<string>();
    const updatedTags: string[] = [];
    let rowCount = 0;
    for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const get = (field: string): string => {
        const col = cols[field];
        return col === undefined ? '' : cellText(row.getCell(col).value);
      };
      const badCells = Object.entries(cols).filter(([, col]) => {
        if (col === undefined) return false;
        const v = row.getCell(col).value as Record<string, unknown> | null;
        return (
          typeof v === 'object' && v !== null &&
          (('formula' in v && v['result'] === undefined) || 'error' in v)
        );
      });
      if (badCells.length > 0) {
        rowCount++;
        diagnostics.push(loopDiag(
          'LOOP-E005',
          `dòng ${String(r)}: ô ${badCells.map(([f]) => f).join(', ')} là công thức chưa có giá trị cache/ô lỗi Excel — dán giá trị (paste values) rồi import lại, không bỏ dòng im lặng`,
        ));
        continue;
      }
      const tag = get('tag');
      if (tag === '') continue;
      rowCount++;
      const entry = stepByTag.get(tag);
      if (entry === undefined) {
        diagnostics.push(loopDiag('LOOP-E005', `dòng ${String(r)}: tag '${tag}' không có dòng loop trong procedure ${body.procedureId}`));
        continue;
      }
      if (seenTags.has(tag)) {
        diagnostics.push(loopDiag('LOOP-E005', `dòng ${String(r)}: trùng tag '${tag}' trong file import`));
        continue;
      }
      seenTags.add(tag);
      const loop = entry.loop;
      let rowOk = true;
      for (const field of ['cabinet', 'module', 'channel', 'terminal', 'equipment', 'description'] as const) {
        const value = get(field);
        if (value !== '') loop[field] = value;
      }
      const polarityRaw = get('polarity').toUpperCase();
      if (polarityRaw !== '') {
        if (polarityRaw !== 'NO' && polarityRaw !== 'NC') {
          diagnostics.push(loopDiag('LOOP-E005', `dòng ${String(r)} (${tag}): polarity '${polarityRaw}' không thuộc NO|NC`));
          rowOk = false;
        } else if (loop.signalKind !== 'DI' && loop.signalKind !== 'DO') {
          diagnostics.push(loopDiag('LOOP-E005', `dòng ${String(r)} (${tag}): polarity chỉ cho DI/DO, dòng là ${loop.signalKind}`));
          rowOk = false;
        } else {
          loop.polarity = polarityRaw;
          delete loop.polarityAssumed;
        }
      }
      const scalingFields = ['rawMin', 'rawMax', 'engMin', 'engMax'] as const;
      if (scalingFields.some((f) => get(f) !== '')) {
        const nums = scalingFields.map((f) => Number(get(f)));
        if (
          scalingFields.some((f) => get(f) === '') ||
          nums.some((n) => !Number.isFinite(n)) ||
          nums[0] === nums[1] || nums[2] === nums[3] ||
          !Number.isFinite((nums[1] as number) - (nums[0] as number)) ||
          !Number.isFinite((nums[3] as number) - (nums[2] as number))
        ) {
          diagnostics.push(loopDiag(
            'LOOP-E005',
            `dòng ${String(r)} (${tag}): scaling cần đủ rawMin/rawMax/engMin/engMax số hữu hạn, rawMin≠rawMax, engMin≠engMax`,
          ));
          rowOk = false;
        } else if (loop.signalKind !== 'AI' && loop.signalKind !== 'AO') {
          diagnostics.push(loopDiag('LOOP-E005', `dòng ${String(r)} (${tag}): scaling chỉ cho AI/AO, dòng là ${loop.signalKind}`));
          rowOk = false;
        } else {
          loop.scaling = {
            rawMin: nums[0] as number, rawMax: nums[1] as number,
            engMin: nums[2] as number, engMax: nums[3] as number,
            ...(get('unit') !== '' ? { unit: get('unit') } : {}),
          };
        }
      }
      if (scalingFields.every((f) => get(f) === '') && get('unit') !== '') {
        if (loop.scaling === undefined) {
          diagnostics.push(loopDiag('LOOP-E005', `dòng ${String(r)} (${tag}): unit '${get('unit')}' không kèm scaling và dòng chưa có scaling — bổ sung đủ rawMin/rawMax/engMin/engMax/unit`));
          rowOk = false;
        } else if (loop.signalKind !== 'AI' && loop.signalKind !== 'AO') {
          diagnostics.push(loopDiag('LOOP-E005', `dòng ${String(r)} (${tag}): unit chỉ cho AI/AO, dòng là ${loop.signalKind}`));
          rowOk = false;
        } else {
          loop.scaling = { ...loop.scaling, unit: get('unit') };
        }
      }
      if (!rowOk) continue;
      // Tính lại điểm kiểm/dung sai/cảnh báo sau bổ sung.
      const recomputed = loopPointsFor({
        signalKind: loop.signalKind,
        ...(loop.scaling !== undefined ? { scaling: loop.scaling } : {}),
        ...(loop.polarity !== undefined ? { polarity: loop.polarity } : {}),
      });
      loop.points = recomputed.points;
      if (recomputed.unbound) {
        loop.unbound = true;
        delete loop.tolerancePctSpan;
        delete loop.toleranceSource;
      } else delete loop.unbound;
      if ((loop.signalKind === 'AI' || loop.signalKind === 'AO') && !recomputed.unbound) {
        const tolerance = resolveLoopTolerance(config, {
          tag: loop.tag,
          stepId: entry.stepId,
          ...(loop.equipment !== undefined ? { equipment: loop.equipment } : {}),
          signalKind: loop.signalKind,
        });
        loop.tolerancePctSpan = tolerance.pctSpan;
        loop.toleranceSource = tolerance.source;
      }
      const warnings = new Set(loop.warnings ?? []);
      if (loop.cabinet !== undefined && loop.module !== undefined && loop.channel !== undefined && loop.terminal !== undefined) {
        warnings.delete('LOOP-W001');
      }
      if (!recomputed.unbound) warnings.delete('LOOP-W002');
      if (loop.polarity !== undefined) warnings.delete('LOOP-W003');
      const eq = loop.equipment !== undefined ? equipmentById.get(loop.equipment) : undefined;
      if (
        loop.equipment !== undefined && eq !== undefined &&
        (eq.controller === undefined || eq.controller === loop.controller)
      ) {
        warnings.delete('LOOP-W006');
      } else {
        warnings.add('LOOP-W006');
        if (loop.equipment !== undefined && eq === undefined) {
          diagnostics.push(loopDiag('LOOP-W006', `dòng ${String(r)} (${tag}): equipment '${loop.equipment}' không có trong plant/equipment.yaml — giữ cảnh báo, không xóa giả`));
        } else if (eq !== undefined && eq.controller !== undefined && eq.controller !== loop.controller) {
          diagnostics.push(loopDiag('LOOP-W006', `dòng ${String(r)} (${tag}): equipment '${loop.equipment ?? ''}' thuộc controller ${eq.controller} khác controller tag ${loop.controller}`));
        }
      }
      if (warnings.size > 0) loop.warnings = [...warnings].sort();
      else delete loop.warnings;
      updatedTags.push(tag);
    }
    if (rowCount === 0) {
      diagnostics.push(loopDiag('LOOP-E005', 'không có dòng tag nào trong sheet import loopcheck'));
    }
    let staged: FatProcedure | undefined;
    if (!diagnostics.some((d) => d.severity === 'error') && updatedTags.length > 0) {
      procedure.version += 1;
      const validation = this.#validate(procedure);
      diagnostics.push(...validation);
      if (!validation.some((d) => d.severity === 'error')) staged = procedure;
    }
    const yaml = staged !== undefined ? serializeProcedure(staged) : '';
    const token = randomUUID();
    if (staged !== undefined) {
      this.#loopStaging.set(token, {
        procedure: staged, yaml, sourceId: source.id, diagnostics,
        createdAt: this.#now().getTime(),
      });
    }
    this.#audit(actor, 'fat.loopcheck.import_preview', source.id, {
      procedureId: body.procedureId, rowCount, updatedTags,
      diagnostics: diagnostics.map((d) => d.code),
    });
    return {
      token,
      sourceId: source.id,
      procedure: staged ?? null,
      yaml,
      diagnostics,
      rowCount,
      headers,
      updatedTags,
    };
  }

  // --- Phiên ---------------------------------------------------------------------

  async createSession(body: FatSessionCreateBody, actor: FatActor): Promise<FatSessionDetailDto> {
    const detail = this.getProcedure(body.procedureId);
    if (detail.diagnostics.some((d) => d.severity === 'error') || detail.procedure === null) {
      throw new FatServiceError(422, detail.diagnostics);
    }
    const procedure = detail.procedure as FatProcedure;
    if (body.parentSessionId !== undefined && this.#repo.getFatSession(body.parentSessionId) === undefined) {
      fail(404, 'FAT-E009', `phiên cha '${body.parentSessionId}' không tìm thấy`);
    }
    // Tiền kiểm ready trước khi tạo: baseline dirty/thiếu không để lại
    // phiên draft mồ côi + artifact (gate P6.3.7).
    if (body.baselineId !== undefined) this.#assertReadyBaseline(body.baselineId);
    const expanded = expandProcedure(procedure, this.#index());
    const snapshotText = JSON.stringify(expanded, null, 2);
    const artifact = await this.#artifacts.put(snapshotText, {
      kind: 'fat-snapshot', mime: 'application/json',
      meta: { procedureId: procedure.id, version: procedure.version, hash: detail.hash },
    });
    const rec: FatSessionRecord = {
      id: newRecordId('fat'),
      procedureId: procedure.id,
      procedureVersion: String(procedure.version),
      kind: procedure.kind,
      state: 'draft',
      participants: body.participants ?? [],
      procedureHash: detail.hash,
      snapshotArtifact: artifact.id,
      createdBy: actor.actor,
      ...(body.parentSessionId !== undefined ? { parentSessionId: body.parentSessionId } : {}),
    };
    this.#repo.transaction(() => {
      this.#repo.insertFatSession(rec);
      this.#audit(actor, 'fat.session.created', rec.id, {
        procedureId: procedure.id, version: procedure.version, hash: detail.hash,
        snapshotArtifact: artifact.id,
      });
    });
    if (body.baselineId !== undefined) {
      return this.readySession(rec.id, body.baselineId, actor);
    }
    this.#publish?.(`fat:${rec.id}`, 'fat.session', { sessionId: rec.id, state: rec.state });
    return this.sessionDetail(rec.id);
  }

  async #snapshot(session: FatSessionRecord): Promise<ExpandedProcedure> {
    if (session.snapshotArtifact === undefined) {
      fail(422, 'FAT-E009', `phiên ${session.id} thiếu snapshot artifact (phiên cũ trước v5) — tạo phiên mới`);
    }
    let text: string;
    try {
      text = (await this.#artifacts.get(session.snapshotArtifact)).toString('utf8');
    } catch (err) {
      fail(422, 'FAT-E009', `snapshot phiên ${session.id} hỏng: ${err instanceof Error ? err.message : String(err)}`);
    }
    try {
      return JSON.parse(text) as ExpandedProcedure;
    } catch {
      fail(422, 'FAT-E009', `snapshot phiên ${session.id} không phải JSON hợp lệ`);
    }
  }

  #sessionOrFail(id: string): FatSessionRecord {
    const session = this.#repo.getFatSession(id);
    if (session === undefined) fail(404, 'FAT-E009', `phiên FAT '${id}' không tìm thấy`);
    return session;
  }

  /** Cây hiện tại lệch definition hash của phiên/baseline không. */
  #invalidated(session: FatSessionRecord): boolean {
    if (session.baselineId === undefined) return false;
    const baseline = this.#repo.getBaseline(session.baselineId);
    const expected = session.definitionHash ?? baseline?.definitionHash;
    if (expected === undefined) return true;
    return this.#baseline.scan().definitionHash !== expected;
  }

  #expiredWaivedA(): number {
    const now = this.#iso();
    return this.#repo.listPunchItems('waived').filter((p) => {
      if (p.severity !== 'A') return false;
      const waiver = p.waiver as { expires?: string } | undefined;
      return waiverExpired(waiver?.expires, now);
    }).length;
  }

  #gate(session: FatSessionRecord, steps: ExpandedStep[]) {
    const current = this.#repo.currentFatResults(session.id);
    const punchByResult = new Map<string, string>();
    for (const punch of this.#repo.listPunchItems()) {
      const source = punch.source as { sessionId?: string; stepId?: string } | undefined;
      if (source?.sessionId === session.id && source.stepId !== undefined) {
        punchByResult.set(source.stepId, punch.id);
      }
    }
    const gate = sessionGate(
      steps,
      current.map((r) => ({
        stepId: r.stepId,
        status: r.status as ResultStatus,
        ...(punchByResult.get(r.stepId) !== undefined
          ? { punchId: punchByResult.get(r.stepId) as string }
          : {}),
      })),
      { bySeverityStatus: this.#repo.punchCounts() },
      { expiredWaivedA: this.#expiredWaivedA() },
    );
    // Ký còn cần witness đủ phủ result hiện hành (P6.3.8 Q2=A).
    const coverage = witnessCoverage(
      steps,
      current.map((r) => ({ stepId: r.stepId, resultId: r.id })),
      this.#repo.listFatWitnessConfirmations(session.id),
    );
    return {
      canComplete: gate.canComplete,
      canSign: gate.canSign && coverage.missingStepIds.length === 0,
      diagnostics: [...gate.diagnostics, ...coverage.diagnostics],
    };
  }

  async #toSessionDto(session: FatSessionRecord): Promise<FatSessionDto> {
    const snapshot = session.snapshotArtifact !== undefined
      ? await this.#snapshot(session).catch(() => undefined)
      : undefined;
    const steps = snapshot?.steps ?? [];
    const current = this.#repo.currentFatResults(session.id);
    const byStatus = (status: string) => current.filter((r) => r.status === status).length;
    const required = steps.filter((s) => s.kind !== 'note' && !s.optional);
    const doneIds = new Set(current.map((r) => r.stepId));
    const gate = this.#gate(session, steps);
    return {
      id: session.id,
      procedureId: session.procedureId,
      ...(session.procedureVersion !== undefined ? { procedureVersion: session.procedureVersion } : {}),
      kind: session.kind,
      state: session.state,
      ...(session.baselineId !== undefined ? { baselineId: session.baselineId } : {}),
      ...(session.procedureHash !== undefined ? { procedureHash: session.procedureHash } : {}),
      ...(session.definitionHash !== undefined ? { definitionHash: session.definitionHash } : {}),
      ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
      ...(session.createdBy !== undefined ? { createdBy: session.createdBy } : {}),
      ...(session.started !== undefined ? { started: session.started } : {}),
      ...(session.ended !== undefined ? { ended: session.ended } : {}),
      invalidated: this.#invalidated(session),
      progress: {
        total: required.length,
        done: required.filter((s) => doneIds.has(s.id)).length,
        stepsTotal: steps.length,
        stepsDone: steps.filter((s) => doneIds.has(s.id)).length,
        pass: byStatus('pass'),
        fail: byStatus('fail'),
        na: byStatus('na'),
        deferred: byStatus('deferred'),
        notrun: required.filter((s) => !doneIds.has(s.id)).length,
      },
      gate: { canComplete: gate.canComplete, canSign: gate.canSign, diagnostics: gate.diagnostics },
    };
  }

  async listSessions(state?: string): Promise<FatSessionDto[]> {
    const out: FatSessionDto[] = [];
    for (const session of this.#repo.listFatSessions(state)) {
      out.push(await this.#toSessionDto(session));
    }
    return out;
  }

  async sessionDetail(id: string): Promise<FatSessionDetailDto> {
    const session = this.#sessionOrFail(id);
    const snapshot = await this.#snapshot(session);
    const currentIds = new Set(this.#repo.currentFatResults(id).map((r) => r.id));
    const coverage = witnessCoverage(
      snapshot.steps,
      this.#repo.currentFatResults(id).map((r) => ({ stepId: r.stepId, resultId: r.id })),
      this.#repo.listFatWitnessConfirmations(id),
    );
    const contentHash = this.#contentHash(session, snapshot);
    return {
      ...(await this.#toSessionDto(session)),
      snapshot,
      results: this.#repo.listFatResults(id).map((r) => this.#toResultDto(r, currentIds.has(r.id))),
      deviations: this.#repo.listFatDeviations(id).map((d) => this.#toDeviationDto(d)),
      witnessConfirmations: this.listWitnessConfirmations(id),
      signatures: this.listSignatures(id),
      witnessCoveredStepIds: coverage.coveredStepIds,
      witnessMissingStepIds: coverage.missingStepIds,
      ...(contentHash !== undefined ? { contentHash } : {}),
    };
  }

  #toResultDto(r: FatResultRecord, current: boolean): FatResultDto {
    return {
      id: r.id, sessionId: r.sessionId, stepId: r.stepId, status: r.status,
      byName: r.byName, byRole: r.byRole, at: r.at,
      ...(r.runId !== undefined ? { runId: r.runId } : {}),
      ...(r.comment !== undefined ? { comment: r.comment } : {}),
      evidence: r.evidence ?? [],
      ...(r.value !== undefined ? { value: r.value } : {}),
      ...(r.witness !== undefined ? { witness: r.witness } : {}),
      ...(r.supersedesId !== undefined ? { supersedesId: r.supersedesId } : {}),
      current,
    };
  }

  #toDeviationDto(d: FatDeviationRecord): FatDeviationDto {
    return {
      id: d.id, sessionId: d.sessionId, stepId: d.stepId, resultId: d.resultId,
      reason: d.reason, createdBy: d.createdBy, createdRole: d.createdRole, created: d.created,
      ...(d.decision !== undefined ? { decision: d.decision } : {}),
      ...(d.decidedBy !== undefined ? { decidedBy: d.decidedBy } : {}),
      ...(d.decidedAt !== undefined ? { decidedAt: d.decidedAt } : {}),
      ...(d.decisionReason !== undefined ? { decisionReason: d.decisionReason } : {}),
    };
  }

  /** Baseline khóa + cây sạch cho ready; trả baseline + definitionHash. */
  #assertReadyBaseline(baselineRef: string | undefined): { id: string; definitionHash: string } {
    const baseline =
      baselineRef !== undefined
        ? (this.#repo.getBaseline(baselineRef) ?? this.#repo.getBaselineByLabel(baselineRef))
        : this.#repo.currentBaseline();
    if (baseline === undefined) {
      fail(422, 'FAT-E010', 'chưa có baseline — chạy gate rồi tạo+khóa baseline trước khi ready phiên FAT');
    }
    if (!(baseline as { locked: boolean }).locked) {
      fail(422, 'FAT-E010', `baseline ${(baseline as { label: string }).label} chưa khóa — phiên FAT chỉ gắn baseline khóa`);
    }
    const definitionHash = (baseline as { definitionHash?: string }).definitionHash;
    if (definitionHash === undefined) {
      fail(422, 'FAT-E010', `baseline ${(baseline as { label: string }).label} thiếu definition hash (trước v4) — tạo baseline mới`);
    }
    const scan = this.#baseline.scan();
    if (scan.definitionHash !== definitionHash) {
      const dirty = this.#baseline.dirty(scan);
      fail(
        422, 'FAT-E010',
        `cây định nghĩa dirty so baseline ${(baseline as { label: string }).label}: thêm [${dirty.added.join(', ')}] xóa [${dirty.removed.join(', ')}] đổi [${dirty.changed.join(', ')}] — khôi phục hoặc tạo baseline mới`,
      );
    }
    return { id: (baseline as { id: string }).id, definitionHash };
  }

  async readySession(
    id: string,
    baselineRef: string | undefined,
    actor: FatActor,
  ): Promise<FatSessionDetailDto> {
    const session = this.#sessionOrFail(id);
    if (!canTransitionSession(session.state as SessionState, 'ready')) {
      fail(409, 'FAT-E016', `phiên ${id} đang ${session.state} — chỉ draft mới ready được`);
    }
    const { id: baselineId, definitionHash } = this.#assertReadyBaseline(baselineRef);
    this.#repo.transaction(() => {
      const fresh = this.#sessionOrFail(id);
      if (fresh.state !== 'draft') {
        fail(409, 'FAT-E016', `phiên ${id} đang ${fresh.state} — chỉ draft mới ready được`);
      }
      this.#repo.attachFatSessionBaseline(id, baselineId, definitionHash);
      this.#repo.updateFatSessionState(id, 'ready');
      this.#audit(actor, 'fat.session.ready', id, { baselineId, definitionHash });
    });
    this.#publish?.(`fat:${id}`, 'fat.session', { sessionId: id, state: 'ready' });
    return this.sessionDetail(id);
  }

  async transitionSession(
    id: string,
    to: SessionState,
    actor: FatActor,
  ): Promise<FatSessionDetailDto> {
    const session = this.#sessionOrFail(id);
    if (to === 'ready') return this.readySession(id, undefined, actor);
    if (!canTransitionSession(session.state as SessionState, to)) {
      fail(409, 'FAT-E016', `phiên ${id} ${session.state} → ${to} không hợp FSM draft→ready→running→completed→signed→closed`);
    }
    if (to === 'signed') {
      // Signed chỉ qua ký lite đủ hai vai cùng content hash (P6.3.8
      // Q3=A): không chuyển signed trần không có bản ghi signatures.
      fail(409, 'FAT-E024', `phiên ${id} không chuyển signed trần — ký lite đủ engineer+witness qua POST /fat/sessions/${id}/sign`);
    }
    if ((to === 'running' || to === 'completed') && this.#invalidated(session)) {
      fail(422, 'FAT-E011', `cây lệch baseline phiên ${id} — khôi phục cây sạch trước khi ${to === 'running' ? 'chạy' : 'hoàn tất'}`);
    }
    const snapshot = to === 'completed' ? await this.#snapshot(session) : undefined;
    this.#repo.transaction(() => {
      // Kiểm lại trong transaction: ghi kết quả đồng thời không lọt
      // qua cổng complete đã tính trước await (gate P6.3.7).
      const fresh = this.#sessionOrFail(id);
      if (!canTransitionSession(fresh.state as SessionState, to)) {
        fail(409, 'FAT-E016', `phiên ${id} ${fresh.state} → ${to} không hợp FSM`);
      }
      if (to === 'completed' && snapshot !== undefined) {
        if (this.#invalidated(fresh)) {
          fail(422, 'FAT-E011', `cây lệch baseline phiên ${id} — khôi phục cây sạch trước khi hoàn tất`);
        }
        const gate = this.#gate(fresh, snapshot.steps);
        if (!gate.canComplete) throw new FatServiceError(422, gate.diagnostics);
      }
      if (to === 'running') this.#repo.setFatSessionStarted(id, this.#iso());
      this.#repo.updateFatSessionState(
        id, to, to === 'completed' || to === 'closed' ? this.#iso() : undefined,
      );
      this.#audit(actor, `fat.session.${to}`, id, { from: session.state });
    });
    this.#publish?.(`fat:${id}`, 'fat.session', { sessionId: id, state: to });
    return this.sessionDetail(id);
  }

  /** Route evidence kiểm phiên tồn tại trước khi nhận tệp. */
  assertSessionExists(id: string): void {
    this.#sessionOrFail(id);
  }

  async uploadEvidence(input: FatEvidenceInput, actor: FatActor): Promise<FatEvidenceRef> {
    const bytes = Buffer.from(input.contentBase64, 'base64');
    if (bytes.length === 0 || bytes.length > MAX_EVIDENCE_BYTES || !EVIDENCE_MIMES.has(input.mime)
      || !evidenceMagicOk(input.mime, bytes)) {
      fail(
        422, 'FAT-E018',
        `evidence '${input.name}' ${String(bytes.length)} byte mime '${input.mime}' — cần 1..20MB và mime ảnh/PDF/text/CSV/JSON`,
      );
    }
    const artifact = await this.#artifacts.put(bytes, {
      kind: 'fat-evidence', mime: input.mime, meta: { name: input.name, by: actor.actor },
    });
    return { artifactId: artifact.id, name: input.name, mime: input.mime, size: bytes.length };
  }

  /** Evidence refs: tải mới + đối chiếu artifact thật (không tin client). */
  async #resolveEvidenceRefs(
    body: {
      evidence?: FatEvidenceInput[] | undefined;
      evidenceRefs?: FatEvidenceRef[] | undefined;
    },
    actor: FatActor,
  ): Promise<FatEvidenceRef[]> {
    const evidenceRefs: FatEvidenceRef[] = [...(body.evidenceRefs ?? [])];
    for (const input of body.evidence ?? []) {
      evidenceRefs.push(await this.uploadEvidence(input, actor));
    }
    for (let i = 0; i < evidenceRefs.length; i++) {
      const ref = evidenceRefs[i] as FatEvidenceRef;
      const artifact = this.#repo.getArtifact(ref.artifactId);
      if (artifact === undefined || artifact.kind !== 'fat-evidence') {
        fail(422, 'FAT-E018', `evidence artifact ${ref.artifactId} không phải evidence trong kho bằng chứng`);
      }
      const meta = artifact.meta as { name?: string } | undefined;
      evidenceRefs[i] = {
        artifactId: ref.artifactId,
        name: meta?.name ?? ref.name,
        mime: artifact.mime,
        size: artifact.size,
      };
    }
    return evidenceRefs;
  }

  /**
   * Ghi một kết quả chỉ-thêm supersedes + punch cùng giao dịch
   * (dùng chung FAT/loop): kiểm lại running/dirty trong transaction,
   * fail punch liên kết phải thuộc đúng bước/phiên và đang mở.
   */
  #recordResult(input: {
    sessionId: string;
    step: ExpandedStep;
    status: ResultStatus;
    actor: FatActor;
    comment?: string | undefined;
    evidenceRefs: FatEvidenceRef[];
    punch?: FatResultWriteBody['punch'] | undefined;
    runId?: string | undefined;
    value?: unknown;
    witnessName?: string | undefined;
    auditAction?: string | undefined;
  }): FatResultDto {
    const { sessionId, step: st, actor } = input;
    const resultId = newRecordId('fatr');
    let punchId: string | undefined;
    this.#repo.transaction(() => {
      const fresh = this.#sessionOrFail(sessionId);
      if (fresh.state !== 'running') {
        fail(409, 'FAT-E020', `phiên ${sessionId} đang ${fresh.state} — chỉ ghi kết quả khi running`);
      }
      if (this.#invalidated(fresh)) {
        fail(422, 'FAT-E011', `cây lệch baseline phiên ${sessionId} — phiên vô hiệu, chặn ghi kết quả`);
      }
      const current = this.#repo.currentFatResults(sessionId).find((r) => r.stepId === st.id);
      if (input.punch !== undefined && 'punchId' in input.punch) {
        const linked = this.#repo.getPunchItem(input.punch.punchId);
        if (linked === undefined) {
          fail(404, 'PUN-E004', `punch '${input.punch.punchId}' không tìm thấy để liên kết fail`);
        }
        const source = linked.source as { sessionId?: string; stepId?: string } | undefined;
        if (source?.sessionId !== sessionId || source.stepId !== st.id
          || linked.status === 'closed' || linked.status === 'waived') {
          fail(422, 'FAT-E015',
            `punch ${input.punch.punchId} không thuộc bước ${st.id} của phiên này hoặc đã ${linked.status} — fail cần punch đang mở của đúng bước`);
        }
        punchId = input.punch.punchId;
      } else if (input.punch !== undefined) {
        if (!this.punchConfig().config.severities.some((sv) => sv.id === (input.punch as { severity: string }).severity)) {
          fail(422, 'PUN-E004', `severity '${(input.punch as { severity: string }).severity}' không thuộc cấu hình punch hiện hành`);
        }
        punchId = newRecordId('punch');
        this.#repo.insertPunchItem(
          {
            id: punchId,
            title: input.punch.title,
            severity: input.punch.severity,
            status: 'open',
            source: { sessionId, stepId: st.id, ...(st.testId !== undefined ? { testId: st.testId } : {}), ...(input.runId !== undefined ? { runId: input.runId } : {}) },
            created: this.#iso(),
            ...(input.punch.description !== undefined ? { description: input.punch.description } : {}),
            ...(input.punch.assignee !== undefined ? { assignee: input.punch.assignee } : {}),
            ...(input.punch.due !== undefined ? { due: input.punch.due } : {}),
          },
          actor.actor,
          actor.role,
        );
        this.#audit(actor, 'fat.punch.created', punchId, { sessionId, stepId: st.id, severity: input.punch.severity });
      }
      this.#repo.insertFatResult({
        id: resultId,
        sessionId,
        stepId: st.id,
        status: input.status,
        byName: actor.actor,
        byRole: actor.role,
        at: this.#iso(),
        ...(input.runId !== undefined ? { runId: input.runId } : {}),
        comment: input.comment,
        evidence: input.evidenceRefs,
        ...(current !== undefined ? { supersedesId: current.id } : {}),
        ...(input.value !== undefined ? { value: input.value } : {}),
        ...(input.witnessName !== undefined ? { witness: { name: input.witnessName, at: this.#iso() } } : {}),
      });
      this.#audit(actor, input.auditAction ?? 'fat.result.recorded', resultId, {
        sessionId, stepId: st.id, status: input.status,
        ...(punchId !== undefined ? { punchId } : {}),
        ...(current !== undefined ? { supersedesId: current.id } : {}),
      });
      if (input.status === 'pass') {
        this.#verifyRetestPunches(sessionId, st.id, resultId, actor);
      }
    });
    this.#publish?.(`fat:${sessionId}`, 'fat.result', {
      sessionId, stepId: st.id, status: input.status, resultId,
    });
    const saved = this.#repo.getFatResult(resultId) as FatResultRecord;
    return this.#toResultDto(saved, true);
  }

  /**
   * Ghi kết quả điểm kiểm loop (Q2=A): hệ thống kết luận từng
   * điểm/dòng, provenance manual-entry|live-tag|imported, không tự
   * force DO/AO; fail bắt buộc punch; na/deferred bắt buộc lý do;
   * value_json giữ điểm kiểm + kết luận, supersedes chỉ-thêm.
   */
  /**
   * Chuẩn bị một kết quả loop (kiểm mọi luật + resolve evidence,
   * chưa ghi fat_results): bulk chuẩn bị mọi dòng trước khi ghi
   * dòng đầu để một dòng sai không để lại bulk ghi dở (gate
   * P6.3.10; evidence artifact content-addressed mồ côi nếu dòng
   * sau lỗi là vô hại, không phải kết quả).
   */
  async #prepareLoopResult(
    session: FatSessionRecord,
    snapshot: ExpandedProcedure,
    stepId: string,
    body: LoopResultWriteBody,
    actor: FatActor,
  ): Promise<{
    step: ExpandedStep;
    status: ResultStatus;
    comment?: string | undefined;
    evidenceRefs: FatEvidenceRef[];
    punch?: LoopResultWriteBody['punch'];
    value: unknown;
  }> {
    const step = snapshot.steps.find((s) => s.id === stepId);
    if (step === undefined) {
      fail(404, 'FAT-E020', `bước '${stepId}' không thuộc snapshot phiên ${session.id}`);
    }
    const st = step;
    if (st.kind !== 'loop' || st.loop === undefined) {
      throw new FatServiceError(422, [loopDiag(
        'LOOP-E003',
        `bước ${stepId} kind=${st.kind} không phải bước loop — ghi kết quả thường qua POST /fat/sessions/${session.id}/results`,
      )]);
    }
    const loop = st.loop;
    for (const point of body.points ?? []) {
      if (point.capturedAt !== undefined) {
        const capturedMs = Date.parse(point.capturedAt);
        if (!Number.isNaN(capturedMs) && capturedMs > this.#now().getTime() + 5 * 60 * 1000) {
          throw new FatServiceError(422, [loopDiag(
            'LOOP-E003',
            `điểm ${point.pointId}: capturedAt ${point.capturedAt} ở tương lai quá 5 phút so đồng hồ server — provenance live-tag không hợp lệ`,
          )]);
        }
      }
      if (point.runId === undefined) continue;
      const run = this.#repo.getRun(point.runId);
      if (run === undefined) {
        throw new FatServiceError(404, [loopDiag('LOOP-E003', `run '${point.runId}' của điểm ${point.pointId} không tìm thấy`)]);
      }
      if ((run as { baselineId?: string }).baselineId !== session.baselineId) {
        throw new FatServiceError(422, [loopDiag(
          'LOOP-E003',
          `run ${point.runId} thuộc baseline ${(run as { baselineId?: string }).baselineId ?? '(không gắn)'} khác baseline phiên ${session.baselineId ?? '(chưa gắn)'} — provenance live-tag phải từ run của phiên`,
        )]);
      }
    }
    let loopStatus: 'pass' | 'fail' | undefined;
    let value: unknown;
    if (body.status === 'na' || body.status === 'deferred') {
      if ((body.points ?? []).length > 0) {
        throw new FatServiceError(422, [loopDiag(
          'LOOP-E003',
          `bước loop ${st.id}: ${body.status} không kèm giá trị điểm kiểm — hoặc nhập điểm để hệ thống kết luận, hoặc ${body.status} kèm lý do`,
        )]);
      }
      value = {
        kind: 'loop', tag: loop.tag, signalKind: loop.signalKind,
        points: [], conclusion: body.status,
      };
    } else {
      const conclusion = concludeLoopPoints(loop, body.points ?? []);
      if (conclusion.diagnostics.length > 0 || conclusion.status === undefined) {
        throw new FatServiceError(422, conclusion.diagnostics);
      }
      loopStatus = conclusion.status;
      value = {
        kind: 'loop',
        tag: loop.tag,
        signalKind: loop.signalKind,
        ...(loop.tolerancePctSpan !== undefined ? { tolerancePctSpan: loop.tolerancePctSpan } : {}),
        points: conclusion.points,
        conclusion: conclusion.status,
      };
    }
    const evidenceRefs = await this.#resolveEvidenceRefs(body, actor);
    const check = checkResultWrite({
      step: st,
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.reason !== undefined ? { reason: body.reason } : {}),
      ...(loopStatus !== undefined ? { loopStatus } : {}),
      evidenceCount: evidenceRefs.length,
      hasPunch: body.punch !== undefined,
    });
    if (check.diagnostics.length > 0 || check.status === undefined) {
      throw new FatServiceError(422, check.diagnostics);
    }
    // Tiền kiểm punch (record kiểm lại trong transaction): liên kết
    // phải thuộc đúng bước/phiên đang mở, severity thuộc cấu hình.
    if (body.punch !== undefined && 'punchId' in body.punch) {
      const linked = this.#repo.getPunchItem(body.punch.punchId);
      if (linked === undefined) {
        fail(404, 'PUN-E004', `punch '${body.punch.punchId}' không tìm thấy để liên kết fail`);
      }
      const source = linked.source as { sessionId?: string; stepId?: string } | undefined;
      if (source?.sessionId !== session.id || source.stepId !== st.id
        || linked.status === 'closed' || linked.status === 'waived') {
        fail(422, 'FAT-E015',
          `punch ${body.punch.punchId} không thuộc bước ${st.id} của phiên này hoặc đã ${linked.status} — fail cần punch đang mở của đúng bước`);
      }
    } else if (body.punch !== undefined) {
      if (!this.punchConfig().config.severities.some((sv) => sv.id === (body.punch as { severity: string }).severity)) {
        fail(422, 'PUN-E004', `severity '${(body.punch as { severity: string }).severity}' không thuộc cấu hình punch hiện hành`);
      }
    }
    return {
      step: st,
      status: check.status,
      comment: body.comment ?? body.reason,
      evidenceRefs,
      ...(body.punch !== undefined ? { punch: body.punch } : {}),
      value,
    };
  }

  #assertLoopSessionWritable(session: FatSessionRecord): void {
    if (session.state !== 'running') {
      fail(409, 'FAT-E020', `phiên ${session.id} đang ${session.state} — chỉ ghi kết quả khi running`);
    }
    if (this.#invalidated(session)) {
      fail(422, 'FAT-E011', `cây lệch baseline phiên ${session.id} — phiên vô hiệu, chặn ghi kết quả tới khi cây sạch lại`);
    }
  }

  async writeLoopResult(
    sessionId: string,
    stepId: string,
    body: LoopResultWriteBody,
    actor: FatActor,
  ): Promise<FatResultDto> {
    this.#assertLoopEngineer(actor, 'ghi kết quả');
    const session = this.#sessionOrFail(sessionId);
    this.#assertLoopSessionWritable(session);
    const snapshot = await this.#snapshot(session);
    const prepared = await this.#prepareLoopResult(session, snapshot, stepId, body, actor);
    return this.#recordResult({
      sessionId,
      step: prepared.step,
      status: prepared.status,
      actor,
      comment: prepared.comment,
      evidenceRefs: prepared.evidenceRefs,
      ...(prepared.punch !== undefined ? { punch: prepared.punch } : {}),
      value: prepared.value,
      auditAction: 'fat.loopcheck.result_recorded',
    });
  }

  /**
   * Đánh dấu hàng loạt: chỉ dòng tick (entries) + confirm tường
   * minh; chuẩn bị/kiểm mọi dòng trước khi ghi dòng đầu tiên.
   */
  async writeLoopResultsBulk(
    sessionId: string,
    body: LoopBulkWriteBody,
    actor: FatActor,
  ): Promise<LoopBulkWriteDto> {
    this.#assertLoopEngineer(actor, 'ghi kết quả hàng loạt');
    if ((body as { confirm?: unknown }).confirm !== true) {
      throw new FatServiceError(422, [loopDiag('LOOP-E004', 'đánh dấu hàng loạt bắt buộc confirm tường minh sau khi tick dòng')]);
    }
    if (body.entries.length === 0) {
      throw new FatServiceError(422, [loopDiag('LOOP-E004', 'đánh dấu hàng loạt: chưa tick dòng nào')]);
    }
    const seen = new Set<string>();
    for (const entry of body.entries) {
      if (seen.has(entry.stepId)) {
        throw new FatServiceError(422, [loopDiag('LOOP-E004', `đánh dấu hàng loạt trùng bước '${entry.stepId}'`)]);
      }
      seen.add(entry.stepId);
    }
    const session = this.#sessionOrFail(sessionId);
    this.#assertLoopSessionWritable(session);
    const snapshot = await this.#snapshot(session);
    const prepared = [];
    for (const entry of body.entries) {
      prepared.push(await this.#prepareLoopResult(session, snapshot, entry.stepId, entry.result, actor));
    }
    const results: FatResultDto[] = [];
    for (const item of prepared) {
      results.push(this.#recordResult({
        sessionId,
        step: item.step,
        status: item.status,
        actor,
        comment: item.comment,
        evidenceRefs: item.evidenceRefs,
        ...(item.punch !== undefined ? { punch: item.punch } : {}),
        value: item.value,
        auditAction: 'fat.loopcheck.result_recorded',
      }));
    }
    this.#audit(actor, 'fat.loopcheck.bulk_recorded', sessionId, {
      stepIds: body.entries.map((e) => e.stepId),
    });
    return { results };
  }

  async writeResult(
    sessionId: string,
    body: FatResultWriteBody,
    actor: FatActor,
  ): Promise<FatResultDto> {
    const session = this.#sessionOrFail(sessionId);
    if (session.state !== 'running') {
      fail(409, 'FAT-E020', `phiên ${sessionId} đang ${session.state} — chỉ ghi kết quả khi running`);
    }
    if (this.#invalidated(session)) {
      fail(422, 'FAT-E011', `cây lệch baseline phiên ${sessionId} — phiên vô hiệu, chặn ghi kết quả tới khi cây sạch lại`);
    }
    const snapshot = await this.#snapshot(session);
    const step = snapshot.steps.find((s) => s.id === body.stepId);
    if (step === undefined) {
      fail(404, 'FAT-E020', `bước '${body.stepId}' không thuộc snapshot phiên ${sessionId}`);
    }
    const st = step;
    if (st.kind === 'loop') {
      throw new FatServiceError(422, [loopDiag(
        'LOOP-E003',
        `bước loop ${st.id} ghi qua POST /fat/sessions/${sessionId}/steps/${st.id}/loop-results với giá trị từng điểm kiểm`,
      )]);
    }

    // Auto: suy từ run thuộc đúng baseline, không sửa tay.
    let autoStatus: 'pass' | 'fail' | undefined;
    if (st.kind === 'auto' && body.runId !== undefined) {
      const run = this.#repo.getRun(body.runId);
      if (run === undefined) fail(404, 'FAT-E012', `run '${body.runId}' không tìm thấy`);
      if ((run as { ended?: string }).ended === undefined) {
        fail(422, 'FAT-E012', `run ${body.runId} chưa đóng — kết quả auto chỉ từ run đã đóng`);
      }
      if ((run as { kind?: string }).kind !== 'test' || (run as { status?: string }).status !== 'done') {
        fail(422, 'FAT-E012', `run ${body.runId} kind=${(run as { kind?: string }).kind ?? '?'} status=${(run as { status?: string }).status ?? '?'} — auto chỉ từ run test đã done`);
      }
      if ((run as { baselineId?: string }).baselineId !== session.baselineId) {
        fail(
          422, 'FAT-E012',
          `run ${body.runId} thuộc baseline ${(run as { baselineId?: string }).baselineId ?? '(không gắn)'} khác baseline phiên ${session.baselineId ?? '(chưa gắn)'}`,
        );
      }
      const testRow = this.#repo.listRunTests(body.runId).find((t) => t.testId === st.testId);
      if (testRow === undefined) {
        fail(422, 'FAT-E012', `run ${body.runId} không có test '${st.testId ?? ''}' của bước ${st.id}`);
      }
      if (testRow.status !== 'PASS' && testRow.status !== 'FAIL' && testRow.status !== 'ERROR') {
        fail(422, 'FAT-E012', `test ${st.testId ?? ''} trong run ${body.runId} trạng thái ${testRow.status} — không suy pass/fail FAT được`);
      }
      autoStatus = testRow.status === 'PASS' ? 'pass' : 'fail';
    }

    // Gate: hệ thống đánh giá rule đóng theo punch counts hiện tại.
    let gateStatus: ResultStatus | undefined;
    if (st.kind === 'gate') {
      const rule = parseGateRule(st.rule ?? '');
      if (rule === undefined) fail(422, 'FAT-E005', `gate rule '${st.rule ?? ''}' ngoài tập luật đóng`);
      gateStatus = evaluateGateRule(rule, {
        bySeverityStatus: this.#repo.punchCounts(),
      })
        ? 'pass'
        : 'fail';
    }

    const evidenceRefs = await this.#resolveEvidenceRefs(body, actor);

    const hasPunch = body.punch !== undefined;
    const check = checkResultWrite({
      step: st,
      ...(st.kind === 'gate'
        ? { status: gateStatus }
        : body.status !== undefined
          ? { status: body.status }
          : {}),
      ...(body.reason !== undefined ? { reason: body.reason } : {}),
      ...(body.value !== undefined ? { value: body.value } : {}),
      ...(body.unit !== undefined ? { unit: body.unit } : {}),
      ...(body.runId !== undefined ? { runId: body.runId } : {}),
      ...(autoStatus !== undefined ? { autoStatus } : {}),
      evidenceCount: evidenceRefs.length,
      hasPunch,
    });
    if (check.diagnostics.length > 0 || check.status === undefined) {
      throw new FatServiceError(422, check.diagnostics);
    }

    return this.#recordResult({
      sessionId,
      step: st,
      status: check.status,
      actor,
      comment: body.comment ?? body.reason,
      evidenceRefs,
      ...(body.punch !== undefined ? { punch: body.punch } : {}),
      ...(body.runId !== undefined ? { runId: body.runId } : {}),
      ...(st.kind === 'measure' && body.value !== undefined
        ? { value: { value: body.value, unit: body.unit ?? st.unit, min: st.min ?? null, max: st.max ?? null } }
        : {}),
      ...(body.witness !== undefined ? { witnessName: body.witness.name } : {}),
    });
  }

  // --- F2 chạy bước auto + capture evidence (P6.3.8 Q1=A) -----------------------

  /**
   * Chạy bước auto bằng run engine chính thức qua job lane sim:
   * selection đúng test bước con, run gắn baseline_id phiên, timeline
   * kỳ vọng phát WS fat.execute; run đóng done thì ghi fat_results
   * auto (run_id bắt buộc) + punch khi fail + audit một giao dịch.
   * Run hủy/lỗi/không suy được → không kết quả giả (FAT-E021).
   */
  async executeStep(
    sessionId: string,
    stepId: string,
    body: FatExecuteBody,
    actor: FatActor,
  ): Promise<FatExecuteDto> {
    if (actor.role !== 'engineer') {
      fail(403, 'FAT-E019', `vai ${actor.role} không chạy bước FAT được — chỉ engineer thực hiện phiên F2`);
    }
    const session = this.#sessionOrFail(sessionId);
    const snapshot = await this.#snapshot(session);
    const step = snapshot.steps.find((s) => s.id === stepId);
    if (step === undefined) {
      fail(404, 'FAT-E020', `bước '${stepId}' không thuộc snapshot phiên ${sessionId}`);
    }
    const st = step;
    const diagnostics = checkExecuteStep({
      step: st,
      state: session.state as SessionState,
      invalidated: this.#invalidated(session),
    });
    if (diagnostics.length > 0) throw new FatServiceError(422, diagnostics);
    if (session.baselineId === undefined) {
      fail(422, 'FAT-E010', `phiên ${sessionId} chưa gắn baseline — ready phiên trước khi chạy bước auto`);
    }
    if (this.#runStore === undefined || this.#jobs === undefined) {
      fail(503, 'FAT-E021', 'run engine/job chưa nối vào FatService — không chạy bước auto được');
    }
    const runStore = this.#runStore;
    const testId = st.testId as string;
    const baselineId = session.baselineId;
    const runId = newRecordId('run');
    const publishExecute = (phase: string, extra?: Record<string, unknown>): void => {
      this.#publish?.(`fat:${sessionId}`, 'fat.execute', {
        sessionId, stepId: st.id, testId, runId, phase, ...extra,
      });
    };
    const summary = this.#jobs.submit({
      kind: 'fat-execute',
      lane: 'sim',
      params: { sessionId, stepId: st.id, testId, runId },
      actor: actor.actor,
      role: actor.role,
      handler: async (jobCtx) => {
        publishExecute('started');
        let outcome: Awaited<ReturnType<FatRunExecutor['executeRun']>>;
        try {
          outcome = await runStore.executeRun(
            {
              testIds: [testId],
              actor: actor.actor,
              role: actor.role,
              baselineId,
              selectionExtra: { fat: { sessionId, stepId: st.id } },
            },
            {
              signal: jobCtx.signal,
              runId,
              onProgress: (done, total, lastId, lastStatus) => {
                jobCtx.progress(total === 0 ? 100 : (done / total) * 100, lastId);
                jobCtx.log(`${String(done)}/${String(total)} ${lastId}: ${lastStatus}`);
                publishExecute('progress', { done, total, lastId, lastStatus });
              },
            },
          );
        } catch (err) {
          publishExecute(jobCtx.signal.aborted ? 'cancelled' : 'error', {
            message: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
        const { run, results } = outcome;
        if (run.status !== 'done' || jobCtx.signal.aborted) {
          publishExecute(jobCtx.signal.aborted ? 'cancelled' : 'error', { runStatus: run.status });
          fail(
            422, 'FAT-E021',
            `run ${runId} đóng trạng thái ${run.status} — không ghi kết quả FAT giả cho bước ${st.id}, chạy lại khi sẵn sàng`,
          );
        }
        if (run.baselineId !== baselineId) {
          fail(
            422, 'FAT-E012',
            `run ${runId} gắn baseline ${run.baselineId ?? '(không gắn)'} khác baseline phiên ${baselineId} — không ghi kết quả`,
          );
        }
        const testOutcome = results.tests.find((t) => t.id === testId);
        const autoStatus =
          testOutcome === undefined ? undefined : autoStatusFromRunTest(testOutcome.status);
        if (testOutcome === undefined || autoStatus === undefined) {
          publishExecute('error', { testStatus: testOutcome?.status ?? 'missing' });
          fail(
            422, 'FAT-E021',
            `test ${testId} trong run ${runId} trạng thái ${testOutcome?.status ?? 'không có'} — không suy pass/fail FAT được, không ghi kết quả giả`,
          );
        }
        // Evidence capture từ chính run: trace JSON + bảng tag CSV.
        const evidenceRefs = [
          await this.#captureFromRun(sessionId, st, runId, 'trace', actor),
          await this.#captureFromRun(sessionId, st, runId, 'tags', actor),
        ];
        const check = checkResultWrite({
          step: st,
          runId,
          autoStatus,
          evidenceCount: evidenceRefs.length,
          hasPunch: body.punch !== undefined,
        });
        if (check.diagnostics.length > 0 || check.status === undefined) {
          publishExecute('error', { diagnostics: check.diagnostics });
          throw new FatServiceError(422, check.diagnostics);
        }
        const resultId = newRecordId('fatr');
        let punchId: string | undefined;
        this.#repo.transaction(() => {
          const fresh = this.#sessionOrFail(sessionId);
          if (fresh.state !== 'running') {
            fail(409, 'FAT-E020', `phiên ${sessionId} đang ${fresh.state} — không ghi kết quả auto nữa`);
          }
          if (this.#invalidated(fresh)) {
            fail(422, 'FAT-E011', `cây lệch baseline phiên ${sessionId} trong lúc chạy — run ${runId} còn đó, kết quả không ghi khi dirty`);
          }
          if (autoStatus === 'fail' && body.punch !== undefined) {
            if (!this.punchConfig().config.severities.some((sv) => sv.id === body.punch?.severity)) {
              fail(422, 'PUN-E004', `severity '${body.punch.severity}' không thuộc cấu hình punch hiện hành`);
            }
            punchId = newRecordId('punch');
            this.#repo.insertPunchItem(
              {
                id: punchId,
                title: body.punch.title,
                severity: body.punch.severity,
                status: 'open',
                source: { sessionId, stepId: st.id, testId, runId },
                created: this.#iso(),
                ...(body.punch.description !== undefined ? { description: body.punch.description } : {}),
                ...(body.punch.assignee !== undefined ? { assignee: body.punch.assignee } : {}),
                ...(body.punch.due !== undefined ? { due: body.punch.due } : {}),
              },
              actor.actor,
              actor.role,
            );
            this.#audit(actor, 'fat.punch.created', punchId, { sessionId, stepId: st.id, runId });
          }
          const current = this.#repo
            .currentFatResults(sessionId)
            .find((r) => r.stepId === st.id);
          this.#repo.insertFatResult({
            id: resultId,
            sessionId,
            stepId: st.id,
            status: check.status as string,
            byName: actor.actor,
            byRole: actor.role,
            at: this.#iso(),
            runId,
            comment: body.comment,
            evidence: evidenceRefs,
            ...(current !== undefined ? { supersedesId: current.id } : {}),
          });
          this.#audit(actor, 'fat.result.recorded', resultId, {
            sessionId, stepId: st.id, status: check.status, runId, via: 'execute',
            ...(punchId !== undefined ? { punchId } : {}),
            ...(current !== undefined ? { supersedesId: current.id } : {}),
          });
          if (check.status === 'pass') {
            this.#verifyRetestPunches(sessionId, st.id, resultId, actor);
          }
        });
        this.#publish?.(`fat:${sessionId}`, 'fat.result', {
          sessionId, stepId: st.id, status: check.status, resultId, runId,
        });
        publishExecute('done', {
          status: check.status,
          resultId,
          expectations: testOutcome.expectations,
          ...(punchId !== undefined ? { punchId } : {}),
        });
        return {
          result: {
            sessionId, stepId: st.id, testId, runId, resultId,
            status: check.status,
            ...(punchId !== undefined ? { punchId } : {}),
          },
        };
      },
    });
    this.#repo.transaction(() => {
      this.#audit(actor, 'fat.execute.requested', sessionId, {
        stepId: st.id, testId, runId, jobId: summary.id,
      });
    });
    return {
      jobId: summary.id, runId, sessionId, stepId: st.id, testId, status: summary.state,
    };
  }

  /** Sinh evidence trace/tags từ run đã đóng thuộc baseline phiên. */
  async #captureFromRun(
    sessionId: string,
    step: ExpandedStep,
    runId: string,
    kind: 'trace' | 'tags',
    actor: FatActor,
  ): Promise<FatEvidenceRef> {
    const session = this.#sessionOrFail(sessionId);
    const run = this.#repo.getRun(runId);
    if (run === undefined) fail(404, 'FAT-E029', `run '${runId}' không tìm thấy để capture ${kind}`);
    if ((run as { baselineId?: string }).baselineId !== session.baselineId) {
      fail(
        422, 'FAT-E029',
        `run ${runId} thuộc baseline ${(run as { baselineId?: string }).baselineId ?? '(không gắn)'} khác baseline phiên ${session.baselineId ?? '(chưa gắn)'} — capture phải từ run của phiên`,
      );
    }
    const testRow = this.#repo.listRunTests(runId).find((t) => t.testId === step.testId);
    if (step.testId !== undefined && testRow === undefined) {
      fail(422, 'FAT-E029', `run ${runId} không có test '${step.testId}' của bước ${step.id} để capture`);
    }
    // Evidence phải từ run gắn đúng phiên/bước này (selection.fat
    // của execute) hoặc run của kết quả hiện hành bước; run khác
    // phiên cùng baseline/test không được dán nhãn phiên này.
    const sel: unknown = run.selection;
    const fatSel: unknown =
      typeof sel === 'object' && sel !== null && 'fat' in sel ? sel.fat : undefined;
    const boundToStep =
      typeof fatSel === 'object' && fatSel !== null &&
      (fatSel as { sessionId?: unknown }).sessionId === sessionId &&
      (fatSel as { stepId?: unknown }).stepId === step.id;
    const currentRunId = this.#repo
      .currentFatResults(sessionId)
      .find((r) => r.stepId === step.id)?.runId;
    if (!boundToStep && currentRunId !== runId) {
      fail(
        422, 'FAT-E029',
        `run ${runId} không gắn bước ${step.id} của phiên ${sessionId} — capture chỉ từ run execute của bước hoặc run của kết quả hiện hành`,
      );
    }
    const expectations = this.#repo.listRunExpectations(runId, step.testId);
    if (kind === 'trace') {
      const detail = testRow?.detail as { traceEvents?: unknown; traceTruncated?: unknown } | undefined;
      const text = `${JSON.stringify(
        {
          format: 'vcs-fat-trace-capture', version: 1,
          sessionId, stepId: step.id, testId: step.testId ?? null, runId,
          testStatus: testRow?.status ?? null,
          expectations: expectations.map((e) => ({
            idx: e.idx, status: e.status, kind: e.kind, expr: e.expr,
            ...(e.message !== undefined ? { message: e.message } : {}),
            armedMs: e.armedMs,
            ...(e.deadlineMs !== undefined ? { deadlineMs: e.deadlineMs } : {}),
            ...(e.resolvedMs !== undefined ? { resolvedMs: e.resolvedMs } : {}),
            observed: e.observed ?? null,
          })),
          traceEvents: detail?.traceEvents ?? [],
          traceTruncated: detail?.traceTruncated ?? false,
        },
        null, 2,
      )}\n`;
      return this.uploadEvidence(
        { name: `trace-${step.id}-${runId}.json`, mime: 'application/json', contentBase64: Buffer.from(text, 'utf8').toString('base64') },
        actor,
      );
    }
    const csvCell = (v: unknown): string => {
      const text = v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
      return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    const lines = [
      'expr,status,observed,armedMs,deadlineMs,resolvedMs',
      ...expectations.map((e) =>
        [e.expr, e.status, e.observed, e.armedMs, e.deadlineMs, e.resolvedMs].map(csvCell).join(','),
      ),
    ];
    return this.uploadEvidence(
      { name: `tags-${step.id}-${runId}.csv`, mime: 'text/csv', contentBase64: Buffer.from(`${lines.join('\n')}\n`, 'utf8').toString('base64') },
      actor,
    );
  }

  /**
   * Capture evidence thủ công F2/F3: screenshot PNG từ client,
   * trace/bảng tag sinh từ run gắn bước. Engineer/witness; phiên
   * signed/closed bất biến.
   */
  async captureEvidence(
    sessionId: string,
    stepId: string,
    body: FatCaptureBody,
    actor: FatActor,
  ): Promise<FatCaptureDto> {
    if (actor.role !== 'engineer' && actor.role !== 'witness') {
      fail(403, 'FAT-E019', `vai ${actor.role} không capture evidence FAT được`);
    }
    const session = this.#sessionOrFail(sessionId);
    if (session.state === 'signed' || session.state === 'closed') {
      fail(409, 'FAT-E026', `phiên ${sessionId} đã ${session.state} là bất biến — không capture evidence thêm`);
    }
    const snapshot = await this.#snapshot(session);
    const step = snapshot.steps.find((s) => s.id === stepId);
    if (step === undefined) {
      fail(404, 'FAT-E020', `bước '${stepId}' không thuộc snapshot phiên ${sessionId}`);
    }
    let ref: FatEvidenceRef;
    let runId: string | undefined;
    if (body.kind === 'screenshot') {
      if (body.contentBase64 === undefined) {
        fail(422, 'FAT-E029', 'capture screenshot cần contentBase64 PNG từ canvas client');
      }
      ref = await this.uploadEvidence(
        {
          name: body.name ?? `screenshot-${stepId}.png`,
          mime: 'image/png',
          contentBase64: body.contentBase64,
        },
        actor,
      );
    } else {
      runId =
        body.runId ??
        this.#repo.currentFatResults(sessionId).find((r) => r.stepId === stepId)?.runId;
      if (runId === undefined) {
        fail(
          422, 'FAT-E029',
          `bước ${stepId} chưa có kết quả auto gắn run — capture ${body.kind} cần runId của run thuộc phiên`,
        );
      }
      ref = await this.#captureFromRun(sessionId, step, runId, body.kind, actor);
    }
    this.#repo.transaction(() => {
      this.#audit(actor, 'fat.evidence.captured', sessionId, {
        stepId, kind: body.kind, artifactId: ref.artifactId,
        ...(runId !== undefined ? { runId } : {}),
      });
    });
    this.#publish?.(`fat:${sessionId}`, 'fat.evidence', {
      sessionId, stepId, kind: body.kind, artifactId: ref.artifactId,
    });
    return {
      ...ref, kind: body.kind, sessionId, stepId,
      ...(runId !== undefined ? { runId } : {}),
    };
  }

  // --- F3 witness + cổng/ký lite + delta/retest (P6.3.8 Q2–Q3=A) -----------------

  #toWitnessDto(
    c: FatWitnessConfirmationRecord,
    current: boolean,
  ): FatWitnessConfirmationDto {
    return {
      id: c.id, sessionId: c.sessionId, stepId: c.stepId, resultId: c.resultId,
      decision: c.decision,
      ...(c.reason !== undefined ? { reason: c.reason } : {}),
      ...(c.comment !== undefined ? { comment: c.comment } : {}),
      byName: c.byName, byRole: c.byRole, at: c.at,
      ...(c.supersedesId !== undefined ? { supersedesId: c.supersedesId } : {}),
      current,
    };
  }

  listWitnessConfirmations(sessionId: string): FatWitnessConfirmationDto[] {
    const all = this.#repo.listFatWitnessConfirmations(sessionId);
    const currentIds = new Set(currentWitnessConfirmations(all).map((c) => c.id));
    return all.map((c) => this.#toWitnessDto(c, currentIds.has(c.id)));
  }

  /** Witness tự xác nhận chứng kiến kết quả hiện hành (chỉ vai witness). */
  async confirmWitness(
    sessionId: string,
    body: FatWitnessConfirmBody,
    actor: FatActor,
  ): Promise<FatWitnessConfirmationDto> {
    if (actor.role !== 'witness') {
      fail(403, 'FAT-E022', `vai ${actor.role} không xác nhận chứng kiến thay được — chỉ tài khoản vai witness tự xác nhận`);
    }
    const session = this.#sessionOrFail(sessionId);
    if (session.state === 'signed' || session.state === 'closed') {
      fail(409, 'FAT-E026', `phiên ${sessionId} đã ${session.state} là bất biến — không xác nhận chứng kiến thêm`);
    }
    if (session.state !== 'running' && session.state !== 'completed') {
      fail(409, 'FAT-E022', `phiên ${sessionId} đang ${session.state} — witness xác nhận khi running/completed`);
    }
    const snapshot = await this.#snapshot(session);
    const step = snapshot.steps.find((s) => s.id === body.stepId);
    if (step === undefined) {
      fail(404, 'FAT-E020', `bước '${body.stepId}' không thuộc snapshot phiên ${sessionId}`);
    }
    const current = this.#repo.currentFatResults(sessionId).find((r) => r.stepId === step.id);
    const all = this.#repo.listFatWitnessConfirmations(sessionId);
    const diagnostics = checkWitnessConfirm({
      step,
      currentResultId: current?.id,
      actor: { name: actor.actor, role: actor.role },
      confirmations: all,
    });
    if (diagnostics.length > 0) throw new FatServiceError(422, diagnostics);
    const resultId = (current as FatResultRecord).id;
    // Xác nhận lại sau rút: supersedes bản withdrawn hiện hành của mình.
    const withdrawn = currentWitnessConfirmations(all).find(
      (c) => c.decision === 'withdrawn' && c.stepId === step.id && c.byName === actor.actor,
    );
    const rec: FatWitnessConfirmationRecord = {
      id: newRecordId('wit'),
      sessionId,
      stepId: step.id,
      resultId,
      decision: 'confirmed',
      ...(body.comment !== undefined ? { comment: body.comment } : {}),
      byName: actor.actor,
      byRole: actor.role,
      at: this.#iso(),
      ...(withdrawn !== undefined ? { supersedesId: withdrawn.id } : {}),
    };
    this.#repo.transaction(() => {
      const freshCurrent = this.#repo
        .currentFatResults(sessionId)
        .find((r) => r.stepId === step.id);
      if (freshCurrent?.id !== resultId) {
        fail(409, 'FAT-E022', `kết quả bước ${step.id} vừa bị supersede — đọc lại rồi xác nhận trên kết quả hiện hành`);
      }
      this.#repo.insertFatWitnessConfirmation(rec);
      this.#audit(actor, 'fat.witness.confirmed', rec.id, { sessionId, stepId: step.id, resultId });
    });
    this.#publish?.(`fat:${sessionId}`, 'fat.witness', {
      sessionId, stepId: step.id, confirmationId: rec.id, decision: 'confirmed',
    });
    return this.#toWitnessDto(rec, true);
  }

  /** Rút xác nhận: bản supersedes có lý do, chỉ chính witness đó. */
  withdrawWitness(
    sessionId: string,
    body: FatWitnessWithdrawBody,
    actor: FatActor,
  ): FatWitnessConfirmationDto {
    if (actor.role !== 'witness') {
      fail(403, 'FAT-E022', `vai ${actor.role} không rút xác nhận chứng kiến được — chỉ witness`);
    }
    const session = this.#sessionOrFail(sessionId);
    if (session.state === 'signed' || session.state === 'closed') {
      fail(409, 'FAT-E026', `phiên ${sessionId} đã ${session.state} là bất biến — không rút xác nhận được`);
    }
    const target = this.#repo.getFatWitnessConfirmation(body.confirmationId);
    if (target !== undefined && target.sessionId !== sessionId) {
      fail(404, 'FAT-E022', `xác nhận ${body.confirmationId} không thuộc phiên ${sessionId}`);
    }
    const all = this.#repo.listFatWitnessConfirmations(sessionId);
    const diagnostics = checkWitnessWithdraw({
      confirmation: target,
      actor: { name: actor.actor, role: actor.role },
      reason: body.reason,
      confirmations: all,
    });
    if (diagnostics.length > 0 || target === undefined) {
      throw new FatServiceError(422, diagnostics);
    }
    const rec: FatWitnessConfirmationRecord = {
      id: newRecordId('wit'),
      sessionId,
      stepId: target.stepId,
      resultId: target.resultId,
      decision: 'withdrawn',
      reason: body.reason,
      byName: actor.actor,
      byRole: actor.role,
      at: this.#iso(),
      supersedesId: target.id,
    };
    this.#repo.transaction(() => {
      this.#repo.insertFatWitnessConfirmation(rec);
      this.#audit(actor, 'fat.witness.withdrawn', rec.id, {
        sessionId, stepId: target.stepId, supersedesId: target.id, reason: body.reason,
      });
    });
    this.#publish?.(`fat:${sessionId}`, 'fat.witness', {
      sessionId, stepId: target.stepId, confirmationId: rec.id, decision: 'withdrawn',
    });
    return this.#toWitnessDto(rec, true);
  }

  #currentWithPunch(sessionId: string): Array<{
    stepId: string;
    status: ResultStatus;
    punchId?: string;
  }> {
    const punchByStep = new Map<string, string>();
    for (const punch of this.#repo.listPunchItems()) {
      const source = punch.source as { sessionId?: string; stepId?: string } | undefined;
      if (source?.sessionId === sessionId && source.stepId !== undefined) {
        punchByStep.set(source.stepId, punch.id);
      }
    }
    return this.#repo.currentFatResults(sessionId).map((r) => ({
      stepId: r.stepId,
      status: r.status as ResultStatus,
      ...(punchByStep.get(r.stepId) !== undefined
        ? { punchId: punchByStep.get(r.stepId) as string }
        : {}),
    }));
  }

  #gateDetail(
    session: FatSessionRecord,
    snapshot: ExpandedProcedure,
    target: 'complete' | 'sign',
  ) {
    const current = this.#repo.currentFatResults(session.id);
    const coverage = witnessCoverage(
      snapshot.steps,
      current.map((r) => ({ stepId: r.stepId, resultId: r.id })),
      this.#repo.listFatWitnessConfirmations(session.id),
    );
    const detail = sessionGateDetail({
      target,
      state: session.state as SessionState,
      steps: snapshot.steps,
      current: this.#currentWithPunch(session.id),
      counts: { bySeverityStatus: this.#repo.punchCounts() },
      expiredWaivedA: this.#expiredWaivedA(),
      invalidated: this.#invalidated(session),
      witnessMissingStepIds: coverage.missingStepIds,
    });
    return { detail, coverage };
  }

  /** Content hash ký lite; undefined khi phiên chưa gắn baseline. */
  #contentHash(session: FatSessionRecord, snapshot: ExpandedProcedure): string | undefined {
    if (session.baselineId === undefined || session.definitionHash === undefined) {
      return undefined;
    }
    const current = this.#repo.currentFatResults(session.id);
    const currentIds = new Set(current.map((r) => r.id));
    const witness = currentWitnessConfirmations(
      this.#repo.listFatWitnessConfirmations(session.id),
    )
      .filter((c) => c.decision === 'confirmed' && currentIds.has(c.resultId))
      .map((c) => ({
        stepId: c.stepId, resultId: c.resultId, confirmationId: c.id, byName: c.byName,
      }));
    return fatContentHash({
      procedureHash: session.procedureHash ?? '',
      snapshot,
      baselineId: session.baselineId,
      definitionHash: session.definitionHash,
      results: current.map((r) => ({
        stepId: r.stepId,
        resultId: r.id,
        status: r.status as ResultStatus,
        ...(r.runId !== undefined ? { runId: r.runId } : {}),
        ...(typeof r.value === 'object' && r.value !== null &&
        (r.value as { kind?: unknown }).kind === 'loop'
          ? { value: r.value }
          : {}),
        evidenceArtifactIds: (Array.isArray(r.evidence) ? r.evidence : [])
          .map((e) => (e as { artifactId?: string }).artifactId)
          .filter((id): id is string => id !== undefined),
      })),
      punch: this.#repo
        .listPunchItems()
        .filter((p) => (p.source as { sessionId?: string } | undefined)?.sessionId === session.id)
        .map((p) => ({
          id: p.id,
          severity: p.severity,
          status: p.status,
          ...((p.waiver as { expires?: string } | undefined)?.expires !== undefined
            ? { waiverExpires: (p.waiver as { expires: string }).expires }
            : {}),
        })),
      witness,
    });
  }

  /** Checklist cổng complete/sign chi tiết từng mục. */
  async gate(sessionId: string, target: 'complete' | 'sign'): Promise<FatGateDto> {
    const session = this.#sessionOrFail(sessionId);
    const snapshot = await this.#snapshot(session);
    const { detail, coverage } = this.#gateDetail(session, snapshot, target);
    const contentHash = this.#contentHash(session, snapshot);
    return {
      sessionId,
      target,
      state: session.state,
      ok: detail.ok,
      items: detail.items.map((i) => ({ id: i.id, ok: i.ok, diagnostics: i.diagnostics })),
      diagnostics: detail.diagnostics,
      witnessCoveredStepIds: coverage.coveredStepIds,
      witnessMissingStepIds: coverage.missingStepIds,
      ...(contentHash !== undefined ? { contentHash } : {}),
      statementVersion: FAT_STATEMENT_VERSION,
      statement: FAT_STATEMENT,
    };
  }

  /** Hoàn tất phiên qua checklist cổng complete. */
  async completeSession(sessionId: string, actor: FatActor): Promise<FatSessionDetailDto> {
    if (actor.role !== 'engineer') {
      fail(403, 'FAT-E019', `vai ${actor.role} không hoàn tất phiên FAT được — chỉ engineer`);
    }
    const gate = await this.gate(sessionId, 'complete');
    if (!gate.ok) throw new FatServiceError(422, gate.diagnostics);
    return this.transitionSession(sessionId, 'completed', actor);
  }

  #toSignatureDto(s: SignatureRecord, current: boolean): FatSignatureDto {
    return {
      id: s.id, sessionId: s.sessionId, name: s.name, role: s.role,
      ...(s.company !== undefined ? { company: s.company } : {}),
      at: s.at, statement: s.statement, hash: s.hash,
      ...(s.contentHash !== undefined ? { contentHash: s.contentHash } : {}),
      ...(s.statementVersion !== undefined ? { statementVersion: s.statementVersion } : {}),
      ...(s.supersedesId !== undefined ? { supersedesId: s.supersedesId } : {}),
      current,
    };
  }

  listSignatures(sessionId: string): FatSignatureDto[] {
    const all = this.#repo.listSignatures(sessionId);
    const currentIds = new Set(currentSignatures(all).map((s) => s.id));
    return all.map((s) => this.#toSignatureDto(s, currentIds.has(s.id)));
  }

  /**
   * Ký lite: engineer/witness tự ký vai mình trên content hash hiện
   * tại; đủ hai vai cùng hash → signed trong cùng giao dịch. Hash
   * lệch với chữ ký vai kia còn hiệu lực → FAT-E025.
   */
  async signSession(
    sessionId: string,
    body: FatSignBody,
    actor: FatActor,
  ): Promise<FatSignDto> {
    if (actor.role !== 'engineer' && actor.role !== 'witness') {
      fail(403, 'FAT-E024', `vai ${actor.role} không ký FAT được — chỉ engineer và witness tự ký vai mình`);
    }
    const signerName = body.name.trim();
    if (signerName === '') {
      fail(422, 'FAT-E024', 'ký lite bắt buộc tên người ký không rỗng');
    }
    if (
      body.statementVersion !== undefined &&
      body.statementVersion !== FAT_STATEMENT_VERSION
    ) {
      fail(
        422, 'FAT-E024',
        `statement_version ${String(body.statementVersion)} khác bản hiện hành ${String(FAT_STATEMENT_VERSION)} — đọc lại tuyên bố ký lite rồi ký`,
      );
    }
    const session = this.#sessionOrFail(sessionId);
    const snapshot = await this.#snapshot(session);
    const { detail } = this.#gateDetail(session, snapshot, 'sign');
    if (!detail.ok) throw new FatServiceError(422, detail.diagnostics);
    const contentHash = this.#contentHash(session, snapshot);
    if (contentHash === undefined) {
      fail(422, 'FAT-E010', `phiên ${sessionId} chưa gắn baseline/definition hash — không tính content hash ký được`);
    }
    const existing = this.#repo.listSignatures(sessionId);
    const check = checkSignLite({
      actor: { name: signerName, role: actor.role },
      contentHash,
      signatures: existing,
    });
    if (check.diagnostics.length > 0) throw new FatServiceError(422, check.diagnostics);
    const sameRole = currentSignatures(existing).find((s) => s.role === actor.role);
    const rec: SignatureRecord = {
      id: newRecordId('sig'),
      sessionId,
      name: signerName,
      role: actor.role,
      ...(body.company !== undefined ? { company: body.company } : {}),
      at: this.#iso(),
      statement: FAT_STATEMENT,
      hash: contentHash,
      contentHash,
      statementVersion: FAT_STATEMENT_VERSION,
      ...(sameRole !== undefined ? { supersedesId: sameRole.id } : {}),
    };
    this.#repo.transaction(() => {
      const fresh = this.#sessionOrFail(sessionId);
      if (fresh.state !== 'completed') {
        fail(409, 'FAT-E024', `phiên ${sessionId} đang ${fresh.state} — chỉ ký khi completed`);
      }
      // Hash tính lại trong giao dịch: nội dung đổi giữa lúc kiểm và
      // ghi thì chặn, không ký trên nội dung đã khác.
      if (this.#contentHash(fresh, snapshot) !== contentHash) {
        fail(409, 'FAT-E025', 'nội dung phiên vừa đổi — content hash không còn khớp, đọc lại cổng ký rồi ký lại');
      }
      const { detail: freshGate } = this.#gateDetail(fresh, snapshot, 'sign');
      if (!freshGate.ok) throw new FatServiceError(422, freshGate.diagnostics);
      this.#repo.insertSignature(rec);
      this.#audit(actor, 'fat.sign', rec.id, {
        sessionId, role: actor.role, name: signerName, contentHash,
        statementVersion: FAT_STATEMENT_VERSION,
      });
      if (check.complete) {
        this.#repo.updateFatSessionState(sessionId, 'signed');
        this.#audit(actor, 'fat.session.signed', sessionId, { contentHash });
      }
    });
    this.#publish?.(`fat:${sessionId}`, 'fat.sign', {
      sessionId, signatureId: rec.id, role: actor.role, signed: check.complete, contentHash,
    });
    if (check.complete) {
      this.#publish?.(`fat:${sessionId}`, 'fat.session', { sessionId, state: 'signed' });
    }
    const after = this.#sessionOrFail(sessionId);
    return {
      signature: this.#toSignatureDto(rec, true),
      signatures: this.listSignatures(sessionId),
      signed: after.state === 'signed',
      contentHash,
      statementVersion: FAT_STATEMENT_VERSION,
      sessionState: after.state,
    };
  }

  /**
   * Phiên delta từ phiên cha completed/signed/closed: bước
   * fail/deferred/punch mở + impact khai tường minh, gắn baseline
   * đích khóa + cây sạch, sẵn sàng chạy (ready).
   */
  async createDelta(
    parentSessionId: string,
    body: FatDeltaBody,
    actor: FatActor,
  ): Promise<FatDeltaDto> {
    if (actor.role !== 'engineer') {
      fail(403, 'FAT-E019', `vai ${actor.role} không tạo phiên delta được — chỉ engineer`);
    }
    const parent = this.#sessionOrFail(parentSessionId);
    if (!['completed', 'signed', 'closed'].includes(parent.state)) {
      fail(
        409, 'FAT-E027',
        `phiên cha ${parentSessionId} đang ${parent.state} — delta tạo từ phiên completed/signed/closed`,
      );
    }
    const snapshot = await this.#snapshot(parent);
    const current = new Map(
      this.#repo.currentFatResults(parentSessionId).map((r) => [r.stepId, r]),
    );
    const punchByStep = new Map<string, string[]>();
    const expiredWaivedSteps = new Set<string>();
    for (const punch of this.#repo.listPunchItems()) {
      const source = punch.source as { sessionId?: string; stepId?: string } | undefined;
      if (source?.sessionId === parentSessionId && source.stepId !== undefined) {
        punchByStep.set(source.stepId, [...(punchByStep.get(source.stepId) ?? []), punch.status]);
        const waiver = punch.waiver as { expires?: string } | undefined;
        if (punch.status === 'waived' && waiverExpired(waiver?.expires, this.#iso())) {
          expiredWaivedSteps.add(source.stepId);
        }
      }
    }
    const selection = selectDeltaSteps(
      snapshot.steps.map((step) => ({
        step,
        ...(current.get(step.id) !== undefined
          ? { currentStatus: current.get(step.id)?.status as ResultStatus }
          : {}),
        punchStatuses: punchByStep.get(step.id) ?? [],
        ...(expiredWaivedSteps.has(step.id) ? { expiredWaivedPunch: true } : {}),
      })),
      body.impactStepIds ?? [],
    );
    if (selection.diagnostics.length > 0) {
      throw new FatServiceError(422, selection.diagnostics);
    }
    // Tiền kiểm baseline đích trước khi tạo phiên/artifact mồ côi.
    const { id: baselineId } = this.#assertReadyBaseline(body.baselineId);
    const selected = new Set(selection.stepIds);
    const deltaSnapshot: ExpandedProcedure = {
      ...snapshot,
      steps: snapshot.steps.filter((s) => selected.has(s.id)),
    };
    const artifact = await this.#artifacts.put(JSON.stringify(deltaSnapshot, null, 2), {
      kind: 'fat-snapshot',
      mime: 'application/json',
      meta: {
        procedureId: parent.procedureId,
        version: parent.procedureVersion ?? null,
        hash: parent.procedureHash ?? null,
        deltaOf: parentSessionId,
        selectedStepIds: selection.stepIds,
      },
    });
    const rec: FatSessionRecord = {
      id: newRecordId('fat'),
      procedureId: parent.procedureId,
      ...(parent.procedureVersion !== undefined
        ? { procedureVersion: parent.procedureVersion }
        : {}),
      kind: parent.kind,
      state: 'draft',
      participants: parent.participants ?? [],
      ...(parent.procedureHash !== undefined ? { procedureHash: parent.procedureHash } : {}),
      snapshotArtifact: artifact.id,
      parentSessionId,
      createdBy: actor.actor,
    };
    this.#repo.transaction(() => {
      this.#repo.insertFatSession(rec);
      this.#audit(actor, 'fat.delta.created', rec.id, {
        parentSessionId, selectedStepIds: selection.stepIds, reasons: selection.reasons,
      });
    });
    const detail = await this.readySession(rec.id, baselineId, actor);
    this.#publish?.(`fat:${parentSessionId}`, 'fat.delta', {
      parentSessionId, sessionId: rec.id, selectedStepIds: selection.stepIds,
    });
    return {
      session: detail,
      parentSessionId,
      selectedStepIds: selection.stepIds,
      reasons: selection.reasons,
    };
  }

  /**
   * Retest punch qua phiên delta: chưa có delta thì tạo (bước của
   * punch + fail/punch mở), bước retest đã pass hiện hành thì punch
   * verified ngay; chưa pass thì trả phiên/bước để engineer chạy.
   */
  async retestPunch(
    punchId: string,
    body: FatRetestBody,
    actor: FatActor,
  ): Promise<FatRetestDto> {
    if (actor.role !== 'engineer') {
      fail(403, 'PUN-E005', `vai ${actor.role} không retest punch được — chỉ engineer`);
    }
    const punch = this.#repo.getPunchItem(punchId);
    if (punch === undefined) fail(404, 'PUN-E004', `punch '${punchId}' không tìm thấy`);
    const waiver = punch.waiver as { expires?: string } | undefined;
    const waivedExpired =
      punch.status === 'waived' && waiverExpired(waiver?.expires, this.#iso());
    if (['verified', 'closed'].includes(punch.status) || (punch.status === 'waived' && !waivedExpired)) {
      fail(409, 'FAT-E028', `punch ${punchId} đang ${punch.status} — không retest được nữa`);
    }
    const source = punch.source as { sessionId?: string; stepId?: string } | undefined;
    if (source?.sessionId === undefined || source.stepId === undefined) {
      fail(422, 'FAT-E028', `punch ${punchId} không gắn session/step nguồn — retest cần punch sinh từ bước FAT`);
    }
    const parentSessionId = source.sessionId;
    const stepId = source.stepId;
    let deltaId = body.sessionId;
    if (deltaId !== undefined) {
      const delta = this.#sessionOrFail(deltaId);
      if (delta.parentSessionId !== parentSessionId) {
        fail(422, 'FAT-E028', `phiên ${deltaId} không phải delta của phiên nguồn ${parentSessionId} của punch`);
      }
      const deltaSnapshot = await this.#snapshot(delta);
      if (!deltaSnapshot.steps.some((s) => s.id === stepId)) {
        fail(422, 'FAT-E028', `phiên delta ${deltaId} không chứa bước ${stepId} của punch`);
      }
    } else {
      const existing = this.#repo
        .listFatSessions()
        .filter((s) => s.parentSessionId === parentSessionId)
        .at(-1);
      if (existing !== undefined) {
        const existingSnapshot = await this.#snapshot(existing).catch(() => undefined);
        if (existingSnapshot?.steps.some((s) => s.id === stepId)) deltaId = existing.id;
      }
      if (deltaId === undefined) {
        const created = await this.createDelta(
          parentSessionId,
          {
            ...(body.baselineId !== undefined ? { baselineId: body.baselineId } : {}),
            impactStepIds: [stepId],
          },
          actor,
        );
        deltaId = created.session.id;
      }
    }
    const result = this.#repo
      .currentFatResults(deltaId)
      .find((r) => r.stepId === stepId && r.status === 'pass');
    let verified = false;
    if (result !== undefined) {
      this.#repo.transaction(() => {
        verified = this.#verifyPunchFromRetest(punchId, deltaId, stepId, result.id, actor);
      });
    }
    this.#repo.transaction(() => {
      this.#audit(actor, 'fat.punch.retest', punchId, {
        sessionId: deltaId, stepId, verified,
        ...(result !== undefined ? { resultId: result.id } : {}),
      });
    });
    this.#publish?.(`fat:${deltaId}`, 'fat.punch', { punchId, retest: true, verified });
    return {
      punch: this.getPunch(punchId),
      sessionId: deltaId,
      stepId,
      verified,
      ...(result !== undefined ? { resultId: result.id } : {}),
    };
  }

  /** Đưa punch qua FSM tới verified bằng bằng chứng retest pass. */
  #verifyPunchFromRetest(
    punchId: string,
    sessionId: string,
    stepId: string,
    resultId: string,
    actor: FatActor,
  ): boolean {
    const punch = this.#repo.getPunchItem(punchId);
    if (punch === undefined || ['verified', 'closed'].includes(punch.status)) {
      return false;
    }
    const waiver = punch.waiver as { expires?: string } | undefined;
    if (punch.status === 'waived' && !waiverExpired(waiver?.expires, this.#iso())) {
      return false;
    }
    const path: Record<string, string[]> = {
      open: ['in-progress', 'fixed', 'verified'],
      'in-progress': ['fixed', 'verified'],
      fixed: ['verified'],
      // Waiver hết hạn: mở lại theo FSM punch rồi verified bằng
      // bằng chứng retest pass (gate P6.3.8).
      waived: ['open', 'in-progress', 'fixed', 'verified'],
    };
    for (const to of path[punch.status] ?? []) {
      this.#repo.updatePunchItem(
        punchId, { status: to }, actor.actor, actor.role, to,
      );
    }
    this.#repo.appendPunchHistory(punchId, actor.actor, actor.role, 'retest-verified', {
      sessionId, stepId, resultId,
    });
    this.#audit(actor, 'fat.punch.verified', punchId, { sessionId, stepId, resultId });
    return true;
  }

  /**
   * Kết quả pass trong phiên delta tự verified punch liên kết bước ở
   * phiên cha (retest pass → verified, P6.3.8 Q3=A). Gọi trong cùng
   * giao dịch ghi kết quả.
   */
  #verifyRetestPunches(
    sessionId: string,
    stepId: string,
    resultId: string,
    actor: FatActor,
  ): void {
    const session = this.#repo.getFatSession(sessionId);
    if (session?.parentSessionId === undefined) return;
    for (const punch of this.#repo.listPunchItems()) {
      const source = punch.source as { sessionId?: string; stepId?: string } | undefined;
      if (source?.sessionId === session.parentSessionId && source.stepId === stepId) {
        this.#verifyPunchFromRetest(punch.id, sessionId, stepId, resultId, actor);
      }
    }
  }

  createDeviation(
    sessionId: string,
    stepId: string,
    reason: string,
    actor: FatActor,
  ): FatDeviationDto {
    const session = this.#sessionOrFail(sessionId);
    if (session.state !== 'running' && session.state !== 'completed') {
      fail(409, 'FAT-E017', `phiên ${sessionId} đang ${session.state} — deviation chỉ tạo khi running/completed`);
    }
    const current = this.#repo.currentFatResults(sessionId).find((r) => r.stepId === stepId);
    if (current === undefined) {
      fail(422, 'FAT-E017', `bước ${stepId} chưa có kết quả hiện hành để tạo deviation`);
    }
    const pending = this.#repo
      .listFatDeviations(sessionId)
      .some((d) => d.stepId === stepId && d.decision === undefined);
    if (pending) fail(409, 'FAT-E017', `bước ${stepId} đã có deviation chờ duyệt`);
    const rec: FatDeviationRecord = {
      id: newRecordId('dev'),
      sessionId,
      stepId,
      resultId: (current).id,
      reason,
      createdBy: actor.actor,
      createdRole: actor.role,
      created: this.#iso(),
    };
    this.#repo.transaction(() => {
      this.#repo.insertFatDeviation(rec);
      this.#audit(actor, 'fat.deviation.created', rec.id, { sessionId, stepId });
    });
    this.#publish?.(`fat:${sessionId}`, 'fat.deviation', { sessionId, stepId, deviationId: rec.id });
    return this.#toDeviationDto(rec);
  }

  decideDeviation(
    deviationId: string,
    decision: 'approved' | 'rejected',
    reason: string | undefined,
    actor: FatActor,
  ): FatDeviationDto {
    const deviation = this.#repo.getFatDeviation(deviationId);
    if (deviation === undefined) fail(404, 'FAT-E017', `deviation '${deviationId}' không tìm thấy`);
    const devSession = this.#repo.getFatSession(deviation.sessionId);
    if (devSession !== undefined && devSession.state !== 'running' && devSession.state !== 'completed') {
      fail(409, 'FAT-E017', `phiên ${deviation.sessionId} đang ${devSession.state} — không duyệt deviation sau khi đóng/ký`);
    }
    const diagnostics = checkDeviationDecision(deviation, actor);
    if (diagnostics.length > 0) throw new FatServiceError(422, diagnostics);
    this.#repo.transaction(() => {
      this.#repo.decideFatDeviation(deviationId, decision, actor.actor, actor.role, this.#iso(), reason);
      this.#audit(actor, `fat.deviation.${decision}`, deviationId, {
        sessionId: (deviation).sessionId,
        stepId: (deviation).stepId,
      });
    });
    this.#publish?.(
      `fat:${(deviation).sessionId}`,
      'fat.deviation',
      { deviationId, decision },
    );
    return this.#toDeviationDto(this.#repo.getFatDeviation(deviationId) as FatDeviationRecord);
  }

  async exportSession(id: string): Promise<Record<string, unknown>> {
    const detail = await this.sessionDetail(id);
    const session = this.#sessionOrFail(id);
    const baseline =
      session.baselineId !== undefined ? this.#repo.getBaseline(session.baselineId) : undefined;
    const punch = this.#repo
      .listPunchItems()
      .filter((p) => (p.source as { sessionId?: string } | undefined)?.sessionId === id)
      .map((p) => this.#toPunchDto(p));
    return {
      format: 'vcs-fat-session-export',
      version: 1,
      exportedAt: this.#iso(),
      session: detail,
      baseline:
        baseline === undefined
          ? null
          : {
              id: baseline.id, label: baseline.label, locked: baseline.locked,
              definitionHash: baseline.definitionHash ?? null,
              projectHash: baseline.projectHash,
            },
      punch,
      note: 'Export JSON phiên FAT (P6.3.7); gói FAT đầy đủ + báo cáo ở P6.3.9. Mẫu FAT công ty thật chưa có (X-009).',
    };
  }

  // --- Punch -----------------------------------------------------------------------

  #toPunchDto(p: PunchItemRecord, withHistory = false): FatPunchDto {
    const waiver = p.waiver as { expires?: string } | undefined;
    return {
      id: p.id,
      title: p.title,
      ...(p.description !== undefined ? { description: p.description } : {}),
      severity: p.severity,
      status: p.status,
      ...(p.source !== undefined ? { source: p.source } : {}),
      ...(p.assignee !== undefined ? { assignee: p.assignee } : {}),
      ...(p.due !== undefined ? { due: p.due } : {}),
      created: p.created,
      ...(p.closed !== undefined ? { closed: p.closed } : {}),
      evidence: p.evidence ?? [],
      ...(p.waiver !== undefined ? { waiver: p.waiver } : {}),
      waiverExpired: p.status === 'waived' && waiverExpired(waiver?.expires, this.#iso()),
      ...(withHistory
        ? {
            history: this.#repo.listPunchHistory(p.id).map((h) => ({
              id: h.id, at: h.at, actor: h.actor, role: h.role, action: h.action,
              ...(h.detail !== undefined ? { detail: h.detail } : {}),
            })),
          }
        : {}),
    };
  }

  listPunch(filter?: { status?: string; severity?: string }): FatPunchDto[] {
    return this.#repo
      .listPunchItems(filter?.status)
      .filter((p) => filter?.severity === undefined || p.severity === filter.severity)
      .map((p) => this.#toPunchDto(p));
  }

  getPunch(id: string): FatPunchDto {
    const punch = this.#repo.getPunchItem(id);
    if (punch === undefined) fail(404, 'PUN-E004', `punch '${id}' không tìm thấy`);
    return this.#toPunchDto(punch, true);
  }

  createPunch(body: FatPunchCreateBody, actor: FatActor): FatPunchDto {
    const { config } = this.punchConfig();
    if (!config.severities.some((s) => s.id === body.severity)) {
      fail(422, 'PUN-E004', `severity '${body.severity}' không thuộc cấu hình punch hiện hành`);
    }
    const rec: PunchItemRecord = {
      id: newRecordId('punch'),
      title: body.title,
      severity: body.severity,
      status: 'open',
      created: this.#iso(),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.assignee !== undefined ? { assignee: body.assignee } : {}),
      ...(body.due !== undefined ? { due: body.due } : {}),
      ...(body.source !== undefined ? { source: body.source } : {}),
    };
    this.#repo.transaction(() => {
      this.#repo.insertPunchItem(rec, actor.actor, actor.role);
      this.#audit(actor, 'fat.punch.created', rec.id, { severity: rec.severity, title: rec.title });
    });
    const sessionId = body.source?.sessionId;
    if (sessionId !== undefined) {
      this.#publish?.(`fat:${sessionId}`, 'fat.punch', { punchId: rec.id, status: 'open' });
    }
    return this.#toPunchDto(rec, true);
  }

  transitionPunch(id: string, body: FatPunchTransitionBody, actor: FatActor): FatPunchDto {
    const punch = this.#repo.getPunchItem(id);
    if (punch === undefined) fail(404, 'PUN-E004', `punch '${id}' không tìm thấy`);
    const p = punch;
    if (!canTransitionPunch(p.status as PunchStatus, body.to)) {
      fail(409, 'PUN-E002', `punch ${id} ${p.status} → ${body.to} không hợp FSM open→in-progress→fixed→verified→closed (+waived)`);
    }
    if (body.to === 'waived') {
      const diagnostics = checkWaiver({
        ...(body.reason !== undefined ? { reason: body.reason } : {}),
        ...(body.expires !== undefined ? { expires: body.expires } : {}),
        role: actor.role,
        nowIso: this.#iso(),
      });
      if (diagnostics.length > 0) throw new FatServiceError(422, diagnostics);
    }
    this.#repo.transaction(() => {
      this.#repo.updatePunchItem(
        id,
        {
          status: body.to,
          ...(body.assignee !== undefined ? { assignee: body.assignee } : {}),
          ...(body.due !== undefined ? { due: body.due } : {}),
          closed: body.to === 'closed' ? this.#iso() : undefined,
          ...(body.to === 'waived'
            ? {
                waiver: {
                  reason: body.reason, expires: body.expires,
                  by: actor.actor, role: actor.role, at: this.#iso(),
                },
              }
            : {}),
        },
        actor.actor,
        actor.role,
        body.to,
      );
      this.#audit(actor, `fat.punch.${body.to}`, id, {
        from: p.status,
        ...(body.reason !== undefined ? { reason: body.reason } : {}),
      });
    });
    const sessionId = (p.source as { sessionId?: string } | undefined)?.sessionId;
    if (sessionId !== undefined) {
      this.#publish?.(`fat:${sessionId}`, 'fat.punch', { punchId: id, status: body.to });
    }
    return this.getPunch(id);
  }

  commentPunch(id: string, comment: string, actor: FatActor): FatPunchDto {
    if (this.#repo.getPunchItem(id) === undefined) fail(404, 'PUN-E004', `punch '${id}' không tìm thấy`);
    this.#repo.transaction(() => {
      this.#repo.appendPunchHistory(id, actor.actor, actor.role, 'comment', { comment });
      this.#audit(actor, 'fat.punch.comment', id, {});
    });
    return this.getPunch(id);
  }

  async addPunchEvidence(id: string, input: FatEvidenceInput, actor: FatActor): Promise<FatPunchDto> {
    const punch = this.#repo.getPunchItem(id);
    if (punch === undefined) fail(404, 'PUN-E004', `punch '${id}' không tìm thấy`);
    const ref = await this.uploadEvidence(input, actor);
    const existing = Array.isArray((punch).evidence)
      ? ((punch).evidence as unknown[])
      : [];
    this.#repo.transaction(() => {
      this.#repo.updatePunchItem(
        id, { evidence: [...existing, ref] }, actor.actor, actor.role, 'evidence',
      );
      this.#audit(actor, 'fat.punch.evidence', id, { artifactId: ref.artifactId });
    });
    return this.getPunch(id);
  }

  dashboard(): FatDashboardDto {
    const counts = this.#repo.punchCounts();
    const openOf = (sev: string) =>
      (counts[sev]?.['open'] ?? 0) +
      (counts[sev]?.['in-progress'] ?? 0) +
      (counts[sev]?.['fixed'] ?? 0);
    const sessions = this.#repo.listFatSessions();
    return {
      procedures: this.#procedureFiles().length,
      sessions: sessions.length,
      runningSessions: sessions.filter((s) => s.state === 'running').length,
      punchOpen: { A: openOf('A'), B: openOf('B'), C: openOf('C') },
      punchWaivedExpired: this.#repo
        .listPunchItems('waived')
        .filter((p) => waiverExpired((p.waiver as { expires?: string } | undefined)?.expires, this.#iso()))
        .length,
    };
  }
}
