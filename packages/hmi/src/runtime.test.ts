// Test runtime HMI thuần (M4 §11.3–§11.6, P4.8).
import { describe, expect, it } from 'vitest';
import type { TagValue } from '@vcs/schemas';
import {
  applySymbolDynamics,
  buildRuntimeModel,
  defaultTagValue,
  evaluateScreen,
  parseSymbolSvgNodes,
  rotateAngleDeg,
  tokenColorVar,
  type RuntimeModel,
} from './runtime.js';
import { createHmiResolver, type HmiTagInfo } from './compile.js';
import { STANDARD_SYMBOL_MAP } from './symbols.js';
import type { HmiScreen, HmiWidget } from './schemas.js';

const TAGS: Record<string, HmiTagInfo> = {
  RUN_FB: { type: 'bool', area: 'I' },
  OVERLOAD_OK: { type: 'bool', area: 'I' },
  SPEED: { type: 'number', area: 'I' },
  LEVEL: { type: 'number', area: 'I' },
  NAME: { type: 'string', area: 'I' },
};
const EQUIPMENT = { M01: { runFb: 'RUN_FB', overloadOk: 'OVERLOAD_OK' } };
const resolver = createHmiResolver(TAGS, EQUIPMENT);

function screen(widgets: HmiWidget[]): HmiScreen {
  return { schemaVersion: 1, id: 'main', title: 'Chính', size: { w: 1280, h: 720 }, widgets };
}

function mustModel(s: HmiScreen): RuntimeModel {
  const built = buildRuntimeModel(s, resolver, STANDARD_SYMBOL_MAP, EQUIPMENT);
  expect(built.ok, JSON.stringify(!built.ok ? built.diagnostics : [])).toBe(true);
  if (!built.ok) throw new Error('fixture màn hình lỗi');
  return built.model;
}

function valuesOf(pairs: Readonly<Record<string, TagValue>>): {
  byName: Readonly<Record<string, TagValue>>;
  present: ReadonlySet<string>;
} {
  return { byName: pairs, present: new Set(Object.keys(pairs)) };
}

