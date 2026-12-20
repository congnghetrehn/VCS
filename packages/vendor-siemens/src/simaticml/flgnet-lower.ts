/**
 * Hạ đồ thị pin FlgNet thành IrStmt[] (P5.8, spec §9.6).
 *
 * Ngữ nghĩa hạ (theo M1 §5.2 + lad/lower.ts — FlgNet là dataflow thuần,
 * không cần rlo temp vì mỗi pin mang giá trị riêng):
 * - Contact: `out = in AND (NOT)? operand` (biểu thức, không câu lệnh).
 * - Coil: `operand := in` (phủ định khi Negated); SCoil/RCoil: ghi có điều kiện.
 * - PBox/NBox: `out = in AND (NOT)? operand AND (NOT)? bit`; `bit := operand`
 *   (ghi không điều kiện, như LAD pos).
 * - Compare: `out = en AND cmp`; `eno = en` (biểu thức).
 * - Math/Move/Convert/Norm/Scale/Limit/Min/Max: chỉ chạy khi EN
 *   (`if (en) { đích := kết quả }`); đích là biến (ghi trực tiếp) hoặc temp
 *   (khi out nuôi pin in của node khác — xem `deliverValueOutput`).
 * - Hộp chuẩn (TON/…): LUÔN `callSys` mỗi scan (M1 §5.2 — không bọc if EN);
 *   `eno = en`; output qua outArgs (temp khi nuôi pin in, biến khi ghi trực tiếp).
 * - Call FB/FC: bọc `if (en)` khi en không phải hằng true (EN=false → block
 *   không chạy, như Siemens); instance GlobalVariable → dbField, LocalVariable
 *   → local; thiếu instance DB → SML-E010 (B5).
 * - Nhiều wire vào cùng pin = OR (chỉ Bool; khác kiểu → SML-E010).
 * - Lệnh không hỗ trợ (Part lạ / Call tới block không có trong đợt import):
 *   SML-U003; theo --on-unsupported: skip → bỏ CẢ BLOCK, stub → sentinel
 *   `callSys __SML_UNSUPPORTED__` + fail-safe (output bool = false, Coil
 *   không ghi) — B6/OQ-446; fail → throw.
 * - `srcMap`: UId → chỉ số câu lệnh IR (gồm cả câu lệnh tiêu thụ giá trị của
 *   node — producers được truyền xuôi qua PinValue).
 */
import { diag, PID_CATALOG, SML_CATALOG, type Diagnostic } from '@vcs/schemas';
import {
  getStdBlockDef,
  isPidCompactAlias,
  PID_COMPACT_ALIAS_WARNING,
  type IrDb,
  type IrExpr,
  type IrInterface,
  type IrLValue,
  type IrStmt,
  type IrType,
  type IrVar,
  type StdBlockDef,
} from '@vcs/runtime-iec';
import { boxSpecFor, classifyWire, type FlgNode, type PinGraph } from './flgnet.js';
import { datatypeToIrType, parseDatatype, type SimaticBlock } from './interface.js';
import { classifyIntrinsic, commonType, irTypeEquals, isPrimitive, widen } from '../scl/typecheck.js';

/** Diagnostic SML cho module này (cùng mẫu interface.ts/convert.ts/import.ts). */
function smlDiag(code: string, message: string, source: string): Diagnostic {
  const info = SML_CATALOG.get(code) ?? PID_CATALOG.get(code);
  return diag(code, info?.severity ?? 'warning', message, { file: source }, info?.hint);
}

/** Tên sentinel cho stub (không có handler → RuntimeFault SYS_UNSUPPORTED). */
export const SML_UNSUPPORTED_SENTINEL = '__SML_UNSUPPORTED__';

import type { OnUnsupported } from './tags.js';

/** Ngữ cảnh hạ một mạng FlgNet. */
export interface FlgLowerContext {
  /** Block đang hạ. */
  block: SimaticBlock;
  /** Interface IR của block đang hạ (để resolve LocalVariable). */
  iface: IrInterface;
  /** Interface IR của các FB/FC trong đợt import (tên lowercase → interface). */
  interfaces: ReadonlyMap<string, IrInterface>;
  /** Resolve biến global (tag table / DB) theo components. */
  resolveGlobal: (components: readonly string[]) => { ref: IrLValue; type: IrType } | undefined;
  /** Kiểu IR của các UDT trong đợt import (tên lowercase → IrType). */
  udtTypes: ReadonlyMap<string, IrType>;
  /** Instance DB theo tên lowercase (để resolve call instance). */
  dbs: ReadonlyMap<string, IrDb>;
  /** Tên file nguồn. */
  source: string;
}

export interface LoweredNetwork {
  stmts: IrStmt[];
  /** UId (trong mạng này) → chỉ số câu lệnh IR. */
  srcMap: Record<string, number[]>;
  /** Temp sinh ra khi output nuôi pin in (thêm vào IrInterface.temp). */
  temps: IrVar[];
  /** Số node đã chuyển / tổng số node. */
  converted: number;
  total: number;
  /** Tên các Part/Call không hỗ trợ trong mạng. */
  unsupported: string[];
}

export interface LowerFlgNetResult {
  lowered?: LoweredNetwork;
  diagnostics: Diagnostic[];
}

/** Giá trị của một pin (biểu thức đọc + đích ghi khi là biến). */
interface PinValue {
  expr: IrExpr;
  type: IrType;
  /** UId các node đã sinh ra giá trị này (để srcMap — truyền xuôi). */
  producers: string[];
  /** LValue ghi được (khi giá trị là một biến) — undefined khi là hằng/kết quả hộp. */
  target?: IrLValue;
}

const BOOL: IrType = 'Bool';
const INT: IrType = 'Int';
const REAL: IrType = 'Real';

function constExpr(value: boolean | number, type: IrType): IrExpr {
  return { op: 'const', type, value };
}

function loadExpr(ref: IrLValue, type: IrType): IrExpr {
  return { op: 'load', type, ref };
}

function boolConst(value: boolean): IrExpr {
  return constExpr(value, BOOL);
}

/** Bọc convert khi widening; bằng nhau thì giữ nguyên; khác → undefined. */
function convertIfNeeded(e: IrExpr, from: IrType, to: IrType): IrExpr | undefined {
  if (irTypeEquals(from, to)) return e;
  if (isPrimitive(from) && isPrimitive(to) && widen(from, to)) {
    return { op: 'convert', from, to, a: e };
  }
  return undefined;
}

/** Kiểu của biến local theo tên lowercase (từ IrInterface của block). */
function localTypesFromIface(iface: IrInterface): ReadonlyMap<string, IrType> {
  const map = new Map<string, IrType>();
  for (const section of [iface.input, iface.output, iface.inout, iface.static, iface.temp]) {
    for (const v of section) map.set(v.name.toLowerCase(), v.type);
  }
  return map;
}

/** Đi vào struct theo tên field (không phân biệt hoa/thường). */
function structFieldType(type: IrType, field: string): IrType | undefined {
  if (typeof type !== 'object' || type.kind !== 'struct') return undefined;
  const found = type.fields.find((f) => f.name.toLowerCase() === field.toLowerCase());
  return found?.type;
}

