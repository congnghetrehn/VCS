// Validate màn hình/symbol HMI (M4 §11.1–§11.2, §11.5, §11.8).
// Thứ tự kiểm: schema (HMI-E001) → trùng id (HMI-E006) → ngoài khung
// (HMI-W001) → equipment/tag trực tiếp (HMI-E002/E004/W002) → biên dịch
// biểu thức (HMI-E003/E004). Warning không chặn (ok=true kèm diagnostics).
// Symbol: schema → sanitizer (HMI-E005) → biên dịch states (HMI-E004) →
// tham chiếu data-* tới state/input đã khai báo (HMI-E001, tier B OQ-417).

import { diag, type Diagnostic } from '@vcs/schemas';
import { resolveScreenInputs } from './autobind.js';
import {
  compileScreenBindings,
  compileSymbolStates,
  createHmiResolver,
  type HmiEquipmentMap,
  type HmiTagInfo,
} from './compile.js';
import { parseSvgFragment, sanitizeSymbolSvg, type SvgNode } from './sanitize.js';
import { validateTrendPens } from './trend.js';
import { parseHmiScreen, parseHmiSymbol, type HmiScreen, type HmiSymbol, type HmiWidget } from './schemas.js';

/** Dữ liệu validate: tags + equipment + thư viện symbol (chuẩn + dự án). */
export interface HmiValidateContext {
  tags: Readonly<Record<string, HmiTagInfo>>;
  equipment: HmiEquipmentMap;
  symbols: Readonly<Record<string, HmiSymbol>>;
  /** Id alarm cho `@ALM:<id>.<field>` trong biểu thức HMI (P6.4.2). */
  alarms?: readonly string[];
}

export interface HmiValidationResult {
  /** true khi không có diagnostic mức error (warning vẫn cho qua). */
  ok: boolean;
  diagnostics: Diagnostic[];
  screen?: HmiScreen;
  symbol?: HmiSymbol;
}

function hasError(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === 'error');
}

interface WidgetVisit {
  widget: HmiWidget;
  path: string;
  absX: number;
  absY: number;
}

/** Duyệt widget theo chiều sâu, tính tọa độ tuyệt đối (group cộng dồn). */
function walkWidgets(widgets: readonly HmiWidget[], pathPrefix: string, offsetX: number, offsetY: number, out: WidgetVisit[]): void {
  for (const [index, widget] of widgets.entries()) {
    const path = `${pathPrefix}[${String(index)}]`;
    const absX = offsetX + widget.x;
    const absY = offsetY + widget.y;
    out.push({ widget, path, absX, absY });
    if (widget.type === 'group') walkWidgets(widget.children, `${path}.children`, absX, absY, out);
  }
}

