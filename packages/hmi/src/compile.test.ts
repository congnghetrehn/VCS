// Test biên dịch biểu thức HMI (M4 §11.3).
import { describe, expect, it } from 'vitest';
import {
  buildHmiResolverData,
  checkHmiExprContext,
  compileHmiExpr,
  compileScreenBindings,
  compileSymbolStates,
  createHmiResolver,
  hmiTagTypeOf,
  resolveSymbolState,
  type HmiTagInfo,
} from './compile.js';
import type { HmiScreen, HmiSymbol } from './schemas.js';

const TAGS: Record<string, HmiTagInfo> = {
  RUN_CMD: { type: 'bool', area: 'Q', writable: true },
  RUN_FB: { type: 'bool', area: 'I' },
  OVERLOAD_OK: { type: 'bool', area: 'I' },
  SPEED: { type: 'number', area: 'I', scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100 } },
  NAME: { type: 'string', area: 'I' },
};
const EQUIPMENT = { CR01: { runFb: 'RUN_FB', overloadOk: 'OVERLOAD_OK' } };
const resolver = createHmiResolver(TAGS, EQUIPMENT);

function motorSymbol(): HmiSymbol {
  return {
    id: 'motor',
    title: 'Động cơ',
    category: 'drives',
    size: { w: 48, h: 48 },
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
  };
}

describe('compileHmiExpr (§11.3)', () => {
  it('biểu thức tag + $EQ.role hợp lệ; refs chứa cả hai', () => {
    const result = compileHmiExpr('RUN_FB and $CR01.overloadOk', resolver);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.compiled.type).toBe('bool');
      expect(result.compiled.refs.map((r) => r.name)).toEqual(['RUN_FB', '$CR01.overloadOk']);
      expect(result.compiled.evaluate({ nowMs: 0, values: [true, true] })).toBe(true);
    }
  });

  it('eng() dùng scaling của tag', () => {
    const result = compileHmiExpr('eng(SPEED)', resolver);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.compiled.type).toBe('number');
      expect(result.compiled.evaluate({ nowMs: 0, values: [13824] })).toBeCloseTo(50);
    }
  });

  it('tag không tồn tại / role chưa gán / thiết bị không tồn tại → HMI-E004 (không phải TS-*)', () => {
    for (const source of ['MISSING_TAG', '$CR01.noSuchRole', '$NOPE.runFb', 'RUN_FB and MISSING']) {
      const result = compileHmiExpr(source, resolver);
      expect(result.ok, source).toBe(false);
      if (!result.ok) {
        // 'RUN_FB and MISSING' cho 2 diagnostic (tag thiếu + lỗi kiểu kéo
        // theo) — hợp đồng là MỌI diagnostic đều là HMI-E004, không phải TS-*.
        expect(result.diagnostics.length).toBeGreaterThanOrEqual(1);
        for (const d of result.diagnostics) expect(d.code).toBe('HMI-E004');
      }
    }
  });

  it('@EQ.obs bị cấm → HMI-E004', () => {
    const result = compileHmiExpr('@CR01.levelPct > 50', resolver);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics[0]?.message).toContain('@CR01.levelPct');
  });

  it.each(['prev', 'rose', 'fell', 'changed', 'since'])("hàm lịch sử '%s' bị cấm → HMI-E004", (fn) => {
    const result = compileHmiExpr(`${fn}(RUN_FB)`, resolver);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.code).toBe('HMI-E004');
      expect(result.diagnostics[0]?.message).toContain(fn);
    }
  });

  it('lỗi cú pháp → HMI-E004 giữ vị trí; label được tiền tố vào message', () => {
    const result = compileHmiExpr('RUN_FB and', resolver, { label: "widget 'w1'.visible" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.code).toBe('HMI-E004');
      expect(result.diagnostics[0]?.message).toContain("widget 'w1'.visible");
    }
  });

  it('P4.8 (F1): lỗi kiểu TS-E005 → HMI-E004 GIỮ hint gốc của @vcs/expr', () => {
    // '-NAME': toán tử '-' cần số, NAME là string → TS-E005 kèm hint
    // "Dùng '-' cho biểu thức số, hoặc bỏ dấu trừ." — hint phải còn sau
    // khi map sang HMI-E004 (trước P4.8 bị thay bằng hint cố định §11.3).
    const result = compileHmiExpr('-NAME', resolver);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.code).toBe('HMI-E004');
      expect(result.diagnostics[0]?.hint).toContain("Dùng '-' cho biểu thức số, hoặc bỏ dấu trừ.");
      expect(result.diagnostics[0]?.hint).toContain('§11.3');
    }
  });

  it('hàm cho phép: abs/min/max/round chạy đúng (round chỉ 1 đối số)', () => {
    const result = compileHmiExpr('round(abs(SPEED - 10.6))', resolver);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.compiled.evaluate({ nowMs: 0, values: [5] })).toBe(6);
  });
});

