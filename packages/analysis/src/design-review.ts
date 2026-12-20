// Lõi design review C&E/sequence thuần — @vcs/analysis (docs/specs/
// M6-webapp-spec.md/§7.5, P6.1.5; Q1/Q2 chốt A 2026-12-20): 12 quy tắc
// DR-001…012 trên C&E normalized + topology + equipment/tags (+
// sequence khi biên I/O cấp được — schema sequences/*.yaml thuộc M6.3
// nên hiện DR-010/011 là not-run tường minh, không bịa định dạng).
// Chỉ phân tích tĩnh; finding có bằng chứng hàng/cột C&E + gợi ý sửa.
// Chấp nhận rủi ro ở file định nghĩa tests/design-review.yaml (Q1);
// lõi chỉ khớp acceptance theo khóa rule+subject, ghi/audit ở biên.

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  acceptanceKey,
  designReviewFileSchema,
  designReviewKey,
  diag,
  DR_CATALOG,
  type DesignReviewAcceptance,
  type DesignReviewEvidence,
  type DesignReviewFile,
  type DesignReviewFinding,
  type DesignReviewResult,
  type DesignReviewRule,
  type DesignReviewRuleStatus,
  type DesignReviewSubject,
  type Diagnostic,
  type TopologyFile,
} from '@vcs/schemas';
import { topologyAncestors, topologyDescendants } from './topology.js';

export const DESIGN_REVIEW_FILE = 'tests/design-review.yaml';
export const CE_NORMALIZED_FILE = 'tests/ce-matrix.normalized.yaml';

/** Delay coi là bất thường khi ≥ 10× trung vị nhóm và ≥ 60 s (DR-009). */
export const DR_DELAY_OUTLIER_FACTOR = 10;
export const DR_DELAY_OUTLIER_MIN_MS = 60_000;
/** Nhóm delay tối thiểu để xét ngoại lai (ít mẫu thì không kết luận). */
export const DR_DELAY_MIN_SAMPLES = 4;

export interface DesignReviewCeCause {
  id: string;
  tag?: string;
  equipmentId?: string;
  role?: string;
  description: string;
  src?: { file: string; line: number; col: number };
}
export interface DesignReviewCeEffect {
  id: string;
  verb: string;
  equipmentId?: string;
  description: string;
  src?: { file: string; line: number; col: number };
}
export interface DesignReviewCeCell {
  cause: string;
  effect: string;
  action: string;
  delayMs?: number;
  symbol: string;
  src: { file: string; line: number; col: number };
}
export interface DesignReviewCe {
  causes: DesignReviewCeCause[];
  effects: DesignReviewCeEffect[];
  cells: DesignReviewCeCell[];
}

/** Bước sequence (điểm cắm M6.3 — biên I/O chưa cấp từ file). */
export interface DesignReviewSequence {
  id: string;
  steps: Array<{ equipment: string; action: 'start' | 'stop' }>;
}

