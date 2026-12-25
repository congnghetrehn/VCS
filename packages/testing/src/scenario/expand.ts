// Engine expand template kịch bản — @vcs/testing (M6 §9.1, P6.3.1, VF-01).
// Placeholder có kiểu `${...}` + action nguyên thủy đóng + khối điều kiện
// `{if, steps}` (ngữ pháp đóng, không script/eval): engine resolve bindings
// (tests/bindings.yaml) + model/role/fault của thiết bị rồi expand thành
// test DSL M3; YAML expand được kiểm lại bằng loader M3 (loadTestFile) —
// lỗi DSL thành VF-E008 kèm diagnostic TS-* gốc, không sinh test giả.
// Không áp dụng được / thiếu binding → UNBOUND có lý do (VF-E004/VF-E007),
// cùng kỷ luật M3: không bỏ qua im lặng.
//
// Biến builtin trong placeholder:
//   eq, model, perm.tag, perm.blockedValue (perPermissive),
//   responseWindowMs, toleranceMs, startTimeoutMs, feedbackTimeoutMs,
//   runningExpr, stoppedExpr, feedbackExpr, faultTag,
//   signal.<role> (tag đã gán), binding.<field>, modelParam.<name>
//   (params thiết bị + mặc định model), param.<name> + tên trần (tham số
//   template). `params.<name>` trong `where` là params THIẾT BỊ (spec §9.1).
// Số học đóng: + - * / ngoặc, max()/min() — cho cửa sổ thời gian tính từ
// params model (vd ${modelParam.stopDelayMs + toleranceMs}).

import { defaultRegistry, type ModelRegistry } from '@vcs/plant';
import {
  VF_CATALOG,
  diag,
  tryParseDuration,
  type Bindings,
  type BindingsAction,
  type Diagnostic,
  type EquipmentInstance,
  type ScenarioExpect,
  type ScenarioParameter,
  type ScenarioStep,
  type ScenarioTemplate,
  type TagDef,
} from '@vcs/schemas';

import type { ResolverContext } from '../ce/bindings.js';
import {
  bindingsStepToTestStep,
  feedbackExprFor,
  pressStartSteps,
  resolveStartChain,
  runningExprFor,
  serializeGeneratedTestFile,
  startSteps,
  type GeneratedStep,
  type GeneratedTest,
  type GeneratedTestFile,
} from '../ce/generate.js';
import { loadTestFile } from '../dsl/load.js';
import type { TestExpect, TestStep } from '../dsl/schema.js';
import { scenarioTemplateHash } from './template.js';

export interface ScenarioExpandContext {
  tags: TagDef[];
  equipment: EquipmentInstance[];
  registry?: ModelRegistry;
  bindings: Bindings;
  /** Giá trị tham số ghi đè (đã qua schema API/CLI). */
  params?: Record<string, boolean | number | string>;
  stepMs?: number;
}

export interface ScenarioUnbound {
  template: string;
  reason: string;
  code: string;
}

export interface ScenarioExpandResult {
  tests: GeneratedTest[];
  /** YAML file DSL M3 đã expand (rỗng khi không có test nào). */
  yaml: string;
  unbound: ScenarioUnbound[];
  diagnostics: Diagnostic[];
}

type Scalar = boolean | number | string;

class ExpandError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function vfDiag(code: string, message: string): Diagnostic {
  const info = VF_CATALOG.get(code);
  return diag(code, info?.severity ?? 'error', message, undefined, info?.hint);
}

// --- Tham số có kiểu ---

function coerceParam(
  p: ScenarioParameter,
  value: Scalar,
  ctx: ScenarioExpandContext,
): Scalar {
  const bad = (why: string): never => {
    throw new ExpandError(
      'VF-E003',
      `tham số '${p.name}' (kiểu ${p.type}) giá trị ${JSON.stringify(value)} không hợp lệ: ${why}`,
    );
  };
  let v: Scalar = value;
  switch (p.type) {
    case 'duration': {
      if (typeof value === 'string') {
        const r = tryParseDuration(value);
        if (!r.ok) bad(r.error.message);
        else v = r.value;
      } else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        bad('duration phải là số ms ≥ 0 hoặc chuỗi như 2s');
      }
      break;
    }
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) bad('phải là số hữu hạn');
      break;
    case 'integer':
      if (typeof value !== 'number' || !Number.isInteger(value)) bad('phải là số nguyên');
      break;
    case 'boolean':
      if (typeof value !== 'boolean') bad('phải là boolean');
      break;
    case 'string':
      if (typeof value !== 'string' || value === '') bad('phải là chuỗi không rỗng');
      break;
    case 'tag':
      if (typeof value !== 'string' || !ctx.tags.some((t) => t.name === value)) {
        bad('tag không tồn tại trong dự án');
      }
      break;
    case 'equipment':
      if (typeof value !== 'string' || !ctx.equipment.some((e) => e.id === value)) {
        bad('thiết bị không tồn tại trong dự án');
      }
      break;
  }
  if (typeof v === 'number') {
    if (p.min !== undefined && v < p.min) bad(`nhỏ hơn min ${String(p.min)}`);
    if (p.max !== undefined && v > p.max) bad(`lớn hơn max ${String(p.max)}`);
  }
  if (p.enum !== undefined && !p.enum.some((e) => e === value || e === v)) {
    bad(`phải thuộc enum ${JSON.stringify(p.enum)}`);
  }
  return v;
}

