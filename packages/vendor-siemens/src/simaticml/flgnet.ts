/**
 * Parse mạng FlgNet (LAD/FBD) thành đồ thị pin (P5.8, spec §9.6).
 *
 * Hình dạng thật (fixtures-real/T-003-V21/OB1.xml, FB_Valve.xml):
 * - `<FlgNet><Parts>…</Parts><Wires>…</Wires></FlgNet>`.
 * - `<Access Scope UId><Symbol><Component Name /></Symbol></Access>`;
 *   `<Access Scope="LiteralConstant" UId><Constant><ConstantType/><ConstantValue/></Constant></Access>`.
 * - `<Part Name UId><Negated Name="operand" />?</Part>` — Negated là phần tử
 *   con, không phải thuộc tính.
 * - `<Call UId><CallInfo Name BlockType><Instance Scope UId><Component Name /></Instance>?<Parameter Name Section Type />…</CallInfo></Call>`
 *   — Instance có Component TRỰC TIẾP (không Symbol); Parameter RỖNG, giá trị
 *   đi qua Wire (không phải con của Parameter).
 * - `<Wire UId><Powerrail />|<IdentCon UId />|<NameCon UId Name />…</Wire>`.
 * - UId lặp lại giữa các mạng (FB_Valve mạng 1 và 2 đều dùng 21–26) — đồ thị
 *   chỉ có hiệu lực trong MỘT mạng; caller giữ srcMap theo mạng (B9).
 *
 * Quy ước (OQ-445/446/447):
 * - Tên pin chuẩn hóa lowercase khi parse (TIA không phân biệt hoa/thường).
 * - `Powerrail` = hằng `true`. Nhiều wire vào cùng một pin = OR (ở lowerer).
 * - Pin bắt buộc: `in`/`operand`/`bit` của Contact/Coil/PBox/NBox — chưa nối
 *   → SML-E010. `en` không nối = luôn bật (TRUE); tham số Call/hộp không nối
 *   = dùng mặc định (không truyền vào).
 * - Thứ tự topo: thuật toán Kahn, xử lý node sẵn sàng theo thứ tự Parts
 *   (ổn định — khớp thứ tự hiển thị trong editor; quan trọng khi một Coil
 *   ghi biến mà Contact cùng mạng đọc — Contact trước Coil thì đọc giá trị cũ).
 * - Chu trình / UId trùng / wire trỏ tới UId không có / pin bắt buộc chưa nối
 *   → SML-E010 (graph = undefined, block bị SKIPPED).
 * - Phần tử lạ trong Parts/Wires → SML-W001, bỏ qua (không đoán — VF-§6.4).
 * - Part/Call có tên không trong bảng lệnh → KHÔNG lỗi ở đây; lowerer báo
 *   SML-U003 theo --on-unsupported (OQ-445).
 */
import { diag, SML_CATALOG, type Diagnostic } from '@vcs/schemas';
import { getStdBlockDef } from '@vcs/runtime-iec';
import { attrOf, childByLocalName, childrenByLocalName, textOf, type XmlNode } from './xml.js';

/** Diagnostic SML cho module này (cùng mẫu interface.ts/convert.ts/import.ts). */
function smlDiag(code: string, message: string, source: string, node?: XmlNode): Diagnostic {
  const loc: { file: string; line?: number; col?: number } = { file: source };
  if (node?.line !== undefined) loc.line = node.line;
  if (node?.col !== undefined) loc.col = node.col;
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, loc, SML_CATALOG.get(code)?.hint);
}

export type FlgNodeKind = 'access' | 'part' | 'call';

export interface FlgAccess {
  scope: string;
  /** Symbol components (GlobalVariable/LocalVariable). */
  components?: string[];
  /** Hằng (LiteralConstant). */
  constant?: { type: string; value: string };
}

export interface FlgNode {
  uid: string;
  kind: FlgNodeKind;
  /** Part: tên Part (Contact/Coil/TON/…); Call: tên block (FB_Motor/FC_Calc); Access: 'Access'. */
  name: string;
  /** Call: BlockType (FB/FC/SFB/SFC). */
  blockType?: string;
  /** Các pin bị phủ định (từ `<Negated Name="…" />`). */
  negated: ReadonlySet<string>;
  /** Access: nội dung truy cập. */
  access?: FlgAccess;
  /** Call/Part: Instance (Scope + tên — Component trực tiếp, không Symbol). */
  instance?: { scope: string; name: string };
  /** Call: danh sách Parameter (Name/Section/Type). */
  params?: { name: string; section: string; type: string }[];
}