describe('buildRuntimeModel', () => {
  it('màn hình hợp lệ → model có refs hợp (tên hiển thị); tagNames là tên tag thật', () => {
    const model = mustModel(
      screen([{ id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' }]),
    );
    expect(model.compiled.refs.map((r) => r.name)).toEqual(['RUN_FB']);
    expect(model.tagNames).toEqual(['RUN_FB']);
  });

  it('$EQ.role giải thành tên tag thật trong tagNames (subscribe đúng tag)', () => {
    const model = mustModel(
      screen([{ id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'M01', inputs: {} }]),
    );
    // run ← $M01.runFb → RUN_FB; fault ← not $M01.overloadOk → OVERLOAD_OK.
    expect(model.tagNames).toEqual(['RUN_FB', 'OVERLOAD_OK']);
    expect(model.tagNames).not.toContain('$M01.runFb');
  });

  it('biểu thức lỗi → HMI-E004, không model', () => {
    const built = buildRuntimeModel(
      screen([{ id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'MISSING', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' }]),
      resolver,
      STANDARD_SYMBOL_MAP,
    );
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.diagnostics[0]?.code).toBe('HMI-E004');
  });

  it('symbol không tồn tại → HMI-E003', () => {
    const built = buildRuntimeModel(
      screen([{ id: 's1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'nope', inputs: {} }]),
      resolver,
      STANDARD_SYMBOL_MAP,
    );
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.diagnostics[0]?.code).toBe('HMI-E003');
  });
});

describe('evaluateScreen', () => {
  it('lamp on/off theo tag; text textExpr; numeric value', () => {
    const model = mustModel(
      screen([
        { id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' },
        { id: 't1', type: 'text', x: 0, y: 50, w: 100, h: 20, text: 'Tên', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg', textExpr: 'NAME' },
        { id: 'n1', type: 'numeric', x: 0, y: 80, w: 100, h: 20, value: 'SPEED', decimals: 1, mode: 'display', fontSize: 14, align: 'left' },
      ]),
    );
    const { byName, present } = valuesOf({ RUN_FB: true, NAME: 'M01', SPEED: 42.5 });
    const states = evaluateScreen(model, byName, present, 0).widgets;
    const byId = new Map(states.map((s) => [s.widgetId, s]));
    expect(byId.get('l1')?.values['on']).toBe(true);
    expect(byId.get('t1')?.values['textExpr']).toBe('M01');
    expect(byId.get('n1')?.values['value']).toBe(42.5);
    expect(states.every((s) => !s.unknown)).toBe(true);
  });

  it('rect fillRules: quy tắc đầu tiên khớp thắng; không khớp → fill gốc (không có field)', () => {
    const model = mustModel(
      screen([
        {
          id: 'r1', type: 'rect', x: 0, y: 0, w: 100, h: 50, fill: 'token:bg', stroke: 'token:border', strokeWidth: 1,
          fillRules: [{ when: 'RUN_FB', fill: 'token:run' }, { when: 'true', fill: 'token:warn' }],
        },
      ]),
    );
    const on = evaluateScreen(model, { RUN_FB: true }, new Set(['RUN_FB']), 0).widgets[0];
    expect(on?.values['fillRules[0].when']).toBe(true);
    const off = evaluateScreen(model, { RUN_FB: false }, new Set(['RUN_FB']), 0).widgets[0];
    expect(off?.values['fillRules[0].when']).toBe(false);
    expect(off?.values['fillRules[1].when']).toBe(true);
  });

  it('bar value + visible=false ẩn widget', () => {
    const model = mustModel(
      screen([
        { id: 'b1', type: 'bar', x: 0, y: 0, w: 20, h: 100, value: 'LEVEL', min: 0, max: 100, orientation: 'vertical', showValue: true },
        { id: 't1', type: 'text', x: 0, y: 0, w: 50, h: 20, text: 'Ẩn', fontSize: 12, align: 'left', fontWeight: 'normal', fill: 'token:fg', visible: 'RUN_FB' },
      ]),
    );
    const states = evaluateScreen(model, { LEVEL: 70, RUN_FB: false }, new Set(['LEVEL', 'RUN_FB']), 0).widgets;
    expect(states.find((s) => s.widgetId === 'b1')?.values['value']).toBe(70);
    expect(states.find((s) => s.widgetId === 't1')?.visible).toBe(false);
  });

  it('tag chưa có giá trị → unknown + giá trị mặc định theo kiểu', () => {
    const model = mustModel(
      screen([{ id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' }]),
    );
    const states = evaluateScreen(model, {}, new Set(), 0).widgets;
    expect(states[0]?.unknown).toBe(true);
    expect(states[0]?.values['on']).toBe(false);
  });

  it('symbol motor: fault > running > stopped; inputs mặc định khi thiếu', () => {
    const model = mustModel(
      screen([
        { id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'M01', inputs: {} },
      ]),
    );
    const run = evaluateScreen(model, { RUN_FB: true, OVERLOAD_OK: true }, new Set(['RUN_FB', 'OVERLOAD_OK']), 0).widgets[0];
    expect(run?.symbolState).toBe('running');
    expect(run?.symbolInputs).toMatchObject({ run: true, fault: false, ready: true });
    const fault = evaluateScreen(model, { RUN_FB: true, OVERLOAD_OK: false }, new Set(['RUN_FB', 'OVERLOAD_OK']), 0).widgets[0];
    expect(fault?.symbolState).toBe('fault');
    const stopped = evaluateScreen(model, { RUN_FB: false, OVERLOAD_OK: true }, new Set(['RUN_FB', 'OVERLOAD_OK']), 0).widgets[0];
    expect(stopped?.symbolState).toBe('stopped');
  });

  it('symbol inputs tường minh thắng autobind', () => {
    const model = mustModel(
      screen([
        { id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'M01', inputs: { run: 'SPEED > 10' } },
      ]),
    );
    const state = evaluateScreen(model, { SPEED: 50, OVERLOAD_OK: true }, new Set(['SPEED', 'OVERLOAD_OK']), 0).widgets[0];
    expect(state?.symbolState).toBe('running');
    expect(state?.symbolInputs?.['run']).toBe(true);
  });

  it('widget trong group vẫn được đánh giá', () => {
    const model = mustModel(
      screen([
        {
          id: 'g1', type: 'group', x: 10, y: 10, w: 200, h: 100,
          children: [{ id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' }],
        },
      ]),
    );
    const states = evaluateScreen(model, { RUN_FB: true }, new Set(['RUN_FB']), 0).widgets;
    expect(states.map((s) => s.widgetId)).toEqual(['g1', 'l1']);
    expect(states[1]?.values['on']).toBe(true);
  });
});

describe('tokenColorVar / defaultTagValue', () => {
  it('token → var(--hmi-*); hex giữ nguyên', () => {
    expect(tokenColorVar('token:run')).toBe('var(--hmi-run)');
    expect(tokenColorVar('token:bg')).toBe('var(--hmi-bg)');
    expect(tokenColorVar('#a1b2c3')).toBe('#a1b2c3');
  });

  it('mặc định theo kiểu', () => {
    expect(defaultTagValue('bool')).toBe(false);
    expect(defaultTagValue('number')).toBe(0);
    expect(defaultTagValue('string')).toBe('');
  });
});

describe('applySymbolDynamics', () => {
  const motorSvg = STANDARD_SYMBOL_MAP['motor']?.svg ?? '';
  const fanSvg = STANDARD_SYMBOL_MAP['fan']?.svg ?? '';

  function nodes(svg: string): ReturnType<typeof parseSymbolSvgNodes> {
    return parseSymbolSvgNodes(svg);
  }

  it('motor: running hiện mũi tên + fill token:run; fault hiện "!" + fill token:fault', () => {
    const base = nodes(motorSvg);
    expect(base).toBeDefined();
    const running = applySymbolDynamics(base ?? [], { state: 'running', inputs: {}, nowMs: 0, centerX: 24, centerY: 24 });
    const runningText = JSON.stringify(running);
    expect(runningText).toContain('token:run');
    expect(runningText).not.toContain('"!"');
    const fault = applySymbolDynamics(base ?? [], { state: 'fault', inputs: {}, nowMs: 0, centerX: 24, centerY: 24 });
    expect(JSON.stringify(fault)).toContain('token:fault');
    expect(JSON.stringify(fault)).toContain('"!"');
  });

  it('data-show: trạng thái không liệt kê → bỏ node', () => {
    const base = nodes(motorSvg) ?? [];
    const stopped = applySymbolDynamics(base, { state: 'stopped', inputs: {}, nowMs: 0, centerX: 24, centerY: 24 });
    // Mũi tên (data-show="running") và "!" (data-show="fault") đều biến mất.
    expect(JSON.stringify(stopped)).not.toContain('M19 17');
    expect(JSON.stringify(stopped)).not.toContain('"!"');
  });

  it('data-level: rect co chiều cao từ đáy, kẹp [min,max]', () => {
    const vfdSvg = STANDARD_SYMBOL_MAP['motor_vfd']?.svg ?? '';
    const base = nodes(vfdSvg) ?? [];
    const count = (hay: string, needle: string): number => hay.split(needle).length - 1;
    const half = applySymbolDynamics(base, { state: 'running', inputs: { speed: 50 }, nowMs: 0, centerX: 24, centerY: 24 });
    const text = JSON.stringify(half);
    // Rect mức: y=6 h=20 → ở 50% còn y=16 height=10 (rect nền vẫn y=6 h=20).
    expect(count(text, '"name":"y","value":"16"')).toBe(1);
    expect(count(text, '"name":"height","value":"10"')).toBe(1);
    const over = applySymbolDynamics(base, { state: 'running', inputs: { speed: 150 }, nowMs: 0, centerX: 24, centerY: 24 });
    expect(count(JSON.stringify(over), '"name":"height","value":"10"')).toBe(0);
    const under = applySymbolDynamics(base, { state: 'running', inputs: { speed: -10 }, nowMs: 0, centerX: 24, centerY: 24 });
    expect(count(JSON.stringify(under), '"name":"height","value":"0"')).toBe(1);
  });

  it('rotateAngleDeg: input 100 → 1 vòng/s; input 0 → 0; âm quay ngược', () => {
    expect(rotateAngleDeg(100, 250)).toBeCloseTo(90);
    expect(rotateAngleDeg(100, 1000)).toBeCloseTo(0);
    expect(rotateAngleDeg(0, 500)).toBe(0);
    expect(rotateAngleDeg(-100, 250)).toBeCloseTo(270);
  });

  it('data-rotate: fan quay theo nowMs × speed; speed 0 → không transform', () => {
    const base = nodes(fanSvg) ?? [];
    const spinning = applySymbolDynamics(base, { state: 'running', inputs: { speed: 100 }, nowMs: 250, centerX: 24, centerY: 24 });
    expect(JSON.stringify(spinning)).toContain('rotate(90 24 24)');
    const still = applySymbolDynamics(base, { state: 'stopped', inputs: { speed: 0 }, nowMs: 250, centerX: 24, centerY: 24 });
    expect(JSON.stringify(still)).not.toContain('rotate(90');
  });

  it('không sửa cây gốc', () => {
    const base = nodes(motorSvg) ?? [];
    const before = JSON.stringify(base);
    applySymbolDynamics(base, { state: 'fault', inputs: {}, nowMs: 0, centerX: 24, centerY: 24 });
    expect(JSON.stringify(base)).toBe(before);
  });

  it('SVG hỏng → parseSymbolSvgNodes trả undefined', () => {
    expect(parseSymbolSvgNodes('<g><unclosed')).toBeUndefined();
  });
});