function resolveParams(
  template: ScenarioTemplate,
  ctx: ScenarioExpandContext,
): Record<string, Scalar> {
  const declared = new Map(template.parameters.map((p) => [p.name, p]));
  for (const key of Object.keys(ctx.params ?? {})) {
    if (!declared.has(key)) {
      throw new ExpandError(
        'VF-E003',
        `tham số '${key}' không được khai trong template '${template.id}' (khai: ${[...declared.keys()].join(', ') || 'không có'})`,
      );
    }
  }
  const out: Record<string, Scalar> = {};
  for (const p of template.parameters) {
    const raw = ctx.params?.[p.name] ?? p.default;
    if (raw === undefined) {
      if (p.required) {
        throw new ExpandError(
          'VF-E003',
          `tham số required '${p.name}' của template '${template.id}' chưa có giá trị`,
        );
      }
      continue;
    }
    out[p.name] = coerceParam(p, raw, ctx);
  }
  return out;
}

// --- Biểu thức placeholder (số học đóng) ---

interface VarScope {
  vars: Map<string, Scalar>;
  templateId: string;
  /** rawOf(role, eng): đổi giá trị kỹ thuật → raw theo scaling của tag role. */
  rawOf?: (role: string, eng: number) => number;
}

function lookupVar(scope: VarScope, name: string): Scalar {
  const v = scope.vars.get(name);
  if (v === undefined) {
    throw new ExpandError(
      'VF-E003',
      `placeholder '\${${name}}' trong template '${scope.templateId}' không resolve được (không phải tham số đã khai/biến builtin có giá trị cho thiết bị này)`,
    );
  }
  return v;
}

/** Đánh giá biểu thức placeholder: số học + max/min + biến; một biến đơn
 *  giữ nguyên kiểu (bool/number/string), biểu thức số học trả number. */
function evalPlaceholderExpr(expr: string, scope: VarScope): Scalar {
  const tokens: (string | number)[] = [];
  let i = 0;
  const src = expr.trim();
  while (i < src.length) {
    const ch = src[i] as string;
    if (ch === ' ' || ch === '\t') {
      i += 1;
      continue;
    }
    if ('+-*/(),'.includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    const num = /^\d+(?:\.\d+)?/.exec(src.slice(i));
    if (num !== null) {
      tokens.push(Number(num[0]));
      i += num[0].length;
      continue;
    }
    const ident = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/.exec(src.slice(i));
    if (ident !== null) {
      tokens.push(ident[0]);
      i += ident[0].length;
      continue;
    }
    throw new ExpandError(
      'VF-E003',
      `placeholder '\${${expr}}' trong template '${scope.templateId}' chứa ký tự không hỗ trợ '${ch}' (chỉ số học + - * /, max/min, biến)`,
    );
  }
  let pos = 0;
  const peek = (): string | number | undefined => tokens[pos];
  const bad = (): never => {
    throw new ExpandError(
      'VF-E003',
      `placeholder '\${${expr}}' trong template '${scope.templateId}' sai cú pháp số học đóng`,
    );
  };
  const parsePrimary = (): Scalar => {
    const tok = tokens[pos];
    pos += 1;
    if (tok === undefined) bad();
    if (typeof tok === 'number') return tok;
    if (tok === '(') {
      const v = parseAddSub();
      if (tokens[pos] !== ')') bad();
      pos += 1;
      return v;
    }
    if (tok === '-') {
      const v = parsePrimary();
      if (typeof v !== 'number') bad();
      return -(v as number);
    }
    if (tok === 'rawOf') {
      if (tokens[pos] !== '(') bad();
      pos += 1;
      const role = tokens[pos];
      pos += 1;
      if (typeof role !== 'string' || tokens[pos] !== ',') bad();
      pos += 1;
      const eng = parseAddSub();
      if (tokens[pos] !== ')') bad();
      pos += 1;
      if (typeof eng !== 'number' || scope.rawOf === undefined) bad();
      return (scope.rawOf as (r: string, e: number) => number)(role as string, eng as number);
    }
    if (tok === 'max' || tok === 'min') {
      if (tokens[pos] !== '(') bad();
      pos += 1;
      const a = parseAddSub();
      if (tokens[pos] !== ',') bad();
      pos += 1;
      const b = parseAddSub();
      if (tokens[pos] !== ')') bad();
      pos += 1;
      if (typeof a !== 'number' || typeof b !== 'number') bad();
      return tok === 'max' ? Math.max(a as number, b as number) : Math.min(a as number, b as number);
    }
    return lookupVar(scope, tok as string);
  };
  const parseMulDiv = (): Scalar => {
    let left = parsePrimary();
    while (peek() === '*' || peek() === '/') {
      const op = tokens[pos];
      pos += 1;
      const right = parsePrimary();
      if (typeof left !== 'number' || typeof right !== 'number') bad();
      if (op === '/' && right === 0) {
        throw new ExpandError(
          'VF-E003',
          `placeholder '\${${expr}}' trong template '${scope.templateId}' chia cho 0`,
        );
      }
      left = op === '*' ? (left as number) * (right as number) : (left as number) / (right as number);
    }
    return left;
  };
  const parseAddSub = (): Scalar => {
    let left = parseMulDiv();
    while (peek() === '+' || peek() === '-') {
      const op = tokens[pos];
      pos += 1;
      const right = parseMulDiv();
      if (typeof left !== 'number' || typeof right !== 'number') bad();
      left = op === '+' ? (left as number) + (right as number) : (left as number) - (right as number);
    }
    return left;
  };
  const value = parseAddSub();
  if (pos !== tokens.length) bad();
  return value;
}

/** Thay placeholder trong một chuỗi; chuỗi đúng một placeholder giữ kiểu.
 *  `$$` là escape cho `$` literal (vd `$${eq}.runCmd` → `$FN01.runCmd`). */
function resolveString(value: string, scope: VarScope): Scalar {
  const whole = /^\$\{([^}]*)\}$/.exec(value);
  if (whole !== null) return evalPlaceholderExpr(whole[1] as string, scope);
  let out = '';
  let i = 0;
  while (i < value.length) {
    if (value.startsWith('$${', i)) {
      // Role ref: $${eq}.runFb → $M01.runFb ($ literal + placeholder).
      const end = value.indexOf('}', i + 3);
      if (end < 0) {
        throw new ExpandError(
          'VF-E003',
          `placeholder không đóng trong '${value}' của template '${scope.templateId}'`,
        );
      }
      out += `$${String(evalPlaceholderExpr(value.slice(i + 3, end), scope))}`;
      i = end + 1;
      continue;
    }
    if (value.startsWith('$$', i)) {
      out += '$';
      i += 2;
      continue;
    }
    if (value.startsWith('${', i)) {
      const end = value.indexOf('}', i + 2);
      if (end < 0) {
        throw new ExpandError(
          'VF-E003',
          `placeholder không đóng trong '${value}' của template '${scope.templateId}'`,
        );
      }
      const v = evalPlaceholderExpr(value.slice(i + 2, end), scope);
      out += String(v);
      i = end + 1;
      continue;
    }
    out += value.charAt(i);
    i += 1;
  }
  return out;
}