export type FlgEnd =
  | { kind: 'powerrail' }
  | { kind: 'ident'; uid: string }
  | { kind: 'name'; uid: string; pin: string };

export interface FlgWire {
  uid: string;
  ends: FlgEnd[];
}

/** Đồ thị pin của một mạng FlgNet + thứ tự topo. */
export interface PinGraph {
  nodes: ReadonlyMap<string, FlgNode>;
  wires: FlgWire[];
  /** UId theo thứ tự topo (ổn định theo thứ tự Parts khi không phụ thuộc). */
  order: string[];
}

export interface ParseFlgNetResult {
  /** `undefined` khi có lỗi mức error (SML-E010) — không hạ được. */
  graph?: PinGraph;
  diagnostics: Diagnostic[];
}

/** Loại hộp (Part không phải Contact/Coil/PBox/NBox). */
export type FlgBoxKind = 'std' | 'compare' | 'math' | 'move' | 'convert' | 'norm' | 'scale' | 'limit' | 'minmax';

export interface FlgBoxSpec {
  kind: FlgBoxKind;
  /** Pin đầu vào (ngoài en) — tên đã lowercase. */
  inputs: string[];
  /** Pin đầu ra (ngoài eno) — tên đã lowercase. */
  outputs: string[];
}

/**
 * Bảng hộp phi-chuẩn (M1 §5.1 BoxFn + spec §9.6 — OQ-445: nguồn suy ra,
 * chưa có mẫu thật timer/counter/FBD để khóa tên pin; tên khớp không phân
 * biệt hoa/thường, pin `in1/in2` theo spec §9.6).
 */
const BOX_SPECS: Readonly<Record<string, FlgBoxSpec>> = {
  EQ: { kind: 'compare', inputs: ['in1', 'in2'], outputs: ['out'] },
  NE: { kind: 'compare', inputs: ['in1', 'in2'], outputs: ['out'] },
  LT: { kind: 'compare', inputs: ['in1', 'in2'], outputs: ['out'] },
  LE: { kind: 'compare', inputs: ['in1', 'in2'], outputs: ['out'] },
  GT: { kind: 'compare', inputs: ['in1', 'in2'], outputs: ['out'] },
  GE: { kind: 'compare', inputs: ['in1', 'in2'], outputs: ['out'] },
  ADD: { kind: 'math', inputs: ['in1', 'in2'], outputs: ['out'] },
  SUB: { kind: 'math', inputs: ['in1', 'in2'], outputs: ['out'] },
  MUL: { kind: 'math', inputs: ['in1', 'in2'], outputs: ['out'] },
  DIV: { kind: 'math', inputs: ['in1', 'in2'], outputs: ['out'] },
  MOVE: { kind: 'move', inputs: ['in'], outputs: ['out'] },
  CONVERT: { kind: 'convert', inputs: ['in'], outputs: ['out'] },
  NORM_X: { kind: 'norm', inputs: ['min', 'value', 'max'], outputs: ['out'] },
  SCALE_X: { kind: 'scale', inputs: ['min', 'value', 'max'], outputs: ['out'] },
  LIMIT: { kind: 'limit', inputs: ['mn', 'in', 'mx'], outputs: ['out'] },
  MIN: { kind: 'minmax', inputs: ['in1', 'in2'], outputs: ['out'] },
  MAX: { kind: 'minmax', inputs: ['in1', 'in2'], outputs: ['out'] },
};

/** Hộp chuẩn (timer/counter/edge/bistable): pin suy từ def của std lib. */
function stdBoxSpec(name: string): FlgBoxSpec | undefined {
  const def = getStdBlockDef(name);
  if (def === undefined) return undefined;
  return {
    kind: 'std',
    inputs: def.input.map((f) => f.name.toLowerCase()),
    outputs: def.output.map((f) => f.name.toLowerCase()),
  };
}

