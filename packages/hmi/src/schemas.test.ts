// Test schema zod HMI (M4 §11.1–§11.2, §11.5).
import { describe, expect, it } from 'vitest';
import {
  HmiConfigSchema,
  HmiScreenSchema,
  HmiSymbolSchema,
  parseHmiConfig,
  parseHmiScreen,
  parseHmiSymbol,
} from './schemas.js';

function minimalScreen(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { schemaVersion: 1, id: 'main', title: 'Chính', widgets: [], ...overrides };
}

describe('HmiScreenSchema (§11.1)', () => {
  it('màn hình tối thiểu hợp lệ, size mặc định 1280×720', () => {
    const parsed = HmiScreenSchema.safeParse(minimalScreen());
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.size).toEqual({ w: 1280, h: 720 });
  });

  it('id sai định dạng (hoa/khoảng trắng/dài) → lỗi', () => {
    for (const id of ['Main', 'main screen', 'a'.repeat(65), '', '-main']) {
      expect(HmiScreenSchema.safeParse(minimalScreen({ id })).success, id).toBe(false);
    }
  });

  it('schemaVersion khác 1 → lỗi', () => {
    expect(HmiScreenSchema.safeParse(minimalScreen({ schemaVersion: 2 })).success).toBe(false);
  });

  it('khóa lạ bị từ chối (.strict) → HMI-E001 qua parseHmiScreen', () => {
    const result = parseHmiScreen(minimalScreen({ extra: 1 }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0]?.code).toBe('HMI-E001');
      expect(result.diagnostics[0]?.message).toContain('extra');
    }
  });

  it('size âm/không dương → lỗi; grid sai kiểu → lỗi', () => {
    expect(HmiScreenSchema.safeParse(minimalScreen({ size: { w: 0, h: 720 } })).success).toBe(false);
    expect(HmiScreenSchema.safeParse(minimalScreen({ grid: { size: 0, snap: true } })).success).toBe(false);
  });
});

describe('widget (§11.2)', () => {
  function widgetScreen(widget: unknown): Record<string, unknown> {
    return minimalScreen({ widgets: [widget] });
  }

  const base = { id: 'w1', x: 0, y: 0, w: 100, h: 50 };

  it('rect đầy đủ hợp lệ; w = 0 → lỗi', () => {
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...base, type: 'rect', fill: 'token:bg', stroke: '#112233', strokeWidth: 1 })).success).toBe(true);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...base, w: 0, type: 'rect', fill: 'token:bg', stroke: '#112233', strokeWidth: 1 })).success).toBe(false);
  });

  it('P4.8 (F3): id widget biên — 1 ký tự được, 64 ký tự được, 65 ký tự lỗi', () => {
    const ok = (id: string): boolean =>
      HmiScreenSchema.safeParse(widgetScreen({ ...base, id, type: 'rect', fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 })).success;
    expect(ok('w')).toBe(true);
    expect(ok('a'.repeat(64))).toBe(true);
    expect(ok('a'.repeat(65))).toBe(false);
    expect(ok('')).toBe(false);
  });

  it('màu: token hợp lệ, hex #rgb/#rrggbb hợp lệ, tên màu tự do → lỗi', () => {
    const ok = (fill: string): boolean =>
      HmiScreenSchema.safeParse(widgetScreen({ ...base, type: 'rect', fill, stroke: 'token:border', strokeWidth: 1 })).success;
    expect(ok('token:run')).toBe(true);
    expect(ok('#abc')).toBe(true);
    expect(ok('#A1B2C3')).toBe(true);
    expect(ok('red')).toBe(false);
    expect(ok('#12345')).toBe(false);
    expect(ok('token:unknown')).toBe(false);
  });

  it('line/polyline cần ít nhất 2 điểm', () => {
    const line = { ...base, type: 'line', points: [{ x: 0, y: 0 }], stroke: 'token:fg', strokeWidth: 1 };
    expect(HmiScreenSchema.safeParse(widgetScreen(line)).success).toBe(false);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...line, points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] })).success).toBe(true);
  });

  it('text: align/fontWeight ngoài enum → lỗi', () => {
    const text = { ...base, type: 'text', text: 'A', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg' };
    expect(HmiScreenSchema.safeParse(widgetScreen(text)).success).toBe(true);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...text, align: 'justify' })).success).toBe(false);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...text, fontWeight: 'light' })).success).toBe(false);
  });

  it('lamp: thiếu on → lỗi; blinkWhen rỗng → lỗi', () => {
    const lamp = { ...base, type: 'lamp', on: 'TAG1', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' };
    expect(HmiScreenSchema.safeParse(widgetScreen(lamp)).success).toBe(true);
    const noOn = { ...base, type: 'lamp', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' };
    expect(HmiScreenSchema.safeParse(widgetScreen(noOn)).success).toBe(false);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...lamp, blinkWhen: '' })).success).toBe(false);
  });

  it('button: mode ngoài enum → lỗi; navigate target sai id → lỗi', () => {
    const button = { ...base, type: 'button', mode: 'momentary', tag: 'START_PB' };
    expect(HmiScreenSchema.safeParse(widgetScreen(button)).success).toBe(true);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...button, mode: 'hold' })).success).toBe(false);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...button, mode: 'navigate', target: 'Bad Id' })).success).toBe(false);
  });

  it('numeric: decimals mặc định 2; decimals âm → lỗi', () => {
    const numeric = { ...base, type: 'numeric', value: 'SPEED', mode: 'display', fontSize: 14, align: 'right' };
    const parsed = HmiScreenSchema.safeParse(widgetScreen(numeric));
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      const widget = parsed.data.widgets[0];
      expect(widget?.type).toBe('numeric');
      if (widget?.type === 'numeric') expect(widget.decimals).toBe(2);
    }
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...numeric, decimals: -1 })).success).toBe(false);
  });

  it('bar: max ≤ min → lỗi', () => {
    const bar = { ...base, type: 'bar', value: 'LEVEL', min: 0, max: 100, orientation: 'horizontal', showValue: true };
    expect(HmiScreenSchema.safeParse(widgetScreen(bar)).success).toBe(true);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...bar, max: 0 })).success).toBe(false);
  });

  it('symbol: inputs mặc định {}; onClick navigate/write hợp lệ', () => {
    const symbol = { ...base, type: 'symbol', symbol: 'motor', equipment: 'CR01' };
    const parsed = HmiScreenSchema.safeParse(widgetScreen(symbol));
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      const widget = parsed.data.widgets[0];
      expect(widget?.type).toBe('symbol');
      if (widget?.type === 'symbol') expect(widget.inputs).toEqual({});
    }
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...symbol, onClick: { navigate: 'detail' } })).success).toBe(true);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...symbol, onClick: { write: { tag: 'START_PB', value: true } } })).success).toBe(true);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...symbol, onClick: { jump: 'detail' } })).success).toBe(false);
  });

  it('group: children đệ quy hợp lệ; type lạ → lỗi', () => {
    const group = { ...base, type: 'group', children: [{ ...base, id: 'w2', type: 'rect', fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 }] };
    expect(HmiScreenSchema.safeParse(widgetScreen(group)).success).toBe(true);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...base, type: 'gauge' })).success).toBe(false);
  });

  it('widget id sai định dạng → lỗi; khóa lạ trong widget → lỗi', () => {
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...base, id: 'w 1', type: 'rect', fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 })).success).toBe(false);
    expect(HmiScreenSchema.safeParse(widgetScreen({ ...base, type: 'rect', fill: 'token:bg', stroke: 'token:border', strokeWidth: 1, unknown: 1 })).success).toBe(false);
  });
});

