// Diff ma trận C&E cũ (normalized) với ma trận mới đã parse (M3 §7.5,
// P3.5) — hàm thuần, tất định. Mirror io-list/diff.ts.
// - Khóa so khớp: id cause/effect (không phân biệt hoa/thường),
//   cell theo cặp (cause, effect).
// - So sánh từng trường ngữ nghĩa; `src`/`confidence`/`reasons`/
//   `provenance` KHÔNG so (import không cung cấp — xem commit.ts).
// - Record `provenance: manual` không bị ghi đè/xóa (M3 §7.5); khác
//   giá trị nhưng không áp → `skippedManual`, không gộp vào `unchanged`.

import type { Cause, CeCondition, CeMatrix, Cell, Effect } from './model.js';

/** Một trường thay đổi. `id` là id cause/effect, hoặc `cause/effect`
 *  của cell. */
export interface CeChange {
  kind: 'cause' | 'effect' | 'cell';
  id: string;
  field: string;
  old: unknown;
  next: unknown;
}

export interface CeSkippedManual {
  kind: 'cause' | 'effect' | 'cell';
  id: string;
  /** Trường khác giá trị (rỗng khi lý do là 'removed'). */
  fields: string[];
  reason: 'changed' | 'removed';
}

export interface CeDiffResult {
  addedCauses: string[];
  removedCauses: string[];
  unchangedCauses: string[];
  addedEffects: string[];
  removedEffects: string[];
  unchangedEffects: string[];
  addedCells: string[];
  removedCells: string[];
  unchangedCells: string[];
  changed: CeChange[];
  /** Ngoài các bucket của spec (mirror OQ-355). */
  skippedManual: CeSkippedManual[];
}

export interface CeDiffOptions {
  /** Ghi đè record manual (mặc định false). */
  overwriteManual?: boolean;
}

