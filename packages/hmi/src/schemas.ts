// Schema zod cho màn hình/widget/symbol HMI (M4 §11.1–§11.2, §11.5).
// Thuần, không I/O. Schema chỉ kiểm cấu trúc; kiểm ngữ nghĩa (trùng id,
// biểu thức, tag, symbol, ngoài khung) ở validate.ts — mã HMI-* (§15).
//
// Quyết định tier B (ghi docs/open-questions.md/OQ-417):
// - Object `.strict()`: khóa lạ → HMI-E001 (không lặng lẽ bỏ qua).
// - Widget id: /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/ (spec chỉ ghim id màn hình).
// - `dash`: chuỗi cú pháp SVG stroke-dasharray. `props`: giá trị JSON vô hướng.
// - `decimals` mặc định 2; `size` màn hình mặc định 1280×720; `size` symbol
//   mặc định 48×48; `inputs` symbol mặc định [].

import { diag, type Diagnostic } from '@vcs/schemas';
import { z } from 'zod';

/** Id màn hình/symbol: §11.1. */
export const SCREEN_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
/** Id widget: spec không ghim — dùng dạng rộng hơn id màn hình (tier B).
 * P4.8 (F3): `{0,63}` để khớp message "(≤ 64 ký tự)" và SCREEN_ID_RE
 * (tổng 1–64 ký tự); trước đây `{1,64}` cho phép 2–65 ký tự. */
export const WIDGET_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Tên input/state của symbol: định danh đơn. */
export const SYMBOL_NAME_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;

/** Token màu §11.2 (ánh xạ biến CSS theo theme/standard ở runtime P4.8). */
export const COLOR_TOKENS = [
  'token:run',
  'token:stop',
  'token:fault',
  'token:warn',
  'token:ok',
  'token:info',
  'token:bg',
  'token:fg',
  'token:muted',
  'token:border',
  'token:accent',
] as const;
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;

/** Màu: token hoặc hex (#rgb/#rrggbb). */
export const colorSchema = z.union([
  z.enum(COLOR_TOKENS),
  z.string().regex(HEX_COLOR_RE, 'màu phải là token (token:run, ...) hoặc hex (#rgb/#rrggbb)'),
]);
export type HmiColor = z.infer<typeof colorSchema>;

/** Biểu thức HMI (§11.3): chuỗi không rỗng. */
export const exprSchema = z.string().min(1, 'biểu thức không được rỗng');

/**
 * Kiểu widget HMI — định nghĩa thủ công (không dùng z.infer) vì widget
 * `group` đệ quy: z.infer trên discriminatedUnion đệ quy làm TS không suy
 * luận được (TS7022/TS7024). Schema zod bên dưới phải khớp các interface này.
 */
