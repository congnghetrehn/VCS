// Logic thuần Model Studio canvas — @vcs/web (P6.5.3 Q1=A,
// docs/plans/P6.5.3.md mục 3.1): thao tác định nghĩa đồ thị
// (thêm/xóa/nhân bản/nối cổng kiểm đơn vị/params validate/output/
// input), undo/redo, auto-layout phân lớp, serialize YAML tất định.
// Không React/DOM/Node để test đơn vị; catalog khối + đơn vị suy do
// server cấp qua DTO (một nguồn BLOCK_SPECS), server vẫn là trọng
// tài validate khi lưu (PRC-E010/E011/E012/finite/DoS).

import {
  PROCESS_NAME_RE,
  PROCESS_UNIT_RE,
  type ProcessBlockCatalogDto,
  type ProcessBlockDef,
  type ProcessGraphDef,
  type ProcessParamValue,
} from '@vcs/schemas';

export type StudioDef = ProcessGraphDef;
export type StudioCatalog = readonly ProcessBlockCatalogDto[];
/** blockId -> output -> đơn vị suy được (server compile). */
export type OutputUnits = Readonly<Record<string, Readonly<Record<string, string>>>>;

export function cloneDef(def: StudioDef): StudioDef {
  return JSON.parse(JSON.stringify(def)) as StudioDef;
}

/** Trần tọa độ layout server chấp nhận (schema/compile PRC-E006). */
export const MAX_LAYOUT_COORD = 100_000;

/**
 * Kẹp tọa độ canvas vào trần layout: vị trí không hữu hạn (kéo/thả
 * hỏng) về mặc định, khổng lồ kẹp biên — canvas không sinh layout
 * mà serialize ném lỗi hoặc server từ chối 422 khi lưu.
 */
function clampPos(pos: { x: number; y: number }): { x: number; y: number } {
  const clamp = (v: number): number =>
    Number.isFinite(v)
      ? Math.max(-MAX_LAYOUT_COORD, Math.min(MAX_LAYOUT_COORD, Math.round(v)))
      : 40;
  return { x: clamp(pos.x), y: clamp(pos.y) };
}

/** Bản sao record bỏ một khóa động (không delete tại chỗ). */
function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

/** Đồ thị khởi đầu khi chưa có process.yaml (engineer tạo từ canvas). */
export function emptyStudioDef(): StudioDef {
  return {
    kind: 'processGraph',
    version: 1,
    stepMs: 100,
    seed: 1,
    inputs: [{ name: 'feed', unit: 'mbar' }],
    blocks: [
      { id: 'g1', type: 'Gain', in: 'input:feed', params: { k: 1 }, unit: 'mbar' },
    ],
    outputs: [{ name: 'pressure', from: 'g1.out', unit: 'mbar' }],
    layout: { blocks: { g1: { x: 40, y: 40 } } },
  };
}

const ID_PREFIX: Record<string, string> = {
  Gain: 'gain',
  Bias: 'bias',
  Sum: 'sum',
  Product: 'prod',
  Saturation: 'sat',
  RateLimiter: 'rate',
  FirstOrderLag: 'lag',
  SecondOrderLag: 'lag2',
  Integrator: 'int',
  Derivative: 'deriv',
  DeadTime: 'dead',
  Hysteresis: 'hyst',
  Lookup1D: 'lookup',
  PowerLawResistance: 'bed',
  MassBalance: 'mass',
  Splitter: 'split',
  Mixer: 'mix',
  HeatExchangerEffectiveness: 'hx',
  TemperatureMix: 'tmix',
  Switch: 'sw',
  SeededNoise: 'noise',
  Expr: 'expr',
  StateMachine: 'sm',
};

export function nextBlockId(def: StudioDef, type: string): string {
  const prefix = ID_PREFIX[type] ?? 'block';
  const taken = new Set(def.blocks.map((b) => b.id));
  for (let i = 1; i <= 10_000; i += 1) {
    const id = `${prefix}${String(i)}`;
    if (!taken.has(id)) return id;
  }
  return `${prefix}${String(def.blocks.length + 1)}x`;
}

function catalogOf(catalog: StudioCatalog, type: string): ProcessBlockCatalogDto | undefined {
  return catalog.find((c) => c.type === type);
}