/** Chuyển hằng SimaticML (ConstantType/ConstantValue) thành IrExpr + kiểu. */
function constantExpr(
  typeRaw: string,
  valueRaw: string,
  udtTypes: ReadonlyMap<string, IrType>,
): { expr: IrExpr; type: IrType } | undefined {
  const parsed = parseDatatype(typeRaw);
  if (!parsed.ok) return undefined;
  const type = datatypeToIrType(parsed.datatype, udtTypes);
  if (type === undefined) return undefined;
  if (type === 'Bool') {
    if (valueRaw === 'true' || valueRaw === '1') return { expr: boolConst(true), type };
    if (valueRaw === 'false' || valueRaw === '0') return { expr: boolConst(false), type };
    return undefined;
  }
  if (typeof type !== 'string') return undefined;
  const num = Number(valueRaw);
  if (Number.isNaN(num)) return undefined;
  if (type === 'Time') return { expr: constExpr(num, 'Time'), type };
  return { expr: constExpr(num, type), type };
}

class FlgLowerer {
  private readonly pinValues = new Map<string, PinValue>();
  private readonly pinWires = new Map<string, { wireUid: string; source: 'value' | 'target' }[]>();
  private readonly stmts: IrStmt[] = [];
  private readonly srcMap: Record<string, number[]> = {};
  private readonly temps: IrVar[] = [];
  private readonly tempNames = new Set<string>();
  private readonly diagnostics: Diagnostic[] = [];
  private readonly unsupported: string[] = [];
  private converted = 0;
  private failed = false;
  /** `--on-unsupported skip` đã gặp lệnh không hỗ trợ → bỏ cả block. */
  private skipped = false;

  constructor(
    private readonly graph: PinGraph,
    private readonly ctx: FlgLowerContext,
    private readonly onUnsupported: OnUnsupported,
  ) {
    // Chỉ mục ngược: pin → wire (phân biệt pin nhận giá trị và pin đích ghi).
    for (const wire of graph.wires) {
      const c = classifyWire(wire, graph.nodes);
      for (const pin of c.inPins) {
        const list = this.pinWires.get(`${pin.uid}:${pin.pin}`) ?? [];
        list.push({ wireUid: wire.uid, source: 'value' });
        this.pinWires.set(`${pin.uid}:${pin.pin}`, list);
      }
      for (const pin of c.targets) {
        const list = this.pinWires.get(`${pin.uid}:${pin.pin}`) ?? [];
        list.push({ wireUid: wire.uid, source: 'target' });
        this.pinWires.set(`${pin.uid}:${pin.pin}`, list);
      }
    }
  }

  private error(code: string, message: string): void {
    this.failed = true;
    this.diagnostics.push(smlDiag(code, `${message} (block '${this.ctx.block.name}', file '${this.ctx.source}')`, this.ctx.source));
  }

  /** Cảnh báo không làm hỏng block (PID-W001 alias PID_Compact, P6.2.2). */
  private warnPidCompact(node: FlgNode): void {
    if (!isPidCompactAlias(node.name)) return;
    this.diagnostics.push(
      smlDiag(
        'PID-W001',
        `${PID_COMPACT_ALIAS_WARNING} (UId ${node.uid}, block '${this.ctx.block.name}', file '${this.ctx.source}')`,
        this.ctx.source,
      ),
    );
  }

  private unsupportedDiag(name: string, detail: string): void {
    this.unsupported.push(name);
    this.diagnostics.push(
      smlDiag('SML-U003', `Lệnh '${name}' chưa hỗ trợ trong logic (${detail}) — block '${this.ctx.block.name}' (file '${this.ctx.source}')`, this.ctx.source),
    );
  }

  /** Phát câu lệnh; ghi srcMap cho mọi producer của giá trị đã dùng. */
  private emit(stmt: IrStmt, producers: readonly string[]): void {
    const index = this.stmts.length;
    this.stmts.push(stmt);
    for (const uid of producers) {
      const list = this.srcMap[uid] ?? [];
      if (!list.includes(index)) list.push(index);
      this.srcMap[uid] = list;
    }
  }

  /** Ghi srcMap cho một node đã sinh giá trị nhưng không phát câu lệnh nào. */
  private recordNode(uid: string): void {
    if (this.srcMap[uid] === undefined) this.srcMap[uid] = [];
  }

  /** Tạo temp mới (tên duy nhất trong block) cho output nuôi pin in. */
  private newTemp(uid: string, pin: string, type: IrType): IrLValue {
    const base = `__flg_${uid}_${pin}`;
    let name = base;
    let n = 2;
    while (this.tempNames.has(name.toLowerCase())) {
      name = `${base}_${String(n)}`;
      n += 1;
    }
    this.tempNames.add(name.toLowerCase());
    this.temps.push({ name, type });
    return { k: 'local', name };
  }

  /** Giá trị của một wire (nguồn duy nhất) — node nguồn đã hạ trước (topo). */
  private wireValue(wireUid: string): PinValue | undefined {
    const wire = this.graph.wires.find((w) => w.uid === wireUid);
    if (wire === undefined) return undefined;
    const c = classifyWire(wire, this.graph.nodes);
    const src = c.source;
    if (src === undefined) {
      // Wire chạm tới pin của Part lạ (không phân loại được nguồn): giá trị
      // chỉ có khi node đó đã stub (pre-pass) — lấy pinValue đã stub.
      for (const end of wire.ends) {
        if (end.kind !== 'name') continue;
        const v = this.pinValues.get(`${end.uid}:${end.pin}`);
        if (v !== undefined) return v;
      }
      return undefined;
    }
    if (src.kind === 'powerrail') return { expr: boolConst(true), type: BOOL, producers: [] };
    if (src.kind === 'ident') {
      return this.pinValues.get(`${src.uid}:value`);
    }
    return this.pinValues.get(`${src.uid}:${src.pin}`);
  }

  /**
   * Giá trị vào một pin in: OR các wire (chỉ Bool; khác kiểu → E010).
   * `undefined` = pin chưa nối (dùng mặc định ở caller).
   */
  private pinInput(uid: string, pin: string): PinValue | undefined {
    const wires = this.pinWires.get(`${uid}:${pin}`) ?? [];
    const values: PinValue[] = [];
    for (const w of wires) {
      if (w.source !== 'value') continue;
      const v = this.wireValue(w.wireUid);
      if (v === undefined) {
        this.error('SML-E010', `không tính được giá trị wire ${w.wireUid} vào pin '${pin}' của node UId ${uid}`);
        return undefined;
      }
      values.push(v);
    }
    if (values.length === 0) return undefined;
    const first = values[0] as PinValue;
    if (values.length === 1) return first;
    // Nhiều wire → OR (chỉ Bool).
    for (const v of values) {
      if (!irTypeEquals(v.type, BOOL)) {
        this.error('SML-E010', `pin '${pin}' của node UId ${uid} có nhiều wire nhưng giá trị không phải Bool`);
        return undefined;
      }
    }
    let acc: IrExpr = first.expr;
    const producers = [...first.producers];
    for (const v of values.slice(1)) {
      acc = { op: 'binary', fn: 'or', type: BOOL, a: acc, b: v.expr };
      for (const p of v.producers) if (!producers.includes(p)) producers.push(p);
    }
    return { expr: acc, type: BOOL, producers };
  }

