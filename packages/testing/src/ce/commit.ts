// Commit diff vào file C&E normalized (M3 §7.5, P3.5).
// Hàm thuần: `applyCeCommit` trả ma trận mới (không ghi file — ghi file
// ở biên CLI); `serializeCeMatrix` dump YAML; `safetyNetCheck` kiểm ma
// trận mới qua `ceMatrixSchema` TRƯỚC khi ghi.
// - Idempotent: commit 2 lần cùng file → diff rỗng + YAML byte-identical
//   (record unchanged giữ nguyên bản cũ kể cả src — mirror OQ-355).
// - Record changed/added lấy bản mới; record manual không bị ghi đè.
// - Sắp xếp ổn định (B26): causes/effects theo id; cells theo
//   (cause, effect); key YAML theo thứ tự cố định trong `ordered*`.

import { stringify as stringifyYaml } from 'yaml';
import {
  diag,
  sortDiagnostics,
  zodIssueParams,
  type Diagnostic,
} from '@vcs/schemas';
import type { Cause, CeCondition, CeMatrix, Cell, Effect } from './model.js';
import { ceMatrixSchema } from './schema.js';
import type { CeDiffResult } from './diff.js';

/** Sắp xếp ổn định: id tăng dần (không phân biệt hoa/thường, rồi theo byte). */
function compareIds(a: string, b: string): number {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (la !== lb) return la < lb ? -1 : 1;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function applyCeCommit(oldMatrix: CeMatrix | null, diff: CeDiffResult, newMatrix: CeMatrix): CeMatrix {
  const newCauses = new Map(newMatrix.causes.map((c) => [c.id.toLowerCase(), c]));
  const newEffects = new Map(newMatrix.effects.map((e) => [e.id.toLowerCase(), e]));
  const newCells = new Map(newMatrix.cells.map((c) => [`${c.cause.toLowerCase()}/${c.effect.toLowerCase()}`, c]));
  const removedCauses = new Set(diff.removedCauses.map((id) => id.toLowerCase()));
  const removedEffects = new Set(diff.removedEffects.map((id) => id.toLowerCase()));
  const removedCells = new Set(diff.removedCells.map((id) => id.toLowerCase()));
  const changedCauseIds = new Set(diff.changed.filter((c) => c.kind === 'cause').map((c) => c.id.toLowerCase()));
  const changedEffectIds = new Set(diff.changed.filter((c) => c.kind === 'effect').map((c) => c.id.toLowerCase()));
  const changedCellIds = new Set(diff.changed.filter((c) => c.kind === 'cell').map((c) => c.id.toLowerCase()));

  const causes: Cause[] = [];
  const effects: Effect[] = [];
  const cells: Cell[] = [];
  if (oldMatrix !== null) {
    for (const old of oldMatrix.causes) {
      const key = old.id.toLowerCase();
      if (removedCauses.has(key)) continue;
      if (changedCauseIds.has(key)) {
        const fresh = newCauses.get(key);
        if (fresh !== undefined) causes.push(fresh);
        continue;
      }
      causes.push(old);
    }
    for (const old of oldMatrix.effects) {
      const key = old.id.toLowerCase();
      if (removedEffects.has(key)) continue;
      if (changedEffectIds.has(key)) {
        const fresh = newEffects.get(key);
        if (fresh !== undefined) effects.push(fresh);
        continue;
      }
      effects.push(old);
    }
    for (const old of oldMatrix.cells) {
      const key = `${old.cause.toLowerCase()}/${old.effect.toLowerCase()}`;
      if (removedCells.has(key)) continue;
      if (changedCellIds.has(key)) {
        const fresh = newCells.get(key);
        if (fresh !== undefined) cells.push(fresh);
        continue;
      }
      cells.push(old);
    }
  }
  for (const id of diff.addedCauses) {
    const fresh = newCauses.get(id.toLowerCase());
    if (fresh !== undefined) causes.push(fresh);
  }
  for (const id of diff.addedEffects) {
    const fresh = newEffects.get(id.toLowerCase());
    if (fresh !== undefined) effects.push(fresh);
  }
  for (const id of diff.addedCells) {
    const fresh = newCells.get(id.toLowerCase());
    if (fresh !== undefined) cells.push(fresh);
  }
  causes.sort((a, b) => compareIds(a.id, b.id));
  effects.sort((a, b) => compareIds(a.id, b.id));
  cells.sort((a, b) => compareIds(a.cause, b.cause) || compareIds(a.effect, b.effect));
  return { causes, effects, cells };
}

function orderedCondition(c: CeCondition): Record<string, unknown> {
  const out: Record<string, unknown> = { kind: c.kind };
  if (c.op !== undefined) out.op = c.op;
  if (c.value !== undefined) out.value = c.value;
  if (c.unit !== undefined) out.unit = c.unit;
  if (c.state !== undefined) out.state = c.state;
  return out;
}

function orderedCause(c: Cause): Record<string, unknown> {
  const out: Record<string, unknown> = { id: c.id };
  if (c.tag !== undefined) out.tag = c.tag;
  if (c.equipmentId !== undefined) out.equipmentId = c.equipmentId;
  if (c.role !== undefined) out.role = c.role;
  out.description = c.description;
  out.condition = orderedCondition(c.condition);
  out.confidence = c.confidence;
  out.reasons = c.reasons;
  if (c.src !== undefined) out.src = c.src;
  if (c.provenance !== undefined) out.provenance = c.provenance;
  return out;
}

function orderedEffect(e: Effect): Record<string, unknown> {
  const out: Record<string, unknown> = { id: e.id, verb: e.verb };
  if (e.equipmentId !== undefined) out.equipmentId = e.equipmentId;
  out.description = e.description;
  if (e.observeExpr !== undefined) out.observeExpr = e.observeExpr;
  out.confidence = e.confidence;
  out.reasons = e.reasons;
  if (e.src !== undefined) out.src = e.src;
  if (e.provenance !== undefined) out.provenance = e.provenance;
  return out;
}

function orderedCell(c: Cell): Record<string, unknown> {
  const out: Record<string, unknown> = { cause: c.cause, effect: c.effect, action: c.action };
  if (c.delayMs !== undefined) out.delayMs = c.delayMs;
  out.symbol = c.symbol;
  out.src = c.src;
  if (c.provenance !== undefined) out.provenance = c.provenance;
  return out;
}

/** Dump ma trận thành YAML normalized — thứ tự key cố định (B26),
 *  `yaml` stringify giữ nguyên thứ tự key của object. */
export function serializeCeMatrix(matrix: CeMatrix): string {
  return stringifyYaml({
    causes: matrix.causes.map(orderedCause),
    effects: matrix.effects.map(orderedEffect),
    cells: matrix.cells.map(orderedCell),
  });
}

/** Lưới an toàn: ma trận mới phải parse được qua `ceMatrixSchema`
 *  (trùng id, khóa lạ… — cùng mã PRJ-E003 như khi load file test).
 *  Trả [] khi hợp lệ. `file` là đường dẫn sẽ ghi (cho report). */
export function safetyNetCheck(matrix: CeMatrix, file = 'tests/ce-matrix.normalized.yaml'): Diagnostic[] {
  const parsed = ceMatrixSchema.safeParse(matrix);
  if (parsed.success) return [];
  const diagnostics: Diagnostic[] = [];
  for (const issue of parsed.error.issues) {
    const params = zodIssueParams(issue);
    const code = params.diagnosticCode ?? 'PRJ-E003';
    diagnostics.push(diag(code, 'error', issue.message, { file }));
  }
  return sortDiagnostics(diagnostics);
}