/** Thêm khối từ catalog tại vị trí; params mặc định catalog, cổng chưa nối. */
export function addBlock(
  def: StudioDef,
  catalog: StudioCatalog,
  type: ProcessBlockDef['type'],
  pos: { x: number; y: number },
): { def: StudioDef; id: string } {
  const spec = catalogOf(catalog, type);
  const id = nextBlockId(def, type);
  const params: Record<string, ProcessParamValue> = {};
  for (const param of spec?.params ?? []) {
    if (param.default !== undefined) {
      params[param.name] = JSON.parse(JSON.stringify(param.default)) as ProcessParamValue;
    }
  }
  const block: ProcessBlockDef = { id, type };
  if (type === 'Expr') block.expr = '0';
  if (type === 'StateMachine') {
    params['states'] = [{ id: 'S1', output: 0, transitions: [] }];
  }
  if (Object.keys(params).length > 0) block.params = params;
  const next = cloneDef(def);
  next.blocks.push(block);
  next.layout = {
    blocks: {
      ...(next.layout?.blocks ?? {}),
      [id]: clampPos(pos),
    },
  };
  return { def: next, id };
}

const BLOCK_REF_RE = /^([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z][A-Za-z0-9_]*)$/;

/** Tham chiếu `block.output` thuần; input:/@EQ.obs/hằng số trả undefined. */
export function parseBlockRef(
  ref: string | number,
): { blockId: string; output: string } | undefined {
  if (typeof ref !== 'string') return undefined;
  const m = BLOCK_REF_RE.exec(ref);
  if (m === null) return undefined;
  return { blockId: m[1] as string, output: m[2] as string };
}

/** Map cổng đầu vào của khối dạng record (chuẩn hóa dạng chuỗi một cổng). */
export function blockInputMap(
  block: ProcessBlockDef,
  catalog: StudioCatalog,
): Record<string, string | number> {
  if (block.in === undefined) return {};
  if (typeof block.in === 'object') return { ...block.in };
  const spec = catalogOf(catalog, block.type);
  const port = spec?.inputs[0] ?? 'in';
  return { [port]: block.in };
}

function withInputMap(
  def: StudioDef,
  blockId: string,
  map: Record<string, string | number>,
): StudioDef {
  const next = cloneDef(def);
  const block = next.blocks.find((b) => b.id === blockId);
  if (block === undefined) return next;
  if (Object.keys(map).length === 0) delete block.in;
  else block.in = map;
  return next;
}

/** Xóa khối + nối/output/layout/alarm/trend/link liên quan (undo khôi phục được). */
export function removeBlock(def: StudioDef, catalog: StudioCatalog, id: string): StudioDef {
  const next = cloneDef(def);
  next.blocks = next.blocks.filter((b) => b.id !== id);
  for (const block of next.blocks) {
    let map = blockInputMap(block, catalog);
    let changed = false;
    for (const [port, ref] of Object.entries(map)) {
      if (parseBlockRef(ref)?.blockId === id) {
        map = omitKey(map, port);
        changed = true;
      }
    }
    if (changed) {
      if (Object.keys(map).length === 0) delete block.in;
      else block.in = map;
    }
  }
  const removedOutputs = new Set(
    (next.outputs ?? [])
      .filter((o) => parseBlockRef(o.from)?.blockId === id)
      .map((o) => o.name),
  );
  next.outputs = (next.outputs ?? []).filter((o) => !removedOutputs.has(o.name));
  if (next.outputs.length === 0) delete next.outputs;
  next.links = (next.links ?? []).filter((l) => !removedOutputs.has(l.from));
  if (next.links.length === 0) delete next.links;
  if (next.layout !== undefined) {
    next.layout.blocks = omitKey(next.layout.blocks, id);
    if (Object.keys(next.layout.blocks).length === 0) delete next.layout;
  }
  if (next.shadow !== undefined) {
    if (next.shadow.alarms !== undefined) {
      next.shadow.alarms = next.shadow.alarms.filter(
        (a) => a.target !== id && parseBlockRef(a.target)?.blockId !== id && !removedOutputs.has(a.target),
      );
    }
    if (next.shadow.trend?.probe !== undefined) {
      next.shadow.trend.probe = next.shadow.trend.probe.filter(
        (t) => t !== id && parseBlockRef(t)?.blockId !== id && !removedOutputs.has(t),
      );
    }
  }
  return next;
}

