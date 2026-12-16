/**
 * Dựng lại văn bản SCL từ `<StructuredText>` của SimaticML (P5.8, spec §9.5).
 *
 * Quy tắc dựng (docs/plans/P5.8-plan.md/§4 + OQ-447/448):
 * - `Token` → `Text` nguyên văn; `Blank` → 1 space, `NewLine` → 1 LF
 *   (dùng `@Num` khi có — OQ-447/B2).
 * - `Access Scope=LocalVariable` → `#a.b[...]`; `Scope=GlobalVariable` →
 *   `"A"."B"`; `Scope=LiteralConstant` → hằng từ
 *   `<Constant><ConstantType>/<ConstantValue>`.
 * - `Call` → lời gọi SCL kèm tham số (dạng CallInfo như FlgNet — OQ-448:
 *   giả định chưa có mẫu thật; dạng khác → dựng thất bại + W001).
 * - `Comment` → `(* ... *)`; `LineComment` → `// ...`.
 * - Phần tử lạ / cấu trúc không nhận diện → dựng thất bại (`ok: false` +
 *   SML-W001) — block bị SKIPPED ở logic.ts, không đoán cấu trúc (VF-§6.4).
 *
 * Văn bản dựng lại được biên dịch bằng pipeline M1 (`compileScl`) — không có
 * parser SCL mới. `tokenMap` ánh xạ (line, col) trong text dựng lại → UId
 * token gốc, để giữ diagnostic SCL-* gốc khi biên dịch lỗi (B8).
 */
import { diag, SML_CATALOG, type Diagnostic } from '@vcs/schemas';
import { attrOf, childByLocalName, childrenByLocalName, textOf, type XmlNode } from './xml.js';

/** Diagnostic SML cho module này (cùng mẫu interface.ts/convert.ts/import.ts). */
function smlDiag(code: string, message: string, source: string, node?: XmlNode): Diagnostic {
  const loc: { file: string; line?: number; col?: number } = { file: source };
  if (node?.line !== undefined) loc.line = node.line;
  if (node?.col !== undefined) loc.col = node.col;
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, loc, SML_CATALOG.get(code)?.hint);
}

/** Kết quả dựng lại SCL thành công. */
export interface ReconstructedScl {
  /** Văn bản SCL dựng lại (LF; không thêm newline cuối nếu file không có). */
  text: string;
  /** (line, col) trong text dựng lại → UId token gốc. Key `${line}:${col}`. */
  tokenMap: ReadonlyMap<string, string>;
  /** Số token đã dựng (Token + Access + Call + Comment + Blank + NewLine). */
  tokens: number;
}

export interface ReconstructSclResult {
  ok: boolean;
  scl?: ReconstructedScl;
  diagnostics: Diagnostic[];
}

/** Bộ đếm vị trí + bảng tokenMap khi dựng text. */
class Emitter {
  private out = '';
  line = 1;
  col = 1;
  readonly tokenMap = new Map<string, string>();
  tokens = 0;

  emit(text: string, uid?: string): void {
    if (uid !== undefined) this.tokenMap.set(`${String(this.line)}:${String(this.col)}`, uid);
    this.out += text;
    for (const ch of text) {
      if (ch === '\n') {
        this.line += 1;
        this.col = 1;
      } else {
        this.col += 1;
      }
    }
  }

  /**
   * Gộp một emitter con (đã dựng xong, vị trí tương đối từ (1,1)) vào emitter
   * này tại vị trí hiện tại — dịch tokenMap của con sang tọa độ tuyệt đối.
   */
  absorb(sub: Emitter): void {
    const baseLine = this.line;
    const baseCol = this.col;
    for (const [key, uid] of sub.tokenMap) {
      const sep = key.indexOf(':');
      const sl = Number(key.slice(0, sep));
      const sc = Number(key.slice(sep + 1));
      const line = baseLine + sl - 1;
      const col = sc + (sl === 1 ? baseCol - 1 : 0);
      this.tokenMap.set(`${String(line)}:${String(col)}`, uid);
    }
    this.tokens += sub.tokens;
    this.emit(sub.out);
  }

  text(): string {
    return this.out;
  }
}

function numAttr(node: XmlNode, name: string, fallback: number): number | undefined {
  const raw = attrOf(node, name);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) return undefined;
  return n;
}