function byId(a: string, b: string): number {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (la !== lb) return la < lb ? -1 : 1;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function kindRank(kind: CeChange['kind']): number {
  switch (kind) {
    case 'cause': return 0;
    case 'effect': return 1;
    case 'cell': return 2;
  }
}

function cellKey(cause: string, effect: string): string {
  return `${cause.toLowerCase()}/${effect.toLowerCase()}`;
}

function conditionChanges(id: string, oldC: CeCondition, newC: CeCondition): CeChange[] {
  const changes: CeChange[] = [];
  if (oldC.kind !== newC.kind) {
    changes.push({ kind: 'cause', id, field: 'condition.kind', old: oldC.kind, next: newC.kind });
  }
  if (oldC.op !== newC.op) {
    changes.push({ kind: 'cause', id, field: 'condition.op', old: oldC.op ?? null, next: newC.op ?? null });
  }
  if (oldC.value !== newC.value) {
    changes.push({ kind: 'cause', id, field: 'condition.value', old: oldC.value ?? null, next: newC.value ?? null });
  }
  if (oldC.unit !== newC.unit) {
    changes.push({ kind: 'cause', id, field: 'condition.unit', old: oldC.unit ?? null, next: newC.unit ?? null });
  }
  if (oldC.state !== newC.state) {
    changes.push({ kind: 'cause', id, field: 'condition.state', old: oldC.state ?? null, next: newC.state ?? null });
  }
  return changes;
}

/** Các trường cause import cung cấp — so sánh từng trường. */
export function causeFields(oldCause: Cause, newCause: Cause): CeChange[] {
  const changes: CeChange[] = [];
  const id = newCause.id;
  if (oldCause.tag !== newCause.tag) {
    changes.push({ kind: 'cause', id, field: 'tag', old: oldCause.tag ?? null, next: newCause.tag ?? null });
  }
  if (oldCause.equipmentId !== newCause.equipmentId) {
    changes.push({ kind: 'cause', id, field: 'equipmentId', old: oldCause.equipmentId ?? null, next: newCause.equipmentId ?? null });
  }
  if (oldCause.role !== newCause.role) {
    changes.push({ kind: 'cause', id, field: 'role', old: oldCause.role ?? null, next: newCause.role ?? null });
  }
  if (oldCause.description !== newCause.description) {
    changes.push({ kind: 'cause', id, field: 'description', old: oldCause.description, next: newCause.description });
  }
  changes.push(...conditionChanges(id, oldCause.condition, newCause.condition));
  return changes;
}

/** Các trường effect import cung cấp. */
export function effectFields(oldEffect: Effect, newEffect: Effect): CeChange[] {
  const changes: CeChange[] = [];
  const id = newEffect.id;
  if (oldEffect.verb !== newEffect.verb) {
    changes.push({ kind: 'effect', id, field: 'verb', old: oldEffect.verb, next: newEffect.verb });
  }
  if (oldEffect.equipmentId !== newEffect.equipmentId) {
    changes.push({ kind: 'effect', id, field: 'equipmentId', old: oldEffect.equipmentId ?? null, next: newEffect.equipmentId ?? null });
  }
  if (oldEffect.description !== newEffect.description) {
    changes.push({ kind: 'effect', id, field: 'description', old: oldEffect.description, next: newEffect.description });
  }
  if (oldEffect.observeExpr !== newEffect.observeExpr) {
    changes.push({ kind: 'effect', id, field: 'observeExpr', old: oldEffect.observeExpr ?? null, next: newEffect.observeExpr ?? null });
  }
  return changes;
}

/** Các trường cell import cung cấp. */
export function cellFields(oldCell: Cell, newCell: Cell): CeChange[] {
  const changes: CeChange[] = [];
  const id = `${newCell.cause}/${newCell.effect}`;
  if (oldCell.action !== newCell.action) {
    changes.push({ kind: 'cell', id, field: 'action', old: oldCell.action, next: newCell.action });
  }
  if (oldCell.delayMs !== newCell.delayMs) {
    changes.push({ kind: 'cell', id, field: 'delayMs', old: oldCell.delayMs ?? null, next: newCell.delayMs ?? null });
  }
  if (oldCell.symbol !== newCell.symbol) {
    changes.push({ kind: 'cell', id, field: 'symbol', old: oldCell.symbol, next: newCell.symbol });
  }
  return changes;
}

export function diffCeMatrices(oldMatrix: CeMatrix | null, newMatrix: CeMatrix, opts: CeDiffOptions = {}): CeDiffResult {
  const overwriteManual = opts.overwriteManual ?? false;
  const result: CeDiffResult = {
    addedCauses: [],
    removedCauses: [],
    unchangedCauses: [],
    addedEffects: [],
    removedEffects: [],
    unchangedEffects: [],
    addedCells: [],
    removedCells: [],
    unchangedCells: [],
    changed: [],
    skippedManual: [],
  };
  const oldCauses = new Map<string, Cause>();
  const oldEffects = new Map<string, Effect>();
  const oldCells = new Map<string, Cell>();
  if (oldMatrix !== null) {
    for (const c of oldMatrix.causes) oldCauses.set(c.id.toLowerCase(), c);
    for (const e of oldMatrix.effects) oldEffects.set(e.id.toLowerCase(), e);
    for (const c of oldMatrix.cells) oldCells.set(cellKey(c.cause, c.effect), c);
  }

  const applyRecord = (
    kind: CeChange['kind'],
    id: string,
    oldRec: { provenance?: 'import' | 'manual' } | undefined,
    fields: CeChange[],
  ): void => {
    if (oldRec === undefined) {
      if (kind === 'cause') result.addedCauses.push(id);
      else if (kind === 'effect') result.addedEffects.push(id);
      else result.addedCells.push(id);
      return;
    }
    if (oldRec.provenance === 'manual' && !overwriteManual) {
      if (fields.length === 0) {
        if (kind === 'cause') result.unchangedCauses.push(id);
        else if (kind === 'effect') result.unchangedEffects.push(id);
        else result.unchangedCells.push(id);
      } else {
        result.skippedManual.push({ kind, id, fields: fields.map((f) => f.field), reason: 'changed' });
      }
    } else if (fields.length === 0) {
      if (kind === 'cause') result.unchangedCauses.push(id);
      else if (kind === 'effect') result.unchangedEffects.push(id);
      else result.unchangedCells.push(id);
    } else {
      result.changed.push(...fields);
    }
  };

  for (const c of newMatrix.causes) {
    const old = oldCauses.get(c.id.toLowerCase());
    applyRecord('cause', c.id, old, old === undefined ? [] : causeFields(old, c));
  }
  for (const e of newMatrix.effects) {
    const old = oldEffects.get(e.id.toLowerCase());
    applyRecord('effect', e.id, old, old === undefined ? [] : effectFields(old, e));
  }
  for (const c of newMatrix.cells) {
    const key = cellKey(c.cause, c.effect);
    const old = oldCells.get(key);
    applyRecord('cell', `${c.cause}/${c.effect}`, old, old === undefined ? [] : cellFields(old, c));
  }

  if (oldMatrix !== null) {
    const newCauseIds = new Set(newMatrix.causes.map((c) => c.id.toLowerCase()));
    const newEffectIds = new Set(newMatrix.effects.map((e) => e.id.toLowerCase()));
    const newCellKeys = new Set(newMatrix.cells.map((c) => cellKey(c.cause, c.effect)));
    for (const old of oldMatrix.causes) {
      if (newCauseIds.has(old.id.toLowerCase())) continue;
      if (old.provenance === 'manual' && !overwriteManual) {
        result.skippedManual.push({ kind: 'cause', id: old.id, fields: [], reason: 'removed' });
      } else {
        result.removedCauses.push(old.id);
      }
    }
    for (const old of oldMatrix.effects) {
      if (newEffectIds.has(old.id.toLowerCase())) continue;
      if (old.provenance === 'manual' && !overwriteManual) {
        result.skippedManual.push({ kind: 'effect', id: old.id, fields: [], reason: 'removed' });
      } else {
        result.removedEffects.push(old.id);
      }
    }
    for (const old of oldMatrix.cells) {
      if (newCellKeys.has(cellKey(old.cause, old.effect))) continue;
      if (old.provenance === 'manual' && !overwriteManual) {
        result.skippedManual.push({ kind: 'cell', id: `${old.cause}/${old.effect}`, fields: [], reason: 'removed' });
      } else {
        result.removedCells.push(`${old.cause}/${old.effect}`);
      }
    }
  }

  result.addedCauses.sort(byId);
  result.removedCauses.sort(byId);
  result.unchangedCauses.sort(byId);
  result.addedEffects.sort(byId);
  result.removedEffects.sort(byId);
  result.unchangedEffects.sort(byId);
  result.addedCells.sort(byId);
  result.removedCells.sort(byId);
  result.unchangedCells.sort(byId);
  result.changed.sort(
    (a, b) =>
      kindRank(a.kind) - kindRank(b.kind) ||
      byId(a.id, b.id) ||
      (a.field < b.field ? -1 : a.field > b.field ? 1 : 0),
  );
  result.skippedManual.sort((a, b) => kindRank(a.kind) - kindRank(b.kind) || byId(a.id, b.id));
  return result;
}
