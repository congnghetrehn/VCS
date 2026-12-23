// Dùng chung view HMI workspace — @vcs/web (P6.4.3): preview symbol
// qua sanitizer trước khi render (không innerHTML với SVG chưa kiểm),
// thumbnail màn hình rút gọn từ widget hình học.
import type { ReactNode } from 'react';
import {
  parseSymbolSvgNodes,
  sanitizeSymbolSvg,
  tokenColorVar,
  type HmiScreen,
  type HmiSymbol,
  type SvgNode,
} from '@vcs/hmi';

const SVG_ATTR_MAP: Record<string, string> = {
  'stroke-width': 'strokeWidth',
  'text-anchor': 'textAnchor',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'stroke-dasharray': 'strokeDasharray',
  'fill-opacity': 'fillOpacity',
  'stroke-opacity': 'strokeOpacity',
  'clip-path': 'clipPath',
  class: 'className',
};

function renderNode(node: SvgNode, key: string): ReactNode {
  const Tag = node.name as keyof React.JSX.IntrinsicElements;
  const props: Record<string, string> = {};
  for (const attr of node.attrs) {
    let value = attr.value;
    if (attr.name === 'fill' || attr.name === 'stroke') value = tokenColorVar(value);
    props[SVG_ATTR_MAP[attr.name] ?? attr.name] = value;
  }
  return (
    <Tag key={key} {...props}>
      {node.children.map((child, i) =>
        typeof child === 'string' ? child : renderNode(child, `${key}-${String(i)}`),
      )}
    </Tag>
  );
}

/** Preview symbol; SVG không qua sanitizer → hiện mã lỗi, không render. */
export function SymbolPreview(props: { symbol: HmiSymbol; label: string }) {
  const { symbol } = props;
  const check = sanitizeSymbolSvg(symbol.svg);
  if (!check.ok) {
    return (
      <div role="img" aria-label={props.label} data-testid={`symbol-preview-error-${symbol.id}`}>
        <code className="font-mono text-xs">{check.diagnostics[0]?.code ?? 'HMI-E005'}</code>
      </div>
    );
  }
  const nodes = parseSymbolSvgNodes(symbol.svg) ?? [];
  return (
    <svg
      role="img"
      aria-label={props.label}
      data-testid={`symbol-preview-${symbol.id}`}
      viewBox={`0 0 ${String(symbol.size.w)} ${String(symbol.size.h)}`}
      className="h-16 w-16"
    >
      {nodes.map((node, i) => (typeof node === 'string' ? node : renderNode(node, String(i))))}
    </svg>
  );
}

/** Thumbnail màn hình: khung + rect/text/button rút gọn theo tỉ lệ. */
export function ScreenThumbnail(props: { screen: HmiScreen; label: string }) {
  const { screen } = props;
  const flat: Array<{ id: string; x: number; y: number; w: number; h: number; text?: string }> = [];
  const walk = (widgets: HmiScreen['widgets'], ox: number, oy: number): void => {
    for (const w of widgets) {
      if (w.type === 'group') {
        walk(w.children, ox + w.x, oy + w.y);
      } else {
        flat.push({
          id: w.id,
          x: ox + w.x,
          y: oy + w.y,
          w: w.w,
          h: w.h,
          ...(w.type === 'text' ? { text: w.text } : {}),
          ...(w.type === 'button' && w.label !== undefined ? { text: w.label } : {}),
        });
      }
    }
  };
  walk(screen.widgets, 0, 0);
  return (
    <svg
      role="img"
      aria-label={props.label}
      data-testid={`screen-thumb-${screen.id}`}
      viewBox={`0 0 ${String(screen.size.w)} ${String(screen.size.h)}`}
      className="h-28 w-full rounded border border-line bg-surface-2"
      preserveAspectRatio="xMidYMid meet"
    >
      {flat.map((w) => (
        <g key={w.id}>
          <rect
            x={w.x}
            y={w.y}
            width={Math.max(w.w, 4)}
            height={Math.max(w.h, 4)}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          />
          {w.text !== undefined && (
            <text x={w.x + 4} y={w.y + 20} fontSize={18} fill="currentColor">
              {w.text}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