/** Dựng một hằng từ `<Constant><ConstantType>/<ConstantValue>`. */
function renderConstant(constant: XmlNode): string | undefined {
  const typeNode = childByLocalName(constant, 'ConstantType');
  const valueNode = childByLocalName(constant, 'ConstantValue');
  if (typeNode === undefined || valueNode === undefined) return undefined;
  const type = textOf(typeNode);
  const value = textOf(valueNode);
  switch (type) {
    case 'Bool':
      if (value === 'true' || value === '1') return 'TRUE';
      if (value === 'false' || value === '0') return 'FALSE';
      return undefined;
    case 'SInt':
    case 'USInt':
    case 'Int':
    case 'UInt':
    case 'DInt':
    case 'UDInt':
    case 'LInt':
    case 'ULInt':
    case 'Real':
    case 'LReal':
    case 'Time':
    case 'Byte':
    case 'Word':
    case 'DWord':
      return value === '' ? undefined : value;
    case 'String':
    case 'WString':
    case 'Char':
    case 'WChar':
      return `'${value.replaceAll("'", "''")}'`;
    default:
      return undefined;
  }
}

/** Dựng `<Symbol>` thành danh sách tên component; `undefined` khi có phần tử lạ. */
function symbolComponents(symbol: XmlNode): string[] | undefined {
  const names: string[] = [];
  for (const child of symbol.children) {
    if (child.localName === 'Component') {
      const name = attrOf(child, 'Name');
      if (name === undefined || name === '') return undefined;
      names.push(name);
    } else {
      return undefined;
    }
  }
  return names.length > 0 ? names : undefined;
}

/** Dựng `<Access>` thành biểu thức SCL. `undefined` = không nhận diện được. */
function renderAccess(node: XmlNode): { text: string; uid: string | undefined } | undefined {
  const scope = attrOf(node, 'Scope');
  const uid = attrOf(node, 'UId');
  const symbol = childByLocalName(node, 'Symbol');
  const constant = childByLocalName(node, 'Constant');
  if (scope === 'LocalVariable' && symbol !== undefined) {
    const components = symbolComponents(symbol);
    if (components === undefined) return undefined;
    return { text: `#${components.join('.')}`, uid };
  }
  if (scope === 'GlobalVariable' && symbol !== undefined) {
    const components = symbolComponents(symbol);
    if (components === undefined) return undefined;
    return { text: components.map((c) => `"${c}"`).join('.'), uid };
  }
  if (scope === 'LiteralConstant' && constant !== undefined) {
    const rendered = renderConstant(constant);
    if (rendered === undefined) return undefined;
    return { text: rendered, uid };
  }
  return undefined;
}

/**
 * Dựng `<Instance>` của Call thành tên gọi (instance DB hoặc biến local).
 * File thật (OB1 network 1): `<Instance Scope="GlobalVariable"><Component
 * Name="DB_Motor_Inst" /></Instance>` — Component nằm TRỰC TIẾP dưới
 * Instance (không có `<Symbol>` bọc như Access). Chấp nhận cả hai dạng
 * (dạng có Symbol là giả định cho Call trong StructuredText — OQ-448).
 */
function renderInstance(node: XmlNode): string | undefined {
  const scope = attrOf(node, 'Scope');
  const symbol = childByLocalName(node, 'Symbol');
  let components: string[] | undefined;
  if (symbol !== undefined) {
    components = symbolComponents(symbol);
  } else {
    components = directComponents(node);
  }
  if (components === undefined) return undefined;
  if (scope === 'LocalVariable') return `#${components.join('.')}`;
  if (scope === 'GlobalVariable') return components.map((c) => `"${c}"`).join('.');
  return undefined;
}

/** Đọc các `<Component Name>` nằm trực tiếp dưới node (vd `<Instance>`). */
function directComponents(node: XmlNode): string[] | undefined {
  const names: string[] = [];
  for (const child of node.children) {
    if (child.localName === 'Component') {
      const name = attrOf(child, 'Name');
      if (name === undefined || name === '') return undefined;
      names.push(name);
    } else {
      return undefined;
    }
  }
  return names.length > 0 ? names : undefined;
}

/**
 * Dựng các phần tử con của một node thành emitter riêng (dùng cho giá trị
 * của Parameter trong Call). Chỉ nhận Token/Access/Call/Blank/NewLine/Comment.
 * `undefined` khi gặp phần tử không nhận diện được, hoặc không có nội dung.
 */
function renderValueChildren(node: XmlNode, source: string): Emitter | undefined {
  const sub = new Emitter();
  for (const child of node.children) {
    if (!renderElement(child, source, sub)) return undefined;
  }
  return sub.text() === '' ? undefined : sub;
}

