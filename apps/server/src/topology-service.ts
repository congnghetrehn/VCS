// TopologyService — @vcs/server (M6 §7.2, P6.1.4): biên I/O cho
// plant/topology.yaml (cạnh equipment.yaml theo files.plant) — đọc
// equipment/tags/C&E normalized, validate TOP-* bằng lõi thuần
// @vcs/analysis, ghi temp+atomic kèm etag, gợi ý cạnh không ghi file.
// Chưa có file = trạng thái trống có lý do (không 500, không ngập
// Problems TOP-W002); file có mặt mới validate đầy đủ.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import {
  layoutTopology,
  parseSequenceYaml,
  parseTopologyFile,
  serializeTopologyFile,
  suggestTopologyEdges,
  suggestedTopologyNodes,
  validateTopology,
  type TopologyCeInput,
} from '@vcs/analysis';
import {
  diag,
  equipmentFileSchema,
  isProjectRelativePath,
  parseYamlWithSchema,
  PJ_CATALOG,
  projectSchema,
  tagsFileSchema,
  TAGS_SHAPE,
  type Diagnostic,
  type EquipmentInstance,
  type TopologyFile,
  type TopologyNode,
  type TopologyResponse,
  type TopologySuggestion,
} from '@vcs/schemas';
import { sha256Hex, writeAtomicFile } from './data-service.js';

export class TopologyServiceError extends Error {
  readonly status: number;
  readonly diagnostic: Diagnostic;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? diag('TOP-E005', 'error', 'lỗi topology service');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostic = first;
    this.diagnostics = diagnostics;
  }
}

export interface TopologySaveResult {
  topology: TopologyFile;
  etag: string;
  diagnostics: Diagnostic[];
  nodesAdded: string[];
  nodesRemoved: string[];
  edgesAdded: string[];
  edgesRemoved: string[];
  oldHash: string | null;
  newHash: string;
}

export interface TopologySuggestResult {
  suggestions: TopologySuggestion[];
  /** Node còn thiếu kèm tọa độ layout gợi ý (áp gợi ý không cần tính lại). */
  nodes: TopologyNode[];
  diagnostics: Diagnostic[];
  /** Gợi ý material từ materialPath của sequences/*.yaml (P6.3.2). */
  sequenceNote: string;
}

const ceInputSchema = z.object({
  causes: z
    .array(
      z.object({
        id: z.string(),
        tag: z.string().optional(),
        equipmentId: z.string().optional(),
        description: z.string().optional(),
      }),
    )
    .default([]),
  effects: z
    .array(
      z.object({
        id: z.string(),
        verb: z.string(),
        equipmentId: z.string().optional(),
        description: z.string().optional(),
      }),
    )
    .default([]),
  cells: z
    .array(
      z.object({
        cause: z.string(),
        effect: z.string(),
        action: z.string().optional(),
        symbol: z.string().optional(),
      }),
    )
    .default([]),
});

export class TopologyService {
  readonly dir: string;
  #cache: { fingerprint: string; response: TopologyResponse } | undefined;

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

  /** Đường file theo vcs.project.yaml: plant/tags + topology cạnh plant. */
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

  get topologyPath(): string {
    return this.#paths().topologyRel;
  }

