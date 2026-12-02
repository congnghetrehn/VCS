// Test JSON tất định (M4 §11.1).
import { describe, expect, it } from 'vitest';
import type { HmiScreen, HmiSymbol } from './schemas.js';
import { canonicalScreen, parseConfigJson, parseScreenJson, parseSymbolJson, stringifyConfig, stringifyScreen, stringifySymbol } from './stringify.js';
import { mustSymbol } from './test-helpers.js';

function screen(): HmiScreen {
  return {
    schemaVersion: 1,
    id: 'main',
    title: 'Chính',
    size: { w: 1280, h: 720 },
    widgets: [
      { id: 'lamp1', type: 'lamp', x: 10.123456, y: 20.5, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' },
      { id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'CR01', inputs: { fault: 'not $CR01.overloadOk', run: '$CR01.runFb' } },
    ],
  };
}

describe('stringifyScreen (§11.1)', () => {
  it('byte-identical khi cùng nội dung (kể cả thứ tự khóa inputs đảo)', () => {
    const a = stringifyScreen(screen());
    const b = screen();
    const m1 = b.widgets[1];
    if (m1?.type === 'symbol') m1.inputs = { run: '$CR01.runFb', fault: 'not $CR01.overloadOk' };
    expect(stringifyScreen(b)).toBe(a);
  });

  it('thứ tự khóa ổn định: schemaVersion, id, title, size, widgets; widget: id, type, x, y, w, h', () => {
    expect(Object.keys(canonicalScreen(screen()))).toEqual(['schemaVersion', 'id', 'title', 'size', 'widgets']);
    const text = stringifyScreen(screen());
    expect(text.indexOf('"id": "lamp1"')).toBeLessThan(text.indexOf('"type": "lamp"'));
    expect(text.indexOf('"type": "lamp"')).toBeLessThan(text.indexOf('"x": 10.12'));
  });

  it('tọa độ làm tròn tối đa 2 chữ số thập phân; kết thúc bằng LF, không CR', () => {
    const text = stringifyScreen(screen());
    expect(text).toContain('"x": 10.12');
    expect(text).toContain('"y": 20.5');
    expect(text).not.toContain('\r');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('round-trip: stringify → parse → stringify cho cùng bytes', () => {
    const text = stringifyScreen(screen());
    const parsed = parseScreenJson(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(stringifyScreen(parsed.screen)).toBe(text);
  });

  it('JSON lỗi cú pháp → HMI-E001; JSON sai schema → HMI-E001', () => {
    expect(parseScreenJson('{không hợp lệ').ok).toBe(false);
    const bad = parseScreenJson('{"schemaVersion": 2}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.diagnostics[0]?.code).toBe('HMI-E001');
  });
});

describe('stringifySymbol / stringifyConfig', () => {
  it('symbol chuẩn round-trip giữ nguyên bytes; parse lỗi → HMI-E001', () => {
    const motor: HmiSymbol = mustSymbol('motor');
    const text = stringifySymbol(motor);
    const parsed = parseSymbolJson(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(stringifySymbol(parsed.symbol)).toBe(text);
    expect(parseSymbolJson('[').ok).toBe(false);
  });

  it('config: mặc định theme auto/standard default; stringify ổn định', () => {
    const parsed = parseConfigJson('{"schemaVersion":1,"startScreen":"main"}');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.theme).toBe('auto');
      expect(stringifyConfig(parsed.config)).toBe('{\n  "schemaVersion": 1,\n  "startScreen": "main",\n  "theme": "auto",\n  "standard": "default"\n}\n');
    }
  });
});
