// ReportService — @vcs/server (M6 §9.11, P6.3.9 Q1–Q3=A
// docs/plans/P6.3.9.md): gom dữ liệu thật (phiên FAT snapshot/kết
// quả hiện hành+lịch sử/punch/deviation/witness/signatures/baseline/
// evidence, run, coverage, design review, consistency,
// traceability) thành ReportDocument @vcs/report; HTML gốc/XLSX/
// JSON/JUnit/PDF Chromium tùy chọn (không có → RPT-E004 + hướng dẫn
// Ctrl+P, không PDF giả); artifact + audit report.built/
// fat.package.built/package.verified; gói FAT ZIP v1 + verify.
// Vai ép ở service + routes: engineer sinh/đóng/verify, witness
// xem/tải/verify, instructor xem/tải, trainee 403.

import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import type { ExpandedProcedure } from '@vcs/fat';
import {
  DEFAULT_REPORT_TEMPLATE,
  REPORT_KINDS,
  buildEquivalencePackage,
  buildMutationPackage,
  buildFatPackage,
  buildTraceabilityDocument,
  evidencePackagePath,
  lt,
  parseReportTemplate,
  pkgDiag,
  renderReportHtml,
  renderReportJUnit,
  renderReportJson,
  renderReportXlsx,
  renderTableXlsx,
  reportContentHash,
  reportKindInfo,
  rptDiag,
  sha256Hex,
  verifyFatPackage,
  PackageError,
  type FatPackageBaseline,
  type FatPackageEvidenceInput,
  type ReportDocument,
  type ReportEvidence,
  type ReportSection,
  type ReportTable,
  type ReportTemplate,
} from '@vcs/report';
import type {
  Diagnostic,
  FatPackageBuildBody,
  FatPackageDto,
  FatPunchDto,
  FatSessionDetailDto,
  PackageVerifyDto,
  ReportBuildBody,
  ReportBuildDto,
  ReportFormat,
  ReportHistoryItemDto,
  ReportKind,
  ReportLanguage,
  ReportTemplatesDto,
  Role,
} from '@vcs/schemas';
import type { ArtifactStore, BaselineRecord, StoreRepo } from '@vcs/store';
import type { ConsistencyService } from './consistency-service.js';
import type { DesignReviewService } from './design-review-service.js';
import type { FatService } from './fat-service.js';
import type { EquivalenceService } from './equivalence-service.js';
import type { MutationService } from './mutation-service.js';
import { VERSION } from './version.js';
import type { VerifyService } from './verify-service.js';

const execFileAsync = promisify(execFile);

export class ReportServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    super(diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
    this.name = 'ReportServiceError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
  get diagnostic(): Diagnostic {
    return this.diagnostics[0] as Diagnostic;
  }
}

export interface ReportActor {
  actor: string;
  role: Role;
}

export interface ReportDownload {
  bytes: Buffer;
  mime: string;
  filename: string;
}

const FORMAT_MIME: Record<ReportFormat, string> = {
  html: 'text/html; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  json: 'application/json',
  junit: 'application/xml',
  pdf: 'application/pdf',
};
const FORMAT_EXT: Record<ReportFormat, string> = {
  html: 'html',
  xlsx: 'xlsx',
  json: 'json',
  junit: 'xml',
  pdf: 'pdf',
};
/** Trần zip verify qua API: body base64 64MB ≈ zip 48MB. */
export const MAX_VERIFY_ZIP_BYTES = 48 * 1024 * 1024;

const LIMITATIONS = [
  lt(
    'Chữ ký lite trong VCS không phải chữ ký PKI pháp lý (D-018 chưa chốt); khung ký tay ở mục chữ ký.',
    'Lite signatures in VCS are not legal PKI signatures (D-018 open); hand-signature boxes are in the signatures section.',
  ),
  lt(
    'Mẫu FAT công ty thật chưa đối chiếu (X-009 chưa có mẫu) — cấu trúc báo cáo theo spec M6 §9.11/fixture tổng hợp.',
    'Company FAT template not yet reconciled (X-009 sample missing) — report structure follows M6 spec §9.11/synthetic fixture.',
  ),
];

function fail(status: number, code: string, message: string): never {
  const diag = code.startsWith('PKG-') ? pkgDiag(code, message) : rptDiag(code, message);
  throw new ReportServiceError(status, [diag]);
}

function cell(value: unknown): string | number | boolean | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return JSON.stringify(value);
}

export class ReportService {
  readonly dir: string;
  readonly #repo: StoreRepo;
  readonly #artifacts: ArtifactStore;
  readonly #fat: FatService;
  readonly #equivalence: EquivalenceService | undefined;
  readonly #mutation: MutationService | undefined;
  readonly #verify: VerifyService;
  readonly #designReview: DesignReviewService;
  readonly #consistency: ConsistencyService;
  readonly #now: () => Date;
  readonly #chromiumPath: string | undefined;

  constructor(
    dir: string,
    deps: {
      repo: StoreRepo;
      artifacts: ArtifactStore;
      fat: FatService;
      equivalence?: EquivalenceService;
      mutation?: MutationService;
      verify: VerifyService;
      designReview: DesignReviewService;
      consistency: ConsistencyService;
      now?: () => Date;
      /** Ép đường Chromium (test); undefined = tự dò môi trường. */
      chromiumPath?: string;
    },
  ) {
    this.dir = dir;
    this.#repo = deps.repo;
    this.#artifacts = deps.artifacts;
    this.#fat = deps.fat;
    this.#equivalence = deps.equivalence;
    this.#mutation = deps.mutation;
    this.#verify = deps.verify;
    this.#designReview = deps.designReview;
    this.#consistency = deps.consistency;
    this.#now = deps.now ?? (() => new Date());
    this.#chromiumPath = deps.chromiumPath;
  }

