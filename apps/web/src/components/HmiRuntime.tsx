// Runtime HMI ở client (M4 §11.6, P4.8).
// Render màn hình đã publish: bindings biên dịch 1 lần lúc nạp (buildRuntimeModel),
// đánh giá trên dữ liệu tag qua WS/subscription hiện hữu — không phụ thuộc server.
// - Mất kết nối → banner "dữ liệu có thể cũ" + mọi widget hiện "?" (unknown).
// - Nút momentary: pointerdown ghi true (cờ momentary), pointerup/
//   pointercancel/pointerleave/blur cửa sổ ghi false (theo dõi nút đang giữ
//   bằng heldRef — nhả đúng 1 lần); server tự nhả khi WS đóng (§11.6).
//   nút xác nhận mở sau 300 ms (chống chạm nhầm), hết hạn sau 3 s.
// - Numeric: Enter ghi, Esc hủy. Toggle/set/reset/pulse/navigate theo controls.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TagValue } from '@vcs/schemas';
import {
  applySymbolDynamics,
  buildRuntimeModel,
  createHmiResolver,
  defaultTagValue,
  evaluateScreen,
  formatNumericValue,
  parseSymbolSvgNodes,
  resolveButtonPress,
  resolveButtonRelease,
  resolveNumericInput,
  computeTrendRanges,
  tokenColorVar,
  type HmiEquipmentMap,
  type HmiScreen,
  type HmiSymbol,
  type HmiTagInfo,
  type HmiWidget,
  type RuntimeModel,
  type TrendPoint,
  type SvgNode,
  type WidgetRuntimeState,
} from '@vcs/hmi';
export interface HmiWriteClient {
  writeTag(
    name: string,
    value: TagValue,
    opts?: { momentary?: boolean; pulseMs?: number; screenId?: string },
  ): boolean;
  subscribeTags(names: string[] | '*'): boolean;
}
import { alarmExprValues, fetchAlarms } from '../api/alarms.js';
import { fetchHistory, fetchTrendsConfig } from '../api/trends.js';
import { trendPath } from '../views/trend-core.js';
import { t, type Lang } from '../i18n/index.js';

export interface HmiRuntimeProps {
  screen: HmiScreen;
  symbols: Readonly<Record<string, HmiSymbol>>;
  tags: Readonly<Record<string, HmiTagInfo>>;
  equipment: HmiEquipmentMap;
  /** Defs tag theo thứ tự subscribe (để map index → tên). */
  defs: readonly { name: string }[];
  /** Giá trị tag theo def index (store). */
  values: ReadonlyMap<number, TagValue>;
  connected: boolean;
  /** Getter client WS (đánh giá lúc bấm nút, không giữ ref cũ). */
  getClient: () => HmiWriteClient | null;
  lang: Lang;
  onNavigate?: (screenId: string) => void;
  /** Click symbol onClick.openFaceplate (P6.4.5 HM-04). */
  onOpenFaceplate?: (equipmentId: string) => void;
  /** Bảng màu §11.2 (hmi.yaml standard; mặc định 'default'). */
  standard?: ('default' | 'isa101') | undefined;
  /** Tiêm nowMs cho test; mặc định tick 100 ms nội bộ (data-rotate). */
  nowMs?: number;
}

const SVG_ATTR_MAP: Record<string, string> = {
  'stroke-width': 'strokeWidth',
  'text-anchor': 'textAnchor',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'stroke-dasharray': 'strokeDasharray',
  'fill-opacity': 'fillOpacity',
  'stroke-opacity': 'strokeOpacity',
  'clip-path': 'clipPath',
  'class': 'className',
};

function svgProps(node: SvgNode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const attr of node.attrs) {
    let value = attr.value;
    if (attr.name === 'fill' || attr.name === 'stroke') value = tokenColorVar(value);
    out[SVG_ATTR_MAP[attr.name] ?? attr.name] = value;
  }
  return out;
}

function renderSvgNode(node: SvgNode, key: string): React.ReactNode {
  const Tag = node.name as keyof React.JSX.IntrinsicElements;
  return (
    <Tag key={key} {...svgProps(node)}>
      {node.children.map((child, i) =>
        typeof child === 'string' ? child : renderSvgNode(child, `${key}-${String(i)}`),
      )}
    </Tag>
  );
}

