// DesignReviewService — @vcs/server (M6 §7.5, P6.1.5; Q1/Q2/Q3 chốt A
// 2026-12-20): biên I/O nạp C&E normalized + topology + equipment/tags
// + acceptance tests/design-review.yaml, chạy lõi thuần @vcs/analysis
// DR-001…012. DR-010/011 cấp steps thật từ sequences/*.yaml (P6.3.2);
// không sequence → not-run lý do chưa có sequence. Accept/revoke ghi file
// định nghĩa atomic (audit append-only do route/CLI ghi); xuất báo cáo
// CSV/XLSX/JSON tất định (PDF/HTML chờ P6.3.9).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import ExcelJS from 'exceljs';
import {
  CE_NORMALIZED_FILE,
  DESIGN_REVIEW_FILE,
  parseDesignReviewFile,
  parseSequenceYaml,
  parseTopologyFile,
  runDesignReview,
  serializeDesignReviewFile,
  type DesignReviewCe,
} from '@vcs/analysis';
import {
  acceptanceKey,
  acceptanceSubject,
  diag,
  equipmentFileSchema,
  isProjectRelativePath,
  parseYamlWithSchema,
  projectSchema,
  tagsFileSchema,
  TAGS_SHAPE,
  WA_CATALOG,
  type DesignReviewAcceptance,
  type DesignReviewFinding,
  type DesignReviewResult,
  type Diagnostic,
} from '@vcs/schemas';
import { ceMatrixSchema } from '@vcs/testing';
import { sha256Hex, writeAtomicFile } from './data-service.js';

export class DesignReviewServiceError extends Error {
  readonly status: number;
  readonly diagnostic: Diagnostic;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? diag('WA-E001', 'error', 'lỗi design review service');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostic = first;
    this.diagnostics = diagnostics;
  }
}

export interface DesignReviewReport extends DesignReviewResult {
  /** Chẩn đoán lúc nạp (C&E/topology/acceptance hỏng) — không nuốt. */
  loadDiagnostics: Diagnostic[];
  acceptancePath: string;
  /** sha256 file acceptance hiện tại; null khi chưa có file. */
  acceptanceEtag: string | null;
  /** Lý do DR-010/011 chưa chạy (hiện tường minh ở UI/CLI). */
  sequenceNote: string;
  generatedFrom: {
    ce: { file: string; exists: boolean; causes: number; effects: number; cells: number };
    topology: { file: string; exists: boolean; nodes: number; edges: number };
    equipment: { file: string; count: number };
    tags: { file: string; count: number };
    acceptance: { file: string; exists: boolean; count: number };
    sequences: { files: string[] };
  };
}

export interface DesignReviewAcceptResult {
  finding: DesignReviewFinding;
  acceptance: DesignReviewAcceptance;
  etag: string;
  oldHash: string | null;
  newHash: string;
}

export interface DesignReviewRevokeResult {
  key: string;
  removed: DesignReviewAcceptance;
  etag: string;
  oldHash: string | null;
  newHash: string;
}

export class DesignReviewService {
  readonly dir: string;
  #cache: { fingerprint: string; report: DesignReviewReport } | undefined;

  constructor(dir: string) {
    this.dir = dir;
  }

  invalidate(): void {
    this.#cache = undefined;
  }

