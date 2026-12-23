// Biên dịch biểu thức HMI (M4 §11.3): tập con của M3 §5.1.
// - Không `@EQ.obs`, không hàm lịch sử prev/rose/fell/changed/since → HMI-E004.
// - Mọi lỗi của `@vcs/expr` (TS-*) được map sang HMI-E004, giữ message/vị trí/
//   hint (tier B, docs/open-questions.md/OQ-417 điểm 1).
// - Ngữ cảnh bool chấp nhận bool|number (số ≠ 0 coi true); ngữ cảnh số yêu cầu
//   number; textExpr/input string chấp nhận mọi kiểu (tier B, OQ-417 điểm 2).
// - Lỗi khi đánh giá ở resolveSymbolState được coi "không khớp" và rơi về
//   trạng thái cuối — không bao giờ ném (spec §11.3: widget hiện trạng thái
//   "unknown", không sập màn hình; runtime P4.8 hiện "unknown"). Lưu ý:
//   `@vcs/expr` chia 0 trả 0 (không ném), nên `when` chia 0 chỉ đơn giản
//   là không khớp; try/catch là lưới an toàn cho lỗi đánh giá khác.

import {
  compileAst,
  createMapResolver,
  parseExpr,
  routeOfArea,
  type CompiledExpr,
  type ExprNode,
  type ExprRef,
  type ExprResolver,
  type ExprType,
  type MapResolverData,
} from '@vcs/expr';
import { diag, type DataType, type Diagnostic, type MemArea, type Scaling, type TagValue } from '@vcs/schemas';
import type { HmiScreen, HmiSymbol, HmiWidget } from './schemas.js';

/** Re-export kiểu expr dùng ở runtime (runtime import từ './compile.js'). */
export type { CompiledExpr, ExprRef, ExprResolver } from '@vcs/expr';

/** Thông tin tag cho HMI: kiểu + vùng + scaling (cho hàm eng) + quyền ghi. */
export interface HmiTagInfo {
  type: ExprType;
  area?: MemArea;
  scaling?: Scaling;
  writable?: boolean;
}

/** Map DataType (schemas) → kiểu expr HMI (Bool → bool, String → string, còn lại → number). */
export function hmiTagTypeOf(dataType: DataType): ExprType {
  if (dataType === 'Bool') return 'bool';
  if (dataType === 'String') return 'string';
  return 'number';
}

/** `equipment` dạng đã có ở `GET /api/v1/project`: id → role → tên tag. */
export type HmiEquipmentMap = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** Dữ liệu resolver HMI từ tags + equipment (không @EQ.obs). */
export function buildHmiResolverData(
  tags: Readonly<Record<string, HmiTagInfo>>,
  equipment: HmiEquipmentMap,
  alarms?: readonly string[],
): MapResolverData {
  const resolvedTags: Record<string, { type: ExprType; area: MemArea; scaling?: Scaling }> = {};
  for (const [name, info] of Object.entries(tags)) {
    resolvedTags[name] = {
      type: info.type,
      area: info.area ?? 'I',
      ...(info.scaling !== undefined ? { scaling: info.scaling } : {}),
    };
  }
  const roles: Record<string, string> = {};
  for (const [equip, roleMap] of Object.entries(equipment)) {
    for (const [role, tagName] of Object.entries(roleMap)) roles[`${equip}.${role}`] = tagName;
  }
  return { tags: resolvedTags, roles, obs: {}, ...(alarms !== undefined ? { alarms } : {}) };
}

/** Resolver HMI: tag + $EQ.role, không @EQ.obs. */
export function createHmiResolver(
  tags: Readonly<Record<string, HmiTagInfo>>,
  equipment: HmiEquipmentMap,
  alarms?: readonly string[],
): ExprResolver {
  return createMapResolver(buildHmiResolverData(tags, equipment, alarms));
}

