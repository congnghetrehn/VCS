// Runtime HMI thuần (M4 §11.3–§11.6, P4.8).
// Đánh giá biểu thức đã biên dịch (P4.7) trên giá trị tag hiện tại và áp
// động tác cho symbol SVG (data-show/data-fill-state/data-level/data-rotate).
// Thuần, không I/O, không thời gian thật: `nowMs` do caller tiêm vào
// (web dùng Date.now() lúc render; test truyền số cố định nên tất định).

import type { Diagnostic, TagValue } from '@vcs/schemas';
import {
  compileScreenBindings,
  compileSymbolStates,
  resolveSymbolState,
  type CompiledExpr,
  type CompiledScreen,
  type CompiledSymbolState,
  type ExprRef,
  type ExprResolver,
  type HmiEquipmentMap,
} from './compile.js';
import { parseSvgFragment, type SvgNode } from './sanitize.js';
import { resolveScreenInputs } from './autobind.js';
import type { HmiColor, HmiScreen, HmiSymbol, HmiWidget } from './schemas.js';

/** Giá trị mặc định theo kiểu khi tag chưa có giá trị (runtime coi là "không xác định"). */
export function defaultTagValue(type: 'bool' | 'number' | 'string'): TagValue {
  return type === 'bool' ? false : type === 'number' ? 0 : '';
}

/** Mô hình runtime của một màn hình: màn hình + binding đã biên dịch + trạng thái symbol. */
export interface RuntimeModel {
  screen: HmiScreen;
  compiled: CompiledScreen;
  /** Trạng thái symbol đã biên dịch theo symbol id (chỉ symbol dùng trong màn hình). */
  symbolStates: Readonly<Record<string, readonly CompiledSymbolState[]>>;
  /** Symbol theo id (chuẩn + dự án, đã resolve). */
  symbols: Readonly<Record<string, HmiSymbol>>;
  /**
   * Tên tag cần subscribe (đã giải `$EQ.role` → tên tag thật, khử trùng,
   * theo thứ tự xuất hiện) — web gửi qua `tags.subscribe` khi mở màn hình.
   */
  tagNames: readonly string[];
  /**
   * Tên tag cho từng ref của từng biểu thức đã biên dịch (khóa theo chính
   * đối tượng CompiledExpr) — đánh giá theo slot index, không tra display
   * name mỗi khung hình.
   */
  exprRefTags: ReadonlyMap<CompiledExpr, readonly (string | undefined)[]>;
}

/**
 * Tên tag thật của một ref: tag trực tiếp giữ nguyên; `$EQ.role` giải qua
 * `resolver.resolveRoleTag` (ref chỉ mang tên hiển thị — xem
 * `ExprResolver.resolveRoleTag` trong @vcs/expr); `@EQ.obs` không có tag
 * (bị cấm ở tập con HMI, không bao giờ tới runtime) → undefined.
 */
export function refTagName(ref: ExprRef, resolver: ExprResolver): string | undefined {
  if (ref.name.startsWith('$')) {
    const dot = ref.name.indexOf('.', 1);
    if (dot <= 1) return undefined;
    return resolver.resolveRoleTag(ref.name.slice(1, dot), ref.name.slice(dot + 1));
  }
  // @ALM:<id>.<field>: giá trị cấp theo chính tên ref từ snapshot alarm.
  if (ref.route === 'alarm') return ref.name;
  if (ref.name.startsWith('@')) return undefined;
  return ref.name;
}

export type BuildRuntimeModelResult =
  | { ok: true; model: RuntimeModel }
  | { ok: false; diagnostics: Diagnostic[] };

/**
 * Biên dịch một màn hình thành mô hình runtime (§11.3: biên dịch một lần
 * khi nạp màn hình). Áp autobind (§11.5) trước khi biên dịch khi có
 * `equipment`: widget symbol gắn equipment mà inputs rỗng vẫn nhận input
 * từ role (vd motor M01: run ← $M01.runFb, fault ← not $M01.overloadOk);
 * input tường minh thắng autobind. Trả lỗi HMI-* khi binding/state lỗi.
 */
