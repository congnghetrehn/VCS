// Resolver bindings C&E — @vcs/testing (M3 §8, P3.6).
// Hàm thuần: CeMatrix + project (tags/equipment/model registry) +
// bindings.yaml → suggestion {stimulus/observe, confidence, reasons} hoặc
// UNBOUND có lý do (TS-E030). Không I/O — project/tags/equipment/model
// registry tiêm vào qua ResolverContext; đọc file ở biên CLI.
//
// Quy tắc resolve theo bảng §8.2 + plan docs/STATE.md/P3.6 (Bảng 1) +
// tier B R-014 (B28–B33, B39): switch_di → source active; analog → value
// v ± margin (margin = max(2% × span, 1); span từ tag scaling trước,
// fallback equipment params, cả hai thiếu → UNBOUND); silo → named source
// inflow/outflow + wait levelPct (confidence 0.8); motor fault → inject
// overload/vfdTrip; runFb lostFeedback → preset noRunFeedback (thiếu
// preset → UNBOUND); conveyor pullCord/zeroSpeed → inject pullCordTrip/
// beltSlip; valve fault → gợi ý 0.3 + needsChoice (chưa chọn → UNBOUND);
// virtual input: có polarity → set (0.8), thiếu → UNBOUND + hint 0.5.
// Ngưỡng chấp nhận tự động: confidence ≥ 0.8 và không needsChoice (B31).

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { defaultRegistry, type ModelRegistry } from '@vcs/plant';
import {
  bindingsSchema,
  diag,
  formatDuration,
  type Bindings,
  type BindingsAction,
  type BindingsEquipment,
  type BindingsStep,
  type Diagnostic,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';
import { normalizeTagName } from '@vcs/importers';

import type { Cause, Cell, CeMatrix } from './model.js';

/** Ngưỡng chấp nhận tự động (B31): ≥ 0.8 mới ghi/sinh, không needsChoice. */
export const ACCEPT_CONFIDENCE = 0.8;

export type SuggestionKind = 'stimulus' | 'observe' | 'blocked' | 'action';

/** Một đề xuất binding (M3 §8.2): `steps` là các bước bindings (mirror DSL),
 *  `expr` là biểu thức quan sát (observe), `equipment` là thiết bị bị khóa
 *  (blocked), `action` là action start/stop/reset (action). Đổi sang bước
 *  DSL (TestStep) là việc của generate (commit 3), không phải resolver. */
export interface Suggestion {
  kind: SuggestionKind;
  steps: BindingsStep[];
  expr?: string;
  equipment?: string;
  action?: BindingsAction;
  confidence: number;
  reasons: string[];
  needsChoice?: string[];
}

/** Một cause/cell không bind được (M3 §8.2/§9.4): mã duy nhất TS-E030
 *  (B40 — resolver là bộ phát duy nhất); `hint` là gợi ý chưa đủ tin cậy. */
export interface UnboundRecord {
  kind: 'unbound';
  code: 'TS-E030';
  reason: string;
  hint?: Suggestion;
}

export type BindingSuggestion = Suggestion | UnboundRecord;

/** Bối cảnh resolver: project + bindings (tiêm vào, không đọc đĩa). */
export interface ResolverContext {
  tags: TagDef[];
  equipment: EquipmentInstance[];
  registry?: ModelRegistry;
  bindings?: Bindings;
  matrix?: CeMatrix;
}

/** Toàn bộ đề xuất cho một ma trận (dùng cho `suggest-bindings`). */
export interface BindingsSuggestions {
  causes: Record<string, BindingSuggestion>;
  effects: Record<string, BindingSuggestion>;
  equipment: Record<string, { start?: Suggestion; stop?: Suggestion; reset?: Suggestion }>;
}

/** Kết quả resolve tiền điều kiện (B32/B33). */
export interface PreconditionResult {
  /** Thiết bị cần chạy, theo startOrder (thiếu → thứ tự cột effect). */
  started: string[];
  /** Cell không khởi động được thiết bị của nó (thiếu binding start). */
  failed: { effect: string; reason: string }[];
  /** Lỗi mức hàng (chu trình permissive / permissive không thỏa được):
   *  cả hàng UNBOUND. */
  unbound: string[];
}

function unbound(reason: string, hint?: Suggestion): UnboundRecord {
  return hint !== undefined
    ? { kind: 'unbound', code: 'TS-E030', reason, hint }
    : { kind: 'unbound', code: 'TS-E030', reason };
}

/** Gợi ý đã đủ tin cậy để ghi/sinh tự động (B31). */
export function isAcceptedSuggestion(s: BindingSuggestion): s is Suggestion {
  return s.kind !== 'unbound' && s.confidence >= ACCEPT_CONFIDENCE && s.needsChoice === undefined;
}

/** Tra tag theo tên (B10: `"4G1..."` khớp `"_4G1..."` qua normalize). */
export function findTag(tags: TagDef[], name: string): TagDef | undefined {
  const exact = tags.find((t) => t.name === name);
  if (exact !== undefined) return exact;
  const normalized = normalizeTagName(name).tag;
  return tags.find((t) => normalizeTagName(t.name).tag === normalized);
}

export function findEquipment(
  equipment: EquipmentInstance[],
  id: string,
): EquipmentInstance | undefined {
  return equipment.find((e) => e.id === id);
}

function modelOf(ctx: ResolverContext, equipment: EquipmentInstance) {
  return (ctx.registry ?? defaultRegistry).get(equipment.model);
}

function numParam(
  params: Record<string, unknown>,
  defaults: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const v = params[key] ?? defaults[key];
  return typeof v === 'number' ? v : fallback;
}

/** Span analog: tag scaling trước, fallback equipment params (B28). */
function analogSpan(
  equipment: EquipmentInstance,
  tag: TagDef | undefined,
): number | undefined {
  const scaling = tag?.signal?.scaling;
  if (scaling !== undefined) {
    return scaling.engMax - scaling.engMin;
  }
  const params = equipment.params ?? {};
  const engMin = params['engMin'];
  const engMax = params['engMax'];
  if (typeof engMin === 'number' && typeof engMax === 'number') return engMax - engMin;
  return undefined;
}

function parseBoolState(state: string): boolean | undefined {
  const s = state.trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'on') return true;
  if (s === 'false' || s === '0' || s === 'off') return false;
  return undefined;
}

