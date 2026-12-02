// Test validate màn hình/symbol HMI (M4 §11.1–§11.2, §11.5, §11.8).
import { describe, expect, it } from 'vitest';
import { mergedSymbols } from './symbols.js';
import { validateScreen, validateSymbol, type HmiValidateContext } from './validate.js';

const CTX: HmiValidateContext = {
  tags: {
    RUN_CMD: { type: 'bool', area: 'Q', writable: true },
    RUN_FB: { type: 'bool', area: 'I', writable: false },
    OVERLOAD_OK: { type: 'bool', area: 'I', writable: false },
    SPEED: { type: 'number', area: 'I', writable: false },
    NAME: { type: 'string', area: 'I', writable: false },
  },
  equipment: { CR01: { runFb: 'RUN_FB', overloadOk: 'OVERLOAD_OK' } },
  symbols: mergedSymbols(),
};

function screen(widgets: unknown[]): Record<string, unknown> {
  return { schemaVersion: 1, id: 'main', title: 'Chính', widgets };
}

const LAMP = { id: 'lamp1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' };

describe('validateScreen', () => {
  it('màn hình hợp lệ → ok, không diagnostic, trả screen', () => {
    const result = validateScreen(screen([LAMP]), CTX);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.screen?.id).toBe('main');
  });

  it('JSON sai schema → HMI-E001, ok false', () => {
    const result = validateScreen(screen([{ id: 'w', type: 'rect' }]), CTX);
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]?.code).toBe('HMI-E001');
    expect(result.screen).toBeUndefined();
  });

  it('trùng widget id (kể cả trong group) → HMI-E006', () => {
    const group = { id: 'g1', type: 'group', x: 0, y: 0, w: 100, h: 100, children: [{ ...LAMP, id: 'lamp1' }] };
    const result = validateScreen(screen([LAMP, group]), CTX);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((d) => d.code === 'HMI-E006' && d.message.includes('lamp1'))).toBe(true);
  });

  it('widget ngoài khung → HMI-W001 (warning, vẫn ok, trả screen)', () => {
    const result = validateScreen(screen([{ ...LAMP, x: 1300 }]), CTX);
    expect(result.ok).toBe(true);
    expect(result.screen).toBeDefined();
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.code).toBe('HMI-W001');
    expect(result.diagnostics[0]?.severity).toBe('warning');
  });

  it('widget trong group vượt khung theo tọa độ tuyệt đối → HMI-W001', () => {
    const group = { id: 'g1', type: 'group', x: 1200, y: 0, w: 200, h: 100, children: [{ ...LAMP, x: 100 }] };
    const result = validateScreen(screen([group]), CTX);
    expect(result.diagnostics.some((d) => d.code === 'HMI-W001')).toBe(true);
  });

  it('symbol không tồn tại → HMI-E003; equipment không tồn tại → HMI-E004', () => {
    const badSymbol = { id: 's1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'nope' };
    expect(validateScreen(screen([badSymbol]), CTX).diagnostics[0]?.code).toBe('HMI-E003');
    const badEquip = { id: 's1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'NOPE' };
    const result = validateScreen(screen([badEquip]), CTX);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((d) => d.code === 'HMI-E004' && d.message.includes('NOPE'))).toBe(true);
  });

  it('symbol + equipment: autobind biên dịch được (không cần inputs tường minh)', () => {
    const motor = { id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'CR01' };
    const result = validateScreen(screen([motor]), CTX);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
  });

  it('input symbol không tồn tại → HMI-E004', () => {
    const motor = { id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', inputs: { nope: 'RUN_FB' } };
    const result = validateScreen(screen([motor]), CTX);
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]?.code).toBe('HMI-E004');
  });

  it('button/numeric tag không tồn tại → HMI-E002; tag không writable → HMI-W002 (vẫn ok)', () => {
    const badTag = { id: 'b1', type: 'button', x: 0, y: 0, w: 80, h: 30, mode: 'momentary', tag: 'MISSING' };
    expect(validateScreen(screen([badTag]), CTX).diagnostics[0]?.code).toBe('HMI-E002');
    const readOnly = { id: 'b1', type: 'button', x: 0, y: 0, w: 80, h: 30, mode: 'momentary', tag: 'RUN_FB' };
    const result = validateScreen(screen([readOnly]), CTX);
    expect(result.ok).toBe(true);
    expect(result.diagnostics[0]?.code).toBe('HMI-W002');
    const num = { id: 'n1', type: 'numeric', x: 0, y: 0, w: 100, h: 30, value: 'SPEED', mode: 'input', tag: 'SPEED', fontSize: 14, align: 'right' };
    const result2 = validateScreen(screen([num]), CTX);
    expect(result2.diagnostics[0]?.code).toBe('HMI-W002');
  });

  it('biểu thức lỗi → HMI-E004 kèm label widget + trường', () => {
    const bad = { ...LAMP, on: 'MISSING_TAG' };
    const result = validateScreen(screen([bad]), CTX);
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]?.code).toBe('HMI-E004');
    expect(result.diagnostics[0]?.message).toContain("widget 'lamp1'.on");
  });

  it('visible kiểu string / numeric value kiểu bool → HMI-E004', () => {
    const badVisible = { ...LAMP, visible: 'NAME' };
    expect(validateScreen(screen([badVisible]), CTX).diagnostics[0]?.code).toBe('HMI-E004');
    const badValue = { id: 'n1', type: 'numeric', x: 0, y: 0, w: 100, h: 30, value: 'RUN_FB', mode: 'display', fontSize: 14, align: 'right' };
    expect(validateScreen(screen([badValue]), CTX).diagnostics[0]?.code).toBe('HMI-E004');
  });
});