/** Tra bảng hộp theo tên Part (không phân biệt hoa/thường). */
export function boxSpecFor(name: string): FlgBoxSpec | undefined {
  const upper = name.toUpperCase();
  return BOX_SPECS[upper] ?? stdBoxSpec(upper);
}

/** Các Part có hình dạng cố định (không phải hộp). */
export const FIXED_PARTS: ReadonlySet<string> = new Set(['CONTACT', 'COIL', 'SCOIL', 'RCOIL', 'PBOX', 'NBOX']);

/**
 * Hướng của một pin: 'in' (nhận giá trị), 'out' (xuất giá trị),
 * 'target' (đích ghi — operand của Coil / bit của PBox/NBox: không phải nguồn).
 * `undefined` = pin không tồn tại ở node này (hoặc node là hộp lạ — caller xử lý U003).
 */
export function pinDirection(node: FlgNode, pin: string): 'in' | 'out' | 'target' | undefined {
  const p = pin.toLowerCase();
  if (node.kind === 'access') return p === 'value' ? 'out' : undefined;
  if (node.kind === 'call') {
    if (p === 'en') return 'in';
    if (p === 'eno') return 'out';
    const param = node.params?.find((x) => x.name.toLowerCase() === p);
    if (param !== undefined) {
      if (param.section === 'Return') return 'out';
      if (param.section === 'Output') return 'out';
      return 'in';
    }
    // Call tới hộp chuẩn (vd TON qua CallInfo BlockType SFB): pin theo def.
    const def = getStdBlockDef(node.name);
    if (def !== undefined) {
      if (def.input.some((f) => f.name.toLowerCase() === p)) return 'in';
      if (def.output.some((f) => f.name.toLowerCase() === p)) return 'out';
    }
    return undefined;
  }
  const upper = node.name.toUpperCase();
  if (upper === 'CONTACT') {
    if (p === 'in' || p === 'operand') return 'in';
    if (p === 'out') return 'out';
    return undefined;
  }
  if (upper === 'COIL' || upper === 'SCOIL' || upper === 'RCOIL') {
    if (p === 'in') return 'in';
    if (p === 'operand') return 'target';
    return undefined;
  }
  if (upper === 'PBOX' || upper === 'NBOX') {
    if (p === 'in' || p === 'operand') return 'in';
    if (p === 'bit') return 'target';
    if (p === 'out') return 'out';
    return undefined;
  }
  const spec = boxSpecFor(node.name);
  if (spec === undefined) return undefined;
  if (p === 'en') return 'in';
  if (p === 'eno') return 'out';
  if (spec.inputs.includes(p)) return 'in';
  if (spec.outputs.includes(p)) return 'out';
  return undefined;
}

/** Pin đầu vào bắt buộc của một node (chưa nối → SML-E010). */
function requiredPins(node: FlgNode): string[] {
  if (node.kind === 'access' || node.kind === 'call') return [];
  const upper = node.name.toUpperCase();
  if (upper === 'CONTACT') return ['in', 'operand'];
  if (upper === 'COIL' || upper === 'SCOIL' || upper === 'RCOIL') return ['in', 'operand'];
  if (upper === 'PBOX' || upper === 'NBOX') return ['in', 'operand', 'bit'];
  return [];
}

function parseAccess(node: XmlNode, source: string, diagnostics: Diagnostic[]): FlgAccess | undefined {
  const scope = attrOf(node, 'Scope') ?? '';
  const symbol = childByLocalName(node, 'Symbol');
  const constant = childByLocalName(node, 'Constant');
  if (scope === 'LiteralConstant' && constant !== undefined) {
    const typeNode = childByLocalName(constant, 'ConstantType');
    const valueNode = childByLocalName(constant, 'ConstantValue');
    if (typeNode === undefined || valueNode === undefined) {
      diagnostics.push(
        smlDiag('SML-E010', `Access hằng (UId ${attrOf(node, 'UId') ?? '?'}) thiếu ConstantType/ConstantValue trong file '${source}'`, source, node),
      );
      return undefined;
    }
    return { scope, constant: { type: textOf(typeNode), value: textOf(valueNode) } };
  }
  if (symbol !== undefined) {
    const components: string[] = [];
    for (const child of symbol.children) {
      if (child.localName === 'Component') {
        const name = attrOf(child, 'Name');
        if (name !== undefined && name !== '') components.push(name);
      }
    }
    if (components.length === 0) {
      diagnostics.push(
        smlDiag('SML-E010', `Access (UId ${attrOf(node, 'UId') ?? '?'}) không có Component nào trong file '${source}'`, source, node),
      );
      return undefined;
    }
    return { scope, components };
  }
  diagnostics.push(
    smlDiag('SML-E010', `Access (UId ${attrOf(node, 'UId') ?? '?'}) không có Symbol/Constant trong file '${source}'`, source, node),
  );
  return undefined;
}