export function buildRuntimeModel(
  screen: HmiScreen,
  resolver: ExprResolver,
  symbols: Readonly<Record<string, HmiSymbol>>,
  equipment: HmiEquipmentMap = {},
): BuildRuntimeModelResult {
  const resolved = resolveScreenInputs(screen, equipment);
  const compiled = compileScreenBindings(resolved, resolver, symbols);
  if (!compiled.ok) return { ok: false, diagnostics: compiled.diagnostics };
  const exprRefTags = new Map<CompiledExpr, readonly (string | undefined)[]>();
  const tagNames: string[] = [];
  const seenTags = new Set<string>();
  for (const binding of compiled.compiled.widgets) {
    for (const expr of Object.values(binding.exprs)) {
      const names = expr.refs.map((ref) => refTagName(ref, resolver));
      exprRefTags.set(expr, names);
      for (const name of names) {
        if (name !== undefined && !seenTags.has(name)) {
          seenTags.add(name);
          tagNames.push(name);
        }
      }
    }
  }
  // Tag trực tiếp (button.tag / numeric.tag) cũng cần subscribe.
  for (const ref of compiled.compiled.refs) {
    const name = refTagName(ref, resolver);
    if (name !== undefined && !seenTags.has(name)) {
      seenTags.add(name);
      tagNames.push(name);
    }
  }
  const symbolStates: Record<string, readonly CompiledSymbolState[]> = {};
  const used = new Set<string>();
  const collect = (widgets: readonly HmiWidget[]): void => {
    for (const w of widgets) {
      if (w.type === 'group') collect(w.children);
      else if (w.type === 'symbol') used.add(w.symbol);
    }
  };
  collect(resolved.widgets);
  for (const id of used) {
    const symbol = symbols[id];
    if (symbol === undefined) continue; // validateScreen đã báo HMI-E003
    const states = compileSymbolStates(symbol);
    if (!states.ok) return { ok: false, diagnostics: states.diagnostics };
    symbolStates[id] = states.states;
  }
  return { ok: true, model: { screen: resolved, compiled: compiled.compiled, symbolStates, symbols, tagNames, exprRefTags } };
}

/** Trạng thái runtime của một widget sau khi đánh giá. */
export interface WidgetRuntimeState {
  widgetId: string;
  /** false khi biểu thức `visible` = false (widget ẩn, không render). */
  visible: boolean;
  /** Giá trị các trường biểu thức đã đánh giá (thiếu = lỗi đánh giá). */
  values: Readonly<Record<string, TagValue>>;
  /** true khi có biểu thức lỗi/thiếu giá trị → widget hiện trạng thái "không xác định" (?). */
  unknown: boolean;
  /** Trạng thái symbol đã chọn (chỉ widget symbol). */
  symbolState?: string | undefined;
  /** Giá trị input symbol đã đánh giá (chỉ widget symbol). */
  symbolInputs?: Readonly<Record<string, TagValue>> | undefined;
}

function isTruthy(value: TagValue): boolean {
  return value === true || (typeof value === 'number' && value !== 0) || (typeof value === 'string' && value !== '');
}

/**
 * Đánh giá toàn màn hình trên giá trị tag hiện tại.
 * `valuesByName`: giá trị theo TÊN TAG THẬT (vd `START_PB`; ref
 * `$M01.runFb` đã được giải thành tag ở `model.exprRefTags` lúc build).
 * `present`: tập tên tag đã có giá trị (thiếu → dùng mặc định theo kiểu +
 * đánh dấu unknown). Ref index trong từng expr là cục bộ theo expr nên
 * runtime tra theo tên tag đã giải, không theo index toàn màn hình.
 * `nowMs`: thời gian wall (ms) cho data-rotate; truyền 0 trong test.
 */
