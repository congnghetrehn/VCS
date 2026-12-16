// Safe XML reader — @vcs/vendor-siemens (M5 §9.3, P5.7).
// Parser: `fast-xml-parser` 5.12.1, validator: `fast-xml-validator` 1.4.4
// (cả hai ghim đúng version; validator là gói thay thế chính thức cho
// `XMLValidator` đã deprecated của fast-xml-parser — xem OQ-438).
// Nguyên tắc §9.3: cấm DTD/external entity (XXE), giới hạn kích thước
// (mặc định 50 MB/file) và độ sâu; không tải tài nguyên ngoài; so khớp
// phần tử theo `local-name`, bỏ qua URI namespace (hậu tố phiên bản
// `v3/v4/v5...` thay đổi giữa bản TIA); vị trí (file, dòng, `ID`) ghi vào
// mọi Diagnostic dùng cây này.
import { XMLParser } from 'fast-xml-parser';
import { SyntaxValidator } from 'fast-xml-validator';

/** Giới hạn kích thước file XML (M5 §9.3: mặc định 50 MB/file). */
export const MAX_SIMATICML_FILE_BYTES = 50 * 1024 * 1024;

/** Giới hạn độ sâu lồng nhau (fast-xml-parser `maxNestedTags`, mặc định 100). */
export const MAX_SIMATICML_DEPTH = 100;

/** Một node XML sau khi chuẩn hóa (tên + attrs + con + text + vị trí). */
export interface XmlNode {
  /** Tên đầy đủ như trong file (vd `SW.Blocks.FB`, `Sections`). */
  name: string;
  /** Tên sau dấu `:` cuối (vd `FB`); `SW.Blocks.FB` không có `:` nên giữ nguyên. */
  localName: string;
  /** Thuộc tính (đã giải entity); key là tên thuộc tính như trong file. */
  attrs: Readonly<Record<string, string>>;
  children: XmlNode[];
  /** Text đã trim; `undefined` khi element không có text. */
  text?: string;
  /** Dòng 1-based của thẻ mở (tính từ `startIndex` của fast-xml-parser). */
  line?: number;
  /** Cột 1-based của thẻ mở. */
  col?: number;
  /** Giá trị thuộc tính `ID` (hex, vd `0`, `A`) khi có — dùng làm vị trí diagnostic. */
  id?: string;
}

export interface ParsedXml {
  root: XmlNode;
  /** Tên file nguồn (cho diagnostic). */
  source: string;
}

/** Tên sau dấu `:` cuối; không có `:` thì giữ nguyên. */
export function localNameOf(name: string): string {
  const i = name.lastIndexOf(':');
  return i >= 0 ? name.slice(i + 1) : name;
}

/** Con trực tiếp có `localName` cho trước (giữ thứ tự file). */
export function childrenByLocalName(node: XmlNode, localName: string): XmlNode[] {
  return node.children.filter((c) => c.localName === localName);
}

/** Con trực tiếp đầu tiên có `localName` cho trước. */
export function childByLocalName(node: XmlNode, localName: string): XmlNode | undefined {
  return node.children.find((c) => c.localName === localName);
}

/** Text của node (đã trim); `''` khi không có text. */
export function textOf(node: XmlNode): string {
  return node.text ?? '';
}

/** Giá trị thuộc tính (tìm theo tên đầy đủ rồi theo local-name). */
export function attrOf(node: XmlNode, name: string): string | undefined {
  const direct = node.attrs[name];
  if (direct !== undefined) return direct;
  for (const [k, v] of Object.entries(node.attrs)) {
    if (localNameOf(k) === name) return v;
  }
  return undefined;
}

/** Thu thập mọi node con cháu (theo thứ tự duyệt sâu — preorder). */
export function walkDescendants(node: XmlNode): XmlNode[] {
  const out: XmlNode[] = [];
  const visit = (n: XmlNode): void => {
    for (const c of n.children) {
      out.push(c);
      visit(c);
    }
  };
  visit(node);
  return out;
}

const META_SYMBOL = XMLParser.getMetaDataSymbol() as unknown as symbol;

interface RawNode {
  [key: string]: unknown;
}

function lineStartsOf(text: string): number[] {
  const starts: number[] = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function lineColOf(starts: readonly number[], index: number): { line: number; col: number } {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] as number) <= index) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: index - (starts[lo] as number) + 1 };
}

