// Compile + engine đồ thị process — @vcs/process (M6 §11.1, P6.5.2 Q1,
// docs/plans/P6.5.2.md mục 3.1–3.2). Bước 3 pha tất định: đại số với
// đầu ra trạng thái bước trước -> cập nhật khối trạng thái -> đại số
// lại với đầu ra mới. Vòng đại số thuần PRC-E010; vòng qua khối trạng
// thái hợp lệ (trễ một bước ở đường đại số vào khối trạng thái).
// Không I/O, không wall-clock/Math.random; trạng thái JSON snapshot.

import type { CompiledExpr } from '@vcs/expr';
import {
  processDiag,
  processGraphSchema,
  type Diagnostic,
  type ProcessBlockDef,
  type ProcessBlockType,
  type ProcessGraphDef,
  type StateMachineStateDef,
  type TagValue,
} from '@vcs/schemas';
import { BLOCK_SPECS, clamp, hashString32, rngNext, type ParamSpec } from './blocks.js';
import { compilePureExpr, evaluatePureExpr } from './expr-util.js';
import { parseSafeYamlWithSchema } from './yaml-safe.js';

export const MAX_PROCESS_BLOCKS = 500;
export const MAX_PROCESS_STEPS = 100_000;
export const MAX_PROCESS_BLOCK_STEPS = 5_000_000;
export const MAX_PROCESS_SAMPLES = 10_000;
/** Tổng ký tự biểu thức trong một đồ thị (chống compile DoS, PRC-E006). */
export const MAX_PROCESS_EXPR_CHARS = 100_000;
/** Tổng điểm series một lượt chạy (PRC-E006). */
export const MAX_PROCESS_SERIES_POINTS = 200_000;

export type InputSource =
  | { kind: 'const'; value: number }
  | { kind: 'block'; blockId: string; output: string }
  | { kind: 'external'; name: string }
  | { kind: 'input'; name: string };

export interface CompiledBlock {
  id: string;
  type: ProcessBlockType;
  stateful: boolean;
  index: number;
  inputs: Record<string, InputSource>;
  /** Param đã resolve: số/boolean/bảng/states/chuỗi expr/initState. */
  params: Record<string, unknown>;
  /** Param số của khối Expr (biến hằng trong biểu thức). */
  exprParams: Record<string, number>;
  compiledExpr?: CompiledExpr;
  /** StateMachine: when đã compile theo `${stateId}#${i}`. */
  stateWhens?: Map<string, CompiledExpr>;
  declaredUnit?: string;
  /** Đơn vị suy được từng đầu ra (undefined = không suy được). */
  outputUnits: Record<string, string | undefined>;
  /** Hiển thị DTO: cổng -> tham chiếu dạng chuỗi. */
  inputRefs: Record<string, string>;
}

export interface CompiledProcessGraph {
  def: ProcessGraphDef;
  file: string;
  stepMs: number;
  seed: number;
  blocks: CompiledBlock[];
  byId: Map<string, CompiledBlock>;
  /** Thứ tự topo khối đại số (tie-break thứ tự khai báo). */
  algebraicOrder: CompiledBlock[];
  statefulBlocks: CompiledBlock[];
  outputs: Array<{ name: string; blockId: string; output: string; unit: string }>;
  links: Array<{ to: string; from: string; scale: number; offset: number }>;
  declaredInputs: Array<{ name: string; unit: string; default?: number }>;
  externalInputs: string[];
  /** Trọng số công việc/bước: khối + ký tự biểu thức/16 (trần DoS chạy). */
  workPerStep: number;
  diagnostics: Diagnostic[];
}

export interface CompileGraphResult {
  graph?: CompiledProcessGraph;
  diagnostics: Diagnostic[];
}

const DURATION_RE = /^(\d+(?:\.\d+)?)(ms|s|m)$/;
const CONST_RE = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const BLOCK_REF_RE = /^([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z][A-Za-z0-9_]*)$/;
const EXTERNAL_REF_RE = /^@([A-Za-z][A-Za-z0-9_-]*)\.([A-Za-z][A-Za-z0-9_]*)$/;

/** Duration `500ms|4s|2m` -> giây; undefined nếu không phải duration. */
export function parseDurationS(text: string): number | undefined {
  const m = DURATION_RE.exec(text.trim());
  if (m === null) return undefined;
  const value = Number(m[1]);
  if (!Number.isFinite(value)) return undefined;
  return m[2] === 'ms' ? value / 1000 : m[2] === 'm' ? value * 60 : value;
}

export function parseProcessGraphYaml(
  text: string,
  file = 'plant/process.yaml',
): { def?: ProcessGraphDef; diagnostics: Diagnostic[] } {
  const r = parseSafeYamlWithSchema(text, file, processGraphSchema);
  return r.value !== undefined
    ? { def: r.value, diagnostics: r.diagnostics }
    : { diagnostics: r.diagnostics };
}

function resolveGlobalParams(
  def: ProcessGraphDef,
  file: string,
  diagnostics: Diagnostic[],
): Map<string, number> {
  const out = new Map<string, number>();
  for (const [name, raw] of Object.entries(def.params ?? {})) {
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) {
        diagnostics.push(
          processDiag('PRC-E003', `params.${name} = ${String(raw)} không hữu hạn`, file),
        );
      } else {
        out.set(name, raw);
      }
    } else {
      const dur = parseDurationS(raw);
      if (dur === undefined) {
        diagnostics.push(
          processDiag(
            'PRC-E003',
            `params.${name} = '${raw}' không phải số hay duration (500ms/4s/2m)`,
            file,
          ),
        );
      } else {
        out.set(name, dur);
      }
    }
  }
  return out;
}

function resolveParamValue(
  block: ProcessBlockDef,
  spec: ParamSpec,
  raw: unknown,
  globals: Map<string, number>,
  file: string,
  diagnostics: Diagnostic[],
): unknown {
  const ctx = `khối '${block.id}' (${block.type}) param '${spec.name}'`;
  if (spec.kind === 'number') {
    let value: number | undefined;
    if (typeof raw === 'number') value = raw;
    else if (typeof raw === 'string' && raw.startsWith('$')) {
      value = globals.get(raw.slice(1));
      if (value === undefined) {
        diagnostics.push(
          processDiag('PRC-E003', `${ctx}: tham chiếu '${raw}' không có trong params toàn cục`, file),
        );
        return undefined;
      }
    } else if (typeof raw === 'string' && spec.duration === true) {
      value = parseDurationS(raw);
      if (value === undefined) {
        diagnostics.push(
          processDiag('PRC-E003', `${ctx}: '${raw}' không phải duration (500ms/4s/2m) hay số giây`, file),
        );
        return undefined;
      }
    }
    if (value === undefined || !Number.isFinite(value)) {
      diagnostics.push(
        processDiag('PRC-E003', `${ctx}: cần số hữu hạn${spec.duration === true ? ' hoặc duration' : ''} hoặc $param, nhận ${typeof raw}`, file),
      );
      return undefined;
    }
    if (spec.min !== undefined && (spec.exclusiveMin === true ? value <= spec.min : value < spec.min)) {
      diagnostics.push(
        processDiag('PRC-E003', `${ctx} = ${String(value)} phải ${spec.exclusiveMin === true ? '>' : '>='} ${String(spec.min)}`, file),
      );
      return undefined;
    }
    if (spec.max !== undefined && value > spec.max) {
      diagnostics.push(
        processDiag('PRC-E003', `${ctx} = ${String(value)} phải <= ${String(spec.max)}`, file),
      );
      return undefined;
    }
    return value;
  }
  if (spec.kind === 'boolean') {
    if (typeof raw !== 'boolean') {
      diagnostics.push(processDiag('PRC-E003', `${ctx}: cần boolean, nhận ${typeof raw}`, file));
      return undefined;
    }
    return raw;
  }
  if (spec.kind === 'table') {
    let table: unknown = raw;
    if (typeof raw === 'string') {
      try {
        table = JSON.parse(raw) as unknown;
      } catch {
        diagnostics.push(
          processDiag('PRC-E003', `${ctx}: chuỗi bảng không phải JSON [[x,y],…] hợp lệ`, file),
        );
        return undefined;
      }
    }
    if (
      !Array.isArray(table) ||
      table.length < 2 ||
      table.length > 1000 ||
      !table.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          typeof p[0] === 'number' &&
          typeof p[1] === 'number' &&
          Number.isFinite(p[0]) &&
          Number.isFinite(p[1]),
      )
    ) {
      diagnostics.push(
        processDiag('PRC-E003', `${ctx}: cần bảng [[x,y],…] ít nhất 2 điểm số hữu hạn, tối đa 1000 điểm`, file),
      );
      return undefined;
    }
    const points = table as Array<[number, number]>;
    for (let i = 1; i < points.length; i += 1) {
      if ((points[i]?.[0] ?? 0) <= (points[i - 1]?.[0] ?? 0)) {
        diagnostics.push(
          processDiag('PRC-E003', `${ctx}: x phải tăng nghiêm ngặt (điểm ${String(i)} x=${String(points[i]?.[0])} <= điểm trước)`, file),
        );
        return undefined;
      }
    }
    return points.map((p) => [p[0], p[1]]);
  }
  if (spec.kind === 'states') {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 64) {
      diagnostics.push(
        processDiag('PRC-E003', `${ctx}: cần mảng states 1..64 phần tử {id, output, transitions?}`, file),
      );
      return undefined;
    }
    const states = raw as StateMachineStateDef[];
    const ids = new Set<string>();
    let transitions = 0;
    for (const st of states) {
      if (ids.has(st.id)) {
        diagnostics.push(processDiag('PRC-E003', `${ctx}: trùng id trạng thái '${st.id}'`, file));
        return undefined;
      }
      ids.add(st.id);
      transitions += st.transitions?.length ?? 0;
    }
    if (transitions > 256) {
      diagnostics.push(processDiag('PRC-E006', `${ctx}: ${String(transitions)} chuyển vượt trần 256`, file));
      return undefined;
    }
    for (const st of states) {
      for (const tr of st.transitions ?? []) {
        if (!ids.has(tr.to)) {
          diagnostics.push(
            processDiag('PRC-E002', `${ctx}: trạng thái '${st.id}' chuyển tới '${tr.to}' không tồn tại`, file),
          );
          return undefined;
        }
      }
    }
    return states;
  }
  // expr / initState: chuỗi
  if (typeof raw !== 'string' || raw.length === 0) {
    diagnostics.push(processDiag('PRC-E003', `${ctx}: cần chuỗi không rỗng`, file));
    return undefined;
  }
  return raw;
}

