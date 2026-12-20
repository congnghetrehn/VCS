// ConsistencyService — @vcs/server (M6 §7.3, P6.1.3): biên I/O nạp
// A=tags.yaml (TagDef), B=plc/import/*.xml đọc TRỰC TIẾP XML gốc qua
// @vcs/vendor-siemens tagTableToTags/dbToTags (kể cả sym: optimized —
// lõi không so địa chỉ tuyệt đối, ⚠ CON-W005), C=entities.yaml của MỌI
// nguồn scada-tags trong sổ (gộp, ghi origin=id nguồn; trùng tên giữa
// các nguồn C là CON-E004), F=equipment.yaml. Lõi thuần @vcs/analysis
// không I/O/không vendor; adapter ở đây dựng địa chỉ cấu trúc.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import {
  checkConsistency,
  parseConsistencyAddress,
  parseSourcesFile,
  SOURCES_FILE,
  toSourceView,
} from '@vcs/analysis';
import {
  diag,
  equipmentFileSchema,
  isProjectRelativePath,
  parseYamlWithSchema,
  projectSchema,
  scadaEntitiesFileSchema,
  tagsFileSchema,
  TAGS_SHAPE,
  type ConsistencyEntity,
  type ConsistencyEquipment,
  type ConsistencyFinding,
  type ConsistencyResult,
  type Diagnostic,
  type TagDef,
} from '@vcs/schemas';
import {
  dbToTags,
  parseSimaticBlock,
  parseSimaticXml,
  tagTableToTags,
  type SimaticBlock,
} from '@vcs/vendor-siemens';
import { sha256Hex } from './data-service.js';

export interface ConsistencySourceInfo {
  id: string;
  kind: string;
  name: string;
  path: string;
  status: string;
  hash?: string;
  currentHash?: string;
  lastImportAt?: string;
  lastImportBy?: string;
}

export interface ConsistencyReport extends ConsistencyResult {
  /** Nguồn trong sổ liên quan (scada-tags/tia-export) + stale/hash/thời điểm. */
  sources: ConsistencySourceInfo[];
  /** Chẩn đoán lúc nạp (XML/YAML hỏng, SML-*) — không nuốt im lặng. */
  loadDiagnostics: Diagnostic[];
  generatedFrom: {
    A: { file: string; count: number };
    B: { files: string[]; count: number };
    C: { sources: string[]; count: number };
    F: { file: string; count: number };
  };
}

function tagToEntity(set: 'A' | 'B', tag: TagDef, file: string, origin: string): ConsistencyEntity {
  const scaling = tag.signal?.scaling;
  return {
    set,
    name: tag.name,
    origin,
    file,
    address: parseConsistencyAddress(tag.address),
    addressRaw: tag.address,
    type: tag.type,
    ...(scaling !== undefined
      ? {
          engMin: scaling.engMin,
          engMax: scaling.engMax,
          ...(scaling.unit !== undefined ? { unit: scaling.unit } : {}),
        }
      : {}),
    ...(tag.description !== undefined ? { description: tag.description } : {}),
    ...(tag.equipment !== undefined ? { equipment: tag.equipment } : {}),
  };
}

export class ConsistencyService {
  readonly dir: string;
  #cache: { fingerprint: string; report: ConsistencyReport } | undefined;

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

