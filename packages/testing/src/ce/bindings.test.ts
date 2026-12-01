// Test resolver bindings C&E (M3 §8, P3.6).
// 36 test: stimulus 18 + observe 9 + precondition 6 + schema 2 + load 1.
// Mọi kỳ vọng tính tay từ bảng §8.2 + plan docs/STATE.md/P3.6 (Bảng 1).

import { describe, expect, it } from 'vitest';

import {
  bindingsSchema,
  type Bindings,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';

import { loadTestFile } from '../dsl/load.js';
import type { Cause, CeCondition, Cell, CeMatrix } from './model.js';
import {
  loadBindings,
  resolveCauseStimulus,
  resolveEffectObserve,
  resolvePreconditions,
  type ResolverContext,
} from './bindings.js';

function tag(
  name: string,
  opts: {
    type?: 'Bool' | 'Int';
    area?: 'I' | 'Q';
    equipment?: string;
    role?: string;
    kind?: 'DI' | 'AI';
    polarity?: 'NO' | 'NC';
    scaling?: { rawMin: number; rawMax: number; engMin: number; engMax: number; unit?: string };
  } = {},
): TagDef {
  return {
    name,
    type: opts.type ?? 'Bool',
    area: opts.area ?? 'I',
    address: '%I0.0',
    controller: 'PLC1',
    ...(opts.equipment !== undefined ? { equipment: opts.equipment } : {}),
    ...(opts.role !== undefined ? { role: opts.role } : {}),
    signal: {
      kind: opts.kind ?? 'DI',
      ...(opts.polarity !== undefined ? { polarity: opts.polarity } : {}),
      ...(opts.scaling !== undefined ? { scaling: opts.scaling } : {}),
    },
  };
}

function eq(
  id: string,
  model: string,
  opts: { signals?: Record<string, string>; params?: Record<string, unknown> } = {},
): EquipmentInstance {
  return {
    id,
    model,
    controller: 'PLC1',
    ...(opts.signals !== undefined ? { signals: opts.signals } : {}),
    ...(opts.params !== undefined ? { params: opts.params } : {}),
  };
}

function cause(
  id: string,
  tagName: string | undefined,
  condition: CeCondition,
  opts: { equipmentId?: string; role?: string } = {},
): Cause {
  return {
    id,
    ...(tagName !== undefined ? { tag: tagName } : {}),
    ...(opts.equipmentId !== undefined ? { equipmentId: opts.equipmentId } : {}),
    ...(opts.role !== undefined ? { role: opts.role } : {}),
    description: id,
    condition,
    confidence: 1,
    reasons: [],
  };
}

function cell(causeId: string, effectId: string, action: Cell['action']): Cell {
  return { cause: causeId, effect: effectId, action, symbol: '●', src: { file: 't', line: 1, col: 1 } };
}

/** Project tổng hợp nhỏ cho test resolver (đủ các model trong bảng §8.2). */
function baseCtx(bindings?: Bindings): ResolverContext {
  return {
    tags: [
      tag('PS01', { equipment: 'PS01', role: 'di' }),
      tag('CT01', {
        type: 'Int',
        equipment: 'CT01',
        role: 'raw',
        kind: 'AI',
        scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: 'A' },
      }),
      tag('TT01', {
        type: 'Int',
        equipment: 'TT01',
        role: 'raw',
        kind: 'AI',
        scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 150, unit: '°C' },
      }),
      tag('OP01', { equipment: 'OP01', role: 'runFb' }),
      tag('BC01', { equipment: 'BC01', role: 'zeroSpeed' }),
      tag('BC03', { equipment: 'BC03', role: 'pullCord' }),
      tag('ESTOP_OK', {}),
      tag('ESTOP_NC', { polarity: 'NC' }),
      tag('ESTOP_NO', { polarity: 'NO' }),
    ],
    equipment: [
      eq('PS01', 'switch_di', { signals: { di: 'PS01' } }),
      eq('CT01', 'analog_sensor', { signals: { raw: 'CT01' } }),
      eq('TT01', 'analog_sensor', { signals: { raw: 'TT01' } }),
      eq('SL01', 'silo_bin', { params: { capacityT: 100, highPct: 90, lowPct: 10 } }),
      eq('M01', 'motor_dol'),
      eq('OP01', 'motor_dol'),
      eq('V01', 'motor_vfd'),
      eq('BC01', 'conveyor_simple', { signals: { zeroSpeed: 'BC01' } }),
      eq('BC03', 'conveyor_simple', { signals: { pullCord: 'BC03' } }),
      eq('VL01', 'valve_onoff'),
      eq('VC01', 'valve_ctrl'),
    ],
    ...(bindings !== undefined ? { bindings } : {}),
  };
}

