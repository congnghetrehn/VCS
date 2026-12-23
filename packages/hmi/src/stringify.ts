// JSON màn hình/symbol tất định (M4 §11.1): thứ tự khóa cố định, 2 spaces,
// LF, số hình học (x/y/w/h/rotation/points/size) làm tròn tối đa 2 chữ số
// thập phân. Cùng nội dung → byte-identical (kiểm bằng test).
// Thứ tự khóa: khóa chung trước (id, name, type, x, y, w, h, ...), rồi khóa
// riêng theo loại widget, theo thứ tự trong bảng §11.2.

import { diag, type Diagnostic } from '@vcs/schemas';
import {
  parseHmiConfig,
  parseHmiScreen,
  parseHmiSymbol,
  type HmiConfig,
  type HmiScreen,
  type HmiSymbol,
  type HmiWidget,
} from './schemas.js';

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Sắp xếp khóa của record theo thứ tự cho trước, khóa lạ (không nên có) xếp sau theo alphabet. */
function orderKeys(obj: Readonly<Record<string, unknown>>, order: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of order) {
    if (Object.hasOwn(obj, key)) out[key] = obj[key];
  }
  const rest = Object.keys(obj)
    .filter((key) => !order.includes(key))
    .sort();
  for (const key of rest) out[key] = obj[key];
  return out;
}

function sortedRecord(record: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) out[key] = record[key];
  return out;
}

const WIDGET_COMMON_ORDER = ['id', 'name', 'type', 'x', 'y', 'w', 'h', 'rotation', 'visible', 'opacity', 'locked', 'tooltip'] as const;