function parseInstance(node: XmlNode): { scope: string; name: string } | undefined {
  const scope = attrOf(node, 'Scope') ?? '';
  const names: string[] = [];
  for (const child of node.children) {
    if (child.localName === 'Component') {
      const name = attrOf(child, 'Name');
      if (name !== undefined && name !== '') names.push(name);
    }
  }
  if (names.length === 0) return undefined;
  return { scope, name: names.join('.') };
}

/** Kết quả phân loại các đầu của một wire. */
export interface ClassifiedWire {
  /** Nguồn duy nhất của wire (undefined = không xác định được). */
  source?: FlgEnd;
  /** Số nguồn chắc chắn (Powerrail/pin out) — >1 là lỗi. */
  definiteSources: number;
  /** Số IdentCon trong wire. */
  identCount: number;
  /** Các UId không tồn tại trong mạng (IdentCon/NameCon trỏ tới). */
  missingUids: string[];
  /** Các IdentCon trỏ tới node không phải Access (IdentCon chỉ trỏ tới Access). */
  badIdentUids: string[];
  /** Các pin không tồn tại: {uid, pin}. */
  badPins: { uid: string; pin: string }[];
  /** Các pin in nhận giá trị. */
  inPins: { uid: string; pin: string }[];
  /** Các đích ghi (operand của Coil / bit của PBox/NBox). */
  targets: { uid: string; pin: string }[];
  /** Các biến nhận giá trị (IdentCon khi wire có nguồn chắc chắn — vd Call
   * Running → Motor_Run ở OB1 mạng 1, wire 37). */
  varSinks: string[];
  /** Wire chạm tới pin của một Part lạ (không phân loại được) — kiểm tra
   * nguồn được hoãn cho lowerer (báo SML-U003), parser không đoán. */
  hasUnknownPin: boolean;
}

/**
 * Phân loại các đầu của một wire.
 * - Nguồn chắc chắn: Powerrail hoặc NameCon tới pin out.
 * - IdentCon là nguồn chỉ khi wire KHÔNG có nguồn chắc chắn nào (vd
 *   IdentCon Start_PB → Contact operand); khi wire đã có nguồn chắc chắn là
 *   pin out, IdentCon là ĐÍCH GHI (vd Call Running → Motor_Run). IdentCon
 *   KHÔNG phải đích ghi của Powerrail (ghi TRUE vào biến là việc của Coil)
 *   — wire Powerrail + IdentCon là lỗi.
 * - NameCon tới pin in → sink nhận giá trị; tới pin target (operand của
 *   Coil, bit của PBox/NBox) → đích ghi (không mang giá trị).
 * - IdentCon chỉ trỏ tới Access (biến); trỏ tới Part/Call là lỗi cấu trúc.
 */