  #abs(rel: string): string | null {
    if (!isProjectRelativePath(rel)) return null;
    return join(this.dir, ...rel.split('/'));
  }

  #read(rel: string): string | undefined {
    const abs = this.#abs(rel);
    if (abs === null) return undefined;
    try {
      return readFileSync(abs, 'utf8');
    } catch {
      return undefined;
    }
  }

  #paths(): { plantRel: string; tagsRel: string; topologyRel: string } {
    let plantRel = 'plant/equipment.yaml';
    let tagsRel = 'tags/tags.yaml';
    const text = this.#read('vcs.project.yaml');
    if (text !== undefined) {
      const parsed = parseYamlWithSchema('vcs.project.yaml', text, projectSchema);
      if (parsed.value !== undefined) {
        plantRel = parsed.value.files.plant;
        tagsRel = parsed.value.files.tags;
      }
    }
    const slash = plantRel.lastIndexOf('/');
    const topologyRel = slash >= 0 ? `${plantRel.slice(0, slash)}/topology.yaml` : 'topology.yaml';
    return { plantRel, tagsRel, topologyRel };
  }

  #sequenceFiles(): string[] {
    try {
      return readdirSync(join(this.dir, 'sequences'))
        .filter((n) => /\.ya?ml$/i.test(n))
        .sort();
    } catch {
      return [];
    }
  }

  /** Parse sequences/*.yaml thành steps DR-010/011; file hỏng → SEQ-* lộ ra, không cấp dữ liệu nửa vời. */
  #sequences(files: string[]): {
    sequences: Array<{ id: string; steps: Array<{ equipment: string; action: 'start' | 'stop' }> }>;
    diagnostics: Diagnostic[];
    texts: string[];
  } {
    const sequences: Array<{
      id: string;
      steps: Array<{ equipment: string; action: 'start' | 'stop' }>;
    }> = [];
    const diagnostics: Diagnostic[] = [];
    const texts: string[] = [];
    for (const file of files) {
      const rel = `sequences/${file}`;
      const text = this.#read(rel) ?? '';
      texts.push(text);
      const parsed = parseSequenceYaml(text, rel);
      diagnostics.push(...parsed.diagnostics);
      if (parsed.sequence === undefined) continue;
      sequences.push({
        id: parsed.sequence.id,
        steps: [
          ...parsed.sequence.start.map((s) => ({ equipment: s.eq, action: 'start' as const })),
          ...parsed.sequence.stop.map((s) => ({ equipment: s.eq, action: 'stop' as const })),
        ],
      });
    }
    return { sequences, diagnostics, texts };
  }

  report(): DesignReviewReport {
    const { plantRel, tagsRel, topologyRel } = this.#paths();
    const ceText = this.#read(CE_NORMALIZED_FILE);
    const topologyText = this.#read(topologyRel);
    const plantText = this.#read(plantRel);
    const tagsText = this.#read(tagsRel);
    const acceptanceText = this.#read(DESIGN_REVIEW_FILE);
    const sequenceFiles = this.#sequenceFiles();
    const sequenceData = this.#sequences(sequenceFiles);
    const fingerprint = sha256Hex(
      [
        plantRel, tagsRel, topologyRel,
        ceText ?? '', topologyText ?? '', plantText ?? '', tagsText ?? '',
        acceptanceText ?? '', sequenceFiles.join(','), ...sequenceData.texts,
      ].join('\0'),
    );
    if (this.#cache?.fingerprint === fingerprint) return this.#cache.report;

    const loadDiagnostics: Diagnostic[] = [];

    // C&E normalized (schema thật của @vcs/testing; hỏng → lộ lỗi, rule
    // C&E not-run thay vì chạy trên dữ liệu nửa vời).
    let ce: DesignReviewCe | undefined;
    if (ceText !== undefined) {
      try {
        const parsed = ceMatrixSchema.safeParse(parseYaml(ceText));
        if (!parsed.success) {
          loadDiagnostics.push(
            diag(
              'CE-E002',
              'error',
              `${CE_NORMALIZED_FILE} không khớp schema C&E normalized (${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}) — design review không chạy rule C&E`,
              { file: CE_NORMALIZED_FILE },
              'Import lại C&E và commit normalized, hoặc sửa file theo schema.',
            ),
          );
        } else {
          ce = {
            causes: parsed.data.causes.map((c) => ({
              id: c.id,
              ...(c.tag !== undefined ? { tag: c.tag } : {}),
              ...(c.equipmentId !== undefined ? { equipmentId: c.equipmentId } : {}),
              ...(c.role !== undefined ? { role: c.role } : {}),
              description: c.description,
              ...(c.src !== undefined ? { src: c.src } : {}),
            })),
            effects: parsed.data.effects.map((e) => ({
              id: e.id,
              verb: e.verb,
              ...(e.equipmentId !== undefined ? { equipmentId: e.equipmentId } : {}),
              description: e.description,
              ...(e.src !== undefined ? { src: e.src } : {}),
            })),
            cells: parsed.data.cells.map((c) => ({
              cause: c.cause,
              effect: c.effect,
              action: c.action,
              ...(c.delayMs !== undefined ? { delayMs: c.delayMs } : {}),
              symbol: c.symbol,
              src: c.src,
            })),
          };
        }
      } catch (err) {
        loadDiagnostics.push(
          diag(
            'CE-E002',
            'error',
            `${CE_NORMALIZED_FILE} không parse được (${err instanceof Error ? err.message : String(err)}) — design review không chạy rule C&E`,
            { file: CE_NORMALIZED_FILE },
            'Import lại C&E và commit normalized.',
          ),
        );
      }
    }

    const topologyParsed = parseTopologyFile(topologyText, topologyRel);
    loadDiagnostics.push(...topologyParsed.diagnostics);

    let equipment: Array<{ id: string; model: string }> = [];
    if (plantText !== undefined) {
      const parsed = parseYamlWithSchema(plantRel, plantText, equipmentFileSchema);
      loadDiagnostics.push(...parsed.diagnostics);
      equipment = (parsed.value ?? []).map((e) => ({ id: e.id, model: e.model }));
    }

    let tagNames: string[] | undefined;
    if (tagsText !== undefined) {
      const parsed = parseYamlWithSchema(tagsRel, tagsText, tagsFileSchema, { shape: TAGS_SHAPE });
      loadDiagnostics.push(...parsed.diagnostics);
      tagNames = (parsed.value?.tags ?? []).map((t) => t.name);
    }

    const acceptanceParsed = parseDesignReviewFile(acceptanceText);
    loadDiagnostics.push(...acceptanceParsed.diagnostics);
    loadDiagnostics.push(...sequenceData.diagnostics);

    const result = runDesignReview({
      ...(ce !== undefined ? { ce } : {}),
      ...(topologyText !== undefined ? { topology: topologyParsed.file } : {}),
      equipment,
      ...(tagNames !== undefined ? { tagNames } : {}),
      ...(sequenceData.sequences.length > 0 ? { sequences: sequenceData.sequences } : {}),
      acceptances: acceptanceParsed.file.acceptances,
    });

    const report: DesignReviewReport = {
      ...result,
      loadDiagnostics,
      acceptancePath: DESIGN_REVIEW_FILE,
      acceptanceEtag: acceptanceText === undefined ? null : sha256Hex(acceptanceText),
      sequenceNote:
        sequenceFiles.length === 0
          ? 'DR-010/011 chưa chạy — chưa có sequence nào trong sequences/*.yaml.'
          : sequenceData.sequences.length === 0
            ? `DR-010/011 chưa chạy — ${String(sequenceFiles.length)} file sequences/ đều hỏng schema (xem SEQ-* ở loadDiagnostics).`
            : `DR-010/011 chạy trên ${String(sequenceData.sequences.length)} sequence từ sequences/*.yaml (kiểm tĩnh thứ tự/C&E, không phải bằng chứng chạy PLC).`,
      generatedFrom: {
        ce: {
          file: CE_NORMALIZED_FILE,
          exists: ceText !== undefined,
          causes: ce?.causes.length ?? 0,
          effects: ce?.effects.length ?? 0,
          cells: ce?.cells.length ?? 0,
        },
        topology: {
          file: topologyRel,
          exists: topologyText !== undefined,
          nodes: topologyParsed.file.nodes.length,
          edges: topologyParsed.file.edges.length,
        },
        equipment: { file: plantRel, count: equipment.length },
        tags: { file: tagsRel, count: tagNames?.length ?? 0 },
        acceptance: {
          file: DESIGN_REVIEW_FILE,
          exists: acceptanceText !== undefined,
          count: acceptanceParsed.file.acceptances.length,
        },
        sequences: { files: sequenceFiles },
      },
    };
    this.#cache = { fingerprint, report };
    return report;
  }

  /** Diagnostic cho Problems: lỗi nạp + finding DR đang mở. */
  diagnostics(): Diagnostic[] {
    const report = this.report();
    return [...report.loadDiagnostics, ...report.diagnostics];
  }

  /**
   * Cause/effect mồ côi đã có finding DR-001/002 (mở hoặc đã chấp nhận)
   * — Problems khử trùng CE-W001/CE-W003 theo tập này.
   */
  suppressedOrphans(): { causes: Set<string>; effects: Set<string> } {
    const causes = new Set<string>();
    const effects = new Set<string>();
    for (const f of this.report().findings) {
      if (f.rule === 'DR-001' && f.subject.cause !== undefined) causes.add(f.subject.cause);
      if (f.rule === 'DR-002' && f.subject.effect !== undefined) effects.add(f.subject.effect);
    }
    return { causes, effects };
  }

  #acceptanceFileForWrite(): {
    text: string | undefined;
    acceptances: DesignReviewAcceptance[];
  } {
    const text = this.#read(DESIGN_REVIEW_FILE);
    const parsed = parseDesignReviewFile(text);
    if (parsed.diagnostics.length > 0) {
      throw new DesignReviewServiceError(422, parsed.diagnostics);
    }
    return { text, acceptances: parsed.file.acceptances };
  }

  #writeAcceptances(
    acceptances: DesignReviewAcceptance[],
    oldText: string | undefined,
  ): { etag: string; oldHash: string | null; newHash: string } {
    const abs = this.#abs(DESIGN_REVIEW_FILE);
    if (abs === null) {
      throw new DesignReviewServiceError(400, [
        diag('WA-E001', 'error', `đường acceptance '${DESIGN_REVIEW_FILE}' ngoài whitelist dự án`,
          undefined, WA_CATALOG.get('WA-E001')?.hint),
      ]);
    }
    const text = serializeDesignReviewFile({ schemaVersion: 1, acceptances });
    writeAtomicFile(abs, Buffer.from(text, 'utf8'));
    this.invalidate();
    return {
      etag: sha256Hex(text),
      oldHash: oldText === undefined ? null : sha256Hex(oldText),
      newHash: sha256Hex(text),
    };
  }

  /**
   * Chấp nhận rủi ro một finding đang mở: ghi tests/design-review.yaml
   * (Q1), audit do caller ghi append-only. Finding không tồn tại → 404,
   * đã accepted → 409, file acceptance hỏng → 422 không ghi đè.
   */
  accept(
    key: string,
    note: string,
    actor: string,
    acceptedAt: string,
  ): DesignReviewAcceptResult {
    const report = this.report();
    const finding = report.findings.find((f) => f.key === key);
    if (finding === undefined) {
      throw new DesignReviewServiceError(404, [
        diag('WA-E001', 'error', `không có finding design review với khóa '${key}' — chạy lại design review để lấy khóa hiện tại`,
          undefined, WA_CATALOG.get('WA-E001')?.hint),
      ]);
    }
    if (finding.status === 'accepted') {
      throw new DesignReviewServiceError(409, [
        diag('WA-E001', 'error', `finding '${key}' đã được chấp nhận rủi ro bởi ${finding.acceptance?.acceptedBy ?? '?'} — thu hồi trước nếu muốn chấp nhận lại`,
          undefined, WA_CATALOG.get('WA-E001')?.hint),
      ]);
    }
    const { text, acceptances } = this.#acceptanceFileForWrite();
    const acceptance: DesignReviewAcceptance = {
      rule: finding.rule,
      ...acceptanceSubject({ rule: finding.rule, ...finding.subject, note, acceptedBy: actor, acceptedAt }),
      note,
      acceptedBy: actor,
      acceptedAt,
    };
    const written = this.#writeAcceptances([...acceptances, acceptance], text);
    const updated = this.report().findings.find((f) => f.key === key) ?? finding;
    return { finding: updated, acceptance, ...written };
  }

  /** Thu hồi chấp nhận rủi ro (xóa mục khỏi file; audit giữ vết).
   * Acceptance stale (finding đã hết) vẫn thu hồi được theo khóa. */
  revoke(key: string): DesignReviewRevokeResult {
    const { text, acceptances } = this.#acceptanceFileForWrite();
    const target = acceptances.find((a) => acceptanceKey(a) === key);
    if (target === undefined) {
      throw new DesignReviewServiceError(404, [
        diag('WA-E001', 'error', `không có mục chấp nhận rủi ro với khóa '${key}' trong ${DESIGN_REVIEW_FILE}`,
          { file: DESIGN_REVIEW_FILE }, WA_CATALOG.get('WA-E001')?.hint),
      ]);
    }
    const written = this.#writeAcceptances(
      acceptances.filter((a) => a !== target),
      text,
    );
    return { key, removed: target, ...written };
  }
}