  #equipment(): { equipment: EquipmentInstance[]; diagnostics: Diagnostic[] } {
    const { plantRel } = this.#paths();
    const text = this.#read(plantRel);
    if (text === undefined) return { equipment: [], diagnostics: [] };
    const parsed = parseYamlWithSchema(plantRel, text, equipmentFileSchema);
    return { equipment: parsed.value ?? [], diagnostics: parsed.diagnostics };
  }

  #tagNames(): string[] {
    const { tagsRel } = this.#paths();
    const text = this.#read(tagsRel);
    if (text === undefined) return [];
    const parsed = parseYamlWithSchema(tagsRel, text, tagsFileSchema, { shape: TAGS_SHAPE });
    return (parsed.value?.tags ?? []).map((t) => t.name);
  }

  #ce(): { ce: TopologyCeInput | undefined; diagnostics: Diagnostic[] } {
    const rel = 'tests/ce-matrix.normalized.yaml';
    const text = this.#read(rel);
    if (text === undefined) return { ce: undefined, diagnostics: [] };
    try {
      const parsed = ceInputSchema.safeParse(parseYaml(text));
      if (!parsed.success) {
        return {
          ce: undefined,
          diagnostics: [
            diag('CE-E002', 'warning',
              `${rel} không khớp schema C&E normalized — gợi ý topology bỏ qua nguồn C&E`,
              { file: rel }, 'Import lại C&E và commit normalized trước khi gợi ý.'),
          ],
        };
      }
      const ce: TopologyCeInput = {
        causes: parsed.data.causes.map((c) => ({
          id: c.id,
          ...(c.tag !== undefined ? { tag: c.tag } : {}),
          ...(c.equipmentId !== undefined ? { equipmentId: c.equipmentId } : {}),
          ...(c.description !== undefined ? { description: c.description } : {}),
        })),
        effects: parsed.data.effects.map((e) => ({
          id: e.id,
          verb: e.verb,
          ...(e.equipmentId !== undefined ? { equipmentId: e.equipmentId } : {}),
          ...(e.description !== undefined ? { description: e.description } : {}),
        })),
        cells: parsed.data.cells.map((c) => ({
          cause: c.cause,
          effect: c.effect,
          ...(c.action !== undefined ? { action: c.action } : {}),
          ...(c.symbol !== undefined ? { symbol: c.symbol } : {}),
        })),
      };
      return { ce, diagnostics: [] };
    } catch (err) {
      return {
        ce: undefined,
        diagnostics: [
          diag('CE-E002', 'warning',
            `${rel} không parse được (${err instanceof Error ? err.message : String(err)}) — gợi ý topology bỏ qua nguồn C&E`,
            { file: rel }, 'Import lại C&E và commit normalized trước khi gợi ý.'),
        ],
      };
    }
  }

  /** Trạng thái topology hiện tại (GET): trống có lý do, không 500. */
  get(): TopologyResponse {
    const { topologyRel } = this.#paths();
    const abs = this.#abs(topologyRel);
    const exists = abs !== null && existsSync(abs);
    const text = exists ? this.#read(topologyRel) : undefined;
    const { equipment, diagnostics: equipmentDiags } = this.#equipment();
    const fingerprint = sha256Hex(
      [topologyRel, text ?? '', equipment.map((e) => e.id).join(',')].join('\0'),
    );
    if (this.#cache?.fingerprint === fingerprint) return this.#cache.response;

    const parsed = parseTopologyFile(text, topologyRel);
    const diagnostics: Diagnostic[] = [...equipmentDiags, ...parsed.diagnostics];
    if (exists && parsed.diagnostics.length === 0) {
      diagnostics.push(
        ...validateTopology(parsed.file, equipment.map((e) => e.id), {
          tagNames: this.#tagNames(),
          file: topologyRel,
        }),
      );
    }
    const response: TopologyResponse = {
      path: topologyRel,
      exists,
      ...(exists
        ? {}
        : {
            reason:
              `Chưa có ${topologyRel} — tạo từ gợi ý C&E/link/tên hoặc bắt đầu trống; ` +
              'thiết bị chưa vào topology chỉ cảnh báo TOP-W002 sau khi file tồn tại.',
          }),
      topology: exists ? parsed.file : { schemaVersion: 1, nodes: [], edges: [] },
      equipment: equipment.map((e) => ({
        id: e.id,
        model: e.model,
        ...(e.controller !== undefined ? { controller: e.controller } : {}),
      })),
      diagnostics,
      etag: text === undefined ? null : sha256Hex(text),
      summary: {
        nodes: exists ? parsed.file.nodes.length : 0,
        edges: exists ? parsed.file.edges.length : 0,
        errors: diagnostics.filter((d) => d.severity === 'error').length,
        warnings: diagnostics.filter((d) => d.severity === 'warning').length,
      },
    };
    this.#cache = { fingerprint, response };
    return response;
  }

  /** Diagnostic TOP-* cho Problems (chỉ khi file tồn tại — xem get()). */
  diagnostics(): Diagnostic[] {
    return this.get().diagnostics.filter((d) => d.code.startsWith('TOP-'));
  }

  /** Gợi ý cạnh + node layout; không ghi file. */
  suggest(existing?: TopologyFile): TopologySuggestResult {
    const current = this.get();
    const base = existing ?? current.topology;
    const { equipment } = this.#equipment();
    const { ce, diagnostics } = this.#ce();
    let sequenceFiles: string[] = [];
    try {
      sequenceFiles = readdirSync(join(this.dir, 'sequences'))
        .filter((n) => /\.ya?ml$/i.test(n))
        .sort();
    } catch {
      sequenceFiles = [];
    }
    // Chỉ materialPath cấp gợi ý cạnh material; start order ngược dòng
    // vật liệu nên tuyệt đối không dùng để suy cạnh (P6.3.2).
    const sequences: Array<{ id: string; materialPath?: string[] }> = [];
    const sequenceDiagnostics: Diagnostic[] = [];
    for (const file of sequenceFiles) {
      const rel = `sequences/${file}`;
      let text = '';
      try {
        text = readFileSync(join(this.dir, 'sequences', file), 'utf8');
      } catch {
        text = '';
      }
      const parsed = parseSequenceYaml(text, rel);
      sequenceDiagnostics.push(...parsed.diagnostics);
      if (parsed.sequence !== undefined) {
        sequences.push({
          id: parsed.sequence.id,
          ...(parsed.sequence.materialPath !== undefined
            ? { materialPath: [...parsed.sequence.materialPath] }
            : {}),
        });
      }
    }
    const suggestions = suggestTopologyEdges({
      equipment,
      existing: base,
      ...(ce !== undefined ? { ce } : {}),
      ...(sequences.length > 0 ? { sequences } : {}),
    });
    const withPath = sequences.filter((x) => x.materialPath !== undefined).length;
    return {
      suggestions,
      nodes: suggestedTopologyNodes(equipment, suggestions, base),
      diagnostics: [...diagnostics, ...sequenceDiagnostics],
      sequenceNote:
        sequenceFiles.length === 0
          ? 'Chưa có sequences/*.yaml — gợi ý hiện chỉ dùng C&E/source link/tiền tố tên.'
          : `Gợi ý material từ materialPath của ${String(withPath)}/${String(sequences.length)} sequence (không suy từ thứ tự start).`,
    };
  }

  /**
   * Lưu topology: etag lệch → 409 PJ-E002; validate error → 422 không
   * ghi nửa vời; cảnh báo TOP-W* vẫn lưu. Ghi temp+atomic, serialize
   * tất định; layout điền tọa độ node thiếu trước khi ghi.
   */
  save(topology: TopologyFile, etag: string | null): TopologySaveResult {
    const { topologyRel } = this.#paths();
    const abs = this.#abs(topologyRel);
    if (abs === null) {
      throw new TopologyServiceError(400, [
        diag('PJ-E001', 'error', `đường topology '${topologyRel}' ngoài whitelist dự án`,
          undefined, PJ_CATALOG.get('PJ-E001')?.hint),
      ]);
    }
    const currentText = existsSync(abs) ? readFileSync(abs, 'utf8') : undefined;
    const currentEtag = currentText === undefined ? null : sha256Hex(currentText);
    if (etag !== currentEtag) {
      throw new TopologyServiceError(409, [
        diag('PJ-E002', 'error',
          `etag '${topologyRel}' đã lệch (hiện tại ${currentEtag ?? 'chưa có file'}) — đọc lại rồi lưu với etag mới, không ghi đè thay đổi ngoài`,
          { file: topologyRel }, PJ_CATALOG.get('PJ-E002')?.hint),
      ]);
    }
    const { equipment } = this.#equipment();
    const laid = layoutTopology(topology);
    const diagnostics = validateTopology(laid, equipment.map((e) => e.id), {
      tagNames: this.#tagNames(),
      file: topologyRel,
    });
    const errors = diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) throw new TopologyServiceError(422, diagnostics);

    const before = parseTopologyFile(currentText, topologyRel).file;
    const text = serializeTopologyFile(laid);
    writeAtomicFile(abs, Buffer.from(text, 'utf8'));
    this.invalidate();
    const beforeNodes = new Set(before.nodes.map((n) => n.equipment));
    const afterNodes = new Set(laid.nodes.map((n) => n.equipment));
    const beforeEdges = new Set(before.edges.map((e) => e.id));
    const afterEdges = new Set(laid.edges.map((e) => e.id));
    return {
      topology: laid,
      etag: sha256Hex(text),
      diagnostics,
      nodesAdded: [...afterNodes].filter((id) => !beforeNodes.has(id)).sort(),
      nodesRemoved: [...beforeNodes].filter((id) => !afterNodes.has(id)).sort(),
      edgesAdded: [...afterEdges].filter((id) => !beforeEdges.has(id)).sort(),
      edgesRemoved: [...beforeEdges].filter((id) => !afterEdges.has(id)).sort(),
      oldHash: currentEtag,
      newHash: sha256Hex(text),
    };
  }
}