function resolveValue(value: unknown, scope: VarScope): unknown {
  if (typeof value === 'string') return resolveString(value, scope);
  if (Array.isArray(value)) return value.map((v) => resolveValue(v, scope));
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[String(resolveString(k, scope))] = resolveValue(v, scope);
    }
    return out;
  }
  return value;
}

/** Thời lượng sau resolve phải là số ms ≥ 0 (chuỗi duration cũng nhận). */
function resolveDuration(value: number | string, scope: VarScope, where: string): number {
  const v = typeof value === 'string' ? resolveString(value, scope) : value;
  if (typeof v === 'string') {
    const r = tryParseDuration(v);
    if (r.ok && r.value >= 0) return r.value;
    throw new ExpandError(
      'VF-E003',
      `thời lượng '${v}' tại ${where} của template '${scope.templateId}' không hợp lệ (số ms ≥ 0 hoặc chuỗi như 2s)`,
    );
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
    throw new ExpandError(
      'VF-E003',
      `thời lượng tại ${where} của template '${scope.templateId}' phải là số ms ≥ 0, nhận ${JSON.stringify(v)}`,
    );
  }
  return v;
}

// --- Điều kiện đóng (if / where) ---

interface ConditionEnv {
  scope: VarScope;
  model: string;
  roles: Set<string>;
  faults: Set<string>;
  presets: Set<string>;
  /** Tên role/fault/preset có thật trong registry — has*(tên lạ) là lỗi
   *  gõ sai VF-E003, không phải false im lặng làm rớt kỳ vọng. */
  knownRoles: Set<string>;
  knownFaults: Set<string>;
  knownPresets: Set<string>;
  signals: Record<string, string>;
  equipmentParams: Record<string, unknown>;
  templateParams: Record<string, Scalar>;
  bindingsEq: Record<string, unknown>;
}

/** Trường binding có thật (điều kiện binding.<field> lạ → VF-E003). */
const KNOWN_BINDING_FIELDS = [
  'start', 'stop', 'reset', 'runningExpr', 'stoppedExpr', 'faultTag',
  'permissives', 'feedbackTimeoutMs', 'coils', 'onContactorStuck',
  'faultChoice', 'provenance',
];

/** Biến builtin có thể vắng mặt hợp lệ theo thiết bị/bindings. */
const OPTIONAL_BUILTIN_VARS = [
  'runningExpr', 'feedbackExpr', 'stoppedExpr', 'faultTag',
  'perm.tag', 'perm.blockedValue',
];

function knownRegistryNames(registry: ModelRegistry): {
  knownRoles: Set<string>;
  knownFaults: Set<string>;
  knownPresets: Set<string>;
} {
  const knownRoles = new Set<string>();
  const knownFaults = new Set<string>();
  const knownPresets = new Set<string>();
  for (const type of registry.list()) {
    const model = registry.get(type);
    if (model === undefined) continue;
    for (const r of model.roles) knownRoles.add(r.role);
    for (const f of model.faults) knownFaults.add(f.id);
    for (const p of Object.keys(model.presets ?? {})) knownPresets.add(p);
  }
  return { knownRoles, knownFaults, knownPresets };
}

function parseLiteral(raw: string): Scalar {
  const s = raw.trim();
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  const quoted = /^'([^']*)'$/.exec(s) ?? /^"([^"]*)"$/.exec(s);
  if (quoted !== null) return quoted[1] as string;
  return s;
}

function compare(actual: unknown, op: string, expected: Scalar): boolean {
  if (op === '==') return actual === expected;
  if (op === '!=') return actual !== expected;
  if (typeof actual !== 'number' || typeof expected !== 'number') return false;
  if (op === '>=') return actual >= expected;
  if (op === '<=') return actual <= expected;
  if (op === '>') return actual > expected;
  if (op === '<') return actual < expected;
  return false;
}