export interface DesignReviewInput {
  /** Vắng = chưa import C&E → rule C&E not-run có lý do. */
  ce?: DesignReviewCe;
  /** Vắng/rỗng cạnh material → DR-005 not-run có lý do. */
  topology?: TopologyFile;
  equipment: readonly { id: string; model?: string }[];
  /** Vắng = không kiểm DR-012; mảng rỗng = đã kiểm, không tag nào. */
  tagNames?: readonly string[];
  /** Vắng/rỗng = DR-010/011 not-run (chưa schema sequences, M6.3). */
  sequences?: readonly DesignReviewSequence[];
  acceptances?: readonly DesignReviewAcceptance[];
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function severityOf(rule: DesignReviewRule): 'error' | 'warning' {
  return DR_CATALOG.get(rule)?.severity === 'error' ? 'error' : 'warning';
}

interface RawFinding {
  rule: DesignReviewRule;
  subject: DesignReviewSubject;
  message: string;
  suggestion: string;
  evidence: DesignReviewEvidence[];
}

function cellEvidence(
  ce: DesignReviewCe,
  cell: DesignReviewCeCell,
  detail?: string,
): DesignReviewEvidence {
  const cause = ce.causes.find((c) => c.id === cell.cause);
  const effect = ce.effects.find((e) => e.id === cell.effect);
  return {
    source: 'ce',
    detail:
      detail ??
      `C&E ${cell.cause}${cause?.tag !== undefined ? ` (${cause.tag})` : ''} → ` +
        `${cell.effect} ${effect?.verb ?? ''} ${effect?.equipmentId ?? ''} ` +
        `[${cell.symbol}/${cell.action}${cell.delayMs !== undefined ? ` delay ${String(cell.delayMs)} ms` : ''}]`,
    cause: cell.cause,
    effect: cell.effect,
    row: cell.src.line,
    col: cell.src.col,
    file: cell.src.file,
  };
}

function causeEvidence(cause: DesignReviewCeCause): DesignReviewEvidence {
  return {
    source: 'ce',
    detail: `Cause ${cause.id}${cause.tag !== undefined ? ` (${cause.tag})` : ''}: ${cause.description}`,
    cause: cause.id,
    ...(cause.src !== undefined
      ? { row: cause.src.line, col: cause.src.col, file: cause.src.file }
      : {}),
  };
}

function effectEvidence(effect: DesignReviewCeEffect): DesignReviewEvidence {
  return {
    source: 'ce',
    detail: `Effect ${effect.id} ${effect.verb} ${effect.equipmentId ?? ''}: ${effect.description}`,
    effect: effect.id,
    ...(effect.src !== undefined
      ? { row: effect.src.line, col: effect.src.col, file: effect.src.file }
      : {}),
  };
}

/** Cause E-stop: tag/mô tả/role chứa estop/e-stop (không đoán thêm). */
export function isEstopCause(cause: DesignReviewCeCause): boolean {
  const text = `${cause.tag ?? ''} ${cause.role ?? ''} ${cause.description}`;
  return /e-?stop/i.test(text);
}

function isStopCell(cell: DesignReviewCeCell, effect: DesignReviewCeEffect | undefined): boolean {
  return cell.action === 'stop' || cell.action === 'trip' || effect?.verb === 'stop';
}
function isTripCell(cell: DesignReviewCeCell): boolean {
  return cell.action === 'trip';
}
function isStartCell(cell: DesignReviewCeCell, effect: DesignReviewCeEffect | undefined): boolean {
  return cell.action === 'start' || effect?.verb === 'start';
}
function isInhibitCell(cell: DesignReviewCeCell, effect: DesignReviewCeEffect | undefined): boolean {
  return cell.action === 'inhibit' || effect?.verb === 'inhibit';
}
function isResetCell(cell: DesignReviewCeCell, effect: DesignReviewCeEffect | undefined): boolean {
  return cell.action === 'reset' || effect?.verb === 'reset';
}

/** SCC (Tarjan) trên đồ thị có hướng — chu trình DR-006. */
function cyclicComponents(adj: Map<string, string[]>): string[][] {
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  let index = 0;
  const visit = (v: string): void => {
    indices.set(v, index);
    low.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v) ?? 0, indices.get(w) ?? 0));
      }
    }
    if (low.get(v) === indices.get(v)) {
      const comp: string[] = [];
      for (;;) {
        const w = stack.pop() as string;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length > 1) out.push(comp.sort());
    }
  };
  for (const v of [...adj.keys()].sort()) {
    if (!indices.has(v)) visit(v);
  }
  return out.sort((a, b) => cmp(a.join(','), b.join(',')));
}

const SEQUENCE_NOT_RUN =
  'chưa chạy — M6.3: chưa có schema sequences/*.yaml để cấp dữ liệu sequence an toàn (không bịa định dạng)';

/**
 * Chạy design review: tất định (finding sắp theo rule/key), acceptance
 * khớp theo khóa → status accepted (không vào diagnostics/Problems);
 * acceptance không khớp finding → staleAcceptances lộ ra.
 */