export function validateScreen(value: unknown, ctx: HmiValidateContext): HmiValidationResult {
  const parsed = parseHmiScreen(value);
  if (!parsed.ok) return { ok: false, diagnostics: parsed.diagnostics };
  const screen = parsed.screen;
  const diagnostics: Diagnostic[] = [];

  const visits: WidgetVisit[] = [];
  walkWidgets(screen.widgets, 'widgets', 0, 0, visits);

  // Trùng widget id trong toàn màn hình (kể cả trong group) → HMI-E006.
  const seenIds = new Map<string, string>();
  for (const { widget, path } of visits) {
    const firstPath = seenIds.get(widget.id);
    if (firstPath !== undefined) {
      diagnostics.push(
        diag(
          'HMI-E006',
          'error',
          `trùng widget id '${widget.id}' (${firstPath} và ${path})`,
          undefined,
          'Mỗi widget id duy nhất trong một màn hình (kể cả widget trong group); đổi id của widget trùng.',
        ),
      );
    } else {
      seenIds.set(widget.id, path);
    }
  }

  // Widget ngoài khung màn hình (tọa độ tuyệt đối) → HMI-W001.
  for (const { widget, path, absX, absY } of visits) {
    if (absX < 0 || absY < 0 || absX + widget.w > screen.size.w || absY + widget.h > screen.size.h) {
      diagnostics.push(
        diag(
          'HMI-W001',
          'warning',
          `widget '${widget.id}' (${path}) ngoài khung màn hình: x=${String(absX)}, y=${String(absY)}, w=${String(widget.w)}, h=${String(widget.h)} (màn hình ${String(screen.size.w)}×${String(screen.size.h)})`,
          undefined,
          'Kéo widget vào trong khung (x ≥ 0, y ≥ 0, x+w ≤ chiều rộng, y+h ≤ chiều cao màn hình).',
        ),
      );
    }
  }

  // Symbol widget: equipment phải tồn tại; tag trực tiếp phải tồn tại + writable.
  for (const { widget, path } of visits) {
    if (widget.type === 'symbol' && widget.equipment !== undefined && ctx.equipment[widget.equipment] === undefined) {
      diagnostics.push(
        diag(
          'HMI-E004',
          'error',
          `widget '${widget.id}' (${path}): thiết bị '${widget.equipment}' không tồn tại`,
          undefined,
          'Kiểm tra id thiết bị trong equipment.yaml (GET /api/v1/project trả về equipment).',
        ),
      );
    }
    if (widget.type === 'symbol' && widget.onClick !== undefined && 'openFaceplate' in widget.onClick) {
      const target = widget.onClick.openFaceplate === true ? widget.equipment : widget.onClick.openFaceplate;
      if (target === undefined) {
        diagnostics.push(diag('HMI-E009', 'error',
          `widget '${widget.id}' (${path}): onClick openFaceplate:true cần widget.equipment`,
          undefined, 'Gán equipment cho symbol hoặc ghi openFaceplate là id thiết bị.'));
      } else if (ctx.equipment[target] === undefined) {
        diagnostics.push(diag('HMI-E009', 'error',
          `widget '${widget.id}' (${path}): faceplate thiết bị '${target}' không tồn tại`,
          undefined, 'Kiểm tra id thiết bị trong equipment.yaml.'));
      }
    }
    if (widget.type === 'symbol' && widget.onClick !== undefined && 'write' in widget.onClick) {
      const info = ctx.tags[widget.onClick.write.tag];
      if (info === undefined) {
        diagnostics.push(diag('HMI-E002', 'error',
          `widget '${widget.id}' (${path}): tag onClick '${widget.onClick.write.tag}' không tồn tại`,
          undefined, 'Kiểm tra tên tag trong tags.yaml (phân biệt hoa/thường).'));
      } else if (info.writable === false) {
        diagnostics.push(diag('HMI-W002', 'warning',
          `widget '${widget.id}' (${path}): tag onClick '${widget.onClick.write.tag}' không writable — click bị vô hiệu`,
          undefined, 'Tag đích do controller/plant sở hữu; ghi từ HMI chỉ vào tag free/M/DB.'));
      }
    }
    if ((widget.type === 'button' || widget.type === 'numeric') && widget.tag !== undefined) {
      const info = ctx.tags[widget.tag];
      if (info === undefined) {
        diagnostics.push(
          diag('HMI-E002', 'error', `widget '${widget.id}' (${path}): tag '${widget.tag}' không tồn tại`, undefined, 'Kiểm tra tên tag trong tags.yaml (phân biệt hoa/thường).'),
        );
      } else if (info.writable === false) {
        diagnostics.push(
          diag(
            'HMI-W002',
            'warning',
            `widget '${widget.id}' (${path}): tag '${widget.tag}' không writable — điều khiển bị vô hiệu`,
            undefined,
            'Tag đích do controller/plant sở hữu nên nút/ô nhập bị vô hiệu; ghi từ HMI chỉ được vào tag free (xem docs/specs/M4-comms-and-hmi-spec.md/§11.6).',
          ),
        );
      }
    }
  }

  // Widget trend: pen tag tồn tại + bool/số, id pen không trùng.
  for (const { widget, path } of visits) {
    if (widget.type === 'trend') {
      diagnostics.push(...validateTrendPens(widget.pens, ctx.tags, `widget '${widget.id}' (${path})`));
    }
  }

  // Biên dịch biểu thức (sau khi gộp autobind cho widget symbol).
  const resolved = resolveScreenInputs(screen, ctx.equipment);
  const compiled = compileScreenBindings(resolved, createHmiResolver(ctx.tags, ctx.equipment, ctx.alarms), ctx.symbols);
  if (!compiled.ok) diagnostics.push(...compiled.diagnostics);

  const ok = !hasError(diagnostics);
  return ok ? { ok, diagnostics, screen } : { ok, diagnostics };
}