function parseInputRef(
  raw: string | number,
  ctx: string,
  blockIds: Set<string>,
  declaredInputs: Set<string>,
  file: string,
  diagnostics: Diagnostic[],
): { source?: InputSource; external?: string } {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      diagnostics.push(processDiag('PRC-E003', `${ctx}: hằng số ${String(raw)} không hữu hạn`, file));
      return {};
    }
    return { source: { kind: 'const', value: raw } };
  }
  const text = raw.trim();
  if (CONST_RE.test(text)) {
    const value = Number(text);
    if (!Number.isFinite(value)) {
      diagnostics.push(processDiag('PRC-E003', `${ctx}: hằng số '${text}' tràn số không hữu hạn`, file));
      return {};
    }
    return { source: { kind: 'const', value } };
  }
  if (text.startsWith('input:')) {
    const name = text.slice('input:'.length);
    if (!declaredInputs.has(name)) {
      diagnostics.push(
        processDiag('PRC-E002', `${ctx}: 'input:${name}' chưa khai trong inputs[] của process.yaml`, file),
      );
      return {};
    }
    return { source: { kind: 'input', name } };
  }
  const ext = EXTERNAL_REF_RE.exec(text);
  if (ext !== null) {
    const name = `${ext[1] ?? ''}.${ext[2] ?? ''}`;
    return { source: { kind: 'external', name }, external: name };
  }
  const ref = BLOCK_REF_RE.exec(text);
  if (ref !== null) {
    const blockId = ref[1] ?? '';
    const output = ref[2] ?? '';
    if (!blockIds.has(blockId)) {
      diagnostics.push(
        processDiag('PRC-E002', `${ctx}: tham chiếu '${text}' trỏ khối '${blockId}' không tồn tại`, file),
      );
      return {};
    }
    return { source: { kind: 'block', blockId, output } };
  }
  diagnostics.push(
    processDiag(
      'PRC-E002',
      `${ctx}: tham chiếu '${raw}' không hợp lệ (dạng block.output, @EQ.obs, input:name hoặc hằng số)`,
      file,
    ),
  );
  return {};
}