function bindingsWith(patch: unknown): Bindings {
  return bindingsSchema.parse(patch);
}

describe('resolver: cause → stimulus (M3 §8.2)', () => {
  it('switch_di + low → source active:true, confidence 1.0', () => {
    const s = resolveCauseStimulus(cause('CE-001', 'PS01', { kind: 'state', state: 'low' }), baseCtx());
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ source: { equipment: 'PS01', value: true } }],
      confidence: 1,
      reasons: ["switch_di + condition 'low' → source active"],
    });
  });

  it('analog >v → threshold + margin (CT01: 110 + 4 = 114)', () => {
    const s = resolveCauseStimulus(
      cause('CE-002', 'CT01', { kind: 'analog', op: '>', value: 110, unit: '%' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ source: { equipment: 'CT01', value: 114 } }],
      confidence: 1,
      reasons: ['analog >110 (B28: % lấy như eng) + margin 4 (span 200)'],
    });
  });

  it('analog <v → threshold − margin (CT01: 100 − 4 = 96)', () => {
    const s = resolveCauseStimulus(
      cause('CE-002', 'CT01', { kind: 'analog', op: '<', value: 100, unit: 'A' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ source: { equipment: 'CT01', value: 96 } }],
      confidence: 1,
      reasons: ['analog <100 (B28: % lấy như eng) + margin 4 (span 200)'],
    });
  });

  it('analog thiếu span → UNBOUND TS-E030', () => {
    const ctx = baseCtx();
    ctx.equipment.push(eq('AX01', 'analog_sensor'));
    ctx.tags.push(tag('AX01', { type: 'Int', equipment: 'AX01', role: 'raw', kind: 'AI' }));
    const s = resolveCauseStimulus(
      cause('CE-X', 'AX01', { kind: 'analog', op: '>', value: 50, unit: '%' }),
      ctx,
    );
    expect(s.kind).toBe('unbound');
    if (s.kind === 'unbound') {
      expect(s.code).toBe('TS-E030');
      expect(s.reason).toContain('không biết span');
    }
  });

  it('silo high → inflow 1000 t/h + wait levelPct >= 91, confidence 0.8', () => {
    const s = resolveCauseStimulus(
      cause('CE-S', 'SL01', { kind: 'state', state: 'high' }, { equipmentId: 'SL01' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [
        { source: { equipment: 'SL01', spec: { kind: 'const', value: 1000 }, name: 'inflow' } },
        { wait: { until: '@SL01.levelPct >= 91', timeout: 300000 } },
      ],
      confidence: 0.8,
      reasons: ['silo high → inflow 1000 t/h, đợi levelPct >= 91'],
    });
  });

  it('silo low → outflow 1000 t/h + wait levelPct <= 9', () => {
    const s = resolveCauseStimulus(
      cause('CE-S', 'SL01', { kind: 'state', state: 'low' }, { equipmentId: 'SL01' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [
        { source: { equipment: 'SL01', spec: { kind: 'const', value: 1000 }, name: 'outflow' } },
        { wait: { until: '@SL01.levelPct <= 9', timeout: 300000 } },
      ],
      confidence: 0.8,
      reasons: ['silo low → outflow 1000 t/h, đợi levelPct <= 9'],
    });
  });

  it('motor_dol fault → inject overload', () => {
    const s = resolveCauseStimulus(
      cause('CE-011', 'M01', { kind: 'state', state: 'fault' }, { equipmentId: 'M01' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ inject: { equipment: 'M01', fault: 'overload' } }],
      confidence: 1,
      reasons: ['motor_dol + fault → inject overload'],
    });
  });

  it('motor_vfd fault → inject vfdTrip', () => {
    const s = resolveCauseStimulus(
      cause('CE-006', 'V01', { kind: 'state', state: 'fault' }, { equipmentId: 'V01' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ inject: { equipment: 'V01', fault: 'vfdTrip' } }],
      confidence: 1,
      reasons: ['motor_vfd + fault → inject vfdTrip'],
    });
  });

  it('motor runFb lostFeedback (có preset) → inject preset noRunFeedback', () => {
    const s = resolveCauseStimulus(
      cause('CE-008', 'OP01', { kind: 'state', state: 'lostFeedback' }, { role: 'runFb' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ inject: { equipment: 'OP01', preset: 'noRunFeedback' } }],
      confidence: 1,
      reasons: ['runFb lostFeedback → inject preset noRunFeedback'],
    });
  });

  it('motor_vfd runFb lostFeedback (thiếu preset) → UNBOUND', () => {
    const ctx = baseCtx();
    ctx.tags.push(tag('VF01', { equipment: 'V01', role: 'runFb' }));
    const s = resolveCauseStimulus(
      cause('CE-X', 'VF01', { kind: 'state', state: 'lostFeedback' }, { role: 'runFb' }),
      ctx,
    );
    expect(s.kind).toBe('unbound');
    if (s.kind === 'unbound') expect(s.reason).toContain('không có preset noRunFeedback');
  });

  it('conveyor pullCord → inject pullCordTrip', () => {
    const s = resolveCauseStimulus(
      cause('CE-007', 'BC03', { kind: 'state', state: 'active' }, { role: 'pullCord' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ inject: { equipment: 'BC03', fault: 'pullCordTrip' } }],
      confidence: 1,
      reasons: ['conveyor pullCord active → inject pullCordTrip'],
    });
  });

  it('conveyor zeroSpeed → inject beltSlip', () => {
    const s = resolveCauseStimulus(
      cause('CE-004', 'BC01', { kind: 'state', state: 'low' }, { role: 'zeroSpeed' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ inject: { equipment: 'BC01', fault: 'beltSlip' } }],
      confidence: 1,
      reasons: ['conveyor zeroSpeed active → inject beltSlip'],
    });
  });

  it('valve fault → gợi ý 0.3 + needsChoice (chưa chọn)', () => {
    const s = resolveCauseStimulus(
      cause('CE-V', 'VL01', { kind: 'state', state: 'fault' }, { equipmentId: 'VL01' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ inject: { equipment: 'VL01', fault: 'stuckClosed' } }],
      confidence: 0.3,
      reasons: ['valve fault — cần người chọn loại kẹt'],
      needsChoice: ['stuckOpen', 'stuckClosed', 'stuckAtPos'],
    });
  });

  it('valve đã chọn faultChoice → inject fault đó, confidence 1.0', () => {
    const b = bindingsWith({ equipment: { VL01: { faultChoice: 'stuckOpen' } } });
    const s = resolveCauseStimulus(
      cause('CE-V', 'VL01', { kind: 'state', state: 'fault' }, { equipmentId: 'VL01' }),
      baseCtx(b),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ inject: { equipment: 'VL01', fault: 'stuckOpen' } }],
      confidence: 1,
      reasons: ['valve fault → inject stuckOpen (faultChoice trong bindings.yaml)'],
    });
  });

  it('virtual NO + active → set true, confidence 0.8', () => {
    const s = resolveCauseStimulus(
      cause('CE-NO', 'ESTOP_NO', { kind: 'state', state: 'active' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ set: { ESTOP_NO: true } }],
      confidence: 0.8,
      reasons: ["virtual input polarity NO + condition 'active' → set true"],
    });
  });

  it('virtual NC + active → set false, confidence 0.8', () => {
    const s = resolveCauseStimulus(
      cause('CE-NC', 'ESTOP_NC', { kind: 'state', state: 'active' }),
      baseCtx(),
    );
    expect(s).toEqual({
      kind: 'stimulus',
      steps: [{ set: { ESTOP_NC: false } }],
      confidence: 0.8,
      reasons: ["virtual input polarity NC + condition 'active' → set false"],
    });
  });

  it('virtual thiếu polarity → UNBOUND + hint 0.5 (set false)', () => {
    const s = resolveCauseStimulus(
      cause('CE-005', 'ESTOP_OK', { kind: 'state', state: 'false' }),
      baseCtx(),
    );
    expect(s.kind).toBe('unbound');
    if (s.kind === 'unbound') {
      expect(s.code).toBe('TS-E030');
      expect(s.reason).toContain('không có polarity');
      expect(s.hint).toEqual({
        kind: 'stimulus',
        steps: [{ set: { ESTOP_OK: false } }],
        confidence: 0.5,
        reasons: ['gợi ý theo quy ước NC thường gặp — chưa xác nhận, cần duyệt tay'],
      });
    }
  });

  it('tag lạ → UNBOUND (không hint)', () => {
    const s = resolveCauseStimulus(
      cause('CE-014', 'UNKNOWN_TAG', { kind: 'state', state: 'low' }),
      baseCtx(),
    );
    expect(s.kind).toBe('unbound');
    if (s.kind === 'unbound') {
      expect(s.code).toBe('TS-E030');
      expect(s.reason).toContain('không có trong tags.yaml');
      expect(s.hint).toBeUndefined();
    }
  });
});