export function evaluateScreen(
  model: RuntimeModel,
  valuesByName: Readonly<Record<string, TagValue>>,
  present: ReadonlySet<string>,
  nowMs: number,
): { widgets: WidgetRuntimeState[]; nowMs: number } {
  const byId = new Map(model.compiled.widgets.map((b) => [b.widgetId, b]));
  const out: WidgetRuntimeState[] = [];
  const walk = (widgets: readonly HmiWidget[]): void => {
    for (const widget of widgets) {
      const binding = byId.get(widget.id);
      const state: WidgetRuntimeState = { widgetId: widget.id, visible: true, values: {}, unknown: false };
      if (binding !== undefined) {
        const evaluated: Record<string, TagValue> = {};
        let unknown = false;
        for (const [field, compiled] of Object.entries(binding.exprs)) {
          const refTags = model.exprRefTags.get(compiled) ?? compiled.refs.map((r) => r.name);
          const refsMissing = refTags.some((name) => name === undefined || !present.has(name));
          const values = compiled.refs.map((r, i) => {
            const tagName = refTags[i];
            const v = tagName === undefined ? undefined : valuesByName[tagName];
            return v !== undefined
              ? v
              : defaultTagValue(r.type === 'bool' ? 'bool' : r.type === 'number' ? 'number' : 'string');
          });
          try {
            evaluated[field] = compiled.evaluate({ nowMs: 0, values });
            if (refsMissing) unknown = true;
          } catch {
            unknown = true;
          }
        }
        state.values = evaluated;
        state.unknown = unknown;
        if (widget.type === 'symbol') {
          const symbol = model.symbols[widget.symbol];
          const states = model.symbolStates[widget.symbol];
          if (symbol !== undefined && states !== undefined) {
            const inputs: Record<string, TagValue> = {};
            for (const input of symbol.inputs) {
              const v = evaluated[`inputs.${input.name}`];
              inputs[input.name] = v !== undefined ? v : input.default;
            }
            state.symbolInputs = inputs;
            state.symbolState = resolveSymbolState(states, inputs);
          }
        }
        const visible = evaluated['visible'];
        if (visible !== undefined) state.visible = isTruthy(visible);
      }
      out.push(state);
      if (widget.type === 'group') walk(widget.children);
    }
  };
  walk(model.screen.widgets);
  return { widgets: out, nowMs };
}

/** Màu token → biến CSS (§11.2: token ánh xạ biến CSS theo theme/standard); hex giữ nguyên. */
export function tokenColorVar(color: HmiColor): string {
  if (color.startsWith('token:')) return `var(--hmi-${color.slice('token:'.length)})`;
  return color;
}

function attrValue(node: SvgNode, name: string): string | undefined {
  return node.attrs.find((a) => a.name === name)?.value;
}