export function classifyWire(wire: FlgWire, nodes: ReadonlyMap<string, FlgNode>): ClassifiedWire {
  const result: ClassifiedWire = {
    definiteSources: 0,
    identCount: 0,
    missingUids: [],
    badIdentUids: [],
    badPins: [],
    inPins: [],
    targets: [],
    varSinks: [],
    hasUnknownPin: false,
  };
  let definiteSource: FlgEnd | undefined;
  const identUids: string[] = [];
  for (const end of wire.ends) {
    if (end.kind === 'powerrail') {
      result.definiteSources += 1;
      definiteSource = end;
      continue;
    }
    const node = nodes.get(end.uid);
    if (node === undefined) {
      result.missingUids.push(end.uid);
      continue;
    }
    if (end.kind === 'ident') {
      result.identCount += 1;
      identUids.push(end.uid);
      if (node.kind !== 'access') result.badIdentUids.push(end.uid);
      continue;
    }
    const dir = pinDirection(node, end.pin);
    if (dir === undefined) {
      // Hộp lạ (chưa có trong bảng lệnh): pin không kiểm được ở đây —
      // lowerer báo SML-U003. Các pin khác vẫn kiểm bình thường.
      const unknownBox =
        node.kind === 'part' && !FIXED_PARTS.has(node.name.toUpperCase()) && boxSpecFor(node.name) === undefined;
      if (!unknownBox) result.badPins.push({ uid: end.uid, pin: end.pin });
      else result.hasUnknownPin = true;
      continue;
    }
    if (dir === 'out') {
      result.definiteSources += 1;
      definiteSource = end;
    } else if (dir === 'in') {
      result.inPins.push({ uid: end.uid, pin: end.pin });
    } else {
      result.targets.push({ uid: end.uid, pin: end.pin });
    }
  }
  if (result.definiteSources === 1 && definiteSource !== undefined) {
    result.source = definiteSource;
    // Chỉ pin out mới ghi được vào biến; Powerrail không ghi vào biến.
    if (definiteSource.kind === 'name') result.varSinks = identUids;
  } else if (result.definiteSources === 0 && result.identCount === 1) {
    result.source = { kind: 'ident', uid: identUids[0] as string };
  }
  return result;
}

