// Sanitizer SVG theo allowlist (M4 §11.8).
// Thuần, không I/O, không phụ thuộc DOM/parser ngoài — parser XML/SVG
// thu nhỏ tự viết (chỉ đủ cho fragment SVG của symbol). Vi phạm → HMI-E005,
// symbol không được render.
//
// Quyết định tier B (ghi docs/open-questions.md/OQ-417):
// - `class` được phép (vô hại khi <style> bị cấm); P6.4.3 siết: id
//   trùng, thuộc tính trùng, href/url(#id) trỏ id không tồn tại đều bị
//   từ chối (import SVG là untrusted input, Q3=A docs/plans/P6.4.3.md).
// - `data-*` lạ được phép (vô hại); chỉ các data-* đã biết (data-show,
//   data-fill-state, data-level, data-level-min/max, data-rotate,
//   data-blink-state) được kiểm giá trị.
// - Text chỉ khoảng trắng giữa các phần tử bị bỏ khi chuẩn hóa đầu ra;
//   comment/PI bị bỏ; DOCTYPE bị cấm (có thể định nghĩa entity).

import { diag, type Diagnostic } from '@vcs/schemas';
import { COLOR_TOKENS, HEX_COLOR_RE, SYMBOL_NAME_RE } from './schemas.js';

/** Phần tử SVG được phép (§11.8). */
export const ALLOWED_SVG_ELEMENTS: ReadonlySet<string> = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'use',
]);

/** Thuộc tính SVG được phép (§11.8): hình học, style chuẩn, id/class, href. */
export const ALLOWED_SVG_ATTRS: ReadonlySet<string> = new Set([
  'id',
  'class',
  'x',
  'y',
  'width',
  'height',
  'rx',
  'ry',
  'cx',
  'cy',
  'r',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'd',
  'transform',
  'viewBox',
  'preserveAspectRatio',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'font-size',
  'font-family',
  'font-weight',
  'text-anchor',
  'alignment-baseline',
  'dominant-baseline',
  'clip-path',
  'clip-rule',
  'fill-rule',
  'href',
  'xlink:href',
  'gradientUnits',
  'gradientTransform',
  'offset',
  'stop-color',
  'stop-opacity',
  'xmlns',
  'xmlns:xlink',
]);

/** Namespace SVG chuẩn duy nhất được phép (P6.4.3 import tài liệu svg). */
export const SVG_XMLNS = 'http://www.w3.org/2000/svg';
export const SVG_XLINK_XMLNS = 'http://www.w3.org/1999/xlink';

/** Thuộc tính data-* điều khiển trạng thái (§11.5). */
const DATA_SHOW_ATTRS = new Set(['data-show', 'data-blink-state']);
const DATA_SINGLE_NAME_ATTRS = new Set(['data-level', 'data-rotate']);

export interface SvgAttr {
  name: string;
  value: string;
}
export interface SvgNode {
  name: string;
  attrs: SvgAttr[];
  children: (SvgNode | string)[];
}

export type SanitizeResult = { ok: true; svg: string } | { ok: false; diagnostics: Diagnostic[] };

function hmiE005(message: string): Diagnostic {
  return diag(
    'HMI-E005',
    'error',
    message,
    undefined,
    'Bỏ phần tử/thuộc tính cấm khỏi SVG — xem docs/specs/M4-comms-and-hmi-spec.md/§11.8.',
  );
}

function isHmiColor(value: string): boolean {
  return (COLOR_TOKENS as readonly string[]).includes(value) || HEX_COLOR_RE.test(value);
}

/** Giải mã thực thể XML (&amp; &lt; &gt; &quot; &apos; &#NN; &#xNN;). */
function decodeEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (whole, body: string) => {
    switch (body) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const num = body.startsWith('#x') ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
        if (!Number.isFinite(num) || num < 0 || num > 0x10ffff) throw new Error(`thực thể số không hợp lệ '&${body};'`);
        return String.fromCodePoint(num);
      }
    }
  });
}

class SvgParseError extends Error {}

interface Parser {
  input: string;
  pos: number;
}