/** Nhân bản khối: id mới, params/expr/unit/nối sao chép, layout lệch 32px. */
export function duplicateBlock(
  def: StudioDef,
  id: string,
): { def: StudioDef; id: string } | undefined {
  const source = def.blocks.find((b) => b.id === id);
  if (source === undefined) return undefined;
  const newId = nextBlockId(def, source.type);
  const next = cloneDef(def);
  const copy = JSON.parse(JSON.stringify(source)) as ProcessBlockDef;
  copy.id = newId;
  next.blocks.push(copy);
  const pos = def.layout?.blocks[id] ?? { x: 40, y: 40 };
  next.layout = {
    blocks: {
      ...(next.layout?.blocks ?? {}),
      [newId]: clampPos({ x: pos.x + 32, y: pos.y + 32 }),
    },
  };
  return { def: next, id: newId };
}

export function moveBlock(
  def: StudioDef,
  id: string,
  pos: { x: number; y: number },
): StudioDef {
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return def;
  const next = cloneDef(def);
  next.layout = {
    blocks: {
      ...(next.layout?.blocks ?? {}),
      [id]: clampPos(pos),
    },
  };
  return next;
}

/** Cặp cổng phải cùng đơn vị theo ngữ nghĩa khối (plan P6.5.2 mục 3.1). */
const UNIT_PAIRS: Record<string, Array<[string, string]>> = {
  Sum: [['a', 'b']],
  Mixer: [['a', 'b']],
  Switch: [['a', 'b']],
  HeatExchangerEffectiveness: [['hotIn', 'coldIn']],
  TemperatureMix: [
    ['flowA', 'flowB'],
    ['tempA', 'tempB'],
  ],
  MassBalance: [['inflow', 'outflow']],
};

/** Khối một cổng giữ nguyên đơn vị đầu vào (so với unit khai của khối). */
const UNIT_PRESERVING = new Set([
  'Gain',
  'Bias',
  'Saturation',
  'RateLimiter',
  'FirstOrderLag',
  'SecondOrderLag',
  'DeadTime',
  'Splitter',
]);

/**
 * Đơn vị kỳ vọng của một cổng đích khi biết chắc: cổng kia của cặp
 * cùng-đơn-vị đang nối từ nguồn có đơn vị suy được, hoặc unit khai
 * của khối giữ-đơn-vị. Chưa biết -> undefined (cho nối, server chốt).
 */
export function expectedPortUnit(
  def: StudioDef,
  catalog: StudioCatalog,
  outputUnits: OutputUnits,
  blockId: string,
  port: string,
): string | undefined {
  const block = def.blocks.find((b) => b.id === blockId);
  if (block === undefined) return undefined;
  const pairs = UNIT_PAIRS[block.type] ?? [];
  for (const [a, b] of pairs) {
    const other = port === a ? b : port === b ? a : undefined;
    if (other === undefined) continue;
    const ref = blockInputMap(block, catalog)[other];
    if (ref === undefined) return undefined;
    const parsed = parseBlockRef(ref);
    if (parsed === undefined) return undefined;
    return outputUnits[parsed.blockId]?.[parsed.output];
  }
  if (UNIT_PRESERVING.has(block.type) && port === 'in') return block.unit;
  return undefined;
}

export type ConnectResult =
  | { ok: true; def: StudioDef }
  | {
      ok: false;
      reason: 'unit' | 'port' | 'block';
      fromUnit?: string;
      toUnit?: string;
    };

/**
 * Nối output -> cổng đầu vào, kiểm đơn vị ngay khi nối: lệch biết
 * chắc thì từ chối (def không đổi), chưa biết đơn vị thì cho nối và
 * server validate lúc lưu là trọng tài PRC-E011.
 */