function canonicalWidget(widget: HmiWidget): Record<string, unknown> {
  const base: Record<string, unknown> = {
    id: widget.id,
    ...(widget.name !== undefined ? { name: widget.name } : {}),
    type: widget.type,
    x: round2(widget.x),
    y: round2(widget.y),
    w: round2(widget.w),
    h: round2(widget.h),
    ...(widget.rotation !== undefined ? { rotation: round2(widget.rotation) } : {}),
    ...(widget.visible !== undefined ? { visible: widget.visible } : {}),
    ...(widget.opacity !== undefined ? { opacity: widget.opacity } : {}),
    ...(widget.locked !== undefined ? { locked: widget.locked } : {}),
    ...(widget.tooltip !== undefined ? { tooltip: widget.tooltip } : {}),
  };
  switch (widget.type) {
    case 'rect':
    case 'ellipse':
      return orderKeys(
        {
          ...base,
          fill: widget.fill,
          stroke: widget.stroke,
          strokeWidth: widget.strokeWidth,
          ...(widget.radius !== undefined ? { radius: widget.radius } : {}),
          ...(widget.fillRules !== undefined
            ? { fillRules: widget.fillRules.map((rule) => ({ when: rule.when, fill: rule.fill })) }
            : {}),
        },
        [...WIDGET_COMMON_ORDER, 'fill', 'stroke', 'strokeWidth', 'radius', 'fillRules'],
      );
    case 'line':
    case 'polyline':
      return orderKeys(
        {
          ...base,
          points: widget.points.map((point) => ({ x: round2(point.x), y: round2(point.y) })),
          stroke: widget.stroke,
          strokeWidth: widget.strokeWidth,
          ...(widget.dash !== undefined ? { dash: widget.dash } : {}),
          ...(widget.strokeRules !== undefined
            ? { strokeRules: widget.strokeRules.map((rule) => ({ when: rule.when, stroke: rule.stroke })) }
            : {}),
        },
        [...WIDGET_COMMON_ORDER, 'points', 'stroke', 'strokeWidth', 'dash', 'strokeRules'],
      );
    case 'text':
      return orderKeys(
        {
          ...base,
          text: widget.text,
          fontSize: widget.fontSize,
          align: widget.align,
          fontWeight: widget.fontWeight,
          fill: widget.fill,
          ...(widget.textExpr !== undefined ? { textExpr: widget.textExpr } : {}),
        },
        [...WIDGET_COMMON_ORDER, 'text', 'fontSize', 'align', 'fontWeight', 'fill', 'textExpr'],
      );
    case 'lamp':
      return orderKeys(
        {
          ...base,
          on: widget.on,
          onColor: widget.onColor,
          offColor: widget.offColor,
          ...(widget.blinkWhen !== undefined ? { blinkWhen: widget.blinkWhen } : {}),
          shape: widget.shape,
          ...(widget.label !== undefined ? { label: widget.label } : {}),
        },
        [...WIDGET_COMMON_ORDER, 'on', 'onColor', 'offColor', 'blinkWhen', 'shape', 'label'],
      );
    case 'button':
      return orderKeys(
        {
          ...base,
          ...(widget.label !== undefined ? { label: widget.label } : {}),
          mode: widget.mode,
          ...(widget.tag !== undefined ? { tag: widget.tag } : {}),
          ...(widget.value !== undefined ? { value: widget.value } : {}),
          ...(widget.pulseMs !== undefined ? { pulseMs: widget.pulseMs } : {}),
          ...(widget.target !== undefined ? { target: widget.target } : {}),
          ...(widget.confirm !== undefined ? { confirm: widget.confirm } : {}),
          ...(widget.enabled !== undefined ? { enabled: widget.enabled } : {}),
          ...(widget.activeWhen !== undefined ? { activeWhen: widget.activeWhen } : {}),
        },
        [...WIDGET_COMMON_ORDER, 'label', 'mode', 'tag', 'value', 'pulseMs', 'target', 'confirm', 'enabled', 'activeWhen'],
      );
    case 'numeric':
      return orderKeys(
        {
          ...base,
          value: widget.value,
          decimals: widget.decimals,
          ...(widget.unit !== undefined ? { unit: widget.unit } : {}),
          mode: widget.mode,
          ...(widget.tag !== undefined ? { tag: widget.tag } : {}),
          ...(widget.min !== undefined ? { min: widget.min } : {}),
          ...(widget.max !== undefined ? { max: widget.max } : {}),
          fontSize: widget.fontSize,
          align: widget.align,
        },
        [...WIDGET_COMMON_ORDER, 'value', 'decimals', 'unit', 'mode', 'tag', 'min', 'max', 'fontSize', 'align'],
      );
    case 'bar':
      return orderKeys(
        {
          ...base,
          value: widget.value,
          min: widget.min,
          max: widget.max,
          orientation: widget.orientation,
          ...(widget.unit !== undefined ? { unit: widget.unit } : {}),
          showValue: widget.showValue,
          ...(widget.thresholds !== undefined
            ? { thresholds: widget.thresholds.map((t) => ({ at: t.at, color: t.color })) }
            : {}),
        },
        [...WIDGET_COMMON_ORDER, 'value', 'min', 'max', 'orientation', 'unit', 'showValue', 'thresholds'],
      );
    case 'symbol':
      return orderKeys(
        {
          ...base,
          symbol: widget.symbol,
          inputs: sortedRecord(widget.inputs),
          ...(widget.equipment !== undefined ? { equipment: widget.equipment } : {}),
          ...(widget.props !== undefined ? { props: sortedRecord(widget.props) } : {}),
          ...(widget.label !== undefined ? { label: widget.label } : {}),
          ...(widget.onClick !== undefined
            ? {
                onClick:
                  'navigate' in widget.onClick
                    ? { navigate: widget.onClick.navigate }
                    : 'openFaceplate' in widget.onClick
                      ? { openFaceplate: widget.onClick.openFaceplate }
                      : { write: { tag: widget.onClick.write.tag, value: widget.onClick.write.value } },
              }
            : {}),
        },
        [...WIDGET_COMMON_ORDER, 'symbol', 'inputs', 'equipment', 'props', 'label', 'onClick'],
      );
    case 'trend':
      return orderKeys(
        {
          ...base,
          ...(widget.title !== undefined ? { title: widget.title } : {}),
          windowMs: widget.windowMs,
          pens: widget.pens.map((pen) =>
            orderKeys(
              {
                id: pen.id,
                ...(pen.tag !== undefined ? { tag: pen.tag } : {}),
                ...(pen.expr !== undefined ? { expr: pen.expr } : {}),
                label: pen.label,
                color: pen.color,
                axis:
                  pen.axis.kind === 'fixed'
                    ? { kind: 'fixed', min: pen.axis.min, max: pen.axis.max }
                    : { kind: pen.axis.kind },
                style: pen.style,
                ...(pen.unit !== undefined ? { unit: pen.unit } : {}),
                ...(pen.limitLines !== undefined
                  ? {
                      limitLines: pen.limitLines.map((line) =>
                        orderKeys(
                          {
                            at: line.at,
                            ...(line.label !== undefined ? { label: line.label } : {}),
                            color: line.color,
                          },
                          ['at', 'label', 'color'],
                        ),
                      ),
                    }
                  : {}),
              },
              ['id', 'tag', 'expr', 'label', 'color', 'axis', 'style', 'unit', 'limitLines'],
            ),
          ),
        },
        [...WIDGET_COMMON_ORDER, 'title', 'windowMs', 'pens'],
      );
    case 'group':
      return orderKeys(
        { ...base, children: widget.children.map(canonicalWidget) },
        [...WIDGET_COMMON_ORDER, 'children'],
      );
  }
}

