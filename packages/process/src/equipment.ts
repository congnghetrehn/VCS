// Equipment Model DSL + golden validator — @vcs/process (M6 §11.1,
// P6.5.2 Q2, docs/plans/P6.5.2.md mục 3.3). Data thuần YAML: roles/
// params/state/observables/faults/presets + step transitions (một
// chuyển/bước, set đồng thời) + equations tuần tự có when. Golden
// timeline + hash canonical bắt buộc trong pack; validator chạy khi
// cài/bật pack, fail là chặn (PRC-E007/E009). Không mã TS trong pack.

import { createHash } from 'node:crypto';
import type { CompiledExpr, ExprType } from '@vcs/expr';
import {
  equipmentModelSchema,
  processDiag,
  type Diagnostic,
  type EquipmentModelDef,
  type TagValue,
} from '@vcs/schemas';
import { compilePureExpr, evaluatePureExpr } from './expr-util.js';
import { parseSafeYamlWithSchema } from './yaml-safe.js';

export const MAX_EQUIPMENT_GOLDEN_STEPS = 100_000;
/** Trần công việc golden: bước × (số biểu thức + ký tự biểu thức/16). */
export const MAX_EQUIPMENT_GOLDEN_WORK = 5_000_000;
/** Tổng ký tự biểu thức trong một DSL (chống compile DoS). */
export const MAX_EQUIPMENT_EXPR_CHARS = 100_000;

type Scalar = number | boolean | string;

const SYSTEM_VARS = new Set(['simTimeMs', 'dtMs']);

function typeOfScalar(value: Scalar): ExprType {
  return typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'bool' : 'string';
}

function declaredType(type: 'number' | 'boolean' | 'string'): ExprType {
  return type === 'boolean' ? 'bool' : type;
}

function roleType(dataType: 'Bool' | 'Int' | 'Real' | 'String'): ExprType {
  return dataType === 'Bool' ? 'bool' : dataType === 'String' ? 'string' : 'number';
}

function isInputRole(kind: string): boolean {
  return kind === 'DO' || kind === 'AO' || kind === 'MEM';
}