function checkSvgDataRefs(symbol: HmiSymbol, diagnostics: Diagnostic[]): void {
  const stateNames = new Set(symbol.states.map((state) => state.name));
  const inputNames = new Set(symbol.inputs.map((input) => input.name));
  const parsed = parseSvgFragment(symbol.svg);
  if (!parsed.ok) return; // lỗi parse đã báo ở sanitize (HMI-E005).
  const walk = (nodes: readonly (SvgNode | string)[]): void => {
    for (const node of nodes) {
      if (typeof node === 'string') continue;
      for (const attr of node.attrs) {
        if (attr.name === 'data-show' || attr.name === 'data-blink-state') {
          for (const part of attr.value.split('|')) {
            const name = part.trim();
            if (!stateNames.has(name)) {
              diagnostics.push(
                diag('HMI-E001', 'error', `symbol '${symbol.id}': '${attr.name}' tham chiếu trạng thái '${name}' chưa khai báo`, undefined, 'Khai báo trạng thái trong states của symbol, hoặc sửa giá trị data-* cho khớp.'),
              );
            }
          }
        }
        if (attr.name === 'data-fill-state') {
          try {
            const map = JSON.parse(attr.value) as Record<string, unknown>;
            for (const key of Object.keys(map)) {
              if (!stateNames.has(key)) {
                diagnostics.push(
                  diag('HMI-E001', 'error', `symbol '${symbol.id}': 'data-fill-state' tham chiếu trạng thái '${key}' chưa khai báo`, undefined, 'Khai báo trạng thái trong states của symbol, hoặc sửa giá trị data-fill-state cho khớp.'),
                );
              }
            }
          } catch {
            // JSON sai đã báo ở sanitize (HMI-E005).
          }
        }
        if (attr.name === 'data-level' || attr.name === 'data-rotate') {
          if (!inputNames.has(attr.value.trim())) {
            diagnostics.push(
              diag('HMI-E001', 'error', `symbol '${symbol.id}': '${attr.name}' tham chiếu input '${attr.value}' chưa khai báo`, undefined, 'Khai báo input trong inputs của symbol, hoặc sửa giá trị data-* cho khớp.'),
            );
          }
        }
      }
      // data-level-min phải nhỏ hơn data-level-max (mỗi nút kiểm một lần).
      const minAttr = node.attrs.find((a) => a.name === 'data-level-min');
      const maxAttr = node.attrs.find((a) => a.name === 'data-level-max');
      if (minAttr !== undefined && maxAttr !== undefined) {
        const min = Number(minAttr.value);
        const max = Number(maxAttr.value);
        if (Number.isFinite(min) && Number.isFinite(max) && min >= max) {
          diagnostics.push(
            diag('HMI-E001', 'error', `symbol '${symbol.id}': data-level-min (${minAttr.value}) phải nhỏ hơn data-level-max (${maxAttr.value})`, undefined, 'Đổi min/max sao cho min < max.'),
          );
        }
      }
      walk(node.children);
    }
  };
  walk(parsed.nodes);
}

export function validateSymbol(value: unknown): HmiValidationResult {
  const parsed = parseHmiSymbol(value);
  if (!parsed.ok) return { ok: false, diagnostics: parsed.diagnostics };
  const symbol = parsed.symbol;
  const diagnostics: Diagnostic[] = [];

  const sanitized = sanitizeSymbolSvg(symbol.svg);
  if (!sanitized.ok) diagnostics.push(...sanitized.diagnostics);

  const compiled = compileSymbolStates(symbol);
  if (!compiled.ok) diagnostics.push(...compiled.diagnostics);

  checkSvgDataRefs(symbol, diagnostics);

  const ok = !hasError(diagnostics);
  return ok ? { ok, diagnostics, symbol } : { ok, diagnostics };
}