function peek(parser: Parser): string {
  return parser.input[parser.pos] ?? '';
}

function startsWith(parser: Parser, text: string): boolean {
  return parser.input.startsWith(text, parser.pos);
}

function parseName(parser: Parser): string {
  const match = /^[A-Za-z][A-Za-z0-9_.:-]*/.exec(parser.input.slice(parser.pos));
  if (match === null) throw new SvgParseError('tên phần tử/thuộc tính không hợp lệ');
  parser.pos += match[0].length;
  return match[0];
}

function skipWhitespace(parser: Parser): void {
  while (/\s/.test(peek(parser))) parser.pos += 1;
}

/** Đọc tới khi gặp `end` (không gồm `end`); hết chuỗi trước → lỗi. */
function readUntil(parser: Parser, end: string): string {
  const idx = parser.input.indexOf(end, parser.pos);
  if (idx === -1) throw new SvgParseError(`không tìm thấy '${end}'`);
  const text = parser.input.slice(parser.pos, idx);
  parser.pos = idx + end.length;
  return text;
}

function parseAttrValue(parser: Parser): string {
  const quote = peek(parser);
  if (quote !== '"' && quote !== "'") throw new SvgParseError('giá trị thuộc tính phải đặt trong dấu ngoặc');
  parser.pos += 1;
  const raw = readUntil(parser, quote);
  if (/[<&]/.test(raw.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, ''))) {
    throw new SvgParseError('giá trị thuộc tính chứa ký tự < hoặc & không hợp lệ');
  }
  try {
    return decodeEntities(raw);
  } catch (error) {
    throw new SvgParseError(error instanceof Error ? error.message : 'thực thể không hợp lệ');
  }
}

function parseElement(parser: Parser): SvgNode {
  parser.pos += 1; // '<'
  const name = parseName(parser);
  const attrs: SvgAttr[] = [];
  for (;;) {
    skipWhitespace(parser);
    const ch = peek(parser);
    if (ch === '/') {
      if (parser.input[parser.pos + 1] !== '>') throw new SvgParseError(`thẻ <${name}> đóng sai cú pháp`);
      parser.pos += 2;
      return { name, attrs, children: [] };
    }
    if (ch === '>') {
      parser.pos += 1;
      const children = parseChildren(parser, name);
      return { name, attrs, children };
    }
    if (ch === '') throw new SvgParseError(`thẻ <${name}> không đóng`);
    const attrName = parseName(parser);
    skipWhitespace(parser);
    if (peek(parser) !== '=') throw new SvgParseError(`thuộc tính '${attrName}' thiếu '='`);
    parser.pos += 1;
    skipWhitespace(parser);
    attrs.push({ name: attrName, value: parseAttrValue(parser) });
  }
}

function parseText(parser: Parser): string {
  const start = parser.pos;
  while (parser.pos < parser.input.length && peek(parser) !== '<') parser.pos += 1;
  const raw = parser.input.slice(start, parser.pos);
  if (raw.includes('&')) {
    if (/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/.test(raw)) {
      throw new SvgParseError('thực thể không hợp lệ trong văn bản');
    }
    try {
      return decodeEntities(raw);
    } catch (error) {
      throw new SvgParseError(error instanceof Error ? error.message : 'thực thể không hợp lệ');
    }
  }
  return raw;
}

/**
 * Đọc các nút con tới khi gặp thẻ đóng `</stopTag>` (tiêu thụ thẻ đóng) hoặc
 * hết chuỗi (lỗi nếu stopTag đặt ra). Thẻ đóng lạ → lỗi.
 */