  /**
   * Đích ghi của một pin target (operand của Coil / bit của PBox/NBox):
   * IdentCon duy nhất trên wire → biến. `undefined` = chưa nối / không phải biến.
   */
  private pinTarget(uid: string, pin: string): PinValue | undefined {
    const wires = this.pinWires.get(`${uid}:${pin}`) ?? [];
    const targets = wires.filter((w) => w.source === 'target');
    if (targets.length === 0) return undefined;
    if (targets.length > 1) {
      this.error('SML-E010', `pin đích '${pin}' của node UId ${uid} có nhiều wire`);
      return undefined;
    }
    const wire = this.graph.wires.find((w) => w.uid === (targets[0] as { wireUid: string }).wireUid);
    if (wire === undefined) return undefined;
    for (const end of wire.ends) {
      if (end.kind !== 'ident') continue;
      const v = this.pinValues.get(`${end.uid}:value`);
      if (v === undefined || v.target === undefined) {
        this.error('SML-E010', `đích ghi của pin '${pin}' (node UId ${uid}) không phải biến`);
        return undefined;
      }
      return { expr: loadExpr(v.target, v.type), type: v.type, producers: [...v.producers], target: v.target };
    }
    this.error('SML-E010', `pin đích '${pin}' của node UId ${uid} không nối tới biến nào`);
    return undefined;
  }

  /** Resolve một Access thành PinValue (biến hoặc hằng). */
  private resolveAccess(node: FlgNode): PinValue | undefined {
    const access = node.access;
    if (access === undefined) {
      this.error('SML-E010', `Access UId ${node.uid} không có nội dung`);
      return undefined;
    }
    if (access.constant !== undefined) {
      const c = constantExpr(access.constant.type, access.constant.value, this.ctx.udtTypes);
      if (c === undefined) {
        this.error('SML-U010', `hằng kiểu '${access.constant.type}' chưa hỗ trợ`);
        return undefined;
      }
      return { expr: c.expr, type: c.type, producers: [node.uid] };
    }
    const components = access.components;
    if (components === undefined || components.length === 0) {
      this.error('SML-E010', `Access UId ${node.uid} không có Component nào`);
      return undefined;
    }
    if (access.scope === 'LocalVariable') {
      return this.resolveLocal(components, node.uid);
    }
    if (access.scope === 'GlobalVariable') {
      const resolved = this.ctx.resolveGlobal(components);
      if (resolved === undefined) {
        this.error('SML-E010', `biến global '${components.join('.')}' không tìm thấy (tag/DB)`);
        return undefined;
      }
      return { expr: loadExpr(resolved.ref, resolved.type), type: resolved.type, producers: [node.uid], target: resolved.ref };
    }
    this.error('SML-E010', `Access UId ${node.uid} có Scope lạ '${access.scope}'`);
    return undefined;
  }

  /** Resolve biến local: `#x` → local; `#a.b…` → static path (như SCL lowerer). */
  private resolveLocal(components: readonly string[], uid: string): PinValue | undefined {
    const localTypes = localTypesFromIface(this.ctx.iface);
    const first = components[0] as string;
    let type = localTypes.get(first.toLowerCase());
    if (type === undefined) {
      this.error('SML-E010', `biến local '${first}' không có trong interface của block '${this.ctx.block.name}'`);
      return undefined;
    }
    if (components.length === 1) {
      const ref: IrLValue = { k: 'local', name: first };
      return { expr: loadExpr(ref, type), type, producers: [uid], target: ref };
    }
    const path = [first];
    for (const comp of components.slice(1)) {
      const next = structFieldType(type, comp);
      if (next === undefined) {
        this.error('SML-E010', `biến local '${components.join('.')}' không tìm thấy field '${comp}'`);
        return undefined;
      }
      type = next;
      path.push(comp);
    }
    const ref: IrLValue = { k: 'static', path };
    return { expr: loadExpr(ref, type), type, producers: [uid], target: ref };
  }

  /** Yêu cầu một PinValue là Bool (vd operand của Contact). */
  private requireBool(v: PinValue | undefined, what: string, uid: string): PinValue | undefined {
    if (v === undefined) {
      this.error('SML-E010', `${what} của node UId ${uid} chưa nối`);
      return undefined;
    }
    if (!irTypeEquals(v.type, BOOL)) {
      this.error('SML-E010', `${what} của node UId ${uid} phải là Bool (đang là ${JSON.stringify(v.type)})`);
      return undefined;
    }
    return v;
  }

  /** Giá trị EN của một hộp/call (chưa nối = luôn bật). */
  private enValue(uid: string): PinValue {
    const en = this.pinInput(uid, 'en');
    if (en === undefined) return { expr: boolConst(true), type: BOOL, producers: [uid] };
    if (!irTypeEquals(en.type, BOOL)) {
      this.error('SML-E010', `pin 'en' của node UId ${uid} phải là Bool`);
      return { expr: boolConst(true), type: BOOL, producers: [uid] };
    }
    return en;
  }

  /** Bọc câu lệnh trong `if (en)` khi en không phải hằng true. */
  private gateByEn(en: PinValue, body: IrStmt[], producers: readonly string[]): void {
    if (en.expr.op === 'const' && en.expr.value === true) {
      for (const s of body) this.emit(s, producers);
      return;
    }
    this.emit({ op: 'if', cond: en.expr, then: body, elsif: [], else: [] }, producers);
  }

  /**
   * Phân phối giá trị đầu ra của một hộp/call (đã tính xong) tới consumer.
   * - Chỉ varSink (biến): ghi trực tiếp (mỗi biến một assign, convert nếu cần).
   * - Có inPin consumer: temp làm đích chính; PinValue = load(temp); ghi từ
   *   temp sang varSink sau đó.
   * - Không consumer: bỏ giá trị (vẫn đếm là đã chuyển).
   * Trả về PinValue cho pin out (khi có inPin consumer), hoặc undefined.
   */
  private deliverOutput(
    uid: string,
    pin: string,
    result: IrExpr,
    resultType: IrType,
    producers: readonly string[],
    gate: PinValue | undefined,
  ): PinValue | undefined {
    const consumers = this.outputConsumers(uid, pin);
    if (consumers.varSinks.length === 0 && consumers.inPins.length === 0) return undefined;
    const write = (target: IrLValue, targetType: IrType): IrStmt | undefined => {
      const converted = convertIfNeeded(result, resultType, targetType);
      if (converted === undefined) {
        this.error('SML-E010', `không convert được kết quả pin '${pin}' (node UId ${uid}) từ ${JSON.stringify(resultType)} sang ${JSON.stringify(targetType)} (không phải widening)`);
        return undefined;
      }
      return { op: 'assign', target, value: converted };
    };
    if (consumers.inPins.length > 0) {
      const temp = this.newTemp(uid, pin, resultType);
      const assignTemp = write(temp, resultType);
      if (assignTemp === undefined) return undefined;
      if (gate !== undefined) this.gateByEn(gate, [assignTemp], producers);
      else this.emit(assignTemp, producers);
      for (const sink of consumers.varSinks) {
        const converted = convertIfNeeded(loadExpr(temp, resultType), resultType, sink.type);
        if (converted === undefined) {
          this.error('SML-E010', `không convert được kết quả pin '${pin}' (node UId ${uid}) từ ${JSON.stringify(resultType)} sang ${JSON.stringify(sink.type)} (không phải widening)`);
          return undefined;
        }
        // Ghi từ temp (không phải từ result) để varSink nhận đúng giá trị đã tính.
        const fromTemp: IrStmt = { op: 'assign', target: sink.ref, value: converted };
        if (gate !== undefined) this.gateByEn(gate, [fromTemp], producers);
        else this.emit(fromTemp, producers);
      }
      return { expr: loadExpr(temp, resultType), type: resultType, producers: [uid, ...producers], target: temp };
    }
    for (const sink of consumers.varSinks) {
      const stmt = write(sink.ref, sink.type);
      if (stmt === undefined) return undefined;
      if (gate !== undefined) this.gateByEn(gate, [stmt], producers);
      else this.emit(stmt, producers);
    }
    return undefined;
  }

