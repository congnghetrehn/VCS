// EquipmentParamsService — @vcs/server (M6 §7.2, P6.1.4): sửa params
// hàng loạt một giao dịch trên equipment.yaml. Lõi thuần
// @vcs/schemas applyEquipmentParamEdits (reset/set-mặc-định xóa khóa,
// provenance manual); ở đây validate paramsSchema từng thiết bị chạm
// tới + validatePlantConfig toàn bộ (chỉ chặn lỗi MỚI phát sinh so
// với trước sửa — lỗi cũ không khóa tab params), etag tùy chọn, ghi
// temp+atomic. Audit equipment.params.updated ở route.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serializeEquipment } from '@vcs/importers';
import { defaultRegistry, validatePlantConfig, type PlantConfig } from '@vcs/plant';
import {
  applyEquipmentParamEdits,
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
  type EquipmentParamChange,
  type EquipmentParamEdit,
  type TagDef,
} from '@vcs/schemas';
import { sha256Hex, writeAtomicFile } from './data-service.js';
import { describeParams } from './zod-describe.js';

export class EquipmentParamsError extends Error {
  readonly status: number;
  readonly diagnostic: Diagnostic;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? diag('PL-E001', 'error', 'lỗi sửa params thiết bị');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostic = first;
    this.diagnostics = diagnostics;
  }
}

export interface EquipmentParamsResult {
  equipment: EquipmentInstance[];
  changes: EquipmentParamChange[];
  diagnostics: Diagnostic[];
  etag: string | null;
  written: boolean;
  oldHash: string | null;
  newHash: string | null;
}

function diagKey(d: Diagnostic): string {
  return JSON.stringify([d.code, d.severity, d.message, d.file ?? '', d.line ?? null]);
}

/** Trừ multiset diagnostics cũ khỏi mới (chỉ lỗi phát sinh mới chặn). */
function newDiagnostics(after: Diagnostic[], before: Diagnostic[]): Diagnostic[] {
  const counts = new Map<string, number>();
  for (const d of before) counts.set(diagKey(d), (counts.get(diagKey(d)) ?? 0) + 1);
  const out: Diagnostic[] = [];
  for (const d of after) {
    const key = diagKey(d);
    const n = counts.get(key) ?? 0;
    if (n > 0) counts.set(key, n - 1);
    else out.push(d);
  }
  return out;
}

interface LoadedEquipment {
  plantRel: string;
  text: string | undefined;
  equipment: EquipmentInstance[];
  tags: TagDef[];
  stepMs: number;
  seed: number;
  plcScanMs: number;
}

export class EquipmentParamsService {
  readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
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