const HISTORY_FNS: ReadonlySet<string> = new Set(['prev', 'rose', 'fell', 'changed', 'since']);

function hmiE004(
  message: string,
  file: string | undefined,
  line: number | undefined,
  col: number | undefined,
  hint?: string,
): Diagnostic {
  // exactOptionalPropertyTypes: chỉ đưa vào loc những trường có giá trị.
  const loc: { file?: string; line?: number; col?: number } = {};
  if (file !== undefined) loc.file = file;
  if (line !== undefined) loc.line = line;
  if (col !== undefined) loc.col = col;
  // P4.8 (F1): giữ hint gốc của @vcs/expr khi có (nối thêm trỏ §11.3);
  // không có hint gốc thì dùng hint cố định trỏ §11.3.
  return diag(
    'HMI-E004',
    'error',
    message,
    loc,
    hint ??
      'Sửa biểu thức theo docs/specs/M4-comms-and-hmi-spec.md/§11.3 (tập con: không @EQ.obs, không prev/rose/fell/changed/since).',
  );
}

function mapExprDiagnostics(diagnostics: readonly Diagnostic[], label: string | undefined): Diagnostic[] {
  return diagnostics.map((d) =>
    hmiE004(
      label === undefined ? d.message : `${label}: ${d.message}`,
      d.file,
      d.line,
      d.col,
      // P4.8 (F1): giữ hint gốc của lỗi expr (vd TS-E005) thay vì bỏ đi.
      d.hint === undefined
        ? undefined
        : `${d.hint} Xem thêm docs/specs/M4-comms-and-hmi-spec.md/§11.3.`,
    ),
  );
}

/** Kiểm tập con HMI trên AST: cấm @EQ.obs + hàm lịch sử. */
function checkHmiSubset(node: ExprNode, file: string | undefined, label: string | undefined, diagnostics: Diagnostic[]): void {
  const at = (message: string, pos: { line: number; col: number }): void => {
    diagnostics.push(hmiE004(label === undefined ? message : `${label}: ${message}`, file, pos.line, pos.col));
  };
  switch (node.kind) {
    case 'obs':
      at(`biểu thức HMI không hỗ trợ @${node.equip}.${node.obs} (@EQ.obs chỉ dùng trong test M3)`, node.pos);
      break;
    case 'call':
      if (HISTORY_FNS.has(node.name)) {
        at(`biểu thức HMI không hỗ trợ hàm lịch sử '${node.name}' (cần trạng thái theo bước)`, node.pos);
      }
      for (const arg of node.args) checkHmiSubset(arg, file, label, diagnostics);
      break;
    case 'unary':
      checkHmiSubset(node.arg, file, label, diagnostics);
      break;
    case 'binary':
      checkHmiSubset(node.left, file, label, diagnostics);
      checkHmiSubset(node.right, file, label, diagnostics);
      break;
    default:
      break;
  }
}

export type CompileHmiExprResult = { ok: true; compiled: CompiledExpr } | { ok: false; diagnostics: Diagnostic[] };

/**
 * Biên dịch một biểu thức HMI: parse → kiểm tập con → compileAst.
 * `label` (vd `widget 'w1'.visible`) được tiền tố vào message để định vị lỗi.
 */
export function compileHmiExpr(
  source: string,
  resolver: ExprResolver,
  opts: { file?: string; label?: string } = {},
): CompileHmiExprResult {
  const parsed = parseExpr(source, opts.file);
  if (!parsed.ok) return { ok: false, diagnostics: mapExprDiagnostics(parsed.diagnostics, opts.label) };
  const subset: Diagnostic[] = [];
  checkHmiSubset(parsed.ast, opts.file, opts.label, subset);
  if (subset.length > 0) return { ok: false, diagnostics: subset };
  const compiled = compileAst(parsed.ast, resolver, opts.file);
  if (!compiled.ok) return { ok: false, diagnostics: mapExprDiagnostics(compiled.diagnostics, opts.label) };
  return { ok: true, compiled: compiled.compiled };
}