function evalConditionAtom(atom: string, env: ConditionEnv): boolean {
  const s = atom.trim();
  const call = /^(hasRole|hasFault|hasPreset|hasSignal)\(([A-Za-z0-9_]+)\)$/.exec(s);
  if (call !== null) {
    const fn = call[1] as string;
    const name = call[2] as string;
    const known =
      fn === 'hasRole'
        ? env.knownRoles
        : fn === 'hasFault'
          ? env.knownFaults
          : fn === 'hasPreset'
            ? env.knownPresets
            : undefined;
    if (known !== undefined && !known.has(name)) {
      throw new ExpandError(
        'VF-E003',
        `điều kiện '${s}' trong template '${env.scope.templateId}': ${fn}('${name}') không có trong registry model — kiểm tra chính tả (false im lặng sẽ làm rớt bước/kỳ vọng)`,
      );
    }
    if (fn === 'hasRole') return env.roles.has(name);
    if (fn === 'hasFault') return env.faults.has(name);
    if (fn === 'hasPreset') return env.presets.has(name);
    return env.signals[name] !== undefined;
  }
  const cmp = /^([A-Za-z_][A-Za-z0-9_.]*)\s*(==|!=|>=|<=|>|<)\s*(.+)$/.exec(s);
  if (cmp !== null) {
    const lhs = cmp[1] as string;
    const op = cmp[2] as string;
    const rhs = parseLiteral(cmp[3] as string);
    let actual: unknown;
    if (lhs === 'model') actual = env.model;
    else if (lhs.startsWith('params.')) actual = env.equipmentParams[lhs.slice(7)];
    else if (lhs.startsWith('param.')) actual = env.templateParams[lhs.slice(6)];
    else if (lhs.startsWith('binding.')) actual = env.bindingsEq[lhs.slice(8)];
    else actual = env.scope.vars.get(lhs);
    if (actual === undefined) {
      // binding/param/params vắng mặt là trạng thái thật (vd
      // onContactorStuck chưa khai) — so sánh == false, != true; trường
      // binding lạ và biến trần lạ (gõ sai) vẫn là lỗi VF-E003.
      if (lhs.startsWith('binding.') && !KNOWN_BINDING_FIELDS.includes(lhs.slice(8))) {
        throw new ExpandError(
          'VF-E003',
          `điều kiện '${s}' trong template '${env.scope.templateId}': trường binding '${lhs.slice(8)}' không tồn tại`,
        );
      }
      if (
        !lhs.startsWith('binding.') &&
        !lhs.startsWith('param.') &&
        !lhs.startsWith('params.') &&
        !OPTIONAL_BUILTIN_VARS.includes(lhs)
      ) {
        throw new ExpandError(
          'VF-E003',
          `điều kiện '${s}' trong template '${env.scope.templateId}': biến '${lhs}' không resolve được (không phải tham số đã khai/biến builtin) — kiểm tra chính tả`,
        );
      }
      return op === '!=';
    }
    return compare(actual, op, rhs);
  }
  if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(s)) {
    // Biến trần: truthy (vd binding.faultTag). Tên lạ (gõ sai) là VF-E003,
    // không false im lặng làm rớt bước/kỳ vọng.
    if (s.startsWith('binding.')) {
      if (!KNOWN_BINDING_FIELDS.includes(s.slice(8))) {
        throw new ExpandError(
          'VF-E003',
          `điều kiện '${s}' trong template '${env.scope.templateId}': trường binding '${s.slice(8)}' không tồn tại`,
        );
      }
      return env.bindingsEq[s.slice(8)] !== undefined;
    }
    const v = env.scope.vars.get(s);
    if (v === undefined) {
      if (OPTIONAL_BUILTIN_VARS.includes(s) || s.startsWith('param.') || s.startsWith('params.')) {
        return false;
      }
      throw new ExpandError(
        'VF-E003',
        `điều kiện '${s}' trong template '${env.scope.templateId}': biến '${s}' không resolve được (không phải tham số đã khai/biến builtin) — kiểm tra chính tả`,
      );
    }
    return v !== false && v !== '' && v !== 0;
  }
  throw new ExpandError(
    'VF-E003',
    `điều kiện '${s}' trong template '${env.scope.templateId}' ngoài ngữ pháp đóng (hasRole/hasFault/hasPreset/hasSignal, so sánh params./param./binding./model, and/or/not)`,
  );
}

/** Điều kiện đóng: and/or/not/ngoặc trên các atom ở trên. */
function evalCondition(expr: string, env: ConditionEnv): boolean {
  // Tách theo or/and ở cấp ngoặc 0 (atom không chứa and/or trần).
  const splitTop = (s: string, word: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < s.length; i += 1) {
      if (s[i] === '(') depth += 1;
      else if (s[i] === ')') depth -= 1;
      else if (depth === 0 && s.startsWith(` ${word} `, i)) {
        parts.push(s.slice(start, i));
        start = i + word.length + 2;
        i = start - 1;
      }
    }
    parts.push(s.slice(start));
    return parts;
  };
  const evalOr = (s: string): boolean => splitTop(s, 'or').some((p) => evalAnd(p));
  const evalAnd = (s: string): boolean => splitTop(s, 'and').every((p) => evalUnary(p));
  const evalUnary = (raw: string): boolean => {
    const s = raw.trim();
    if (s.startsWith('not ')) return !evalUnary(s.slice(4));
    if (s.startsWith('(') && s.endsWith(')')) return evalOr(s.slice(1, -1));
    return evalConditionAtom(s, env);
  };
  return evalOr(expr.trim());
}

// --- Applicability ---

export interface ApplicabilityResult {
  ok: boolean;
  reasons: string[];
}

/** Kiểm applicability cho một thiết bị (không cần bindings start/stop —
 *  thiếu binding action là UNBOUND lúc expand, VF-E007). */