/** Compile đồ thị: kiểm tham chiếu/params/đơn vị/vòng, topo đại số. */
export function compileProcessGraph(
  def: ProcessGraphDef,
  file = 'plant/process.yaml',
): CompileGraphResult {
  const diagnostics: Diagnostic[] = [];
  const err = (code: string, message: string): void => {
    diagnostics.push(processDiag(code, message, file));
  };
  if (def.blocks.length > MAX_PROCESS_BLOCKS) {
    err('PRC-E006', `đồ thị có ${String(def.blocks.length)} khối, vượt trần ${String(MAX_PROCESS_BLOCKS)}`);
  }
  const globals = resolveGlobalParams(def, file, diagnostics);

  const declaredInputs: CompiledProcessGraph['declaredInputs'] = [];
  const declaredInputNames = new Set<string>();
  for (const input of def.inputs ?? []) {
    if (declaredInputNames.has(input.name)) {
      err('PRC-E002', `inputs[] trùng tên '${input.name}'`);
      continue;
    }
    if (input.default !== undefined && !Number.isFinite(input.default)) {
      err('PRC-E003', `inputs[] '${input.name}' default ${String(input.default)} không hữu hạn`);
    }
    declaredInputNames.add(input.name);
    declaredInputs.push({
      name: input.name,
      unit: input.unit,
      ...(input.default !== undefined ? { default: input.default } : {}),
    });
  }

  const blockIds = new Set<string>();
  for (const block of def.blocks) {
    if (blockIds.has(block.id)) err('PRC-E002', `trùng id khối '${block.id}'`);
    blockIds.add(block.id);
  }

  const externalInputs = new Set<string>();
  const blocks: CompiledBlock[] = [];
  let exprChars = 0;

  def.blocks.forEach((block, index) => {
    const spec = BLOCK_SPECS[block.type];
    const ctx = `khối '${block.id}' (${block.type})`;
    // Params
    const params: Record<string, unknown> = {};
    const exprParams: Record<string, number> = {};
    const knownParams = new Map(spec.params.map((p) => [p.name, p]));
    for (const [name, raw] of Object.entries(block.params ?? {})) {
      const paramSpec = knownParams.get(name);
      if (paramSpec === undefined) {
        if (block.type === 'Expr' && typeof raw === 'number') {
          if (!Number.isFinite(raw)) {
            err('PRC-E003', `${ctx}: hằng số biểu thức '${name}' = ${String(raw)} không hữu hạn`);
            continue;
          }
          exprParams[name] = raw;
          continue;
        }
        err(
          'PRC-E003',
          `${ctx}: param lạ '${name}' (khối này nhận: ${spec.params.map((p) => p.name).join(', ') || 'không param'}${block.type === 'Expr' ? ' + hằng số số cho biểu thức' : ''})`,
        );
        continue;
      }
      const value = resolveParamValue(block, paramSpec, raw, globals, file, diagnostics);
      if (value !== undefined) params[name] = value;
    }
    for (const paramSpec of spec.params) {
      if (params[paramSpec.name] !== undefined) continue;
      if (paramSpec.default !== undefined) {
        params[paramSpec.name] =
          paramSpec.kind === 'table'
            ? (paramSpec.default as ReadonlyArray<readonly [number, number]>).map((p) => [p[0], p[1]])
            : paramSpec.default;
      } else if (paramSpec.required === true) {
        err('PRC-E003', `${ctx}: thiếu param bắt buộc '${paramSpec.name}'`);
      }
    }
    // Kiểm chéo params
    const pnum = (name: string): number | undefined =>
      typeof params[name] === 'number' ? params[name] : undefined;
    if (block.type === 'Saturation' || block.type === 'Integrator') {
      const lo = pnum('lo');
      const hi = pnum('hi');
      if (lo !== undefined && hi !== undefined && lo > hi) {
        err('PRC-E003', `${ctx}: lo (${String(lo)}) > hi (${String(hi)})`);
      }
      const init = pnum('init');
      if (block.type === 'Integrator' && init !== undefined && lo !== undefined && hi !== undefined && (init < lo || init > hi)) {
        err('PRC-E003', `${ctx}: init (${String(init)}) ngoài [lo, hi] = [${String(lo)}, ${String(hi)}]`);
      }
    }
    if (block.type === 'Hysteresis') {
      const on = pnum('on');
      const off = pnum('off');
      if (on !== undefined && off !== undefined && on <= off) {
        err('PRC-E003', `${ctx}: on (${String(on)}) phải > off (${String(off)})`);
      }
    }
    if (block.type === 'MassBalance') {
      const capacity = pnum('capacity');
      const init = pnum('init');
      if (capacity !== undefined && init !== undefined && init > capacity) {
        err('PRC-E003', `${ctx}: init (${String(init)}) > capacity (${String(capacity)})`);
      }
    }

    // Đầu vào
    const inputs: Record<string, InputSource> = {};
    const inputRefs: Record<string, string> = {};
    const rawIn = block.in;
    const inMap: Record<string, string | number> =
      rawIn === undefined
        ? {}
        : typeof rawIn === 'object'
          ? rawIn
          : { [spec.inputs[0] ?? 'in']: rawIn };
    const allowedPorts = new Set([...spec.inputs, ...(spec.optionalInputs ?? [])]);
    for (const [port, raw] of Object.entries(inMap)) {
      if (block.type !== 'Expr' && !allowedPorts.has(port)) {
        err(
          'PRC-E002',
          `${ctx}: cổng lạ '${port}' (khối này nhận: ${[...allowedPorts].join(', ') || 'không cổng'})`,
        );
        continue;
      }
      const parsed = parseInputRef(raw, `${ctx} cổng '${port}'`, blockIds, declaredInputNames, file, diagnostics);
      if (parsed.source !== undefined) {
        inputs[port] = parsed.source;
        inputRefs[port] = String(raw);
      }
      if (parsed.external !== undefined) externalInputs.add(parsed.external);
    }
    if (block.type !== 'Expr') {
      for (const port of spec.inputs) {
        if (inputs[port] === undefined && inMap[port] === undefined) {
          err('PRC-E002', `${ctx}: thiếu cổng đầu vào bắt buộc '${port}'`);
        }
      }
    }

    const compiled: CompiledBlock = {
      id: block.id,
      type: block.type,
      stateful: spec.stateful,
      index,
      inputs,
      params,
      exprParams,
      inputRefs,
      outputUnits: {},
      ...(block.unit !== undefined ? { declaredUnit: block.unit } : {}),
    };

    // Expr compile
    if (block.type === 'Expr') {
      const source =
        block.expr ??
        (typeof params.expr === 'string' ? params.expr : undefined);
      if (source === undefined) {
        err('PRC-E003', `${ctx}: thiếu biểu thức (trường expr của khối hoặc params.expr)`);
      } else {
        exprChars += source.length;
        for (const name of Object.keys(exprParams)) {
          if (Object.hasOwn(inputs, name)) {
            err('PRC-E003', `${ctx}: tên '${name}' vừa là cổng đầu vào vừa là hằng số params — đổi tên một phía, không ghi đè lặng`);
          }
        }
        const vars = [
          ...Object.keys(inputs).map((name) => ({ name, type: 'number' as const })),
          ...Object.keys(exprParams).map((name) => ({ name, type: 'number' as const })),
        ];
        const r = compilePureExpr(source, vars, {
          allowExternal: true,
          file,
          context: ctx,
        });
        diagnostics.push(...r.diagnostics);
        for (const ext of r.externalInputs) externalInputs.add(ext);
        if (r.compiled !== undefined) {
          if (r.compiled.type !== 'number') {
            err('PRC-E004', `${ctx}: biểu thức phải cho số, nhận kiểu ${r.compiled.type}`);
          } else {
            compiled.compiledExpr = r.compiled;
          }
        }
      }
    }
    if (block.type !== 'Expr' && block.expr !== undefined) {
      err('PRC-E003', `${ctx}: trường expr chỉ dùng cho khối Expr`);
    }

    // StateMachine compile when + initState
    if (block.type === 'StateMachine' && Array.isArray(params.states)) {
      const states = params.states as StateMachineStateDef[];
      const initState =
        typeof params.initState === 'string' ? params.initState : states[0]?.id;
      if (initState === undefined || !states.some((s) => s.id === initState)) {
        err('PRC-E002', `${ctx}: initState '${String(initState)}' không thuộc states đã khai`);
      } else {
        params.initState = initState;
      }
      const whens = new Map<string, CompiledExpr>();
      states.forEach((st) => {
        (st.transitions ?? []).forEach((tr, i) => {
          exprChars += tr.when.length;
          const r = compilePureExpr(
            tr.when,
            [
              { name: 'input', type: 'number' },
              { name: 'stateTimeS', type: 'number' },
              { name: 'simTimeS', type: 'number' },
            ],
            { allowExternal: true, file, context: `${ctx} trạng thái '${st.id}' chuyển ${String(i)}` },
          );
          diagnostics.push(...r.diagnostics);
          for (const ext of r.externalInputs) externalInputs.add(ext);
          if (r.compiled !== undefined) {
            if (r.compiled.type !== 'bool') {
              err('PRC-E004', `${ctx} trạng thái '${st.id}': when '${tr.when}' phải cho bool, nhận ${r.compiled.type}`);
            } else {
              whens.set(`${st.id}#${String(i)}`, r.compiled);
            }
          }
        });
      });
      compiled.stateWhens = whens;
    }

    blocks.push(compiled);
  });

  if (exprChars > MAX_PROCESS_EXPR_CHARS) {
    err(
      'PRC-E006',
      `tổng ký tự biểu thức ${String(exprChars)} vượt trần ${String(MAX_PROCESS_EXPR_CHARS)} (chống compile/run DoS) — rút gọn biểu thức hoặc chia đồ thị`,
    );
  }
  const byId = new Map(blocks.map((b) => [b.id, b]));

  // Kiểm đầu ra tham chiếu tồn tại
  for (const block of blocks) {
    for (const [port, source] of Object.entries(block.inputs)) {
      if (source.kind !== 'block') continue;
      const target = byId.get(source.blockId);
      if (target === undefined) continue;
      if (!BLOCK_SPECS[target.type].outputs.includes(source.output)) {
        err(
          'PRC-E002',
          `khối '${block.id}' cổng '${port}': khối '${source.blockId}' (${target.type}) không có đầu ra '${source.output}' (có: ${BLOCK_SPECS[target.type].outputs.join(', ')})`,
        );
      }
    }
  }

  // Vòng đại số: chu trình trong đồ thị con khối đại số
  const algebraic = blocks.filter((b) => !b.stateful);
  const algebraicIds = new Set(algebraic.map((b) => b.id));
  const algEdges = new Map<string, string[]>();
  for (const block of algebraic) {
    const deps: string[] = [];
    for (const source of Object.values(block.inputs)) {
      if (source.kind === 'block' && algebraicIds.has(source.blockId) && !deps.includes(source.blockId)) {
        deps.push(source.blockId);
      }
    }
    algEdges.set(block.id, deps);
  }
  const cycle = findCycle(algebraic.map((b) => b.id), algEdges);
  if (cycle !== undefined) {
    err(
      'PRC-E010',
      `vòng đại số ${cycle.join(' -> ')}: chu trình chỉ gồm khối không trạng thái; chèn khối trạng thái (lag/DeadTime/integrator…) vào vòng hoặc cắt vòng`,
    );
  }
  const algebraicOrder = topoOrder(algebraic, algEdges);

  // Đơn vị: lặp suy diễn tới ổn định (vòng qua khối trạng thái)
  deriveUnits(blocks, byId, declaredInputs, file, diagnostics);

  // Outputs + links
  const outputs: CompiledProcessGraph['outputs'] = [];
  const outputNames = new Set<string>();
  for (const output of def.outputs ?? []) {
    if (outputNames.has(output.name)) {
      err('PRC-E002', `outputs[] trùng tên '${output.name}'`);
      continue;
    }
    outputNames.add(output.name);
    if (output.unit === undefined) {
      err('PRC-E011', `output '${output.name}' thiếu unit (đơn vị bắt buộc khai tường minh)`);
    }
    const parsed = parseInputRef(output.from, `output '${output.name}'`, blockIds, declaredInputNames, file, diagnostics);
    if (parsed.external !== undefined) externalInputs.add(parsed.external);
    if (parsed.source?.kind !== 'block') {
      if (parsed.source !== undefined) {
        err('PRC-E002', `output '${output.name}': from phải là block.output, nhận '${output.from}'`);
      }
      continue;
    }
    const target = byId.get(parsed.source.blockId);
    if (target !== undefined && !BLOCK_SPECS[target.type].outputs.includes(parsed.source.output)) {
      err('PRC-E002', `output '${output.name}': khối '${parsed.source.blockId}' không có đầu ra '${parsed.source.output}'`);
      continue;
    }
    const derived = target?.outputUnits[parsed.source.output];
    if (output.unit !== undefined && derived !== undefined && derived !== output.unit) {
      err(
        'PRC-E011',
        `output '${output.name}' khai đơn vị '${output.unit}' nhưng '${output.from}' suy ra '${derived}' (engine không đổi đơn vị lặng, Gain giữ nguyên đơn vị; đổi đơn vị bằng Expr/Product/Lookup1D hệ số tường minh + khai unit đích ở khối đó)`,
      );
    }
    outputs.push({
      name: output.name,
      blockId: parsed.source.blockId,
      output: parsed.source.output,
      unit: output.unit ?? derived ?? '-',
    });
  }
  const links: CompiledProcessGraph['links'] = [];
  for (const link of def.links ?? []) {
    if (!outputNames.has(link.from)) {
      err('PRC-E002', `link tới '${link.to}': from '${link.from}' không phải output đã khai`);
      continue;
    }
    if (!/^[A-Za-z][A-Za-z0-9_-]*\.[A-Za-z][A-Za-z0-9_]*$/.test(link.to)) {
      err('PRC-E002', `link to '${link.to}' phải dạng EQ.role (vd PT01.source)`);
      continue;
    }
    if (
      (link.scale !== undefined && !Number.isFinite(link.scale)) ||
      (link.offset !== undefined && !Number.isFinite(link.offset))
    ) {
      err('PRC-E003', `link tới '${link.to}': scale/offset phải hữu hạn`);
      continue;
    }
    links.push({
      to: link.to,
      from: link.from,
      scale: link.scale ?? 1,
      offset: link.offset ?? 0,
    });
  }

  // Layout canvas (P6.5.3 Q1): chỉ vị trí hiển thị, engine không đọc
  // khi chạy; id lạ/tọa độ hỏng là lỗi tường minh, không bỏ qua lặng
  // (sai chính tả id khối trong layout nghĩa là canvas mất khối đó).
  const layoutBlocks = def.layout?.blocks ?? {};
  if (Object.keys(layoutBlocks).length > MAX_PROCESS_BLOCKS) {
    err(
      'PRC-E006',
      `layout có ${String(Object.keys(layoutBlocks).length)} mục, vượt trần ${String(MAX_PROCESS_BLOCKS)}`,
    );
  }
  for (const [id, pos] of Object.entries(layoutBlocks)) {
    if (!blockIds.has(id)) {
      err('PRC-E002', `layout.blocks trỏ khối không tồn tại '${id}'`);
    }
    if (
      !Number.isFinite(pos.x) || !Number.isFinite(pos.y) ||
      Math.abs(pos.x) > 100_000 || Math.abs(pos.y) > 100_000
    ) {
      err(
        'PRC-E006',
        `layout.blocks.${id} tọa độ (${String(pos.x)}, ${String(pos.y)}) ngoài trần hữu hạn ±100000`,
      );
    }
  }

  const externalList = [...externalInputs].sort();
  if (externalList.length > 0) {
    diagnostics.push(
      processDiag(
        'PRC-W002',
        `đầu vào ngoài cần cấp giá trị khi chạy (đơn vị chưa kiểm tĩnh): ${externalList.map((n) => `@${n}`).join(', ')}`,
        file,
      ),
    );
  }

  if (diagnostics.some((d) => d.severity === 'error')) return { diagnostics };
  return {
    graph: {
      def,
      file,
      stepMs: def.stepMs ?? 100,
      seed: def.seed ?? 1,
      blocks,
      byId,
      algebraicOrder,
      statefulBlocks: blocks.filter((b) => b.stateful),
      outputs,
      links,
      declaredInputs,
      externalInputs: externalList,
      workPerStep: blocks.length + Math.ceil(exprChars / 16),
      diagnostics,
    },
    diagnostics,
  };
}