export type HmiExprContext = 'bool' | 'number' | 'any';

/**
 * Kiểm kiểu kết quả của biểu thức đã biên dịch theo ngữ cảnh dùng.
 * Trả diagnostic HMI-E004 khi sai, undefined khi đúng.
 */
export function checkHmiExprContext(
  compiled: CompiledExpr,
  context: HmiExprContext,
  label: string,
  source: string,
): Diagnostic | undefined {
  if (context === 'any') return undefined;
  if (context === 'bool' && compiled.type === 'string') {
    return hmiE004(`biểu thức ${label} '${source}' cho kiểu string, cần bool (số ≠ 0 được coi true)`, undefined, undefined, undefined);
  }
  if (context === 'number' && compiled.type !== 'number') {
    return hmiE004(`biểu thức ${label} '${source}' cho kiểu ${compiled.type}, cần number`, undefined, undefined, undefined);
  }
  return undefined;
}

/** Một biểu thức của widget, kèm trường nguồn (vd `visible`, `inputs.run`). */
interface WidgetExprField {
  field: string;
  source: string;
  context: HmiExprContext;
}

/** Các trường biểu thức của một widget, theo loại (§11.2–§11.3). */
function widgetExprFields(widget: HmiWidget, symbols: Readonly<Record<string, HmiSymbol>>): { fields: WidgetExprField[]; diagnostics: Diagnostic[] } {
  const fields: WidgetExprField[] = [];
  const diagnostics: Diagnostic[] = [];
  if (widget.visible !== undefined) fields.push({ field: 'visible', source: widget.visible, context: 'bool' });
  switch (widget.type) {
    case 'rect':
    case 'ellipse':
      for (const [i, rule] of (widget.fillRules ?? []).entries()) {
        fields.push({ field: `fillRules[${String(i)}].when`, source: rule.when, context: 'bool' });
      }
      break;
    case 'line':
    case 'polyline':
      for (const [i, rule] of (widget.strokeRules ?? []).entries()) {
        fields.push({ field: `strokeRules[${String(i)}].when`, source: rule.when, context: 'bool' });
      }
      break;
    case 'text':
      if (widget.textExpr !== undefined) fields.push({ field: 'textExpr', source: widget.textExpr, context: 'any' });
      break;
    case 'lamp':
      fields.push({ field: 'on', source: widget.on, context: 'bool' });
      if (widget.blinkWhen !== undefined) fields.push({ field: 'blinkWhen', source: widget.blinkWhen, context: 'bool' });
      break;
    case 'button':
      if (widget.enabled !== undefined) fields.push({ field: 'enabled', source: widget.enabled, context: 'bool' });
      if (widget.activeWhen !== undefined) fields.push({ field: 'activeWhen', source: widget.activeWhen, context: 'bool' });
      break;
    case 'numeric':
      fields.push({ field: 'value', source: widget.value, context: 'number' });
      break;
    case 'bar':
      fields.push({ field: 'value', source: widget.value, context: 'number' });
      break;
    case 'symbol': {
      const symbol = symbols[widget.symbol];
      if (symbol === undefined) {
        diagnostics.push(
          diag(
            'HMI-E003',
            'error',
            `widget '${widget.id}': symbol '${widget.symbol}' không tồn tại`,
            undefined,
            'Kiểm tra tên symbol trong thư viện chuẩn (Phụ lục B) hoặc hmi/symbols/*.json của dự án.',
          ),
        );
        break;
      }
      const inputTypes = new Map(symbol.inputs.map((input) => [input.name, input.type] as const));
      for (const [name, source] of Object.entries(widget.inputs)) {
        const inputType = inputTypes.get(name);
        if (inputType === undefined) {
          diagnostics.push(
            hmiE004(`widget '${widget.id}': input '${name}' không tồn tại trong symbol '${widget.symbol}'`, undefined, undefined, undefined),
          );
          continue;
        }
        fields.push({
          field: `inputs.${name}`,
          source,
          context: inputType === 'bool' ? 'bool' : inputType === 'number' ? 'number' : 'any',
        });
      }
      break;
    }
    case 'trend':
      // Pen expr chỉ live (P6.4.4): compile như biểu thức HMI, ngữ
      // cảnh any vì bool (0/1) và number đều vẽ được; string hiện
      // unknown ở runtime, không bịa đường cong.
      for (const [i, pen] of widget.pens.entries()) {
        if (pen.expr !== undefined) {
          fields.push({ field: `pens[${String(i)}].expr`, source: pen.expr, context: 'any' });
        }
      }
      break;
    case 'group':
      break;
  }
  return { fields, diagnostics };
}