export function connectPort(
  def: StudioDef,
  catalog: StudioCatalog,
  outputUnits: OutputUnits,
  fromBlock: string,
  fromOutput: string,
  toBlock: string,
  toPort: string,
): ConnectResult {
  const source = def.blocks.find((b) => b.id === fromBlock);
  const target = def.blocks.find((b) => b.id === toBlock);
  if (source === undefined || target === undefined) return { ok: false, reason: 'block' };
  const sourceSpec = catalogOf(catalog, source.type);
  const targetSpec = catalogOf(catalog, target.type);
  if (sourceSpec !== undefined && !sourceSpec.outputs.includes(fromOutput)) {
    return { ok: false, reason: 'port' };
  }
  const allowedPorts = [
    ...(targetSpec?.inputs ?? []),
    ...(targetSpec?.optionalInputs ?? []),
  ];
  if (target.type !== 'Expr' && !allowedPorts.includes(toPort)) {
    return { ok: false, reason: 'port' };
  }
  if (target.type === 'Expr' && !PROCESS_NAME_RE.test(toPort)) {
    return { ok: false, reason: 'port' };
  }
  const fromUnit = outputUnits[fromBlock]?.[fromOutput];
  const toUnit = expectedPortUnit(def, catalog, outputUnits, toBlock, toPort);
  if (fromUnit !== undefined && toUnit !== undefined && fromUnit !== toUnit) {
    return { ok: false, reason: 'unit', fromUnit, toUnit };
  }
  const map = blockInputMap(target, catalog);
  map[toPort] = `${fromBlock}.${fromOutput}`;
  return { ok: true, def: withInputMap(def, toBlock, map) };
}

/** Đặt/gỡ nguồn cổng tường minh (hằng số/input:name/@EQ.obs/block.output). */
export function setPortSource(
  def: StudioDef,
  catalog: StudioCatalog,
  blockId: string,
  port: string,
  source: string | number | undefined,
): StudioDef {
  const block = def.blocks.find((b) => b.id === blockId);
  if (block === undefined) return def;
  const current = blockInputMap(block, catalog);
  const map =
    source === undefined ? omitKey(current, port) : { ...current, [port]: source };
  return withInputMap(def, blockId, map);
}

export interface ParamValidation {
  value?: ProcessParamValue;
  /** Mã lỗi ngắn cho UI dịch: finite|range|boolean|table|states|expr|duration. */
  error?: string;
}

const DURATION_RE = /^\d+(?:\.\d+)?(ms|s|m)$/;
const GLOBAL_REF_RE = /^\$[A-Za-z][A-Za-z0-9_]{0,63}$/;

/**
 * Validate một param từ text inspector theo ParamSpec catalog.
 * `$param`/duration giữ dạng chuỗi (không resolve lặng); số phải hữu
 * hạn + trong range; bảng Lookup1D x tăng nghiêm ngặt; states đúng
 * hình dạng tối thiểu. Server vẫn validate đầy đủ khi lưu.
 */