describe('checkHmiExprContext', () => {
  it('ngữ cảnh bool chấp nhận bool + number, từ chối string', () => {
    const boolExpr = compileHmiExpr('RUN_FB', resolver);
    const numExpr = compileHmiExpr('SPEED', resolver);
    const strExpr = compileHmiExpr('NAME', resolver);
    expect(boolExpr.ok && checkHmiExprContext(boolExpr.compiled, 'bool', 'on', 'RUN_FB')).toBeUndefined();
    expect(numExpr.ok && checkHmiExprContext(numExpr.compiled, 'bool', 'on', 'SPEED')).toBeUndefined();
    expect(strExpr.ok && checkHmiExprContext(strExpr.compiled, 'bool', 'on', 'NAME')?.code).toBe('HMI-E004');
  });

  it('ngữ cảnh number từ chối bool; ngữ cảnh any chấp nhận mọi kiểu', () => {
    const boolExpr = compileHmiExpr('RUN_FB', resolver);
    const strExpr = compileHmiExpr('NAME', resolver);
    expect(boolExpr.ok && checkHmiExprContext(boolExpr.compiled, 'number', 'value', 'RUN_FB')?.code).toBe('HMI-E004');
    expect(strExpr.ok && checkHmiExprContext(strExpr.compiled, 'any', 'textExpr', 'NAME')).toBeUndefined();
  });
});

describe('buildHmiResolverData', () => {
  it('roles gộp thành "EQ.role" → tag; area mặc định I; scaling giữ nguyên', () => {
    const data = buildHmiResolverData(TAGS, EQUIPMENT);
    expect(data.roles).toEqual({ 'CR01.runFb': 'RUN_FB', 'CR01.overloadOk': 'OVERLOAD_OK' });
    expect(data.obs).toEqual({});
    expect(data.tags['NAME']?.area).toBe('I');
    expect(data.tags['SPEED']?.scaling?.engMax).toBe(100);
  });
});

describe('hmiTagTypeOf (P4.8)', () => {
  it('Bool → bool, String → string, còn lại (Int/Real/Time/…) → number', () => {
    expect(hmiTagTypeOf('Bool')).toBe('bool');
    expect(hmiTagTypeOf('String')).toBe('string');
    for (const t of ['Int', 'DInt', 'Real', 'LReal', 'Time', 'Byte', 'Word', 'UInt'] as const) {
      expect(hmiTagTypeOf(t)).toBe('number');
    }
  });
});

describe('compileSymbolStates + resolveSymbolState (§11.5)', () => {
  it('motor: fault > running > stopped, ưu tiên trên→dưới', () => {
    const compiled = compileSymbolStates(motorSymbol());
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      expect(resolveSymbolState(compiled.states, { run: true, fault: true })).toBe('fault');
      expect(resolveSymbolState(compiled.states, { run: true, fault: false })).toBe('running');
      expect(resolveSymbolState(compiled.states, { run: false, fault: false })).toBe('stopped');
    }
  });

  it('không trạng thái nào khớp → rơi về trạng thái cuối; chia 0 cho 0 (không ném, expr trả 0) nên không khớp', () => {
    const symbol = motorSymbol();
    symbol.inputs = [...symbol.inputs, { name: 'speed', type: 'number', default: 0 }];
    symbol.states = [
      { name: 'a', when: '1 / speed > 0' },
      { name: 'b', when: 'false' },
      { name: 'c', when: 'false' },
    ];
    const compiled = compileSymbolStates(symbol);
    expect(compiled.ok).toBe(true);
    if (compiled.ok) expect(resolveSymbolState(compiled.states, { run: true, fault: false, speed: 0 })).toBe('c');
  });

  it('input thiếu trong inputValues → giá trị 0 theo kiểu, không ném', () => {
    const compiled = compileSymbolStates(motorSymbol());
    expect(compiled.ok).toBe(true);
    if (compiled.ok) expect(resolveSymbolState(compiled.states, {})).toBe('stopped');
  });

  it('when dùng @obs hoặc hàm lịch sử → HMI-E004', () => {
    const symbol = motorSymbol();
    symbol.states = [{ name: 'bad', when: '@CR01.levelPct > 1' }];
    const compiled = compileSymbolStates(symbol);
    expect(compiled.ok).toBe(false);
    if (!compiled.ok) expect(compiled.diagnostics[0]?.code).toBe('HMI-E004');
  });

  it('when sai kiểu (string) → HMI-E004', () => {
    const symbol = motorSymbol();
    symbol.inputs = [{ name: 'label', type: 'string', default: '' }];
    symbol.states = [{ name: 'a', when: 'label' }];
    const compiled = compileSymbolStates(symbol);
    expect(compiled.ok).toBe(false);
  });
});