export function checkApplicability(
  template: ScenarioTemplate,
  equipment: EquipmentInstance,
  ctx: ScenarioExpandContext,
): ApplicabilityResult {
  const reasons: string[] = [];
  const registry = ctx.registry ?? defaultRegistry;
  const model = registry.get(equipment.model);
  if (model === undefined) {
    return { ok: false, reasons: [`model '${equipment.model}' của ${equipment.id} không có trong registry`] };
  }
  const app = template.applicability;
  if (!app.models.includes(equipment.model)) {
    reasons.push(
      `model ${equipment.model} của ${equipment.id} không thuộc [${app.models.join(', ')}] của template ${template.id}`,
    );
  }
  const roles = new Set(model.roles.map((r) => r.role));
  for (const role of app.rolesRequired) {
    if (!roles.has(role)) reasons.push(`${equipment.id} (${equipment.model}) thiếu role '${role}'`);
  }
  const faults = new Set(model.faults.map((f) => f.id));
  for (const fault of app.faultsRequired) {
    if (!faults.has(fault)) reasons.push(`${equipment.id} (${equipment.model}) không có fault '${fault}'`);
  }
  const presets = new Set(Object.keys(model.presets ?? {}));
  for (const preset of app.presetsRequired) {
    if (!presets.has(preset)) reasons.push(`${equipment.id} (${equipment.model}) không có preset '${preset}'`);
  }
  if (app.where !== undefined && reasons.length === 0) {
    try {
      const equipmentParams = {
        ...((model.defaultParams as Record<string, unknown> | undefined) ?? {}),
        ...(equipment.params ?? {}),
      };
      const ok = evalCondition(app.where, {
        scope: { vars: new Map(), templateId: template.id },
        model: equipment.model,
        roles,
        faults,
        presets,
        ...knownRegistryNames(registry),
        signals: equipment.signals ?? {},
        equipmentParams,
        templateParams: {},
        bindingsEq: {},
      });
      if (!ok) reasons.push(`${equipment.id} không thỏa where '${app.where}' của template ${template.id}`);
    } catch (err) {
      reasons.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { ok: reasons.length === 0, reasons };
}

/** Danh sách thiết bị áp dụng được trong dự án (cho thư viện V2). */
export function applicableEquipment(
  template: ScenarioTemplate,
  ctx: ScenarioExpandContext,
): string[] {
  if (template.unavailable !== undefined || template.generates === 'single' || template.generates === 'perSequence') return [];
  return ctx.equipment
    .filter((eq) => checkApplicability(template, eq, ctx).ok)
    .map((eq) => eq.id)
    .sort();
}

// --- Expand ---

interface ExpandEnv {
  template: ScenarioTemplate;
  ctx: ScenarioExpandContext;
  rctx: ResolverContext;
  equipment: EquipmentInstance;
  templateParams: Record<string, Scalar>;
  scope: VarScope;
  conditionEnv: ConditionEnv;
}

function buildEnv(
  template: ScenarioTemplate,
  equipment: EquipmentInstance,
  ctx: ScenarioExpandContext,
  templateParams: Record<string, Scalar>,
  perm?: { tag: string; blockedValue: Scalar },
): ExpandEnv {
  const registry = ctx.registry ?? defaultRegistry;
  const model = registry.get(equipment.model);
  const rctx: ResolverContext = {
    tags: ctx.tags,
    equipment: ctx.equipment,
    ...(ctx.registry !== undefined ? { registry: ctx.registry } : {}),
    bindings: ctx.bindings,
  };
  const b = ctx.bindings.equipment[equipment.id];
  const defaults = ctx.bindings.global.defaults;
  const vars = new Map<string, Scalar>();
  vars.set('eq', equipment.id);
  vars.set('model', equipment.model);
  vars.set('responseWindowMs', defaults.responseWindowMs);
  vars.set('toleranceMs', defaults.toleranceMs);
  vars.set('startTimeoutMs', defaults.startTimeout);
  vars.set('feedbackTimeoutMs', b?.feedbackTimeoutMs ?? 3000);
  const running = runningExprFor(equipment.id, rctx);
  if (running !== undefined) vars.set('runningExpr', running);
  const feedback = feedbackExprFor(equipment.id, rctx);
  if (feedback !== undefined) vars.set('feedbackExpr', feedback);
  const stopped =
    b?.stoppedExpr ??
    (model?.roles.some((r) => r.role === 'runCmd') === true
      ? `$${equipment.id}.runCmd == false`
      : undefined);
  if (stopped !== undefined) vars.set('stoppedExpr', stopped);
  if (b?.faultTag !== undefined) vars.set('faultTag', b.faultTag);
  for (const [role, tag] of Object.entries(equipment.signals ?? {})) {
    vars.set(`signal.${role}`, tag);
  }
  const equipmentParams: Record<string, unknown> = {
    ...((model?.defaultParams as Record<string, unknown> | undefined) ?? {}),
    ...(equipment.params ?? {}),
  };
  for (const [k, v] of Object.entries(equipmentParams)) {
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
      vars.set(`modelParam.${k}`, v);
    }
  }
  // Fallback tham số motor như generator cũ M.* (modelParams): model
  // không khai (vd motor_vfd không có stopDelayMs) vẫn expand được.
  for (const [k, v] of [
    ['startDelayMs', 500],
    ['stopDelayMs', 800],
    ['overloadResetMs', 1000],
  ] as const) {
    if (!vars.has(`modelParam.${k}`)) vars.set(`modelParam.${k}`, v);
  }
  const bindingsEq: Record<string, unknown> = { ...(b ?? {}) };
  for (const [k, v] of Object.entries(bindingsEq)) {
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
      vars.set(`binding.${k}`, v);
    }
  }
  for (const [k, v] of Object.entries(templateParams)) {
    vars.set(k, v);
    vars.set(`param.${k}`, v);
  }
  if (perm !== undefined) {
    vars.set('perm.tag', perm.tag);
    vars.set('perm.blockedValue', perm.blockedValue);
  }
  const scope: VarScope = {
    vars,
    templateId: template.id,
    rawOf: (role, eng) => {
      const tagName = equipment.signals?.[role];
      if (tagName === undefined) {
        throw new ExpandError(
          'VF-E003',
          `rawOf(${role}, …) trong template '${template.id}': ${equipment.id} không có signal role '${role}'`,
        );
      }
      const tag = ctx.tags.find((t) => t.name === tagName);
      const scaling = tag?.signal?.scaling;
      if (scaling === undefined) return eng;
      const raw =
        scaling.rawMin +
        ((eng - scaling.engMin) * (scaling.rawMax - scaling.rawMin)) /
          (scaling.engMax - scaling.engMin);
      return tag?.type === 'Real' || tag?.type === 'LReal' ? raw : Math.round(raw);
    },
  };
  return {
    template,
    ctx,
    rctx,
    equipment,
    templateParams,
    scope,
    conditionEnv: {
      scope,
      model: equipment.model,
      roles: new Set(model?.roles.map((r) => r.role) ?? []),
      faults: new Set(model?.faults.map((f) => f.id) ?? []),
      presets: new Set(Object.keys(model?.presets ?? {})),
      ...knownRegistryNames(registry),
      signals: equipment.signals ?? {},
      equipmentParams,
      templateParams,
      bindingsEq,
    },
  };
}

