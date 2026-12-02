// Test thư viện symbol chuẩn (M4 Phụ lục B, §11.5).
import { describe, expect, it } from 'vitest';
import { compileSymbolStates, resolveSymbolState } from './compile.js';
import { parseSvgFragment, sanitizeSymbolSvg, type SvgNode } from './sanitize.js';
import { parseHmiSymbol, type HmiSymbol } from './schemas.js';
import {
  STANDARD_SYMBOLS,
  mergedSymbols,
  resolveSymbol,
} from './symbols.js';
import { mustSymbol } from './test-helpers.js';

/** Ví dụ motor nguyên văn từ spec §11.5. */
const SPEC_MOTOR_EXAMPLE: HmiSymbol = {
  id: 'motor',
  title: 'Động cơ',
  category: 'drives',
  size: { w: 48, h: 48 },
  inputs: [
    { name: 'run', type: 'bool', default: false },
    { name: 'fault', type: 'bool', default: false },
    { name: 'ready', type: 'bool', default: true },
  ],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'running', when: 'run' },
    { name: 'stopped', when: 'true' },
  ],
  svg: '<g>'
    + '<circle cx="24" cy="24" r="18" fill="token:bg" stroke="token:border" stroke-width="2" data-fill-state=\'{"running":"token:run","fault":"token:fault","stopped":"token:stop"}\'/>'
    + '<path d="M19 17 L31 24 L19 31 Z" fill="token:fg" data-show="running"/>'
    + '<text x="24" y="29" text-anchor="middle" font-size="16" fill="token:fg" data-show="fault">!</text>'
    + '</g>',
};

describe('thư viện chuẩn Phụ lục B', () => {
  it('đủ 11 symbol, id đúng danh sách §11.2 (pipe là polyline, không phải symbol)', () => {
    expect(STANDARD_SYMBOLS.map((s) => s.id)).toEqual([
      'motor',
      'motor_vfd',
      'valve_onoff',
      'valve_ctrl',
      'conveyor',
      'silo',
      'fan',
      'pump',
      'tank',
      'instrument',
      'switch',
    ]);
  });

  it('mọi symbol qua schema + sanitizer + biên dịch states', () => {
    for (const symbol of STANDARD_SYMBOLS) {
      expect(parseHmiSymbol(symbol).ok, symbol.id).toBe(true);
      const sanitized = sanitizeSymbolSvg(symbol.svg);
      expect(sanitized.ok, symbol.id).toBe(true);
      const compiled = compileSymbolStates(symbol);
      expect(compiled.ok, symbol.id).toBe(true);
    }
  });

  it('mọi symbol có dấu hiệu phi-màu (data-show) — không bao giờ chỉ dựa vào màu (§11.5)', () => {
    for (const symbol of STANDARD_SYMBOLS) {
      expect(symbol.svg, symbol.id).toContain('data-show=');
    }
  });

  it('data-show/data-fill-state chỉ tham chiếu trạng thái đã khai báo; data-level/data-rotate chỉ tham chiếu input đã khai báo', () => {
    for (const symbol of STANDARD_SYMBOLS) {
      const stateNames = new Set(symbol.states.map((s) => s.name));
      const inputNames = new Set(symbol.inputs.map((i) => i.name));
      const parsed = parseSvgFragment(symbol.svg);
      expect(parsed.ok, symbol.id).toBe(true);
      if (!parsed.ok) continue;
      const walk = (nodes: readonly (SvgNode | string)[]): void => {
        for (const node of nodes) {
          if (typeof node === 'string') continue;
          for (const attr of node.attrs) {
            if (attr.name === 'data-show' || attr.name === 'data-blink-state') {
              for (const part of attr.value.split('|')) {
                expect(stateNames.has(part.trim()), `${symbol.id}: ${attr.name}='${part}' chưa khai báo`).toBe(true);
              }
            }
            if (attr.name === 'data-fill-state') {
              for (const key of Object.keys(JSON.parse(attr.value) as Record<string, unknown>)) {
                expect(stateNames.has(key), `${symbol.id}: data-fill-state key '${key}' chưa khai báo`).toBe(true);
              }
            }
            if (attr.name === 'data-level' || attr.name === 'data-rotate') {
              expect(inputNames.has(attr.value.trim()), `${symbol.id}: ${attr.name}='${attr.value}' chưa khai báo`).toBe(true);
            }
          }
          walk(node.children);
        }
      };
      walk(parsed.nodes);
    }
  });
});