/** Màu fill hiệu dụng: quy tắc đầu tiên khớp thắng, không thì fill gốc. */
function effectiveFill(
  widget: Extract<HmiWidget, { type: 'rect' | 'ellipse' }>,
  values: Readonly<Record<string, TagValue>>,
): string {
  const rules = widget.fillRules ?? [];
  for (const [i, rule] of rules.entries()) {
    if (values[`fillRules[${String(i)}].when`] === true) return rule.fill;
  }
  return widget.fill;
}

function effectiveStroke(
  widget: Extract<HmiWidget, { type: 'line' | 'polyline' }>,
  values: Readonly<Record<string, TagValue>>,
): string {
  const rules = widget.strokeRules ?? [];
  for (const [i, rule] of rules.entries()) {
    if (values[`strokeRules[${String(i)}].when`] === true) return rule.stroke;
  }
  return widget.stroke;
}

/**
 * Vị trí tuyệt đối của điều khiển HTML (button/numeric) theo id: cộng dồn
 * offset mọi group tổ tiên (Phase 0 T-OQ-018 — trước đây đệ quy không cộng
 * offset nên button/numeric trong group lệch đúng bằng offset group).
 */
export function htmlControlAbsolutePositions(
  widgets: readonly HmiWidget[],
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  const walk = (list: readonly HmiWidget[], ox: number, oy: number): void => {
    for (const widget of list) {
      if (widget.type === 'group') {
        walk(widget.children, ox + widget.x, oy + widget.y);
      } else if (widget.type === 'button' || widget.type === 'numeric'
        || (widget.type === 'symbol' && widget.onClick !== undefined)) {
        out.set(widget.id, { x: ox + widget.x, y: oy + widget.y });
      }
    }
  };
  walk(widgets, 0, 0);
  return out;
}