export function validateParamText(
  spec: ProcessBlockCatalogDto['params'][number],
  raw: string,
): ParamValidation {
  const text = raw.trim();
  switch (spec.kind) {
    case 'number': {
      if (GLOBAL_REF_RE.test(text)) return { value: text };
      if (spec.duration === true && DURATION_RE.test(text)) return { value: text };
      if (text === '' || !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text)) {
        return { error: spec.duration === true ? 'duration' : 'finite' };
      }
      const value = Number(text);
      if (!Number.isFinite(value)) return { error: 'finite' };
      if (spec.min !== undefined) {
        if (spec.exclusiveMin === true ? value <= spec.min : value < spec.min) {
          return { error: 'range' };
        }
      }
      if (spec.max !== undefined && value > spec.max) return { error: 'range' };
      return { value };
    }
    case 'boolean': {
      if (text === 'true') return { value: true };
      if (text === 'false') return { value: false };
      return { error: 'boolean' };
    }
    case 'table': {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        return { error: 'table' };
      }
      if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > 1000) {
        return { error: 'table' };
      }
      const table: Array<[number, number]> = [];
      for (const pair of parsed) {
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          typeof pair[0] !== 'number' ||
          typeof pair[1] !== 'number' ||
          !Number.isFinite(pair[0]) ||
          !Number.isFinite(pair[1])
        ) {
          return { error: 'table' };
        }
        const prev = table[table.length - 1];
        if (prev !== undefined && pair[0] <= prev[0]) return { error: 'table' };
        table.push([pair[0], pair[1]]);
      }
      return { value: table };
    }
    case 'states': {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        return { error: 'states' };
      }
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 64) {
        return { error: 'states' };
      }
      for (const state of parsed) {
        if (typeof state !== 'object' || state === null) return { error: 'states' };
        const rec = state as Record<string, unknown>;
        if (
          typeof rec['id'] !== 'string' ||
          !PROCESS_NAME_RE.test(rec['id']) ||
          typeof rec['output'] !== 'number' ||
          !Number.isFinite(rec['output'])
        ) {
          return { error: 'states' };
        }
        const transitions = rec['transitions'];
        if (transitions !== undefined) {
          if (!Array.isArray(transitions) || transitions.length > 256) {
            return { error: 'states' };
          }
          for (const tr of transitions) {
            if (typeof tr !== 'object' || tr === null) return { error: 'states' };
            const trec = tr as Record<string, unknown>;
            if (
              typeof trec['when'] !== 'string' ||
              trec['when'].length < 1 ||
              trec['when'].length > 2000 ||
              typeof trec['to'] !== 'string' ||
              !PROCESS_NAME_RE.test(trec['to'])
            ) {
              return { error: 'states' };
            }
          }
        }
      }
      return { value: parsed as ProcessParamValue };
    }
    case 'expr': {
      if (text.length < 1 || text.length > 2000) return { error: 'expr' };
      return { value: text };
    }
  }
}

export function setBlockParam(
  def: StudioDef,
  blockId: string,
  name: string,
  value: ProcessParamValue | undefined,
): StudioDef {
  const next = cloneDef(def);
  const block = next.blocks.find((b) => b.id === blockId);
  if (block === undefined) return next;
  const current = { ...(block.params ?? {}) };
  const params =
    value === undefined ? omitKey(current, name) : { ...current, [name]: value };
  if (Object.keys(params).length === 0) delete block.params;
  else block.params = params;
  return next;
}

export function setBlockExpr(def: StudioDef, blockId: string, expr: string): StudioDef {
  const next = cloneDef(def);
  const block = next.blocks.find((b) => b.id === blockId);
  if (block !== undefined) block.expr = expr;
  return next;
}

/** Đặt unit khai của khối; chuỗi rỗng gỡ khai. Sai regex trả undefined. */
export function setBlockUnit(
  def: StudioDef,
  blockId: string,
  unit: string,
): StudioDef | undefined {
  const text = unit.trim();
  if (text !== '' && !PROCESS_UNIT_RE.test(text)) return undefined;
  const next = cloneDef(def);
  const block = next.blocks.find((b) => b.id === blockId);
  if (block === undefined) return next;
  if (text === '') delete block.unit;
  else block.unit = text;
  return next;
}

export function addOutput(
  def: StudioDef,
  name: string,
  from: string,
  unit: string,
): StudioDef | undefined {
  if (!PROCESS_NAME_RE.test(name) || !PROCESS_UNIT_RE.test(unit.trim())) return undefined;
  if ((def.outputs ?? []).some((o) => o.name === name)) return undefined;
  if (parseBlockRef(from) === undefined) return undefined;
  const next = cloneDef(def);
  next.outputs = [...(next.outputs ?? []), { name, from, unit: unit.trim() }];
  return next;
}

export function removeOutput(def: StudioDef, name: string): StudioDef {
  const next = cloneDef(def);
  next.outputs = (next.outputs ?? []).filter((o) => o.name !== name);
  if (next.outputs.length === 0) delete next.outputs;
  next.links = (next.links ?? []).filter((l) => l.from !== name);
  if (next.links.length === 0) delete next.links;
  return next;
}

export function addDeclaredInput(
  def: StudioDef,
  name: string,
  unit: string,
): StudioDef | undefined {
  if (!PROCESS_NAME_RE.test(name) || !PROCESS_UNIT_RE.test(unit.trim())) return undefined;
  if ((def.inputs ?? []).some((i) => i.name === name)) return undefined;
  const next = cloneDef(def);
  next.inputs = [...(next.inputs ?? []), { name, unit: unit.trim() }];
  return next;
}