function isActiveState(state: string): boolean {
  return ['active', 'low', 'high', 'pressed', 'on', 'true', '1'].includes(
    state.trim().toLowerCase(),
  );
}

// Đổi bước bindings ↔ bước DSL (TestStep) thuộc về generate (commit 3,
// cùng delta DSL thêm `source.name` — B29): resolver chỉ làm việc ở tầng
// BindingsStep, chưa cần TestStep ở đây.

function resolveVirtualStimulus(cause: Cause, tag: TagDef): BindingSuggestion {
  const cond = cause.condition;
  if (cond.kind !== 'state') {
    return unbound(
      `tag ${tag.name} là virtual input, condition analog — không suy ra được cách kích`,
    );
  }
  const state = cond.state ?? '';
  const explicit = parseBoolState(state);
  const polarity = tag.signal?.polarity;
  if (polarity === undefined) {
    return unbound(
      `tag ${tag.name} là virtual input, không có polarity trong tags.yaml — cần khai polarity NC/NO hoặc stimulus tay trong bindings.yaml causes.${cause.id}`,
      {
        kind: 'stimulus',
        steps: [{ set: { [tag.name]: explicit ?? false } }],
        confidence: 0.5,
        reasons: ['gợi ý theo quy ước NC thường gặp — chưa xác nhận, cần duyệt tay'],
      },
    );
  }
  const value = explicit ?? (polarity === 'NC' ? false : true);
  return {
    kind: 'stimulus',
    steps: [{ set: { [tag.name]: value } }],
    confidence: 0.8,
    reasons: [`virtual input polarity ${polarity} + condition '${state}' → set ${String(value)}`],
  };
}