function findCycle(ids: string[], edges: Map<string, string[]>): string[] | undefined {
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  const visit = (id: string): string[] | undefined => {
    state.set(id, 'visiting');
    stack.push(id);
    for (const dep of edges.get(id) ?? []) {
      if (state.get(dep) === 'visiting') {
        const start = stack.indexOf(dep);
        return [...stack.slice(start), dep];
      }
      if (state.get(dep) === undefined) {
        const found = visit(dep);
        if (found !== undefined) return found;
      }
    }
    stack.pop();
    state.set(id, 'done');
    return undefined;
  };
  for (const id of ids) {
    if (state.get(id) === undefined) {
      const found = visit(id);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function topoOrder(
  algebraic: CompiledBlock[],
  edges: Map<string, string[]>,
): CompiledBlock[] {
  const done = new Set<string>();
  const order: CompiledBlock[] = [];
  let progressed = true;
  while (order.length < algebraic.length && progressed) {
    progressed = false;
    for (const block of algebraic) {
      if (done.has(block.id)) continue;
      if ((edges.get(block.id) ?? []).every((dep) => done.has(dep))) {
        done.add(block.id);
        order.push(block);
        progressed = true;
      }
    }
  }
  // Còn lại là vòng đại số (đã báo PRC-E010) — giữ thứ tự khai báo.
  for (const block of algebraic) {
    if (!done.has(block.id)) order.push(block);
  }
  return order;
}

function deriveUnits(
  blocks: CompiledBlock[],
  byId: Map<string, CompiledBlock>,
  declaredInputs: CompiledProcessGraph['declaredInputs'],
  file: string,
  diagnostics: Diagnostic[],
): void {
  const inputUnit = new Map(declaredInputs.map((i) => [i.name, i.unit]));
  const sourceUnit = (source: InputSource | undefined): string | undefined => {
    if (source === undefined) return undefined;
    if (source.kind === 'input') return inputUnit.get(source.name);
    if (source.kind === 'block') return byId.get(source.blockId)?.outputUnits[source.output];
    return undefined;
  };
  const reported = new Set<string>();
  const mismatch = (key: string, message: string): void => {
    if (reported.has(key)) return;
    reported.add(key);
    diagnostics.push(processDiag('PRC-E011', message, file));
  };
  const checkPair = (
    block: CompiledBlock,
    portA: string,
    portB: string,
  ): string | undefined => {
    const ua = sourceUnit(block.inputs[portA]);
    const ub = sourceUnit(block.inputs[portB]);
    if (ua !== undefined && ub !== undefined && ua !== ub) {
      mismatch(
        `${block.id}:${portA}:${portB}`,
        `khối '${block.id}' (${block.type}): cổng '${portA}' đơn vị '${ua}' lệch cổng '${portB}' đơn vị '${ub}' (engine không đổi đơn vị lặng)`,
      );
    }
    return ua ?? ub;
  };

  for (let pass = 0; pass < blocks.length + 2; pass += 1) {
    let changed = false;
    for (const block of blocks) {
      const before = JSON.stringify(block.outputUnits);
      const declared = block.declaredUnit;
      const setOut = (output: string, derived: string | undefined): void => {
        const value = derived ?? (output === 'out' ? declared : undefined);
        if (value !== undefined) block.outputUnits[output] = value;
        if (
          output === 'out' &&
          declared !== undefined &&
          derived !== undefined &&
          declared !== derived
        ) {
          mismatch(
            `${block.id}:declared`,
            `khối '${block.id}' (${block.type}) khai unit '${declared}' nhưng suy ra '${derived}' từ đầu vào`,
          );
        }
      };
      switch (block.type) {
        case 'Gain':
        case 'Bias':
        case 'Saturation':
        case 'RateLimiter':
        case 'FirstOrderLag':
        case 'SecondOrderLag':
        case 'DeadTime':
          setOut('out', sourceUnit(block.inputs.in));
          break;
        case 'Sum':
        case 'Mixer':
          setOut('out', checkPair(block, 'a', 'b'));
          break;
        case 'Switch':
          setOut('out', checkPair(block, 'a', 'b'));
          break;
        case 'Splitter': {
          const u = sourceUnit(block.inputs.in);
          setOut('out', u);
          if (u !== undefined) block.outputUnits.rest = u;
          break;
        }
        case 'HeatExchangerEffectiveness': {
          const u = checkPair(block, 'hotIn', 'coldIn');
          setOut('out', u);
          if (u !== undefined) block.outputUnits.hotOut = u;
          break;
        }
        case 'TemperatureMix': {
          checkPair(block, 'flowA', 'flowB');
          setOut('out', checkPair(block, 'tempA', 'tempB'));
          break;
        }
        case 'Hysteresis':
        case 'SeededNoise':
        case 'StateMachine':
          setOut('out', declared ?? '-');
          break;
        case 'MassBalance': {
          // Dòng vào/ra phải cùng đơn vị; khối lượng suy từ inflow
          // 't/h' -> 't', 'kg/h' -> 'kg'. Không suy được thì khai báo
          // của kỹ sư, vắng cả hai mặc định 't' (plan 3.1).
          const flowUnit = checkPair(block, 'inflow', 'outflow');
          const massUnit =
            flowUnit !== undefined && flowUnit.endsWith('/h')
              ? flowUnit.slice(0, -2)
              : undefined;
          setOut('out', massUnit ?? (declared === undefined ? 't' : undefined));
          block.outputUnits.pct = '%';
          break;
        }
        default:
          // Product/PowerLawResistance/Integrator/Derivative/Lookup1D/Expr:
          // hệ số mang đơn vị — kỹ sư khai, engine không tự suy.
          setOut('out', undefined);
          break;
      }
      if (JSON.stringify(block.outputUnits) !== before) changed = true;
    }
    if (!changed) break;
  }
}

// ---- Engine ----

export type BlockState = Record<string, unknown>;

export interface ProcessSnapshot {
  stepIndex: number;
  stepMs: number;
  seed: number;
  blocks: Record<string, BlockState>;
  outputs: Record<string, Record<string, number>>;
}

export interface ProcessStepResult {
  tMs: number;
  outputs: Record<string, number>;
  /** Đầu ra chính `out` từng khối (probe). */
  probe: Record<string, number>;
  /** Mọi đầu ra từng khối (kể cả phụ pct/rest/hotOut) cho shadow/historian. */
  blockOutputs: Record<string, Record<string, number>>;
  diagnostics: Diagnostic[];
  ok: boolean;
}

function initialState(block: CompiledBlock, seed: number): BlockState {
  const p = block.params;
  const num = (name: string, def = 0): number =>
    typeof p[name] === 'number' ? p[name] : def;
  switch (block.type) {
    case 'RateLimiter':
    case 'FirstOrderLag':
    case 'SecondOrderLag':
      return { y: num('init'), v: 0 };
    case 'Integrator':
      return { y: num('init') };
    case 'Derivative':
      return { y: num('init'), xPrev: null };
    case 'DeadTime':
      return { buffer: [] as number[], y: num('init') };
    case 'Hysteresis':
      return { y: p.init === true ? 1 : 0 };
    case 'MassBalance':
      return { mass: num('init'), clampWarned: false };
    case 'SeededNoise':
      return {
        rng: (seed ^ hashString32(block.id)) >>> 0,
        spare: null,
        y: num('mean'),
      };
    case 'StateMachine': {
      const states = p.states as StateMachineStateDef[];
      const initId = typeof p.initState === 'string' ? p.initState : states[0]?.id;
      const init = states.find((s) => s.id === initId) ?? states[0];
      return { stateId: init?.id ?? '', stateTimeS: 0, y: init?.output ?? 0 };
    }
    default:
      return {};
  }
}

function stateOutputs(block: CompiledBlock, state: BlockState): Record<string, number> {
  const p = block.params;
  switch (block.type) {
    case 'MassBalance': {
      const mass = state.mass as number;
      const capacity = p.capacity as number;
      return { out: mass, pct: (100 * mass) / capacity };
    }
    default:
      return { out: typeof state.y === 'number' ? state.y : 0 };
  }
}

export class ProcessEngine {
  readonly #graph: CompiledProcessGraph;
  readonly #stepMs: number;
  readonly #seed: number;
  #stepIndex = 0;
  #states = new Map<string, BlockState>();
  #outputs = new Map<string, Record<string, number>>();

  constructor(graph: CompiledProcessGraph, opts?: { stepMs?: number; seed?: number }) {
    this.#graph = graph;
    this.#stepMs = opts?.stepMs ?? graph.stepMs;
    this.#seed = opts?.seed ?? graph.seed;
    if (!Number.isInteger(this.#stepMs) || this.#stepMs < 1 || this.#stepMs > 60_000) {
      throw new RangeError(`ProcessEngine stepMs ${String(this.#stepMs)} ngoài trần 1..60000`);
    }
    if (!Number.isInteger(this.#seed) || this.#seed < 0 || this.#seed > 4_294_967_295) {
      throw new RangeError(`ProcessEngine seed ${String(this.#seed)} phải là số nguyên 0..4294967295`);
    }
    this.#resetState();
  }

  get stepMs(): number {
    return this.#stepMs;
  }
  get seed(): number {
    return this.#seed;
  }
  get simTimeMs(): number {
    return this.#stepIndex * this.#stepMs;
  }

  #resetState(): void {
    this.#stepIndex = 0;
    this.#states = new Map();
    this.#outputs = new Map();
    for (const block of this.#graph.blocks) {
      const state = initialState(block, this.#seed);
      this.#states.set(block.id, state);
      if (block.stateful) this.#outputs.set(block.id, stateOutputs(block, state));
    }
  }

  reset(): void {
    this.#resetState();
  }

  snapshot(): ProcessSnapshot {
    const blocks: Record<string, BlockState> = {};
    for (const [id, state] of this.#states) {
      blocks[id] = JSON.parse(JSON.stringify(state)) as BlockState;
    }
    const outputs: Record<string, Record<string, number>> = {};
    for (const [id, out] of this.#outputs) outputs[id] = { ...out };
    return {
      stepIndex: this.#stepIndex,
      stepMs: this.#stepMs,
      seed: this.#seed,
      blocks,
      outputs,
    };
  }

  restore(snapshot: ProcessSnapshot): Diagnostic[] {
    const invalid = (message: string): Diagnostic[] => [
      processDiag('PRC-E002', `snapshot không hợp lệ: ${message} — không khôi phục lặng`, this.#graph.file),
    ];
    // Snapshot có thể đến từ JSON ngoài tiến trình: kiểm runtime qua
    // unknown, không tin kiểu tĩnh của caller.
    const raw: unknown = snapshot;
    const rawBlocks: unknown = snapshot.blocks;
    const rawOutputs: unknown = snapshot.outputs;
    if (
      typeof raw !== 'object' || raw === null ||
      !Number.isInteger(snapshot.stepIndex) || snapshot.stepIndex < 0 ||
      typeof rawBlocks !== 'object' || rawBlocks === null ||
      typeof rawOutputs !== 'object' || rawOutputs === null
    ) {
      return invalid('stepIndex phải là số nguyên >= 0 và blocks/outputs phải là object');
    }
    for (const [id, state] of Object.entries(snapshot.blocks)) {
      const block = this.#graph.byId.get(id);
      if (block === undefined) return invalid(`trạng thái khối lạ '${id}'`);
      const rawState: unknown = state;
      if (typeof rawState !== 'object' || rawState === null || Array.isArray(rawState)) {
        return invalid(`trạng thái khối '${id}' không phải object`);
      }
      for (const [key, value] of Object.entries(state)) {
        const okValue =
          value === null || typeof value === 'boolean' || typeof value === 'string' ||
          (typeof value === 'number' && Number.isFinite(value)) ||
          (Array.isArray(value) && value.every((v) => typeof v === 'number' && Number.isFinite(v)));
        if (!okValue) return invalid(`trạng thái khối '${id}.${key}' không phải giá trị JSON hữu hạn`);
      }
      if (block.type === 'StateMachine') {
        const states = block.params.states as StateMachineStateDef[];
        if (typeof state.stateId !== 'string' || !states.some((st) => st.id === state.stateId)) {
          return invalid(`StateMachine '${id}' stateId '${String(state.stateId)}' không thuộc states đã khai`);
        }
        if (typeof state.stateTimeS !== 'number' || !Number.isFinite(state.stateTimeS) || state.stateTimeS < 0) {
          return invalid(`StateMachine '${id}' stateTimeS phải là số hữu hạn >= 0`);
        }
      }
    }
    for (const [id, out] of Object.entries(snapshot.outputs)) {
      if (!this.#graph.byId.has(id)) return invalid(`đầu ra khối lạ '${id}'`);
      const rawOut: unknown = out;
      if (typeof rawOut !== 'object' || rawOut === null) return invalid(`đầu ra khối '${id}' không phải object`);
      for (const [key, value] of Object.entries(out)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          return invalid(`đầu ra '${id}.${key}' không hữu hạn`);
        }
      }
    }
    if (snapshot.stepMs !== this.#stepMs || snapshot.seed !== this.#seed) {
      return [
        processDiag(
          'PRC-E002',
          `snapshot stepMs/seed (${String(snapshot.stepMs)}/${String(snapshot.seed)}) lệch engine (${String(this.#stepMs)}/${String(this.#seed)}) — không khôi phục lặng`,
          this.#graph.file,
        ),
      ];
    }
    this.#stepIndex = snapshot.stepIndex;
    this.#states = new Map(
      Object.entries(snapshot.blocks).map(([id, state]) => [
        id,
        JSON.parse(JSON.stringify(state)) as BlockState,
      ]),
    );
    this.#outputs = new Map(
      Object.entries(snapshot.outputs).map(([id, out]) => [id, { ...out }]),
    );
    for (const block of this.#graph.blocks) {
      if (!this.#states.has(block.id)) {
        this.#states.set(block.id, initialState(block, this.#seed));
      }
      if (block.stateful && !this.#outputs.has(block.id)) {
        const state = this.#states.get(block.id) ?? {};
        this.#outputs.set(block.id, stateOutputs(block, state));
      }
    }
    return [];
  }

  /**
   * Một bước. `external` chứa giá trị đầu vào ngoài theo khóa `EQ.obs`
   * và đầu vào khai `inputs[]` theo tên. Thiếu giá trị -> PRC-E002,
   * không mặc định 0 lặng (default khai trong inputs[] do caller áp).
   */
  step(external: Readonly<Record<string, number>>): ProcessStepResult {
    const graph = this.#graph;
    const tMs = this.#stepIndex * this.#stepMs;
    const dt = this.#stepMs / 1000;
    const diagnostics: Diagnostic[] = [];

    const resolve = (
      source: InputSource,
      algebraic: Map<string, Record<string, number>>,
      statefulOut: Map<string, Record<string, number>>,
    ): number | undefined => {
      switch (source.kind) {
        case 'const':
          return source.value;
        case 'external':
        case 'input':
          // hasOwn: tên 'constructor'/'hasOwnProperty' không được rò
          // giá trị thừa kế Object.prototype thành đầu vào lặng.
          return Object.hasOwn(external, source.name) ? external[source.name] : undefined;
        case 'block': {
          const target = graph.byId.get(source.blockId);
          const map = target?.stateful === true ? statefulOut : algebraic;
          return map.get(source.blockId)?.[source.output];
        }
      }
    };

    const inputProblem = (
      block: CompiledBlock,
      port: string,
      v: number | undefined,
    ): Diagnostic | undefined => {
      if (v === undefined) {
        return processDiag(
          'PRC-E002',
          `khối '${block.id}' cổng '${port}': thiếu giá trị đầu vào tại t=${String(tMs)}ms (cấp qua inputs/series/--input, không mặc định 0 lặng)`,
          graph.file,
        );
      }
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        return processDiag(
          'PRC-E005',
          `khối '${block.id}' cổng '${port}': giá trị đầu vào không hữu hạn (${String(v)}) tại t=${String(tMs)}ms — run dừng, không lan giá trị hỏng qua Switch/Lookup/Hysteresis`,
          graph.file,
        );
      }
      return undefined;
    };

    const evalAlgebraic = (
      statefulOut: Map<string, Record<string, number>>,
    ): { values: Map<string, Record<string, number>>; failed?: Diagnostic } => {
      const values = new Map<string, Record<string, number>>();
      for (const block of graph.algebraicOrder) {
        const ins: Record<string, number> = {};
        for (const [port, source] of Object.entries(block.inputs)) {
          const v = resolve(source, values, statefulOut);
          const problem = inputProblem(block, port, v);
          if (problem !== undefined) return { values, failed: problem };
          ins[port] = v as number;
        }
        const out = computeAlgebraic(block, ins, external, tMs);
        if (out === undefined) {
          return {
            values,
            failed: processDiag(
              'PRC-E002',
              `khối '${block.id}': biểu thức thiếu giá trị biến/đầu vào ngoài tại t=${String(tMs)}ms`,
              graph.file,
            ),
          };
        }
        const bad = Object.entries(out).find(([, v]) => !Number.isFinite(v));
        if (bad !== undefined) {
          return {
            values,
            failed: processDiag(
              'PRC-E005',
              `khối '${block.id}' (${block.type}) đầu ra '${bad[0]}' không hữu hạn (${String(bad[1])}) tại bước ${String(this.#stepIndex)} t=${String(tMs)}ms — run dừng, không lan giá trị hỏng`,
              graph.file,
            ),
          };
        }
        values.set(block.id, out);
      }
      return { values };
    };

    const prevStateful = new Map(
      [...this.#outputs].filter(([id]) => graph.byId.get(id)?.stateful === true),
    );
    // Pha A
    const phaseA = evalAlgebraic(prevStateful);
    if (phaseA.failed !== undefined) {
      return { tMs, outputs: {}, probe: {}, blockOutputs: {}, diagnostics: [phaseA.failed], ok: false };
    }
    // Pha B: cập nhật khối trạng thái trên bản sao (đầu vào đại số
    // pha A, trạng thái khác bước trước). Bước lỗi ở bất kỳ pha nào
    // cũng không commit trạng thái — retry cùng bước không tích
    // phân/đẩy buffer hai lần lặng.
    const newStateful = new Map<string, Record<string, number>>();
    const nextStates = new Map<string, BlockState>();
    for (const block of graph.statefulBlocks) {
      const ins: Record<string, number> = {};
      for (const [port, source] of Object.entries(block.inputs)) {
        const v = resolve(source, phaseA.values, prevStateful);
        const problem = inputProblem(block, port, v);
        if (problem !== undefined) {
          diagnostics.push(problem);
          return { tMs, outputs: {}, probe: {}, blockOutputs: {}, diagnostics, ok: false };
        }
        ins[port] = v as number;
      }
      const prev = this.#states.get(block.id) ?? {};
      const state: BlockState = {
        ...prev,
        ...(Array.isArray(prev.buffer) ? { buffer: [...(prev.buffer as number[])] } : {}),
      };
      nextStates.set(block.id, state);
      const result = stepStateful(block, state, ins, dt, tMs, external);
      if (result.failed !== undefined) {
        diagnostics.push(result.failed);
        return { tMs, outputs: {}, probe: {}, blockOutputs: {}, diagnostics, ok: false };
      }
      diagnostics.push(...result.diagnostics);
      const bad = Object.entries(result.outputs).find(([, v]) => !Number.isFinite(v));
      if (bad !== undefined) {
        diagnostics.push(
          processDiag(
            'PRC-E005',
            `khối '${block.id}' (${block.type}) đầu ra '${bad[0]}' không hữu hạn (${String(bad[1])}) tại bước ${String(this.#stepIndex)} t=${String(tMs)}ms — run dừng, không lan giá trị hỏng`,
            graph.file,
          ),
        );
        return { tMs, outputs: {}, probe: {}, blockOutputs: {}, diagnostics, ok: false };
      }
      newStateful.set(block.id, result.outputs);
    }
    // Pha C: đại số lại với đầu ra trạng thái mới
    const phaseC = evalAlgebraic(newStateful);
    if (phaseC.failed !== undefined) {
      return { tMs, outputs: {}, probe: {}, blockOutputs: {}, diagnostics: [...diagnostics, phaseC.failed], ok: false };
    }

    for (const [id, state] of nextStates) this.#states.set(id, state);
    this.#outputs = new Map([...newStateful, ...phaseC.values]);
    this.#stepIndex += 1;
    const outputs: Record<string, number> = {};
    for (const output of graph.outputs) {
      outputs[output.name] = this.#outputs.get(output.blockId)?.[output.output] ?? 0;
    }
    const probe: Record<string, number> = {};
    const blockOutputs: Record<string, Record<string, number>> = {};
    for (const block of graph.blocks) {
      probe[block.id] = this.#outputs.get(block.id)?.out ?? 0;
      blockOutputs[block.id] = { ...(this.#outputs.get(block.id) ?? {}) };
    }
    return { tMs, outputs, probe, blockOutputs, diagnostics, ok: true };
  }
}

function computeAlgebraic(
  block: CompiledBlock,
  ins: Record<string, number>,
  external: Readonly<Record<string, number>>,
  tMs: number,
): Record<string, number> | undefined {
  const p = block.params;
  const num = (name: string): number => p[name] as number;
  switch (block.type) {
    case 'Gain':
      return { out: num('k') * (ins.in ?? 0) };
    case 'Bias':
      return { out: (ins.in ?? 0) + num('b') };
    case 'Sum':
    case 'Mixer':
      return { out: (ins.a ?? 0) + (ins.b ?? 0) };
    case 'Product':
      return { out: (ins.a ?? 0) * (ins.b ?? 0) };
    case 'Saturation':
      return { out: clamp(ins.in ?? 0, num('lo'), num('hi')) };
    case 'Lookup1D': {
      const table = p.table as Array<[number, number]>;
      const x = ins.in ?? 0;
      const first = table[0] ?? [0, 0];
      const last = table[table.length - 1] ?? first;
      if (x <= first[0]) return { out: first[1] };
      if (x >= last[0]) return { out: last[1] };
      // Nhị phân: bảng 1.000 điểm không quét tuyến tính mỗi bước.
      let loIdx = 0;
      let hiIdx = table.length - 1;
      while (hiIdx - loIdx > 1) {
        const mid = (loIdx + hiIdx) >> 1;
        if ((table[mid]?.[0] ?? 0) <= x) loIdx = mid;
        else hiIdx = mid;
      }
      const lo = table[loIdx] ?? first;
      const hi = table[hiIdx] ?? last;
      const frac = (x - lo[0]) / (hi[0] - lo[0]);
      return { out: lo[1] + frac * (hi[1] - lo[1]) };
    }
    case 'PowerLawResistance': {
      const flow = ins.flow ?? 0;
      const bed = Math.max(0, ins.bed ?? 0);
      return {
        out: num('k') * Math.sign(flow) * Math.pow(Math.abs(flow), num('n')) * bed,
      };
    }
    case 'Splitter': {
      const x = ins.in ?? 0;
      const ratio = num('ratio');
      return { out: ratio * x, rest: (1 - ratio) * x };
    }
    case 'HeatExchangerEffectiveness': {
      const hot = ins.hotIn ?? 0;
      const cold = ins.coldIn ?? 0;
      const eff = num('effectiveness');
      return { out: cold + eff * (hot - cold), hotOut: hot - eff * (hot - cold) };
    }
    case 'TemperatureMix': {
      const flowA = Math.max(0, ins.flowA ?? 0);
      const flowB = Math.max(0, ins.flowB ?? 0);
      const tempA = ins.tempA ?? 0;
      const tempB = ins.tempB ?? 0;
      const total = flowA + flowB;
      return {
        out: total === 0 ? (tempA + tempB) / 2 : (flowA * tempA + flowB * tempB) / total,
      };
    }
    case 'Switch':
      return { out: (ins.sel ?? 0) >= 0.5 ? (ins.b ?? 0) : (ins.a ?? 0) };
    case 'Expr': {
      if (block.compiledExpr === undefined) return undefined;
      const vars: Record<string, TagValue> = { ...block.exprParams, ...ins };
      const value = evaluatePureExpr(block.compiledExpr, vars, external, tMs);
      if (typeof value !== 'number') return undefined;
      return { out: value };
    }
    default:
      return { out: 0 };
  }
}

function stepStateful(
  block: CompiledBlock,
  state: BlockState,
  ins: Record<string, number>,
  dt: number,
  tMs: number,
  external: Readonly<Record<string, number>>,
): { outputs: Record<string, number>; diagnostics: Diagnostic[]; failed?: Diagnostic } {
  const p = block.params;
  const num = (name: string): number => p[name] as number;
  const diagnostics: Diagnostic[] = [];
  const x = ins.in ?? 0;
  switch (block.type) {
    case 'RateLimiter': {
      const y = state.y as number;
      const maxDelta = num('ratePerS') * dt;
      state.y = y + clamp(x - y, -maxDelta, maxDelta);
      break;
    }
    case 'FirstOrderLag': {
      const y = state.y as number;
      state.y = y + (x - y) * (1 - Math.exp(-dt / num('tau')));
      break;
    }
    case 'SecondOrderLag': {
      const tau = num('tau');
      const zeta = num('zeta');
      let y = state.y as number;
      let v = state.v as number;
      const accel = (yy: number, vv: number): number =>
        (x - yy - 2 * zeta * tau * vv) / (tau * tau);
      const k1y = v;
      const k1v = accel(y, v);
      const k2y = v + (dt / 2) * k1v;
      const k2v = accel(y + (dt / 2) * k1y, v + (dt / 2) * k1v);
      const k3y = v + (dt / 2) * k2v;
      const k3v = accel(y + (dt / 2) * k2y, v + (dt / 2) * k2v);
      const k4y = v + dt * k3v;
      const k4v = accel(y + dt * k3y, v + dt * k3v);
      y += (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
      v += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
      state.y = y;
      state.v = v;
      break;
    }
    case 'Integrator': {
      if ((ins.reset ?? 0) >= 0.5) {
        state.y = num('init');
      } else {
        state.y = clamp((state.y as number) + x * dt, num('lo'), num('hi'));
      }
      break;
    }
    case 'Derivative': {
      const xPrev = state.xPrev as number | null;
      const raw = xPrev === null ? 0 : (x - xPrev) / dt;
      const y = state.y as number;
      state.y = y + (raw - y) * (1 - Math.exp(-dt / num('tau')));
      state.xPrev = x;
      break;
    }
    case 'DeadTime': {
      const steps = Math.max(1, Math.round(num('delay') / dt));
      if (steps > MAX_PROCESS_STEPS) {
        return {
          outputs: {},
          diagnostics,
          failed: processDiag(
            'PRC-E006',
            `khối '${block.id}' DeadTime delay ${String(num('delay'))}s với dt ${String(dt)}s cần buffer ${String(steps)} bước, vượt trần ${String(MAX_PROCESS_STEPS)}`,
          ),
        };
      }
      // Head pointer + nén định kỳ: shift() mỗi bước là O(buffer)
      // (delay 50s/dt 1ms -> 50k phần tử dời mỗi bước).
      let buffer = state.buffer as number[];
      let head = typeof state.head === 'number' ? state.head : 0;
      buffer.push(x);
      if (buffer.length - head > steps) {
        state.y = buffer[head] ?? num('init');
        head += 1;
        if (head >= 1024 && head * 2 >= buffer.length) {
          buffer = buffer.slice(head);
          head = 0;
        }
      } else {
        state.y = num('init');
      }
      state.buffer = buffer;
      state.head = head;
      break;
    }
    case 'Hysteresis': {
      if (x >= num('on')) state.y = 1;
      else if (x <= num('off')) state.y = 0;
      break;
    }
    case 'MassBalance': {
      const capacity = num('capacity');
      const before = state.mass as number;
      const raw = before + (((ins.inflow ?? 0) - (ins.outflow ?? 0)) * dt) / 3600;
      const clamped = clamp(raw, 0, capacity);
      if (clamped !== raw && state.clampWarned !== true) {
        state.clampWarned = true;
        diagnostics.push(
          processDiag(
            'PRC-W003',
            `khối '${block.id}' MassBalance chạm kẹp ${raw > capacity ? `capacity ${String(capacity)}t` : '0t'} tại t=${String(tMs)}ms — khối lượng thừa/thiếu bị cắt khỏi mô hình`,
          ),
        );
      }
      state.mass = clamped;
      break;
    }
    case 'SeededNoise': {
      let spare = state.spare as number | null;
      let z: number;
      if (spare !== null) {
        z = spare;
        state.spare = null;
      } else {
        let rng = state.rng as number;
        let u = 0;
        do {
          const r = rngNext(rng);
          rng = r.state;
          u = r.value;
        } while (u <= 0);
        const r2 = rngNext(rng);
        rng = r2.state;
        const radius = Math.sqrt(-2 * Math.log(u));
        const angle = 2 * Math.PI * r2.value;
        z = radius * Math.cos(angle);
        spare = radius * Math.sin(angle);
        state.rng = rng;
        state.spare = spare;
      }
      state.y = num('mean') + num('std') * z;
      break;
    }
    case 'StateMachine': {
      const states = p.states as StateMachineStateDef[];
      const currentId = state.stateId as string;
      const current = states.find((s) => s.id === currentId) ?? states[0];
      let nextId = current?.id ?? currentId;
      const transitions = current?.transitions ?? [];
      for (let i = 0; i < transitions.length; i += 1) {
        const compiled = block.stateWhens?.get(`${currentId}#${String(i)}`);
        if (compiled === undefined) continue;
        const value = evaluatePureExpr(
          compiled,
          {
            input: x,
            stateTimeS: state.stateTimeS as number,
            simTimeS: tMs / 1000,
          },
          external,
          tMs,
        );
        if (value === undefined) {
          return {
            outputs: {},
            diagnostics,
            failed: processDiag(
              'PRC-E002',
              `khối '${block.id}' StateMachine when thiếu giá trị đầu vào ngoài tại t=${String(tMs)}ms`,
            ),
          };
        }
        if (value === true) {
          nextId = transitions[i]?.to ?? nextId;
          break;
        }
      }
      // stateTimeS đọc ở đầu bước = thời gian đã ở trạng thái hiện tại;
      // chuyển tại bước này thì bước sau đọc dt (vào trạng thái tại t,
      // tại t+dt đã ở được dt).
      if (nextId !== currentId) {
        state.stateId = nextId;
        state.stateTimeS = dt;
      } else {
        state.stateTimeS = (state.stateTimeS as number) + dt;
      }
      const active = states.find((s) => s.id === state.stateId) ?? current;
      state.y = active?.output ?? 0;
      break;
    }
    default:
      break;
  }
  return { outputs: stateOutputs(block, state), diagnostics };
}

// ---- Run / step-test ----

export interface ProcessSeriesPoint {
  atMs: number;
  value: number;
}

export interface ProcessRunOptions {
  stepMs?: number;
  /** Thời lượng mô phỏng ms; mẫu tại 0, stepMs, …, <= durationMs. */
  durationMs?: number;
  seed?: number;
  /** Giá trị hằng đầu vào ngoài (`EQ.obs`) + inputs khai (theo tên). */
  inputs?: Record<string, number>;
  /** Chuỗi theo thời gian; giá trị = điểm cuối cùng atMs <= t. */
  series?: Record<string, ProcessSeriesPoint[]>;
  /** Khối probe trả trong mẫu (mặc định mọi khối). */
  probe?: string[];
}

export interface ProcessRunResult {
  ok: boolean;
  samples: Array<{
    tMs: number;
    outputs: Record<string, number>;
    probe: Record<string, number>;
  }>;
  stride: number;
  stepMs: number;
  seed: number;
  diagnostics: Diagnostic[];
}

/**
 * Chạy đồ thị từ trạng thái init (engine mới mỗi lượt — step-test
 * không rò trạng thái giữa run). Trần DoS PRC-E006; thiếu đầu vào
 * PRC-E002; không hữu hạn PRC-E005 dừng tại bước lỗi.
 */
export function runProcessGraph(
  graph: CompiledProcessGraph,
  opts: ProcessRunOptions = {},
): ProcessRunResult {
  const diagnostics: Diagnostic[] = [
    processDiag(
      'PRC-W001',
      'mô hình quá trình chưa modelApproved — kết quả chỉ tham khảo/practice, không dùng FAT/training official',
      graph.file,
    ),
  ];
  const stepMs = opts.stepMs ?? graph.stepMs;
  const seed = opts.seed ?? graph.seed;
  const durationMs = opts.durationMs ?? 5000;
  const fail = (code: string, message: string): ProcessRunResult => ({
    ok: false,
    samples: [],
    stride: 1,
    stepMs,
    seed,
    diagnostics: [...diagnostics, processDiag(code, message, graph.file)],
  });
  if (!Number.isInteger(stepMs) || stepMs < 1 || stepMs > 60_000) {
    return fail('PRC-E006', `stepMs ${String(stepMs)} ngoài trần 1..60000`);
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 4_294_967_295) {
    return fail('PRC-E006', `seed ${String(seed)} phải là số nguyên 0..4294967295`);
  }
  if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 7 * 86_400_000) {
    return fail('PRC-E006', `durationMs ${String(durationMs)} ngoài trần 0..${String(7 * 86_400_000)} (7 ngày)`);
  }
  const steps = Math.floor(durationMs / stepMs) + 1;
  if (steps > MAX_PROCESS_STEPS) {
    return fail(
      'PRC-E006',
      `chạy ${String(steps)} bước vượt trần ${String(MAX_PROCESS_STEPS)} (durationMs ${String(durationMs)}, stepMs ${String(stepMs)}) — tăng stepMs hoặc giảm duration`,
    );
  }
  if (steps * graph.workPerStep > MAX_PROCESS_BLOCK_STEPS) {
    return fail(
      'PRC-E006',
      `công việc chạy ${String(steps * graph.workPerStep)} vượt trần ${String(MAX_PROCESS_BLOCK_STEPS)} (trọng số ${String(graph.workPerStep)}/bước = ${String(graph.blocks.length)} khối + biểu thức, × ${String(steps)} bước) — tăng stepMs hoặc giảm duration/biểu thức`,
    );
  }
  const probeIds = opts.probe ?? graph.blocks.map((b) => b.id);
  for (const id of probeIds) {
    if (!graph.byId.has(id)) {
      return fail('PRC-E002', `probe khối '${id}' không tồn tại trong đồ thị`);
    }
  }
  // Kiểm đầu vào đủ + hữu hạn trước khi chạy
  const series = opts.series ?? {};
  let seriesPoints = 0;
  for (const points of Object.values(series)) seriesPoints += points.length;
  if (seriesPoints > MAX_PROCESS_SERIES_POINTS) {
    return fail(
      'PRC-E006',
      `series tổng ${String(seriesPoints)} điểm vượt trần ${String(MAX_PROCESS_SERIES_POINTS)}`,
    );
  }
  for (const [name, points] of Object.entries(series)) {
    for (const point of points) {
      if (!Number.isFinite(point.value) || !Number.isFinite(point.atMs) || point.atMs < 0) {
        return fail('PRC-E005', `series '${name}' điểm atMs=${String(point.atMs)} value=${String(point.value)} không hữu hạn/hợp lệ`);
      }
    }
  }
  for (const [name, value] of Object.entries(opts.inputs ?? {})) {
    if (!Number.isFinite(value)) {
      return fail('PRC-E005', `inputs '${name}' = ${String(value)} không hữu hạn`);
    }
  }
  const needed: string[] = [...graph.externalInputs];
  for (const input of graph.declaredInputs) {
    if (input.default === undefined) needed.push(input.name);
  }
  for (const name of needed) {
    const hasInput = opts.inputs !== undefined && Object.hasOwn(opts.inputs, name);
    const hasSeries = Object.hasOwn(series, name) && (series[name]?.length ?? 0) > 0;
    if (!hasInput && !hasSeries) {
      return fail(
        'PRC-E002',
        `thiếu giá trị đầu vào '${name}' (cấp inputs/series/--input; không mặc định 0 lặng)`,
      );
    }
  }

  const engine = new ProcessEngine(graph, { stepMs, seed });
  const allSamples: ProcessRunResult['samples'] = [];
  // Con trỏ series tiến theo t tăng dần: quét lại từ đầu mỗi bước là
  // O(bước × điểm) — 10k điểm × 100k bước chặn event loop hàng chục giây.
  const seriesState = Object.entries(series).map(([name, points]) => ({
    name,
    points: [...points].sort((a, b) => a.atMs - b.atMs),
    index: 0,
  }));
  const external: Record<string, number> = {};
  for (const input of graph.declaredInputs) {
    if (input.default !== undefined) external[input.name] = input.default;
  }
  for (const [name, value] of Object.entries(opts.inputs ?? {})) {
    // defineProperty: khóa '__proto__' thành own property, không đổi prototype.
    Object.defineProperty(external, name, {
      value, enumerable: true, writable: true, configurable: true,
    });
  }
  for (let i = 0; i < steps; i += 1) {
    const tMs = i * stepMs;
    for (const entry of seriesState) {
      while (
        entry.index < entry.points.length &&
        (entry.points[entry.index]?.atMs ?? Infinity) <= tMs
      ) {
        external[entry.name] = entry.points[entry.index]?.value ?? 0;
        entry.index += 1;
      }
    }
    const result = engine.step(external);
    diagnostics.push(...result.diagnostics);
    if (!result.ok) {
      return { ok: false, samples: allSamples, stride: 1, stepMs, seed, diagnostics };
    }
    const probe: Record<string, number> = {};
    for (const id of probeIds) probe[id] = result.probe[id] ?? 0;
    allSamples.push({ tMs: result.tMs, outputs: result.outputs, probe });
  }
  const stride =
    allSamples.length > MAX_PROCESS_SAMPLES
      ? Math.ceil(allSamples.length / MAX_PROCESS_SAMPLES)
      : 1;
  const samples =
    stride === 1
      ? allSamples
      : allSamples.filter((_, i) => i % stride === 0 || i === allSamples.length - 1);
  return { ok: true, samples, stride, stepMs, seed, diagnostics };
}