  /** Vân tay file đầu vào (path+size+mtime) cho cache Problems/Dashboard. */
  #fingerprint(rels: readonly string[]): string {
    const parts: string[] = [];
    for (const rel of rels) {
      const abs = this.#abs(rel);
      try {
        const st = abs === null ? null : statSync(abs);
        parts.push(`${rel}:${st === null ? 'x' : `${String(st.size)}:${String(st.mtimeMs)}`}`);
      } catch {
        parts.push(`${rel}:x`);
      }
    }
    return sha256Hex(parts.join('|'));
  }

  report(): ConsistencyReport {
    // Cấu hình dự án: đường tags/plant + controller đầu tiên cho B.
    let tagsRel = 'tags/tags.yaml';
    let plantRel = 'plant/equipment.yaml';
    let controller = 'PLC1';
    const projectText = this.#read('vcs.project.yaml');
    if (projectText !== undefined) {
      const parsed = parseYamlWithSchema('vcs.project.yaml', projectText, projectSchema);
      if (parsed.value !== undefined) {
        tagsRel = parsed.value.files.tags;
        plantRel = parsed.value.files.plant;
        controller = parsed.value.controllers[0]?.id ?? controller;
      }
    }

    const xmlFiles = this.#xmlFiles();
    const ledgerText = this.#read(SOURCES_FILE);
    const ledger = parseSourcesFile(ledgerText);
    const scadaEntries = ledger.file.sources.filter((s) => s.kind === 'scada-tags');
    const entityFiles = scadaEntries.map((s) => `sources/${s.id}.entities.yaml`);

    const fingerprint = this.#fingerprint([
      'vcs.project.yaml',
      tagsRel,
      plantRel,
      SOURCES_FILE,
      ...xmlFiles,
      ...entityFiles,
      ...ledger.file.sources.map((s) => s.path),
    ]);
    if (this.#cache?.fingerprint === fingerprint) return this.#cache.report;

    const loadDiagnostics: Diagnostic[] = [...ledger.diagnostics];

    // A: tags.yaml TagDef.
    const aEntities: ConsistencyEntity[] = [];
    let aPresent = false;
    const tagsText = this.#read(tagsRel);
    if (tagsText !== undefined) {
      aPresent = true;
      const parsed = parseYamlWithSchema(tagsRel, tagsText, tagsFileSchema, { shape: TAGS_SHAPE });
      loadDiagnostics.push(...parsed.diagnostics);
      for (const tag of parsed.value?.tags ?? []) {
        aEntities.push(tagToEntity('A', tag, tagsRel, tagsRel));
      }
    }

    // B: plc/import/*.xml gốc → tagTableToTags/dbToTags (không qua merge
    // vào tags.yaml; XML hỏng lộ diagnostic, file khác vẫn đọc).
    const bEntities: ConsistencyEntity[] = [];
    const blocks: Array<{ block: SimaticBlock; file: string }> = [];
    for (const rel of xmlFiles) {
      const text = this.#read(rel);
      if (text === undefined) continue;
      try {
        const doc = parseSimaticXml(text, rel);
        const { block, diagnostics } = parseSimaticBlock(doc);
        loadDiagnostics.push(...diagnostics);
        blocks.push({ block, file: rel });
      } catch (err) {
        loadDiagnostics.push(
          diag(
            'SML-W001',
            'warning',
            `File '${rel}' không đọc được (${err instanceof Error ? err.message : String(err)}) — bỏ qua khỏi tập B`,
            { file: rel },
            'Kiểm tra XML SimaticML gốc trong plc/import/ rồi xuất lại từ TIA.',
          ),
        );
      }
    }
    const udts = new Map<string, SimaticBlock>();
    const fbs = new Map<string, SimaticBlock>();
    for (const { block } of blocks) {
      if (block.kind === 'PlcStruct') udts.set(block.name, block);
      if (block.kind === 'FB') fbs.set(block.name.toLowerCase(), block);
    }
    for (const { block, file } of blocks) {
      if (block.kind === 'PlcTagTable') {
        const { tags, diagnostics } = tagTableToTags(block, {
          controller,
          onUnsupported: 'skip',
          source: file,
        });
        loadDiagnostics.push(...diagnostics);
        for (const tag of tags) bEntities.push(tagToEntity('B', tag, file, file));
      } else if (block.kind === 'GlobalDB' || block.kind === 'InstanceDB') {
        const result = dbToTags(
          block,
          { udts, fbs },
          { controller, onUnsupported: 'skip', source: file },
        );
        loadDiagnostics.push(...result.diagnostics);
        for (const tag of result.tags) bEntities.push(tagToEntity('B', tag, file, file));
      }
    }

    // C: entities.yaml mọi nguồn scada-tags, gộp + origin.
    const cEntities: ConsistencyEntity[] = [];
    const cSources: string[] = [];
    for (const entry of scadaEntries) {
      const rel = `sources/${entry.id}.entities.yaml`;
      const text = this.#read(rel);
      if (text === undefined) continue;
      cSources.push(entry.id);
      const parsed = parseYamlWithSchema(rel, text, scadaEntitiesFileSchema);
      loadDiagnostics.push(...parsed.diagnostics);
      for (const e of parsed.value?.entities ?? []) {
        cEntities.push({
          set: 'C',
          name: e.name,
          origin: entry.id,
          file: rel,
          ...(e.address !== undefined
            ? { address: parseConsistencyAddress(e.address), addressRaw: e.address }
            : {}),
          ...(e.type !== undefined ? { type: e.type } : {}),
          ...(e.engMin !== undefined ? { engMin: e.engMin } : {}),
          ...(e.engMax !== undefined ? { engMax: e.engMax } : {}),
          ...(e.unit !== undefined ? { unit: e.unit } : {}),
          ...(e.description !== undefined ? { description: e.description } : {}),
        });
      }
    }

    // F: equipment.yaml.
    const equipment: ConsistencyEquipment[] = [];
    const plantText = this.#read(plantRel);
    if (plantText !== undefined) {
      const parsed = parseYamlWithSchema(plantRel, plantText, equipmentFileSchema);
      loadDiagnostics.push(...parsed.diagnostics);
      for (const inst of parsed.value ?? []) {
        const params = inst.params ?? {};
        const num = (key: string): number | undefined =>
          typeof params[key] === 'number' ? params[key] : undefined;
        equipment.push({
          id: inst.id,
          signalTags: Object.values(inst.signals ?? {}),
          ...(num('engMin') !== undefined ? { engMin: num('engMin') } : {}),
          ...(num('engMax') !== undefined ? { engMax: num('engMax') } : {}),
          ...(typeof params['unit'] === 'string' ? { unit: params['unit'] } : {}),
        });
      }
    }

    const result = checkConsistency({
      A: aEntities,
      B: bEntities,
      C: cEntities,
      present: { A: aPresent, B: xmlFiles.length > 0, C: cSources.length > 0 },
      equipment,
    });

    const sources: ConsistencySourceInfo[] = ledger.file.sources
      .filter((s) => s.kind === 'scada-tags' || s.kind === 'tia-export')
      .map((entry) => {
        const abs = this.#abs(entry.path);
        let currentHash: string | null = null;
        try {
          if (abs !== null && statSync(abs).isFile()) {
            currentHash = sha256Hex(readFileSync(abs));
          }
        } catch {
          currentHash = null;
        }
        const view = toSourceView(entry, currentHash);
        return {
          id: view.id,
          kind: view.kind,
          name: view.name,
          path: view.path,
          status: view.computedStatus,
          ...(view.hash !== undefined ? { hash: view.hash } : {}),
          ...(view.currentHash !== undefined ? { currentHash: view.currentHash } : {}),
          ...(view.lastImportAt !== undefined ? { lastImportAt: view.lastImportAt } : {}),
          ...(view.lastImportBy !== undefined ? { lastImportBy: view.lastImportBy } : {}),
        };
      });

    const report: ConsistencyReport = {
      ...result,
      sources,
      loadDiagnostics,
      generatedFrom: {
        A: { file: tagsRel, count: aEntities.length },
        B: { files: xmlFiles, count: bEntities.length },
        C: { sources: cSources, count: cEntities.length },
        F: { file: plantRel, count: equipment.length },
      },
    };
    this.#cache = { fingerprint, report };
    return report;
  }

  #xmlFiles(): string[] {
    const dir = join(this.dir, 'plc', 'import');
    if (!existsSync(dir)) return [];
    try {
      return readdirSync(dir)
        .filter((n) => n.toLowerCase().endsWith('.xml'))
        .sort()
        .map((n) => `plc/import/${n}`);
    } catch {
      return [];
    }
  }

  /** Diagnostic CON cho Problems/Dashboard (kèm loadDiagnostics). */
  diagnostics(): Diagnostic[] {
    const report = this.report();
    return [...report.loadDiagnostics, ...report.diagnostics];
  }
}