function actionToSteps(action: BindingsAction): GeneratedStep[] {
  if ('pulse' in action) return [{ pulse: { tag: action.pulse.tag, ms: action.pulse.ms } }];
  return [{ set: action.set }];
}

function expandAction(
  step: { action: string; equipment: string; permissive?: string | undefined },
  env: ExpandEnv,
): GeneratedStep[] {
  const eqId = String(resolveString(step.equipment, env.scope));
  const b = env.ctx.bindings.equipment[eqId];
  const startTimeout = env.ctx.bindings.global.defaults.startTimeout;
  const need = (action: BindingsAction | undefined, name: string): BindingsAction => {
    if (action === undefined) {
      throw new ExpandError(
        'VF-E007',
        `action ${step.action} cần binding '${name}' cho ${eqId} trong tests/bindings.yaml (template ${env.template.id})`,
      );
    }
    return action;
  };
  if (step.action === 'pressStartOnly') {
    need(b?.start, 'start');
    return pressStartSteps(eqId, env.rctx, false);
  }
  if (step.action === 'startEquipment' || step.action === 'pressStart') {
    need(b?.start, 'start');
    const chain = resolveStartChain(eqId, env.rctx);
    if (chain.unbound.length > 0) {
      throw new ExpandError(
        'VF-E007',
        `chuỗi khởi động của ${eqId} không xác định được — ${chain.unbound.join('; ')} (template ${env.template.id} cần start đủ tiền điều kiện)`,
      );
    }
    const steps: GeneratedStep[] = [];
    for (const id of chain.chain) steps.push(...startSteps(id, env.rctx, startTimeout, false));
    if (step.action === 'startEquipment') {
      steps.push(...startSteps(eqId, env.rctx, startTimeout, false));
    } else {
      steps.push(...pressStartSteps(eqId, env.rctx, false));
    }
    return steps;
  }
  if (step.action === 'stopEquipment') return actionToSteps(need(b?.stop, 'stop'));
  if (step.action === 'resetEquipment') return actionToSteps(need(b?.reset, 'reset'));
  throw new ExpandError(
    'VF-E007',
    `action '${step.action}' không expand được ở vị trí này (blockPermissive chỉ dùng trong setup)`,
  );
}

function expandExpect(item: ScenarioExpect, env: ExpandEnv): TestExpect[] {
  if ('if' in item) {
    return evalCondition(item.if, env.conditionEnv)
      ? item.expect.flatMap((e) => expandExpect(e, env))
      : [];
  }
  const scope = env.scope;
  const common = {
    ...(item.message !== undefined
      ? { message: String(resolveString(item.message, scope)) }
      : {}),
    ...(item.requirement !== undefined
      ? { requirement: item.requirement.map((r) => String(resolveString(r, scope))) }
      : {}),
  };
  if ('within' in item) {
    return [{
      ...common,
      within: resolveDuration(item.within, scope, 'expect.within'),
      assert: String(resolveString(item.assert, scope)),
      ...(item.notBefore !== undefined
        ? { notBefore: resolveDuration(item.notBefore, scope, 'expect.notBefore') }
        : {}),
    }];
  }
  if ('stableFor' in item) {
    return [{
      ...common,
      stableFor: {
        assert: String(resolveString(item.stableFor.assert, scope)),
        duration: resolveDuration(item.stableFor.duration, scope, 'expect.stableFor.duration'),
        ...(item.stableFor.within !== undefined
          ? { within: resolveDuration(item.stableFor.within, scope, 'expect.stableFor.within') }
          : {}),
      },
    }];
  }
  if ('never' in item) {
    return [{
      ...common,
      never: String(resolveString(item.never, scope)),
      ...(item.for !== undefined ? { for: resolveDuration(item.for, scope, 'expect.for') } : {}),
      ...(item.until !== undefined
        ? { until: String(resolveString(item.until, scope)) }
        : {}),
    }];
  }
  if ('ordered' in item) {
    return [{
      ...common,
      ordered: {
        events: item.ordered.events.map((e) => String(resolveString(e, scope))),
        within: resolveDuration(item.ordered.within, scope, 'expect.ordered.within'),
        ...(item.ordered.strict !== undefined ? { strict: item.ordered.strict } : {}),
      },
    }];
  }
  return [{ ...common, assert: String(resolveString(item.assert, scope)) }];
}