describe('compileScreenBindings (§11.3)', () => {
  function screen(): HmiScreen {
    return {
      schemaVersion: 1,
      id: 'main',
      title: 'Chính',
      size: { w: 1280, h: 720 },
      widgets: [
        { id: 'lamp1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' },
        { id: 'num1', type: 'numeric', x: 50, y: 0, w: 100, h: 30, value: 'SPEED', decimals: 2, mode: 'display', fontSize: 14, align: 'right' },
        { id: 'm1', type: 'symbol', x: 200, y: 0, w: 48, h: 48, symbol: 'motor', equipment: 'CR01', inputs: { run: '$CR01.runFb', fault: 'not $CR01.overloadOk' } },
        { id: 'btn1', type: 'button', x: 300, y: 0, w: 80, h: 30, mode: 'momentary', tag: 'RUN_CMD' },
        { id: 'g1', type: 'group', x: 0, y: 100, w: 200, h: 100, children: [
          { id: 'lamp2', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'square' },
        ] },
      ],
    };
  }

  it('biên dịch đủ widget (kể cả trong group); refs hợp theo tên hiển thị', () => {
    const result = compileScreenBindings(screen(), resolver, { motor: motorSymbol() });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.compiled.widgets).toHaveLength(6);
      expect(result.compiled.widgets.map((w) => w.widgetId)).toEqual(['lamp1', 'num1', 'm1', 'btn1', 'g1', 'lamp2']);
      expect(result.compiled.widgets.find((w) => w.widgetId === 'lamp2')?.path).toBe('widgets[4].children[0]');
      const names = result.compiled.refs.map((r) => r.name).sort();
      expect(names).toEqual(['$CR01.overloadOk', '$CR01.runFb', 'RUN_CMD', 'RUN_FB', 'SPEED']);
      // RUN_FB dùng ở lamp1 + lamp2 nhưng chỉ subscribe một lần.
      expect(result.compiled.refs.filter((r) => r.name === 'RUN_FB')).toHaveLength(1);
    }
  });

  it('thu thập MỌI lỗi thay vì dừng ở lỗi đầu; label chứa widget id + trường', () => {
    const bad = screen();
    const lamp = bad.widgets[0];
    if (lamp?.type === 'lamp') lamp.on = 'MISSING_TAG';
    const num = bad.widgets[1];
    if (num?.type === 'numeric') num.value = 'RUN_FB';
    const result = compileScreenBindings(bad, resolver, { motor: motorSymbol() });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics).toHaveLength(2);
      expect(result.diagnostics[0]?.message).toContain("widget 'lamp1'.on");
      expect(result.diagnostics[1]?.message).toContain("widget 'num1'.value");
    }
  });

  it('symbol không tồn tại → HMI-E003; input không tồn tại → HMI-E004', () => {
    const bad = screen();
    const sym = bad.widgets[2];
    if (sym?.type === 'symbol') {
      sym.symbol = 'nope';
    }
    const result = compileScreenBindings(bad, resolver, { motor: motorSymbol() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics[0]?.code).toBe('HMI-E003');

    const bad2 = screen();
    const sym2 = bad2.widgets[2];
    if (sym2?.type === 'symbol') sym2.inputs = { nope: 'RUN_FB' };
    const result2 = compileScreenBindings(bad2, resolver, { motor: motorSymbol() });
    expect(result2.ok).toBe(false);
    if (!result2.ok) expect(result2.diagnostics[0]?.code).toBe('HMI-E004');
  });
});