/** Parse một mạng `<FlgNet>` thành đồ thị pin + thứ tự topo. */
export function parseFlgNet(net: XmlNode, source: string): ParseFlgNetResult {
  const diagnostics: Diagnostic[] = [];
  const nodes = new Map<string, FlgNode>();
  const wires: FlgWire[] = [];
  let hasError = false;
  const error = (message: string, node?: XmlNode): void => {
    hasError = true;
    diagnostics.push(smlDiag('SML-E010', message, source, node));
  };

  const partsNode = childByLocalName(net, 'Parts');
  if (partsNode !== undefined) {
    for (const child of partsNode.children) {
      const uid = attrOf(child, 'UId');
      if (uid === undefined || uid === '') {
        error(`Phần tử <${child.localName}> trong <Parts> thiếu UId (file '${source}') — bỏ qua`, child);
        continue;
      }
      if (nodes.has(uid)) {
        error(`UId ${uid} trùng trong mạng (file '${source}') — mỗi Part/Call phải có UId duy nhất`, child);
        continue;
      }
      if (child.localName === 'Access') {
        const access = parseAccess(child, source, diagnostics);
        if (access === undefined) {
          hasError = true;
          continue;
        }
        nodes.set(uid, { uid, kind: 'access', name: 'Access', negated: new Set(), access });
      } else if (child.localName === 'Part') {
        const name = attrOf(child, 'Name');
        if (name === undefined || name === '') {
          error(`Part (UId ${uid}) thiếu Name trong file '${source}'`, child);
          continue;
        }
        const negated = new Set<string>();
        for (const neg of childrenByLocalName(child, 'Negated')) {
          const pin = attrOf(neg, 'Name');
          if (pin !== undefined && pin !== '') negated.add(pin.toLowerCase());
        }
        const partNode: FlgNode = { uid, kind: 'part', name, negated };
        // Hộp chuẩn dạng Part (vd TON) mang Instance DB (cùng hình dạng Call).
        const instanceNode = childByLocalName(child, 'Instance');
        if (instanceNode !== undefined) {
          const instance = parseInstance(instanceNode);
          if (instance === undefined) {
            error(`Part '${name}' (UId ${uid}) có Instance không đọc được trong file '${source}'`, child);
            continue;
          }
          partNode.instance = instance;
        }
        nodes.set(uid, partNode);
      } else if (child.localName === 'Call') {
        const callInfo = childByLocalName(child, 'CallInfo');
        if (callInfo === undefined) {
          error(`Call (UId ${uid}) thiếu CallInfo trong file '${source}'`, child);
          continue;
        }
        const name = attrOf(callInfo, 'Name');
        const blockType = attrOf(callInfo, 'BlockType');
        if (name === undefined || name === '' || blockType === undefined || blockType === '') {
          error(`Call (UId ${uid}) thiếu Name/BlockType trong CallInfo (file '${source}')`, child);
          continue;
        }
        const flgNode: FlgNode = { uid, kind: 'call', name, blockType, negated: new Set() };
        const instanceNode = childByLocalName(callInfo, 'Instance');
        if (instanceNode !== undefined) {
          const instance = parseInstance(instanceNode);
          if (instance === undefined) {
            error(`Call '${name}' (UId ${uid}) có Instance không đọc được trong file '${source}'`, child);
            continue;
          }
          flgNode.instance = instance;
        }
        const params: { name: string; section: string; type: string }[] = [];
        for (const param of childrenByLocalName(callInfo, 'Parameter')) {
          const pName = attrOf(param, 'Name');
          const section = attrOf(param, 'Section');
          const type = attrOf(param, 'Type');
          if (pName === undefined || pName === '' || section === undefined || type === undefined) {
            error(`Call '${name}' (UId ${uid}) có Parameter thiếu Name/Section/Type trong file '${source}'`, child);
            break;
          }
          params.push({ name: pName, section, type });
        }
        if (params.length !== childrenByLocalName(callInfo, 'Parameter').length) continue;
        flgNode.params = params;
        nodes.set(uid, flgNode);
      } else {
        diagnostics.push(
          smlDiag(
            'SML-W001',
            `Phần tử lạ <${child.localName}> trong <Parts> (UId ${uid}, file '${source}') — bỏ qua (không đoán cấu trúc)`,
            source,
            child,
          ),
        );
      }
    }
  }

  const wiresNode = childByLocalName(net, 'Wires');
  if (wiresNode !== undefined) {
    for (const child of wiresNode.children) {
      if (child.localName !== 'Wire') {
        diagnostics.push(
          smlDiag(
            'SML-W001',
            `Phần tử lạ <${child.localName}> trong <Wires> (file '${source}') — bỏ qua`,
            source,
            child,
          ),
        );
        continue;
      }
      const uid = attrOf(child, 'UId') ?? '?';
      const ends: FlgEnd[] = [];
      for (const end of child.children) {
        if (end.localName === 'Powerrail') {
          ends.push({ kind: 'powerrail' });
        } else if (end.localName === 'IdentCon') {
          const ref = attrOf(end, 'UId');
          if (ref === undefined || ref === '') {
            error(`IdentCon trong Wire ${uid} thiếu UId (file '${source}')`, child);
          } else {
            ends.push({ kind: 'ident', uid: ref });
          }
        } else if (end.localName === 'NameCon') {
          const ref = attrOf(end, 'UId');
          const pin = attrOf(end, 'Name');
          if (ref === undefined || ref === '' || pin === undefined || pin === '') {
            error(`NameCon trong Wire ${uid} thiếu UId/Name (file '${source}')`, child);
          } else {
            ends.push({ kind: 'name', uid: ref, pin: pin.toLowerCase() });
          }
        } else {
          diagnostics.push(
            smlDiag(
              'SML-W001',
              `Đầu nối lạ <${end.localName}> trong Wire ${uid} (file '${source}') — bỏ qua`,
              source,
              end,
            ),
          );
        }
      }
      if (ends.length === 0) {
        diagnostics.push(
          smlDiag('SML-W001', `Wire ${uid} không có đầu nối nào (file '${source}') — bỏ qua`, source, child),
        );
        continue;
      }
      wires.push({ uid, ends });
    }
  }

  // Kiểm tra wire: UId phải tồn tại; mỗi wire có đúng 1 nguồn duy nhất.
  for (const wire of wires) {
    const c = classifyWire(wire, nodes);
    for (const uid of c.missingUids) {
      error(`Wire ${wire.uid} trỏ tới UId ${uid} không có trong mạng (file '${source}')`);
    }
    for (const uid of c.badIdentUids) {
      error(`Wire ${wire.uid} có IdentCon trỏ tới UId ${uid} không phải Access (file '${source}') — IdentCon chỉ trỏ tới biến`);
    }
    for (const bad of c.badPins) {
      error(`Wire ${wire.uid} trỏ tới pin '${bad.pin}' không tồn tại ở node UId ${bad.uid} (file '${source}')`);
    }
    if (c.hasUnknownPin) {
      // Wire chạm tới pin của Part lạ: không phân loại được nguồn — hoãn
      // cho lowerer (báo SML-U003 theo --on-unsupported), không đoán ở đây.
      continue;
    }
    if (c.definiteSources > 1) {
      error(`Wire ${wire.uid} có ${String(c.definiteSources)} nguồn (file '${source}') — một wire chỉ có 1 nguồn (Powerrail/Access/pin out)`);
    } else if (c.source !== undefined && c.source.kind === 'powerrail' && c.identCount > 0) {
      error(`Wire ${wire.uid} có Powerrail và IdentCon (file '${source}') — Powerrail không ghi được vào biến (dùng Coil)`);
    } else if (c.source === undefined) {
      error(`Wire ${wire.uid} không có nguồn duy nhất (file '${source}') — cần 1 Powerrail, 1 Access, hoặc 1 pin out`);
    }
  }

  // Kiểm tra pin bắt buộc đã nối chưa.
  const connectedPins = new Set<string>();
  for (const wire of wires) {
    for (const end of wire.ends) {
      if (end.kind === 'name') connectedPins.add(`${end.uid}:${end.pin}`);
    }
  }
  for (const node of nodes.values()) {
    for (const pin of requiredPins(node)) {
      if (!connectedPins.has(`${node.uid}:${pin}`)) {
        error(`Pin bắt buộc '${pin}' của node '${node.name}' (UId ${node.uid}) chưa nối (file '${source}')`);
      }
    }
  }

  if (hasError) return { diagnostics };

  // Thứ tự topo (Kahn, ổn định theo thứ tự Parts khi không phụ thuộc).
  const order = topoSort(nodes, wires, source, diagnostics);
  if (order === undefined) return { diagnostics };
  return { graph: { nodes, wires, order }, diagnostics };
}