/**
 * Dựng `<Call>` vào emitter. Giả định dạng CallInfo như FlgNet (OQ-448 —
 * chưa có mẫu thật có Call trong SCL):
 * `<Call><CallInfo Name BlockType><Instance/><Parameter Name Section Type>…`.
 * - FC (không Instance) → `"FC"(tham số…)`; FB/SFB (có Instance) →
 *   `<instance>(tham số…)` (theo SCL, lời gọi FB dùng tên instance).
 * - Input/InOut → `Name := giá trị`; Output → `Name => giá trị`;
 *   Return → không dựng được (trả về `false` → W001).
 * - Tham số Output không có giá trị → bỏ qua (SCL cho phép bỏ output).
 * - Tham số Input/InOut không có giá trị → không dựng được.
 */
function renderCall(node: XmlNode, source: string, em: Emitter): boolean {
  const uid = attrOf(node, 'UId');
  const callInfo = childByLocalName(node, 'CallInfo');
  if (callInfo === undefined) return false;
  const name = attrOf(callInfo, 'Name');
  const blockType = attrOf(callInfo, 'BlockType');
  if (name === undefined || name === '' || blockType === undefined || blockType === '') {
    return false;
  }
  const instanceNode = childByLocalName(callInfo, 'Instance');
  let callee: string;
  if (instanceNode !== undefined) {
    const instance = renderInstance(instanceNode);
    if (instance === undefined) return false;
    callee = instance;
  } else if (blockType === 'FC' || blockType === 'SFC') {
    callee = `"${name}"`;
  } else {
    // FB/SFB không có Instance → không biết gọi qua đâu.
    return false;
  }
  em.emit(callee, uid);
  em.emit('(');
  em.tokens += 1;
  let first = true;
  for (const param of childrenByLocalName(callInfo, 'Parameter')) {
    const paramName = attrOf(param, 'Name');
    const section = attrOf(param, 'Section');
    if (paramName === undefined || paramName === '' || section === undefined) return false;
    if (section === 'Return') return false;
    const value = renderValueChildren(param, source);
    if (value === undefined) {
      // Output không giá trị → bỏ qua; Input/InOut bắt buộc phải có giá trị.
      if (section === 'Output') continue;
      return false;
    }
    if (!first) em.emit(', ');
    first = false;
    if (section === 'Input' || section === 'InOut') em.emit(`${paramName} := `);
    else if (section === 'Output') em.emit(`${paramName} => `);
    else return false;
    em.absorb(value);
  }
  em.emit(')');
  return true;
}

/** Dựng một phần tử StructuredText. `false` = không nhận diện được. */
function renderElement(node: XmlNode, source: string, em: Emitter): boolean {
  const uid = attrOf(node, 'UId');
  switch (node.localName) {
    case 'Token': {
      const text = attrOf(node, 'Text');
      if (text === undefined) return false;
      em.emit(text, uid);
      em.tokens += 1;
      return true;
    }
    case 'Blank': {
      const n = numAttr(node, 'Num', 1);
      if (n === undefined) return false;
      em.emit(' '.repeat(n), uid);
      em.tokens += 1;
      return true;
    }
    case 'NewLine': {
      const n = numAttr(node, 'Num', 1);
      if (n === undefined) return false;
      em.emit('\n'.repeat(n), uid);
      em.tokens += 1;
      return true;
    }
    case 'Access': {
      const rendered = renderAccess(node);
      if (rendered === undefined) return false;
      em.emit(rendered.text, rendered.uid ?? uid);
      em.tokens += 1;
      return true;
    }
    case 'Call': {
      return renderCall(node, source, em);
    }
    case 'Comment': {
      const text = textOf(node);
      if (text.includes('*)')) return false;
      em.emit(`(* ${text} *)`, uid);
      em.tokens += 1;
      return true;
    }
    case 'LineComment': {
      const text = textOf(node);
      if (text.includes('\n')) return false;
      em.emit(`// ${text}`, uid);
      em.tokens += 1;
      return true;
    }
    default:
      return false;
  }
}

/**
 * Dựng lại văn bản SCL từ node `<StructuredText>`.
 * Thất bại (`ok: false` + SML-W001) khi gặp phần tử/cấu trúc không nhận diện
 * được — caller bỏ block (SKIPPED), không đoán cấu trúc.
 */
export function reconstructSclText(st: XmlNode, source: string): ReconstructSclResult {
  const em = new Emitter();
  for (const child of st.children) {
    if (!renderElement(child, source, em)) {
      return {
        ok: false,
        diagnostics: [
          smlDiag(
            'SML-W001',
            `Không dựng được SCL từ <${child.localName}> (UId ${attrOf(child, 'UId') ?? '?'}) trong file '${source}' — cấu trúc chưa nhận diện, bỏ block (không đoán)`,
            source,
            child,
          ),
        ],
      };
    }
  }
  return {
    ok: true,
    scl: { text: em.text(), tokenMap: em.tokenMap, tokens: em.tokens },
    diagnostics: [],
  };
}