describe('resolver: effect → observe (M3 §8.2)', () => {
  function matrixWith(effects: { id: string; verb: Cell['action']; equipmentId?: string }[]): CeMatrix {
    return {
      causes: [],
      effects: effects.map((e) => ({
        id: e.id,
        verb: e.verb,
        ...(e.equipmentId !== undefined ? { equipmentId: e.equipmentId } : {}),
        description: e.id,
        confidence: 1,
        reasons: [],
      })),
      cells: [],
    };
  }

  it('stop motor → stoppedExpr mặc định', () => {
    const ctx = baseCtx();
    ctx.matrix = matrixWith([{ id: 'E-01', verb: 'stop', equipmentId: 'M01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-01', 'stop'), ctx);
    expect(s).toEqual({
      kind: 'observe',
      steps: [],
      expr: '$M01.runCmd == false',
      confidence: 1,
      reasons: ['stop M01 → $M01.runCmd == false (mặc định)'],
    });
  });

  it('stop valve 1 cuộn → openCmd == false', () => {
    const ctx = baseCtx();
    ctx.matrix = matrixWith([{ id: 'E-V', verb: 'stop', equipmentId: 'VL01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-V', 'stop'), ctx);
    expect(s).toEqual({
      kind: 'observe',
      steps: [],
      expr: '$VL01.openCmd == false',
      confidence: 1,
      reasons: ['valve_onoff đóng (1 cuộn) → $VL01.openCmd == false'],
    });
  });

  it('stop valve 2 cuộn → closeCmd == true', () => {
    const b = bindingsWith({ equipment: { VL01: { coils: 'two' } } });
    const ctx = baseCtx(b);
    ctx.matrix = matrixWith([{ id: 'E-V', verb: 'stop', equipmentId: 'VL01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-V', 'stop'), ctx);
    expect(s).toEqual({
      kind: 'observe',
      steps: [],
      expr: '$VL01.closeCmd == true',
      confidence: 1,
      reasons: ['valve_onoff đóng (2 cuộn) → $VL01.closeCmd == true'],
    });
  });

  it('open valve 1 cuộn → openCmd == true', () => {
    const ctx = baseCtx();
    ctx.matrix = matrixWith([{ id: 'E-V', verb: 'open', equipmentId: 'VL01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-V', 'open'), ctx);
    expect(s).toEqual({
      kind: 'observe',
      steps: [],
      expr: '$VL01.openCmd == true',
      confidence: 1,
      reasons: ['valve_onoff mở (1 cuộn) → $VL01.openCmd == true'],
    });
  });

  it('close valve_ctrl → eng(posRef) <= 1', () => {
    const ctx = baseCtx();
    ctx.matrix = matrixWith([{ id: 'E-V', verb: 'close', equipmentId: 'VC01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-V', 'close'), ctx);
    expect(s).toEqual({
      kind: 'observe',
      steps: [],
      expr: 'eng($VC01.posRef) <= 1',
      confidence: 1,
      reasons: ['valve_ctrl đóng → eng($VC01.posRef) <= 1'],
    });
  });

  it('inhibit motor → blocked (không observe)', () => {
    const ctx = baseCtx();
    ctx.matrix = matrixWith([{ id: 'E-08', verb: 'inhibit', equipmentId: 'M01' }]);
    const s = resolveEffectObserve(cell('CE-013', 'E-08', 'inhibit'), ctx);
    expect(s).toEqual({
      kind: 'blocked',
      steps: [],
      equipment: 'M01',
      confidence: 1,
      reasons: ['inhibit M01 → khóa khởi động (never runCmd)'],
    });
  });

  it('alarm có faultTag → <tag> == true', () => {
    const b = bindingsWith({ equipment: { M01: { faultTag: 'M01_FAULT' } } });
    const ctx = baseCtx(b);
    ctx.matrix = matrixWith([{ id: 'E-A', verb: 'alarm', equipmentId: 'M01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-A', 'alarm'), ctx);
    expect(s).toEqual({
      kind: 'observe',
      steps: [],
      expr: 'M01_FAULT == true',
      confidence: 1,
      reasons: ['alarm M01 → M01_FAULT == true'],
    });
  });

  it('alarm thiếu faultTag → UNBOUND', () => {
    const ctx = baseCtx();
    ctx.matrix = matrixWith([{ id: 'E-A', verb: 'alarm', equipmentId: 'M01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-A', 'alarm'), ctx);
    expect(s.kind).toBe('unbound');
    if (s.kind === 'unbound') expect(s.reason).toContain('cần alarmTag');
  });

  it('start/enable motor → runningExpr mặc định', () => {
    const ctx = baseCtx();
    ctx.matrix = matrixWith([{ id: 'E-S', verb: 'start', equipmentId: 'M01' }]);
    const s = resolveEffectObserve(cell('CE-001', 'E-S', 'start'), ctx);
    expect(s).toEqual({
      kind: 'observe',
      steps: [],
      expr: '$M01.runCmd == true',
      confidence: 1,
      reasons: ['start M01 → $M01.runCmd == true (mặc định)'],
    });
  });
});

function mustCause(m: CeMatrix): Cause {
  const c = m.causes[0];
  if (c === undefined) throw new Error('matrix test thiếu cause');
  return c;
}

describe('resolver: precondition (B32/B33)', () => {
  function preCtx(bindings: Bindings): { ctx: ResolverContext; matrix: CeMatrix; cells: Cell[] } {
    const ctx = baseCtx(bindings);
    const matrix: CeMatrix = {
      causes: [cause('CE-001', 'PS01', { kind: 'state', state: 'low' })],
      effects: [
        { id: 'E-01', verb: 'stop', equipmentId: 'AF01', description: 'Stop AF01', confidence: 1, reasons: [] },
        { id: 'E-02', verb: 'stop', equipmentId: 'CR01', description: 'Stop CR01', confidence: 1, reasons: [] },
      ],
      cells: [cell('CE-001', 'E-01', 'stop'), cell('CE-001', 'E-02', 'stop')],
    };
    ctx.matrix = matrix;
    return { ctx, matrix, cells: matrix.cells };
  }

  function pulseBindings(startOrder?: string[]): Bindings {
    const pulse = (eqId: string) => ({ start: { pulse: { tag: `START_${eqId}`, ms: 200 } } });
    const b = bindingsWith({
      global: {
        setup: [{ set: { ESTOP_OK: true } }],
        ...(startOrder !== undefined ? { startOrder } : {}),
      },
      equipment: {
        AF01: pulse('AF01'),
        CR01: { ...pulse('CR01'), permissives: [{ tag: 'OP01', blockedValue: false }] },
        OP01: pulse('OP01'),
      },
    });
    return b;
  }

  it('startOrder → started [OP01, CR01, AF01] (permissive trước)', () => {
    const { ctx, matrix, cells } = preCtx(
      pulseBindings(['FN01', 'OP01', 'BC03', 'BC02', 'BC01', 'CR01', 'AF01']),
    );
    // Tag OP01 + equipment AF01/CR01/OP01 cho bối cảnh.
    ctx.tags.push(tag('START_AF01', {}), tag('START_CR01', {}), tag('START_OP01', {}));
    ctx.equipment.push(eq('AF01', 'motor_vfd'), eq('CR01', 'motor_dol'), eq('OP01', 'motor_dol'));
    const r = resolvePreconditions(cells, mustCause(matrix), ctx);
    expect(r).toEqual({ started: ['OP01', 'CR01', 'AF01'], failed: [], unbound: [] });
  });

  it('thiếu startOrder → thứ tự cột effect [AF01, CR01, OP01]', () => {
    const { ctx, matrix, cells } = preCtx(pulseBindings());
    ctx.tags.push(tag('START_AF01', {}), tag('START_CR01', {}), tag('START_OP01', {}));
    ctx.equipment.push(eq('AF01', 'motor_vfd'), eq('CR01', 'motor_dol'), eq('OP01', 'motor_dol'));
    const r = resolvePreconditions(cells, mustCause(matrix), ctx);
    expect(r).toEqual({ started: ['AF01', 'CR01', 'OP01'], failed: [], unbound: [] });
  });

  it('permissive chain: CR01 cần OP01 chạy (Bảng 1)', () => {
    const { ctx, matrix, cells } = preCtx(
      pulseBindings(['FN01', 'OP01', 'BC03', 'BC02', 'BC01', 'CR01', 'AF01']),
    );
    ctx.tags.push(tag('START_AF01', {}), tag('START_CR01', {}), tag('START_OP01', {}));
    ctx.equipment.push(eq('AF01', 'motor_vfd'), eq('CR01', 'motor_dol'), eq('OP01', 'motor_dol'));
    const r = resolvePreconditions(cells, mustCause(matrix), ctx);
    expect(r.started).toContain('OP01');
    expect(r.unbound).toEqual([]);
  });

  it('permissive cycle → UNBOUND mức hàng', () => {
    const b = bindingsWith({
      equipment: {
        A01: {
          start: { pulse: { tag: 'START_A01', ms: 200 } },
          permissives: [{ tag: 'TAG_B01', blockedValue: false }],
        },
        B01: {
          start: { pulse: { tag: 'START_B01', ms: 200 } },
          permissives: [{ tag: 'TAG_A01', blockedValue: false }],
        },
      },
    });
    const ctx = baseCtx(b);
    ctx.tags.push(
      tag('TAG_A01', { equipment: 'A01' }),
      tag('TAG_B01', { equipment: 'B01' }),
      tag('START_A01', {}),
      tag('START_B01', {}),
    );
    ctx.equipment.push(eq('A01', 'motor_dol'), eq('B01', 'motor_dol'));
    const matrix: CeMatrix = {
      causes: [cause('CE-001', 'PS01', { kind: 'state', state: 'low' })],
      effects: [{ id: 'E-01', verb: 'stop', equipmentId: 'A01', description: 'Stop A01', confidence: 1, reasons: [] }],
      cells: [cell('CE-001', 'E-01', 'stop')],
    };
    ctx.matrix = matrix;
    const r = resolvePreconditions(matrix.cells, mustCause(matrix), ctx);
    expect(r.unbound.length).toBe(1);
    expect(r.unbound[0]).toContain('chu trình permissive');
  });

  it('permissive tự thân (P3.7 delta 4): tag của chính thiết bị không phải chuỗi — không báo chu trình', () => {
    const b = bindingsWith({
      equipment: {
        BC03: {
          start: { pulse: { tag: 'START_BC03', ms: 200 } },
          permissives: [{ tag: 'BC03', blockedValue: false }],
        },
      },
    });
    const ctx = baseCtx(b);
    ctx.tags.push(tag('START_BC03', {}));
    const matrix: CeMatrix = {
      causes: [cause('CE-001', 'PS01', { kind: 'state', state: 'low' })],
      effects: [{ id: 'E-01', verb: 'stop', equipmentId: 'BC03', description: 'Stop BC03', confidence: 1, reasons: [] }],
      cells: [cell('CE-001', 'E-01', 'stop')],
    };
    ctx.matrix = matrix;
    const r = resolvePreconditions(matrix.cells, mustCause(matrix), ctx);
    expect(r).toEqual({ started: ['BC03'], failed: [], unbound: [] });
  });

  it('thiếu binding start → cell vào failed', () => {
    const b = bindingsWith({ equipment: {} });
    const ctx = baseCtx(b);
    ctx.equipment.push(eq('M01', 'motor_dol'));
    const matrix: CeMatrix = {
      causes: [cause('CE-001', 'PS01', { kind: 'state', state: 'low' })],
      effects: [{ id: 'E-01', verb: 'stop', equipmentId: 'M01', description: 'Stop M01', confidence: 1, reasons: [] }],
      cells: [cell('CE-001', 'E-01', 'stop')],
    };
    ctx.matrix = matrix;
    const r = resolvePreconditions(matrix.cells, mustCause(matrix), ctx);
    expect(r.started).toEqual([]);
    expect(r.failed).toEqual([
      { effect: 'E-01', reason: 'thiếu binding start cho M01 — không khởi động được thiết bị để quan sát stop' },
    ]);
  });
});

describe('bindings schema + load', () => {
  it('schema hợp lệ: global.setup chỉ set; stimulus mirror DSL parse được cả hai phía', () => {
    const text = `global:
  setup:
    - set: { ESTOP_OK: true }
  startOrder: [OP01, CR01]
  defaults:
    responseWindowMs: 2000
    toleranceMs: 500
    negativeChecks: scoped
    startTimeout: 15s
equipment:
  CR01:
    start: { pulse: { tag: START_CR01, ms: 200 } }
    permissives: [{ tag: OP01, blockedValue: false }]
causes:
  CE-001:
    stimulus:
      - source: { equipment: PS01, value: true }
      - inject: { equipment: M01, fault: overload }
`;
    const ctx = baseCtx();
    ctx.tags.push(tag('START_CR01', {}));
    ctx.equipment.push(eq('CR01', 'motor_dol'), eq('OP01', 'motor_dol'));
    ctx.matrix = {
      causes: [cause('CE-001', 'PS01', { kind: 'state', state: 'low' })],
      effects: [],
      cells: [],
    };
    const { bindings, diagnostics } = loadBindings(text, ctx);
    expect(diagnostics).toEqual([]);
    expect(bindings?.global.defaults.startTimeout).toBe(15000);
    expect(bindings?.causes['CE-001']?.stimulus).toEqual([
      { source: { equipment: 'PS01', value: true } },
      { inject: { equipment: 'M01', fault: 'overload' } },
    ]);
    // Cùng bước đó parse được qua schema file test (DSL) — tương thích B45.
    const loaded = loadTestFile(
      `suite: t\ntests:\n  - id: T1\n    steps:\n      - source: { equipment: PS01, value: true }\n      - inject: { equipment: M01, fault: overload }\n`,
      't.test.yaml',
    );
    expect(loaded.program).toBeDefined();
    expect(loaded.diagnostics).toEqual([]);
  });

  it('schema lỗi: global.setup có pulse → TS-E006 (B45)', () => {
    const text = `global:\n  setup:\n    - pulse: { tag: START_CR01, ms: 200 }\n`;
    const { bindings, diagnostics } = loadBindings(text, baseCtx());
    expect(bindings).toBeUndefined();
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics[0]?.code).toBe('TS-E006');
  });

  it('load kiểm tồn tại: tag lệnh lạ → TS-E001', () => {
    const text = `equipment:\n  M01:\n    start: { pulse: { tag: START_NOPE, ms: 200 } }\n`;
    const ctx = baseCtx();
    ctx.equipment.push(eq('M01', 'motor_dol'));
    const { bindings, diagnostics } = loadBindings(text, ctx);
    expect(bindings).toBeUndefined();
    expect(diagnostics.some((d) => d.code === 'TS-E001' && d.message.includes('START_NOPE'))).toBe(true);
  });
});