/** Sắp xếp topo các node theo phụ thuộc wire. `undefined` khi có chu trình. */
function topoSort(
  nodes: ReadonlyMap<string, FlgNode>,
  wires: FlgWire[],
  source: string,
  diagnostics: Diagnostic[],
): string[] | undefined {
  // Phụ thuộc: node A phụ thuộc node B nếu có wire nối nguồn của B (pin out
  // của B, hoặc Access B khi B là nguồn duy nhất của wire) tới pin in của A.
  // Đích ghi (operand của Coil, bit của PBox/NBox, IdentCon nhận giá trị)
  // không tạo phụ thuộc giá trị.
  const deps = new Map<string, Set<string>>();
  const dependents = new Map<string, Set<string>>();
  for (const uid of nodes.keys()) {
    deps.set(uid, new Set());
    dependents.set(uid, new Set());
  }
  for (const wire of wires) {
    const c = classifyWire(wire, nodes);
    const srcUid =
      c.source === undefined || c.source.kind === 'powerrail' ? undefined : c.source.uid;
    if (srcUid === undefined) continue;
    for (const sink of c.inPins) {
      // Tự phụ thuộc (out của chính node nối vào in của nó) cũng là chu
      // trình — node đó không bao giờ sẵn sàng, báo E010 ở cuối.
      const d = deps.get(sink.uid);
      if (d !== undefined && !d.has(srcUid)) {
        d.add(srcUid);
        dependents.get(srcUid)?.add(sink.uid);
      }
    }
  }
  // Kahn: luôn lấy node sẵn sàng có thứ tự Parts nhỏ nhất (ổn định).
  const partOrder = [...nodes.keys()];
  const ready: string[] = partOrder.filter((uid) => (deps.get(uid)?.size ?? 0) === 0);
  const order: string[] = [];
  const remaining = new Set(nodes.keys());
  while (ready.length > 0) {
    // ready giữ thứ tự Parts: lấy phần tử đầu (nhỏ nhất theo partOrder).
    ready.sort((a, b) => partOrder.indexOf(a) - partOrder.indexOf(b));
    const uid = ready.shift() as string;
    order.push(uid);
    remaining.delete(uid);
    for (const dep of dependents.get(uid) ?? []) {
      const d = deps.get(dep);
      if (d === undefined) continue;
      d.delete(uid);
      if (d.size === 0 && remaining.has(dep)) ready.push(dep);
    }
  }
  if (remaining.size > 0) {
    diagnostics.push(
      smlDiag(
        'SML-E010',
        `Mạng có chu trình giữa các node UId ${[...remaining].join(', ')} (file '${source}') — không hạ được thành IR`,
        source,
      ),
    );
    return undefined;
  }
  return order;
}