export function HmiRuntime(props: HmiRuntimeProps) {
  const { screen, symbols, tags, equipment, defs, values, connected, getClient, lang } = props;
  const [tickMs, setTickMs] = useState(0);
  const [armedId, setArmedId] = useState<string | null>(null);
  const [armedAt, setArmedAt] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const armedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // @ALM trong biểu thức HMI (P6.4.2): snapshot alarm qua API, poll 2s;
  // chưa nạp được thì biểu thức @ALM lỗi rõ thay vì giá trị giả.
  const [alarmValues, setAlarmValues] = useState<ReadonlyMap<string, TagValue>>(new Map());
  const [alarmIds, setAlarmIds] = useState<readonly string[] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const load = async (): Promise<void> => {
      try {
        const snap = await fetchAlarms();
        if (!alive) return;
        setAlarmValues(alarmExprValues(snap));
        setAlarmIds(snap.alarms.map((a) => a.id));
      } catch {
        // Giữ giá trị cũ; mất API thì banner mất kết nối đã lộ ở shell.
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  const resolver = useMemo(
    () => createHmiResolver(tags, equipment, alarmIds),
    [tags, equipment, alarmIds],
  );
  const model = useMemo(() => buildRuntimeModel(screen, resolver, symbols, equipment), [screen, resolver, symbols, equipment]);

  const nowMs = props.nowMs ?? tickMs;

  // Tick 100 ms cho data-rotate (chỉ khi caller không tiêm nowMs).
  useEffect(() => {
    if (props.nowMs !== undefined) return;
    const timer = setInterval(() => { setTickMs(Date.now()); }, 100);
    return () => { clearInterval(timer); };
  }, [props.nowMs]);

  // Hủy arm confirm khi hết 3 s.
  useEffect(() => {
    if (armedId === null) return;
    armedTimer.current = setTimeout(() => { setArmedId(null); }, 3000);
    return () => {
      if (armedTimer.current !== null) clearTimeout(armedTimer.current);
    };
  }, [armedId]);

  // Subscribe refs của màn hình khi mở; rời màn hình gửi lại '*'.
  // Nối lại: WsClient tự gửi '*' ở onopen, gửi lại refs khi connected đổi.
  useEffect(() => {
    const client = getClient();
    if (client === null) return;
    if (connected && model.ok) {
      client.subscribeTags(model.model.tagNames.length > 0 ? [...model.model.tagNames] : '*');
    }
    return () => {
      client.subscribeTags('*');
    };
  }, [getClient, connected, model]);

  const { valuesByName, present } = useMemo(() => {
    const byName: Record<string, TagValue> = {};
    const presentSet = new Set<string>();
    defs.forEach((def, i) => {
      const v = values.get(i);
      if (v !== undefined) {
        byName[def.name] = v;
        presentSet.add(def.name);
      }
    });
    for (const [name, v] of alarmValues) {
      byName[name] = v;
      presentSet.add(name);
    }
    return { valuesByName: byName, present: presentSet };
  }, [defs, values, alarmValues]);

  if (!model.ok) {
    return (
      <div data-testid="hmi-runtime-error">
        <p>{t(lang, 'hmi.runtime.invalid')}</p>
        <ul>
          {model.diagnostics.map((d, i) => (
            <li key={i}>{`${d.code}: ${d.message}`}</li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <HmiRuntimeView
      model={model.model}
      tags={tags}
      valuesByName={valuesByName}
      present={present}
      connected={connected}
      nowMs={nowMs}
      lang={lang}
      armedId={armedId}
      armedAt={armedAt}
      editingId={editingId}
      editText={editText}
      onArm={(id) => {
        setArmedId(id);
        setArmedAt(Date.now());
      }}
      onDisarm={() => { setArmedId(null); }}
      onEditStart={(id, text) => {
        setEditingId(id);
        setEditText(text);
      }}
      onEditText={setEditText}
      onEditEnd={() => { setEditingId(null); }}
      onWrite={(name, value, opts) => {
        getClient()?.writeTag(name, value, { ...opts, screenId: screen.id });
      }}
      onNavigate={props.onNavigate}
      onOpenFaceplate={props.onOpenFaceplate}
      standard={props.standard}
    />
  );
}

interface RuntimeViewProps {
  model: RuntimeModel;
  tags: Readonly<Record<string, HmiTagInfo>>;
  valuesByName: Readonly<Record<string, TagValue>>;
  present: ReadonlySet<string>;
  connected: boolean;
  nowMs: number;
  lang: Lang;
  armedId: string | null;
  armedAt: number;
  editingId: string | null;
  editText: string;
  onArm: (id: string) => void;
  onDisarm: () => void;
  onEditStart: (id: string, text: string) => void;
  onEditText: (text: string) => void;
  onEditEnd: () => void;
  onWrite: (name: string, value: TagValue, opts?: { momentary?: boolean; pulseMs?: number }) => void;
  /** Màn hình đích khi nút navigate bấm (undefined = không điều hướng). */
  onNavigate: ((screenId: string) => void) | undefined;
  onOpenFaceplate: ((equipmentId: string) => void) | undefined;
  /** Bảng màu §11.2 (hmi.yaml standard; mặc định 'default'). */
  standard: ('default' | 'isa101') | undefined;
}

function HmiRuntimeView(props: RuntimeViewProps) {
  const { model, lang } = props;
  const states = useMemo(
    () => evaluateScreen(model, props.valuesByName, props.present, props.nowMs),
    [model, props.valuesByName, props.present, props.nowMs],
  );
  const byId = useMemo(() => new Map(states.widgets.map((s) => [s.widgetId, s])), [states]);
  const { w, h } = model.screen.size;

  // Widget trend (P6.4.4): pen tag vẽ từ history API (poll 2s, cửa sổ
  // lùi từ mẫu mới nhất); pen expr chỉ hiện giá trị live trong legend.
  const trendWidgets = useMemo(() => {
    const out: Array<Extract<HmiWidget, { type: 'trend' }>> = [];
    const walk = (widgets: readonly HmiWidget[]): void => {
      for (const widget of widgets) {
        if (widget.type === 'trend') out.push(widget);
        else if (widget.type === 'group') walk(widget.children);
      }
    };
    walk(model.screen.widgets);
    return out;
  }, [model]);
  const [trendSeries, setTrendSeries] = useState<
    Record<string, { fromMs: number; toMs: number; points: Record<string, TrendPoint[]> }>
  >({});
  useEffect(() => {
    if (trendWidgets.length === 0) return;
    let alive = true;
    const load = async (): Promise<void> => {
      try {
        const cfg = await fetchTrendsConfig();
        const toMs = Math.max(0, cfg.stats.maxSimMs ?? 0);
        const next: typeof trendSeries = {};
        for (const widget of trendWidgets) {
          const tagPens = widget.pens.filter((pen) => pen.tag !== undefined);
          const fromMs = Math.max(0, toMs - widget.windowMs);
          const points: Record<string, TrendPoint[]> = {};
          if (tagPens.length > 0) {
            const result = await fetchHistory({
              tags: tagPens.map((pen) => pen.tag as string),
              fromMs,
              toMs,
              maxPoints: 500,
              method: 'lttb',
            });
            for (const pen of tagPens) {
              points[pen.id] = result.series.find((series) => series.tag === pen.tag)?.points ?? [];
            }
          }
          next[widget.id] = { fromMs, toMs, points };
        }
        if (alive) setTrendSeries(next);
      } catch {
        // Giữ đường cũ; mất API thì banner mất kết nối đã lộ ở shell.
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => { alive = false; clearInterval(timer); };
  }, [trendWidgets]);

  const write = (name: string, value: TagValue, opts?: { momentary?: boolean; pulseMs?: number }): void => {
    props.onWrite(name, value, opts);
  };

  const fireButton = (widget: Extract<HmiWidget, { type: 'button' }>, current: TagValue | undefined): void => {
    const action = resolveButtonPress(widget, current);
    if (action.kind === 'write') {
      for (const item of action.writes) {
        write(item.tag, item.value, {
          ...(item.momentary === true ? { momentary: true } : {}),
          ...(item.pulseMs !== undefined ? { pulseMs: item.pulseMs } : {}),
        });
      }
    } else if (action.kind === 'navigate') {
      props.onNavigate?.(action.target);
    }
  };

  // Nút momentary đang giữ (id → widget): nhả đúng 1 lần dù cả pointerup
  // lẫn pointerleave cùng kích hoạt; blur cửa sổ nhả hết (§11.6).
  const heldRef = useRef(new Map<string, Extract<HmiWidget, { type: 'button' }>>());
  const writeRef = useRef(write);
  writeRef.current = write;
  const disarmRef = useRef(props.onDisarm);
  disarmRef.current = props.onDisarm;

  const releaseMomentary = (widget: Extract<HmiWidget, { type: 'button' }>): void => {
    if (!heldRef.current.has(widget.id)) return;
    heldRef.current.delete(widget.id);
    const rel = resolveButtonRelease(widget);
    if (rel.kind === 'write') {
      for (const item of rel.writes) {
        write(item.tag, item.value, { ...(item.momentary === true ? { momentary: true } : {}) });
      }
    }
    props.onDisarm();
  };

  useEffect(() => {
    const onBlur = (): void => {
      for (const widget of heldRef.current.values()) {
        const rel = resolveButtonRelease(widget);
        if (rel.kind === 'write') {
          for (const item of rel.writes) {
            writeRef.current(item.tag, item.value, { ...(item.momentary === true ? { momentary: true } : {}) });
          }
        }
      }
      heldRef.current.clear();
      disarmRef.current();
    };
    window.addEventListener('blur', onBlur);
    return () => { window.removeEventListener('blur', onBlur); };
  }, []);

  const renderWidget = (widget: HmiWidget, state: WidgetRuntimeState | undefined): React.ReactNode => {
    const values = state?.values ?? {};
    const unknown = state?.unknown === true || !props.connected;
    const key = widget.id;
    const unknownMark = unknown ? (
      <text x={widget.x + widget.w - 8} y={widget.y + 12} fontSize={12} fill="var(--hmi-warn)" data-testid={`hmi-unknown-${widget.id}`}>?</text>
    ) : null;

    switch (widget.type) {
      case 'rect': {
        const fill = effectiveFill(widget, values);
        return (
          <g key={key}>
            <rect x={widget.x} y={widget.y} width={widget.w} height={widget.h} fill={tokenColorVar(fill)} stroke={tokenColorVar(widget.stroke)} strokeWidth={widget.strokeWidth} opacity={widget.opacity} />
            {unknownMark}
          </g>
        );
      }
      case 'ellipse': {
        const fill = effectiveFill(widget, values);
        return (
          <g key={key}>
            <ellipse cx={widget.x + widget.w / 2} cy={widget.y + widget.h / 2} rx={widget.w / 2} ry={widget.h / 2} fill={tokenColorVar(fill)} stroke={tokenColorVar(widget.stroke)} strokeWidth={widget.strokeWidth} opacity={widget.opacity} />
            {unknownMark}
          </g>
        );
      }
      case 'line': {
        const stroke = effectiveStroke(widget, values);
        return (
          <g key={key}>
            <line x1={widget.x} y1={widget.y} x2={widget.x + widget.w} y2={widget.y + widget.h} stroke={tokenColorVar(stroke)} strokeWidth={widget.strokeWidth} opacity={widget.opacity} />
            {unknownMark}
          </g>
        );
      }
      case 'polyline': {
        const stroke = effectiveStroke(widget, values);
        const points = widget.points.map((p) => `${String(widget.x + p.x)},${String(widget.y + p.y)}`).join(' ');
        return (
          <g key={key}>
            <polyline points={points} fill="none" stroke={tokenColorVar(stroke)} strokeWidth={widget.strokeWidth} opacity={widget.opacity} />
            {unknownMark}
          </g>
        );
      }
      case 'text': {
        const text = typeof values['textExpr'] === 'string' ? values['textExpr'] : widget.text;
        const anchor = widget.align === 'center' ? 'middle' : widget.align === 'right' ? 'end' : 'start';
        const tx = widget.align === 'center' ? widget.x + widget.w / 2 : widget.align === 'right' ? widget.x + widget.w : widget.x;
        return (
          <g key={key}>
            <text x={tx} y={widget.y + widget.fontSize} fontSize={widget.fontSize} textAnchor={anchor} fontWeight={widget.fontWeight} fill={tokenColorVar(widget.fill)} opacity={widget.opacity}>
              {text}
            </text>
            {unknownMark}
          </g>
        );
      }
      case 'lamp': {
        const on = values['on'] === true;
        const blink = values['blinkWhen'] === true;
        const fill = on ? widget.onColor : widget.offColor;
        const shape = widget.shape === 'square' ? (
          <rect x={widget.x} y={widget.y} width={widget.w} height={widget.h} fill={tokenColorVar(fill)} stroke={tokenColorVar('token:border')} strokeWidth={1} />
        ) : (
          <circle cx={widget.x + widget.w / 2} cy={widget.y + widget.h / 2} r={Math.min(widget.w, widget.h) / 2} fill={tokenColorVar(fill)} stroke={tokenColorVar('token:border')} strokeWidth={1} />
        );
        return (
          <g key={key} className={blink ? 'hmi-blink' : undefined}>
            {shape}
            {unknownMark}
          </g>
        );
      }
      case 'bar': {
        const value = typeof values['value'] === 'number' ? values['value'] : 0;
        const frac = Math.min(1, Math.max(0, widget.max === widget.min ? 0 : (value - widget.min) / (widget.max - widget.min)));
        const fillW = widget.orientation === 'horizontal' ? widget.w * frac : widget.w;
        const fillH = widget.orientation === 'horizontal' ? widget.h : widget.h * frac;
        const fillX = widget.x;
        const fillY = widget.orientation === 'horizontal' ? widget.y : widget.y + widget.h - fillH;
        return (
          <g key={key}>
            <rect x={widget.x} y={widget.y} width={widget.w} height={widget.h} fill={tokenColorVar('token:bg')} stroke={tokenColorVar('token:border')} strokeWidth={1} />
            <rect x={fillX} y={fillY} width={fillW} height={fillH} fill={tokenColorVar('token:accent')} />
            {widget.showValue ? (
              <text x={widget.x + widget.w / 2} y={widget.y + widget.h / 2 + 4} fontSize={12} textAnchor="middle" fill={tokenColorVar('token:fg')}>
                {formatNumericValue(value, 0, widget.unit)}
              </text>
            ) : null}
            {unknownMark}
          </g>
        );
      }
      case 'symbol': {
        const symbol = model.symbols[widget.symbol];
        if (symbol === undefined) return null;
        const nodes = parseSymbolSvgNodes(symbol.svg);
        if (nodes === undefined) return null;
        const dyn = applySymbolDynamics(nodes, {
          state: state?.symbolState ?? symbol.states[symbol.states.length - 1]?.name ?? 'stopped',
          inputs: state?.symbolInputs ?? {},
          nowMs: props.nowMs,
          centerX: widget.w / 2,
          centerY: widget.h / 2,
        });
        return (
          <g key={key} transform={`translate(${String(widget.x)} ${String(widget.y)}) scale(${String(widget.w / symbol.size.w)} ${String(widget.h / symbol.size.h)})`}>
            {dyn.map((node, i) => (typeof node === 'string' ? node : renderSvgNode(node, `${key}-${String(i)}`)))}
            {unknownMark}
          </g>
        );
      }
      case 'trend': {
        const data = trendSeries[widget.id];
        const fromMs = data?.fromMs ?? 0;
        const toMs = Math.max(data?.toMs ?? widget.windowMs, fromMs + 1);
        const pointsByPenId = data?.points ?? {};
        const ranges = computeTrendRanges(widget.pens, pointsByPenId);
        const plot = { width: widget.w, height: Math.max(10, widget.h - 28), fromMs, toMs };
        return (
          <g key={key} transform={`translate(${String(widget.x)} ${String(widget.y)})`} data-testid={`hmi-trend-${widget.id}`}>
            <rect x={0} y={0} width={widget.w} height={widget.h} fill={tokenColorVar('token:bg')} stroke={tokenColorVar('token:border')} strokeWidth={1} />
            {widget.title !== undefined && (
              <text x={8} y={16} fontSize={13} fontWeight="bold" fill={tokenColorVar('token:fg')}>{widget.title}</text>
            )}
            <g transform={`translate(0 ${String(widget.title !== undefined ? 20 : 4)})`}>
              {widget.pens.map((pen) => (
                <path
                  key={pen.id}
                  d={trendPath(plot, ranges[pen.id] ?? [0, 1], pointsByPenId[pen.id] ?? [], pen.style)}
                  fill="none"
                  stroke={tokenColorVar(pen.color)}
                  strokeWidth={2}
                />
              ))}
            </g>
            <text x={8} y={widget.h - 8} fontSize={11} fill={tokenColorVar('token:muted')}>
              {widget.pens.map((pen, i) => {
                const live = pen.expr !== undefined ? values[`pens[${String(i)}].expr`] : undefined;
                return `${pen.label}${pen.expr !== undefined ? `=${live === undefined ? '?' : String(live)}` : ''}`;
              }).join(' · ')}
            </text>
            {unknownMark}
          </g>
        );
      }
      case 'group': {
        return (
          <g key={key} transform={`translate(${String(widget.x)} ${String(widget.y)})`}>
            {widget.children.map((child) => renderWidget(child, byId.get(child.id)))}
          </g>
        );
      }
      case 'button':
      case 'numeric':
        // Điều khiển HTML phủ lên trên SVG (định vị theo % kích thước màn hình).
        return null;
      default:
        return null;
    }
  };

  const htmlControls = (
    widgets: readonly HmiWidget[],
    positions: ReadonlyMap<string, { x: number; y: number }>,
  ): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    for (const widget of widgets) {
      if (widget.type === 'group') {
        out.push(...htmlControls(widget.children, positions));
        continue;
      }
      const state = byId.get(widget.id);
      const unknown = state?.unknown === true || !props.connected;
      const pos = positions.get(widget.id) ?? { x: widget.x, y: widget.y };
      const left = `${String((pos.x / w) * 100)}%`;
      const top = `${String((pos.y / h) * 100)}%`;
      const width = `${String((widget.w / w) * 100)}%`;
      const height = `${String((widget.h / h) * 100)}%`;
      if (widget.type === 'symbol' && widget.onClick !== undefined) {
        const onClick = widget.onClick;
        const label = widget.label ?? widget.equipment ?? widget.symbol;
        out.push(
          <button
            key={widget.id}
            type="button"
            data-testid={`hmi-symbol-click-${widget.id}`}
            aria-label={label}
            disabled={!props.connected && 'write' in onClick}
            style={{ position: 'absolute', left, top, width, height, background: 'transparent', border: 'none', cursor: 'pointer' }}
            title={label}
            onClick={() => {
              if ('navigate' in onClick) {
                props.onNavigate?.(onClick.navigate);
              } else if ('openFaceplate' in onClick) {
                const target = onClick.openFaceplate === true ? widget.equipment : onClick.openFaceplate;
                if (target !== undefined) props.onOpenFaceplate?.(target);
              } else {
                write(onClick.write.tag, onClick.write.value);
              }
            }}
          />,
        );
      } else if (widget.type === 'button') {
        const enabled = state?.values['enabled'] !== false;
        const active = state?.values['activeWhen'] === true;
        const current = widget.tag !== undefined ? props.valuesByName[widget.tag] : undefined;
        const armed = props.armedId === widget.id;
        const armedReady = armed && Date.now() - props.armedAt >= 300;
        const label = widget.label ?? widget.id;
        out.push(
          <button
            key={widget.id}
            type="button"
            data-testid={`hmi-button-${widget.id}`}
            disabled={!enabled || !props.connected || (widget.confirm === true && armed && !armedReady)}
            className={active ? 'hmi-button-active' : undefined}
            style={{ position: 'absolute', left, top, width, height }}
            title={unknown ? t(lang, 'hmi.unknown') : widget.tag ?? ''}
            onPointerDown={(e) => {
              e.preventDefault();
              if (!enabled || !props.connected) return;
              if (widget.confirm === true && !armed) {
                props.onArm(widget.id);
                return;
              }
              if (widget.mode === 'momentary') {
                heldRef.current.set(widget.id, widget);
                fireButton(widget, current);
              }
            }}
            onPointerUp={() => {
              if (widget.mode === 'momentary' && (widget.confirm !== true || armed)) {
                releaseMomentary(widget);
              }
            }}
            onPointerCancel={() => {
              if (widget.mode === 'momentary' && (widget.confirm !== true || armed)) {
                releaseMomentary(widget);
              }
            }}
            onPointerLeave={() => {
              if (widget.mode === 'momentary' && (widget.confirm !== true || armed)) {
                releaseMomentary(widget);
              }
            }}
            onClick={() => {
              if (widget.mode === 'momentary') return; // đã xử lý ở pointerdown/up
              if (widget.confirm === true && !armed) {
                props.onArm(widget.id);
                return;
              }
              if (widget.confirm === true && !armedReady) return;
              props.onDisarm();
              fireButton(widget, current);
            }}
          >
            {armed ? t(lang, 'hmi.confirm.sure') : label}
            {unknown ? ' ?' : ''}
          </button>,
        );
      } else if (widget.type === 'numeric') {
        const value = state?.values['value'];
        const tagType = widget.tag !== undefined ? props.tags[widget.tag]?.type : undefined;
        const editing = props.editingId === widget.id;
        out.push(
          <div key={widget.id} data-testid={`hmi-numeric-${widget.id}`} style={{ position: 'absolute', left, top, width, height }} title={unknown ? t(lang, 'hmi.unknown') : widget.tag ?? ''}>
            {editing ? (
              <input
                autoFocus
                value={props.editText}
                data-testid={`hmi-numeric-input-${widget.id}`}
                onChange={(e) => { props.onEditText(e.target.value); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const r = resolveNumericInput(widget, tagType, props.editText);
                    if (r.ok) write(widget.tag ?? '', r.value);
                    props.onEditEnd();
                  } else if (e.key === 'Escape') {
                    props.onEditEnd();
                  }
                }}
                onBlur={() => { props.onEditEnd(); }}
              />
            ) : (
              <button
                type="button"
                data-testid={`hmi-numeric-value-${widget.id}`}
                disabled={widget.mode !== 'input' || !props.connected}
                onClick={() => {
                  if (widget.mode === 'input') {
                    props.onEditStart(widget.id, typeof value === 'number' ? String(value) : '');
                  }
                }}
              >
                {formatNumericValue(typeof value === 'number' ? value : defaultTagValue('number'), widget.decimals, widget.unit)}
                {unknown ? ' ?' : ''}
              </button>
            )}
          </div>,
        );
      }
    }
    return out;
  };

  return (
    <div
      data-testid="hmi-runtime"
      className={props.standard === 'isa101' ? 'hmi-standard-isa101' : undefined}
      style={{ position: 'relative', width: '100%', aspectRatio: `${String(w)} / ${String(h)}` }}
    >
      {!props.connected ? (
        <div data-testid="hmi-stale" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2 }}>
          {t(lang, 'hmi.stale')}
        </div>
      ) : null}
      <svg viewBox={`0 0 ${String(w)} ${String(h)}`} width="100%" height="100%" style={{ display: 'block' }}>
        <rect x={0} y={0} width={w} height={h} fill={tokenColorVar('token:bg')} />
        {model.screen.widgets.map((widget) => renderWidget(widget, byId.get(widget.id)))}
      </svg>
      {htmlControls(model.screen.widgets, htmlControlAbsolutePositions(model.screen.widgets))}
    </div>
  );
}
