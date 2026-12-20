// Sửa params thiết bị hàng loạt — @vcs/schemas (docs/specs/
// M6-webapp-spec.md/§7.2, P6.1.4): hàm thuần dùng chung server (giao
// dịch equipment.yaml) + web (diff/reset/provenance ở tab Params hàng
// loạt). Quy ước: giá trị bằng mặc định model KHÔNG ghi vào file (xóa
// khóa param + provenance); sửa khác mặc định ghi provenance 'manual'
// để re-import không ghi đè im lặng (OQ-502). Validate paramsSchema/
// validatePlantConfig ở biên server (@vcs/plant), không ở đây.

import { z } from 'zod';
import type { EquipmentInstance } from './equipment.js';

/** Một ô sửa: đặt giá trị, hoặc reset về mặc định (xóa khóa). */
export const equipmentParamEditSchema = z
  .object({
    equipment: z.string().min(1),
    param: z.string().min(1),
    value: z.union([z.number(), z.boolean(), z.string()]).optional(),
    reset: z.boolean().optional(),
  })
  .superRefine((edit, ctx) => {
    if (edit.reset === true && edit.value !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'edit reset không kèm value' });
    }
    if (edit.reset !== true && edit.value === undefined) {
      ctx.addIssue({ code: 'custom', message: 'edit cần value hoặc reset: true' });
    }
  });
export type EquipmentParamEdit = z.infer<typeof equipmentParamEditSchema>;

export const equipmentParamsBodySchema = z.object({
  edits: z.array(equipmentParamEditSchema).min(1),
  /** Etag equipment.yaml đã đọc (tùy chọn); lệch → 409, không ghi. */
  etag: z.string().nullable().optional(),
});
export type EquipmentParamsBody = z.infer<typeof equipmentParamsBodySchema>;

/** Một thay đổi hiệu lực thật (giá trị hiệu dụng cũ → mới). */
export interface EquipmentParamChange {
  equipment: string;
  param: string;
  /** Giá trị hiệu dụng trước (params ?? mặc định); undefined = chưa có. */
  oldValue: unknown;
  /** Giá trị hiệu dụng sau; bằng mặc định khi reset/set-mặc-định. */
  newValue: unknown;
  defaultValue: unknown;
  /** true khi khóa param bị xóa khỏi file (reset hoặc set = mặc định). */
  reset: boolean;
}

export interface ApplyParamEditsResult {
  equipment: EquipmentInstance[];
  changes: EquipmentParamChange[];
  /** Edit trỏ thiết bị không tồn tại (biên server biến thành diagnostic). */
  unknownEquipment: string[];
}

/** So sánh giá trị param scalar (số/chuỗi/bool) + object lồng qua JSON. */
export function paramValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Giá trị hiệu dụng của một param: file ghi đè, thiếu thì mặc định model. */
export function effectiveParamValue(
  inst: EquipmentInstance,
  param: string,
  defaults: Record<string, unknown>,
): unknown {
  const params = inst.params ?? {};
  return param in params ? params[param] : defaults[param];
}

/**
 * Áp edits lên bản sao equipment (không sửa đầu vào). `defaultsByModel`
 * là defaultParams theo model (server lấy từ registry, web từ
 * GET /api/v1/plant/models). Edit trùng ô: edit sau thắng, change tính
 * theo trạng thái gốc → cuối. Edit không đổi giá trị hiệu dụng không
 * sinh change (nhưng set = mặc định vẫn xóa khóa thừa trong file).
 */
export function applyEquipmentParamEdits(
  equipment: readonly EquipmentInstance[],
  edits: readonly EquipmentParamEdit[],
  defaultsByModel: Readonly<Record<string, Record<string, unknown>>>,
): ApplyParamEditsResult {
  const byId = new Map(equipment.map((inst) => [inst.id, inst]));
  const unknownEquipment: string[] = [];
  // Gom theo ô, giữ thứ tự xuất hiện đầu tiên cho change tất định.
  const cells = new Map<string, EquipmentParamEdit>();
  for (const edit of edits) {
    if (!byId.has(edit.equipment)) {
      if (!unknownEquipment.includes(edit.equipment)) unknownEquipment.push(edit.equipment);
      continue;
    }
    cells.set(`${edit.equipment}\0${edit.param}`, edit);
  }

  const touched = new Map<string, EquipmentInstance>();
  const changes: EquipmentParamChange[] = [];
  for (const edit of cells.values()) {
    const original = byId.get(edit.equipment) as EquipmentInstance;
    const current = touched.get(edit.equipment) ?? {
      ...original,
      ...(original.params !== undefined ? { params: { ...original.params } } : {}),
      ...(original.paramsProvenance !== undefined
        ? { paramsProvenance: { ...original.paramsProvenance } }
        : {}),
    };
    const defaults = defaultsByModel[original.model] ?? {};
    const defaultValue = defaults[edit.param];
    const oldValue = effectiveParamValue(original, edit.param, defaults);
    let params: Record<string, unknown> = { ...(current.params ?? {}) };
    let provenance: Record<string, 'import' | 'manual'> = {
      ...(current.paramsProvenance ?? {}),
    };
    const isReset = edit.reset === true || paramValuesEqual(edit.value, defaultValue);
    let newValue: unknown;
    if (isReset) {
      // Xóa khóa = reset; dựng lại record thay vì delete động (lint).
      params = Object.fromEntries(Object.entries(params).filter(([k]) => k !== edit.param));
      provenance = Object.fromEntries(
        Object.entries(provenance).filter(([k]) => k !== edit.param),
      );
      newValue = defaultValue;
    } else {
      params[edit.param] = edit.value;
      provenance[edit.param] = 'manual';
      newValue = edit.value;
    }
    const next: EquipmentInstance = { ...current };
    if (Object.keys(params).length > 0) next.params = params;
    else delete next.params;
    if (Object.keys(provenance).length > 0) next.paramsProvenance = provenance;
    else delete next.paramsProvenance;
    touched.set(edit.equipment, next);
    if (!paramValuesEqual(oldValue, newValue)) {
      changes.push({
        equipment: edit.equipment,
        param: edit.param,
        oldValue,
        newValue,
        defaultValue,
        reset: isReset,
      });
    }
  }

  return {
    equipment: equipment.map((inst) => touched.get(inst.id) ?? inst),
    changes,
    unknownEquipment,
  };
}

/** Diff params giữa hai bản equipment (cho panel diff trước khi lưu). */
export function diffEquipmentParams(
  before: readonly EquipmentInstance[],
  after: readonly EquipmentInstance[],
  defaultsByModel: Readonly<Record<string, Record<string, unknown>>>,
): EquipmentParamChange[] {
  const afterById = new Map(after.map((inst) => [inst.id, inst]));
  const changes: EquipmentParamChange[] = [];
  for (const inst of before) {
    const next = afterById.get(inst.id);
    if (next === undefined) continue;
    const defaults = defaultsByModel[inst.model] ?? {};
    const params = new Set([
      ...Object.keys(inst.params ?? {}),
      ...Object.keys(next.params ?? {}),
    ]);
    for (const param of [...params].sort()) {
      const oldValue = effectiveParamValue(inst, param, defaults);
      const newValue = effectiveParamValue(next, param, defaults);
      if (paramValuesEqual(oldValue, newValue)) continue;
      changes.push({
        equipment: inst.id,
        param,
        oldValue,
        newValue,
        defaultValue: defaults[param],
        reset: !(param in (next.params ?? {})),
      });
    }
  }
  return changes;
}