function resolveModelStimulus(
  cause: Cause,
  equipment: EquipmentInstance,
  model: NonNullable<ReturnType<ModelRegistry['get']>>,
  tag: TagDef | undefined,
  ctx: ResolverContext,
): BindingSuggestion {
  const cond = cause.condition;
  const eqId = equipment.id;
  const modelType = model.type;
  const state = cond.kind === 'state' ? (cond.state ?? '') : '';

  if (modelType === 'switch_di') {
    if (cond.kind !== 'state') {
      return unbound(`switch_di ${eqId} với condition analog — không suy ra được cách kích`);
    }
    return {
      kind: 'stimulus',
      steps: [{ source: { equipment: eqId, value: true } }],
      confidence: 1,
      reasons: [`switch_di + condition '${state}' → source active`],
    };
  }

  if (modelType === 'analog_sensor') {
    if (cond.kind !== 'analog' || cond.op === undefined || cond.value === undefined) {
      return unbound(`analog_sensor ${eqId} cần condition so sánh số (>v/<v) — không suy ra được cách kích`);
    }
    const span = analogSpan(equipment, tag);
    if (span === undefined) {
      return unbound(
        `analog_sensor ${eqId}: không biết span (tag scaling và equipment params đều thiếu engMin/engMax) — không suy ra được cách kích`,
      );
    }
    const margin = Math.max(0.02 * span, 1);
    const threshold = cond.value; // B28: % lấy như eng trực tiếp (OQ-409).
    let value: number;
    if (cond.op === '>' || cond.op === '>=' || cond.op === '!=') value = threshold + margin;
    else if (cond.op === '<' || cond.op === '<=') value = threshold - margin;
    else value = threshold;
    return {
      kind: 'stimulus',
      steps: [{ source: { equipment: eqId, value } }],
      confidence: 1,
      reasons: [`analog ${cond.op}${String(threshold)} (B28: % lấy như eng) + margin ${String(margin)} (span ${String(span)})`],
    };
  }

  if (modelType === 'silo_bin') {
    if (cond.kind !== 'state' || (state !== 'high' && state !== 'low')) {
      return unbound(`silo_bin ${eqId} cần condition high/low — không suy ra được cách kích`);
    }
    const high = state === 'high';
    const params = equipment.params ?? {};
    const defaults = (model.defaultParams ?? {}) as Record<string, unknown>;
    const highPct = numParam(params, defaults, 'highPct', 90);
    const lowPct = numParam(params, defaults, 'lowPct', 10);
    const capacityT = numParam(params, defaults, 'capacityT', 100);
    const siloTimeoutMs = numParam(params, defaults, 'siloTimeoutMs', 300000);
    const target = high ? highPct + 1 : lowPct - 1;
    const name = high ? 'inflow' : 'outflow';
    const rate = 10 * capacityT; // B43.
    const op = high ? '>=' : '<=';
    return {
      kind: 'stimulus',
      steps: [
        { source: { equipment: eqId, spec: { kind: 'const', value: rate }, name } },
        { wait: { until: `@${eqId}.levelPct ${op} ${String(target)}`, timeout: siloTimeoutMs } },
      ],
      confidence: 0.8,
      reasons: [`silo ${state} → ${name} ${String(rate)} t/h, đợi levelPct ${op} ${String(target)}`],
    };
  }

  if (
    modelType === 'motor_dol' ||
    modelType === 'motor_vfd' ||
    modelType === 'conveyor_simple'
  ) {
    const faultIds = new Set(model.faults.map((f) => f.id));
    const presetIds = new Set(Object.keys(model.presets ?? {}));
    if (cond.kind === 'state' && state === 'fault') {
      const fault = faultIds.has('overload')
        ? 'overload'
        : faultIds.has('vfdTrip')
          ? 'vfdTrip'
          : undefined;
      if (fault === undefined) {
        return unbound(`${modelType} ${eqId} không có fault overload/vfdTrip — không suy ra được cách kích`);
      }
      return {
        kind: 'stimulus',
        steps: [{ inject: { equipment: eqId, fault } }],
        confidence: 1,
        reasons: [`${modelType} + fault → inject ${fault}`],
      };
    }
    if (cond.kind === 'state' && state === 'lostFeedback' && cause.role === 'runFb') {
      if (!presetIds.has('noRunFeedback')) {
        return unbound(`${modelType} ${eqId} không có preset noRunFeedback — không suy ra được cách kích`);
      }
      return {
        kind: 'stimulus',
        steps: [{ inject: { equipment: eqId, preset: 'noRunFeedback' } }],
        confidence: 1,
        reasons: ['runFb lostFeedback → inject preset noRunFeedback'],
      };
    }
    if (modelType === 'conveyor_simple' && cond.kind === 'state' && isActiveState(state)) {
      if (cause.role === 'pullCord' && faultIds.has('pullCordTrip')) {
        return {
          kind: 'stimulus',
          steps: [{ inject: { equipment: eqId, fault: 'pullCordTrip' } }],
          confidence: 1,
          reasons: ['conveyor pullCord active → inject pullCordTrip'],
        };
      }
      if (cause.role === 'zeroSpeed' && faultIds.has('beltSlip')) {
        return {
          kind: 'stimulus',
          steps: [{ inject: { equipment: eqId, fault: 'beltSlip' } }],
          confidence: 1,
          reasons: ['conveyor zeroSpeed active → inject beltSlip'],
        };
      }
    }
    return unbound(
      `${modelType} ${eqId} với condition '${cond.kind === 'state' ? state : `${cond.op ?? ''}${String(cond.value ?? '')}`}' — không suy ra được cách kích`,
    );
  }

  if (modelType === 'valve_onoff' || modelType === 'valve_ctrl' || modelType === 'damper') {
    if (cond.kind === 'state' && (state === 'fault' || state === 'stuck')) {
      const choice = ctx.bindings?.equipment[eqId]?.faultChoice;
      const candidates = model.faults
        .map((f) => f.id)
        .filter(
          (id) => id === 'stuckOpen' || id === 'stuckClosed' || id === 'stuckAtPos' || id === 'stuck',
        );
      if (choice !== undefined) {
        if (!model.faults.some((f) => f.id === choice)) {
          return unbound(`faultChoice '${choice}' của ${eqId} không phải fault của model ${modelType}`);
        }
        return {
          kind: 'stimulus',
          steps: [{ inject: { equipment: eqId, fault: choice } }],
          confidence: 1,
          reasons: [`valve fault → inject ${choice} (faultChoice trong bindings.yaml)`],
        };
      }
      if (candidates.length === 0) {
        return unbound(`valve ${eqId} không có fault kẹt nào để chọn — không suy ra được cách kích`);
      }
      const fault = candidates.includes('stuckClosed') ? 'stuckClosed' : (candidates[0] ?? 'stuckClosed');
      return {
        kind: 'stimulus',
        steps: [{ inject: { equipment: eqId, fault } }],
        confidence: 0.3,
        reasons: ['valve fault — cần người chọn loại kẹt'],
        needsChoice: candidates,
      };
    }
    return unbound(`valve ${eqId} với condition '${state}' — không suy ra được cách kích`);
  }

  return unbound(`model ${modelType} của ${eqId} chưa có luật resolver — không suy ra được cách kích`);
}

/** Cause → stimulus (M3 §8.2). Ghi đè tay trong bindings.yaml thắng. */
export function resolveCauseStimulus(cause: Cause, ctx: ResolverContext): BindingSuggestion {
  const override = ctx.bindings?.causes[cause.id]?.stimulus;
  if (override !== undefined) {
    return {
      kind: 'stimulus',
      steps: [...override],
      confidence: 1,
      reasons: ['stimulus tay trong bindings.yaml'],
    };
  }
  if (cause.tag === undefined || cause.tag === '') {
    return unbound(`cause ${cause.id} không có tag — không suy ra được cách kích`);
  }
  const tag = findTag(ctx.tags, cause.tag);
  const equipmentId = cause.equipmentId ?? tag?.equipment;
  if (tag === undefined && equipmentId === undefined) {
    return unbound(`tag ${cause.tag} không có trong tags.yaml — không suy ra được cách kích`);
  }
  const equipment =
    equipmentId !== undefined ? findEquipment(ctx.equipment, equipmentId) : undefined;
  if (equipmentId !== undefined && equipment === undefined) {
    return unbound(`equipment ${equipmentId} không có trong project — không suy ra được cách kích`);
  }
  if (equipment === undefined) {
    // Virtual input: tag có nhưng không gán thiết bị nào (tag đã chắc có:
    // trường hợp cả tag lẫn equipmentId đều vắng đã return ở trên).
    if (tag === undefined) {
      return unbound(`cause ${cause.id} không có tag/equipment — không suy ra được cách kích`);
    }
    return resolveVirtualStimulus(cause, tag);
  }
  const model = modelOf(ctx, equipment);
  if (model === undefined) {
    return unbound(`model ${equipment.model} của ${equipment.id} chưa đăng ký — không suy ra được cách kích`);
  }
  return resolveModelStimulus(cause, equipment, model, tag, ctx);
}