describe('ví dụ motor spec §11.5 (nguyên văn)', () => {
  it('parse + sanitize + biên dịch + chọn trạng thái đúng', () => {
    expect(parseHmiSymbol(SPEC_MOTOR_EXAMPLE).ok).toBe(true);
    expect(sanitizeSymbolSvg(SPEC_MOTOR_EXAMPLE.svg).ok).toBe(true);
    const compiled = compileSymbolStates(SPEC_MOTOR_EXAMPLE);
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      expect(resolveSymbolState(compiled.states, { run: true, fault: true, ready: true })).toBe('fault');
      expect(resolveSymbolState(compiled.states, { run: true, fault: false, ready: true })).toBe('running');
      expect(resolveSymbolState(compiled.states, { run: false, fault: false, ready: false })).toBe('stopped');
    }
  });
});

describe('trạng thái từng symbol', () => {
  it('valve_onoff: fault > open > closed > moving', () => {
    const compiled = compileSymbolStates(mustSymbol('valve_onoff'));
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      expect(resolveSymbolState(compiled.states, { open: true, closed: false, fault: true })).toBe('fault');
      expect(resolveSymbolState(compiled.states, { open: true, closed: false, fault: false })).toBe('open');
      expect(resolveSymbolState(compiled.states, { open: false, closed: true, fault: false })).toBe('closed');
      expect(resolveSymbolState(compiled.states, { open: false, closed: false, fault: false })).toBe('moving');
    }
  });

  it('conveyor: zeroSpeed chỉ khi run và zeroSpeed cùng đúng', () => {
    const compiled = compileSymbolStates(mustSymbol('conveyor'));
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      expect(resolveSymbolState(compiled.states, { run: true, fault: false, zeroSpeed: true })).toBe('zeroSpeed');
      expect(resolveSymbolState(compiled.states, { run: false, fault: false, zeroSpeed: true })).toBe('stopped');
      expect(resolveSymbolState(compiled.states, { run: true, fault: false, zeroSpeed: false })).toBe('running');
    }
  });

  it('silo/tank: high > low > normal', () => {
    for (const id of ['silo', 'tank']) {
      const compiled = compileSymbolStates(mustSymbol(id));
      expect(compiled.ok, id).toBe(true);
      if (compiled.ok) {
        expect(resolveSymbolState(compiled.states, { level: 90, high: true, low: false })).toBe('high');
        expect(resolveSymbolState(compiled.states, { level: 5, high: false, low: true })).toBe('low');
        expect(resolveSymbolState(compiled.states, { level: 50, high: false, low: false })).toBe('normal');
      }
    }
  });

  it('switch: fault > active > inactive; instrument: alarm > normal', () => {
    const sw = compileSymbolStates(mustSymbol('switch'));
    expect(sw.ok).toBe(true);
    if (sw.ok) {
      expect(resolveSymbolState(sw.states, { active: true, fault: false })).toBe('active');
      expect(resolveSymbolState(sw.states, { active: false, fault: false })).toBe('inactive');
    }
    const inst = compileSymbolStates(mustSymbol('instrument'));
    expect(inst.ok).toBe(true);
    if (inst.ok) expect(resolveSymbolState(inst.states, { value: 42, alarm: true })).toBe('alarm');
  });
});

describe('resolveSymbol / mergedSymbols (§11.5)', () => {
  it('tìm symbol chuẩn; không có → undefined', () => {
    expect(resolveSymbol('motor')?.title).toBe('Động cơ');
    expect(resolveSymbol('nope')).toBeUndefined();
  });

  it('symbol dự án ghi đè chuẩn trùng id', () => {
    const custom: HmiSymbol = { ...mustSymbol('motor'), title: 'Motor nhà máy' };
    expect(resolveSymbol('motor', { motor: custom })?.title).toBe('Motor nhà máy');
    expect(mergedSymbols({ motor: custom })['motor']?.title).toBe('Motor nhà máy');
    expect(mergedSymbols()['pump']?.id).toBe('pump');
  });
});