export interface HmiWidgetBase {
  id: string;
  name?: string | undefined;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number | undefined;
  visible?: string | undefined;
  opacity?: number | undefined;
  locked?: boolean | undefined;
  tooltip?: string | undefined;
}
export interface HmiFillRule {
  when: string;
  fill: HmiColor;
}
export interface HmiStrokeRule {
  when: string;
  stroke: HmiColor;
}
export interface HmiPoint {
  x: number;
  y: number;
}
export interface HmiRectWidget extends HmiWidgetBase {
  type: 'rect';
  fill: HmiColor;
  stroke: HmiColor;
  strokeWidth: number;
  radius?: number | undefined;
  fillRules?: HmiFillRule[] | undefined;
}
export interface HmiEllipseWidget extends HmiWidgetBase {
  type: 'ellipse';
  fill: HmiColor;
  stroke: HmiColor;
  strokeWidth: number;
  radius?: number | undefined;
  fillRules?: HmiFillRule[] | undefined;
}
export interface HmiLineWidget extends HmiWidgetBase {
  type: 'line';
  points: HmiPoint[];
  stroke: HmiColor;
  strokeWidth: number;
  dash?: string | undefined;
  strokeRules?: HmiStrokeRule[] | undefined;
}
export interface HmiPolylineWidget extends HmiWidgetBase {
  type: 'polyline';
  points: HmiPoint[];
  stroke: HmiColor;
  strokeWidth: number;
  dash?: string | undefined;
  strokeRules?: HmiStrokeRule[] | undefined;
}
export interface HmiTextWidget extends HmiWidgetBase {
  type: 'text';
  text: string;
  fontSize: number;
  align: 'left' | 'center' | 'right';
  fontWeight: 'normal' | 'bold';
  fill: HmiColor;
  textExpr?: string | undefined;
}
export interface HmiLampWidget extends HmiWidgetBase {
  type: 'lamp';
  on: string;
  onColor: HmiColor;
  offColor: HmiColor;
  blinkWhen?: string | undefined;
  shape: 'circle' | 'square';
  label?: string | undefined;
}
export interface HmiButtonWidget extends HmiWidgetBase {
  type: 'button';
  label?: string | undefined;
  mode: 'momentary' | 'toggle' | 'set' | 'reset' | 'pulse' | 'navigate';
  tag?: string | undefined;
  value?: boolean | number | string | undefined;
  pulseMs?: number | undefined;
  target?: string | undefined;
  confirm?: boolean | undefined;
  enabled?: string | undefined;
  activeWhen?: string | undefined;
}
export interface HmiNumericWidget extends HmiWidgetBase {
  type: 'numeric';
  value: string;
  decimals: number;
  unit?: string | undefined;
  mode: 'display' | 'input';
  tag?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  fontSize: number;
  align: 'left' | 'center' | 'right';
}
export interface HmiBarWidget extends HmiWidgetBase {
  type: 'bar';
  value: string;
  min: number;
  max: number;
  orientation: 'horizontal' | 'vertical';
  unit?: string | undefined;
  showValue: boolean;
  thresholds?: { at: number; color: HmiColor }[] | undefined;
}
export interface HmiSymbolWidget extends HmiWidgetBase {
  type: 'symbol';
  symbol: string;
  inputs: Record<string, string>;
  equipment?: string | undefined;
  props?: Record<string, boolean | number | string> | undefined;
  label?: string | undefined;
  onClick?: { navigate: string } | { write: { tag: string; value: boolean | number | string } } | { openFaceplate: string | true } | undefined;
}
/** Trục Y của pen trend (M6 §10.3, P6.4.4 Q1=A). */
export type HmiTrendAxis =
  | { kind: 'auto' }
  | { kind: 'shared' }
  | { kind: 'fixed'; min: number; max: number };
export interface HmiTrendLimitLine {
  at: number;
  label?: string | undefined;
  color: HmiColor;
}
/** Pen trend: đúng một trong tag (có lịch sử bền) / expr (chỉ live). */
export interface HmiTrendPen {
  id: string;
  tag?: string | undefined;
  expr?: string | undefined;
  label: string;
  color: HmiColor;
  axis: HmiTrendAxis;
  style: 'line' | 'step';
  unit?: string | undefined;
  limitLines?: HmiTrendLimitLine[] | undefined;
}
export interface HmiTrendWidget extends HmiWidgetBase {
  type: 'trend';
  title?: string | undefined;
  windowMs: number;
  pens: HmiTrendPen[];
}
export interface HmiGroupWidget extends HmiWidgetBase {
  type: 'group';
  children: HmiWidget[];
}
export type HmiWidget =
  | HmiRectWidget
  | HmiEllipseWidget
  | HmiLineWidget
  | HmiPolylineWidget
  | HmiTextWidget
  | HmiLampWidget
  | HmiButtonWidget
  | HmiNumericWidget
  | HmiBarWidget
  | HmiSymbolWidget
  | HmiTrendWidget
  | HmiGroupWidget;

const widgetBaseFields = {
  id: z.string().regex(WIDGET_ID_RE, 'id widget phải bắt đầu bằng chữ/số, chỉ gồm chữ/số/_/- (≤ 64 ký tự)'),
  name: z.string().min(1).optional(),
  x: z.number(),
  y: z.number(),
  w: z.number().positive('chiều rộng widget phải > 0'),
  h: z.number().positive('chiều cao widget phải > 0'),
  rotation: z.number().optional(),
  visible: exprSchema.optional(),
  opacity: z.number().min(0).max(1).optional(),
  locked: z.boolean().optional(),
  tooltip: z.string().optional(),
};

const fillRuleSchema = z
  .object({ when: exprSchema, fill: colorSchema })
  .strict();
const strokeRuleSchema = z
  .object({ when: exprSchema, stroke: colorSchema })
  .strict();
const pointSchema = z.object({ x: z.number(), y: z.number() }).strict();

const rectSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('rect'),
    fill: colorSchema,
    stroke: colorSchema,
    strokeWidth: z.number().min(0),
    radius: z.number().min(0).optional(),
    fillRules: z.array(fillRuleSchema).optional(),
  })
  .strict();

const ellipseSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('ellipse'),
    fill: colorSchema,
    stroke: colorSchema,
    strokeWidth: z.number().min(0),
    radius: z.number().min(0).optional(),
    fillRules: z.array(fillRuleSchema).optional(),
  })
  .strict();

const lineSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('line'),
    points: z.array(pointSchema).min(2, 'đường cần ít nhất 2 điểm'),
    stroke: colorSchema,
    strokeWidth: z.number().min(0),
    dash: z.string().optional(),
    strokeRules: z.array(strokeRuleSchema).optional(),
  })
  .strict();

const polylineSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('polyline'),
    points: z.array(pointSchema).min(2, 'đường cần ít nhất 2 điểm'),
    stroke: colorSchema,
    strokeWidth: z.number().min(0),
    dash: z.string().optional(),
    strokeRules: z.array(strokeRuleSchema).optional(),
  })
  .strict();

const textSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('text'),
    text: z.string(),
    fontSize: z.number().positive(),
    align: z.enum(['left', 'center', 'right']),
    fontWeight: z.enum(['normal', 'bold']),
    fill: colorSchema,
    textExpr: exprSchema.optional(),
  })
  .strict();

const lampSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('lamp'),
    on: exprSchema,
    onColor: colorSchema,
    offColor: colorSchema,
    blinkWhen: exprSchema.optional(),
    shape: z.enum(['circle', 'square']),
    label: z.string().optional(),
  })
  .strict();

const buttonModeSchema = z.enum(['momentary', 'toggle', 'set', 'reset', 'pulse', 'navigate']);
const buttonSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('button'),
    label: z.string().optional(),
    mode: buttonModeSchema,
    tag: z.string().min(1).optional(),
    value: z.union([z.boolean(), z.number(), z.string()]).optional(),
    pulseMs: z.number().int().positive().optional(),
    target: z.string().regex(SCREEN_ID_RE).optional(),
    confirm: z.boolean().optional(),
    enabled: exprSchema.optional(),
    activeWhen: exprSchema.optional(),
  })
  .strict();

const numericSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('numeric'),
    value: exprSchema,
    decimals: z.number().int().min(0).default(2),
    unit: z.string().optional(),
    mode: z.enum(['display', 'input']),
    tag: z.string().min(1).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    fontSize: z.number().positive(),
    align: z.enum(['left', 'center', 'right']),
  })
  .strict();

const barSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('bar'),
    value: exprSchema,
    min: z.number(),
    max: z.number(),
    orientation: z.enum(['horizontal', 'vertical']),
    unit: z.string().optional(),
    showValue: z.boolean(),
    thresholds: z.array(z.object({ at: z.number(), color: colorSchema }).strict()).optional(),
  })
  .strict()
  .refine((b) => b.max > b.min, { message: 'bar: max phải lớn hơn min' });

const onClickSchema = z.union([
  z.object({ navigate: z.string().regex(SCREEN_ID_RE) }).strict(),
  // P6.4.5 HM-04: mở faceplate thiết bị (chuỗi id) hoặc true = widget.equipment.
  z.object({ openFaceplate: z.union([z.string().min(1).max(128), z.literal(true)]) }).strict(),
  z
    .object({ write: z.object({ tag: z.string().min(1), value: z.union([z.boolean(), z.number(), z.string()]) }).strict() })
    .strict(),
]);

const symbolWidgetSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('symbol'),
    symbol: z.string().min(1),
    inputs: z.record(z.string(), exprSchema).default({}),
    equipment: z.string().min(1).optional(),
    props: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])).optional(),
    label: z.string().optional(),
    onClick: onClickSchema.optional(),
  })
  .strict();

/** Trục pen trend: auto/shared/fixed (fixed cần min < max). */
export const trendAxisSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('auto') }).strict(),
  z.object({ kind: z.literal('shared') }).strict(),
  z
    .object({ kind: z.literal('fixed'), min: z.number(), max: z.number() })
    .strict()
    .refine((a) => a.max > a.min, { message: 'trục fixed: max phải lớn hơn min' }),
]);

export const trendLimitLineSchema = z
  .object({
    at: z.number(),
    label: z.string().min(1).max(80).optional(),
    color: colorSchema,
  })
  .strict();