export interface CompiledWidgetBinding {
  widgetId: string;
  /** Đường dẫn JSON tới widget (vd `widgets[0].children[1]`). */
  path: string;
  /** Biểu thức đã biên dịch, khóa theo tên trường. */
  exprs: Record<string, CompiledExpr>;
}

export interface CompiledScreen {
  widgets: CompiledWidgetBinding[];
  /** Hợp các refs của toàn màn hình (theo tên hiển thị) — dùng để subscribe. */
  refs: ExprRef[];
}

export type CompileScreenResult = { ok: true; compiled: CompiledScreen } | { ok: false; diagnostics: Diagnostic[] };

function collectScreenBindings(
  widgets: readonly HmiWidget[],
  pathPrefix: string,
  resolver: ExprResolver,
  symbols: Readonly<Record<string, HmiSymbol>>,
  bindings: CompiledWidgetBinding[],
  refMap: Map<string, ExprRef>,
  diagnostics: Diagnostic[],
): void {
  for (const [index, widget] of widgets.entries()) {
    const path = `${pathPrefix}[${String(index)}]`;
    const exprs: Record<string, CompiledExpr> = {};
    const { fields, diagnostics: fieldDiagnostics } = widgetExprFields(widget, symbols);
    diagnostics.push(...fieldDiagnostics);
    for (const field of fields) {
      const label = `widget '${widget.id}'.${field.field}`;
      const result = compileHmiExpr(field.source, resolver, { label });
      if (!result.ok) {
        diagnostics.push(...result.diagnostics);
        continue;
      }
      const contextError = checkHmiExprContext(result.compiled, field.context, label, field.source);
      if (contextError !== undefined) {
        diagnostics.push(contextError);
        continue;
      }
      exprs[field.field] = result.compiled;
      for (const ref of result.compiled.refs) {
        const key = `${ref.route}:${ref.name}`;
        if (!refMap.has(key)) refMap.set(key, { ...ref, index: refMap.size });
      }
    }
    // Tag trực tiếp (button.tag / numeric.tag / pen trend) cũng cần subscribe.
    const directTags: string[] = [];
    if ((widget.type === 'button' || widget.type === 'numeric') && widget.tag !== undefined) {
      directTags.push(widget.tag);
    }
    if (widget.type === 'trend') {
      for (const pen of widget.pens) if (pen.tag !== undefined) directTags.push(pen.tag);
    }
    for (const tag of directTags) {
      const info = resolver.resolveTag(tag);
      if (info !== undefined) {
        const key = `${routeOfArea(info.area)}:${tag}`;
        if (!refMap.has(key)) {
          refMap.set(key, {
            index: refMap.size,
            name: tag,
            type: info.type,
            route: routeOfArea(info.area),
            ...(info.scaling !== undefined ? { scaling: info.scaling } : {}),
          });
        }
      }
    }
    bindings.push({ widgetId: widget.id, path, exprs });
    if (widget.type === 'group') collectScreenBindings(widget.children, `${path}.children`, resolver, symbols, bindings, refMap, diagnostics);
  }
}