function expandSteps(steps: readonly ScenarioStep[], env: ExpandEnv): GeneratedStep[] {
  const out: GeneratedStep[] = [];
  for (const step of steps) {
    if ('if' in step) {
      if (evalCondition(step.if, env.conditionEnv)) out.push(...expandSteps(step.steps, env));
      continue;
    }
    if ('action' in step) {
      out.push(...expandAction(step, env));
      continue;
    }
    if ('expect' in step) {
      out.push({ expect: step.expect.flatMap((e) => expandExpect(e, env)) });
      continue;
    }
    if ('wait' in step) {
      if (typeof step.wait === 'number' || typeof step.wait === 'string') {
        out.push({ wait: resolveDuration(step.wait, env.scope, 'wait') });
      } else {
        out.push({
          wait: {
            until: String(resolveString(step.wait.until, env.scope)),
            timeout: resolveDuration(step.wait.timeout, env.scope, 'wait.timeout'),
            ...(step.wait.onTimeout !== undefined ? { onTimeout: step.wait.onTimeout } : {}),
          },
        });
      }
      continue;
    }
    if ('pulse' in step) {
      out.push({
        pulse: {
          tag: String(resolveString(step.pulse.tag, env.scope)),
          ms: resolveDuration(step.pulse.ms, env.scope, 'pulse.ms'),
          ...(step.pulse.value !== undefined ? { value: step.pulse.value } : {}),
        },
      });
      continue;
    }
    if ('inject' in step) {
      const inj = step.inject;
      out.push({
        inject: {
          equipment: String(resolveString(inj.equipment, env.scope)),
          ...(inj.fault !== undefined ? { fault: String(resolveString(inj.fault, env.scope)) } : {}),
          ...(inj.preset !== undefined
            ? { preset: String(resolveString(inj.preset, env.scope)) }
            : {}),
          ...(inj.signal !== undefined
            ? { signal: String(resolveString(inj.signal, env.scope)) }
            : {}),
          ...(inj.type !== undefined ? { type: String(resolveString(inj.type, env.scope)) } : {}),
          ...(inj.params !== undefined
            ? { params: resolveValue(inj.params, env.scope) as Record<string, unknown> }
            : {}),
          ...(inj.at !== undefined ? { at: resolveDuration(inj.at, env.scope, 'inject.at') } : {}),
          ...(inj.duration !== undefined
            ? { duration: resolveDuration(inj.duration, env.scope, 'inject.duration') }
            : {}),
        },
      });
      continue;
    }
    // set/force/unforce/clearFault/source/log: resolve placeholder đệ quy.
    out.push(resolveValue(step, env.scope) as TestStep);
  }
  return out;
}

/**
 * Setup expand: global.setup của bindings đứng trước, rồi setup template.
 * `blockPermissive` sửa setup theo loại tag permissive (kỷ luật B49 của
 * motor templates): tag tự do → set blockedValue trong setup; tag chuỗi
 * (thiết bị khác) → không set, tiền điều kiện đơn giản không start; tag tự
 * thân pullCord → inject pullCordTrip; tự thân khác → UNBOUND VF-E007.
 */
function expandSetup(steps: readonly ScenarioStep[], env: ExpandEnv): GeneratedStep[] {
  const setup: GeneratedStep[] = env.ctx.bindings.global.setup.map((s) =>
    bindingsStepToTestStep(s),
  );
  for (const step of steps) {
    if ('action' in step && step.action === 'blockPermissive') {
      const eqId = String(resolveString(step.equipment, env.scope));
      const permTagName =
        step.permissive !== undefined
          ? String(resolveString(step.permissive, env.scope))
          : env.scope.vars.get('perm.tag');
      if (typeof permTagName !== 'string') {
        throw new ExpandError(
          'VF-E007',
          `blockPermissive trong template '${env.template.id}' cần permissive (perPermissive hoặc trường permissive)`,
        );
      }
      const perm = env.ctx.bindings.equipment[eqId]?.permissives?.find(
        (p) => p.tag === permTagName,
      );
      if (perm === undefined) {
        throw new ExpandError(
          'VF-E007',
          `blockPermissive: ${eqId} không có permissive '${permTagName}' trong tests/bindings.yaml`,
        );
      }
      const permTag = env.ctx.tags.find((t) => t.name === perm.tag);
      const permEq = permTag?.equipment;
      if (permEq === undefined) {
        let replaced = false;
        for (let i = 0; i < setup.length; i += 1) {
          const s = setup[i] as GeneratedStep;
          if ('set' in s && perm.tag in s.set) {
            setup[i] = { set: { ...s.set, [perm.tag]: perm.blockedValue } };
            replaced = true;
          }
        }
        if (!replaced) setup.unshift({ set: { [perm.tag]: perm.blockedValue } });
      } else if (permEq === eqId) {
        const registry = env.ctx.registry ?? defaultRegistry;
        const model = registry.get(env.equipment.model);
        if (
          permTag?.role === 'pullCord' &&
          model?.faults.some((f) => f.id === 'pullCordTrip') === true
        ) {
          setup.unshift({ inject: { equipment: eqId, fault: 'pullCordTrip' } });
        } else {
          throw new ExpandError(
            'VF-E007',
            `blockPermissive: permissive tự thân ${perm.tag} (role ${permTag?.role ?? '?'}) không lái được về ${String(perm.blockedValue)} từ test — chưa có fault/source tương ứng`,
          );
        }
      }
      // permEq khác eqId: chuỗi — setup giữ nguyên, tiền điều kiện không start.
      continue;
    }
    setup.push(...expandSteps([step], env));
  }
  return setup;
}

function expandOneTest(
  env: ExpandEnv,
  variant: {
    suffix: string;
    title?: string | undefined;
    setup?: ScenarioStep[] | undefined;
    steps: ScenarioStep[];
    teardown?: ScenarioStep[] | undefined;
  },
  hash: string,
): GeneratedTest {
  const template = env.template;
  const suffix = String(resolveString(variant.suffix, env.scope));
  const id = template.generates === 'single' ? suffix : `${env.equipment.id}_${suffix}`;
  const titleRaw = variant.title ?? template.testTitle;
  const title =
    titleRaw !== undefined
      ? String(resolveString(titleRaw, env.scope))
      : `${template.title.vi} — ${env.equipment.id}`;
  const steps = expandSteps(variant.steps, env);
  // Kỳ vọng chung của template áp cho mọi variant (trước đây variant bỏ
  // qua im lặng template.expect).
  if (template.expect.length > 0) {
    steps.push({ expect: template.expect.flatMap((e) => expandExpect(e, env)) });
  }
  // Test không kỳ vọng nào (chỉ log/set/wait thường, hoặc điều kiện làm
  // rớt hết expect) PASS giả không bằng chứng — chặn VF-E008. Wait-until
  // tính là kiểm chứng (timeout TS-F001 khi điều kiện không tới).
  const checks = steps.reduce((n, s) => {
    if ('expect' in s) return n + s.expect.length;
    if ('wait' in s && typeof s.wait === 'object') return n + 1;
    return n;
  }, 0);
  if (checks === 0) {
    throw new ExpandError(
      'VF-E008',
      `test '${id}' expand từ template '${template.id}' cho ${env.equipment.id} không có kỳ vọng nào (expect/wait-until đều rỗng sau điều kiện) — không sinh test PASS giả; thêm expect hoặc sửa điều kiện`,
    );
  }
  const teardownSteps = variant.teardown ?? template.teardown;
  return {
    id,
    title,
    requirement: template.requirement.map((r) => String(resolveString(r, env.scope))),
    isolation: 'baseline',
    setup: expandSetup(variant.setup ?? template.setup, env),
    steps,
    teardown:
      teardownSteps.length > 0 ? expandSteps(teardownSteps, env) : [{ clearFault: 'all' }],
    generated: {
      source: 'scenario',
      template: template.id,
      version: template.version,
      hash,
      equipment: env.equipment.id,
      ...(Object.keys(env.templateParams).length > 0 ? { params: env.templateParams } : {}),
    },
  };
}