  #config(): { plantRel: string; tagsRel: string; stepMs: number; seed: number; plcScanMs: number } {
    let plantRel = 'plant/equipment.yaml';
    let tagsRel = 'tags/tags.yaml';
    let stepMs = 10;
    let seed = 1;
    let plcScanMs = 10;
    const text = this.#read('vcs.project.yaml');
    if (text !== undefined) {
      const parsed = parseYamlWithSchema('vcs.project.yaml', text, projectSchema);
      if (parsed.value !== undefined) {
        plantRel = parsed.value.files.plant;
        tagsRel = parsed.value.files.tags;
        stepMs = parsed.value.simulation.stepMs;
        seed = parsed.value.seed;
        plcScanMs = parsed.value.simulation.plcScanMs;
      }
    }
    return { plantRel, tagsRel, stepMs, seed, plcScanMs };
  }

  /** Etag equipment.yaml hiện tại (GET /api/v1/plant/equipment kèm theo). */
  equipmentEtag(): string | null {
    const { plantRel } = this.#config();
    const text = this.#read(plantRel);
    return text === undefined ? null : sha256Hex(text);
  }

  #load(): LoadedEquipment {
    const cfg = this.#config();
    const text = this.#read(cfg.plantRel);
    let equipment: EquipmentInstance[] = [];
    if (text !== undefined) {
      const parsed = parseYamlWithSchema(cfg.plantRel, text, equipmentFileSchema);
      if (parsed.value === undefined) {
        throw new EquipmentParamsError(422, parsed.diagnostics);
      }
      equipment = parsed.value;
    }
    const tagsText = this.#read(cfg.tagsRel);
    const tags =
      tagsText === undefined
        ? []
        : (parseYamlWithSchema(cfg.tagsRel, tagsText, tagsFileSchema, { shape: TAGS_SHAPE })
            .value?.tags ?? []);
    return { plantRel: cfg.plantRel, text, equipment, tags, stepMs: cfg.stepMs, seed: cfg.seed, plcScanMs: cfg.plcScanMs };
  }

  #validate(equipment: EquipmentInstance[], loaded: LoadedEquipment): Diagnostic[] {
    const cfg: PlantConfig = {
      stepMs: loaded.stepMs,
      seed: loaded.seed,
      equipment,
      tags: new Map(loaded.tags.map((t) => [t.name, t])),
      plcScanMs: loaded.plcScanMs,
    };
    return validatePlantConfig(cfg, cfg.tags);
  }

  /**
   * Áp edits một giao dịch: thiết bị/param lạ, paramsSchema sai, hoặc
   * lỗi plant mới phát sinh → 422 không ghi; etag lệch → 409. Không
   * thay đổi hiệu lực → written=false, không audit/ghi file.
   */
  apply(edits: readonly EquipmentParamEdit[], etag?: string | null): EquipmentParamsResult {
    const loaded = this.#load();
    const abs = this.#abs(loaded.plantRel);
    if (abs === null) {
      throw new EquipmentParamsError(400, [
        diag('PJ-E001', 'error', `đường equipment '${loaded.plantRel}' ngoài whitelist dự án`,
          undefined, PJ_CATALOG.get('PJ-E001')?.hint),
      ]);
    }
    const oldHash = loaded.text === undefined ? null : sha256Hex(loaded.text);
    if (etag !== undefined && etag !== oldHash) {
      throw new EquipmentParamsError(409, [
        diag('PJ-E002', 'error',
          `etag '${loaded.plantRel}' đã lệch (hiện tại ${oldHash ?? 'chưa có file'}) — đọc lại equipment rồi sửa với etag mới`,
          { file: loaded.plantRel }, PJ_CATALOG.get('PJ-E002')?.hint),
      ]);
    }

    const defaultsByModel: Record<string, Record<string, unknown>> = {};
    for (const type of defaultRegistry.list()) {
      const model = defaultRegistry.get(type);
      if (model !== undefined) {
        defaultsByModel[type] = model.defaultParams as Record<string, unknown>;
      }
    }
    const result = applyEquipmentParamEdits(loaded.equipment, edits, defaultsByModel);
    const errors: Diagnostic[] = [];
    for (const id of result.unknownEquipment) {
      errors.push(
        diag('PL-E001', 'error', `Thiết bị '${id}' không tồn tại trong ${loaded.plantRel}`,
          { file: loaded.plantRel }, 'Chọn thiết bị có trong equipment.yaml.'),
      );
    }
    // Param phải là field scalar của paramsSchema model (object lồng
    // không sửa hàng loạt qua ô scalar — sửa ở tab Equipment/file).
    const byId = new Map(loaded.equipment.map((e) => [e.id, e]));
    for (const edit of edits) {
      const inst = byId.get(edit.equipment);
      if (inst === undefined) continue;
      const model = defaultRegistry.get(inst.model);
      if (model === undefined) continue; // validatePlantConfig báo model lạ
      const fields = describeParams(
        model.paramsSchema,
        model.defaultParams as Record<string, unknown>,
      );
      if (!fields.some((f) => f.name === edit.param)) {
        errors.push(
          diag('PL-E001', 'error',
            `Param '${edit.param}' không phải field scalar của model ${inst.model} (thiết bị ${inst.id})`,
            { file: loaded.plantRel },
            `Field sửa được: ${fields.map((f) => f.name).join(', ') || '(không có)'}.`),
        );
      }
    }
    if (errors.length > 0) throw new EquipmentParamsError(422, errors);

    if (result.changes.length === 0) {
      return {
        equipment: loaded.equipment,
        changes: [],
        diagnostics: [],
        etag: oldHash,
        written: false,
        oldHash,
        newHash: oldHash,
      };
    }

    // paramsSchema từng thiết bị chạm tới (merged defaults + params).
    const touched = new Set(result.changes.map((c) => c.equipment));
    for (const inst of result.equipment) {
      if (!touched.has(inst.id)) continue;
      const model = defaultRegistry.get(inst.model);
      if (model === undefined) continue;
      const merged = {
        ...(model.defaultParams as Record<string, unknown>),
        ...(inst.params ?? {}),
      };
      const parsed = model.paramsSchema.safeParse(merged);
      if (!parsed.success) {
        errors.push(
          diag('PL-E001', 'error',
            `Params của thiết bị ${inst.id} (model ${inst.model}) không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            { file: loaded.plantRel }, 'Sửa giá trị theo paramsSchema của model rồi lưu lại.'),
        );
      }
    }
    if (errors.length > 0) throw new EquipmentParamsError(422, errors);

    const before = this.#validate(loaded.equipment, loaded);
    const after = this.#validate(result.equipment, loaded);
    const fresh = newDiagnostics(after, before);
    const freshErrors = fresh.filter((d) => d.severity === 'error');
    if (freshErrors.length > 0) throw new EquipmentParamsError(422, fresh);

    const text = serializeEquipment(result.equipment);
    if (!existsSync(abs) && loaded.text === undefined) {
      // equipment.yaml chưa có mà đã có changes là không thể (thiết bị
      // phải tồn tại) — giữ nhánh tường minh thay vì ghi file rỗng.
      throw new EquipmentParamsError(422, [
        diag('PL-E001', 'error', `Chưa có ${loaded.plantRel} để sửa params`,
          { file: loaded.plantRel }, 'Tạo thiết bị trong Plant Designer trước.'),
      ]);
    }
    writeAtomicFile(abs, Buffer.from(text, 'utf8'));
    return {
      equipment: result.equipment,
      changes: result.changes,
      diagnostics: fresh,
      etag: sha256Hex(text),
      written: true,
      oldHash,
      newHash: sha256Hex(text),
    };
  }
}