/**
 * Biên dịch toàn bộ biểu thức của một màn hình (§11.3: biên dịch một lần
 * khi nạp màn hình). Thu thập MỌI lỗi thay vì dừng ở lỗi đầu tiên.
 */
export function compileScreenBindings(
  screen: HmiScreen,
  resolver: ExprResolver,
  symbols: Readonly<Record<string, HmiSymbol>>,
): CompileScreenResult {
  const bindings: CompiledWidgetBinding[] = [];
  const refMap = new Map<string, ExprRef>();
  const diagnostics: Diagnostic[] = [];
  collectScreenBindings(screen.widgets, 'widgets', resolver, symbols, bindings, refMap, diagnostics);
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, compiled: { widgets: bindings, refs: [...refMap.values()] } };
}

/** Trạng thái symbol đã biên dịch (khi trên inputs). */
export interface CompiledSymbolState {
  name: string;
  compiled: CompiledExpr;
}

export type CompileSymbolResult = { ok: true; states: CompiledSymbolState[] } | { ok: false; diagnostics: Diagnostic[] };

/**
 * Biên dịch các `when` của symbol trên chính inputs của nó (input đóng vai
 * trò tag). Dùng khi nạp symbol; `resolveSymbolState` chỉ đánh giá.
 */
export function compileSymbolStates(symbol: HmiSymbol): CompileSymbolResult {
  const tags: Record<string, HmiTagInfo> = {};
  for (const input of symbol.inputs) tags[input.name] = { type: input.type, area: 'I' };
  const resolver = createHmiResolver(tags, {});
  const states: CompiledSymbolState[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const [index, state] of symbol.states.entries()) {
    const label = `symbol '${symbol.id}'.states[${String(index)}].when`;
    const result = compileHmiExpr(state.when, resolver, { label });
    if (!result.ok) {
      diagnostics.push(...result.diagnostics);
      continue;
    }
    const contextError = checkHmiExprContext(result.compiled, 'bool', label, state.when);
    if (contextError !== undefined) {
      diagnostics.push(contextError);
      continue;
    }
    states.push({ name: state.name, compiled: result.compiled });
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, states };
}

function lookupInputValue(ref: ExprRef, inputValues: Readonly<Record<string, TagValue>>): TagValue {
  const value = inputValues[ref.name];
  if (value !== undefined) return value;
  // Input thiếu → giá trị 0 theo kiểu (caller nên gộp default trước; đây là
  // lưới an toàn để không bao giờ ném).
  if (ref.type === 'bool') return false;
  if (ref.type === 'number') return 0;
  return '';
}

/**
 * Chọn trạng thái của symbol: ưu tiên trên→dưới, trạng thái đầu tiên có
 * `when` đúng; không trạng thái nào khớp → trạng thái cuối danh sách
 * (tier B, OQ-417 điểm 3). Lỗi khi đánh giá được coi "không khớp" và rơi
 * xuống trạng thái kế — không bao giờ ném (lưới an toàn; `@vcs/expr` chia 0
 * trả 0 nên `when` chia 0 chỉ đơn giản là không khớp).
 */
export function resolveSymbolState(states: readonly CompiledSymbolState[], inputValues: Readonly<Record<string, TagValue>>): string {
  const fallback = states[states.length - 1]?.name ?? '';
  for (const state of states) {
    let result: TagValue;
    try {
      const values = state.compiled.refs.map((ref) => lookupInputValue(ref, inputValues));
      // Biểu thức HMI không có hàm lịch sử nên nowMs không dùng — truyền 0.
      result = state.compiled.evaluate({ nowMs: 0, values });
    } catch {
      continue;
    }
    if (typeof result === 'boolean' && result) return state.name;
    if (typeof result === 'number' && result !== 0) return state.name;
    if (typeof result === 'string' && result !== '') return state.name;
  }
  return fallback;
}
