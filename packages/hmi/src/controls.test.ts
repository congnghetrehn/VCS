// Test điều khiển HMI thuần (M4 §11.6, P4.8).
import { describe, expect, it } from 'vitest';
import {
  formatNumericValue,
  resolveButtonPress,
  resolveButtonRelease,
  resolveNumericInput,
} from './controls.js';
import type { HmiButtonWidget, HmiNumericWidget } from './schemas.js';

function button(overrides: Partial<HmiButtonWidget>): HmiButtonWidget {
  return { id: 'b1', type: 'button', x: 0, y: 0, w: 100, h: 40, mode: 'momentary', ...overrides };
}

function numeric(overrides: Partial<HmiNumericWidget>): HmiNumericWidget {
  return {
    id: 'n1', type: 'numeric', x: 0, y: 0, w: 100, h: 30,
    value: 'SPEED', decimals: 1, mode: 'input', fontSize: 14, align: 'left', ...overrides,
  };
}

describe('resolveButtonPress', () => {
  it('momentary: nhấn ghi true kèm cờ momentary', () => {
    expect(resolveButtonPress(button({ tag: 'START_PB' }), undefined)).toEqual({
      kind: 'write',
      writes: [{ tag: 'START_PB', value: true, momentary: true }],
    });
  });

  it('momentary thiếu tag → none (không ghi bừa)', () => {
    expect(resolveButtonPress(button({}), undefined).kind).toBe('none');
  });

  it('toggle: đảo giá trị hiện tại (bool/số); chưa có giá trị/chuỗi → none', () => {
    expect(resolveButtonPress(button({ mode: 'toggle', tag: 'RUN' }), true)).toEqual({
      kind: 'write',
      writes: [{ tag: 'RUN', value: false }],
    });
    expect(resolveButtonPress(button({ mode: 'toggle', tag: 'RUN' }), false)).toEqual({
      kind: 'write',
      writes: [{ tag: 'RUN', value: true }],
    });
    expect(resolveButtonPress(button({ mode: 'toggle', tag: 'LVL' }), 0)).toEqual({
      kind: 'write',
      writes: [{ tag: 'LVL', value: 1 }],
    });
    expect(resolveButtonPress(button({ mode: 'toggle', tag: 'LVL' }), 5)).toEqual({
      kind: 'write',
      writes: [{ tag: 'LVL', value: 0 }],
    });
    expect(resolveButtonPress(button({ mode: 'toggle', tag: 'RUN' }), undefined).kind).toBe('none');
    expect(resolveButtonPress(button({ mode: 'toggle', tag: 'NAME' }), 'x').kind).toBe('none');
  });

  it('set ghi value (mặc định true); reset ghi false', () => {
    expect(resolveButtonPress(button({ mode: 'set', tag: 'CMD', value: 3 }), undefined)).toEqual({
      kind: 'write',
      writes: [{ tag: 'CMD', value: 3 }],
    });
    expect(resolveButtonPress(button({ mode: 'set', tag: 'CMD' }), undefined)).toEqual({
      kind: 'write',
      writes: [{ tag: 'CMD', value: true }],
    });
    expect(resolveButtonPress(button({ mode: 'reset', tag: 'CMD' }), undefined)).toEqual({
      kind: 'write',
      writes: [{ tag: 'CMD', value: false }],
    });
  });

  it('pulse: ghi true + pulseMs (thiếu → mặc định 500 ms)', () => {
    expect(resolveButtonPress(button({ mode: 'pulse', tag: 'JOG', pulseMs: 250 }), undefined)).toEqual({
      kind: 'write',
      writes: [{ tag: 'JOG', value: true, pulseMs: 250 }],
    });
    expect(resolveButtonPress(button({ mode: 'pulse', tag: 'JOG' }), undefined)).toEqual({
      kind: 'write',
      writes: [{ tag: 'JOG', value: true, pulseMs: 500 }],
    });
  });

  it('navigate: chuyển màn hình; thiếu target → none', () => {
    expect(resolveButtonPress(button({ mode: 'navigate', target: 'overview' }), undefined)).toEqual({
      kind: 'navigate',
      target: 'overview',
    });
    expect(resolveButtonPress(button({ mode: 'navigate' }), undefined).kind).toBe('none');
  });
});

describe('resolveButtonRelease', () => {
  it('momentary: nhả ghi false kèm cờ momentary', () => {
    expect(resolveButtonRelease(button({ tag: 'START_PB' }))).toEqual({
      kind: 'write',
      writes: [{ tag: 'START_PB', value: false, momentary: true }],
    });
  });

  it('mode khác không có nhả', () => {
    expect(resolveButtonRelease(button({ mode: 'toggle', tag: 'RUN' })).kind).toBe('none');
    expect(resolveButtonRelease(button({ mode: 'pulse', tag: 'JOG' })).kind).toBe('none');
  });
});

describe('resolveNumericInput', () => {
  it('số hợp lệ trong [min,max] → ok', () => {
    expect(resolveNumericInput(numeric({ tag: 'SPEED', min: 0, max: 100 }), 'number', '42.5')).toEqual({ ok: true, value: 42.5 });
  });

  it('không phải số / rỗng → lỗi', () => {
    expect(resolveNumericInput(numeric({ tag: 'SPEED' }), 'number', 'abc').ok).toBe(false);
    expect(resolveNumericInput(numeric({ tag: 'SPEED' }), 'number', '  ').ok).toBe(false);
  });

  it('ngoài [min,max] → lỗi nêu rõ biên', () => {
    const low = resolveNumericInput(numeric({ tag: 'SPEED', min: 0, max: 100 }), 'number', '-1');
    expect(low.ok).toBe(false);
    if (!low.ok) expect(low.reason).toContain('min 0');
    const high = resolveNumericInput(numeric({ tag: 'SPEED', min: 0, max: 100 }), 'number', '101');
    expect(high.ok).toBe(false);
    if (!high.ok) expect(high.reason).toContain('max 100');
  });

  it('tag không phải số / không tồn tại / mode display → lỗi', () => {
    expect(resolveNumericInput(numeric({ tag: 'NAME' }), 'string', '1').ok).toBe(false);
    expect(resolveNumericInput(numeric({ tag: 'NOPE' }), undefined, '1').ok).toBe(false);
    expect(resolveNumericInput(numeric({ tag: 'SPEED', mode: 'display' }), 'number', '1').ok).toBe(false);
    expect(resolveNumericInput(numeric({}), 'number', '1').ok).toBe(false);
  });
});

describe('formatNumericValue', () => {
  it('làm tròn decimals + đơn vị; không phải số → "?"', () => {
    expect(formatNumericValue(3.14159, 2)).toBe('3.14');
    expect(formatNumericValue(3.14159, 0, 'bar')).toBe('3 bar');
    expect(formatNumericValue('x', 2)).toBe('?');
    expect(formatNumericValue(Number.NaN, 2)).toBe('?');
  });
});