export function runDesignReview(input: DesignReviewInput): DesignReviewResult {
  const raw: RawFinding[] = [];
  const status = new Map<DesignReviewRule, { status: 'ran' | 'not-run'; reason?: string }>();
  const ran = (rule: DesignReviewRule): void => {
    status.set(rule, { status: 'ran' });
  };
  const notRun = (rule: DesignReviewRule, reason: string): void => {
    status.set(rule, { status: 'not-run', reason });
  };

  const ce = input.ce;
  const causeById = new Map((ce?.causes ?? []).map((c) => [c.id, c]));
  const effectById = new Map((ce?.effects ?? []).map((e) => [e.id, e]));
  const cellsByCause = new Map<string, DesignReviewCeCell[]>();
  const cellsByEffect = new Map<string, DesignReviewCeCell[]>();
  for (const cell of ce?.cells ?? []) {
    const byCause = cellsByCause.get(cell.cause) ?? [];
    byCause.push(cell);
    cellsByCause.set(cell.cause, byCause);
    const byEffect = cellsByEffect.get(cell.effect) ?? [];
    byEffect.push(cell);
    cellsByEffect.set(cell.effect, byEffect);
  }
  const ceReason = `chưa chạy — chưa có ${CE_NORMALIZED_FILE} (import C&E và commit trước)`;

  if (ce === undefined) {
    for (const rule of [
      'DR-001', 'DR-002', 'DR-003', 'DR-004', 'DR-005', 'DR-006',
      'DR-007', 'DR-008', 'DR-009', 'DR-012',
    ] as DesignReviewRule[]) {
      notRun(rule, ceReason);
    }
  } else {
    // DR-001 cause không effect; DR-002 effect không cause.
    ran('DR-001');
    for (const cause of [...ce.causes].sort((a, b) => cmp(a.id, b.id))) {
      if ((cellsByCause.get(cause.id) ?? []).length === 0) {
        raw.push({
          rule: 'DR-001',
          subject: {
            cause: cause.id,
            ...(cause.equipmentId !== undefined ? { equipment: cause.equipmentId } : {}),
            ...(cause.tag !== undefined ? { tag: cause.tag } : {}),
          },
          message: `Cause ${cause.id} (${cause.description}) không có effect nào trong ma trận C&E`,
          suggestion: DR_CATALOG.get('DR-001')?.hint ?? '',
          evidence: [causeEvidence(cause)],
        });
      }
    }
    ran('DR-002');
    for (const effect of [...ce.effects].sort((a, b) => cmp(a.id, b.id))) {
      if ((cellsByEffect.get(effect.id) ?? []).length === 0) {
        raw.push({
          rule: 'DR-002',
          subject: {
            effect: effect.id,
            ...(effect.equipmentId !== undefined ? { equipment: effect.equipmentId } : {}),
          },
          message: `Effect ${effect.id} (${effect.verb} ${effect.equipmentId ?? ''}) không có cause nào tham chiếu trong ma trận C&E`,
          suggestion: DR_CATALOG.get('DR-002')?.hint ?? '',
          evidence: [effectEvidence(effect)],
        });
      }
    }

    // Gom cell theo thiết bị đích cho DR-003/007/008.
    const stopCellsByEquipment = new Map<string, DesignReviewCeCell[]>();
    const tripCellsByEquipment = new Map<string, DesignReviewCeCell[]>();
    const startCellsByEquipment = new Map<string, DesignReviewCeCell[]>();
    const inhibitEquipment = new Set<string>();
    const resetEquipment = new Set<string>();
    for (const cell of ce.cells) {
      const effect = effectById.get(cell.effect);
      const eq = effect?.equipmentId;
      if (eq === undefined) continue;
      const push = (map: Map<string, DesignReviewCeCell[]>): void => {
        const list = map.get(eq) ?? [];
        list.push(cell);
        map.set(eq, list);
      };
      if (isStopCell(cell, effect)) push(stopCellsByEquipment);
      if (isTripCell(cell)) push(tripCellsByEquipment);
      if (isStartCell(cell, effect)) push(startCellsByEquipment);
      if (isInhibitCell(cell, effect)) inhibitEquipment.add(eq);
      if (isResetCell(cell, effect)) resetEquipment.add(eq);
    }

    // DR-003 chỉ dừng bởi E-stop.
    ran('DR-003');
    for (const eq of [...stopCellsByEquipment.keys()].sort()) {
      const cells = stopCellsByEquipment.get(eq) ?? [];
      const causes = cells
        .map((c) => causeById.get(c.cause))
        .filter((c): c is DesignReviewCeCause => c !== undefined);
      if (causes.length > 0 && causes.every(isEstopCause)) {
        raw.push({
          rule: 'DR-003',
          subject: { equipment: eq },
          message: `Thiết bị ${eq} chỉ bị dừng bởi E-stop (${[...new Set(causes.map((c) => c.id))].sort().join(', ')}) — thiếu bảo vệ riêng`,
          suggestion: DR_CATALOG.get('DR-003')?.hint ?? '',
          evidence: cells.map((c) => cellEvidence(ce, c)),
        });
      }
    }

    // DR-004 một cause vừa start vừa stop/trip cùng thiết bị.
    ran('DR-004');
    for (const cause of [...ce.causes].sort((a, b) => cmp(a.id, b.id))) {
      const byEquipment = new Map<string, { start: DesignReviewCeCell[]; stop: DesignReviewCeCell[] }>();
      for (const cell of cellsByCause.get(cause.id) ?? []) {
        const effect = effectById.get(cell.effect);
        const eq = effect?.equipmentId;
        if (eq === undefined) continue;
        const entry = byEquipment.get(eq) ?? { start: [], stop: [] };
        if (isStartCell(cell, effect)) entry.start.push(cell);
        if (isStopCell(cell, effect)) entry.stop.push(cell);
        byEquipment.set(eq, entry);
      }
      for (const eq of [...byEquipment.keys()].sort()) {
        const entry = byEquipment.get(eq) as { start: DesignReviewCeCell[]; stop: DesignReviewCeCell[] };
        if (entry.start.length > 0 && entry.stop.length > 0) {
          raw.push({
            rule: 'DR-004',
            subject: { equipment: eq, cause: cause.id },
            message: `Cause ${cause.id} vừa khởi động vừa dừng thiết bị ${eq} trong ma trận C&E (mâu thuẫn)`,
            suggestion: DR_CATALOG.get('DR-004')?.hint ?? '',
            evidence: [...entry.start, ...entry.stop].map((c) => cellEvidence(ce, c)),
          });
        }
      }
    }

    // DR-005 trip/stop hạ nguồn thay vì thượng nguồn (material topology).
    const materialEdges = (input.topology?.edges ?? []).filter((e) => e.kind === 'material');
    if (input.topology === undefined || materialEdges.length === 0) {
      notRun(
        'DR-005',
        'chưa chạy — chưa có cạnh material trong plant/topology.yaml để xét hướng lan truyền trip',
      );
    } else {
      ran('DR-005');
      const topology = input.topology;
      const seen = new Set<string>();
      for (const cell of ce.cells) {
        const cause = causeById.get(cell.cause);
        const effect = effectById.get(cell.effect);
        const from = cause?.equipmentId;
        const to = effect?.equipmentId;
        if (from === undefined || to === undefined || from === to) continue;
        if (!isStopCell(cell, effect)) continue;
        // from là thượng nguồn của to mà lại dừng to (hạ nguồn) = sai hướng.
        if (!topologyDescendants(topology, from).includes(to)) continue;
        const dedupe = `${cell.cause}|${to}`;
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        raw.push({
          rule: 'DR-005',
          subject: { equipment: to, relatedEquipment: from, cause: cell.cause, effect: cell.effect },
          message:
            `Cause ${cell.cause} của ${from} dừng ${to} ở hạ nguồn dòng vật liệu ` +
            `(${from} → … → ${to}) thay vì dừng thượng nguồn cấp liệu cho ${from}`,
          suggestion: DR_CATALOG.get('DR-005')?.hint ?? '',
          evidence: [
            cellEvidence(ce, cell),
            {
              source: 'topology',
              detail: `Topology material: ${from} là thượng nguồn của ${to} (ancestors của ${to}: ${topologyAncestors(topology, to).join(', ')})`,
            },
          ],
        });
      }
    }

    // DR-006 chu trình trip/khóa: cạnh C&E causeEq → effectEq (stop/trip/
    // inhibit, bỏ tự nối) + cạnh interlock topology.
    ran('DR-006');
    {
      const adj = new Map<string, string[]>();
      const edgeEvidence = new Map<string, DesignReviewEvidence[]>();
      const addEdge = (from: string, to: string, evidence: DesignReviewEvidence): void => {
        if (from === to) return;
        const list = adj.get(from) ?? [];
        if (!list.includes(to)) list.push(to);
        adj.set(from, list);
        if (!adj.has(to)) adj.set(to, []);
        const key = `${from}->${to}`;
        const ev = edgeEvidence.get(key) ?? [];
        ev.push(evidence);
        edgeEvidence.set(key, ev);
      };
      for (const cell of ce.cells) {
        const cause = causeById.get(cell.cause);
        const effect = effectById.get(cell.effect);
        if (cause?.equipmentId === undefined || effect?.equipmentId === undefined) continue;
        if (!isStopCell(cell, effect) && !isInhibitCell(cell, effect)) continue;
        addEdge(cause.equipmentId, effect.equipmentId, cellEvidence(ce, cell));
      }
      for (const edge of input.topology?.edges ?? []) {
        if (edge.kind !== 'interlock') continue;
        addEdge(edge.from, edge.to, {
          source: 'topology',
          detail: `Topology interlock ${edge.from} → ${edge.to}${edge.viaTag !== undefined ? ` qua ${edge.viaTag}` : ''} (${edge.id})`,
        });
      }
      for (const list of adj.values()) list.sort();
      for (const members of cyclicComponents(adj)) {
        const memberSet = new Set(members);
        const evidence: DesignReviewEvidence[] = [];
        for (const from of members) {
          for (const to of adj.get(from) ?? []) {
            if (memberSet.has(to)) evidence.push(...(edgeEvidence.get(`${from}->${to}`) ?? []));
          }
        }
        raw.push({
          rule: 'DR-006',
          subject: { members },
          message: `Chu trình trip/khóa lẫn nhau giữa ${members.join(', ')} — nguy cơ khóa chết khi khởi động`,
          suggestion: DR_CATALOG.get('DR-006')?.hint ?? '',
          evidence: evidence.length > 0 ? evidence : [{ source: 'ce', detail: members.join(' → ') }],
        });
      }
    }

    // DR-007 start thiếu permissive/inhibit; DR-008 trip chốt thiếu reset.
    ran('DR-007');
    for (const eq of [...startCellsByEquipment.keys()].sort()) {
      if (!inhibitEquipment.has(eq)) {
        raw.push({
          rule: 'DR-007',
          subject: { equipment: eq },
          message: `Thiết bị ${eq} có start trong C&E nhưng không có permissive/inhibit nào`,
          suggestion: DR_CATALOG.get('DR-007')?.hint ?? '',
          evidence: (startCellsByEquipment.get(eq) ?? []).map((c) => cellEvidence(ce, c)),
        });
      }
    }
    ran('DR-008');
    for (const eq of [...tripCellsByEquipment.keys()].sort()) {
      if (!resetEquipment.has(eq)) {
        raw.push({
          rule: 'DR-008',
          subject: { equipment: eq },
          message: `Thiết bị ${eq} bị trip chốt trong C&E nhưng không có đường reset (effect/cell reset) trong ma trận`,
          suggestion: DR_CATALOG.get('DR-008')?.hint ?? '',
          evidence: (tripCellsByEquipment.get(eq) ?? []).map((c) => cellEvidence(ce, c)),
        });
      }
    }

    // DR-009 delay bất thường: 0 tường minh, hoặc ngoại lai so với nhóm.
    ran('DR-009');
    {
      const delayed = ce.cells.filter((c) => c.delayMs !== undefined);
      const nonzero = delayed
        .map((c) => c.delayMs as number)
        .filter((d) => d > 0)
        .sort((a, b) => a - b);
      const median =
        nonzero.length === 0
          ? undefined
          : nonzero.length % 2 === 1
            ? nonzero[Math.floor(nonzero.length / 2)]
            : ((nonzero[nonzero.length / 2 - 1] as number) + (nonzero[nonzero.length / 2] as number)) / 2;
      for (const cell of delayed) {
        const delay = cell.delayMs as number;
        const isZero = delay === 0;
        const isOutlier =
          median !== undefined &&
          nonzero.length >= DR_DELAY_MIN_SAMPLES &&
          delay >= DR_DELAY_OUTLIER_FACTOR * median &&
          delay >= DR_DELAY_OUTLIER_MIN_MS;
        if (!isZero && !isOutlier) continue;
        raw.push({
          rule: 'DR-009',
          subject: { cause: cell.cause, effect: cell.effect },
          message: isZero
            ? `Cell ${cell.cause} → ${cell.effect} khai delay 0 ms tường minh trong C&E`
            : `Cell ${cell.cause} → ${cell.effect} delay ${String(delay)} ms bất thường so với nhóm (trung vị ${String(median)} ms, ${String(nonzero.length)} cell có delay)`,
          suggestion: DR_CATALOG.get('DR-009')?.hint ?? '',
          evidence: [cellEvidence(ce, cell)],
        });
      }
    }

    // DR-012 cause tag không tồn tại/chưa gán.
    if (input.tagNames === undefined) {
      notRun('DR-012', 'chưa chạy — không có danh sách tag (tags.yaml) để đối chiếu cause');
    } else {
      ran('DR-012');
      const tags = new Set(input.tagNames);
      for (const cause of [...ce.causes].sort((a, b) => cmp(a.id, b.id))) {
        if (cause.tag === undefined || cause.tag === '') {
          raw.push({
            rule: 'DR-012',
            subject: {
              cause: cause.id,
              ...(cause.equipmentId !== undefined ? { equipment: cause.equipmentId } : {}),
            },
            message: `Cause ${cause.id} (${cause.description}) chưa gán tag trong ma trận C&E`,
            suggestion: DR_CATALOG.get('DR-012')?.hint ?? '',
            evidence: [causeEvidence(cause)],
          });
        } else if (!tags.has(cause.tag)) {
          raw.push({
            rule: 'DR-012',
            subject: {
              cause: cause.id,
              tag: cause.tag,
              ...(cause.equipmentId !== undefined ? { equipment: cause.equipmentId } : {}),
            },
            message: `Cause ${cause.id} tham chiếu tag '${cause.tag}' không tồn tại trong tags.yaml`,
            suggestion: DR_CATALOG.get('DR-012')?.hint ?? '',
            evidence: [causeEvidence(cause), { source: 'tag', detail: `Tag '${cause.tag}' không có trong tags.yaml` }],
          });
        }
      }
    }
  }

  // DR-010/011 sequence (lõi đủ, biên chưa cấp dữ liệu — Q2).
  const sequences = input.sequences ?? [];
  if (sequences.length === 0) {
    notRun('DR-010', SEQUENCE_NOT_RUN);
    notRun('DR-011', SEQUENCE_NOT_RUN);
  } else if (ce === undefined) {
    notRun('DR-010', ceReason);
    notRun('DR-011', ceReason);
  } else {
    ran('DR-010');
    const ceEquipment = new Set<string>();
    for (const c of ce.causes) if (c.equipmentId !== undefined) ceEquipment.add(c.equipmentId);
    for (const e of ce.effects) if (e.equipmentId !== undefined) ceEquipment.add(e.equipmentId);
    for (const seq of [...sequences].sort((a, b) => cmp(a.id, b.id))) {
      const seenEq = new Set<string>();
      for (const step of seq.steps) {
        if (seenEq.has(step.equipment)) continue;
        seenEq.add(step.equipment);
        if (!ceEquipment.has(step.equipment)) {
          raw.push({
            rule: 'DR-010',
            subject: { equipment: step.equipment, sequence: seq.id },
            message: `Sequence ${seq.id} tham chiếu thiết bị ${step.equipment} không có trong ma trận C&E`,
            suggestion: DR_CATALOG.get('DR-010')?.hint ?? '',
            evidence: [
              {
                source: 'sequence',
                detail: `Sequence ${seq.id} bước ${step.action} ${step.equipment}; thiết bị C&E: ${[...ceEquipment].sort().join(', ') || '(trống)'}`,
              },
            ],
          });
        }
      }
    }
    const materialEdges = (input.topology?.edges ?? []).filter((e) => e.kind === 'material');
    if (input.topology === undefined || materialEdges.length === 0) {
      notRun(
        'DR-011',
        'chưa chạy — chưa có cạnh material trong plant/topology.yaml để xét thứ tự sequence',
      );
    } else {
      ran('DR-011');
      const topology = input.topology;
      for (const seq of [...sequences].sort((a, b) => cmp(a.id, b.id))) {
        for (const action of ['start', 'stop'] as const) {
          const steps = seq.steps.filter((s) => s.action === action).map((s) => s.equipment);
          for (let i = 0; i < steps.length; i += 1) {
            for (let j = i + 1; j < steps.length; j += 1) {
              const first = steps[i] as string;
              const later = steps[j] as string;
              if (first === later) continue;
              // Start phải ngược dòng (hạ nguồn trước): start thượng nguồn
              // trước hạ nguồn = vi phạm. Stop phải xuôi dòng (thượng
              // nguồn trước): stop hạ nguồn trước thượng nguồn = vi phạm.
              const violates =
                action === 'start'
                  ? topologyDescendants(topology, first).includes(later)
                  : topologyDescendants(topology, later).includes(first);
              if (!violates) continue;
              raw.push({
                rule: 'DR-011',
                subject: { equipment: first, relatedEquipment: later, sequence: seq.id },
                message:
                  action === 'start'
                    ? `Sequence ${seq.id} khởi động ${first} trước ${later} ở hạ nguồn (xuôi dòng vật liệu) — phải khởi động hạ nguồn trước`
                    : `Sequence ${seq.id} dừng ${first} trước ${later} ở thượng nguồn — phải dừng thượng nguồn trước`,
                suggestion: DR_CATALOG.get('DR-011')?.hint ?? '',
                evidence: [
                  {
                    source: 'sequence',
                    detail: `Sequence ${seq.id} ${action}: ${steps.join(' → ')}; topology material ${action === 'start' ? `${first} là thượng nguồn của ${later}` : `${later} là thượng nguồn của ${first}`}`,
                  },
                ],
              });
            }
          }
        }
      }
    }
  }

  // Khớp acceptance + sắp xếp tất định + summary/diagnostics.
  const acceptanceByKey = new Map<string, DesignReviewAcceptance>();
  for (const a of input.acceptances ?? []) acceptanceByKey.set(acceptanceKey(a), a);
  const findings: DesignReviewFinding[] = raw
    .map((f) => {
      const key = designReviewKey(f.rule, f.subject);
      const acceptance = acceptanceByKey.get(key);
      return {
        key,
        rule: f.rule,
        severity: severityOf(f.rule),
        status: acceptance !== undefined ? ('accepted' as const) : ('open' as const),
        subject: f.subject,
        message: f.message,
        suggestion: f.suggestion,
        evidence: f.evidence,
        ...(acceptance !== undefined ? { acceptance } : {}),
      };
    })
    .sort((a, b) => cmp(a.rule, b.rule) || cmp(a.key, b.key));
  const findingKeys = new Set(findings.map((f) => f.key));
  const staleAcceptances = (input.acceptances ?? [])
    .filter((a) => !findingKeys.has(acceptanceKey(a)))
    .sort((a, b) => cmp(acceptanceKey(a), acceptanceKey(b)));

  const byRule: Record<string, number> = {};
  for (const f of findings) byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  const rules: DesignReviewRuleStatus[] = (
    [
      'DR-001', 'DR-002', 'DR-003', 'DR-004', 'DR-005', 'DR-006',
      'DR-007', 'DR-008', 'DR-009', 'DR-010', 'DR-011', 'DR-012',
    ] as DesignReviewRule[]
  ).map((rule) => {
    const s = status.get(rule) ?? { status: 'not-run' as const, reason: SEQUENCE_NOT_RUN };
    return {
      rule,
      status: s.status,
      findings: byRule[rule] ?? 0,
      ...(s.reason !== undefined ? { reason: s.reason } : {}),
    };
  });
  const open = findings.filter((f) => f.status === 'open');
  const diagnostics: Diagnostic[] = open.map((f) => {
    const ev = f.evidence[0];
    return diag(
      f.rule,
      f.severity,
      f.message,
      ev?.file !== undefined
        ? { file: ev.file, ...(ev.row !== undefined ? { line: ev.row } : {}), ...(ev.col !== undefined ? { col: ev.col } : {}) }
        : undefined,
      f.suggestion,
    );
  });
  return {
    findings,
    rules,
    summary: {
      total: findings.length,
      open: open.length,
      accepted: findings.length - open.length,
      errors: open.filter((f) => f.severity === 'error').length,
      warnings: open.filter((f) => f.severity === 'warning').length,
      byRule,
    },
    staleAcceptances,
    diagnostics,
  };
}