describe('HmiSymbolSchema (§11.5)', () => {
  function symbol(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      id: 'motor',
      title: 'Động cơ',
      category: 'drives',
      inputs: [{ name: 'run', type: 'bool', default: false }],
      states: [
        { name: 'running', when: 'run' },
        { name: 'stopped', when: 'true' },
      ],
      svg: '<g><circle r="10"/></g>',
      ...overrides,
    };
  }

  it('symbol tối thiểu hợp lệ, size mặc định 48×48', () => {
    const parsed = HmiSymbolSchema.safeParse(symbol());
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.size).toEqual({ w: 48, h: 48 });
  });

  it('states rỗng → lỗi; trùng tên state → lỗi; trùng tên input → lỗi', () => {
    expect(HmiSymbolSchema.safeParse(symbol({ states: [] })).success).toBe(false);
    expect(
      HmiSymbolSchema.safeParse(symbol({ states: [{ name: 'a', when: 'true' }, { name: 'a', when: 'true' }] })).success,
    ).toBe(false);
    expect(
      HmiSymbolSchema.safeParse(symbol({ inputs: [{ name: 'run', type: 'bool', default: false }, { name: 'run', type: 'bool', default: true }] })).success,
    ).toBe(false);
  });

  it('default của input phải đúng kiểu đã khai báo', () => {
    expect(HmiSymbolSchema.safeParse(symbol({ inputs: [{ name: 'speed', type: 'number', default: 'x' }] })).success).toBe(false);
    expect(HmiSymbolSchema.safeParse(symbol({ inputs: [{ name: 'speed', type: 'number', default: 0 }] })).success).toBe(true);
  });

  it('parseHmiSymbol: lỗi → HMI-E001 kèm đường dẫn', () => {
    const result = parseHmiSymbol(symbol({ id: 'Bad Id' }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.code).toBe('HMI-E001');
      expect(result.diagnostics[0]?.message).toContain('id');
    }
  });
});

describe('HmiConfigSchema (§11.1)', () => {
  it('config tối thiểu: theme/standard mặc định auto/default', () => {
    const parsed = HmiConfigSchema.safeParse({ schemaVersion: 1, startScreen: 'main' });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.theme).toBe('auto');
      expect(parsed.data.standard).toBe('default');
    }
  });

  it('standard isa101 hợp lệ; startScreen sai id → lỗi', () => {
    expect(HmiConfigSchema.safeParse({ schemaVersion: 1, startScreen: 'main', standard: 'isa101' }).success).toBe(true);
    expect(parseHmiConfig({ schemaVersion: 1, startScreen: 'Main' }).ok).toBe(false);
  });
});
