// Tóm tắt HMI workspace + mẫu màn hình — @vcs/hmi (M6 §10.1 HM-01,
// P6.4.3 Q1=A). Thuần, không I/O: dùng-ở-đâu tính từ nội dung màn hình
// đã parse; mẫu màn hình không bịa tag/equipment của dự án.
import type { HmiScreen, HmiWidget } from './schemas.js';

export interface HmiScreenUsage {
  id: string;
  title: string;
  widgetCount: number;
  /** Symbol id dùng trong màn hình (kể cả trong group), đã sắp xếp. */
  symbolsUsed: string[];
  /** Màn hình khác navigate tới màn hình này, đã sắp xếp. */
  navigatedFrom: string[];
  isStartScreen: boolean;
}

export interface HmiWorkspaceSummary {
  screens: HmiScreenUsage[];
  /** symbolId → màn hình dùng nó (đã sắp xếp). */
  symbolUsedIn: Record<string, string[]>;
  /** Màn hình không phải startScreen và không ai navigate tới. */
  unreachableScreens: string[];
}

function walk(widgets: readonly HmiWidget[], visit: (w: HmiWidget) => void): void {
  for (const widget of widgets) {
    visit(widget);
    if (widget.type === 'group') walk(widget.children, visit);
  }
}

/** Tính dùng-ở-đâu cho workspace từ các màn hình đã parse thành công. */
export function summarizeHmiWorkspace(
  screens: readonly HmiScreen[],
  startScreenId?: string,
): HmiWorkspaceSummary {
  const symbolUsedIn = new Map<string, Set<string>>();
  const navigatedFrom = new Map<string, Set<string>>();
  const usages: HmiScreenUsage[] = [];
  for (const screen of screens) {
    const symbols = new Set<string>();
    let widgetCount = 0;
    walk(screen.widgets, (widget) => {
      widgetCount += 1;
      if (widget.type === 'symbol') {
        symbols.add(widget.symbol);
        const set = symbolUsedIn.get(widget.symbol) ?? new Set<string>();
        set.add(screen.id);
        symbolUsedIn.set(widget.symbol, set);
        if (widget.onClick !== undefined && 'navigate' in widget.onClick) {
          const from = navigatedFrom.get(widget.onClick.navigate) ?? new Set<string>();
          from.add(screen.id);
          navigatedFrom.set(widget.onClick.navigate, from);
        }
      }
      if (widget.type === 'button' && widget.mode === 'navigate' && widget.target !== undefined) {
        const from = navigatedFrom.get(widget.target) ?? new Set<string>();
        from.add(screen.id);
        navigatedFrom.set(widget.target, from);
      }
    });
    usages.push({
      id: screen.id,
      title: screen.title,
      widgetCount,
      symbolsUsed: [...symbols].sort(),
      navigatedFrom: [],
      isStartScreen: startScreenId !== undefined && screen.id === startScreenId,
    });
  }
  for (const usage of usages) {
    usage.navigatedFrom = [...(navigatedFrom.get(usage.id) ?? [])].sort();
  }
  usages.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const symbolRecord: Record<string, string[]> = {};
  for (const key of [...symbolUsedIn.keys()].sort()) {
    symbolRecord[key] = [...(symbolUsedIn.get(key) ?? [])].sort();
  }
  return {
    screens: usages,
    symbolUsedIn: symbolRecord,
    unreachableScreens: usages
      .filter((u) => !u.isStartScreen && u.navigatedFrom.length === 0)
      .map((u) => u.id),
  };
}

export type HmiScreenTemplateId = 'blank' | 'overview' | 'motor';

export interface HmiScreenTemplate {
  id: HmiScreenTemplateId;
  /** Khóa i18n phía web; lõi thuần không chứa chuỗi hiển thị cứng. */
  titleKey: string;
  descriptionKey: string;
}

export const HMI_SCREEN_TEMPLATES: readonly HmiScreenTemplate[] = [
  { id: 'blank', titleKey: 'hmi.template.blank', descriptionKey: 'hmi.template.blank.desc' },
  { id: 'overview', titleKey: 'hmi.template.overview', descriptionKey: 'hmi.template.overview.desc' },
  { id: 'motor', titleKey: 'hmi.template.motor', descriptionKey: 'hmi.template.motor.desc' },
];

export interface InstantiateTemplateOptions {
  id: string;
  title: string;
  /** Tag START/STOP momentary cho mẫu motor; vắng = không sinh nút gắn tag. */
  startTag?: string | undefined;
  stopTag?: string | undefined;
  /** Equipment gắn symbol motor (autobind); vắng = inputs rỗng. */
  equipment?: string | undefined;
}

/** Sinh màn hình từ mẫu thuần; validate đầy đủ vẫn ở server khi PUT. */
export function instantiateScreenTemplate(
  templateId: HmiScreenTemplateId,
  opts: InstantiateTemplateOptions,
): HmiScreen {
  const base: HmiScreen = {
    schemaVersion: 1,
    id: opts.id,
    title: opts.title,
    size: { w: 1280, h: 720 },
    widgets: [],
  };
  if (templateId === 'blank') return base;
  if (templateId === 'overview') {
    return {
      ...base,
      widgets: [
        {
          id: 'panel', type: 'rect', x: 40, y: 70, w: 1200, h: 560,
          fill: 'token:bg', stroke: 'token:border', strokeWidth: 1,
        },
        {
          id: 'title', type: 'text', x: 40, y: 24, w: 800, h: 32,
          text: opts.title, fontSize: 24, align: 'left', fontWeight: 'bold', fill: 'token:fg',
        },
      ],
    };
  }
  const widgets: HmiWidget[] = [
    {
      id: 'title', type: 'text', x: 40, y: 24, w: 800, h: 32,
      text: opts.title, fontSize: 24, align: 'left', fontWeight: 'bold', fill: 'token:fg',
    },
    {
      id: 'motor', type: 'symbol', x: 80, y: 100, w: 240, h: 240,
      symbol: 'motor', inputs: {},
      ...(opts.equipment !== undefined && opts.equipment !== '' ? { equipment: opts.equipment } : {}),
    },
  ];
  if (opts.startTag !== undefined && opts.startTag !== '') {
    widgets.push({
      id: 'btn-start', type: 'button', x: 80, y: 380, w: 160, h: 56,
      label: 'START', mode: 'momentary', tag: opts.startTag,
    });
  }
  if (opts.stopTag !== undefined && opts.stopTag !== '') {
    widgets.push({
      id: 'btn-stop', type: 'button', x: 280, y: 380, w: 160, h: 56,
      label: 'STOP', mode: 'momentary', tag: opts.stopTag,
    });
  }
  return { ...base, widgets };
}
