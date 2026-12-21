// SequenceService — @vcs/server (M6 §9.4, P6.3.2): biên I/O đọc tươi
// sequences/*.yaml + equipment/tags/bindings/topology, validate bằng lõi
// thuần @vcs/analysis, preview GS-01…07 bằng generator @vcs/testing.
// Dùng chung API/CLI parity. Thiếu bindings nhóm không phải lỗi validate
// — preview từng ca UNBOUND SEQ-W001 (Q2: chỉ lệnh PLC thật).

import { existsSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  parseSequenceYaml,
  parseTopologyFile,
  serializeSequence,
  sequenceHash,
  validateGroupBindingKeys,
  validateSequence,
} from '@vcs/analysis';
import {
  SEQ_CATALOG,
  diag,
  equipmentFileSchema,
  isProjectRelativePath,
  parseYamlWithSchema,
  projectSchema,
  tagsFileSchema,
  TAGS_SHAPE,
  type Bindings,
  type Diagnostic,
  type EquipmentInstance,
  type GsCase,
  type SequenceDef,
  type SequenceDetailResponse,
  type SequenceListResponse,
  type SequencePreviewResponse,
  type SequenceSaveResponse,
  type SequenceSummary,
  type TagDef,
  type TopologyFile,
} from '@vcs/schemas';
import {
  coreScenarioEntries,
  emptyBindings,
  generateSequenceTests,
  loadBindings,
} from '@vcs/testing';
import { sha256Hex, writeAtomicFile } from './data-service.js';

export class SequenceServiceError extends Error {
  readonly status: number;
  readonly diagnostic: Diagnostic;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? diag('SEQ-E001', 'error', 'lỗi sequence service');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostic = first;
    this.diagnostics = diagnostics;
  }
}

interface SequenceFileEntry {
  file: string;
  path: string;
  text: string;
  etag: string;
  sequence?: SequenceDef;
  diagnostics: Diagnostic[];
}

interface ProjectContext {
  equipment: EquipmentInstance[];
  tags: TagDef[];
  bindings: Bindings;
  /** Lỗi nạp plant/tags/bindings/topology — phải lộ ra, không nuốt. */
  contextDiagnostics: Diagnostic[];
  topology?: TopologyFile;
}

function seqError(status: number, code: string, message: string, file?: string): SequenceServiceError {
  return new SequenceServiceError(status, [
    diag(code, 'error', message, file !== undefined ? { file } : undefined, SEQ_CATALOG.get(code)?.hint),
  ]);
}