export interface ParseDesignReviewFileResult {
  file: DesignReviewFile;
  diagnostics: Diagnostic[];
}

/** Parse tests/design-review.yaml; thiếu/rỗng → rỗng v1 không lỗi. */
export function parseDesignReviewFile(
  text: string | undefined,
  file: string = DESIGN_REVIEW_FILE,
): ParseDesignReviewFileResult {
  if (text === undefined || text.trim() === '') {
    return { file: { schemaVersion: 1, acceptances: [] }, diagnostics: [] };
  }
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    return {
      file: { schemaVersion: 1, acceptances: [] },
      diagnostics: [
        diag(
          'PRJ-E002',
          'error',
          `${file} không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file },
          'Sửa cú pháp YAML của file chấp nhận rủi ro design review.',
        ),
      ],
    };
  }
  const parsed = designReviewFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      file: { schemaVersion: 1, acceptances: [] },
      diagnostics: parsed.error.issues.map((issue) =>
        diag(
          'PRJ-E003',
          'error',
          `${file} sai schema tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
          { file },
          'Sửa mục chấp nhận rủi ro theo schema v1 (rule DR-001…012, note/acceptedBy/acceptedAt bắt buộc).',
        ),
      ),
    };
  }
  return { file: parsed.data, diagnostics: [] };
}