  /** Consumer của một pin out: biến nhận giá trị + pin in nhận giá trị. */
  private outputConsumers(uid: string, pin: string): { varSinks: { ref: IrLValue; type: IrType }[]; inPins: { uid: string; pin: string }[] } {
    const varSinks: { ref: IrLValue; type: IrType }[] = [];
    const inPins: { uid: string; pin: string }[] = [];
    for (const wire of this.graph.wires) {
      const c = classifyWire(wire, this.graph.nodes);
      const src = c.source;
      if (src === undefined || src.kind !== 'name' || src.uid !== uid || src.pin !== pin) continue;
      for (const sinkUid of c.varSinks) {
        const v = this.pinValues.get(`${sinkUid}:value`);
        if (v !== undefined && v.target !== undefined) varSinks.push({ ref: v.target, type: v.type });
      }
      for (const p of c.inPins) inPins.push(p);
    }
    return { varSinks, inPins };
  }

  /** Phát sentinel stub cho một node không hỗ trợ + fail-safe output. */
  private stubNode(node: FlgNode): void {
    const producers = [node.uid];
    this.emit(
      { op: 'callSys', fn: SML_UNSUPPORTED_SENTINEL, inArgs: [], outArgs: [] },
      producers,
    );
    // Fail-safe: output của node stub = false (Bool) / 0 (số) để consumer
    // đọc giá trị an toàn, không ghi bậy. Pin nào wire chạm tới thì stub
    // pin đó (Part lạ không biết tên pin out trước).
    const failSafe = (pin: string, type: IrType = BOOL): void => {
      const key = `${node.uid}:${pin}`;
      if (this.pinValues.has(key)) return;
      const value = type === BOOL ? boolConst(false) : constExpr(0, type);
      this.pinValues.set(key, { expr: value, type, producers });
    };
    failSafe('eno');
    if (node.kind === 'call') {
      for (const param of node.params ?? []) {
        if (param.section !== 'Output' && param.section !== 'Return') continue;
        const parsed = parseDatatype(param.type);
        const type = parsed.ok ? datatypeToIrType(parsed.datatype, this.ctx.udtTypes) : undefined;
        failSafe(param.name.toLowerCase(), type ?? BOOL);
      }
    } else {
      // Part lạ: stub mọi pin out mà wire chạm tới (trừ pin in/target).
      for (const wire of this.graph.wires) {
        for (const end of wire.ends) {
          if (end.kind !== 'name' || end.uid !== node.uid) continue;
          if (end.pin === 'in' || end.pin === 'en' || end.pin === 'operand' || end.pin === 'bit') continue;
          failSafe(end.pin);
        }
      }
      failSafe('out');
    }
  }

  /** Xử lý một node không hỗ trợ theo --on-unsupported. `false` = dừng hạ block. */
  private handleUnsupported(node: FlgNode, detail: string): boolean {
    const name = node.kind === 'call' ? `Call ${node.name}` : `Part ${node.name}`;
    if (this.onUnsupported === 'fail') {
      throw new Error(`SML-U003: lệnh '${name}' chưa hỗ trợ trong logic (${detail}) — block '${this.ctx.block.name}' (--on-unsupported fail)`);
    }
    if (this.onUnsupported === 'skip') {
      this.unsupportedDiag(name, detail);
      this.skipped = true;
      return false;
    }
    this.unsupportedDiag(name, detail);
    this.stubNode(node);
    return true;
  }

  /** Node có phải lệnh không hỗ trợ (chưa cần đọc wire) — dùng cho pre-pass stub. */
  private unsupportedReason(node: FlgNode): string | undefined {
    if (node.kind === 'part') {
      const upper = node.name.toUpperCase();
      if (upper === 'CONTACT' || upper === 'COIL' || upper === 'SCOIL' || upper === 'RCOIL' || upper === 'PBOX' || upper === 'NBOX') {
        return undefined;
      }
      if (boxSpecFor(node.name) !== undefined) return undefined;
      return 'không có trong bảng lệnh P5.8 (M1 §3 + §5.1 BoxFn + std lib)';
    }
    if (getStdBlockDef(node.name) !== undefined) return undefined;
    if (this.ctx.interfaces.get(node.name.toLowerCase()) === undefined) {
      return `block '${node.name}' không có trong đợt import`;
    }
    const blockType = (node.blockType ?? '').toUpperCase();
    if (blockType !== 'FB' && blockType !== 'FC') {
      return `BlockType '${node.blockType ?? '?'}' chưa hỗ trợ`;
    }
    return undefined;
  }

  /**
   * Ghi output của một node thuần biểu thức (Contact / PBox/NBox / compare)
   * vào biến (khi out nối trực tiếp tới biến — không qua Coil).
   */
  private deliverPureOutput(uid: string, out: IrExpr, producers: readonly string[]): void {
    const consumers = this.outputConsumers(uid, 'out');
    for (const sink of consumers.varSinks) {
      if (!irTypeEquals(sink.type, BOOL)) {
        this.error('SML-E010', `output của node UId ${uid} nối tới biến không phải Bool`);
        continue;
      }
      this.emit({ op: 'assign', target: sink.ref, value: out }, producers);
    }
  }

  private lowerContact(node: FlgNode): void {
    const inVal = this.requireBool(this.pinInput(node.uid, 'in'), `pin 'in'`, node.uid);
    const opVal = this.requireBool(this.pinInput(node.uid, 'operand'), `pin 'operand'`, node.uid);
    if (inVal === undefined || opVal === undefined) return;
    const operand = node.negated.has('operand')
      ? { op: 'unary', fn: 'not', type: BOOL, a: opVal.expr } as IrExpr
      : opVal.expr;
    const expr: IrExpr = { op: 'binary', fn: 'and', type: BOOL, a: inVal.expr, b: operand };
    const producers = [node.uid, ...inVal.producers, ...opVal.producers];
    this.pinValues.set(`${node.uid}:out`, {
      expr,
      type: BOOL,
      producers,
    });
    this.deliverPureOutput(node.uid, expr, producers);
    this.recordNode(node.uid);
  }

  private lowerCoil(node: FlgNode): void {
    const kind = node.name.toUpperCase();
    const inVal = this.requireBool(this.pinInput(node.uid, 'in'), `pin 'in'`, node.uid);
    const target = this.pinTarget(node.uid, 'operand');
    if (inVal === undefined || target === undefined) return;
    if (target.target === undefined) {
      this.error('SML-E010', `pin 'operand' của Coil UId ${node.uid} không phải biến`);
      return;
    }
    if (!irTypeEquals(target.type, BOOL)) {
      this.error('SML-E010', `pin 'operand' của Coil UId ${node.uid} phải là Bool`);
      return;
    }
    const value = node.negated.has('operand')
      ? { op: 'unary', fn: 'not', type: BOOL, a: inVal.expr } as IrExpr
      : inVal.expr;
    const producers = [node.uid, ...inVal.producers, ...target.producers];
    if (kind === 'COIL') {
      this.emit({ op: 'assign', target: target.target, value }, producers);
    } else if (kind === 'SCOIL') {
      this.emit({ op: 'if', cond: value, then: [{ op: 'assign', target: target.target, value: boolConst(true) }], elsif: [], else: [] }, producers);
    } else {
      this.emit({ op: 'if', cond: value, then: [{ op: 'assign', target: target.target, value: boolConst(false) }], elsif: [], else: [] }, producers);
    }
  }