describe('validateSymbol', () => {
  function motor(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      id: 'motor',
      title: 'Động cơ',
      category: 'drives',
      inputs: [
        { name: 'run', type: 'bool', default: false },
        { name: 'fault', type: 'bool', default: false },
      ],
      states: [
        { name: 'fault', when: 'fault' },
        { name: 'running', when: 'run' },
        { name: 'stopped', when: 'true' },
      ],
      svg: '<g><circle r="10"/></g>',
      ...overrides,
    };
  }

  it('symbol hợp lệ → ok', () => {
    const result = validateSymbol(motor());
    expect(result.ok).toBe(true);
    expect(result.symbol?.id).toBe('motor');
  });

  it('schema sai → HMI-E001; SVG có script → HMI-E005; when sai → HMI-E004', () => {
    expect(validateSymbol(motor({ states: [] })).diagnostics[0]?.code).toBe('HMI-E001');
    expect(validateSymbol(motor({ svg: '<g><script>alert(1)</script></g>' })).diagnostics[0]?.code).toBe('HMI-E005');
    const badWhen = motor();
    badWhen['states'] = [{ name: 'a', when: '@CR01.levelPct > 1' }];
    expect(validateSymbol(badWhen).diagnostics[0]?.code).toBe('HMI-E004');
  });

  it('data-show/data-fill-state tham chiếu trạng thái chưa khai báo → HMI-E001', () => {
    expect(validateSymbol(motor({ svg: '<g data-show="ghost"/>' })).diagnostics[0]?.code).toBe('HMI-E001');
    expect(validateSymbol(motor({ svg: '<circle data-fill-state=\'{"ghost":"token:run"}\'/>' })).diagnostics[0]?.code).toBe('HMI-E001');
  });

  it('data-level/data-rotate tham chiếu input chưa khai báo → HMI-E001; min ≥ max → HMI-E001', () => {
    expect(validateSymbol(motor({ svg: '<rect data-level="speed"/>' })).diagnostics[0]?.code).toBe('HMI-E001');
    expect(validateSymbol(motor({ svg: '<rect data-level="run" data-rotate="nope"/>' })).diagnostics[0]?.code).toBe('HMI-E001');
    expect(
      validateSymbol(motor({ svg: '<rect data-level-min="100" data-level-max="0"/>' })).diagnostics[0]?.code,
    ).toBe('HMI-E001');
  });
});