/**
 * Expand một template cho một thiết bị thành test DSL M3 + YAML, kiểm bằng
 * loader M3. Template unavailable → VF-W001 + 0 test (không sinh giả).
 */
export function expandScenarioTemplate(
  template: ScenarioTemplate,
  equipment: EquipmentInstance,
  ctx: ScenarioExpandContext,
): ScenarioExpandResult {
  const hash = scenarioTemplateHash(template);
  const diagnostics: Diagnostic[] = [];
  const unbound: ScenarioUnbound[] = [];
  if (template.unavailable !== undefined) {
    diagnostics.push(
      vfDiag(
        'VF-W001',
        `template '${template.id}' chưa khả dụng — mở ở ${template.unavailable.phase}: ${template.unavailable.reason.vi}`,
      ),
    );
    return { tests: [], yaml: '', unbound, diagnostics };
  }
  if (template.generates === 'perSequence') {
    unbound.push({
      template: template.id,
      reason: `template ${template.id} generates=perSequence: preview cần sequenceId (sequences/*.yaml), không expand theo thiết bị`,
      code: 'VF-E004',
    });
    return { tests: [], yaml: '', unbound, diagnostics };
  }
  const applicability = checkApplicability(template, equipment, ctx);
  if (!applicability.ok) {
    for (const reason of applicability.reasons) {
      unbound.push({ template: template.id, reason, code: 'VF-E004' });
    }
    return { tests: [], yaml: '', unbound, diagnostics };
  }
  let templateParams: Record<string, Scalar>;
  try {
    templateParams = resolveParams(template, ctx);
  } catch (err) {
    if (err instanceof ExpandError) {
      diagnostics.push(vfDiag(err.code, err.message));
      return { tests: [], yaml: '', unbound, diagnostics };
    }
    throw err;
  }

  const tests: GeneratedTest[] = [];
  const runVariant = (
    env: ExpandEnv,
    variant: Parameters<typeof expandOneTest>[1],
  ): void => {
    try {
      tests.push(expandOneTest(env, variant, hash));
    } catch (err) {
      if (err instanceof ExpandError) {
        if (err.code === 'VF-E007' || err.code === 'VF-E004') {
          unbound.push({ template: template.id, reason: err.message, code: err.code });
        } else {
          diagnostics.push(vfDiag(err.code, err.message));
        }
        return;
      }
      throw err;
    }
  };

  if (template.generates === 'perPermissive') {
    const permissives = ctx.bindings.equipment[equipment.id]?.permissives ?? [];
    if (permissives.length === 0) {
      unbound.push({
        template: template.id,
        reason: `template ${template.id} cần ít nhất một permissive cho ${equipment.id} trong tests/bindings.yaml — không có gì để kiểm`,
        code: 'VF-E004',
      });
    }
    for (const perm of permissives) {
      const env = buildEnv(template, equipment, ctx, templateParams, {
        tag: perm.tag,
        blockedValue: perm.blockedValue,
      });
      for (const variant of template.variants ?? []) runVariant(env, variant);
    }
  } else {
    const env = buildEnv(template, equipment, ctx, templateParams);
    if (template.variants !== undefined) {
      for (const variant of template.variants) runVariant(env, variant);
    } else {
      runVariant(env, {
        suffix: template.testIdSuffix ?? (template.id.split('.').pop() as string),
        steps: template.steps,
      });
    }
  }

  tests.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let yaml = '';
  if (tests.length > 0) {
    const defaults = ctx.bindings.global.defaults;
    const file: GeneratedTestFile = {
      suite: `scenario-${equipment.id}`,
      description: `Expanded from ${template.id} v${String(template.version)} for ${equipment.id}`,
      config: {
        defaults: {
          responseWindowMs: defaults.responseWindowMs,
          toleranceMs: defaults.toleranceMs,
          maxSimTimeMs: 600000,
          maxWallTimeMs: 60000,
        },
      },
      tests,
    };
    yaml = serializeGeneratedTestFile(
      file,
      `${template.id}@${String(template.version)}#${hash.slice(0, 12)}`,
      'vcs verify preview',
    );
    const loaded = loadTestFile(yaml, `scenario-${equipment.id}.test.yaml`, {
      stepMs: ctx.stepMs ?? 10,
    });
    const errors = loaded.diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      diagnostics.push(
        vfDiag(
          'VF-E008',
          `test expand từ '${template.id}' cho ${equipment.id} không qua loader DSL M3: ${errors.map((d) => `${d.code}: ${d.message}`).join('; ')}`,
        ),
      );
      diagnostics.push(...loaded.diagnostics);
      // YAML không nạp được thì không trả test/yaml như thể dùng được.
      return { tests: [], yaml: '', unbound, diagnostics };
    }
  }
  return { tests, yaml, unbound, diagnostics };
}