/** Cell/effect → observe (M3 §8.2). Ghi đè tay trong bindings.yaml thắng. */
export function resolveEffectObserve(cell: Cell, ctx: ResolverContext): BindingSuggestion {
  const override = ctx.bindings?.effects[cell.effect]?.observe;
  if (override !== undefined) {
    return {
      kind: 'observe',
      steps: [],
      expr: override,
      confidence: 1,
      reasons: ['observe tay trong bindings.yaml'],
    };
  }
  const effect = ctx.matrix?.effects.find((e) => e.id === cell.effect);
  const equipmentId = effect?.equipmentId;
  if (equipmentId === undefined) {
    return unbound(`effect ${cell.effect} không có equipment trong ma trận — không suy ra được observe`);
  }
  const equipment = findEquipment(ctx.equipment, equipmentId);
  if (equipment === undefined) {
    return unbound(`equipment ${equipmentId} của effect ${cell.effect} không có trong project — không suy ra được observe`);
  }
  const model = modelOf(ctx, equipment);
  if (model === undefined) {
    return unbound(`model ${equipment.model} của ${equipmentId} chưa đăng ký — không suy ra được observe`);
  }
  const eqBinding = ctx.bindings?.equipment[equipmentId];
  const action = cell.action;
  const roles = new Set(model.roles.map((r) => r.role));

  if (action === 'inhibit') {
    if (!roles.has('runCmd')) {
      return unbound(`inhibit ${equipmentId}: model ${model.type} không có role runCmd — không suy ra được observe`);
    }
    return {
      kind: 'blocked',
      steps: [],
      equipment: equipmentId,
      confidence: 1,
      reasons: [`inhibit ${equipmentId} → khóa khởi động (never runCmd)`],
    };
  }

  if (action === 'alarm') {
    const faultTag = eqBinding?.faultTag;
    if (faultTag === undefined) {
      return unbound(`effect alarm ${cell.effect} cần alarmTag trong bindings (equipment.${equipmentId}.faultTag)`);
    }
    return {
      kind: 'observe',
      steps: [],
      expr: `${faultTag} == true`,
      confidence: 1,
      reasons: [`alarm ${equipmentId} → ${faultTag} == true`],
    };
  }

  if (action === 'stop' || action === 'trip' || action === 'close' || action === 'open') {
    if (model.type === 'valve_onoff') {
      const coils = eqBinding?.coils ?? 'one';
      const closing = action !== 'open';
      let expr: string;
      if (closing) {
        expr = coils === 'two' ? `$${equipmentId}.closeCmd == true` : `$${equipmentId}.openCmd == false`;
      } else {
        expr = coils === 'two' ? `$${equipmentId}.closeCmd == false` : `$${equipmentId}.openCmd == true`;
      }
      return {
        kind: 'observe',
        steps: [],
        expr,
        confidence: 1,
        reasons: [`valve_onoff ${closing ? 'đóng' : 'mở'} (${coils === 'two' ? '2 cuộn' : '1 cuộn'}) → ${expr}`],
      };
    }
    if (model.type === 'valve_ctrl' || model.type === 'damper') {
      const closing = action !== 'open';
      const expr = closing
        ? `eng($${equipmentId}.posRef) <= 1`
        : `eng($${equipmentId}.posRef) >= 99`;
      return {
        kind: 'observe',
        steps: [],
        expr,
        confidence: 1,
        reasons: [`${model.type} ${closing ? 'đóng' : 'mở'} → ${expr}`],
      };
    }
    if (roles.has('runCmd')) {
      if (action === 'close' || action === 'open') {
        return unbound(`action ${action} trên motor ${equipmentId} — không suy ra được observe`);
      }
      const expr = eqBinding?.stoppedExpr ?? `$${equipmentId}.runCmd == false`;
      return {
        kind: 'observe',
        steps: [],
        expr,
        confidence: 1,
        reasons:
          eqBinding?.stoppedExpr !== undefined
            ? [`${action} ${equipmentId} → stoppedExpr trong bindings.yaml`]
            : [`${action} ${equipmentId} → ${expr} (mặc định)`],
      };
    }
    return unbound(`action ${action} trên ${equipmentId} (model ${model.type}) — không suy ra được observe`);
  }

  if (action === 'start') {
    if (!roles.has('runCmd')) {
      return unbound(`action start trên ${equipmentId} (model ${model.type}) — không suy ra được observe`);
    }
    const expr = eqBinding?.runningExpr ?? `$${equipmentId}.runCmd == true`;
    return {
      kind: 'observe',
      steps: [],
      expr,
      confidence: 1,
      reasons:
        eqBinding?.runningExpr !== undefined
          ? [`start ${equipmentId} → runningExpr trong bindings.yaml`]
          : [`start ${equipmentId} → ${expr} (mặc định)`],
    };
  }

  // Tới đây action chỉ còn 'reset' — mọi verb khác đã return ở trên
  // (CeAction có đúng 8 verb; thêm verb mới phải bổ sung nhánh ở trên).
  const faultTag = eqBinding?.faultTag;
  if (faultTag === undefined) {
    return unbound(`effect reset ${cell.effect} cần faultTag trong bindings để quan sát lỗi đã gỡ`);
  }
  return {
    kind: 'observe',
    steps: [],
    expr: `${faultTag} == false`,
    confidence: 1,
    reasons: [`reset ${equipmentId} → ${faultTag} == false`],
  };
}