/** Pen trend (M6 §10.3): đúng một trong tag/expr, ≤4 limit lines. */
export const trendPenSchema = z
  .object({
    id: z.string().regex(WIDGET_ID_RE, 'id pen phải bắt đầu bằng chữ/số, chỉ gồm chữ/số/_/- (≤ 64 ký tự)'),
    tag: z.string().min(1).max(200).optional(),
    expr: exprSchema.optional(),
    label: z.string().min(1).max(80),
    color: colorSchema,
    axis: trendAxisSchema.default({ kind: 'auto' }),
    style: z.enum(['line', 'step']).default('line'),
    unit: z.string().min(1).max(16).optional(),
    limitLines: z.array(trendLimitLineSchema).max(4).optional(),
  })
  .strict()
  .refine((pen) => (pen.tag === undefined) !== (pen.expr === undefined), {
    message: 'pen trend cần đúng một trong tag/expr',
  });

/** Cửa sổ trend 30 s…24 h (M6 §10.3). */
export const trendWindowMsSchema = z
  .number()
  .int()
  .min(30_000, 'windowMs tối thiểu 30.000 (30 s)')
  .max(86_400_000, 'windowMs tối đa 86.400.000 (24 h)');

const trendSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('trend'),
    title: z.string().min(1).max(120).optional(),
    windowMs: trendWindowMsSchema.default(300_000),
    pens: z.array(trendPenSchema).min(1).max(8),
  })
  .strict();

/** Widget nhóm: children là widget, tọa độ tương đối (§11.2). */
const groupSchema = z
  .object({
    ...widgetBaseFields,
    type: z.literal('group'),
    children: z.array(z.lazy((): z.ZodType<HmiWidget> => HmiWidgetSchema)),
  })
  .strict();

/** Widget HMI (P0, §11.2): phân biệt theo `type`. */
export const HmiWidgetSchema = z.discriminatedUnion('type', [
  rectSchema,
  ellipseSchema,
  lineSchema,
  polylineSchema,
  textSchema,
  lampSchema,
  buttonSchema,
  numericSchema,
  barSchema,
  symbolWidgetSchema,
  trendSchema,
  groupSchema,
]);

/** Màn hình HMI (§11.1–§11.2): thứ tự mảng widgets = thứ tự z. */
export const HmiScreenSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().regex(SCREEN_ID_RE, 'id màn hình phải bắt đầu bằng chữ/số thường, chỉ gồm chữ thường/số/_/- (≤ 64 ký tự)'),
    title: z.string().min(1),
    size: z
      .object({ w: z.number().positive(), h: z.number().positive() })
      .strict()
      .default({ w: 1280, h: 720 }),
    background: colorSchema.optional(),
    grid: z.object({ size: z.number().positive(), snap: z.boolean() }).strict().optional(),
    widgets: z.array(HmiWidgetSchema),
  })
  .strict();
export type HmiScreen = z.infer<typeof HmiScreenSchema>;

/** Input của symbol (§11.5): `default` phải đúng `type`. */
export const HmiSymbolInputSchema = z
  .object({
    name: z.string().regex(SYMBOL_NAME_RE),
    type: z.enum(['bool', 'number', 'string']),
    default: z.union([z.boolean(), z.number(), z.string()]),
  })
  .strict()
  .refine(
    (input) =>
      (input.type === 'bool' && typeof input.default === 'boolean') ||
      (input.type === 'number' && typeof input.default === 'number') ||
      (input.type === 'string' && typeof input.default === 'string'),
    { message: 'default của input phải đúng kiểu đã khai báo' },
  );

/** Một trạng thái của symbol: `when` là biểu thức trên input (§11.5). */
export const HmiSymbolStateSchema = z
  .object({ name: z.string().regex(SYMBOL_NAME_RE), when: exprSchema })
  .strict();

/** Symbol (§11.5): `states` ưu tiên trên→dưới, ít nhất 1 trạng thái. */
export const HmiSymbolSchema = z
  .object({
    id: z.string().regex(SCREEN_ID_RE),
    title: z.string().min(1),
    category: z.string().min(1),
    size: z
      .object({ w: z.number().positive(), h: z.number().positive() })
      .strict()
      .default({ w: 48, h: 48 }),
    inputs: z.array(HmiSymbolInputSchema).default([]),
    states: z.array(HmiSymbolStateSchema).min(1, 'symbol cần ít nhất 1 trạng thái'),
    svg: z.string().min(1),
  })
  .strict()
  .superRefine((symbol, ctx) => {
    const inputNames = new Set<string>();
    for (const input of symbol.inputs) {
      if (inputNames.has(input.name)) {
        ctx.addIssue({ code: 'custom', message: `trùng tên input '${input.name}'`, path: ['inputs'] });
      }
      inputNames.add(input.name);
    }
    const stateNames = new Set<string>();
    for (const state of symbol.states) {
      if (stateNames.has(state.name)) {
        ctx.addIssue({ code: 'custom', message: `trùng tên trạng thái '${state.name}'`, path: ['states'] });
      }
      stateNames.add(state.name);
    }
  });