  private lowerEdgeBox(node: FlgNode): void {
    const isP = node.name.toUpperCase() === 'PBOX';
    const inVal = this.requireBool(this.pinInput(node.uid, 'in'), `pin 'in'`, node.uid);
    const opVal = this.requireBool(this.pinInput(node.uid, 'operand'), `pin 'operand'`, node.uid);
    const bit = this.pinTarget(node.uid, 'bit');
    if (inVal === undefined || opVal === undefined || bit === undefined || bit.target === undefined) {
      if (bit !== undefined && bit.target === undefined) {
        this.error('SML-E010', `pin 'bit' của ${node.name} UId ${node.uid} không phải biến`);
      }
      return;
    }
    if (!irTypeEquals(bit.type, BOOL)) {
      this.error('SML-E010', `pin 'bit' của ${node.name} UId ${node.uid} phải là Bool`);
      return;
    }
    const bitExpr = loadExpr(bit.target, BOOL);
    const operand = isP ? opVal.expr : ({ op: 'unary', fn: 'not', type: BOOL, a: opVal.expr } as IrExpr);
    const bitCond = isP
      ? ({ op: 'unary', fn: 'not', type: BOOL, a: bitExpr } as IrExpr)
      : bitExpr;
    const out: IrExpr = {
      op: 'binary',
      fn: 'and',
      type: BOOL,
      a: { op: 'binary', fn: 'and', type: BOOL, a: inVal.expr, b: operand },
      b: bitCond,
    };
    const producers = [node.uid, ...inVal.producers, ...opVal.producers, ...bit.producers];
    // bit := operand (ghi không điều kiện, như LAD pos).
    this.emit({ op: 'assign', target: bit.target, value: opVal.expr }, producers);
    this.pinValues.set(`${node.uid}:out`, { expr: out, type: BOOL, producers });
    this.deliverPureOutput(node.uid, out, producers);
    this.recordNode(node.uid);
  }

  private lowerCompare(node: FlgNode, specName: string): void {
    const en = this.enValue(node.uid);
    const in1 = this.pinInput(node.uid, 'in1');
    const in2 = this.pinInput(node.uid, 'in2');
    const a = in1 ?? { expr: constExpr(0, INT), type: INT, producers: [node.uid] as string[] };
    const b = in2 ?? { expr: constExpr(0, INT), type: INT, producers: [node.uid] as string[] };
    const common = commonType(a.type, b.type);
    if (common === undefined) {
      this.error('SML-E010', `so sánh '${specName}' UId ${node.uid}: kiểu ${JSON.stringify(a.type)} và ${JSON.stringify(b.type)} không có kiểu chung`);
      return;
    }
    const ca = convertIfNeeded(a.expr, a.type, common);
    const cb = convertIfNeeded(b.expr, b.type, common);
    if (ca === undefined || cb === undefined) {
      this.error('SML-E010', `so sánh '${specName}' UId ${node.uid}: không convert được về kiểu chung`);
      return;
    }
    const fn = ({ EQ: 'eq', NE: 'ne', LT: 'lt', LE: 'le', GT: 'gt', GE: 'ge' } as const)[specName as 'EQ' | 'NE' | 'LT' | 'LE' | 'GT' | 'GE'];
    const cmp: IrExpr = { op: 'binary', fn, type: BOOL, a: ca, b: cb };
    const out: IrExpr = { op: 'binary', fn: 'and', type: BOOL, a: en.expr, b: cmp };
    const producers = [node.uid, ...en.producers, ...a.producers, ...b.producers];
    this.pinValues.set(`${node.uid}:out`, { expr: out, type: BOOL, producers });
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    // Compare out nuôi biến trực tiếp → ghi assign (biểu thức thuần, không temp).
    this.deliverPureOutput(node.uid, out, producers);
    this.recordNode(node.uid);
  }

