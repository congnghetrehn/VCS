// Import SVG thành symbol HMI — @vcs/hmi (M6 §10.1 HM-01, P6.4.3 Q3=A).
// Thuần, không I/O. SVG là untrusted input: qua sanitizer strict
// (allowlist, HMI-E005), sai dạng yêu cầu → HMI-E007; từ chối là không
// sinh symbol nào (server không ghi gì). Không import PNG/raster.
import { diag, type Diagnostic } from '@vcs/schemas';
import {
  parseSvgFragment,
  sanitizeSymbolSvg,
  serializeSvgNodes,
  type SvgNode,
} from './sanitize.js';
import {
  SCREEN_ID_RE,
  parseHmiSymbol,
  type HmiSymbol,
  type HmiSymbolInput,
  type HmiSymbolState,
} from './schemas.js';
import { validateSymbol } from './validate.js';

/** Trần một SVG import (byte UTF-8 xấp xỉ theo độ dài chuỗi ×2 an toàn). */
export const HMI_MAX_SYMBOL_SVG_BYTES = 512 * 1024;
export const HMI_MAX_SYMBOL_ELEMENTS = 2000;
export const HMI_MAX_SYMBOL_DEPTH = 64;

export interface ImportSvgSymbolInput {
  id: string;
  title: string;
  category: string;
  svg: string;
  inputs?: HmiSymbolInput[] | undefined;
  states?: HmiSymbolState[] | undefined;
}

export interface SvgImportReport {
  /** Số phần tử SVG sau khi gỡ vỏ tài liệu (nếu có). */
  elementCount: number;
  /** Id nội bộ khai trong SVG (đã sắp xếp). */
  internalIds: string[];
  /** viewBox của tài liệu svg gốc, nếu có. */
  viewBox?: string | undefined;
  /** true khi đầu vào là tài liệu <svg> đầy đủ (đã gỡ vỏ). */
  unwrappedDocument: boolean;
}

export type ImportSvgSymbolResult =
  | { ok: true; symbol: HmiSymbol; report: SvgImportReport }
  | { ok: false; diagnostics: Diagnostic[] };

function hmiE007(message: string): Diagnostic {
  return diag(
    'HMI-E007',
    'error',
    message,
    undefined,
    'Sửa yêu cầu import symbol/operator log: id a-z0-9_- (≤64), title/category không rỗng, SVG ≤512 KB qua sanitizer strict; trùng id phải overwrite kèm etag hiện tại.',
  );
}

function countElements(nodes: readonly (SvgNode | string)[], depth: number): { count: number; maxDepth: number } {
  let count = 0;
  let maxDepth = depth;
  for (const node of nodes) {
    if (typeof node === 'string') continue;
    count += 1;
    const inner = countElements(node.children, depth + 1);
    count += inner.count;
    maxDepth = Math.max(maxDepth, inner.maxDepth);
  }
  return { count, maxDepth };
}

function collectInternalIds(nodes: readonly (SvgNode | string)[], out: string[]): void {
  for (const node of nodes) {
    if (typeof node === 'string') continue;
    for (const attr of node.attrs) {
      if (attr.name === 'id') out.push(attr.value);
    }
    collectInternalIds(node.children, out);
  }
}

function parseViewBoxSize(viewBox: string | undefined): { w: number; h: number } | undefined {
  if (viewBox === undefined) return undefined;
  const parts = viewBox.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return undefined;
  const w = parts[2] ?? 0;
  const h = parts[3] ?? 0;
  if (w <= 0 || h <= 0 || w > 4096 || h > 4096) return undefined;
  return { w, h };
}

/**
 * Import một SVG (fragment `<g>…</g>` hoặc tài liệu `<svg xmlns
 * viewBox>…</svg>`) thành symbol dự án. Mọi vi phạm đều từ chối ồn ào
 * kèm diagnostic; không "làm sạch lặng" rồi nhận phần còn lại.
 */