export type HmiSymbol = z.infer<typeof HmiSymbolSchema>;
export type HmiSymbolInput = z.infer<typeof HmiSymbolInputSchema>;
export type HmiSymbolState = z.infer<typeof HmiSymbolStateSchema>;

/** `hmi/hmi.yaml` (§11.1): `standard` mặc định `default` (plan B10). */
export const HmiConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    startScreen: z.string().regex(SCREEN_ID_RE),
    theme: z.enum(['auto', 'light', 'dark']).default('auto'),
    standard: z.enum(['default', 'isa101']).default('default'),
  })
  .strict();
export type HmiConfig = z.infer<typeof HmiConfigSchema>;

/** Làm phẳng issue lồng của zod v4 (invalid_union chứa `errors` lồng nhau). */
function flattenZodIssues(issue: unknown, out: { path: (string | number)[]; message: string }[]): void {
  if (typeof issue !== 'object' || issue === null) return;
  const record = issue as { path?: unknown; message?: unknown; errors?: unknown };
  if (Array.isArray(record.errors)) {
    for (const group of record.errors) {
      if (Array.isArray(group)) for (const sub of group) flattenZodIssues(sub, out);
    }
    return;
  }
  const path = Array.isArray(record.path) ? (record.path as (string | number)[]) : [];
  out.push({ path, message: typeof record.message === 'string' ? record.message : 'giá trị không hợp lệ' });
}

function formatPath(path: readonly (string | number)[]): string {
  let out = '';
  for (const part of path) {
    if (typeof part === 'number') out += `[${String(part)}]`;
    else out += out === '' ? part : `.${part}`;
  }
  return out;
}

/**
 * Chuyển lỗi zod thành diagnostics HMI-E001 (một diagnostic/lỗi, kèm
 * đường dẫn JSON trong message để designer nhảy tới đúng chỗ).
 */
export function zodIssuesToDiagnostics(error: z.ZodError, what: string): Diagnostic[] {
  const flat: { path: (string | number)[]; message: string }[] = [];
  for (const issue of error.issues) flattenZodIssues(issue, flat);
  return flat.map((issue) => {
    const where = formatPath(issue.path);
    return diag(
      'HMI-E001',
      'error',
      where === '' ? `${what}: ${issue.message}` : `${what}: ${where}: ${issue.message}`,
      undefined,
      'Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2.',
    );
  });
}

/** Parse JSON màn hình đã parse sẵn (unknown) thành HmiScreen. */
export type ParseScreenResult = { ok: true; screen: HmiScreen } | { ok: false; diagnostics: Diagnostic[] };
export function parseHmiScreen(value: unknown): ParseScreenResult {
  const parsed = HmiScreenSchema.safeParse(value);
  if (parsed.success) return { ok: true, screen: parsed.data };
  return { ok: false, diagnostics: zodIssuesToDiagnostics(parsed.error, 'màn hình') };
}

/** Parse symbol đã parse sẵn (unknown) thành HmiSymbol. */
export type ParseSymbolResult = { ok: true; symbol: HmiSymbol } | { ok: false; diagnostics: Diagnostic[] };
export function parseHmiSymbol(value: unknown): ParseSymbolResult {
  const parsed = HmiSymbolSchema.safeParse(value);
  if (parsed.success) return { ok: true, symbol: parsed.data };
  return { ok: false, diagnostics: zodIssuesToDiagnostics(parsed.error, 'symbol') };
}

/** Parse `hmi.yaml` đã parse sẵn (unknown) thành HmiConfig. */
export type ParseConfigResult = { ok: true; config: HmiConfig } | { ok: false; diagnostics: Diagnostic[] };
export function parseHmiConfig(value: unknown): ParseConfigResult {
  const parsed = HmiConfigSchema.safeParse(value);
  if (parsed.success) return { ok: true, config: parsed.data };
  return { ok: false, diagnostics: zodIssuesToDiagnostics(parsed.error, 'hmi.yaml') };
}