/** Tiền điều kiện của các cell (M3 §8.2 + B32/B33). */
export function resolvePreconditions(
  cells: Cell[],
  cause: Cause,
  ctx: ResolverContext,
): PreconditionResult {
  const bindings = ctx.bindings;
  const failed: { effect: string; reason: string }[] = [];
  const needed = new Set<string>();
  const inhibited = new Set<string>();
  for (const cell of cells) {
    const effect = ctx.matrix?.effects.find((e) => e.id === cell.effect);
    const eqId = effect?.equipmentId;
    if (eqId === undefined) continue;
    if (cell.action === 'stop' || cell.action === 'trip' || cell.action === 'close') {
      if (bindings?.equipment[eqId]?.start === undefined) {
        failed.push({
          effect: cell.effect,
          reason: `thiếu binding start cho ${eqId} — không khởi động được thiết bị để quan sát ${cell.action}`,
        });
      } else {
        needed.add(eqId);
      }
    } else if (cell.action === 'inhibit') {
      inhibited.add(eqId);
    }
  }

  // Bao đóng permissive (B32) trên thiết bị cần chạy + thiết bị bị khóa.
  const started = new Set<string>(needed);
  const unboundReasons: string[] = [];
  const visiting = new Set<string>();
  const walk = (eqId: string): void => {
    if (visiting.has(eqId)) {
      unboundReasons.push(`chu trình permissive qua ${eqId} — không xác định được thứ tự khởi động`);
      return;
    }
    visiting.add(eqId);
    const permissives = bindings?.equipment[eqId]?.permissives ?? [];
    for (const p of permissives) {
      const pTag = findTag(ctx.tags, p.tag);
      const pEq = pTag?.equipment;
      if (pEq !== undefined) {
        // P3.7 (delta 4 — permissive tự thân): tag thuộc CHÍNH thiết bị
        // đang xét (vd BC01_PC của BC01, do model conveyor phát ra).
        // Tag này do chính thiết bị lái về giá trị thường (mở) nên không
        // cần có trong global.setup và không phải một mắt xích khởi động.
        // KHÔNG đi vào nhánh chuỗi dưới — `visiting` đã chứa eqId nên sẽ
        // báo chu trình giả ("chu trình permissive qua BC01 (từ BC01)").
        if (pEq === eqId) continue;
        // Loại trừ permissive trùng tag/equipment của cause đang xét (B32)
        // và thiết bị bị khóa (phải dừng).
        if (pEq === cause.equipmentId || p.tag === cause.tag) continue;
        if (inhibited.has(pEq)) continue;
        if (visiting.has(pEq)) {
          unboundReasons.push(
            `chu trình permissive qua ${pEq} (từ ${eqId}) — không xác định được thứ tự khởi động`,
          );
          continue;
        }
        if (bindings?.equipment[pEq]?.start === undefined) {
          unboundReasons.push(
            `thiếu binding start cho ${pEq} (permissive của ${eqId} qua tag ${p.tag}) — không khởi động được tiền điều kiện`,
          );
          continue;
        }
        if (!started.has(pEq)) {
          started.add(pEq);
          walk(pEq);
        }
      } else {
        // Permissive không thuộc equipment nào → phải có trong global.setup.
        const ok = (bindings?.global.setup ?? []).some((s) => {
          const v = s.set[p.tag];
          return v !== undefined && v !== p.blockedValue;
        });
        if (!ok) {
          unboundReasons.push(
            `permissive ${p.tag} của ${eqId} không thuộc equipment nào và không có trong global.setup (cần set khác ${String(p.blockedValue)})`,
          );
        }
      }
    }
    visiting.delete(eqId);
  };
  for (const eqId of [...needed, ...inhibited]) walk(eqId);

  // Thứ tự: startOrder trước; thiếu → thứ tự cột effect (B33).
  const order = bindings?.global.startOrder ?? [];
  const colOrder: string[] = [];
  for (const cell of cells) {
    const effect = ctx.matrix?.effects.find((e) => e.id === cell.effect);
    const eqId = effect?.equipmentId;
    if (eqId !== undefined && !colOrder.includes(eqId)) colOrder.push(eqId);
  }
  const startedList = [...started].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    // Thiết bị chỉ xuất hiện qua permissive (không có trong cột effect)
    // xếp sau mọi thiết bị trong cột, giữ thứ tự phát hiện (sort ổn định).
    const colIdx = (x: string): number => {
      const i = colOrder.indexOf(x);
      return i >= 0 ? i : colOrder.length;
    };
    return colIdx(a) - colIdx(b);
  });
  return { started: startedList, failed, unbound: unboundReasons };
}