  #iso(): string {
    return this.#now().toISOString();
  }

  #audit(actor: ReportActor, action: string, entity: string, detail?: unknown): void {
    this.#repo.appendAudit({
      actor: actor.actor,
      role: actor.role,
      action,
      entity,
      ...(detail !== undefined ? { detail } : {}),
    });
  }

  #projectName(): string {
    try {
      const parsed = parseYaml(readFileSync(join(this.dir, 'vcs.project.yaml'), 'utf8')) as {
        name?: unknown;
      } | null;
      if (typeof parsed?.name === 'string' && parsed.name !== '') return parsed.name;
    } catch {
      // Thiếu/hỏng project file: dùng tên thư mục, không bịa tên.
    }
    return basename(resolve(this.dir));
  }

  /** Mẫu dự án reports/template.yaml hoặc core-reports mặc định. */
  template(): { template: ReportTemplate; source: string; diagnostics: Diagnostic[] } {
    const path = join(this.dir, 'reports', 'template.yaml');
    if (!existsSync(path)) {
      return { template: DEFAULT_REPORT_TEMPLATE, source: 'core-reports', diagnostics: [] };
    }
    const parsed = parseReportTemplate(readFileSync(path, 'utf8'));
    if (parsed.template === undefined) {
      throw new ReportServiceError(422, parsed.diagnostics);
    }
    return { template: parsed.template, source: 'reports/template.yaml', diagnostics: [] };
  }

  #templateFor(language: ReportLanguage | undefined): {
    template: ReportTemplate;
    source: string;
  } {
    const { template, source } = this.template();
    return {
      template: language !== undefined ? { ...template, language } : template,
      source,
    };
  }

  /** Dò Chromium headless: env VCS_CHROMIUM_PATH → PATH → cache Playwright. */
  pdfStatus(): { available: boolean; detail: string; path?: string } {
    const candidates: string[] = [];
    // Ép đường (test/operator): chỉ xét đúng binary đó, không dò thêm.
    if (this.#chromiumPath !== undefined) candidates.push(this.#chromiumPath);
    else {
    const envPath = process.env['VCS_CHROMIUM_PATH'];
    if (envPath !== undefined && envPath !== '') candidates.push(envPath);
    const win = process.platform === 'win32';
    const exeNames = win
      ? ['chrome.exe', 'chromium.exe', 'google-chrome.exe']
      : ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable'];
    for (const dir of (process.env['PATH'] ?? '').split(delimiter)) {
      if (dir === '') continue;
      for (const name of exeNames) candidates.push(join(dir, name));
    }
    const pwCache = win
      ? join(homedir(), 'AppData', 'Local', 'ms-playwright')
      : join(homedir(), '.cache', 'ms-playwright');
    try {
      for (const entry of readdirSync(pwCache).sort().reverse()) {
        if (!entry.startsWith('chromium')) continue;
        if (win) {
          candidates.push(join(pwCache, entry, 'chrome-win', 'chrome.exe'));
          candidates.push(join(pwCache, entry, 'chrome-win', 'headless_shell.exe'));
        } else {
          candidates.push(join(pwCache, entry, 'chrome-linux', 'chrome'));
          candidates.push(join(pwCache, entry, 'chrome-linux', 'headless_shell'));
        }
      }
    } catch {
      // Không có cache Playwright — bình thường.
    }
    }
    for (const candidate of candidates) {
      try {
        if (existsSync(candidate) && statSync(candidate).isFile()) {
          return {
            available: true,
            detail: `Chromium headless: ${candidate}`,
            path: candidate,
          };
        }
      } catch {
        // Ứng viên hỏng: thử ứng viên kế.
      }
    }
    return {
      available: false,
      detail:
        'Không có Chromium headless trong môi trường — tải HTML rồi Ctrl+P → Save as PDF (không PDF giả)',
    };
  }

  async #renderPdf(html: string): Promise<Buffer> {
    const status = this.pdfStatus();
    if (!status.available || status.path === undefined) {
      fail(422, 'RPT-E004', status.detail);
    }
    const work = await mkdtemp(join(tmpdir(), 'vcs-report-pdf-'));
    try {
      const htmlPath = join(work, 'report.html');
      const pdfPath = join(work, 'report.pdf');
      await writeFile(htmlPath, html, 'utf8');
      await execFileAsync(
        status.path,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--no-pdf-header-footer',
          `--print-to-pdf=${pdfPath}`,
          pathToFileURL(htmlPath).href,
        ],
        { timeout: 60_000 },
      );
      const pdf = await readFile(pdfPath);
      if (!pdf.subarray(0, 4).equals(Buffer.from('%PDF'))) {
        fail(422, 'RPT-E004', 'Chromium không sinh PDF hợp lệ — tải HTML rồi Ctrl+P → Save as PDF');
      }
      return pdf;
    } catch (err) {
      if (err instanceof ReportServiceError) throw err;
      fail(
        422,
        'RPT-E004',
        `Chromium headless lỗi: ${err instanceof Error ? err.message : String(err)} — tải HTML rồi Ctrl+P → Save as PDF`,
      );
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  async templates(): Promise<ReportTemplatesDto> {
    const { template, source, diagnostics } = this.template();
    const sessions = await this.#fat.listSessions();
    const runs = this.#repo.listRuns({ limit: 50 }).items;
    const pdf = this.pdfStatus();
    return {
      template: {
        source,
        documentNumber: template.documentNumber,
        revision: template.revision,
        language: template.language,
        paper: template.paper,
        logoText: template.logoText,
        diagnostics,
      },
      kinds: REPORT_KINDS.map((k) => ({
        kind: k.kind,
        available: k.available,
        ...(k.phase !== undefined ? { phase: k.phase } : {}),
        needsSource: k.needsSource,
      })),
      formats: ['html', 'xlsx', 'json', 'junit', 'pdf'],
      pdf: { available: pdf.available, detail: pdf.detail },
      sessions: sessions.map((s) => ({ id: s.id, procedureId: s.procedureId, state: s.state })),
      runs: runs.map((r) => ({
        id: r.id,
        status: r.status,
        ...(r.started !== undefined ? { started: r.started } : {}),
      })),
    };
  }

  // --- Gom document ------------------------------------------------------------

  async #fatDocument(
    sessionId: string,
    opts: { draft: boolean; kind?: 'fat' | 'loopcheck' | 'sat' },
  ): Promise<{ doc: ReportDocument; detail: FatSessionDetailDto; punch: FatPunchDto[] }> {
    let detail: FatSessionDetailDto;
    try {
      detail = await this.#fat.sessionDetail(sessionId);
    } catch (err) {
      fail(
        404,
        'RPT-E002',
        `phiên FAT '${sessionId}' không tìm thấy/không đọc được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    const docKind = opts.kind ?? 'fat';
    if (detail.kind !== docKind) {
      fail(
        400,
        'RPT-E002',
        `phiên ${sessionId} kind ${detail.kind} không khớp báo cáo ${docKind} — chọn đúng kind loopcheck|sat|fat`,
      );
    }
    const snapshot = detail.snapshot as ExpandedProcedure;
    const currentByStep = new Map(
      detail.results.filter((r) => r.current).map((r) => [r.stepId, r]),
    );
    const punch = this.#fat
      .listPunch()
      .filter((p) => (p.source as { sessionId?: string } | undefined)?.sessionId === sessionId);
    const punchByStep = new Map<string, FatPunchDto>();
    for (const p of punch) {
      const stepId = (p.source as { stepId?: string } | undefined)?.stepId;
      if (stepId !== undefined) punchByStep.set(stepId, p);
    }
    const gateComplete = await this.#fat.gate(sessionId, 'complete');
    const gateSign = await this.#fat.gate(sessionId, 'sign');
    const baseline =
      detail.baselineId !== undefined ? this.#repo.getBaseline(detail.baselineId) : undefined;

    const evidence: ReportEvidence[] = [];
    const seenEvidence = new Set<string>();
    for (const result of detail.results) {
      const refs = Array.isArray(result.evidence) ? result.evidence : [];
      for (const ref of refs as Array<Record<string, unknown>>) {
        const artifactId = ref['artifactId'];
        if (typeof artifactId !== 'string' || seenEvidence.has(artifactId)) continue;
        seenEvidence.add(artifactId);
        evidence.push({
          artifactId,
          name: typeof ref['name'] === 'string' ? ref['name'] : artifactId,
          mime: typeof ref['mime'] === 'string' ? ref['mime'] : 'application/octet-stream',
          size: typeof ref['size'] === 'number' ? ref['size'] : 0,
          sha256: artifactId,
          stepId: result.stepId,
        });
      }
    }

    const gateTable = (id: string, gate: typeof gateComplete): ReportTable => ({
      id,
      title: lt(`Cổng ${gate.target}`, `Gate ${gate.target}`),
      columns: [
        { key: 'item', label: lt('Mục', 'Item') },
        { key: 'ok', label: lt('Đạt', 'OK') },
        { key: 'detail', label: lt('Chi tiết', 'Detail') },
      ],
      rows: gate.items.map((item) => ({
        item: item.id,
        ok: item.ok,
        detail:
          item.diagnostics.length > 0
            ? item.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')
            : null,
      })),
    });

    const sections: ReportSection[] = [
      {
        id: 'gate',
        title: lt('Cổng hoàn tất/ký', 'Complete/sign gates'),
        paragraphs: [
          lt(
            `Phiên ${detail.id} · procedure ${snapshot.id} v${String(snapshot.version)} · trạng thái ${detail.state}${detail.invalidated ? ' · VÔ HIỆU (cây lệch baseline)' : ''}`,
            `Session ${detail.id} · procedure ${snapshot.id} v${String(snapshot.version)} · state ${detail.state}${detail.invalidated ? ' · INVALIDATED (tree drifted from baseline)' : ''}`,
          ),
        ],
        tables: [gateTable('gate-complete', gateComplete), gateTable('gate-sign', gateSign)],
        ...(baseline === undefined
          ? { missing: [lt('baseline của phiên (chưa gắn)', 'session baseline (not attached)')] }
          : {}),
      },
      {
        id: 'steps',
        title: lt('Bước và kết quả hiện hành', 'Steps and current results'),
        tables: [
          {
            id: 'steps',
            title: lt('Kết quả hiện hành từng bước', 'Current result per step'),
            columns: [
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'section', label: lt('Mục', 'Section') },
              { key: 'kind', label: lt('Loại', 'Kind') },
              { key: 'title', label: lt('Tiêu đề', 'Title') },
              { key: 'requirement', label: lt('Requirement', 'Requirement') },
              { key: 'status', label: lt('Trạng thái', 'Status') },
              { key: 'value', label: lt('Giá trị đo', 'Measured value'), numeric: true },
              { key: 'unit', label: lt('Đơn vị', 'Unit') },
              { key: 'min', label: lt('Min', 'Min'), numeric: true },
              { key: 'max', label: lt('Max', 'Max'), numeric: true },
              { key: 'runId', label: lt('Run', 'Run') },
              { key: 'runHash', label: lt('Run hash', 'Run hash') },
              { key: 'by', label: lt('Người ghi', 'Recorded by') },
              { key: 'at', label: lt('Thời điểm', 'At') },
              { key: 'evidence', label: lt('Evidence', 'Evidence') },
              { key: 'punch', label: lt('Punch', 'Punch') },
              { key: 'comment', label: lt('Ghi chú', 'Comment') },
            ],
            rows: snapshot.steps.map((step) => {
              const result = currentByStep.get(step.id);
              const run =
                result?.runId !== undefined ? this.#repo.getRun(result.runId) : undefined;
              const value =
                result?.value !== undefined &&
                typeof result.value === 'object' &&
                result.value !== null
                  ? (result.value as { value?: unknown }).value
                  : result?.value;
              const refs = Array.isArray(result?.evidence) ? result.evidence : [];
              return {
                stepId: step.id,
                section: `${step.sectionId} ${step.sectionTitle}`,
                kind: step.kind,
                title: step.title,
                requirement: step.requirement.length > 0 ? step.requirement.join(', ') : null,
                status: result?.status ?? 'notrun',
                value: typeof value === 'number' ? value : cell(value),
                unit: step.unit ?? null,
                min: step.min ?? null,
                max: step.max ?? null,
                runId: result?.runId ?? null,
                runHash: run?.resultsHash ?? null,
                by: result !== undefined ? `${result.byName} (${result.byRole})` : null,
                at: result?.at ?? null,
                evidence:
                  refs.length > 0
                    ? (refs as Array<Record<string, unknown>>)
                        .map((r) => `${String(r['name'])}#${String(r['artifactId']).slice(0, 12)}`)
                        .join(', ')
                    : null,
                punch: punchByStep.get(step.id)?.id ?? null,
                comment: result?.comment ?? null,
              };
            }),
          },
          {
            id: 'history',
            title: lt('Lịch sử kết quả (supersedes)', 'Result history (supersedes)'),
            columns: [
              { key: 'resultId', label: lt('Kết quả', 'Result') },
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'status', label: lt('Trạng thái', 'Status') },
              { key: 'current', label: lt('Hiện hành', 'Current') },
              { key: 'supersedesId', label: lt('Supersedes', 'Supersedes') },
              { key: 'by', label: lt('Người ghi', 'Recorded by') },
              { key: 'at', label: lt('Thời điểm', 'At') },
              { key: 'runId', label: lt('Run', 'Run') },
            ],
            rows: detail.results.map((r) => ({
              resultId: r.id,
              stepId: r.stepId,
              status: r.status,
              current: r.current,
              supersedesId: r.supersedesId ?? null,
              by: `${r.byName} (${r.byRole})`,
              at: r.at,
              runId: r.runId ?? null,
            })),
          },
        ],
      },
      {
        id: 'punch',
        title: lt('Punch / waiver', 'Punch / waivers'),
        tables: [
          {
            id: 'punch',
            title: lt('Punch liên quan phiên', 'Session punch items'),
            columns: [
              { key: 'id', label: lt('Punch', 'Punch') },
              { key: 'title', label: lt('Tiêu đề', 'Title') },
              { key: 'severity', label: lt('Mức', 'Severity') },
              { key: 'status', label: lt('Trạng thái', 'Status') },
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'assignee', label: lt('Người xử lý', 'Assignee') },
              { key: 'due', label: lt('Hạn', 'Due') },
              { key: 'waiver', label: lt('Waiver', 'Waiver') },
              { key: 'waiverExpired', label: lt('Waiver hết hạn', 'Waiver expired') },
            ],
            rows: punch.map((p) => ({
              id: p.id,
              title: p.title,
              severity: p.severity,
              status: p.status,
              stepId: (p.source as { stepId?: string } | undefined)?.stepId ?? null,
              assignee: p.assignee ?? null,
              due: p.due ?? null,
              waiver: cell(p.waiver),
              waiverExpired: p.waiverExpired,
            })),
          },
        ],
      },
      {
        id: 'deviation',
        title: lt('Deviation', 'Deviations'),
        tables: [
          {
            id: 'deviation',
            title: lt('Deviation trên kết quả', 'Result deviations'),
            columns: [
              { key: 'id', label: lt('Deviation', 'Deviation') },
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'resultId', label: lt('Kết quả gốc', 'Original result') },
              { key: 'reason', label: lt('Lý do', 'Reason') },
              { key: 'createdBy', label: lt('Người tạo', 'Created by') },
              { key: 'decision', label: lt('Quyết định', 'Decision') },
              { key: 'decidedBy', label: lt('Người duyệt', 'Decided by') },
            ],
            rows: detail.deviations.map((d) => ({
              id: d.id,
              stepId: d.stepId,
              resultId: d.resultId,
              reason: d.reason,
              createdBy: `${d.createdBy} (${d.createdRole})`,
              decision: d.decision ?? null,
              decidedBy: d.decidedBy ?? null,
            })),
          },
        ],
      },
      {
        id: 'witness',
        title: lt('Witness', 'Witness'),
        paragraphs: [
          lt(
            `Bước witnessRequired đã phủ: ${detail.witnessCoveredStepIds.join(', ') || 'không'}; thiếu phủ: ${detail.witnessMissingStepIds.join(', ') || 'không'}`,
            `Witness-required steps covered: ${detail.witnessCoveredStepIds.join(', ') || 'none'}; missing: ${detail.witnessMissingStepIds.join(', ') || 'none'}`,
          ),
        ],
        tables: [
          {
            id: 'witness',
            title: lt('Xác nhận chứng kiến', 'Witness confirmations'),
            columns: [
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'resultId', label: lt('Kết quả', 'Result') },
              { key: 'decision', label: lt('Quyết định', 'Decision') },
              { key: 'by', label: lt('Witness', 'Witness') },
              { key: 'at', label: lt('Thời điểm', 'At') },
              { key: 'current', label: lt('Hiện hành', 'Current') },
              { key: 'reason', label: lt('Lý do rút', 'Withdraw reason') },
            ],
            rows: detail.witnessConfirmations.map((c) => ({
              stepId: c.stepId,
              resultId: c.resultId,
              decision: c.decision,
              by: c.byName,
              at: c.at,
              current: c.current,
              reason: c.reason ?? null,
            })),
          },
        ],
      },
      {
        id: 'appendix',
        title: lt('Phụ lục baseline / công cụ / UNVERIFIED', 'Appendix: baseline / tools / UNVERIFIED'),
        tables: [
          {
            id: 'baseline',
            title: lt('Baseline', 'Baseline'),
            columns: [
              { key: 'key', label: lt('Khóa', 'Key') },
              { key: 'value', label: lt('Giá trị', 'Value') },
            ],
            rows: [
              { key: 'baselineId', value: baseline?.id ?? null },
              { key: 'label', value: baseline?.label ?? null },
              { key: 'locked', value: baseline?.locked ?? null },
              { key: 'definitionHash', value: detail.definitionHash ?? baseline?.definitionHash ?? null },
              { key: 'procedureHash', value: detail.procedureHash ?? null },
              { key: 'contentHash', value: detail.contentHash ?? null },
              {
                key: 'fileCount',
                value: Array.isArray(baseline?.files) ? baseline.files.length : null,
              },
              { key: 'projectHash', value: baseline?.projectHash ?? null },
              { key: 'toolVersions', value: cell(baseline?.toolVersions) },
              { key: 'vcsVersion', value: VERSION },
            ],
          },
          {
            id: 'unverified',
            title: lt('UNVERIFIED (docs/semantics.md của dự án)', 'UNVERIFIED (project docs/semantics.md)'),
            columns: [{ key: 'item', label: lt('Mục chưa kiểm chứng', 'Unverified item') }],
            rows: this.#unverified().map((item) => ({ item })),
            ...(this.#unverified().length === 0
              ? {
                  notes: [
                    lt(
                      'Không đọc được danh sách UNVERIFIED từ docs/semantics.md của dự án — thiếu tường minh, không khẳng định đã kiểm chứng hết.',
                      'No UNVERIFIED list readable from project docs/semantics.md — explicit gap, not a claim of full verification.',
                    ),
                  ],
                }
              : {}),
          },
        ],
      },
    ];


    // P6.3.10: bảng dòng loop + điểm kiểm (kỳ vọng/đo/lệch/dung sai/
    // provenance) từ snapshot + kết quả hiện hành value_json.
    const loopSteps = snapshot.steps.filter((step) => step.kind === 'loop' && step.loop !== undefined);
    if (loopSteps.length > 0) {
      const pointRows: Array<Record<string, string | number | boolean | null>> = [];
      for (const step of loopSteps) {
        const loop = step.loop as NonNullable<typeof step.loop>;
        const result = currentByStep.get(step.id);
        const value =
          typeof result?.value === 'object' && result.value !== null
            ? (result.value as { points?: Array<Record<string, unknown>> })
            : undefined;
        const measuredByPoint = new Map(
          (value?.points ?? []).map((pt) => [String(pt['pointId']), pt]),
        );
        for (const point of loop.points) {
          const measured = measuredByPoint.get(point.id);
          pointRows.push({
            stepId: step.id,
            tag: loop.tag,
            pointId: point.id,
            label: point.label,
            stimulus: cell(point.stimulus),
            expectedPlc: cell(point.expectedPlc),
            expectedHmi: cell(point.expectedHmi),
            expectedRaw: point.expectedRaw ?? null,
            unit: point.unit ?? null,
            measured: measured !== undefined ? cell(measured['measured']) : null,
            deviation:
              typeof measured?.['deviation'] === 'number' ? measured['deviation'] : null,
            toleranceAbs:
              typeof measured?.['toleranceAbs'] === 'number' ? measured['toleranceAbs'] : null,
            conclusion:
              typeof measured?.['status'] === 'string'
                ? measured['status']
                : typeof measured?.['conclusion'] === 'string'
                  ? measured['conclusion']
                  : null,
            provenance:
              typeof measured?.['provenance'] === 'string' ? measured['provenance'] : null,
            sourceRef:
              typeof measured?.['sourceRef'] === 'string' ? measured['sourceRef'] : null,
            capturedAt:
              typeof measured?.['capturedAt'] === 'string' ? measured['capturedAt'] : null,
            runId: typeof measured?.['runId'] === 'string' ? measured['runId'] : (result?.runId ?? null),
          });
        }
      }
      sections.splice(2, 0, {
        id: 'loopcheck',
        title: lt('Loop-check: dòng và điểm kiểm', 'Loop check: rows and test points'),
        paragraphs: [
          lt(
            'Hệ thống không tự force DO/AO; giá trị đo do người vận hành nhập/chụp tag kèm provenance. UNBOUND = thiếu scaling, không kết luận pass được. Mẫu loop-check công ty thật chưa có (X-009).',
            'The system never forces DO/AO automatically; measured values are operator-entered/tag-captured with provenance. UNBOUND = missing scaling, cannot pass. Company loop-check template missing (X-009).',
          ),
        ],
        tables: [
          {
            id: 'loop-rows',
            title: lt('Dòng loop', 'Loop rows'),
            columns: [
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'tag', label: lt('Tag', 'Tag') },
              { key: 'controller', label: lt('Controller', 'Controller') },
              { key: 'signalKind', label: lt('Loại', 'Kind') },
              { key: 'address', label: lt('Địa chỉ', 'Address') },
              { key: 'equipment', label: lt('Equipment', 'Equipment') },
              { key: 'role', label: lt('Role', 'Role') },
              { key: 'cabinet', label: lt('Tủ', 'Cabinet') },
              { key: 'module', label: lt('Module', 'Module') },
              { key: 'channel', label: lt('Kênh', 'Channel') },
              { key: 'terminal', label: lt('Terminal', 'Terminal') },
              { key: 'polarity', label: lt('Polarity', 'Polarity') },
              { key: 'tolerancePctSpan', label: lt('Dung sai % span', 'Tolerance % span'), numeric: true },
              { key: 'unbound', label: lt('UNBOUND', 'UNBOUND') },
              { key: 'warnings', label: lt('Cảnh báo', 'Warnings') },
              { key: 'status', label: lt('Trạng thái', 'Status') },
              { key: 'punch', label: lt('Punch', 'Punch') },
            ],
            rows: loopSteps.map((step) => {
              const loop = step.loop as NonNullable<typeof step.loop>;
              return {
                stepId: step.id,
                tag: loop.tag,
                controller: loop.controller,
                signalKind: loop.signalKind,
                address: loop.address,
                equipment: loop.equipment ?? null,
                role: loop.role ?? null,
                cabinet: loop.cabinet ?? null,
                module: loop.module ?? null,
                channel: loop.channel ?? null,
                terminal: loop.terminal ?? null,
                polarity: loop.polarity ?? (loop.polarityAssumed === true ? 'NO (giả định LOOP-W003)' : null),
                tolerancePctSpan: loop.tolerancePctSpan ?? null,
                unbound: loop.unbound === true,
                warnings: (loop.warnings ?? []).length > 0 ? (loop.warnings ?? []).join(' ') : null,
                status: currentByStep.get(step.id)?.status ?? 'notrun',
                punch: punchByStep.get(step.id)?.id ?? null,
              };
            }),
          },
          {
            id: 'loop-points',
            title: lt('Điểm kiểm', 'Test points'),
            columns: [
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'tag', label: lt('Tag', 'Tag') },
              { key: 'pointId', label: lt('Điểm', 'Point') },
              { key: 'label', label: lt('Nhãn', 'Label') },
              { key: 'stimulus', label: lt('Kích thích', 'Stimulus') },
              { key: 'expectedPlc', label: lt('Kỳ vọng PLC', 'Expected PLC') },
              { key: 'expectedHmi', label: lt('Kỳ vọng HMI', 'Expected HMI') },
              { key: 'expectedRaw', label: lt('Raw kỳ vọng', 'Expected raw'), numeric: true },
              { key: 'unit', label: lt('Đơn vị', 'Unit') },
              { key: 'measured', label: lt('Giá trị đo', 'Measured') },
              { key: 'deviation', label: lt('Lệch', 'Deviation'), numeric: true },
              { key: 'toleranceAbs', label: lt('Dung sai tuyệt đối', 'Abs tolerance'), numeric: true },
              { key: 'conclusion', label: lt('Kết luận', 'Conclusion') },
              { key: 'provenance', label: lt('Provenance', 'Provenance') },
              { key: 'sourceRef', label: lt('Nguồn', 'Source') },
              { key: 'capturedAt', label: lt('Chụp lúc', 'Captured at') },
              { key: 'runId', label: lt('Run', 'Run') },
            ],
            rows: pointRows,
          },
        ],
      });
    }

    const doc: ReportDocument = {
      kind: docKind,
      title: lt(
        `Báo cáo ${docKind === 'fat' ? 'FAT' : docKind} ${snapshot.id}`,
        `${docKind === 'fat' ? 'FAT' : docKind} report ${snapshot.id}`,
      ),
      subtitle: lt(snapshot.title, snapshot.title),
      projectName: this.#projectName(),
      sourceId: detail.id,
      sourceState: detail.state,
      draft: opts.draft,
      ...(opts.draft
        ? {
            draftReason: lt(
              `phiên đang ${detail.state}, chưa completed|signed|closed`,
              `session is ${detail.state}, not completed|signed|closed`,
            ),
          }
        : {}),
      generatedAt: this.#iso(),
      summary: [
        { label: lt('Tổng bước (mọi loại)', 'All steps'), value: detail.progress.stepsTotal ?? detail.progress.total },
        { label: lt('Bước đã có kết quả (mọi loại)', 'Steps with result (all)'), value: detail.progress.stepsDone ?? detail.progress.done },
        { label: lt('Tổng bước bắt buộc', 'Required steps'), value: detail.progress.total },
        { label: lt('Bước bắt buộc đã có kết quả', 'Required steps with result'), value: detail.progress.done },
        { label: lt('Pass', 'Pass'), value: detail.progress.pass },
        { label: lt('Fail', 'Fail'), value: detail.progress.fail },
        { label: lt('N/A', 'N/A'), value: detail.progress.na },
        { label: lt('Deferred', 'Deferred'), value: detail.progress.deferred },
        { label: lt('Chưa chạy', 'Not run'), value: detail.progress.notrun },
        { label: lt('Punch liên quan', 'Session punch'), value: punch.length },
        { label: lt('Cổng complete', 'Complete gate'), value: gateComplete.ok },
        { label: lt('Cổng sign', 'Sign gate'), value: gateSign.ok },
        { label: lt('Content hash', 'Content hash'), value: detail.contentHash ?? null },
        ...(loopSteps.length > 0
          ? [
              { label: lt('Dòng loop', 'Loop rows'), value: loopSteps.length },
              {
                label: lt('Dòng UNBOUND', 'UNBOUND rows'),
                value: loopSteps.filter((step) => step.loop?.unbound === true).length,
              },
            ]
          : []),
      ],
      sections,
      evidence,
      signatures: detail.signatures.map((s) => ({
        name: s.name,
        role: s.role,
        ...(s.company !== undefined ? { company: s.company } : {}),
        at: s.at,
        ...(s.contentHash !== undefined ? { contentHash: s.contentHash } : {}),
        ...(s.statementVersion !== undefined ? { statementVersion: s.statementVersion } : {}),
        current: s.current,
      })),
      limitations:
        docKind === 'fat'
          ? LIMITATIONS
          : [
              ...LIMITATIONS,
              lt(
                'Loop-check: không tự force DO/AO, chưa kiểm rig PLCSIM/TIA/SCADA thật; provenance live-tag là giá trị chụp kèm tham chiếu, không phải nối PLC trực tiếp đã kiểm chứng.',
                'Loop check: no automatic DO/AO forcing, not verified on a real PLCSIM/TIA/SCADA rig; live-tag provenance is a captured value with reference, not a verified direct PLC connection.',
              ),
            ],
      testCases: snapshot.steps
        .filter((s) => s.kind !== 'note')
        .map((step) => {
          const status = currentByStep.get(step.id)?.status;
          return {
            id: step.id,
            name: step.title,
            status:
              status === 'pass'
                ? ('pass' as const)
                : status === 'fail'
                  ? ('fail' as const)
                  : ('skipped' as const),
            detail: `status=${status ?? 'notrun'}`,
          };
        }),
    };
    return { doc, detail, punch };
  }

  #unverified(): string[] {
    try {
      const text = readFileSync(join(this.dir, 'docs', 'semantics.md'), 'utf8');
      return text
        .split('\n')
        .filter((line) => line.includes('UNVERIFIED'))
        .map((line) => line.trim().slice(0, 300))
        .slice(0, 100);
    } catch {
      return [];
    }
  }

  #runDocument(runId: string): ReportDocument {
    const run = this.#repo.getRun(runId);
    if (run === undefined) fail(404, 'RPT-E002', `run '${runId}' không tìm thấy`);
    const tests = this.#repo.listRunTests(runId);
    const expectations = this.#repo.listRunExpectations(runId);
    const count = (status: string): number => tests.filter((t) => t.status === status).length;
    return {
      kind: 'run',
      title: lt(`Báo cáo run ${runId}`, `Run report ${runId}`),
      projectName: this.#projectName(),
      sourceId: runId,
      sourceState: run.status,
      draft: run.status !== 'done',
      ...(run.status !== 'done'
        ? { draftReason: lt(`run đang ${run.status}`, `run is ${run.status}`) }
        : {}),
      generatedAt: this.#iso(),
      summary: [
        { label: lt('Test', 'Tests'), value: tests.length },
        { label: lt('PASS', 'PASS'), value: count('PASS') },
        { label: lt('FAIL', 'FAIL'), value: count('FAIL') },
        { label: lt('ERROR', 'ERROR'), value: count('ERROR') },
        { label: lt('SKIP/UNBOUND/NOT_RUN', 'SKIP/UNBOUND/NOT_RUN'), value: tests.length - count('PASS') - count('FAIL') - count('ERROR') },
        { label: lt('Baseline', 'Baseline'), value: run.baselineId ?? null },
        { label: lt('Results hash', 'Results hash'), value: run.resultsHash ?? null },
        { label: lt('Bắt đầu', 'Started'), value: run.started ?? null },
        { label: lt('Kết thúc', 'Ended'), value: run.ended ?? null },
      ],
      sections: [
        {
          id: 'steps',
          title: lt('Kết quả test', 'Test results'),
          tables: [
            {
              id: 'tests',
              title: lt('Test trong run', 'Tests in run'),
              columns: [
                { key: 'testId', label: lt('Test', 'Test') },
                { key: 'status', label: lt('Trạng thái', 'Status') },
                { key: 'simMs', label: lt('Sim ms', 'Sim ms'), numeric: true },
                { key: 'wallMs', label: lt('Wall ms', 'Wall ms'), numeric: true },
                { key: 'hash', label: lt('Hash', 'Hash') },
                { key: 'requirement', label: lt('Requirement', 'Requirement') },
              ],
              rows: tests.map((t) => ({
                testId: t.testId,
                status: t.status,
                simMs: t.simMs ?? null,
                wallMs: t.wallMs ?? null,
                hash: t.hash ?? null,
                requirement: cell(t.requirement),
              })),
            },
            {
              id: 'expectations',
              title: lt('Kỳ vọng (expectations)', 'Expectations'),
              columns: [
                { key: 'testId', label: lt('Test', 'Test') },
                { key: 'idx', label: lt('#', '#'), numeric: true },
                { key: 'status', label: lt('Trạng thái', 'Status') },
                { key: 'expr', label: lt('Biểu thức', 'Expression') },
                { key: 'observed', label: lt('Quan sát', 'Observed') },
                { key: 'message', label: lt('Thông điệp', 'Message') },
              ],
              rows: expectations.map((e) => ({
                testId: e.testId,
                idx: e.idx,
                status: e.status,
                expr: e.expr ?? null,
                observed: cell(e.observed),
                message: e.message ?? null,
              })),
            },
          ],
        },
      ],
      evidence: [],
      signatures: [],
      limitations: LIMITATIONS,
      testCases: tests.map((t) => ({
        id: t.testId,
        name: t.testId,
        status:
          t.status === 'PASS'
            ? ('pass' as const)
            : t.status === 'FAIL'
              ? ('fail' as const)
              : t.status === 'ERROR'
                ? ('error' as const)
                : ('skipped' as const),
        detail: `status=${t.status}`,
      })),
    };
  }

  #coverageDocument(): ReportDocument {
    const coverage = this.#verify.coverage();
    return {
      kind: 'coverage',
      title: lt('Báo cáo coverage', 'Coverage report'),
      projectName: this.#projectName(),
      draft: false,
      generatedAt: this.#iso(),
      summary: [
        { label: lt('Loại coverage', 'Coverage kinds'), value: coverage.kinds.length },
        { label: lt('Run bằng chứng', 'Evidence runs'), value: coverage.evidence.runs },
        { label: lt('Test PASS bằng chứng', 'Evidence PASS tests'), value: coverage.evidence.passTests },
        { label: lt('Bằng chứng stale', 'Stale evidence'), value: coverage.evidence.staleTests },
      ],
      sections: [
        {
          id: 'coverage',
          title: lt('Coverage hai lớp (dự kiến/chứng minh)', 'Two-layer coverage (projected/proven)'),
          tables: [
            {
              id: 'coverage-kinds',
              title: lt('Theo loại', 'By kind'),
              columns: [
                { key: 'kind', label: lt('Loại', 'Kind') },
                { key: 'total', label: lt('Tổng', 'Total'), numeric: true },
                { key: 'projected', label: lt('Dự kiến', 'Projected'), numeric: true },
                { key: 'proven', label: lt('Chứng minh', 'Proven'), numeric: true },
                { key: 'projectedPct', label: lt('% dự kiến', 'Projected %'), numeric: true },
                { key: 'provenPct', label: lt('% chứng minh', 'Proven %'), numeric: true },
                { key: 'threshold', label: lt('Ngưỡng', 'Threshold'), numeric: true },
                { key: 'belowThreshold', label: lt('Dưới ngưỡng', 'Below threshold') },
                { key: 'noData', label: lt('Chưa có dữ liệu', 'No data') },
              ],
              rows: coverage.kinds.map((k) => ({
                kind: k.kind,
                total: k.total,
                projected: k.projected,
                proven: k.proven,
                projectedPct: k.projectedPct,
                provenPct: k.provenPct,
                threshold: k.threshold ?? null,
                belowThreshold: k.belowThreshold,
                noData: k.noData,
              })),
              notes: coverage.kinds
                .filter((k) => k.noData)
                .map((k) =>
                  lt(
                    `coverage ${k.kind} chưa có dữ liệu${k.unavailablePhase !== undefined ? ` (phase ${k.unavailablePhase})` : ''} — không hiển thị 0% giả`,
                    `coverage ${k.kind} has no data${k.unavailablePhase !== undefined ? ` (phase ${k.unavailablePhase})` : ''} — no fake 0%`,
                  ),
                ),
            },
            {
              id: 'coverage-items',
              title: lt('Mục drill-down', 'Drill-down items'),
              columns: [
                { key: 'kind', label: lt('Loại', 'Kind') },
                { key: 'id', label: lt('Mục', 'Item') },
                { key: 'label', label: lt('Nhãn', 'Label') },
                { key: 'projected', label: lt('Dự kiến', 'Projected') },
                { key: 'proven', label: lt('Chứng minh', 'Proven') },
                { key: 'detail', label: lt('Chi tiết', 'Detail') },
              ],
              rows: coverage.kinds.flatMap((k) =>
                k.items.map((item) => ({
                  kind: k.kind,
                  id: item.id,
                  label: item.label,
                  projected: item.projected,
                  proven: item.proven,
                  detail: item.detail ?? null,
                })),
              ),
            },
          ],
          ...(coverage.diagnostics.length > 0
            ? {
                missing: coverage.diagnostics.map((d) =>
                  lt(`${d.code}: ${d.message}`, `${d.code}: ${d.message}`),
                ),
              }
            : {}),
        },
      ],
      evidence: [],
      signatures: [],
      limitations: LIMITATIONS,
    };
  }

  #designReviewDocument(): ReportDocument {
    const report = this.#designReview.report();
    return {
      kind: 'design-review',
      title: lt('Báo cáo design review', 'Design review report'),
      projectName: this.#projectName(),
      draft: false,
      generatedAt: this.#iso(),
      summary: [
        { label: lt('Finding', 'Findings'), value: report.summary.total },
        { label: lt('Mở', 'Open'), value: report.summary.open },
        { label: lt('Đã chấp nhận', 'Accepted'), value: report.summary.accepted },
        { label: lt('Lỗi mở', 'Open errors'), value: report.summary.errors },
        { label: lt('Cảnh báo mở', 'Open warnings'), value: report.summary.warnings },
      ],
      sections: [
        {
          id: 'design-review',
          title: lt('Finding DR-001…012', 'Findings DR-001…012'),
          paragraphs: [lt(report.sequenceNote, report.sequenceNote)],
          tables: [
            {
              id: 'dr-rules',
              title: lt('Trạng thái rule', 'Rule status'),
              columns: [
                { key: 'rule', label: lt('Rule', 'Rule') },
                { key: 'status', label: lt('Trạng thái', 'Status') },
                { key: 'findings', label: lt('Finding', 'Findings'), numeric: true },
                { key: 'reason', label: lt('Lý do not-run', 'Not-run reason') },
              ],
              rows: report.rules.map((r) => ({
                rule: r.rule,
                status: r.status,
                findings: r.findings,
                reason: r.reason ?? null,
              })),
            },
            {
              id: 'dr-findings',
              title: lt('Finding', 'Findings'),
              columns: [
                { key: 'rule', label: lt('Rule', 'Rule') },
                { key: 'severity', label: lt('Mức', 'Severity') },
                { key: 'status', label: lt('Trạng thái', 'Status') },
                { key: 'subject', label: lt('Đối tượng', 'Subject') },
                { key: 'message', label: lt('Thông điệp', 'Message') },
                { key: 'suggestion', label: lt('Hướng sửa', 'Suggestion') },
              ],
              rows: report.findings.map((f) => ({
                rule: f.rule,
                severity: f.severity,
                status: f.status,
                subject: cell(f.subject),
                message: f.message,
                suggestion: f.suggestion,
              })),
            },
          ],
          ...(report.loadDiagnostics.length > 0
            ? {
                missing: report.loadDiagnostics.map((d) =>
                  lt(`${d.code}: ${d.message}`, `${d.code}: ${d.message}`),
                ),
              }
            : {}),
        },
      ],
      evidence: [],
      signatures: [],
      limitations: LIMITATIONS,
    };
  }

  #consistencyDocument(): ReportDocument {
    const report = this.#consistency.report();
    return {
      kind: 'consistency',
      title: lt('Báo cáo consistency A/B/C/F', 'Consistency report A/B/C/F'),
      projectName: this.#projectName(),
      draft: false,
      generatedAt: this.#iso(),
      summary: [
        { label: lt('Thực thể', 'Entities'), value: report.summary.entities },
        { label: lt('OK', 'OK'), value: report.summary.ok },
        { label: lt('Lỗi', 'Errors'), value: report.summary.errors },
        { label: lt('Cảnh báo', 'Warnings'), value: report.summary.warnings },
      ],
      sections: [
        {
          id: 'consistency',
          title: lt('Sai khác consistency', 'Consistency findings'),
          tables: [
            {
              id: 'con-findings',
              title: lt('Finding', 'Findings'),
              columns: [
                { key: 'code', label: lt('Mã', 'Code') },
                { key: 'severity', label: lt('Mức', 'Severity') },
                { key: 'name', label: lt('Tên', 'Name') },
                { key: 'sets', label: lt('Tập', 'Sets') },
                { key: 'message', label: lt('Thông điệp', 'Message') },
                { key: 'values', label: lt('Giá trị từng tập', 'Values by set') },
              ],
              rows: report.findings.map((f) => ({
                code: f.code,
                severity: f.severity,
                name: f.name,
                sets: f.sets.join(','),
                message: f.message,
                values: cell(f.values),
              })),
            },
            {
              id: 'con-sources',
              title: lt('Nguồn sổ', 'Ledger sources'),
              columns: [
                { key: 'id', label: lt('Nguồn', 'Source') },
                { key: 'kind', label: lt('Loại', 'Kind') },
                { key: 'status', label: lt('Trạng thái', 'Status') },
                { key: 'hash', label: lt('Hash', 'Hash') },
              ],
              rows: report.sources.map((s) => ({
                id: s.id,
                kind: s.kind,
                status: s.status,
                hash: s.hash ?? null,
              })),
            },
          ],
          ...(report.loadDiagnostics.length > 0
            ? {
                missing: report.loadDiagnostics.map((d) =>
                  lt(`${d.code}: ${d.message}`, `${d.code}: ${d.message}`),
                ),
              }
            : {}),
        },
      ],
      evidence: [],
      signatures: [],
      limitations: LIMITATIONS,
    };
  }

  async #traceabilityDocument(): Promise<ReportDocument> {
    const requirements: Array<{ id: string; title?: string }> = [];
    try {
      const parsed = parseYaml(
        readFileSync(join(this.dir, 'tests', 'requirements.yaml'), 'utf8'),
      ) as { requirements?: Array<{ id?: unknown; title?: unknown }> } | null;
      for (const r of parsed?.requirements ?? []) {
        if (typeof r.id === 'string') {
          requirements.push({
            id: r.id,
            ...(typeof r.title === 'string' ? { title: r.title } : {}),
          });
        }
      }
    } catch {
      // Chưa có requirements.yaml: document hiện thiếu tường minh.
    }
    const tests: Array<{ id: string; requirement: string[]; status?: string }> = [];
    const walk = (rel: string): void => {
      let entries;
      try {
        entries = readdirSync(join(this.dir, ...rel.split('/')), { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const child = `${rel}/${entry.name}`;
        if (entry.isDirectory()) walk(child);
        else if (/\.test\.ya?ml$/i.test(entry.name)) {
          try {
            const parsed = parseYaml(readFileSync(join(this.dir, ...child.split('/')), 'utf8')) as {
              id?: unknown;
              requirement?: unknown;
            } | null;
            if (typeof parsed?.id !== 'string') continue;
            const req = parsed.requirement;
            tests.push({
              id: parsed.id,
              requirement: Array.isArray(req)
                ? req.filter((x): x is string => typeof x === 'string')
                : typeof req === 'string'
                  ? [req]
                  : [],
            });
          } catch {
            // Test YAML hỏng: verify diagnostics đã lộ ở Problems.
          }
        }
      }
    };
    walk('tests');
    // Trạng thái test gần nhất từ run đã đóng.
    const latestStatus = new Map<string, string>();
    for (const run of this.#repo.listRuns({ limit: 50 }).items) {
      for (const t of this.#repo.listRunTests(run.id)) {
        if (!latestStatus.has(t.testId)) latestStatus.set(t.testId, t.status);
      }
    }
    for (const t of tests) {
      const status = latestStatus.get(t.id);
      if (status !== undefined) t.status = status;
    }
    const fatSteps: Array<{
      sessionId: string;
      stepId: string;
      requirement: string[];
      status?: string;
    }> = [];
    for (const session of await this.#fat.listSessions()) {
      const detail = await this.#fat.sessionDetail(session.id);
      const snapshot = detail.snapshot as ExpandedProcedure;
      const current = new Map(
        detail.results.filter((r) => r.current).map((r) => [r.stepId, r.status]),
      );
      for (const step of snapshot.steps) {
        if (step.requirement.length === 0) continue;
        fatSteps.push({
          sessionId: session.id,
          stepId: step.id,
          requirement: step.requirement,
          status: current.get(step.id) ?? 'notrun',
        });
      }
    }
    const doc = buildTraceabilityDocument({
      projectName: this.#projectName(),
      generatedAt: this.#iso(),
      requirements,
      tests,
      fatSteps,
    });
    doc.limitations = [...doc.limitations, ...LIMITATIONS];
    return doc;
  }

  async document(
    kind: ReportKind,
    sourceId: string | undefined,
    opts: { draft?: boolean } = {},
  ): Promise<ReportDocument> {
    const info = reportKindInfo(kind);
    if (!info.available) {
      throw new ReportServiceError(422, [
        rptDiag(
          'RPT-W001',
          `báo cáo ${kind} chưa có dữ liệu — phase mở ${info.phase ?? 'sau'}; không sinh báo cáo rỗng giả`,
        ),
      ]);
    }
    switch (kind) {
      case 'fat':
      case 'loopcheck':
      case 'sat': {
        if (sourceId === undefined) {
          fail(400, 'RPT-E002', `báo cáo ${kind} cần sourceId là phiên ${kind}`);
        }
        const detailState = (await this.#fat.listSessions()).find((s) => s.id === sourceId)?.state;
        const draft =
          opts.draft ?? !['completed', 'signed', 'closed'].includes(detailState ?? '');
        return (await this.#fatDocument(sourceId, { draft, kind })).doc;
      }
      case 'run':
        if (sourceId === undefined) fail(400, 'RPT-E002', 'báo cáo run cần sourceId là run id');
        return this.#runDocument(sourceId);
      case 'equivalence':
        if (sourceId === undefined) {
          fail(400, 'RPT-E002', 'báo cáo equivalence cần sourceId là run equivalence id');
        }
        return this.#equivalenceDocument(sourceId, opts.draft);
      case 'mutation':
        if (sourceId === undefined) {
          fail(400, 'RPT-E002', 'báo cáo mutation cần sourceId là run mutation id');
        }
        return this.#mutationDocument(sourceId, opts.draft);
      case 'coverage':
        return this.#coverageDocument();
      case 'design-review':
        return this.#designReviewDocument();
      case 'consistency':
        return this.#consistencyDocument();
      case 'traceability':
        return this.#traceabilityDocument();
      default:
        return fail(400, 'RPT-E002', `loại báo cáo ${kind} không hỗ trợ`);
    }
  }

  // --- Render + artifact ---------------------------------------------------------

  async #evidenceData(
    doc: ReportDocument,
    template: ReportTemplate,
  ): Promise<Map<string, { mime: string; base64: string }>> {
    const data = new Map<string, { mime: string; base64: string }>();
    for (const ev of doc.evidence) {
      if (!ev.mime.startsWith('image/') || ev.size > template.evidenceInlineMaxBytes) continue;
      try {
        const bytes = await this.#artifacts.get(ev.artifactId);
        // Trần theo byte thật, không tin size khai trong metadata.
        if (bytes.length > template.evidenceInlineMaxBytes) continue;
        data.set(ev.artifactId, { mime: ev.mime, base64: bytes.toString('base64') });
      } catch {
        // Evidence thiếu bytes: HTML hiện tên+hash, không nhúng giả.
      }
    }
    return data;
  }

  #logoDataUri(template: ReportTemplate): string | undefined {
    if (template.logoPath === undefined) return undefined;
    const mimeByExt: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
    };
    const mime = mimeByExt[extname(template.logoPath).toLowerCase()];
    if (mime === undefined) {
      fail(422, 'RPT-E001', `logoPath '${template.logoPath}' không phải ảnh png/jpg/gif/webp/svg`);
    }
    const abs = join(this.dir, ...template.logoPath.split('/'));
    let real: string;
    try {
      real = realpathSync(abs);
    } catch {
      fail(422, 'RPT-E001', `logoPath '${template.logoPath}' không đọc được trong dự án`);
    }
    const root = realpathSync(this.dir);
    if (real !== root && !real.startsWith(root + sep)) {
      fail(422, 'RPT-E001', `logoPath '${template.logoPath}' thoát gốc dự án`);
    }
    const bytes = readFileSync(real);
    if (bytes.length > 512 * 1024) {
      fail(422, 'RPT-E001', `logo '${template.logoPath}' vượt trần 512KB nhúng HTML`);
    }
    if (mime === 'image/svg+xml' && /<script/i.test(bytes.toString('utf8'))) {
      fail(422, 'RPT-E001', `logo SVG '${template.logoPath}' chứa script — bị chặn`);
    }
    return `data:${mime};base64,${bytes.toString('base64')}`;
  }

  async #render(
    doc: ReportDocument,
    template: ReportTemplate,
    format: ReportFormat,
    opts: { evidenceHref?: (ev: ReportEvidence) => string | undefined } = {},
  ): Promise<{ bytes: Buffer; diagnostics: Diagnostic[] }> {
    switch (format) {
      case 'html': {
        const rendered = renderReportHtml(doc, template, {
          evidenceData: await this.#evidenceData(doc, template),
          ...(opts.evidenceHref !== undefined ? { evidenceHref: opts.evidenceHref } : {}),
          ...(this.#logoDataUri(template) !== undefined
            ? { logoDataUri: this.#logoDataUri(template) as string }
            : {}),
        });
        return { bytes: Buffer.from(rendered.html, 'utf8'), diagnostics: rendered.diagnostics };
      }
      case 'xlsx':
        return { bytes: await renderReportXlsx(doc, template), diagnostics: [] };
      case 'json':
        return { bytes: Buffer.from(renderReportJson(doc, template), 'utf8'), diagnostics: [] };
      case 'junit':
        return { bytes: Buffer.from(renderReportJUnit(doc), 'utf8'), diagnostics: [] };
      case 'pdf': {
        const rendered = renderReportHtml(doc, template, {
          evidenceData: await this.#evidenceData(doc, template),
          ...(this.#logoDataUri(template) !== undefined
            ? { logoDataUri: this.#logoDataUri(template) as string }
            : {}),
        });
        return { bytes: await this.#renderPdf(rendered.html), diagnostics: rendered.diagnostics };
      }
    }
  }

  /**
   * Sinh báo cáo: preview (xem, không artifact/audit) cho
   * engineer/witness/instructor; sinh thật ghi artifact + audit chỉ
   * engineer. Trainee 403 mọi đường.
   */
  async build(
    body: ReportBuildBody,
    actor: ReportActor,
  ): Promise<ReportBuildDto & { bytes: Buffer }> {
    const preview = body.preview === true;
    if (actor.role === 'trainee') {
      fail(403, 'RPT-E005', 'vai trainee không vào trung tâm báo cáo (403)');
    }
    if (!preview && actor.role !== 'engineer') {
      fail(403, 'RPT-E005', `vai ${actor.role} chỉ xem/tải báo cáo — sinh báo cáo chỉ engineer`);
    }
    const { template } = this.#templateFor(body.language);
    const doc = await this.document(body.kind, body.sourceId);
    const format = body.format;
    const { bytes, diagnostics } = await this.#render(doc, template, format);
    const filename = `vcs-${body.kind}${body.sourceId !== undefined ? `-${body.sourceId}` : ''}-report.${FORMAT_EXT[format]}`;
    const dto: ReportBuildDto & { bytes: Buffer } = {
      kind: body.kind,
      format,
      filename,
      mime: FORMAT_MIME[format],
      size: bytes.length,
      sha256: sha256Hex(bytes),
      contentHash: reportContentHash(doc),
      draft: doc.draft,
      diagnostics,
      bytes,
      ...(preview && format === 'html' ? { html: bytes.toString('utf8') } : {}),
    };
    if (!preview) {
      const artifact = await this.#artifacts.put(bytes, {
        kind: 'report',
        mime: FORMAT_MIME[format],
        meta: {
          filename,
          reportKind: body.kind,
          format,
          ...(body.sourceId !== undefined ? { sourceId: body.sourceId } : {}),
          contentHash: dto.contentHash,
          draft: doc.draft,
        },
      });
      dto.artifactId = artifact.id;
      this.#audit(actor, 'report.built', artifact.id, {
        kind: body.kind,
        format,
        ...(body.sourceId !== undefined ? { sourceId: body.sourceId } : {}),
        filename,
        size: bytes.length,
        sha256: dto.sha256,
        contentHash: dto.contentHash,
        draft: doc.draft,
      });
    }
    return dto;
  }

  /** Tải artifact báo cáo/gói đã sinh (không tải artifact tùy ý). */
  async download(artifactId: string, actor: ReportActor): Promise<ReportDownload> {
    if (actor.role === 'trainee') {
      fail(403, 'RPT-E005', 'vai trainee không tải báo cáo/gói FAT (403)');
    }
    const rec = this.#repo.getArtifact(artifactId);
    if (rec === undefined || (rec.kind !== 'report' && rec.kind !== 'fat-package')) {
      fail(404, 'RPT-E002', `artifact báo cáo/gói '${artifactId}' không tìm thấy`);
    }
    const meta = (rec.meta ?? {}) as { filename?: string };
    const bytes = await this.#artifacts.get(artifactId);
    return {
      bytes,
      mime: rec.mime,
      filename: meta.filename ?? `${artifactId}.${rec.kind === 'fat-package' ? 'zip' : 'bin'}`,
    };
  }

  // --- Gói FAT ---------------------------------------------------------------------

  #baselineForPackage(detail: { baselineId?: string }): FatPackageBaseline | null {
    if (detail.baselineId === undefined) return null;
    const baseline: BaselineRecord | undefined = this.#repo.getBaseline(detail.baselineId);
    if (baseline === undefined) return null;
    const files = Array.isArray(baseline.files)
      ? (baseline.files as Array<Record<string, unknown>>)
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
          }))
      : [];
    return {
      id: baseline.id,
      label: baseline.label,
      locked: baseline.locked,
      ...(baseline.definitionHash !== undefined
        ? { definitionHash: baseline.definitionHash }
        : {}),
      projectHash: baseline.projectHash,
      files,
      ...(baseline.toolVersions !== undefined &&
      typeof baseline.toolVersions === 'object' &&
      baseline.toolVersions !== null
        ? { toolVersions: baseline.toolVersions as Record<string, unknown> }
        : {}),
    };
  }

  /**
   * Đóng gói FAT: chỉ engineer; completed|signed|closed bản chính,
   * chưa complete chỉ DRAFT tường minh. Gói vào ArtifactStore +
   * audit fat.package.built. Timestamp zip = thời điểm ký gần nhất
   * (signed) hoặc thời điểm đóng gói.
   */
  async buildPackage(
    sessionId: string,
    body: FatPackageBuildBody,
    actor: ReportActor,
  ): Promise<FatPackageDto & { bytes: Buffer }> {
    if (actor.role !== 'engineer') {
      fail(403, 'RPT-E005', `vai ${actor.role} không đóng gói FAT được — chỉ engineer`);
    }
    const sessions = await this.#fat.listSessions();
    const summary = sessions.find((s) => s.id === sessionId);
    if (summary === undefined) fail(404, 'PKG-E001', `phiên FAT '${sessionId}' không tìm thấy`);
    const mainStates = ['completed', 'signed', 'closed'];
    const isMain = mainStates.includes(summary.state);
    if (!isMain && body.draft !== true) {
      fail(
        422,
        'PKG-E002',
        `phiên ${sessionId} đang ${summary.state} — bản chính chỉ completed|signed|closed; chọn draft=true để đóng gói DRAFT đóng dấu`,
      );
    }
    const draft = body.draft === true || !isMain;
    const { template } = this.#templateFor(body.language);
    const packageKind =
      summary.kind === 'loopcheck' || summary.kind === 'sat' ? summary.kind : 'fat';
    const { doc, detail, punch } = await this.#fatDocument(sessionId, {
      draft,
      kind: packageKind,
    });
    const snapshot = detail.snapshot as ExpandedProcedure;

    // Evidence nguyên byte từ ArtifactStore (verify hash khi đọc).
    const evidenceInputs: FatPackageEvidenceInput[] = [];
    for (const ev of doc.evidence) {
      let bytes: Buffer;
      try {
        bytes = await this.#artifacts.get(ev.artifactId);
      } catch (err) {
        fail(
          422,
          'PKG-E001',
          `evidence '${ev.name}' artifact ${ev.artifactId} thiếu/hỏng: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      evidenceInputs.push({ artifactId: ev.artifactId, name: ev.name, mime: ev.mime, bytes });
    }
    const reportHtml = (
      await this.#render(doc, template, 'html', {
        evidenceHref: (ev) => evidencePackagePath(ev.artifactId, ev.name),
      })
    ).bytes.toString('utf8');
    let reportPdf: Buffer | undefined;
    if (body.includePdf === true) {
      reportPdf = (await this.#render(doc, template, 'pdf')).bytes;
    }
    const punchXlsx = await renderTableXlsx(
      {
        id: 'punch',
        title: lt('Punch', 'Punch'),
        columns: [
          { key: 'id', label: lt('Punch', 'Punch') },
          { key: 'title', label: lt('Tiêu đề', 'Title') },
          { key: 'severity', label: lt('Mức', 'Severity') },
          { key: 'status', label: lt('Trạng thái', 'Status') },
          { key: 'stepId', label: lt('Bước', 'Step') },
          { key: 'assignee', label: lt('Người xử lý', 'Assignee') },
          { key: 'due', label: lt('Hạn', 'Due') },
          { key: 'waiver', label: lt('Waiver', 'Waiver') },
        ],
        rows: punch.map((p) => ({
          id: p.id,
          title: p.title,
          severity: p.severity,
          status: p.status,
          stepId: (p.source as { stepId?: string } | undefined)?.stepId ?? null,
          assignee: p.assignee ?? null,
          due: p.due ?? null,
          waiver: cell(p.waiver),
        })),
      },
      template.language,
    );
    const signedAt = detail.signatures
      .filter((s) => s.current)
      .map((s) => s.at)
      .sort()
      .at(-1);
    const timestamp =
      detail.state === 'signed' || detail.state === 'closed'
        ? new Date(signedAt ?? this.#iso())
        : this.#now();
    let built;
    try {
      built = await buildFatPackage({
        results: {
          format: 'vcs-fat-results',
          version: 1,
          draft,
          session: {
            id: detail.id,
            procedureId: detail.procedureId,
            ...(detail.procedureVersion !== undefined
              ? { procedureVersion: detail.procedureVersion }
              : {}),
            kind: detail.kind,
            state: detail.state,
            ...(detail.baselineId !== undefined ? { baselineId: detail.baselineId } : {}),
            ...(detail.procedureHash !== undefined
              ? { procedureHash: detail.procedureHash }
              : {}),
            ...(detail.definitionHash !== undefined
              ? { definitionHash: detail.definitionHash }
              : {}),
            ...(detail.parentSessionId !== undefined
              ? { parentSessionId: detail.parentSessionId }
              : {}),
            ...(detail.createdBy !== undefined ? { createdBy: detail.createdBy } : {}),
            ...(detail.started !== undefined ? { started: detail.started } : {}),
            ...(detail.ended !== undefined ? { ended: detail.ended } : {}),
          },
          snapshot,
          baseline: this.#baselineForPackage(detail),
          results: detail.results.map((r) => ({
            id: r.id,
            stepId: r.stepId,
            status: r.status,
            byName: r.byName,
            byRole: r.byRole,
            at: r.at,
            ...(r.runId !== undefined ? { runId: r.runId } : {}),
            ...(r.comment !== undefined ? { comment: r.comment } : {}),
            evidence: (Array.isArray(r.evidence) ? r.evidence : []) as Array<{
              artifactId: string;
              name: string;
              mime: string;
              size: number;
            }>,
            ...(r.value !== undefined ? { value: r.value } : {}),
            ...(r.supersedesId !== undefined ? { supersedesId: r.supersedesId } : {}),
            current: r.current,
          })),
          deviations: detail.deviations,
          witnessConfirmations: detail.witnessConfirmations.map((c) => ({ ...c })),
          signatures: detail.signatures.map((s) => ({
            id: s.id,
            name: s.name,
            role: s.role,
            ...(s.company !== undefined ? { company: s.company } : {}),
            at: s.at,
            statement: s.statement,
            ...(s.contentHash !== undefined ? { contentHash: s.contentHash } : {}),
            ...(s.statementVersion !== undefined
              ? { statementVersion: s.statementVersion }
              : {}),
            ...(s.supersedesId !== undefined ? { supersedesId: s.supersedesId } : {}),
            current: s.current,
          })),
          punch: punch.map((p) => ({ ...p })),
          gate: { canComplete: detail.gate.canComplete, canSign: detail.gate.canSign },
        },
        reportHtml,
        ...(reportPdf !== undefined ? { reportPdf } : {}),
        punchXlsx,
        evidence: evidenceInputs,
        timestamp,
      });
    } catch (err) {
      if (err instanceof PackageError) throw new ReportServiceError(422, err.diagnostics);
      throw err;
    }
    const filename = `vcs-${packageKind}-package-${sessionId}${draft ? '-DRAFT' : ''}.zip`;
    const artifact = await this.#artifacts.put(built.zip, {
      kind: 'fat-package',
      mime: 'application/zip',
      meta: {
        filename,
        sessionId,
        draft,
        ...(built.manifest.contentHash !== undefined
          ? { contentHash: built.manifest.contentHash }
          : {}),
      },
    });
    const sha256 = sha256Hex(built.zip);
    this.#audit(actor, 'fat.package.built', sessionId, {
      artifactId: artifact.id,
      filename,
      size: built.zip.length,
      sha256,
      draft,
      state: detail.state,
      ...(built.manifest.contentHash !== undefined
        ? { contentHash: built.manifest.contentHash }
        : {}),
      fileCount: built.manifest.files.length,
    });
    return {
      sessionId,
      state: detail.state,
      draft,
      filename,
      mime: 'application/zip',
      size: built.zip.length,
      sha256,
      artifactId: artifact.id,
      ...(built.manifest.contentHash !== undefined
        ? { contentHash: built.manifest.contentHash }
        : {}),
      fileCount: built.manifest.files.length,
      diagnostics: built.diagnostics,
      bytes: built.zip,
    };
  }


  // --- Báo cáo + gói equivalence (P6.3.11 Q3=A) -------------------------------

  async #equivalenceDocument(runId: string, draftOpt?: boolean): Promise<ReportDocument> {
    if (this.#equivalence === undefined) {
      fail(422, 'RPT-E002', 'EquivalenceService không khả dụng trong phiên này');
    }
    let detail;
    try {
      detail = await this.#equivalence.getRun(runId);
    } catch (err) {
      fail(
        404,
        'RPT-E002',
        `run equivalence '${runId}' không tìm thấy/không phải kind equivalence: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (detail.result === undefined) {
      fail(422, 'RPT-E002', `run equivalence '${runId}' chưa có kết quả (status ${detail.status}) — không sinh báo cáo rỗng giả`);
    }
    const result = detail.result;
    const draft = draftOpt ?? !(detail.status === 'done' && detail.effectiveVerdict === 'pass');
    const acceptedTags = new Set(detail.accepted.map((a) => a.tag));
    const sections: ReportSection[] = [
      {
        id: 'summary',
        title: lt('Tổng quan tương đương', 'Equivalence summary'),
        paragraphs: [
          lt(
            `Reference ${result.reference.label} (${result.reference.provenance}) → candidate ${result.candidate.label} (${result.candidate.provenance}), mode ${result.mode}. Điểm ${result.scorePercent.toFixed(1)}%, thời gian khớp ${result.timeMatchPercent.toFixed(1)}%, verdict ${result.verdict}, verdict sau chấp nhận ${detail.effectiveVerdict ?? result.verdict}.`,
            `Reference ${result.reference.label} (${result.reference.provenance}) → candidate ${result.candidate.label} (${result.candidate.provenance}), mode ${result.mode}. Score ${result.scorePercent.toFixed(1)}%, time match ${result.timeMatchPercent.toFixed(1)}%, verdict ${result.verdict}, verdict after acceptance ${detail.effectiveVerdict ?? result.verdict}.`,
          ),
        ],
        tables: [
          {
            id: 'equivalence-sides',
            title: lt('Hai phía', 'Sides'),
            columns: [
              { key: 'side', label: lt('Phía', 'Side') },
              { key: 'label', label: lt('Nhãn', 'Label') },
              { key: 'provenance', label: lt('Provenance', 'Provenance') },
              { key: 'deterministic', label: lt('Tất định', 'Deterministic') },
              { key: 'stepMs', label: lt('stepMs', 'stepMs'), numeric: true },
              { key: 'totalSteps', label: lt('Tổng bước', 'Total steps'), numeric: true },
            ],
            rows: [
              {
                side: 'reference', label: result.reference.label,
                provenance: result.reference.provenance,
                deterministic: result.reference.deterministic,
                stepMs: result.reference.stepMs, totalSteps: result.reference.totalSteps,
              },
              {
                side: 'candidate', label: result.candidate.label,
                provenance: result.candidate.provenance,
                deterministic: result.candidate.deterministic,
                stepMs: result.candidate.stepMs, totalSteps: result.candidate.totalSteps,
              },
            ],
          },
        ],
      },
      {
        id: 'tags',
        title: lt('Kết quả theo tag', 'Per-tag results'),
        tables: [
          {
            id: 'equivalence-tags',
            title: lt('Phân loại tag', 'Tag classification'),
            columns: [
              { key: 'tag', label: lt('Tag', 'Tag') },
              { key: 'kind', label: lt('Loại', 'Kind') },
              { key: 'classification', label: lt('Phân loại', 'Classification') },
              { key: 'diffSteps', label: lt('Bước lệch', 'Diff steps'), numeric: true },
              { key: 'firstDiffMs', label: lt('Lệch đầu ms', 'First diff ms'), numeric: true },
              { key: 'lastDiffMs', label: lt('Lệch cuối ms', 'Last diff ms'), numeric: true },
              { key: 'maxAbsError', label: lt('Sai số max', 'Max error'), numeric: true },
              { key: 'maxTimeShiftMs', label: lt('Lệch thời gian max ms', 'Max time shift ms'), numeric: true },
              { key: 'note', label: lt('Ghi chú', 'Note') },
            ],
            rows: result.tags.map((tag) => ({
              tag: tag.tag,
              kind: tag.kind,
              classification: tag.classification,
              diffSteps: tag.diffSteps,
              firstDiffMs: tag.firstDiffMs,
              lastDiffMs: tag.lastDiffMs,
              maxAbsError: tag.maxAbsError,
              maxTimeShiftMs: tag.maxTimeShiftMs,
              note: tag.note ?? null,
            })),
          },
        ],
      },
      {
        id: 'accepted',
        title: lt('Chấp nhận khác biệt', 'Accepted differences'),
        ...(detail.accepted.length === 0
          ? { missing: [lt('Chưa có chấp nhận khác biệt nào.', 'No accepted differences.')] }
          : {
              tables: [
                {
                  id: 'equivalence-accepted',
                  title: lt('Chấp nhận', 'Acceptances'),
                  columns: [
                    { key: 'tag', label: lt('Tag', 'Tag') },
                    { key: 'fromMs', label: lt('Từ ms', 'From ms'), numeric: true },
                    { key: 'toMs', label: lt('Tới ms', 'To ms'), numeric: true },
                    { key: 'reason', label: lt('Lý do', 'Reason') },
                    { key: 'actor', label: lt('Người chấp nhận', 'Accepted by') },
                    { key: 'at', label: lt('Thời điểm', 'At') },
                  ],
                  rows: detail.accepted.map((a) => ({
                    tag: a.tag,
                    fromMs: a.fromMs ?? null,
                    toMs: a.toMs ?? null,
                    reason: a.reason,
                    actor: a.actor,
                    at: a.at,
                  })),
                },
              ],
            }),
      },
      {
        id: 'warnings',
        title: lt('Cảnh báo EQ-*', 'EQ-* warnings'),
        ...(result.warnings.length === 0
          ? { missing: [lt('Không có cảnh báo.', 'No warnings.')] }
          : {
              paragraphs: result.warnings.map((w) => lt(`${w.code}: ${w.message}`, `${w.code}: ${w.message}`)),
            }),
      },
    ];
    return {
      kind: 'equivalence',
      title: lt('Báo cáo equivalence logic cũ/mới', 'Equivalence report old/new logic'),
      subtitle: lt(
        `Định nghĩa ${result.definitionId} · run ${detail.id}`,
        `Definition ${result.definitionId} · run ${detail.id}`,
      ),
      projectName: this.#projectName(),
      sourceId: detail.id,
      sourceState: detail.status,
      draft,
      ...(draft
        ? {
            draftReason: lt(
              'Run chưa done hoặc verdict hiệu lực chưa pass — báo cáo DRAFT, không phải bằng chứng tương đương chính thức.',
              'Run not done or effective verdict not pass — DRAFT report, not official equivalence evidence.',
            ),
          }
        : {}),
      generatedAt: this.#iso(),
      summary: [
        { label: lt('Định nghĩa', 'Definition'), value: result.definitionId },
        { label: lt('Điểm tương đương %', 'Equivalence score %'), value: result.scorePercent },
        { label: lt('Thời gian khớp %', 'Time match %'), value: result.timeMatchPercent },
        { label: lt('Verdict', 'Verdict'), value: result.verdict },
        {
          label: lt('Verdict sau chấp nhận', 'Verdict after acceptance'),
          value: detail.effectiveVerdict ?? result.verdict,
        },
        { label: lt('Lệch đầu ms', 'First difference ms'), value: result.firstDiffMs },
        { label: lt('Best-effort', 'Best-effort'), value: result.bestEffort },
        { label: lt('Baseline', 'Baseline'), value: detail.baselineId ?? detail.baselineState ?? null },
      ],
      sections,
      evidence: detail.traces.map((trace) => ({
        artifactId: trace.artifactId,
        name: `${trace.kind}-trace.jsonl.gz`,
        mime: 'application/gzip',
        size: 0,
        sha256: trace.artifactId,
      })),
      signatures: [],
      limitations: [
        lt(
          result.bestEffort
            ? 'Kết quả best-effort: ít nhất một phía không tất định — so cửa sổ sự kiện, không khẳng định tất định.'
            : 'Cả hai phía tất định trong phạm vi trace I/Q số/bool; tag chuỗi/M/DB ngoài coverage hiện missing.',
          result.bestEffort
            ? 'Best-effort result: at least one side is non-deterministic — event-window comparison, no determinism claim.'
            : 'Both sides deterministic within numeric/bool I/Q trace coverage; string/M/DB tags outside coverage show as missing.',
        ),
        lt(
          'Variant hai bản nguồn SoftPlc cùng dự án chưa hỗ trợ; reference controller là controller khai thật (thường external PLC cũ) với tagMap khi bộ tag khác tên.',
          'Two SoftPlc source variants in one project are not supported; the reference controller is a real declared controller (usually the old external PLC) with tagMap when tag sets differ.',
        ),
        ...LIMITATIONS,
      ],
      testCases: result.tags.map((tag) => ({
        id: tag.tag,
        name: `${tag.tag} ${tag.classification}`,
        status:
          tag.classification === 'identical' || tag.classification === 'time-shift'
            ? ('pass' as const)
            : tag.classification === 'missing'
              ? ('skipped' as const)
              : acceptedTags.has(tag.tag)
                ? ('skipped' as const)
                : ('fail' as const),
        ...(tag.note !== undefined ? { detail: tag.note } : {}),
      })),
    };
  }

  /**
   * Đóng gói equivalence: chỉ engineer; run done + verdict hiệu lực
   * pass bản chính, chưa đạt chỉ DRAFT tường minh. Artifact kind
   * fat-package (tải chung đường gói) + audit equivalence.package.built.
   */
  async buildEquivalencePackage(
    runId: string,
    body: FatPackageBuildBody,
    actor: ReportActor,
  ): Promise<{
    runId: string;
    definitionId: string;
    state: string;
    draft: boolean;
    filename: string;
    mime: string;
    size: number;
    sha256: string;
    artifactId: string;
    contentHash?: string;
    fileCount: number;
    diagnostics: Diagnostic[];
    bytes: Buffer;
  }> {
    if (actor.role !== 'engineer') {
      fail(403, 'RPT-E005', `vai ${actor.role} không đóng gói equivalence được — chỉ engineer`);
    }
    if (this.#equivalence === undefined) {
      fail(422, 'RPT-E002', 'EquivalenceService không khả dụng trong phiên này');
    }
    let inputs;
    try {
      inputs = await this.#equivalence.packageInputs(runId);
    } catch (err) {
      fail(
        404,
        'PKG-E001',
        `run equivalence '${runId}' không tìm thấy/không đóng gói được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    const { detail, definition, traces } = inputs;
    if (detail.result === undefined) {
      fail(422, 'PKG-E001', `run equivalence '${runId}' chưa có kết quả — không đóng gói`);
    }
    const isMain = detail.status === 'done' && detail.effectiveVerdict === 'pass';
    if (!isMain && body.draft !== true) {
      fail(
        422,
        'PKG-E002',
        `run ${runId} status=${detail.status} verdict=${detail.effectiveVerdict ?? detail.verdict ?? '?'} — bản chính chỉ done+pass; chọn draft=true để đóng gói DRAFT đóng dấu`,
      );
    }
    const draft = body.draft === true || !isMain;
    const { template } = this.#templateFor(body.language);
    const doc = await this.#equivalenceDocument(runId, draft);
    const reportHtml = (await this.#render(doc, template, 'html')).bytes.toString('utf8');
    let reportPdf: Buffer | undefined;
    if (body.includePdf === true) {
      reportPdf = (await this.#render(doc, template, 'pdf')).bytes;
    }
    const tagsTable = doc.sections
      .flatMap((section) => section.tables ?? [])
      .find((table) => table.id === 'equivalence-tags');
    if (tagsTable === undefined) fail(422, 'PKG-E001', 'báo cáo equivalence thiếu bảng tag');
    const tagsXlsx = await renderTableXlsx(tagsTable, template.language);
    const baseline =
      detail.baselineId !== undefined
        ? this.#baselineForPackage({ baselineId: detail.baselineId })
        : null;
    let built;
    try {
      built = await buildEquivalencePackage({
        results: {
          format: 'vcs-equivalence-results',
          version: 1,
          draft,
          run: {
            id: detail.id,
            definitionId: detail.result.definitionId,
            definitionHash: detail.result.definitionHash,
            mode: detail.result.mode,
            status: detail.status,
            verdict: detail.result.verdict,
            effectiveVerdict: detail.effectiveVerdict ?? detail.result.verdict,
            scorePercent: detail.result.scorePercent,
            timeMatchPercent: detail.result.timeMatchPercent,
            firstDiffMs: detail.result.firstDiffMs,
            bestEffort: detail.result.bestEffort,
            ...(detail.baselineId !== undefined ? { baselineId: detail.baselineId } : {}),
            ...(detail.baselineState !== undefined ? { baselineState: detail.baselineState } : {}),
            ...(detail.started !== undefined ? { started: detail.started } : {}),
            ...(detail.ended !== undefined ? { ended: detail.ended } : {}),
          },
          definition,
          result: detail.result as unknown as Record<string, unknown>,
          accepted: detail.accepted as unknown as Array<Record<string, unknown>>,
          traces: traces.map((trace) => ({
            kind: trace.kind,
            artifactId: trace.artifactId,
            name: `${trace.kind}-trace.jsonl.gz`,
            size: trace.bytes.length,
          })),
          baseline,
        },
        reportHtml,
        ...(reportPdf !== undefined ? { reportPdf } : {}),
        tagsXlsx,
        definitionYaml: stringifyYaml(definition),
        evidence: traces.map((trace) => ({
          artifactId: trace.artifactId,
          name: `${trace.kind}-trace.jsonl.gz`,
          mime: 'application/gzip',
          bytes: trace.bytes,
        })),
        timestamp: this.#now(),
      });
    } catch (err) {
      if (err instanceof PackageError) throw new ReportServiceError(422, err.diagnostics);
      throw err;
    }
    const filename = `vcs-equivalence-package-${detail.result.definitionId}-${runId}${draft ? '-DRAFT' : ''}.zip`;
    const artifact = await this.#artifacts.put(built.zip, {
      kind: 'fat-package',
      mime: 'application/zip',
      meta: {
        filename,
        packageKind: 'equivalence',
        runId,
        definitionId: detail.result.definitionId,
        draft,
        contentHash: built.manifest.contentHash ?? null,
      },
    });
    const sha256 = sha256Hex(built.zip);
    this.#audit(actor, 'equivalence.package.built', runId, {
      artifactId: artifact.id,
      filename,
      size: built.zip.length,
      sha256,
      draft,
      verdict: detail.effectiveVerdict ?? detail.result.verdict,
      contentHash: built.manifest.contentHash ?? null,
      fileCount: built.manifest.files.length,
    });
    return {
      runId,
      definitionId: detail.result.definitionId,
      state: detail.effectiveVerdict ?? detail.result.verdict,
      draft,
      filename,
      mime: 'application/zip',
      size: built.zip.length,
      sha256,
      artifactId: artifact.id,
      ...(built.manifest.contentHash !== undefined
        ? { contentHash: built.manifest.contentHash }
        : {}),
      fileCount: built.manifest.files.length,
      diagnostics: built.diagnostics,
      bytes: built.zip,
    };
  }

  // --- Báo cáo + gói mutation (P6.3.12 Q3=A) --------------------------------

  #mutationDocument(runId: string, draftOpt?: boolean): ReportDocument {
    if (this.#mutation === undefined) {
      fail(422, 'RPT-E002', 'MutationService không khả dụng trong phiên này');
    }
    let detail;
    try {
      detail = this.#mutation.getRun(runId);
    } catch (err) {
      fail(
        404,
        'RPT-E002',
        `run mutation '${runId}' không tìm thấy/không phải kind mutation: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (detail.score === undefined) {
      fail(
        422,
        'RPT-E002',
        `run mutation '${runId}' chưa có kết quả (status ${detail.status}) — không sinh báo cáo rỗng giả`,
      );
    }
    const score = detail.score;
    // Run chưa done chỉ DRAFT (Q3=A): draft=false tường minh không
    // gỡ được dấu DRAFT của run cancelled/error (gate đối kháng).
    const draft = draftOpt === true || detail.status !== 'done';
    const pct = (v: number | null): string =>
      v === null ? '—' : `${v.toFixed(1)}%`;
    const sections: ReportSection[] = [
      {
        id: 'summary',
        title: lt('Tổng quan mutation', 'Mutation summary'),
        paragraphs: [
          lt(
            `Mẫu ${String(detail.sample ?? score.sample)} mutant seed ${String(detail.seed ?? '?')}, baseline gốc ${detail.baseline !== undefined ? `${String(detail.baseline.passed)}/${String(detail.baseline.total)} PASS` : 'chưa ghi'}. Score thô ${pct(score.rawScorePercent)} (${String(score.killed)}/${String(score.rawDenominator)}), đã phân loại ${pct(score.classifiedScorePercent)} (${String(score.killed)}/${String(score.classifiedDenominator)}).`,
            `Sample ${String(detail.sample ?? score.sample)} mutants seed ${String(detail.seed ?? '?')}, original baseline ${detail.baseline !== undefined ? `${String(detail.baseline.passed)}/${String(detail.baseline.total)} PASS` : 'not recorded'}. Raw score ${pct(score.rawScorePercent)} (${String(score.killed)}/${String(score.rawDenominator)}), classified ${pct(score.classifiedScorePercent)} (${String(score.killed)}/${String(score.classifiedDenominator)}).`,
          ),
        ],
        tables: [
          {
            id: 'mutation-counts',
            title: lt('Đếm trạng thái', 'Status counts'),
            columns: [
              { key: 'status', label: lt('Trạng thái', 'Status') },
              { key: 'count', label: lt('Số mutant', 'Mutants'), numeric: true },
            ],
            rows: [
              { status: 'killed', count: score.killed },
              { status: 'alive', count: score.alive },
              { status: 'invalid', count: score.invalid },
              { status: 'error', count: score.error },
              { status: 'equivalent (phân loại)', count: score.equivalent },
            ],
          },
        ],
      },
      {
        id: 'mutants',
        title: lt('Kết quả theo mutant', 'Per-mutant results'),
        tables: [
          {
            id: 'mutation-mutants',
            title: lt('Mutant', 'Mutants'),
            columns: [
              { key: 'id', label: lt('Mutant', 'Mutant') },
              { key: 'operator', label: lt('Toán tử', 'Operator') },
              { key: 'file', label: lt('File', 'File') },
              { key: 'line', label: lt('Dòng', 'Line'), numeric: true },
              { key: 'status', label: lt('Trạng thái', 'Status') },
              { key: 'description', label: lt('Mô tả', 'Description') },
              { key: 'original', label: lt('Gốc', 'Original') },
              { key: 'replacement', label: lt('Mutant', 'Replacement') },
              { key: 'classification', label: lt('Phân loại', 'Classification') },
              { key: 'reason', label: lt('Lý do', 'Reason') },
            ],
            rows: detail.results.map((r) => ({
              id: r.id,
              operator: r.operator,
              file: r.file,
              line: r.line,
              status: r.status,
              description: r.description,
              original: r.original,
              replacement: r.replacement,
              classification: r.classification?.kind ?? null,
              reason: r.classification?.reason ?? r.reason ?? null,
            })),
          },
        ],
      },
      {
        id: 'classifications',
        title: lt('Phân loại mutant sống', 'Surviving mutant classifications'),
        ...(detail.classifications.length === 0
          ? {
              missing: [
                lt('Chưa có phân loại nào.', 'No classifications yet.'),
              ],
            }
          : {
              tables: [
                {
                  id: 'mutation-classifications',
                  title: lt('Phân loại', 'Classifications'),
                  columns: [
                    { key: 'mutantId', label: lt('Mutant', 'Mutant') },
                    { key: 'kind', label: lt('Loại', 'Kind') },
                    { key: 'reason', label: lt('Lý do', 'Reason') },
                    { key: 'actor', label: lt('Người phân loại', 'Classified by') },
                    { key: 'at', label: lt('Thời điểm', 'At') },
                    { key: 'current', label: lt('Hiện hành', 'Current') },
                  ],
                  rows: detail.classifications.map((c) => ({
                    mutantId: c.mutantId,
                    kind: c.kind,
                    reason: c.reason,
                    actor: c.actor,
                    at: c.at,
                    current: c.current,
                  })),
                },
              ],
            }),
      },
      {
        id: 'warnings',
        title: lt('Cảnh báo MUT-*', 'MUT-* warnings'),
        paragraphs: [
          lt(
            'MUT-W002: run gắn trạng thái baseline hiện tại (dirty không gắn baseline giả). MUT-W003: mutant error vào mẫu số score thô. Equivalent do engineer phân loại tay — hệ thống không tự nhận diện.',
            'MUT-W002: the run records the current baseline state (dirty never gets a fake baseline). MUT-W003: error mutants count in the raw score denominator. Equivalent is classified manually by an engineer — the system does not detect semantic equivalence.',
          ),
        ],
      },
    ];
    return {
      kind: 'mutation',
      title: lt('Báo cáo mutation testing SCL', 'SCL mutation testing report'),
      subtitle: lt(
        `Run ${detail.id} · mẫu ${String(detail.sample ?? score.sample)} seed ${String(detail.seed ?? '?')}`,
        `Run ${detail.id} · sample ${String(detail.sample ?? score.sample)} seed ${String(detail.seed ?? '?')}`,
      ),
      projectName: this.#projectName(),
      sourceId: detail.id,
      sourceState: detail.status,
      draft,
      ...(draft
        ? {
            draftReason: lt(
              'Run chưa done — báo cáo DRAFT, không phải bằng chứng mutation chính thức.',
              'Run not done — DRAFT report, not official mutation evidence.',
            ),
          }
        : {}),
      generatedAt: this.#iso(),
      summary: [
        { label: lt('Score đã phân loại %', 'Classified score %'), value: score.classifiedScorePercent },
        { label: lt('Score thô %', 'Raw score %'), value: score.rawScorePercent },
        { label: lt('Killed', 'Killed'), value: score.killed },
        { label: lt('Alive', 'Alive'), value: score.alive },
        { label: lt('Invalid', 'Invalid'), value: score.invalid },
        { label: lt('Error', 'Error'), value: score.error },
        { label: lt('Equivalent', 'Equivalent'), value: score.equivalent },
        {
          label: lt('Baseline', 'Baseline'),
          value: detail.baselineId ?? detail.baselineState ?? null,
        },
      ],
      sections,
      evidence: [],
      signatures: [],
      limitations: [
        lt(
          'Chỉ SCL SoftPlc builtin siemens được mutate; controller external/PLC thật hiện rõ không mutate (MUT-W001). Chưa kiểm trên rig PLCSIM/TIA thật.',
          'Only builtin Siemens SoftPlc SCL is mutated; external/real PLC controllers are shown as not mutated (MUT-W001). Not yet verified on a real PLCSIM/TIA rig.',
        ),
        lt(
          'Equivalent không tự nhận diện: phân loại tay của engineer kèm lý do + audit; score đã phân loại chỉ loại equivalent hiện hành khỏi mẫu số.',
          'Equivalent mutants are not auto-detected: manual engineer classification with reason + audit; the classified score only excludes current equivalent mutants from the denominator.',
        ),
        ...LIMITATIONS,
      ],
      testCases: detail.results.map((r) => ({
        id: r.id,
        name: `${r.id} ${r.status}`,
        status:
          r.status === 'killed'
            ? ('pass' as const)
            : r.status === 'alive'
              ? ('fail' as const)
              : ('skipped' as const),
        ...(r.reason !== undefined ? { detail: r.reason } : {}),
      })),
    };
  }

  /**
   * Đóng gói mutation: chỉ engineer; run done bản chính, chưa done
   * chỉ DRAFT tường minh. Artifact kind fat-package (tải chung
   * đường gói) + audit mutation.package.built.
   */
  async buildMutationPackage(
    runId: string,
    body: FatPackageBuildBody,
    actor: ReportActor,
  ): Promise<{
    runId: string;
    state: string;
    draft: boolean;
    filename: string;
    mime: string;
    size: number;
    sha256: string;
    artifactId: string;
    contentHash?: string;
    fileCount: number;
    diagnostics: Diagnostic[];
    bytes: Buffer;
  }> {
    if (actor.role !== 'engineer') {
      fail(403, 'RPT-E005', `vai ${actor.role} không đóng gói mutation được — chỉ engineer`);
    }
    if (this.#mutation === undefined) {
      fail(422, 'RPT-E002', 'MutationService không khả dụng trong phiên này');
    }
    let detail;
    try {
      detail = this.#mutation.packageInputs(runId).detail;
    } catch (err) {
      fail(
        404,
        'PKG-E001',
        `run mutation '${runId}' không tìm thấy/không đóng gói được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (detail.score === undefined) {
      fail(422, 'PKG-E001', `run mutation '${runId}' chưa có kết quả — không đóng gói`);
    }
    const isMain = detail.status === 'done';
    if (!isMain && body.draft !== true) {
      fail(
        422,
        'PKG-E002',
        `run ${runId} status=${detail.status} — bản chính chỉ done; chọn draft=true để đóng gói DRAFT đóng dấu`,
      );
    }
    const draft = body.draft === true || !isMain;
    const { template } = this.#templateFor(body.language);
    const doc = this.#mutationDocument(runId, draft);
    const reportHtml = (await this.#render(doc, template, 'html')).bytes.toString('utf8');
    let reportPdf: Buffer | undefined;
    if (body.includePdf === true) {
      reportPdf = (await this.#render(doc, template, 'pdf')).bytes;
    }
    const mutantsTable = doc.sections
      .flatMap((section) => section.tables ?? [])
      .find((table) => table.id === 'mutation-mutants');
    if (mutantsTable === undefined) fail(422, 'PKG-E001', 'báo cáo mutation thiếu bảng mutant');
    const mutantsXlsx = await renderTableXlsx(mutantsTable, template.language);
    const baseline =
      detail.baselineId !== undefined
        ? this.#baselineForPackage({ baselineId: detail.baselineId })
        : null;
    let built;
    try {
      built = await buildMutationPackage({
        results: {
          format: 'vcs-mutation-results',
          version: 1,
          draft,
          run: {
            id: detail.id,
            status: detail.status,
            sample: detail.sample ?? detail.score.sample,
            seed: detail.seed ?? 0,
            score: detail.score,
            ...(detail.baselineId !== undefined ? { baselineId: detail.baselineId } : {}),
            ...(detail.baselineState !== undefined
              ? { baselineState: detail.baselineState }
              : {}),
            ...(detail.started !== undefined ? { started: detail.started } : {}),
            ...(detail.ended !== undefined ? { ended: detail.ended } : {}),
          },
          selection: (detail.selection ?? {}) as Record<string, unknown>,
          results: detail.results as unknown as Array<Record<string, unknown>>,
          classifications: detail.classifications as unknown as Array<
            Record<string, unknown>
          >,
          baseline,
        },
        reportHtml,
        ...(reportPdf !== undefined ? { reportPdf } : {}),
        mutantsXlsx,
        timestamp: this.#now(),
      });
    } catch (err) {
      if (err instanceof PackageError) throw new ReportServiceError(422, err.diagnostics);
      throw err;
    }
    const filename = `vcs-mutation-package-${runId}${draft ? '-DRAFT' : ''}.zip`;
    const artifact = await this.#artifacts.put(built.zip, {
      kind: 'fat-package',
      mime: 'application/zip',
      meta: {
        filename,
        packageKind: 'mutation',
        runId,
        draft,
        contentHash: built.manifest.contentHash ?? null,
      },
    });
    const sha256 = sha256Hex(built.zip);
    this.#audit(actor, 'mutation.package.built', runId, {
      artifactId: artifact.id,
      filename,
      size: built.zip.length,
      sha256,
      draft,
      status: detail.status,
      contentHash: built.manifest.contentHash ?? null,
      fileCount: built.manifest.files.length,
    });
    return {
      runId,
      state: detail.status,
      draft,
      filename,
      mime: 'application/zip',
      size: built.zip.length,
      sha256,
      artifactId: artifact.id,
      ...(built.manifest.contentHash !== undefined
        ? { contentHash: built.manifest.contentHash }
        : {}),
      fileCount: built.manifest.files.length,
      diagnostics: built.diagnostics,
      bytes: built.zip,
    };
  }

  /** Verify gói tải lên: engineer/witness; audit, không lưu zip. */
  async verifyPackage(
    bytes: Buffer,
    filename: string,
    actor: ReportActor,
  ): Promise<PackageVerifyDto> {
    if (actor.role !== 'engineer' && actor.role !== 'witness') {
      fail(403, 'RPT-E005', `vai ${actor.role} không verify gói FAT được — engineer/witness`);
    }
    if (bytes.length === 0 || bytes.length > MAX_VERIFY_ZIP_BYTES) {
      fail(
        413,
        'PKG-E004',
        `gói '${filename}' ${String(bytes.length)} byte — trần verify ${String(MAX_VERIFY_ZIP_BYTES)} byte`,
      );
    }
    const result = await verifyFatPackage(bytes);
    this.#audit(actor, 'package.verified', result.sessionId ?? filename, {
      filename,
      size: bytes.length,
      sha256: sha256Hex(bytes),
      exitCode: result.exitCode,
      ok: result.ok,
      ...(result.draft !== undefined ? { draft: result.draft } : {}),
    });
    return result;
  }

  /** Lịch sử báo cáo/gói/verify từ audit chỉ-thêm. */
  history(limit = 50): ReportHistoryItemDto[] {
    const actions = ['report.built', 'fat.package.built', 'equivalence.package.built', 'mutation.package.built', 'package.verified'];
    const items = actions.flatMap(
      (action) => this.#repo.listAudit({ limit: 200, offset: 0, action }).items,
    );
    items.sort((a, b) => b.id - a.id);
    return items.slice(0, limit).map((item) => ({
      at: item.at,
      actor: item.actor,
      role: item.role,
      action: item.action,
      entity: item.entity,
      ...(item.detail !== undefined ? { detail: item.detail } : {}),
    }));
  }

  /** Diagnostic mẫu báo cáo cho Problems (tệp sai lộ ra, không nuốt). */
  diagnostics(): Diagnostic[] {
    try {
      return this.template().diagnostics;
    } catch (err) {
      if (err instanceof ReportServiceError) return err.diagnostics;
      throw err;
    }
  }
}