function parseChildren(parser: Parser, stopTag: string | null): (SvgNode | string)[] {
  const children: (SvgNode | string)[] = [];
  for (;;) {
    if (parser.pos >= parser.input.length) {
      if (stopTag === null) return children;
      throw new SvgParseError(`thẻ <${stopTag}> không đóng`);
    }
    if (startsWith(parser, '</')) {
      parser.pos += 2;
      const name = parseName(parser);
      skipWhitespace(parser);
      if (peek(parser) !== '>') throw new SvgParseError('thẻ đóng sai cú pháp');
      parser.pos += 1;
      if (stopTag === null) throw new SvgParseError(`thẻ đóng thừa </${name}>`);
      if (name !== stopTag) throw new SvgParseError(`thẻ đóng </${name}> không khớp <${stopTag}>`);
      return children;
    }
    if (startsWith(parser, '<!--')) {
      parser.pos += 4;
      readUntil(parser, '-->');
      continue;
    }
    if (startsWith(parser, '<?')) {
      parser.pos += 2;
      readUntil(parser, '?>');
      continue;
    }
    if (startsWith(parser, '<![CDATA[')) {
      parser.pos += 9;
      const text = readUntil(parser, ']]>');
      if (text.trim() !== '') children.push(text);
      continue;
    }
    if (startsWith(parser, '<!DOCTYPE') || startsWith(parser, '<!doctype')) {
      throw new SvgParseError('DOCTYPE bị cấm trong SVG symbol (có thể định nghĩa entity)');
    }
    if (startsWith(parser, '<!')) throw new SvgParseError('khai báo <!...> không hỗ trợ trong SVG symbol');
    if (peek(parser) === '<') {
      children.push(parseElement(parser));
      continue;
    }
    const text = parseText(parser);
    if (text.trim() !== '') children.push(text);
  }
}

/**
 * Parse fragment SVG thành cây. Chuỗi rỗng → cây rỗng (validate ở tầng gọi).
 * Nút gốc có thể là text (thoát khi serialize). Lỗi cú pháp → diagnostic
 * HMI-E005 duy nhất.
 */
export type ParseSvgResult = { ok: true; nodes: (SvgNode | string)[] } | { ok: false; diagnostics: Diagnostic[] };
export function parseSvgFragment(svg: string): ParseSvgResult {
  const parser: Parser = { input: svg, pos: 0 };
  try {
    const nodes = parseChildren(parser, null);
    return { ok: true, nodes };
  } catch (error) {
    const message = error instanceof SvgParseError ? error.message : 'SVG không parse được';
    return { ok: false, diagnostics: [hmiE005(`SVG không parse được: ${message}`)] };
  }
}

function validateDataAttr(name: string, value: string, diagnostics: Diagnostic[]): void {
  if (DATA_SHOW_ATTRS.has(name)) {
    const parts = value.split('|').map((part) => part.trim());
    for (const part of parts) {
      if (!SYMBOL_NAME_RE.test(part)) {
        diagnostics.push(hmiE005(`thuộc tính '${name}="${value}"' chứa tên trạng thái không hợp lệ '${part}'`));
      }
    }
    return;
  }
  if (DATA_SINGLE_NAME_ATTRS.has(name)) {
    if (!SYMBOL_NAME_RE.test(value.trim())) {
      diagnostics.push(hmiE005(`thuộc tính '${name}="${value}"' phải là tên input của symbol`));
    }
    return;
  }
  if (name === 'data-fill-state') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      diagnostics.push(hmiE005(`thuộc tính 'data-fill-state' không phải JSON hợp lệ: '${value}'`));
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      diagnostics.push(hmiE005(`thuộc tính 'data-fill-state' phải là object trạng thái → màu`));
      return;
    }
    for (const [state, color] of Object.entries(parsed)) {
      if (!SYMBOL_NAME_RE.test(state)) diagnostics.push(hmiE005(`'data-fill-state' chứa tên trạng thái không hợp lệ '${state}'`));
      if (typeof color !== 'string' || !isHmiColor(color)) {
        diagnostics.push(hmiE005(`'data-fill-state': màu của trạng thái '${state}' không hợp lệ ('${String(color)}')`));
      }
    }
    return;
  }
  if (name === 'data-level-min' || name === 'data-level-max') {
    if (value.trim() === '' || !Number.isFinite(Number(value))) {
      diagnostics.push(hmiE005(`thuộc tính '${name}="${value}"' phải là số`));
    }
    return;
  }
}