export class SequenceService {
  readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  /**
   * Đường tuyệt đối trong dự án; chặn cả symlink thoát gốc (cùng mẫu
   * FileService#resolveSafe): tổ tiên tồn tại gần nhất phải realpath
   * nằm trong gốc dự án thật — sequences/ là symlink ra ngoài thì
   * đọc/ghi/xóa đều bị chặn, không ghi file ngoài dự án (gate P6.3.2).
   */
  #abs(rel: string): string | null {
    if (!isProjectRelativePath(rel)) return null;
    const root = resolve(this.dir);
    const abs = join(root, ...rel.split('/'));
    let probe = abs;
    while (!existsSync(probe) && probe !== root) probe = dirname(probe);
    let real: string;
    let rootReal: string;
    try {
      real = realpathSync(probe);
      rootReal = existsSync(root) ? realpathSync(root) : root;
    } catch {
      return null;
    }
    const relReal = relative(rootReal, real);
    if (relReal === '..' || relReal.startsWith(`..${sep}`)) return null;
    return abs;
  }

  /** sequences/ tồn tại nhưng thoát gốc qua symlink → diagnostic lỗi. */
  #sequencesEscape(): boolean {
    return existsSync(join(this.dir, 'sequences')) && this.#abs('sequences') === null;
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

  #context(): ProjectContext {
    const { plantRel, tagsRel, topologyRel } = this.#paths();
    const contextDiagnostics: Diagnostic[] = [];
    let equipment: EquipmentInstance[] = [];
    const plantText = this.#read(plantRel);
    if (plantText !== undefined) {
      const parsed = parseYamlWithSchema(plantRel, plantText, equipmentFileSchema);
      equipment = parsed.value ?? [];
      contextDiagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
    }
    let tags: TagDef[] = [];
    const tagsText = this.#read(tagsRel);
    if (tagsText !== undefined) {
      const parsed = parseYamlWithSchema(tagsRel, tagsText, tagsFileSchema, { shape: TAGS_SHAPE });
      tags = parsed.value?.tags ?? [];
      contextDiagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
    }
    let bindings = emptyBindings();
    const bindingsText = this.#read('tests/bindings.yaml');
    if (bindingsText !== undefined) {
      const loaded = loadBindings(bindingsText, { tags, equipment }, 'tests/bindings.yaml');
      if (loaded.bindings !== undefined) bindings = loaded.bindings;
      // Bindings hỏng (khóa lạ/tag treo) → bindings rỗng + lỗi này phải
      // lộ ở list/Problems/preview, không để UNBOUND "chưa có bindings"
      // che nguyên nhân thật (gate P6.3.2).
      contextDiagnostics.push(...loaded.diagnostics);
    }
    const topologyText = this.#read(topologyRel);
    let topology: TopologyFile | undefined;
    if (topologyText !== undefined) {
      const parsed = parseTopologyFile(topologyText, topologyRel);
      topology = parsed.file;
      contextDiagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
    }
    return {
      equipment,
      tags,
      bindings,
      contextDiagnostics,
      ...(topology !== undefined ? { topology } : {}),
    };
  }

  #files(): SequenceFileEntry[] {
    if (this.#sequencesEscape()) return [];
    let names: string[] = [];
    try {
      names = readdirSync(join(this.dir, 'sequences'))
        .filter((n) => /\.ya?ml$/i.test(n))
        .sort();
    } catch {
      return [];
    }
    return names.map((file) => {
      const path = `sequences/${file}`;
      const text = this.#read(path) ?? '';
      const parsed = parseSequenceYaml(text, path);
      const diagnostics = [...parsed.diagnostics];
      const stem = file.replace(/\.ya?ml$/i, '');
      if (parsed.sequence !== undefined && parsed.sequence.id !== stem) {
        diagnostics.push(
          diag(
            'SEQ-E002',
            'error',
            `id sequence '${parsed.sequence.id}' không khớp tên file '${stem}' (${path})`,
            { file: path },
            SEQ_CATALOG.get('SEQ-E002')?.hint,
          ),
        );
      }
      return {
        file,
        path,
        text,
        etag: sha256Hex(text),
        ...(parsed.sequence !== undefined ? { sequence: parsed.sequence } : {}),
        diagnostics,
      };
    });
  }

  /** Toàn bộ diagnostic SEQ-*: parse/id + validate từng sequence + bindings groups treo. */
  #allDiagnostics(ctx: ProjectContext, files: SequenceFileEntry[]): Diagnostic[] {
    const out: Diagnostic[] = [...ctx.contextDiagnostics];
    if (this.#sequencesEscape()) {
      out.push(
        diag(
          'SEQ-E001',
          'error',
          'thư mục sequences/ thoát gốc dự án qua symlink — bị chặn đọc/ghi',
          { file: 'sequences' },
          SEQ_CATALOG.get('SEQ-E001')?.hint,
        ),
      );
    }
    const seen = new Map<string, string>();
    for (const f of files) {
      out.push(...f.diagnostics);
      if (f.sequence === undefined) continue;
      const prev = seen.get(f.sequence.id);
      if (prev !== undefined) {
        out.push(
          diag(
            'SEQ-E002',
            'error',
            `id sequence '${f.sequence.id}' trùng ở ${prev} và ${f.path}`,
            { file: f.path },
            SEQ_CATALOG.get('SEQ-E002')?.hint,
          ),
        );
      } else {
        seen.set(f.sequence.id, f.path);
      }
      out.push(
        ...validateSequence(f.sequence, {
          equipment: ctx.equipment,
          tags: ctx.tags,
          bindings: ctx.bindings,
          ...(ctx.topology !== undefined ? { topology: ctx.topology } : {}),
          file: f.path,
        }),
      );
    }
    out.push(...validateGroupBindingKeys(ctx.bindings, new Set(seen.keys())));
    return out;
  }

  list(): SequenceListResponse {
    const ctx = this.#context();
    const files = this.#files();
    const diagnostics = this.#allDiagnostics(ctx, files);
    const sequences: SequenceSummary[] = files
      .filter((f) => f.sequence !== undefined)
      .map((f) => {
        const seq = f.sequence as SequenceDef;
        return {
          id: seq.id,
          ...(seq.title !== undefined ? { title: seq.title } : {}),
          ...(seq.description !== undefined ? { description: seq.description } : {}),
          path: f.path,
          etag: f.etag,
          hash: sequenceHash(seq),
          group: [...seq.group],
          startOrder: seq.start.map((s) => s.eq),
          stopOrder: seq.stop.map((s) => s.eq),
          ...(seq.materialPath !== undefined ? { materialPath: [...seq.materialPath] } : {}),
          bound: ctx.bindings.groups[seq.id] !== undefined,
          na: { ...seq.na },
        };
      })
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return { sequences, diagnostics };
  }

  #find(id: string): { ctx: ProjectContext; entry: SequenceFileEntry } {
    const ctx = this.#context();
    const files = this.#files();
    const entry = files.find((f) => f.sequence?.id === id);
    if (entry === undefined) {
      throw seqError(404, 'SEQ-E006', `không tìm thấy sequence '${id}' trong sequences/*.yaml`);
    }
    return { ctx, entry };
  }

  get(id: string): SequenceDetailResponse {
    const { ctx, entry } = this.#find(id);
    const seq = entry.sequence as SequenceDef;
    const diagnostics: Diagnostic[] = [
      ...ctx.contextDiagnostics,
      ...entry.diagnostics,
      ...validateSequence(seq, {
        equipment: ctx.equipment,
        tags: ctx.tags,
        bindings: ctx.bindings,
        ...(ctx.topology !== undefined ? { topology: ctx.topology } : {}),
        file: entry.path,
      }),
    ];
    for (const other of this.#files()) {
      if (other.path !== entry.path && other.sequence?.id === id) {
        diagnostics.push(
          diag(
            'SEQ-E002',
            'error',
            `id sequence '${id}' trùng ở ${entry.path} và ${other.path}`,
            { file: other.path },
            SEQ_CATALOG.get('SEQ-E002')?.hint,
          ),
        );
      }
    }
    return {
      sequence: seq,
      path: entry.path,
      etag: entry.etag,
      hash: sequenceHash(seq),
      diagnostics,
    };
  }

  /** Diagnostic SEQ-* cho Problems (lỗi parse/validate/bindings treo). */
  diagnostics(): Diagnostic[] {
    const ctx = this.#context();
    return this.#allDiagnostics(ctx, this.#files());
  }

  save(id: string, sequence: SequenceDef, etag: string | null): SequenceSaveResponse {
    if (sequence.id !== id) {
      throw seqError(
        422,
        'SEQ-E002',
        `id trong body '${sequence.id}' không khớp id đường dẫn '${id}'`,
        `sequences/${id}.yaml`,
      );
    }
    const ctx = this.#context();
    const path = `sequences/${id}.yaml`;
    const abs = this.#abs(path);
    if (abs === null) throw seqError(400, 'SEQ-E002', `id sequence '${id}' không hợp lệ`, path);
    const clash = this.#files().find(
      (f) => f.sequence?.id === id && f.path !== path,
    );
    if (clash !== undefined) {
      throw seqError(
        409,
        'SEQ-E002',
        `id sequence '${id}' đã có ở ${clash.path} — sửa/xóa file đó trước, không tạo bản trùng ${path}`,
        clash.path,
      );
    }
    const existingText = this.#read(path);
    if (etag === null && existingText !== undefined) {
      throw seqError(409, 'SEQ-E007', `file ${path} đã tồn tại — đọc lại rồi lưu kèm etag`, path);
    }
    if (etag !== null && (existingText === undefined || sha256Hex(existingText) !== etag)) {
      throw seqError(409, 'SEQ-E007', `etag ${path} đã lệch (file đổi từ lúc đọc) — đọc lại trước khi lưu`, path);
    }
    const diagnostics = validateSequence(sequence, {
      equipment: ctx.equipment,
      tags: ctx.tags,
      bindings: ctx.bindings,
      ...(ctx.topology !== undefined ? { topology: ctx.topology } : {}),
      file: path,
    });
    const errors = diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) throw new SequenceServiceError(422, errors);
    const text = serializeSequence(sequence);
    writeAtomicFile(abs, Buffer.from(text, 'utf8'));
    return {
      ok: true,
      id,
      path,
      etag: sha256Hex(text),
      hash: sequenceHash(sequence),
      diagnostics,
    };
  }

  delete(id: string, etag: string | null): { ok: true; id: string; path: string } {
    const { entry } = this.#find(id);
    if (etag !== null && etag !== entry.etag) {
      throw seqError(409, 'SEQ-E007', `etag ${entry.path} đã lệch (file đổi từ lúc đọc) — đọc lại trước khi xóa`, entry.path);
    }
    const abs = this.#abs(entry.path);
    if (abs === null || !existsSync(abs)) {
      throw seqError(404, 'SEQ-E006', `không tìm thấy sequence '${id}'`, entry.path);
    }
    rmSync(abs);
    return { ok: true, id, path: entry.path };
  }

  preview(id: string, onlyCase?: GsCase): SequencePreviewResponse {
    const { ctx, entry } = this.#find(id);
    const seq = entry.sequence as SequenceDef;
    const template = coreScenarioEntries().find(
      (e) => e.template.id === 'core.sequence.group_start',
    );
    const result = generateSequenceTests(
      seq,
      {
        equipment: ctx.equipment,
        bindings: ctx.bindings,
        tags: ctx.tags,
        ...(ctx.topology !== undefined ? { topology: ctx.topology } : {}),
        sequenceHash: sequenceHash(seq),
        ...(template !== undefined
          ? {
              template: {
                id: template.template.id,
                version: template.template.version,
                hash: template.hash,
              },
            }
          : {}),
      },
      onlyCase,
    );
    // Lỗi của chính file (id lệch tên file/trùng) + lỗi nạp context
    // (bindings/plant/tags hỏng) phải lộ cạnh kết quả preview; file
    // lỗi thì không trả test generated như thể dùng được.
    const entryErrors = entry.diagnostics.filter((d) => d.severity === 'error');
    const diagnostics = [
      ...ctx.contextDiagnostics,
      ...entry.diagnostics,
      ...result.diagnostics,
    ];
    const cases =
      entryErrors.length === 0
        ? result.cases
        : result.cases.map((c) =>
            c.status === 'generated'
              ? {
                  ...c,
                  status: 'unbound' as const,
                  code: (entryErrors[0] as Diagnostic).code,
                  reason: `file sequence có lỗi ${(entryErrors[0] as Diagnostic).code}: ${(entryErrors[0] as Diagnostic).message}`,
                  tests: [],
                  yaml: '',
                }
              : c,
          );
    return {
      sequenceId: seq.id,
      hash: result.hash,
      cases: cases.map((c) => ({
        case: c.case,
        status: c.status,
        ...(c.code !== undefined ? { code: c.code } : {}),
        ...(c.reason !== undefined ? { reason: c.reason } : {}),
        tests: c.tests.map((t) => ({ id: t.id, title: t.title, requirement: t.requirement })),
        yaml: c.yaml,
      })),
      diagnostics,
    };
  }
}