export function removeDeclaredInput(
  def: StudioDef,
  catalog: StudioCatalog,
  name: string,
): StudioDef {
  let next = cloneDef(def);
  next.inputs = (next.inputs ?? []).filter((i) => i.name !== name);
  if (next.inputs.length === 0) delete next.inputs;
  for (const block of [...next.blocks]) {
    let map = blockInputMap(block, catalog);
    let changed = false;
    for (const [port, ref] of Object.entries(map)) {
      if (ref === `input:${name}`) {
        map = omitKey(map, port);
        changed = true;
      }
    }
    if (changed) next = withInputMap(next, block.id, map);
  }
  return next;
}

/**
 * Auto-layout phân lớp: độ sâu = đường dài nhất từ khối nguồn (lặp
 * tới ổn định, trần số khối vòng cho vòng qua khối trạng thái),
 * x theo lớp, y theo thứ tự khai báo trong lớp. Tất định.
 */
export function autoLayout(
  def: StudioDef,
  catalog: StudioCatalog,
): Record<string, { x: number; y: number }> {
  const depth = new Map<string, number>(def.blocks.map((b) => [b.id, 0]));
  for (let pass = 0; pass < def.blocks.length + 1; pass += 1) {
    let changed = false;
    for (const block of def.blocks) {
      for (const ref of Object.values(blockInputMap(block, catalog))) {
        const parsed = parseBlockRef(ref);
        if (parsed === undefined || parsed.blockId === block.id) continue;
        const candidate = (depth.get(parsed.blockId) ?? 0) + 1;
        if (candidate > (depth.get(block.id) ?? 0) && candidate <= def.blocks.length) {
          depth.set(block.id, candidate);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  const perLayer = new Map<number, number>();
  const placement = def.blocks.map((block) => {
    const layer = depth.get(block.id) ?? 0;
    const index = perLayer.get(layer) ?? 0;
    perLayer.set(layer, index + 1);
    return { id: block.id, layer, index };
  });
  // Chuỗi 500 khối: bước cố định 240 đẩy x vượt trần layout 100.000
  // (server 422 khi lưu) — thu bước theo số lớp/hàng để luôn trong trần.
  const maxLayer = Math.max(0, ...placement.map((pl) => pl.layer));
  const maxIndex = Math.max(0, ...placement.map((pl) => pl.index));
  const stepX = maxLayer === 0 ? 240 : Math.min(240, Math.floor(99_960 / maxLayer));
  const stepY = maxIndex === 0 ? 150 : Math.min(150, Math.floor(99_960 / maxIndex));
  const layout: Record<string, { x: number; y: number }> = {};
  for (const pl of placement) {
    layout[pl.id] = clampPos({ x: 40 + pl.layer * stepX, y: 40 + pl.index * stepY });
  }
  return layout;
}

export function applyAutoLayout(def: StudioDef, catalog: StudioCatalog): StudioDef {
  const next = cloneDef(def);
  next.layout = { blocks: autoLayout(def, catalog) };
  return next;
}

/** Vị trí hiển thị từng khối: layout đã lưu, thiếu thì auto-layout bổ sung. */
export function studioPositions(
  def: StudioDef,
  catalog: StudioCatalog,
): Record<string, { x: number; y: number }> {
  const auto = autoLayout(def, catalog);
  const out: Record<string, { x: number; y: number }> = {};
  for (const block of def.blocks) {
    out[block.id] = def.layout?.blocks[block.id] ?? auto[block.id] ?? { x: 40, y: 40 };
  }
  return out;
}

// ---- Undo/redo ----

export const MAX_STUDIO_HISTORY = 100;

export interface StudioHistory {
  past: StudioDef[];
  present: StudioDef;
  future: StudioDef[];
}

export function createHistory(def: StudioDef): StudioHistory {
  return { past: [], present: cloneDef(def), future: [] };
}

export function pushHistory(history: StudioHistory, next: StudioDef): StudioHistory {
  const past = [...history.past, history.present].slice(-MAX_STUDIO_HISTORY);
  return { past, present: cloneDef(next), future: [] };
}

export function undoHistory(history: StudioHistory): StudioHistory {
  const prev = history.past[history.past.length - 1];
  if (prev === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: prev,
    future: [history.present, ...history.future].slice(0, MAX_STUDIO_HISTORY),
  };
}

export function redoHistory(history: StudioHistory): StudioHistory {
  const next = history.future[0];
  if (next === undefined) return history;
  return {
    past: [...history.past, history.present].slice(-MAX_STUDIO_HISTORY),
    present: next,
    future: history.future.slice(1),
  };
}

// ---- Serialize YAML tất định ----

function flowValue(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`serialize process.yaml: số không hữu hạn ${String(value)}`);
    }
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return `[${value.map((v) => flowValue(v)).join(', ')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${PROCESS_NAME_RE.test(k) ? k : JSON.stringify(k)}: ${flowValue(v)}`);
    return `{ ${entries.join(', ')} }`;
  }
  throw new Error(`serialize process.yaml: giá trị không hỗ trợ ${String(value)}`);
}