export function importSvgSymbol(input: ImportSvgSymbolInput): ImportSvgSymbolResult {
  const diagnostics: Diagnostic[] = [];
  if (!SCREEN_ID_RE.test(input.id)) {
    diagnostics.push(hmiE007(`id symbol '${input.id}' không hợp lệ (chỉ a-z 0-9 _ -, tối đa 64 ký tự, không đường dẫn)`));
  }
  if (input.title.trim() === '' || input.title.length > 200) {
    diagnostics.push(hmiE007('title symbol phải không rỗng và ≤200 ký tự'));
  }
  if (input.category.trim() === '' || input.category.length > 64) {
    diagnostics.push(hmiE007('category symbol phải không rỗng và ≤64 ký tự'));
  }
  if (typeof input.svg !== 'string' || input.svg.trim() === '') {
    diagnostics.push(hmiE007('svg import rỗng — dán nội dung SVG hoặc chọn file .svg (PNG không được hỗ trợ)'));
    return { ok: false, diagnostics };
  }
  // Trần byte: đếm UTF-8 thật bằng TextEncoder có sẵn mọi runtime.
  if (new TextEncoder().encode(input.svg).length > HMI_MAX_SYMBOL_SVG_BYTES) {
    diagnostics.push(hmiE007(`svg import vượt trần ${String(HMI_MAX_SYMBOL_SVG_BYTES)} byte`));
    return { ok: false, diagnostics };
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };

  const parsed = parseSvgFragment(input.svg);
  if (!parsed.ok) return { ok: false, diagnostics: parsed.diagnostics };

  // Tài liệu <svg> đầy đủ: đúng một nút gốc svg (text khoảng trắng đã
  // bị parser bỏ) → gỡ vỏ, giữ viewBox suy size. Fragment giữ nguyên.
  let nodes = parsed.nodes;
  let viewBox: string | undefined;
  let unwrappedDocument = false;
  const elementRoots = nodes.filter((n): n is SvgNode => typeof n !== 'string');
  if (elementRoots.length === 1 && elementRoots[0]?.name === 'svg' && nodes.length === 1) {
    const root = elementRoots[0];
    // Kiểm vỏ svg qua sanitizer trước khi gỡ (xmlns lạ/onload trên vỏ
    // vẫn bị chặn, không gỡ rồi quên).
    const shellCheck = sanitizeSymbolSvg(serializeSvgNodes([{ ...root, children: [] }]));
    if (!shellCheck.ok) return { ok: false, diagnostics: shellCheck.diagnostics };
    viewBox = root.attrs.find((a) => a.name === 'viewBox')?.value;
    nodes = root.children;
    unwrappedDocument = true;
    if (nodes.length === 0) {
      return { ok: false, diagnostics: [hmiE007('tài liệu svg không có phần tử con nào để làm symbol')] };
    }
  }

  const { count, maxDepth } = countElements(nodes, 1);
  if (count > HMI_MAX_SYMBOL_ELEMENTS) {
    return { ok: false, diagnostics: [hmiE007(`svg import có ${String(count)} phần tử, vượt trần ${String(HMI_MAX_SYMBOL_ELEMENTS)}`)] };
  }
  if (maxDepth > HMI_MAX_SYMBOL_DEPTH) {
    return { ok: false, diagnostics: [hmiE007(`svg import lồng sâu ${String(maxDepth)}, vượt trần ${String(HMI_MAX_SYMBOL_DEPTH)}`)] };
  }

  const fragment = serializeSvgNodes(nodes);
  const sanitized = sanitizeSymbolSvg(fragment);
  if (!sanitized.ok) return { ok: false, diagnostics: sanitized.diagnostics };

  const size = parseViewBoxSize(viewBox) ?? { w: 48, h: 48 };
  const candidate: HmiSymbol = {
    id: input.id,
    title: input.title.trim(),
    category: input.category.trim(),
    size,
    inputs: input.inputs ?? [],
    states: input.states ?? [{ name: 'normal', when: 'true' }],
    svg: sanitized.svg,
  };
  const parsedSymbol = parseHmiSymbol(candidate);
  if (!parsedSymbol.ok) return { ok: false, diagnostics: parsedSymbol.diagnostics };
  const validated = validateSymbol(parsedSymbol.symbol);
  if (!validated.ok || validated.symbol === undefined) {
    return { ok: false, diagnostics: validated.diagnostics };
  }
  const internalIds: string[] = [];
  collectInternalIds(nodes, internalIds);
  internalIds.sort();
  return {
    ok: true,
    symbol: validated.symbol,
    report: {
      elementCount: count,
      internalIds,
      ...(viewBox !== undefined ? { viewBox } : {}),
      unwrappedDocument,
    },
  };
}