  private lowerMath(node: FlgNode, specName: string): void {
    const en = this.enValue(node.uid);
    const in1 = this.pinInput(node.uid, 'in1');
    const in2 = this.pinInput(node.uid, 'in2');
    const a = in1 ?? { expr: constExpr(0, INT), type: INT, producers: [node.uid] as string[] };
    const b = in2 ?? { expr: constExpr(0, INT), type: INT, producers: [node.uid] as string[] };
    const resultType = commonType(a.type, b.type);
    if (resultType === undefined) {
      this.error('SML-E010', `toán '${specName}' UId ${node.uid}: kiểu ${JSON.stringify(a.type)} và ${JSON.stringify(b.type)} không có kiểu chung`);
      return;
    }
    const ca = convertIfNeeded(a.expr, a.type, resultType);
    const cb = convertIfNeeded(b.expr, b.type, resultType);
    if (ca === undefined || cb === undefined) {
      this.error('SML-E010', `toán '${specName}' UId ${node.uid}: không convert được về kiểu chung`);
      return;
    }
    const fn = ({ ADD: 'add', SUB: 'sub', MUL: 'mul', DIV: 'div' } as const)[specName as 'ADD' | 'SUB' | 'MUL' | 'DIV'];
    const result: IrExpr = { op: 'binary', fn, type: resultType, a: ca, b: cb };
    const producers = [node.uid, ...en.producers, ...a.producers, ...b.producers];
    const delivered = this.deliverOutput(node.uid, 'out', result, resultType, producers, en);
    if (delivered !== undefined) this.pinValues.set(`${node.uid}:out`, delivered);
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  private lowerMoveConvert(node: FlgNode, isConvert: boolean): void {
    const en = this.enValue(node.uid);
    const inVal = this.pinInput(node.uid, 'in') ?? { expr: constExpr(0, INT), type: INT, producers: [node.uid] as string[] };
    const producers = [node.uid, ...en.producers, ...inVal.producers];
    if (!isConvert) {
      const delivered = this.deliverOutput(node.uid, 'out', inVal.expr, inVal.type, producers, en);
      if (delivered !== undefined) this.pinValues.set(`${node.uid}:out`, delivered);
    } else {
      // Convert: kiểu đích = kiểu của varSink đầu tiên (nếu có); không có
      // varSink thì giữ nguyên kiểu vào (consumer tự convert khi cần).
      const consumers = this.outputConsumers(node.uid, 'out');
      const targetType = consumers.varSinks[0]?.type ?? inVal.type;
      const result: IrExpr =
        irTypeEquals(inVal.type, targetType)
          ? inVal.expr
          : { op: 'convert', from: inVal.type, to: targetType, a: inVal.expr };
      const delivered = this.deliverOutput(node.uid, 'out', result, targetType, producers, en);
      if (delivered !== undefined) this.pinValues.set(`${node.uid}:out`, delivered);
    }
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  private lowerNormScale(node: FlgNode, isScale: boolean): void {
    const en = this.enValue(node.uid);
    const min = this.pinInput(node.uid, 'min') ?? { expr: constExpr(0, REAL), type: REAL, producers: [node.uid] as string[] };
    const value = this.pinInput(node.uid, 'value') ?? { expr: constExpr(0, REAL), type: REAL, producers: [node.uid] as string[] };
    const max = this.pinInput(node.uid, 'max') ?? { expr: constExpr(0, REAL), type: REAL, producers: [node.uid] as string[] };
    const producers = [node.uid, ...en.producers, ...min.producers, ...value.producers, ...max.producers];
    const cMin = convertIfNeeded(min.expr, min.type, REAL);
    const cValue = convertIfNeeded(value.expr, value.type, REAL);
    const cMax = convertIfNeeded(max.expr, max.type, REAL);
    if (cMin === undefined || cValue === undefined || cMax === undefined) {
      this.error('SML-E010', `${isScale ? 'SCALE_X' : 'NORM_X'} UId ${node.uid}: không convert được đối số về Real`);
      return;
    }
    if (!isScale) {
      const result: IrExpr = { op: 'intrinsic', fn: 'NORM_X', type: REAL, args: [cMin, cValue, cMax] };
      const delivered = this.deliverOutput(node.uid, 'out', result, REAL, producers, en);
      if (delivered !== undefined) this.pinValues.set(`${node.uid}:out`, delivered);
    } else {
      const consumers = this.outputConsumers(node.uid, 'out');
      const targetType = consumers.varSinks[0]?.type ?? REAL;
      const result: IrExpr = { op: 'intrinsic', fn: 'SCALE_X', type: targetType, args: [cMin, cValue, cMax] };
      const delivered = this.deliverOutput(node.uid, 'out', result, targetType, producers, en);
      if (delivered !== undefined) this.pinValues.set(`${node.uid}:out`, delivered);
    }
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  private lowerLimitMinMax(node: FlgNode, specName: string): void {
    const en = this.enValue(node.uid);
    const producers = [node.uid, ...en.producers];
    const inputs: PinValue[] = [];
    if (specName === 'LIMIT') {
      for (const pin of ['mn', 'in', 'mx']) {
        const v = this.pinInput(node.uid, pin) ?? { expr: constExpr(0, INT), type: INT, producers: [node.uid] as string[] };
        inputs.push(v);
        producers.push(...v.producers);
      }
    } else {
      // MIN/MAX: in1, in2, … (variadic — lấy mọi pin inN đã nối).
      const n = 2;
      for (let i = 1; i <= n; i++) {
        const v = this.pinInput(node.uid, `in${String(i)}`);
        if (v !== undefined) {
          inputs.push(v);
          producers.push(...v.producers);
        }
      }
      // Quét thêm in3..in8 nếu có (giới hạn thực tế của hộp).
      for (let i = 3; i <= 8; i++) {
        const v = this.pinInput(node.uid, `in${String(i)}`);
        if (v !== undefined) {
          inputs.push(v);
          producers.push(...v.producers);
        }
      }
      if (inputs.length < 2) {
        const d = { expr: constExpr(0, INT), type: INT, producers: [node.uid] as string[] };
        while (inputs.length < 2) inputs.push(d);
      }
    }
    let resultType = (inputs[0] as PinValue).type;
    for (const v of inputs.slice(1)) {
      const common = commonType(resultType, v.type);
      if (common === undefined) {
        this.error('SML-E010', `'${specName}' UId ${node.uid}: kiểu không có kiểu chung`);
        return;
      }
      resultType = common;
    }
    const args: IrExpr[] = [];
    for (const v of inputs) {
      const c = convertIfNeeded(v.expr, v.type, resultType);
      if (c === undefined) {
        this.error('SML-E010', `'${specName}' UId ${node.uid}: không convert được về kiểu chung`);
        return;
      }
      args.push(c);
    }
    const folded = foldMinMax(specName, resultType, args);
    const delivered = this.deliverOutput(node.uid, 'out', folded, resultType, producers, en);
    if (delivered !== undefined) this.pinValues.set(`${node.uid}:out`, delivered);
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  /** Resolve instance của hộp/call: GlobalVariable → dbField, LocalVariable → local. */
  private resolveInstance(node: FlgNode): IrLValue | undefined {
    const instance = node.instance;
    if (instance === undefined) {
      this.error('SML-E010', `hộp/call '${node.name}' UId ${node.uid} thiếu Instance`);
      return undefined;
    }
    if (instance.scope === 'GlobalVariable') {
      const db = this.ctx.dbs.get(instance.name.toLowerCase());
      if (db === undefined) {
        this.error('SML-E010', `instance DB '${instance.name}' của '${node.name}' (UId ${node.uid}) không có trong đợt import`);
        return undefined;
      }
      return { k: 'dbField', db: db.name, path: [] };
    }
    if (instance.scope === 'LocalVariable') {
      return { k: 'local', name: instance.name };
    }
    this.error('SML-E010', `Instance của '${node.name}' (UId ${node.uid}) có Scope lạ '${instance.scope}'`);
    return undefined;
  }

  private lowerStdBox(node: FlgNode): void {
    this.warnPidCompact(node);
    const def = getStdBlockDef(node.name);
    if (def === undefined) {
      this.error('SML-E010', `hộp chuẩn '${node.name}' không có trong std lib`);
      return;
    }
    const en = this.enValue(node.uid);
    const instance = this.resolveInstance(node);
    if (instance === undefined) return;
    const inArgs: [string, IrExpr][] = [];
    const producers = [node.uid, ...en.producers];
    for (const field of def.input) {
      const v = this.pinInput(node.uid, field.name.toLowerCase());
      if (v === undefined) continue;
      producers.push(...v.producers);
      const converted = convertIfNeeded(v.expr, v.type, field.type);
      if (converted === undefined) {
        this.error('SML-E010', `không convert được pin '${field.name}' của '${node.name}' (UId ${node.uid}) về ${field.type}`);
        return;
      }
      inArgs.push([field.name, converted]);
    }
    // Output: temp khi nuôi pin in, biến khi ghi trực tiếp (xem planCallOutputs).
    const outTypes = new Map(def.output.map((f) => [f.name.toLowerCase(), f.type as IrType]));
    const { outArgs, postStmts, pinOutputs } = this.planCallOutputs(node, def.output.map((f) => f.name), outTypes);
    this.emit(
      { op: 'callSys', fn: def.name, instance, inArgs, outArgs },
      producers,
    );
    for (const s of postStmts) this.emit(s, producers);
    for (const [pin, pv] of pinOutputs) this.pinValues.set(`${node.uid}:${pin}`, pv);
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  /**
   * Lập kế hoạch outArgs cho một call/callSys: mỗi output pin cần đích
   * (temp khi nuôi pin in, biến khi ghi trực tiếp, bỏ qua khi không dùng).
   * Trả về outArgs + các assign sau call (temp → varSink) + PinValue cho pin.
   * Các assign sau call KHÔNG bọc if EN: hộp chuẩn luôn chạy mỗi scan (M1
   * §5.2) nên temp luôn tươi; call FB bọc if EN thì temp giữ giá trị cũ và
   * ghi lại giá trị cũ là no-op — cả hai đều đúng khi không bọc.
   * Kiểu output lấy từ `outputTypes` (def/interface) trước, rồi mới suy từ
   * varSink — mặc định Bool chỉ là dự phòng cho Q-like không rõ kiểu.
   */
  private planCallOutputs(
    node: FlgNode,
    outputNames: readonly string[],
    outputTypes: ReadonlyMap<string, IrType>,
  ): { outArgs: [string, IrLValue][]; postStmts: IrStmt[]; pinOutputs: [string, PinValue][] } {
    const outArgs: [string, IrLValue][] = [];
    const postStmts: IrStmt[] = [];
    const pinOutputs: [string, PinValue][] = [];
    for (const name of outputNames) {
      const pin = name.toLowerCase();
      const consumers = this.outputConsumers(node.uid, pin);
      if (consumers.varSinks.length === 0 && consumers.inPins.length === 0) continue;
      // Kiểu của output: def/interface trước, rồi varSink, rồi Bool.
      const outType = outputTypes.get(pin) ?? consumers.varSinks[0]?.type ?? BOOL;
      if (consumers.inPins.length > 0) {
        const temp = this.newTemp(node.uid, pin, outType);
        outArgs.push([name, temp]);
        pinOutputs.push([pin, { expr: loadExpr(temp, outType), type: outType, producers: [node.uid], target: temp }]);
        for (const sink of consumers.varSinks) {
          const converted = convertIfNeeded(loadExpr(temp, outType), outType, sink.type);
          if (converted === undefined) {
            this.error('SML-E010', `không convert được output '${pin}' (node UId ${node.uid}) sang kiểu đích`);
            continue;
          }
          postStmts.push({ op: 'assign', target: sink.ref, value: converted });
        }
      } else {
        const sink = consumers.varSinks[0] as { ref: IrLValue; type: IrType };
        outArgs.push([name, sink.ref]);
        for (const extra of consumers.varSinks.slice(1)) {
          const converted = convertIfNeeded(loadExpr(sink.ref, sink.type), sink.type, extra.type);
          if (converted === undefined) {
            this.error('SML-E010', `không convert được output '${pin}' (node UId ${node.uid}) sang kiểu đích`);
            continue;
          }
          postStmts.push({ op: 'assign', target: extra.ref, value: converted });
        }
      }
    }
    return { outArgs, postStmts, pinOutputs };
  }

  private lowerCall(node: FlgNode): void {
    const en = this.enValue(node.uid);
    // Call tới hộp chuẩn (vd TON qua CallInfo BlockType SFB) → callSys.
    const stdDef = getStdBlockDef(node.name);
    if (stdDef !== undefined) {
      this.lowerStdCall(node, stdDef, en);
      return;
    }
    const iface = this.ctx.interfaces.get(node.name.toLowerCase());
    if (iface === undefined) {
      if (!this.handleUnsupported(node, `block '${node.name}' không có trong đợt import`)) return;
      return;
    }
    const blockType = (node.blockType ?? '').toUpperCase();
    if (blockType === 'FB') {
      this.lowerFbCall(node, iface, en);
    } else if (blockType === 'FC') {
      this.lowerFcCall(node, iface, en);
    } else {
      if (!this.handleUnsupported(node, `BlockType '${node.blockType ?? '?'}' chưa hỗ trợ`)) return;
    }
  }

  private lowerStdCall(node: FlgNode, def: StdBlockDef, en: PinValue): void {
    this.warnPidCompact(node);
    // Parameter ngoài interface std → lỗi ồn ào, không bỏ qua im lặng
    // (vd tham số PID_Compact hãng chưa mô phỏng, P6.2.2).
    const known = new Set(
      [...def.input, ...def.output].map((f) => f.name.toLowerCase()),
    );
    for (const param of node.params ?? []) {
      if (!known.has(param.name.toLowerCase())) {
        this.error(
          'SML-E010',
          `tham số '${param.name}' của '${node.name}' (UId ${node.uid}) không có trong interface ${def.name} — chưa mô phỏng, không bỏ qua`,
        );
      }
    }
    const instance = this.resolveInstance(node);
    if (instance === undefined) return;
    const inArgs: [string, IrExpr][] = [];
    const producers = [node.uid, ...en.producers];
    for (const field of def.input) {
      const v = this.pinInput(node.uid, field.name.toLowerCase());
      if (v === undefined) continue;
      producers.push(...v.producers);
      const converted = convertIfNeeded(v.expr, v.type, field.type);
      if (converted === undefined) {
        this.error('SML-E010', `không convert được pin '${field.name}' của '${node.name}' (UId ${node.uid}) về ${field.type}`);
        return;
      }
      inArgs.push([field.name, converted]);
    }
    const outTypes = new Map(def.output.map((f) => [f.name.toLowerCase(), f.type as IrType]));
    const { outArgs, postStmts, pinOutputs } = this.planCallOutputs(node, def.output.map((f) => f.name), outTypes);
    this.emit({ op: 'callSys', fn: def.name, instance, inArgs, outArgs }, producers);
    for (const s of postStmts) this.emit(s, producers);
    for (const [pin, pv] of pinOutputs) this.pinValues.set(`${node.uid}:${pin}`, pv);
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  private lowerFbCall(node: FlgNode, iface: IrInterface, en: PinValue): void {
    const instance = this.resolveInstance(node);
    if (instance === undefined) return;
    const params = new Map((node.params ?? []).map((p) => [p.name.toLowerCase(), p]));
    const inArgs: [string, IrExpr][] = [];
    const outArgs: [string, IrLValue][] = [];
    const inoutArgs: [string, IrLValue][] = [];
    const producers = [node.uid, ...en.producers];
    for (const v of iface.input) {
      const param = params.get(v.name.toLowerCase());
      if (param === undefined) continue;
      const value = this.pinInput(node.uid, v.name.toLowerCase());
      if (value === undefined) continue;
      const converted = convertIfNeeded(value.expr, value.type, v.type);
      if (converted === undefined) {
        this.error('SML-E010', `không convert được tham số '${v.name}' của '${node.name}' (UId ${node.uid}) về ${JSON.stringify(v.type)}`);
        return;
      }
      inArgs.push([v.name, converted]);
      producers.push(...value.producers);
    }
    // Output: đích là biến (varSink) hoặc temp (khi nuôi pin in).
    const outNames = iface.output.map((v) => v.name);
    const outTypes = new Map(iface.output.map((v) => [v.name.toLowerCase(), v.type]));
    const planned = this.planCallOutputs(node, outNames, outTypes);
    for (const [name, target] of planned.outArgs) {
      outArgs.push([name, target]);
    }
    // InOut: đích phải là BIẾN (wire của tham số InOut mang LValue qua
    // pinInput — nguồn là IdentCon). Không có LValue → SML-E010.
    for (const v of iface.inout) {
      const value = this.pinInput(node.uid, v.name.toLowerCase());
      if (value === undefined) continue;
      if (value.target === undefined) {
        this.error('SML-E010', `tham số InOut '${v.name}' của '${node.name}' (UId ${node.uid}) phải nối tới biến (không phải giá trị tính được)`);
        return;
      }
      inoutArgs.push([v.name, value.target]);
      producers.push(...value.producers);
    }
    const callStmt: IrStmt = { op: 'callFb', instance, block: node.name, inArgs, outArgs, inoutArgs };
    this.gateByEn(en, [callStmt], producers);
    for (const s of planned.postStmts) this.emit(s, producers);
    for (const [pin, pv] of planned.pinOutputs) this.pinValues.set(`${node.uid}:${pin}`, pv);
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  private lowerFcCall(node: FlgNode, iface: IrInterface, en: PinValue): void {
    const params = new Map((node.params ?? []).map((p) => [p.name.toLowerCase(), p]));
    const args: [string, IrExpr][] = [];
    const producers = [node.uid, ...en.producers];
    for (const v of iface.input) {
      const param = params.get(v.name.toLowerCase());
      if (param === undefined) continue;
      const value = this.pinInput(node.uid, v.name.toLowerCase());
      if (value === undefined) continue;
      const converted = convertIfNeeded(value.expr, value.type, v.type);
      if (converted === undefined) {
        this.error('SML-E010', `không convert được tham số '${v.name}' của '${node.name}' (UId ${node.uid}) về ${JSON.stringify(v.type)}`);
        return;
      }
      args.push([v.name, converted]);
      producers.push(...value.producers);
    }
    // FC không nhận InOut trong mô hình M1 (typecheck SCL chặn) — tham số
    // InOut đã nối → SML-U003 (không đọc rồi bỏ ghi im lặng).
    for (const v of iface.inout) {
      const value = this.pinInput(node.uid, v.name.toLowerCase());
      if (value === undefined) continue;
      if (!this.handleUnsupported(node, `FC '${node.name}' có tham số InOut '${v.name}' đã nối — M1 không hỗ trợ InOut cho FC`)) return;
      return;
    }
    // FC return: đích là biến (varSink) hoặc temp (khi nuôi pin in).
    // Các assign sau call phải phát SAU callStmt (không phải trước).
    let ret: IrLValue | undefined;
    const postStmts: IrStmt[] = [];
    const retName = 'ret_val';
    const consumers = this.outputConsumers(node.uid, retName);
    if (consumers.varSinks.length > 0 || consumers.inPins.length > 0) {
      const retType = iface.returnType ?? consumers.varSinks[0]?.type ?? INT;
      if (consumers.inPins.length > 0) {
        const temp = this.newTemp(node.uid, retName, retType);
        ret = temp;
        this.pinValues.set(`${node.uid}:${retName}`, { expr: loadExpr(temp, retType), type: retType, producers: [node.uid], target: temp });
        for (const sink of consumers.varSinks) {
          const converted = convertIfNeeded(loadExpr(temp, retType), retType, sink.type);
          if (converted === undefined) {
            this.error('SML-E010', `không convert được Ret_Val của '${node.name}' (UId ${node.uid}) sang kiểu đích`);
            continue;
          }
          postStmts.push({ op: 'assign', target: sink.ref, value: converted });
        }
      } else {
        const sink = consumers.varSinks[0] as { ref: IrLValue; type: IrType };
        ret = sink.ref;
        for (const extra of consumers.varSinks.slice(1)) {
          const converted = convertIfNeeded(loadExpr(sink.ref, sink.type), sink.type, extra.type);
          if (converted === undefined) {
            this.error('SML-E010', `không convert được Ret_Val của '${node.name}' (UId ${node.uid}) sang kiểu đích`);
            continue;
          }
          postStmts.push({ op: 'assign', target: extra.ref, value: converted });
        }
      }
    }
    const callStmt: IrStmt =
      ret !== undefined
        ? { op: 'callFc', block: node.name, args, ret }
        : { op: 'callFc', block: node.name, args };
    this.gateByEn(en, [callStmt], producers);
    for (const s of postStmts) this.emit(s, producers);
    this.pinValues.set(`${node.uid}:eno`, { expr: en.expr, type: BOOL, producers });
    this.recordNode(node.uid);
  }

  private lowerBox(node: FlgNode): void {
    const spec = boxSpecFor(node.name);
    if (spec === undefined) {
      if (!this.handleUnsupported(node, 'không có trong bảng lệnh P5.8 (M1 §3 + §5.1 BoxFn + std lib)')) return;
      return;
    }
    switch (spec.kind) {
      case 'std':
        this.lowerStdBox(node);
        return;
      case 'compare':
        this.lowerCompare(node, node.name.toUpperCase());
        return;
      case 'math':
        this.lowerMath(node, node.name.toUpperCase());
        return;
      case 'move':
        this.lowerMoveConvert(node, false);
        return;
      case 'convert':
        this.lowerMoveConvert(node, true);
        return;
      case 'norm':
        this.lowerNormScale(node, false);
        return;
      case 'scale':
        this.lowerNormScale(node, true);
        return;
      case 'limit':
      case 'minmax':
        this.lowerLimitMinMax(node, node.name.toUpperCase());
        return;
    }
  }

  run(): LowerFlgNetResult {
    const total = this.graph.nodes.size;
    const done = new Set<string>();
    // Pre-pass stub: node lạ có pin không phân loại được (wire chạm tới nó
    // không tạo cạnh topo) nên consumer có thể hạ trước nó — stub trước để
    // fail-safe pinValue tồn tại khi consumer đọc.
    if (this.onUnsupported === 'stub') {
      for (const uid of this.graph.order) {
        const node = this.graph.nodes.get(uid);
        if (node === undefined || node.kind === 'access') continue;
        const reason = this.unsupportedReason(node);
        if (reason === undefined) continue;
        this.converted += 1;
        done.add(uid);
        this.unsupportedDiag(node.kind === 'call' ? `Call ${node.name}` : `Part ${node.name}`, reason);
        this.stubNode(node);
      }
    }
    for (const uid of this.graph.order) {
      if (this.failed || this.skipped) break;
      if (done.has(uid)) continue;
      const node = this.graph.nodes.get(uid);
      if (node === undefined) continue;
      this.converted += 1;
      if (node.kind === 'access') {
        const v = this.resolveAccess(node);
        if (v !== undefined) this.pinValues.set(`${uid}:value`, v);
        continue;
      }
      if (node.kind === 'part') {
        const upper = node.name.toUpperCase();
        if (upper === 'CONTACT') this.lowerContact(node);
        else if (upper === 'COIL' || upper === 'SCOIL' || upper === 'RCOIL') this.lowerCoil(node);
        else if (upper === 'PBOX' || upper === 'NBOX') this.lowerEdgeBox(node);
        else this.lowerBox(node);
        continue;
      }
      this.lowerCall(node);
    }
    if (this.failed || this.skipped) return { diagnostics: this.diagnostics };
    return {
      lowered: {
        stmts: this.stmts,
        srcMap: this.srcMap,
        temps: this.temps,
        converted: this.converted,
        total,
        unsupported: this.unsupported,
      },
      diagnostics: this.diagnostics,
    };
  }
}

/** Gộp MIN/MAX nhiều đối số thành cây nhị phân (runtime MIN/MAX là n-ary nhưng IR intrinsic lấy danh sách — giữ nguyên danh sách). */
function foldMinMax(fn: string, type: IrType, args: IrExpr[]): IrExpr {
  return { op: 'intrinsic', fn, type, args };
}

/**
 * Hạ một mạng FlgNet thành IrStmt[].
 * `onUnsupported: 'fail'` ném Error (caller dừng import); 'skip' trả về
 * diagnostics U003 không có lowered (caller bỏ block); 'stub' hạ sentinel.
 */
export function lowerPinGraph(
  graph: PinGraph,
  ctx: FlgLowerContext,
  opts: { onUnsupported: OnUnsupported },
): LowerFlgNetResult {
  const lowerer = new FlgLowerer(graph, ctx, opts.onUnsupported);
  return lowerer.run();
}

/** Kiểm tra một tên có phải intrinsic đã biết của M1 không (dùng cho SCL stub). */
export function isKnownIntrinsic(name: string): boolean {
  return classifyIntrinsic(name) !== undefined;
}