/**
 * Serialize def -> YAML tất định theo thứ tự trường cố định. Chuỗi
 * luôn quote kép kiểu JSON (hợp lệ YAML, escape đủ kể cả chuỗi độc
 * `<script>`/`=cmd`/xuống dòng trong title/note/message).
 */
export function serializeProcessYaml(def: StudioDef): string {
  const lines: string[] = [];
  if (def.kind !== undefined) lines.push(`kind: ${flowValue(def.kind)}`);
  lines.push(`version: ${flowValue(def.version)}`);
  if (def.title !== undefined) lines.push(`title: ${flowValue(def.title)}`);
  if (def.note !== undefined) lines.push(`note: ${flowValue(def.note)}`);
  if (def.stepMs !== undefined) lines.push(`stepMs: ${flowValue(def.stepMs)}`);
  if (def.seed !== undefined) lines.push(`seed: ${flowValue(def.seed)}`);
  if (def.params !== undefined && Object.keys(def.params).length > 0) {
    lines.push(`params: ${flowValue(def.params)}`);
  }
  if (def.inputs !== undefined && def.inputs.length > 0) {
    lines.push('inputs:');
    for (const input of def.inputs) lines.push(`  - ${flowValue(input)}`);
  }
  lines.push('blocks:');
  for (const block of def.blocks) {
    lines.push(`  - id: ${flowValue(block.id)}`);
    lines.push(`    type: ${flowValue(block.type)}`);
    if (block.in !== undefined) lines.push(`    in: ${flowValue(block.in)}`);
    if (block.params !== undefined && Object.keys(block.params).length > 0) {
      lines.push(`    params: ${flowValue(block.params)}`);
    }
    if (block.expr !== undefined) lines.push(`    expr: ${flowValue(block.expr)}`);
    if (block.unit !== undefined) lines.push(`    unit: ${flowValue(block.unit)}`);
  }
  if (def.outputs !== undefined && def.outputs.length > 0) {
    lines.push('outputs:');
    for (const output of def.outputs) lines.push(`  - ${flowValue(output)}`);
  }
  if (def.links !== undefined && def.links.length > 0) {
    lines.push('links:');
    for (const link of def.links) lines.push(`  - ${flowValue(link)}`);
  }
  if (def.shadow !== undefined) {
    lines.push('shadow:');
    const shadow = def.shadow;
    if (shadow.enabled !== undefined) lines.push(`  enabled: ${flowValue(shadow.enabled)}`);
    if (shadow.stepMs !== undefined) lines.push(`  stepMs: ${flowValue(shadow.stepMs)}`);
    if (shadow.inputs !== undefined && shadow.inputs.length > 0) {
      lines.push('  inputs:');
      for (const input of shadow.inputs) lines.push(`    - ${flowValue(input)}`);
    }
    if (shadow.alarms !== undefined && shadow.alarms.length > 0) {
      lines.push('  alarms:');
      for (const alarm of shadow.alarms) lines.push(`    - ${flowValue(alarm)}`);
    }
    if (shadow.trend !== undefined) lines.push(`  trend: ${flowValue(shadow.trend)}`);
  }
  if (def.layout !== undefined && Object.keys(def.layout.blocks).length > 0) {
    lines.push(`layout: ${flowValue(def.layout)}`);
  }
  return `${lines.join('\n')}\n`;
}