/** Dạng chuẩn của màn hình (thứ tự khóa cố định, số hình học làm tròn). */
export function canonicalScreen(screen: HmiScreen): Record<string, unknown> {
  return orderKeys(
    {
      schemaVersion: screen.schemaVersion,
      id: screen.id,
      title: screen.title,
      size: { w: round2(screen.size.w), h: round2(screen.size.h) },
      ...(screen.background !== undefined ? { background: screen.background } : {}),
      ...(screen.grid !== undefined ? { grid: { size: screen.grid.size, snap: screen.grid.snap } } : {}),
      widgets: screen.widgets.map(canonicalWidget),
    },
    ['schemaVersion', 'id', 'title', 'size', 'background', 'grid', 'widgets'],
  );
}

/** Dạng chuẩn của symbol. */
export function canonicalSymbol(symbol: HmiSymbol): Record<string, unknown> {
  return orderKeys(
    {
      id: symbol.id,
      title: symbol.title,
      category: symbol.category,
      size: { w: round2(symbol.size.w), h: round2(symbol.size.h) },
      inputs: symbol.inputs.map((input) => ({ name: input.name, type: input.type, default: input.default })),
      states: symbol.states.map((state) => ({ name: state.name, when: state.when })),
      svg: symbol.svg,
    },
    ['id', 'title', 'category', 'size', 'inputs', 'states', 'svg'],
  );
}

/** Dạng chuẩn của hmi.yaml. */
export function canonicalConfig(config: HmiConfig): Record<string, unknown> {
  return orderKeys(
    { schemaVersion: config.schemaVersion, startScreen: config.startScreen, theme: config.theme, standard: config.standard },
    ['schemaVersion', 'startScreen', 'theme', 'standard'],
  );
}

function stringifyCanonical(value: Record<string, unknown>): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Ghi màn hình ra JSON tất định (§11.1). */
export function stringifyScreen(screen: HmiScreen): string {
  return stringifyCanonical(canonicalScreen(screen));
}

/** Ghi symbol ra JSON tất định. */
export function stringifySymbol(symbol: HmiSymbol): string {
  return stringifyCanonical(canonicalSymbol(symbol));
}

/** Ghi hmi.yaml config ra JSON tất định (dùng khi export/debug). */
export function stringifyConfig(config: HmiConfig): string {
  return stringifyCanonical(canonicalConfig(config));
}

export type ParseScreenJsonResult =
  | { ok: true; screen: HmiScreen }
  | { ok: false; diagnostics: Diagnostic[] };

/** Đọc chuỗi JSON màn hình (lỗi cú pháp JSON → HMI-E001). */
export function parseScreenJson(text: string): ParseScreenJsonResult {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    return {
      ok: false,
      diagnostics: [
        diag('HMI-E001', 'error', `JSON màn hình không parse được: ${error instanceof Error ? error.message : 'lỗi cú pháp'}`, undefined, 'Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2.'),
      ],
    };
  }
  return parseHmiScreen(value);
}

export type ParseSymbolJsonResult =
  | { ok: true; symbol: HmiSymbol }
  | { ok: false; diagnostics: Diagnostic[] };

/** Đọc chuỗi JSON symbol (lỗi cú pháp JSON → HMI-E001). */
export function parseSymbolJson(text: string): ParseSymbolJsonResult {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    return {
      ok: false,
      diagnostics: [
        diag('HMI-E001', 'error', `JSON symbol không parse được: ${error instanceof Error ? error.message : 'lỗi cú pháp'}`, undefined, 'Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.5.'),
      ],
    };
  }
  return parseHmiSymbol(value);
}

export type ParseConfigJsonResult =
  | { ok: true; config: HmiConfig }
  | { ok: false; diagnostics: Diagnostic[] };

/** Đọc chuỗi JSON config (lỗi cú pháp JSON → HMI-E001). */
export function parseConfigJson(text: string): ParseConfigJsonResult {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    return {
      ok: false,
      diagnostics: [
        diag('HMI-E001', 'error', `JSON config không parse được: ${error instanceof Error ? error.message : 'lỗi cú pháp'}`, undefined, 'Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1.'),
      ],
    };
  }
  return parseHmiConfig(value);
}