const EXPORT_COLUMNS = [
  'code', 'severity', 'entity', 'key', 'sets', 'message', 'A', 'B', 'C', 'F', 'suggestion',
] as const;

function findingRow(f: ConsistencyFinding): string[] {
  return [
    f.code,
    f.severity,
    f.name,
    f.key,
    f.sets.join('/'),
    f.message,
    f.values['A'] ?? '',
    f.values['B'] ?? '',
    f.values['C'] ?? '',
    f.values['F'] ?? '',
    f.suggestion ?? '',
  ];
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV danh sách thay đổi: UTF-8 BOM (Excel VN), 1 hàng/finding (Q3). */
export function consistencyToCsv(report: ConsistencyReport): string {
  const lines = [EXPORT_COLUMNS.join(',')];
  for (const f of report.findings) lines.push(findingRow(f).map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** XLSX: sheet tóm tắt + sheet sai khác 1 hàng/finding (Q3, exceljs). */
export async function consistencyToXlsx(report: ConsistencyReport): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const summary = wb.addWorksheet('Tóm tắt');
  summary.addRows([
    ['Nhất quán A/B/C (I/O – PLC – SCADA)'],
    ['Thực thể', report.summary.entities],
    ['Khớp hoàn toàn', report.summary.ok],
    ['Lỗi (error)', report.summary.errors],
    ['Cảnh báo (warning)', report.summary.warnings],
    [],
    ['Tập', 'Có mặt', 'Số thực thể'],
    ['A (I/O tags.yaml)', report.summary.sets.A.present ? 'có' : 'không', report.summary.sets.A.count],
    ['B (PLC SimaticML)', report.summary.sets.B.present ? 'có' : 'không', report.summary.sets.B.count],
    ['C (SCADA)', report.summary.sets.C.present ? 'có' : 'không', report.summary.sets.C.count],
    [],
    ['Mã', 'Số lượng'],
    ...Object.entries(report.summary.byCode).sort().map(([code, n]) => [code, n]),
    [],
    ['Nguồn', 'Loại', 'Trạng thái', 'Hash', 'Lần import gần nhất'],
    ...report.sources.map((s) => [s.id, s.kind, s.status, s.hash ?? '', s.lastImportAt ?? '']),
  ]);
  summary.getColumn(1).width = 28;
  summary.getColumn(2).width = 18;
  summary.getColumn(3).width = 16;
  summary.getColumn(4).width = 68;
  summary.getColumn(5).width = 24;
  const sheet = wb.addWorksheet('Sai khác');
  sheet.addRow([...EXPORT_COLUMNS]);
  for (const f of report.findings) sheet.addRow(findingRow(f));
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((col, i) => {
    col.width = [12, 10, 20, 20, 10, 80, 28, 28, 28, 20, 44][i] ?? 16;
  });
  sheet.autoFilter = { from: 'A1', to: `K${String(report.findings.length + 1)}` };
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