/** JSON canonical: khóa sắp xếp đệ quy, số giữ nguyên dạng JSON. */
export function canonicalJson(value: unknown): string {
  if (value === undefined || value === null) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** Hash golden: sha256 canonical của model+golden trừ chính golden.hash. */
export function equipmentGoldenHash(def: EquipmentModelDef): string {
  const clone = JSON.parse(JSON.stringify(def)) as Record<string, unknown>;
  const golden = clone.golden as Record<string, unknown>;
  delete golden.hash;
  return createHash('sha256').update(canonicalJson(clone), 'utf8').digest('hex');
}

export function parseEquipmentModelYaml(
  text: string,
  file: string,
): { def?: EquipmentModelDef; diagnostics: Diagnostic[] } {
  const r = parseSafeYamlWithSchema(text, file, equipmentModelSchema);
  return r.value !== undefined
    ? { def: r.value, diagnostics: r.diagnostics }
    : { diagnostics: r.diagnostics };
}

export interface CompiledEquipmentModel {
  def: EquipmentModelDef;
  file: string;
  inputRoles: string[];
  outputRoles: string[];
  observableKeys: string[];
  faultIds: string[];
  diagnostics: Diagnostic[];
}

interface CompiledStep {
  transitions: Array<{
    when: CompiledExpr;
    set: Array<{ name: string; expr: CompiledExpr }>;
  }>;
  equations: Array<{
    set: string;
    when?: CompiledExpr;
    expr: CompiledExpr;
  }>;
  roleOutputs: Map<string, CompiledExpr>;
  observables: Map<string, CompiledExpr>;
}

const compiledSteps = new WeakMap<CompiledEquipmentModel, CompiledStep>();

/** Compile DSL: kiểm ngữ nghĩa role/state/observable + biểu thức thuần. */
export function compileEquipmentModel(
  def: EquipmentModelDef,
  file = `equipment-models/${def.id}.yaml`,
): { model?: CompiledEquipmentModel; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const err = (code: string, message: string): void => {
    diagnostics.push(processDiag(code, `model '${def.id}': ${message}`, file));
  };

  const vars = new Map<string, ExprType>();
  const declareVar = (name: string, type: ExprType, what: string): void => {
    if (SYSTEM_VARS.has(name) || name.startsWith('fault_') || name.startsWith('faultSince_') || name.startsWith('faultClearedAt_')) {
      err('PRC-E008', `${what} '${name}' đè biến hệ thống (simTimeMs/dtMs/fault_*/faultSince_*/faultClearedAt_*)`);
      return;
    }
    if (vars.has(name)) {
      err('PRC-E008', `trùng tên biến '${name}' (${what}) — role vào/param/state dùng chung không gian tên biểu thức`);
      return;
    }
    vars.set(name, type);
  };

  const inputRoles: string[] = [];
  const outputRoles: string[] = [];
  const roleNames = new Set<string>();
  for (const role of def.roles) {
    if (roleNames.has(role.name)) err('PRC-E008', `trùng role '${role.name}'`);
    roleNames.add(role.name);
    if (isInputRole(role.kind)) {
      inputRoles.push(role.name);
      declareVar(role.name, roleType(role.dataType), 'role đầu vào');
      if (role.output !== undefined) {
        err('PRC-E008', `role đầu vào '${role.name}' (${role.kind}) cấm trường output`);
      }
    } else {
      outputRoles.push(role.name);
      if (role.output === undefined) {
        err('PRC-E008', `role đầu ra '${role.name}' (${role.kind}) bắt buộc output expr`);
      }
    }
  }
  for (const param of def.params ?? []) {
    declareVar(param.name, declaredType(param.type), 'param');
    if (typeOfScalar(param.default) !== declaredType(param.type)) {
      err('PRC-E008', `param '${param.name}' default ${JSON.stringify(param.default)} không khớp type ${param.type}`);
    }
    if (typeof param.default === 'number' && !Number.isFinite(param.default)) {
      err('PRC-E008', `param '${param.name}' default không hữu hạn`);
    }
    if (param.type === 'number' && typeof param.default === 'number') {
      if (param.min !== undefined && param.default < param.min) {
        err('PRC-E008', `param '${param.name}' default ${String(param.default)} < min ${String(param.min)}`);
      }
      if (param.max !== undefined && param.default > param.max) {
        err('PRC-E008', `param '${param.name}' default ${String(param.default)} > max ${String(param.max)}`);
      }
    }
    if (param.min !== undefined && param.max !== undefined && param.min > param.max) {
      err('PRC-E008', `param '${param.name}' min > max`);
    }
  }
  const stateTypes = new Map<string, ExprType>();
  for (const state of def.state ?? []) {
    declareVar(state.name, declaredType(state.type), 'state');
    stateTypes.set(state.name, declaredType(state.type));
    if (typeof state.init === 'number' && !Number.isFinite(state.init)) {
      err('PRC-E008', `state '${state.name}' init không hữu hạn`);
    }
    if (typeOfScalar(state.init) !== declaredType(state.type)) {
      err('PRC-E008', `state '${state.name}' init ${JSON.stringify(state.init)} không khớp type ${state.type}`);
    }
  }
  const faultIds: string[] = [];
  for (const fault of def.faults ?? []) {
    if (faultIds.includes(fault.id)) err('PRC-E008', `trùng fault '${fault.id}'`);
    faultIds.push(fault.id);
    vars.set(`fault_${fault.id}`, 'bool');
    vars.set(`faultSince_${fault.id}`, 'number');
    vars.set(`faultClearedAt_${fault.id}`, 'number');
  }
  for (const [presetName, preset] of Object.entries(def.presets ?? {})) {
    if (preset.fault !== undefined && !faultIds.includes(preset.fault)) {
      err('PRC-E008', `preset '${presetName}' trỏ fault '${preset.fault}' chưa khai`);
    }
  }
  const observableKeys: string[] = [];
  for (const obs of def.observables ?? []) {
    if (observableKeys.includes(obs.key)) err('PRC-E008', `trùng observable '${obs.key}'`);
    observableKeys.push(obs.key);
  }
  // Observable và role đầu ra dùng chung không gian khóa values/
  // golden expect — trùng nhau là observable ghi đè role lặng.
  // (Observable trùng tên state là mẫu phơi bày có chủ đích, vd
  // key speedPct expr speedPct của DSL built-in — vẫn hợp lệ.)
  for (const key of observableKeys) {
    if (outputRoles.includes(key)) {
      err('PRC-E008', `observable '${key}' trùng tên role đầu ra — khóa golden/values sẽ ghi đè lặng, đổi tên observable`);
    }
  }
  vars.set('simTimeMs', 'number');
  vars.set('dtMs', 'number');
  const varList = [...vars.entries()].map(([name, type]) => ({ name, type }));

  let exprChars = 0;
  let exprCount = 0;
  const compileChecked = (
    source: string,
    context: string,
    expected?: ExprType,
  ): CompiledExpr | undefined => {
    exprChars += source.length;
    exprCount += 1;
    const r = compilePureExpr(source, varList, {
      allowExternal: false,
      file,
      context: `model '${def.id}' ${context}`,
    });
    diagnostics.push(...r.diagnostics);
    if (r.compiled === undefined) return undefined;
    if (expected !== undefined && r.compiled.type !== expected) {
      err('PRC-E008', `${context}: biểu thức '${source}' cho kiểu ${r.compiled.type}, cần ${expected}`);
      return undefined;
    }
    return r.compiled;
  };

  const transitions: CompiledStep['transitions'] = [];
  (def.step.transitions ?? []).forEach((transition, i) => {
    const when = compileChecked(transition.when, `transition ${String(i)} when`, 'bool');
    const set: Array<{ name: string; expr: CompiledExpr }> = [];
    for (const [name, source] of Object.entries(transition.set)) {
      const expected = stateTypes.get(name);
      if (expected === undefined) {
        err('PRC-E008', `transition ${String(i)} set '${name}' không phải state đã khai (chỉ gán state)`);
        continue;
      }
      const expr = compileChecked(source, `transition ${String(i)} set ${name}`, expected);
      if (expr !== undefined) set.push({ name, expr });
    }
    if (when !== undefined) transitions.push({ when, set });
  });
  const equations: CompiledStep['equations'] = [];
  (def.step.equations ?? []).forEach((equation, i) => {
    const expected = stateTypes.get(equation.set);
    if (expected === undefined) {
      err('PRC-E008', `equation ${String(i)} set '${equation.set}' không phải state đã khai (chỉ gán state)`);
      return;
    }
    const expr = compileChecked(equation.expr, `equation ${String(i)} set ${equation.set}`, expected);
    const when =
      equation.when !== undefined
        ? compileChecked(equation.when, `equation ${String(i)} when`, 'bool')
        : undefined;
    if (expr !== undefined && (equation.when === undefined || when !== undefined)) {
      equations.push({ set: equation.set, expr, ...(when !== undefined ? { when } : {}) });
    }
  });
  const roleOutputs = new Map<string, CompiledExpr>();
  for (const role of def.roles) {
    if (isInputRole(role.kind) || role.output === undefined) continue;
    const expr = compileChecked(role.output, `role '${role.name}' output`, roleType(role.dataType));
    if (expr !== undefined) roleOutputs.set(role.name, expr);
  }
  const observables = new Map<string, CompiledExpr>();
  for (const obs of def.observables ?? []) {
    const expr = compileChecked(obs.expr, `observable '${obs.key}'`);
    if (expr !== undefined) observables.set(obs.key, expr);
  }

  // Golden hình dạng ngữ nghĩa
  const golden = def.golden;
  const goldenSteps = Math.floor(golden.durationMs / golden.stepMs) + 1;
  if (goldenSteps > MAX_EQUIPMENT_GOLDEN_STEPS) {
    err(
      'PRC-E006',
      `golden ${String(goldenSteps)} bước vượt trần ${String(MAX_EQUIPMENT_GOLDEN_STEPS)} (durationMs ${String(golden.durationMs)}, stepMs ${String(golden.stepMs)})`,
    );
  }
  if (exprChars > MAX_EQUIPMENT_EXPR_CHARS) {
    err(
      'PRC-E006',
      `tổng ký tự biểu thức DSL ${String(exprChars)} vượt trần ${String(MAX_EQUIPMENT_EXPR_CHARS)} (chống compile DoS)`,
    );
  }
  const goldenWork = goldenSteps * (exprCount + Math.ceil(exprChars / 16));
  if (goldenWork > MAX_EQUIPMENT_GOLDEN_WORK) {
    err(
      'PRC-E006',
      `công việc golden ${String(goldenWork)} vượt trần ${String(MAX_EQUIPMENT_GOLDEN_WORK)} (${String(goldenSteps)} bước × ${String(exprCount)} biểu thức) — giảm duration/tăng stepMs/rút gọn step equations, validator cài pack không bị chặn hàng chục giây`,
    );
  }
  const expectKeys = new Set([...observableKeys, ...outputRoles]);
  for (const point of golden.expect) {
    if (Object.keys(point.values).length === 0) {
      err('PRC-E007', `golden expect atMs=${String(point.atMs)} values rỗng — golden phải khẳng định ít nhất một giá trị mỗi điểm, không pass checked=0 lặng`);
    }
    if (point.atMs % golden.stepMs !== 0 || point.atMs > golden.durationMs) {
      err('PRC-E007', `golden expect atMs=${String(point.atMs)} không phải bội stepMs ${String(golden.stepMs)} trong durationMs ${String(golden.durationMs)}`);
    }
    for (const key of Object.keys(point.values)) {
      if (!expectKeys.has(key)) {
        err('PRC-E007', `golden expect khóa '${key}' không phải observable/role đầu ra đã khai`);
      }
    }
  }
  const paramTypes = new Map(
    (def.params ?? []).map((param) => [param.name, declaredType(param.type)]),
  );
  for (const [name, value] of Object.entries(golden.params ?? {})) {
    const expected = paramTypes.get(name);
    if (expected === undefined) {
      err('PRC-E007', `golden params '${name}' không phải param đã khai`);
    } else if (typeOfScalar(value) !== expected) {
      err('PRC-E007', `golden params '${name}' kiểu ${typeOfScalar(value)} lệch param kiểu ${expected}`);
    } else if (typeof value === 'number') {
      const param = (def.params ?? []).find((pp) => pp.name === name);
      if (param?.min !== undefined && value < param.min) {
        err('PRC-E007', `golden params '${name}' = ${String(value)} < min ${String(param.min)} đã khai`);
      }
      if (param?.max !== undefined && value > param.max) {
        err('PRC-E007', `golden params '${name}' = ${String(value)} > max ${String(param.max)} đã khai`);
      }
    }
  }
  const inputRoleTypes = new Map(
    def.roles.filter((r) => isInputRole(r.kind)).map((r) => [r.name, roleType(r.dataType)]),
  );
  for (const point of golden.inputs ?? []) {
    if (point.atMs % golden.stepMs !== 0 || point.atMs > golden.durationMs) {
      err('PRC-E007', `golden inputs atMs=${String(point.atMs)} không phải bội stepMs ${String(golden.stepMs)} trong durationMs ${String(golden.durationMs)}`);
    }
    for (const [name, value] of Object.entries(point.set ?? {})) {
      const expected = inputRoleTypes.get(name);
      if (expected === undefined) {
        err('PRC-E007', `golden inputs set '${name}' không phải role đầu vào đã khai`);
      } else if (typeOfScalar(value) !== expected) {
        err('PRC-E007', `golden inputs set '${name}' kiểu ${typeOfScalar(value)} lệch role kiểu ${expected}`);
      }
    }
    for (const name of Object.keys(point.faults ?? {})) {
      if (!faultIds.includes(name)) {
        err('PRC-E007', `golden inputs faults '${name}' chưa khai trong faults[]`);
      }
    }
  }

  if (diagnostics.some((d) => d.severity === 'error')) return { diagnostics };
  const model: CompiledEquipmentModel = {
    def,
    file,
    inputRoles,
    outputRoles,
    observableKeys,
    faultIds,
    diagnostics,
  };
  compiledSteps.set(model, { transitions, equations, roleOutputs, observables });
  return { model, diagnostics };
}

export interface EquipmentStepResult {
  /** Role đầu ra + observable theo khóa. */
  values: Record<string, Scalar>;
  diagnostics: Diagnostic[];
  ok: boolean;
}

/** Một instance DSL chạy được; trạng thái JSON snapshot được. */
export class EquipmentInstance {
  readonly #model: CompiledEquipmentModel;
  readonly #paramOverrides: Record<string, Scalar>;
  #state: Record<string, Scalar> = {};
  #faultSince = new Map<string, number>();
  #faultClearedAt = new Map<string, number>();
  #faultActive = new Set<string>();

  constructor(
    model: CompiledEquipmentModel,
    paramOverrides: Readonly<Record<string, Scalar>> = {},
  ) {
    this.#model = model;
    for (const [name, value] of Object.entries(paramOverrides)) {
      const param = (model.def.params ?? []).find((pp) => pp.name === name);
      if (param === undefined) {
        throw new RangeError(`EquipmentInstance param override '${name}' không phải param đã khai của model '${model.def.id}'`);
      }
      if (typeOfScalar(value) !== declaredType(param.type)) {
        throw new TypeError(`EquipmentInstance param '${name}' kiểu ${typeOfScalar(value)} lệch khai ${param.type}`);
      }
      if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw new RangeError(`EquipmentInstance param '${name}' không hữu hạn`);
        if (param.min !== undefined && value < param.min) throw new RangeError(`EquipmentInstance param '${name}' = ${String(value)} < min ${String(param.min)}`);
        if (param.max !== undefined && value > param.max) throw new RangeError(`EquipmentInstance param '${name}' = ${String(value)} > max ${String(param.max)}`);
      }
    }
    this.#paramOverrides = { ...paramOverrides };
    this.reset();
  }

  reset(): void {
    this.#state = {};
    for (const state of this.#model.def.state ?? []) {
      this.#state[state.name] = state.init;
    }
    this.#faultSince = new Map();
    this.#faultClearedAt = new Map();
    this.#faultActive = new Set();
  }

  snapshot(): Record<string, unknown> {
    return JSON.parse(
      JSON.stringify({
        state: this.#state,
        faultSince: [...this.#faultSince.entries()],
        faultClearedAt: [...this.#faultClearedAt.entries()],
        faultActive: [...this.#faultActive],
      }),
    ) as Record<string, unknown>;
  }

  /**
   * Một bước tại simTimeMs với dtMs. `inputs` role đầu vào (thiếu =
   * mặc định false/0/'' theo kiểu), `faults` tập fault đang active.
   */
  step(
    inputs: Readonly<Record<string, Scalar>>,
    faults: ReadonlySet<string>,
    dtMs: number,
    simTimeMs: number,
  ): EquipmentStepResult {
    const def = this.#model.def;
    const compiled = compiledSteps.get(this.#model);
    const diagnostics: Diagnostic[] = [];
    if (compiled === undefined) {
      return {
        values: {},
        diagnostics: [
          processDiag('PRC-E008', `model '${def.id}' chưa compile (dùng compileEquipmentModel)`, this.#model.file),
        ],
        ok: false,
      };
    }
    if (!Number.isFinite(dtMs) || dtMs < 0 || !Number.isFinite(simTimeMs) || simTimeMs < 0) {
      return {
        values: {},
        diagnostics: [processDiag('PRC-E008', `model '${def.id}' dtMs/simTimeMs phải hữu hạn >= 0 (nhận ${String(dtMs)}/${String(simTimeMs)})`, this.#model.file)],
        ok: false,
      };
    }
    for (const role of def.roles) {
      if (!isInputRole(role.kind) || !Object.hasOwn(inputs, role.name)) continue;
      const value = inputs[role.name] as Scalar;
      if (typeOfScalar(value) !== roleType(role.dataType)) {
        return {
          values: {},
          diagnostics: [processDiag('PRC-E008', `model '${def.id}' đầu vào '${role.name}' kiểu ${typeOfScalar(value)} lệch role ${role.dataType} tại t=${String(simTimeMs)}ms`, this.#model.file)],
          ok: false,
        };
      }
      if (typeof value === 'number' && !Number.isFinite(value)) {
        return {
          values: {},
          diagnostics: [processDiag('PRC-E005', `model '${def.id}' đầu vào '${role.name}' không hữu hạn (${String(value)}) tại t=${String(simTimeMs)}ms — dừng, không lan lặng qua when/so sánh`, this.#model.file)],
          ok: false,
        };
      }
    }
    for (const faultId of this.#model.faultIds) {
      const active = faults.has(faultId);
      const was = this.#faultActive.has(faultId);
      if (active && !was) this.#faultSince.set(faultId, simTimeMs);
      if (!active && was) {
        this.#faultClearedAt.set(faultId, simTimeMs);
        this.#faultSince.delete(faultId);
      }
      if (active) this.#faultActive.add(faultId);
      else this.#faultActive.delete(faultId);
    }
    const vars: Record<string, TagValue> = {};
    for (const param of def.params ?? []) {
      vars[param.name] = Object.hasOwn(this.#paramOverrides, param.name)
        ? (this.#paramOverrides[param.name] as Scalar)
        : param.default;
    }
    for (const role of def.roles) {
      if (!isInputRole(role.kind)) continue;
      const value = Object.hasOwn(inputs, role.name) ? inputs[role.name] : undefined;
      vars[role.name] =
        value ?? (role.dataType === 'Bool' ? false : role.dataType === 'String' ? '' : 0);
    }
    Object.assign(vars, this.#state);
    for (const faultId of this.#model.faultIds) {
      vars[`fault_${faultId}`] = this.#faultActive.has(faultId);
      vars[`faultSince_${faultId}`] = this.#faultSince.get(faultId) ?? -1;
      vars[`faultClearedAt_${faultId}`] = this.#faultClearedAt.get(faultId) ?? -1;
    }
    vars.simTimeMs = simTimeMs;
    vars.dtMs = dtMs;

    const evalNum = (expr: CompiledExpr, context: string): Scalar | undefined => {
      const value = evaluatePureExpr(expr, vars, {}, simTimeMs);
      if (value === undefined) {
        diagnostics.push(
          processDiag('PRC-E008', `model '${def.id}' ${context}: thiếu giá trị biến tại t=${String(simTimeMs)}ms`, this.#model.file),
        );
        return undefined;
      }
      if (typeof value === 'number' && !Number.isFinite(value)) {
        diagnostics.push(
          processDiag(
            'PRC-E005',
            `model '${def.id}' ${context}: giá trị không hữu hạn (${String(value)}) tại t=${String(simTimeMs)}ms — dừng, không lan`,
            this.#model.file,
          ),
        );
        return undefined;
      }
      return value;
    };

    // Transitions: đầu tiên khớp thắng; set đánh giá đồng thời trên vars trước chuyển.
    for (const transition of compiled.transitions) {
      const when = evalNum(transition.when, 'transition when');
      if (when === undefined) return { values: {}, diagnostics, ok: false };
      if (when !== true) continue;
      const updates: Array<[string, Scalar]> = [];
      for (const item of transition.set) {
        const value = evalNum(item.expr, `transition set ${item.name}`);
        if (value === undefined) return { values: {}, diagnostics, ok: false };
        updates.push([item.name, value]);
      }
      for (const [name, value] of updates) {
        this.#state[name] = value;
        vars[name] = value;
      }
      break;
    }
    // Equations tuần tự
    for (const equation of compiled.equations) {
      if (equation.when !== undefined) {
        const when = evalNum(equation.when, `equation set ${equation.set} when`);
        if (when === undefined) return { values: {}, diagnostics, ok: false };
        if (when !== true) continue;
      }
      const value = evalNum(equation.expr, `equation set ${equation.set}`);
      if (value === undefined) return { values: {}, diagnostics, ok: false };
      this.#state[equation.set] = value;
      vars[equation.set] = value;
    }
    const values: Record<string, Scalar> = {};
    for (const [name, expr] of compiled.roleOutputs) {
      const value = evalNum(expr, `role '${name}' output`);
      if (value === undefined) return { values: {}, diagnostics, ok: false };
      values[name] = value;
    }
    for (const [key, expr] of compiled.observables) {
      const value = evalNum(expr, `observable '${key}'`);
      if (value === undefined) return { values: {}, diagnostics, ok: false };
      values[key] = value;
    }
    return { values, diagnostics, ok: true };
  }
}

export interface EquipmentGoldenMismatch {
  atMs: number;
  key: string;
  expected: Scalar;
  actual?: Scalar;
}

export interface EquipmentGoldenResult {
  pass: boolean;
  checked: number;
  mismatches: EquipmentGoldenMismatch[];
  diagnostics: Diagnostic[];
}

/**
 * Chạy golden timeline + kiểm hash. Lệch timeline/hash -> PRC-E007
 * nêu điểm lệch đầu tiên; mismatches liệt kê tối đa 100 điểm.
 */
export function runEquipmentGolden(model: CompiledEquipmentModel): EquipmentGoldenResult {
  const def = model.def;
  const diagnostics: Diagnostic[] = [];
  const actualHash = equipmentGoldenHash(def);
  if (actualHash !== def.golden.hash) {
    diagnostics.push(
      processDiag(
        'PRC-E007',
        `model '${def.id}' golden hash lệch: khai ${def.golden.hash.slice(0, 12)}…, tính lại ${actualHash.slice(0, 12)}… (model/expect bị sửa tay mà không cập nhật hash)`,
        model.file,
      ),
    );
  }
  const instance = new EquipmentInstance(model, def.golden.params ?? {});
  const golden = def.golden;
  const tolerance = golden.tolerance ?? 1e-6;
  const inputsAt = new Map<number, Array<NonNullable<EquipmentModelDef['golden']['inputs']>[number]>>();
  for (const point of golden.inputs ?? []) {
    const list = inputsAt.get(point.atMs) ?? [];
    list.push(point);
    inputsAt.set(point.atMs, list);
  }
  const expectAt = new Map<number, Array<Record<string, Scalar>>>();
  for (const point of golden.expect) {
    const list = expectAt.get(point.atMs) ?? [];
    list.push(point.values);
    expectAt.set(point.atMs, list);
  }
  const currentInputs: Record<string, Scalar> = {};
  const currentFaults = new Set<string>();
  const mismatches: EquipmentGoldenMismatch[] = [];
  let checked = 0;
  for (let t = 0; t <= golden.durationMs; t += golden.stepMs) {
    for (const point of inputsAt.get(t) ?? []) {
      Object.assign(currentInputs, point.set ?? {});
      for (const [name, active] of Object.entries(point.faults ?? {})) {
        if (active) currentFaults.add(name);
        else currentFaults.delete(name);
      }
    }
    const result = instance.step(currentInputs, currentFaults, golden.stepMs, t);
    diagnostics.push(...result.diagnostics);
    if (!result.ok) {
      return { pass: false, checked, mismatches, diagnostics };
    }
    for (const values of expectAt.get(t) ?? []) {
      for (const [key, expected] of Object.entries(values)) {
        checked += 1;
        const actual = result.values[key];
        const match =
          typeof expected === 'number' && typeof actual === 'number'
            ? Math.abs(actual - expected) <= tolerance
            : actual === expected;
        if (!match && mismatches.length < 100) {
          mismatches.push({
            atMs: t,
            key,
            expected,
            ...(actual !== undefined ? { actual } : {}),
          });
        }
      }
    }
  }
  if (mismatches.length > 0) {
    const first = mismatches[0];
    diagnostics.push(
      processDiag(
        'PRC-E007',
        // Không nhúng kỳ vọng/thực tế vào message: diagnostic đi qua
        // packs list/registry tới witness; giá trị chi tiết chỉ ở
        // mismatches (engineer/instructor/CLI).
        `model '${def.id}' golden lệch ${String(mismatches.length)} điểm; đầu tiên tại t=${String(first?.atMs)}ms khóa '${first?.key ?? ''}' (giá trị kỳ vọng/thực tế ở mismatches)`,
        model.file,
      ),
    );
  }
  if (checked === 0 && !diagnostics.some((d) => d.severity === 'error')) {
    diagnostics.push(
      processDiag('PRC-E007', `model '${def.id}' golden không kiểm điểm nào (checked=0) — expect rỗng không phải bằng chứng`, model.file),
    );
  }
  return {
    pass: checked > 0 && mismatches.length === 0 && !diagnostics.some((d) => d.severity === 'error'),
    checked,
    mismatches,
    diagnostics,
  };
}

/** Validate trọn một DSL YAML: parse + compile + golden + hash. */
export function validateEquipmentModelYaml(
  text: string,
  file: string,
): { model?: CompiledEquipmentModel; golden?: EquipmentGoldenResult; diagnostics: Diagnostic[] } {
  const parsed = parseEquipmentModelYaml(text, file);
  if (parsed.def === undefined) return { diagnostics: parsed.diagnostics };
  const compiled = compileEquipmentModel(parsed.def, file);
  if (compiled.model === undefined) return { diagnostics: compiled.diagnostics };
  const golden = runEquipmentGolden(compiled.model);
  return {
    model: compiled.model,
    golden,
    diagnostics: [...compiled.diagnostics, ...golden.diagnostics],
  };
}