/**
 * Giải mã CSS escape (`\72` → `r`, `\(` → `(`) để kiểm tra: thuộc tính
 * trình bày SVG (fill/stroke/clip-path/…) được trình duyệt phân tích như
 * giá trị CSS, nên `u\72l(http://…)` tính thành external url() thật
 * (gate P6.4.3 đo bằng Chromium) — kiểm trên chuỗi gốc sẽ lọt.
 */
function decodeCssEscapes(value: string): string {
  return value.replace(/\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?|\\([\s\S])/g, (_whole, hex?: string, ch?: string) => {
    if (hex !== undefined) {
      const num = Number.parseInt(hex, 16);
      return num === 0 || num > 0x10ffff ? '\uFFFD' : String.fromCodePoint(num);
    }
    return ch ?? '';
  });
}

function validateAttr(
  elementName: string,
  attr: SvgAttr,
  diagnostics: Diagnostic[],
  ids: ReadonlySet<string>,
): void {
  const lower = attr.name.toLowerCase();
  if (lower.startsWith('on')) {
    diagnostics.push(hmiE005(`thuộc tính '${attr.name}' bị cấm trên <${elementName}> (trình xử lý sự kiện)`));
    return;
  }
  if (lower === 'style') {
    diagnostics.push(hmiE005(`thuộc tính 'style' bị cấm trên <${elementName}>`));
    return;
  }
  if (!ALLOWED_SVG_ATTRS.has(attr.name) && !attr.name.startsWith('data-')) {
    diagnostics.push(hmiE005(`thuộc tính '${attr.name}' không nằm trong allowlist trên <${elementName}>`));
    return;
  }
  const value = attr.value.trim();
  // Bản CSS đã giải mã escape + bỏ comment để kiểm scheme/url: trình
  // duyệt giải mã escape khi phân tích thuộc tính trình bày, nên
  // `u\72l(http://…)`/`url/*x*/(http://…)` phải bị chặn như url() thường.
  const cssValue = decodeCssEscapes(value.replace(/\/\*[\s\S]*?\*\//g, ''));
  // Scheme độc mã hóa khoảng trắng/ký tự điều khiển (java\tscript:) —
  // trình duyệt bỏ qua các ký tự đó khi phân tích URI nên phải chặn
  // trên bản đã nén, không chỉ chuỗi gốc (P6.4.3).
  let compact = '';
  for (const ch of cssValue.toLowerCase()) {
    const code = ch.codePointAt(0) ?? 0;
    if (code > 0x20 && code !== 0x7f) compact += ch;
  }
  if (
    compact.includes('javascript:') ||
    compact.includes('data:') ||
    compact.includes('vbscript:') ||
    compact.includes('expression(') ||
    compact.includes('@import')
  ) {
    diagnostics.push(hmiE005(`thuộc tính '${attr.name}' chứa URI/biểu thức bị cấm ('${attr.value}')`));
    return;
  }
  if (attr.name === 'xmlns' && value !== SVG_XMLNS) {
    diagnostics.push(hmiE005(`thuộc tính 'xmlns' chỉ được là '${SVG_XMLNS}', nhận được '${attr.value}'`));
    return;
  }
  if (attr.name === 'xmlns:xlink' && value !== SVG_XLINK_XMLNS) {
    diagnostics.push(hmiE005(`thuộc tính 'xmlns:xlink' chỉ được là '${SVG_XLINK_XMLNS}', nhận được '${attr.value}'`));
    return;
  }
  if (attr.name === 'href' || attr.name === 'xlink:href') {
    if (elementName !== 'use' && elementName !== 'linearGradient' && elementName !== 'radialGradient') {
      diagnostics.push(hmiE005(`thuộc tính '${attr.name}' không được phép trên <${elementName}>`));
      return;
    }
    if (!value.startsWith('#') || value.length < 2) {
      diagnostics.push(hmiE005(`thuộc tính '${attr.name}' chỉ được trỏ tới id nội bộ ('#id'), nhận được '${attr.value}'`));
      return;
    }
    if (!ids.has(value.slice(1))) {
      diagnostics.push(hmiE005(`thuộc tính '${attr.name}' trỏ tới id '${value}' không tồn tại trong SVG`));
      return;
    }
  }
  // url(...) trong mọi thuộc tính (fill/stroke/clip-path/…): chỉ
  // url(#id) nội bộ tồn tại; url(http…)/url(data:…)/url(file…) là
  // external ref bị cấm (Q3=A). Quét không phân biệt hoa/thường, trên
  // cả chuỗi gốc lẫn bản CSS đã giải mã escape/comment ở trên.
  for (const text of cssValue === value ? [value] : [value, cssValue]) {
    for (const match of text.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi)) {
      const target = (match[2] ?? '').trim();
      if (!target.startsWith('#') || !ids.has(target.slice(1))) {
        diagnostics.push(
          hmiE005(`thuộc tính '${attr.name}' chứa url() không phải id nội bộ tồn tại ('${attr.value}')`),
        );
        return;
      }
    }
    if (/url\s*\(/i.test(text) && !/url\(\s*(['"]?)#[^'")]+\1\s*\)/i.test(text)) {
      diagnostics.push(hmiE005(`thuộc tính '${attr.name}' chứa url() sai dạng ('${attr.value}')`));
      return;
    }
  }
  if (attr.name.startsWith('data-')) validateDataAttr(attr.name, attr.value, diagnostics);
}

function collectIds(nodes: readonly (SvgNode | string)[], ids: Set<string>, diagnostics: Diagnostic[]): void {
  for (const node of nodes) {
    if (typeof node === 'string') continue;
    const seenAttrs = new Set<string>();
    for (const attr of node.attrs) {
      if (seenAttrs.has(attr.name)) {
        diagnostics.push(hmiE005(`thuộc tính '${attr.name}' trùng trên <${node.name}>`));
      }
      seenAttrs.add(attr.name);
      if (attr.name === 'id') {
        if (ids.has(attr.value)) {
          diagnostics.push(hmiE005(`id '${attr.value}' trùng trong SVG symbol`));
        }
        ids.add(attr.value);
      }
    }
    collectIds(node.children, ids, diagnostics);
  }
}

function validateNode(node: SvgNode, diagnostics: Diagnostic[], ids: ReadonlySet<string>): void {
  if (!ALLOWED_SVG_ELEMENTS.has(node.name)) {
    diagnostics.push(hmiE005(`phần tử <${node.name}> bị cấm trong SVG symbol`));
    return;
  }
  for (const attr of node.attrs) validateAttr(node.name, attr, diagnostics, ids);
  for (const child of node.children) {
    if (typeof child !== 'string') validateNode(child, diagnostics, ids);
  }
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function serializeSvgNodes(nodes: readonly (SvgNode | string)[]): string {
  return nodes.map((node) => (typeof node === 'string' ? escapeText(node) : serializeSvgNode(node))).join('');
}

function serializeSvgNode(node: SvgNode): string {
  const attrs = node.attrs.map((attr) => ` ${attr.name}="${escapeAttr(attr.value)}"`).join('');
  if (node.children.length === 0) return `<${node.name}${attrs}/>`;
  const inner = node.children.map((child) => (typeof child === 'string' ? escapeText(child) : serializeSvgNode(child))).join('');
  return `<${node.name}${attrs}>${inner}</${node.name}>`;
}

/**
 * Sanitize một fragment SVG: parse → kiểm allowlist → chuẩn hóa (bỏ comment/
 * PI, text chỉ khoảng trắng; phần tử rỗng viết dạng tự đóng). Trả về chuỗi
 * SVG tất định (cùng đầu vào → cùng đầu ra).
 */
export function sanitizeSymbolSvg(svg: string): SanitizeResult {
  if (svg.trim() === '') return { ok: false, diagnostics: [hmiE005('SVG của symbol rỗng')] };
  const parsed = parseSvgFragment(svg);
  if (!parsed.ok) return parsed;
  const diagnostics: Diagnostic[] = [];
  const ids = new Set<string>();
  collectIds(parsed.nodes, ids, diagnostics);
  for (const node of parsed.nodes) {
    if (typeof node !== 'string') validateNode(node, diagnostics, ids);
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, svg: serializeSvgNodes(parsed.nodes) };
}