/** Serialize tất định: sort theo khóa, khóa theo thứ tự schema. */
export function serializeDesignReviewFile(file: DesignReviewFile): string {
  const acceptances = [...file.acceptances]
    .sort((a, b) => cmp(acceptanceKey(a), acceptanceKey(b)))
    .map((a) => {
      const out: Record<string, unknown> = { rule: a.rule };
      if (a.equipment !== undefined) out['equipment'] = a.equipment;
      if (a.relatedEquipment !== undefined) out['relatedEquipment'] = a.relatedEquipment;
      if (a.cause !== undefined) out['cause'] = a.cause;
      if (a.effect !== undefined) out['effect'] = a.effect;
      if (a.tag !== undefined) out['tag'] = a.tag;
      if (a.sequence !== undefined) out['sequence'] = a.sequence;
      if (a.members !== undefined) out['members'] = [...a.members].sort();
      out['note'] = a.note;
      out['acceptedBy'] = a.acceptedBy;
      out['acceptedAt'] = a.acceptedAt;
      return out;
    });
  return stringifyYaml({ schemaVersion: 1, acceptances }, { lineWidth: 0 });
}

/**
 * Khử trùng Problems: DR-001/DR-002 là cùng sự thật với CE-W001/CE-W003
 * (validate C&E) — khi finding DR đã có mặt (kể cả đã chấp nhận rủi ro,
 * truyền qua `suppressedCauses`/`suppressedEffects`) thì bỏ bản CE-*
 * tương ứng, giữ một mục duy nhất cho mỗi cause/effect mồ côi.
 */
export function dedupeCeOrphanProblems(
  diagnostics: readonly Diagnostic[],
  suppressed?: { causes?: ReadonlySet<string>; effects?: ReadonlySet<string> },
): Diagnostic[] {
  const causes = new Set(suppressed?.causes ?? []);
  const effects = new Set(suppressed?.effects ?? []);
  for (const d of diagnostics) {
    if (d.code === 'DR-001') {
      const m = /^Cause (\S+) /.exec(d.message);
      if (m !== null) causes.add(m[1] as string);
    }
    if (d.code === 'DR-002') {
      const m = /^Effect (\S+) /.exec(d.message);
      if (m !== null) effects.add(m[1] as string);
    }
  }
  return diagnostics.filter((d) => {
    if (d.code === 'CE-W001') {
      const m = /^Cause (\S+) /.exec(d.message);
      return m === null || !causes.has(m[1] as string);
    }
    if (d.code === 'CE-W003') {
      const m = /^Effect (\S+) /.exec(d.message);
      return m === null || !effects.has(m[1] as string);
    }
    return true;
  });
}