function toNode(name: string, value: unknown, starts: readonly number[], depth: number): XmlNode {
  if (depth > MAX_SIMATICML_DEPTH) {
    throw new Error(`XML quá sâu (>${String(MAX_SIMATICML_DEPTH)} tầng) tại <${name}>`);
  }
  const node: XmlNode = { name, localName: localNameOf(name), attrs: {}, children: [] };
  if (typeof value === 'string') {
    const text = value.trim();
    if (text !== '') node.text = text;
    return node;
  }
  if (typeof value !== 'object' || value === null) {
    return node;
  }
  const raw = value as RawNode;
  const meta = (raw as Record<symbol, unknown>)[META_SYMBOL] as { startIndex?: number } | undefined;
  if (meta !== undefined && typeof meta.startIndex === 'number') {
    const { line, col } = lineColOf(starts, meta.startIndex);
    node.line = line;
    node.col = col;
  }
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('@_')) {
      attrs[k.slice(2)] = typeof v === 'string' ? v : String(v);
    }
  }
  node.attrs = attrs;
  if (attrs['ID'] !== undefined) node.id = attrs['ID'];
  const textValue = raw['#text'];
  if (typeof textValue === 'string') {
    const text = textValue.trim();
    if (text !== '') node.text = text;
  }
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('@_') || k === '#text') continue;
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (Array.isArray(v)) {
      for (const item of v) node.children.push(toNode(k, item, starts, depth + 1));
    } else {
      node.children.push(toNode(k, v, starts, depth + 1));
    }
  }
  // Khôi phục thứ tự file (P5.8): fast-xml-parser (không preserveOrder) nhóm
  // con theo tên tag trong object, nên `children` mất thứ tự giữa các tag
  // khác nhau (vd token StructuredText Access/Blank/Token bị xếp nhóm lại —
  // dựng SCL sai). Mọi element đều có line/col từ metadata (captureMetaData)
  // nên sắp xếp theo vị trí là đúng thứ tự file; cùng tên tag thì thứ tự
  // vốn đã đúng nên sort ổn định giữ nguyên.
  node.children.sort((a, b) => {
    const al = a.line ?? Number.POSITIVE_INFINITY;
    const bl = b.line ?? Number.POSITIVE_INFINITY;
    if (al !== bl) return al - bl;
    return (a.col ?? Number.POSITIVE_INFINITY) - (b.col ?? Number.POSITIVE_INFINITY);
  });
  return node;
}

/**
 * Parse một file SimaticML (chuỗi XML) thành cây `XmlNode`.
 * Ném `Error` nêu file/dòng khi: quá giới hạn kích thước, chứa DOCTYPE/DTD,
 * XML không hợp lệ, gốc không phải `<Document>`, hoặc quá sâu.
 * Entity: chỉ các entity chuẩn của XML (`&amp;` `&lt;` `&gt;` `&quot;`
 * `&apos;` + tham chiếu số) được giải — DOCTYPE bị từ chối trước khi parse
 * nên không có entity tự định nghĩa nào để mở rộng (chống XXE/billion-laughs).
 */
export function parseSimaticXml(
  text: string,
  source: string,
  opts?: { maxBytes?: number },
): ParsedXml {
  const maxBytes = opts?.maxBytes ?? MAX_SIMATICML_FILE_BYTES;
  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > maxBytes) {
    throw new Error(
      `XML quá lớn: '${source}' (${String(byteLength)} byte > ${String(maxBytes)} byte — M5 §9.3)`,
    );
  }
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (clean.trim() === '') {
    throw new Error(`XML rỗng: '${source}'`);
  }
  if (/<!DOCTYPE/i.test(clean)) {
    throw new Error(`XML chứa DOCTYPE/DTD: '${source}' — bị cấm (XXE, M5 §9.3)`);
  }
  // Validate well-formedness trước khi parse (ném ValidationError kèm
  // dòng/cột ở lần lỗi đầu tiên). DOCTYPE đã bị chặn ở trên.
  try {
    SyntaxValidator.validate(clean);
  } catch (err) {
    const v = err as { message?: unknown; line?: unknown; col?: unknown };
    if (typeof v.line === 'number' && typeof v.col === 'number') {
      const msg = typeof v.message === 'string' ? v.message : 'XML không hợp lệ';
      throw new Error(`XML không hợp lệ: '${source}' dòng ${String(v.line)}, cột ${String(v.col)}: ${msg}`);
    }
    throw err;
  }
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    // Chỉ entity chuẩn (DOCTYPE đã bị từ chối ở trên nên không có entity
    // tự định nghĩa); giới hạn mặc định của lib vẫn áp dụng.
    processEntities: {
      enabled: true,
      maxEntitySize: 10000,
      maxExpansionDepth: 10,
      maxTotalExpansions: 1000,
      maxExpandedLength: 100000,
      maxEntityCount: 100,
    },
    ignoreDeclaration: true,
    ignorePiTags: true,
    captureMetaData: true,
    maxNestedTags: MAX_SIMATICML_DEPTH,
  });
  const parsed = parser.parse(clean) as RawNode;
  const starts = lineStartsOf(clean);
  const rootKeys = Object.keys(parsed).filter((k) => k !== '__proto__');
  if (rootKeys.length === 0) {
    throw new Error(`XML rỗng: '${source}'`);
  }
  const rootKey = rootKeys[0] as string;
  const root = toNode(rootKey, parsed[rootKey], starts, 1);
  if (root.localName !== 'Document') {
    throw new Error(`XML không phải SimaticML: '${source}' — phần tử gốc phải là <Document>, gặp <${root.name}>`);
  }
  return { root, source };
}