const EXPORT_COLUMNS = [
  'rule', 'severity', 'status', 'equipment', 'relatedEquipment', 'cause', 'effect',
  'tag', 'sequence', 'members', 'message', 'suggestion', 'evidence',
  'acceptanceNote', 'acceptedBy', 'acceptedAt', 'key',
] as const;

function findingRow(f: DesignReviewFinding): string[] {
  return [
    f.rule,
    f.severity,
    f.status,
    f.subject.equipment ?? '',
    f.subject.relatedEquipment ?? '',
    f.subject.cause ?? '',
    f.subject.effect ?? '',
    f.subject.tag ?? '',
    f.subject.sequence ?? '',
    (f.subject.members ?? []).join('+'),
    f.message,
    f.suggestion,
    f.evidence
      .map((e) => `${e.detail}${e.row !== undefined ? ` (hàng ${String(e.row)}, cột ${String(e.col ?? '')})` : ''}`)
      .join('; '),
    f.acceptance?.note ?? '',
    f.acceptance?.acceptedBy ?? '',
    f.acceptance?.acceptedAt ?? '',
    f.key,
  ];
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV báo cáo design review: UTF-8 BOM, 1 hàng/finding, thứ tự tất định. */
export function designReviewToCsv(report: DesignReviewReport): string {
  const lines = [EXPORT_COLUMNS.join(',')];
  for (const f of report.findings) lines.push(findingRow(f).map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** JSON tất định: không timestamp sinh báo cáo, thứ tự khóa cố định. */
export function designReviewToJson(report: DesignReviewReport): string {
  const payload = {
    summary: report.summary,
    rules: report.rules,
    findings: report.findings,
    staleAcceptances: report.staleAcceptances,
    loadDiagnostics: report.loadDiagnostics,
    sequenceNote: report.sequenceNote,
    generatedFrom: report.generatedFrom,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** XLSX: sheet tóm tắt (kèm trạng thái rule) + sheet finding. */
export async function designReviewToXlsx(report: DesignReviewReport): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VCS';
  wb.lastModifiedBy = 'VCS';
  // Ngày cố định để nội dung file tất định (không gắn wall clock).
  wb.created = new Date(Date.UTC(2000, 0, 1));
  wb.modified = new Date(Date.UTC(2000, 0, 1));
  const summary = wb.addWorksheet('Tóm tắt');
  summary.addRows([
    ['Design review C&E/sequence (DR-001…012)'],
    ['Tổng finding', report.summary.total],
    ['Đang mở', report.summary.open],
    ['Đã chấp nhận rủi ro', report.summary.accepted],
    ['Lỗi (error, đang mở)', report.summary.errors],
    ['Cảnh báo (warning, đang mở)', report.summary.warnings],
    [],
    ['Quy tắc', 'Trạng thái', 'Finding', 'Lý do chưa chạy'],
    ...report.rules.map((r) => [r.rule, r.status, r.findings, r.reason ?? '']),
    [],
    [report.sequenceNote],
  ]);
  summary.getColumn(1).width = 32;
  summary.getColumn(2).width = 16;
  summary.getColumn(3).width = 12;
  summary.getColumn(4).width = 90;
  const sheet = wb.addWorksheet('Finding');
  sheet.addRow([...EXPORT_COLUMNS]);
  for (const f of report.findings) sheet.addRow(findingRow(f));
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((col, i) => {
    col.width = [10, 10, 12, 14, 16, 10, 10, 14, 12, 18, 70, 50, 70, 30, 14, 24, 40][i] ?? 16;
  });
  sheet.autoFilter = { from: 'A1', to: `Q${String(report.findings.length + 1)}` };
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