/** Đề xuất binding cho toàn bộ ma trận (`vcs ce suggest-bindings`). */
export function suggestBindings(matrix: CeMatrix, ctx: ResolverContext): BindingsSuggestions {
  const causes: Record<string, BindingSuggestion> = {};
  for (const cause of [...matrix.causes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    causes[cause.id] = resolveCauseStimulus(cause, ctx);
  }
  const effects: Record<string, BindingSuggestion> = {};
  for (const effect of [...matrix.effects].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    const cell: Cell = {
      cause: '',
      effect: effect.id,
      action: effect.verb,
      symbol: '',
      src: { file: '', line: 1, col: 1 },
    };
    effects[effect.id] = resolveEffectObserve(cell, ctx);
  }
  const equipment: Record<string, { start?: Suggestion; stop?: Suggestion; reset?: Suggestion }> =
    {};
  for (const eq of ctx.equipment) {
    if (eq.model !== 'motor_dol' && eq.model !== 'motor_vfd' && eq.model !== 'conveyor_simple') {
      continue;
    }
    const entry: { start?: Suggestion; stop?: Suggestion; reset?: Suggestion } = {};
    for (const kind of ['start', 'stop', 'reset'] as const) {
      const tagName = `${kind === 'start' ? 'START' : kind === 'stop' ? 'STOP' : 'RESET'}_${eq.id}`;
      if (findTag(ctx.tags, tagName) === undefined) continue;
      entry[kind] = {
        kind: 'action',
        steps: [],
        action: { pulse: { tag: tagName, ms: 200 } },
        confidence: 1,
        reasons: [
          `quy ước tag lệnh ${kind === 'start' ? 'START' : kind === 'stop' ? 'STOP' : 'RESET'}_<EQ> (M3 §12.2)`,
        ],
      };
    }
    if (entry.start !== undefined || entry.stop !== undefined || entry.reset !== undefined) {
      equipment[eq.id] = entry;
    }
  }
  return { causes, effects, equipment };
}

/** Dump đề xuất thành YAML (thứ tự key cố định — dùng cho expected file). */
export function serializeSuggestions(s: BindingsSuggestions): string {
  const ordered = (x: BindingSuggestion): Record<string, unknown> => {
    if (x.kind === 'unbound') {
      const out: Record<string, unknown> = { kind: 'unbound', code: x.code, reason: x.reason };
      if (x.hint !== undefined) out.hint = ordered(x.hint);
      return out;
    }
    const out: Record<string, unknown> = { kind: x.kind };
    if (x.steps.length > 0) out.steps = x.steps;
    if (x.expr !== undefined) out.expr = x.expr;
    if (x.equipment !== undefined) out.equipment = x.equipment;
    if (x.action !== undefined) out.action = x.action;
    out.confidence = x.confidence;
    out.reasons = x.reasons;
    if (x.needsChoice !== undefined) out.needsChoice = x.needsChoice;
    return out;
  };
  const causes: Record<string, unknown> = {};
  for (const [id, v] of Object.entries(s.causes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    causes[id] = ordered(v);
  const effects: Record<string, unknown> = {};
  for (const [id, v] of Object.entries(s.effects).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    effects[id] = ordered(v);
  const equipment: Record<string, unknown> = {};
  for (const [id, e] of Object.entries(s.equipment).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const out: Record<string, unknown> = {};
    if (e.start !== undefined) out.start = ordered(e.start);
    if (e.stop !== undefined) out.stop = ordered(e.stop);
    if (e.reset !== undefined) out.reset = ordered(e.reset);
    equipment[id] = out;
  }
  return stringifyYaml({ causes, effects, equipment });
}

/** Dump bindings thành YAML (thứ tự key cố định theo schema). */
export function serializeBindings(b: Bindings): string {
  const globalOut: Record<string, unknown> = {
    setup: b.global.setup,
    startOrder: b.global.startOrder,
    defaults: {
      responseWindowMs: b.global.defaults.responseWindowMs,
      toleranceMs: b.global.defaults.toleranceMs,
      negativeChecks: b.global.defaults.negativeChecks,
      startTimeout: formatDuration(b.global.defaults.startTimeout),
    },
    exempt: b.global.exempt,
    skipGenerated: b.global.skipGenerated,
  };
  const equipmentOut: Record<string, unknown> = {};
  for (const [id, e] of Object.entries(b.equipment).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const out: Record<string, unknown> = {};
    if (e.start !== undefined) out.start = e.start;
    if (e.stop !== undefined) out.stop = e.stop;
    if (e.reset !== undefined) out.reset = e.reset;
    if (e.runningExpr !== undefined) out.runningExpr = e.runningExpr;
    if (e.stoppedExpr !== undefined) out.stoppedExpr = e.stoppedExpr;
    if (e.faultTag !== undefined) out.faultTag = e.faultTag;
    if ((e.permissives ?? []).length > 0) out.permissives = e.permissives;
    if (e.feedbackTimeoutMs !== undefined) out.feedbackTimeoutMs = e.feedbackTimeoutMs;
    if (e.coils !== undefined) out.coils = e.coils;
    if (e.onContactorStuck !== undefined) out.onContactorStuck = e.onContactorStuck;
    if (e.faultChoice !== undefined) out.faultChoice = e.faultChoice;
    if (e.provenance !== undefined) out.provenance = e.provenance;
    equipmentOut[id] = out;
  }
  const causesOut: Record<string, unknown> = {};
  for (const [id, c] of Object.entries(b.causes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const out: Record<string, unknown> = {};
    if (c.stimulus !== undefined) out.stimulus = c.stimulus;
    if (c.provenance !== undefined) out.provenance = c.provenance;
    causesOut[id] = out;
  }
  const effectsOut: Record<string, unknown> = {};
  for (const [id, e] of Object.entries(b.effects).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const out: Record<string, unknown> = {};
    if (e.observe !== undefined) out.observe = e.observe;
    if ((e.precondition ?? []).length > 0) out.precondition = e.precondition;
    if (e.provenance !== undefined) out.provenance = e.provenance;
    effectsOut[id] = out;
  }
  return stringifyYaml({
    global: globalOut,
    equipment: equipmentOut,
    causes: causesOut,
    effects: effectsOut,
  });
}

/** Ghi các gợi ý đủ tin cậy (≥ 0.8, không needsChoice) vào bindings. */
export function applyAcceptedSuggestions(
  bindings: Bindings,
  suggestions: BindingsSuggestions,
): { bindings: Bindings; accepted: string[] } {
  const next = JSON.parse(JSON.stringify(bindings)) as Bindings;
  const accepted: string[] = [];
  for (const [id, s] of Object.entries(suggestions.causes)) {
    if (!isAcceptedSuggestion(s) || s.kind !== 'stimulus') continue;
    next.causes[id] = {
      stimulus: [...s.steps],
      provenance: 'suggested',
    };
    accepted.push(`causes.${id}`);
  }
  for (const [id, s] of Object.entries(suggestions.effects)) {
    if (!isAcceptedSuggestion(s) || s.kind !== 'observe' || s.expr === undefined) continue;
    next.effects[id] = {
      ...(next.effects[id] ?? {}),
      observe: s.expr,
      provenance: 'suggested',
    };
    accepted.push(`effects.${id}`);
  }
  for (const [id, entry] of Object.entries(suggestions.equipment)) {
    for (const kind of ['start', 'stop', 'reset'] as const) {
      const s = entry[kind];
      if (s === undefined || s.action === undefined || s.confidence < ACCEPT_CONFIDENCE) continue;
      const eqEntry: BindingsEquipment = { ...(next.equipment[id] ?? {}) };
      if (kind === 'start') eqEntry.start = s.action;
      else if (kind === 'stop') eqEntry.stop = s.action;
      else eqEntry.reset = s.action;
      eqEntry.provenance = 'suggested';
      next.equipment[id] = eqEntry;
      accepted.push(`equipment.${id}.${kind}`);
    }
  }
  return { bindings: next, accepted };
}

/** Ngưỡng khớp suggest với ground truth (TC-P36-2): ≥ 85% mới đạt. */
export const SUGGEST_MATCH_THRESHOLD = 0.85;

/** So sánh bindings gợi ý (đã apply) với ground truth `bindings.expected.yaml`.
 * Chỉ đếm các field do suggest sinh ra — causes[].stimulus, effects[].observe,
 * equipment[].start/stop/reset. Các field thủ công (permissives, runningExpr,
 * stoppedExpr, faultTag, feedbackTimeoutMs, onContactorStuck, faultChoice,
 * global.setup/defaults) không do suggest sinh nên không đếm. */
export interface BindingsComparison {
  total: number;
  matched: number;
  /** Tỉ lệ khớp 0–1 (total = 0 → 1). */
  percent: number;
  mismatches: string[];
}

function stableStringify(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(rec[k])}`).join(',')}}`;
}

export function compareBindingsToExpected(
  suggested: Bindings,
  expected: Bindings,
): BindingsComparison {
  const mismatches: string[] = [];
  let total = 0;
  let matched = 0;
  const check = (label: string, got: unknown, exp: unknown): void => {
    total += 1;
    if (stableStringify(got) === stableStringify(exp)) matched += 1;
    else {
      mismatches.push(
        `${label}: kỳ vọng ${exp === undefined ? 'null' : JSON.stringify(exp)}, gợi ý ${got === undefined ? 'thiếu' : JSON.stringify(got)}`,
      );
    }
  };
  for (const [id, exp] of Object.entries(expected.causes).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    check(`causes.${id}.stimulus`, suggested.causes[id]?.stimulus, exp.stimulus);
  }
  for (const [id, exp] of Object.entries(expected.effects).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    if (exp.observe === undefined) continue;
    check(`effects.${id}.observe`, suggested.effects[id]?.observe, exp.observe);
  }
  for (const [id, exp] of Object.entries(expected.equipment).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    const got = suggested.equipment[id];
    for (const kind of ['start', 'stop', 'reset'] as const) {
      if (exp[kind] === undefined) continue;
      check(`equipment.${id}.${kind}`, got?.[kind], exp[kind]);
    }
  }
  return { total, matched, percent: total === 0 ? 1 : matched / total, mismatches };
}

/** Nạp `tests/bindings.yaml`: parse YAML + schema + kiểm tồn tại
 *  tag/equipment/fault/preset (TS-E001). Trả diagnostics khi lỗi. */
export function loadBindings(
  text: string,
  ctx: ResolverContext,
  file = 'tests/bindings.yaml',
): { bindings?: Bindings; diagnostics: Diagnostic[] } {
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      diagnostics: [
        diag('TS-E006', 'error', `file bindings không parse được (${file}): ${detail}`, { file }),
      ],
    };
  }
  const parsed = bindingsSchema.safeParse(data);
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((issue) =>
        diag('TS-E006', 'error', issue.message, { file }),
      ),
    };
  }
  const bindings = parsed.data;
  const diagnostics: Diagnostic[] = [];
  const err = (message: string): void => {
    diagnostics.push(diag('TS-E001', 'error', message, { file }));
  };
  const checkTag = (tag: string, where: string): void => {
    if (findTag(ctx.tags, tag) === undefined) {
      err(`${where}: tag '${tag}' không có trong tags.yaml`);
    }
  };
  const checkEquipment = (id: string, where: string): void => {
    if (findEquipment(ctx.equipment, id) === undefined) {
      err(`${where}: equipment '${id}' không có trong project`);
    }
  };
  const checkStep = (s: BindingsStep, where: string): void => {
    if ('set' in s) {
      for (const t of Object.keys(s.set)) checkTag(t, where);
      return;
    }
    if ('source' in s) {
      checkEquipment(s.source.equipment, where);
      return;
    }
    if ('wait' in s) {
      // wait until không tham chiếu tag/equipment — không có gì để kiểm.
      return;
    }
    checkEquipment(s.inject.equipment, where);
    const eq = findEquipment(ctx.equipment, s.inject.equipment);
    const model = eq !== undefined ? modelOf(ctx, eq) : undefined;
    if (model === undefined) return;
    if (s.inject.fault !== undefined && !model.faults.some((f) => f.id === s.inject.fault)) {
      err(`${where}: fault '${s.inject.fault}' không phải fault của model ${eq?.model ?? '?'}`);
    }
    if (
      s.inject.preset !== undefined &&
      !(s.inject.preset in (model.presets ?? {}))
    ) {
      err(`${where}: preset '${s.inject.preset}' không phải preset của model ${eq?.model ?? '?'}`);
    }
  };

  for (const id of Object.keys(bindings.equipment)) {
    if (findEquipment(ctx.equipment, id) === undefined) {
      err(`bindings.equipment.${id}: equipment '${id}' không có trong project`);
    }
  }
  if (ctx.matrix !== undefined) {
    const causeIds = new Set(ctx.matrix.causes.map((c) => c.id));
    for (const id of Object.keys(bindings.causes)) {
      if (!causeIds.has(id)) err(`bindings.causes.${id}: cause '${id}' không có trong ma trận`);
    }
    const effectIds = new Set(ctx.matrix.effects.map((e) => e.id));
    for (const id of Object.keys(bindings.effects)) {
      if (!effectIds.has(id)) err(`bindings.effects.${id}: effect '${id}' không có trong ma trận`);
    }
  }
  for (const [id, entry] of Object.entries(bindings.equipment)) {
    for (const kind of ['start', 'stop', 'reset'] as const) {
      const a = entry[kind];
      if (a === undefined) continue;
      if ('pulse' in a) checkTag(a.pulse.tag, `bindings.equipment.${id}.${kind}`);
      else for (const t of Object.keys(a.set)) checkTag(t, `bindings.equipment.${id}.${kind}`);
    }
    for (const p of entry.permissives ?? []) checkTag(p.tag, `bindings.equipment.${id}.permissives`);
    if (entry.faultChoice !== undefined) {
      const eq = findEquipment(ctx.equipment, id);
      const model = eq !== undefined ? modelOf(ctx, eq) : undefined;
      if (
        model !== undefined &&
        !model.faults.some((f) => f.id === entry.faultChoice)
      ) {
        err(
          `bindings.equipment.${id}.faultChoice: fault '${entry.faultChoice}' không phải fault của model ${eq?.model ?? '?'}`,
        );
      }
    }
  }
  for (const [id, entry] of Object.entries(bindings.causes)) {
    for (const s of entry.stimulus ?? []) checkStep(s, `bindings.causes.${id}.stimulus`);
  }
  for (const [id, entry] of Object.entries(bindings.effects)) {
    for (const s of entry.precondition ?? []) checkStep(s, `bindings.effects.${id}.precondition`);
  }
  for (const s of bindings.global.setup) {
    for (const t of Object.keys(s.set)) checkTag(t, 'bindings.global.setup');
  }
  // Bindings nhóm sequence (P6.3.2): tag lệnh/E-stop/block/restore phải
  // tồn tại như bindings thiết bị — tag lạ là lỗi nạp, không để generator
  // sinh test GS trên lệnh không có thật (gate P6.3.2).
  for (const [id, group] of Object.entries(bindings.groups)) {
    for (const kind of ['start', 'stop', 'reset', 'estop', 'estopRestore'] as const) {
      const a = group[kind];
      if (a === undefined) continue;
      if ('pulse' in a) checkTag(a.pulse.tag, `bindings.groups.${id}.${kind}`);
      else for (const t of Object.keys(a.set)) checkTag(t, `bindings.groups.${id}.${kind}`);
    }
    for (const perm of group.permissives ?? []) {
      for (const kind of ['block', 'restore'] as const) {
        for (const t of Object.keys(perm[kind].set)) {
          checkTag(t, `bindings.groups.${id}.permissives.${perm.id}.${kind}`);
        }
      }
    }
  }
  if (diagnostics.length > 0) return { diagnostics };
  return { bindings, diagnostics };
}

/** Bindings rỗng (mặc định schema) — dùng khi chưa có file bindings.yaml. */
export function emptyBindings(): Bindings {
  const parsed = bindingsSchema.safeParse({});
  if (!parsed.success) throw new Error('emptyBindings: schema mặc định không parse được');
  return parsed.data;
}