function setAttr(node: SvgNode, name: string, value: string): SvgNode {
  const attrs = node.attrs.filter((a) => a.name !== name);
  attrs.push({ name, value });
  return { ...node, attrs };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Góc quay của data-rotate: tốc độ tỉ lệ input (input 100 → 1 vòng/s), tâm = tâm symbol. */
export function rotateAngleDeg(inputValue: number, nowMs: number): number {
  if (!Number.isFinite(inputValue) || inputValue === 0) return 0;
  return (((nowMs * inputValue * 3.6) / 1000) % 360 + 360) % 360;
}

export interface SymbolDynamicsOptions {
  state: string;
  inputs: Readonly<Record<string, TagValue>>;
  nowMs: number;
  /** Tâm quay của symbol (mặc định tâm khung 48×48). */
  centerX: number;
  centerY: number;
}

/**
 * Áp động tác trạng thái lên cây SVG của symbol (OQ-417 điểm 5–6):
 * - `data-show="a|b"`: chỉ hiện ở các trạng thái liệt kê.
 * - `data-fill-state='{"running":"token:run",...}'`: màu theo trạng thái (áp cho cả `<g>` → mọi hình con).
 * - `data-level="<input>"` (+ min/max): rect co chiều cao từ đáy theo input (kẹp [min,max], mặc định 0/100).
 * - `data-rotate="<input>"`: `<g>` quay với tốc độ tỉ lệ input (góc = f(nowMs, input)).
 * - `data-blink-state="<state>"`: thêm class `hmi-blink` khi đúng trạng thái.
 * Không sửa cây gốc (trả cây mới); input thiếu/không phải số → level 0 / không quay.
 */
export function applySymbolDynamics(
  nodes: readonly (SvgNode | string)[],
  opts: SymbolDynamicsOptions,
): (SvgNode | string)[] {
  const out: (SvgNode | string)[] = [];
  for (const node of nodes) {
    if (typeof node === 'string') {
      out.push(node);
      continue;
    }
    const show = attrValue(node, 'data-show');
    if (show !== undefined && !show.split('|').includes(opts.state)) continue;
    let next: SvgNode = { ...node, attrs: [...node.attrs], children: applySymbolDynamics(node.children, opts) };
    const fillState = attrValue(node, 'data-fill-state');
    if (fillState !== undefined) {
      try {
        const map = JSON.parse(fillState) as Record<string, string>;
        const fill = map[opts.state];
        if (typeof fill === 'string') {
          // Áp cho chính node; nếu là <g>, con cháu không có fill riêng sẽ
          // kế thừa qua CSS (fill là thuộc tính kế thừa trong SVG).
          next = setAttr(next, 'fill', fill);
        }
      } catch {
        // JSON sai đã bị validate chặn (HMI-E005); runtime bỏ qua lặng.
      }
    }
    const blinkState = attrValue(node, 'data-blink-state');
    if (blinkState !== undefined && blinkState.split('|').includes(opts.state)) {
      const cls = attrValue(next, 'class');
      next = setAttr(next, 'class', cls === undefined ? 'hmi-blink' : `${cls} hmi-blink`);
    }
    const levelInput = attrValue(node, 'data-level');
    if (levelInput !== undefined && node.name === 'rect') {
      const raw = opts.inputs[levelInput];
      const min = Number(attrValue(node, 'data-level-min') ?? 0);
      const max = Number(attrValue(node, 'data-level-max') ?? 100);
      const lo = Number.isFinite(min) ? min : 0;
      const hi = Number.isFinite(max) && max > lo ? max : lo + 100;
      const value = typeof raw === 'number' ? raw : 0;
      const frac = clamp01((value - lo) / (hi - lo));
      const y = Number(attrValue(node, 'y') ?? 0);
      const h = Number(attrValue(node, 'height') ?? 0);
      const newH = h * frac;
      next = setAttr(setAttr(next, 'height', String(newH)), 'y', String(y + (h - newH)));
    }
    const rotateInput = attrValue(node, 'data-rotate');
    if (rotateInput !== undefined && node.name === 'g') {
      const raw = opts.inputs[rotateInput];
      const angle = rotateAngleDeg(typeof raw === 'number' ? raw : 0, opts.nowMs);
      if (angle !== 0) {
        const prev = attrValue(next, 'transform');
        const rot = `rotate(${String(angle)} ${String(opts.centerX)} ${String(opts.centerY)})`;
        next = setAttr(next, 'transform', prev === undefined ? rot : `${rot} ${prev}`);
      }
    }
    out.push(next);
  }
  return out;
}

/** Parse SVG symbol đã sanitize thành cây node (dùng cho runtime render). */
export function parseSymbolSvgNodes(svg: string): (SvgNode | string)[] | undefined {
  const parsed = parseSvgFragment(svg);
  return parsed.ok ? [...parsed.nodes] : undefined;
}
