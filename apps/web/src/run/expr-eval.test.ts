// Test expr-eval watch (P6.2.3): tag, $EQ.role, eng(), lỗi rõ.
import { describe, expect, it } from 'vitest';
import { compileWatchExpr } from './expr-eval.js';
import type { RunTagDef } from './run-store.js';

const DEFS: RunTagDef[] = [
  {
    name: 'ESTOP_OK', type: 'Bool', area: 'I', address: '%I0.7',
    controller: 'PLC1', owner: 'free', writable: true, kind: 'DI',
  },
  {
    name: 'CR01_OVL_OK', type: 'Bool', area: 'I', address: '%I1.1',
    controller: 'PLC1', owner: 'plant', writable: false, kind: 'DI',
    equipment: 'CR01', role: 'overloadOk',
  },
  {
    name: 'CT01', type: 'Int', area: 'I', address: '%IW10',
    controller: 'PLC1', owner: 'plant', writable: false, kind: 'AI',
    equipment: 'CT01', role: 'raw',
    scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: 'A' },
  },
];
const VALUES = new Map<string, boolean | number>([
  ['ESTOP_OK', true],
  ['CR01_OVL_OK', false],
  ['CT01', 13824],
]);

describe('compileWatchExpr', () => {
  it('biểu thức bool trên tag', () => {
    const r = compileWatchExpr('ESTOP_OK and not CR01_OVL_OK', DEFS);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.evaluate(VALUES, 0)).toBe(true);
  });
  it('$EQ.role resolve qua equipment+role của def', () => {
    const r = compileWatchExpr('$CR01.overloadOk', DEFS);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.evaluate(VALUES, 0)).toBe(false);
  });
  it('eng(CT01) = 100 A tại raw 13824', () => {
    const r = compileWatchExpr('eng(CT01)', DEFS);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.evaluate(VALUES, 0)).toBe(100);
  });
  it('@ALM với alarmValues sống (gate P6.4.2 watch/builder); thiếu map/id lạ lỗi rõ', () => {
    const alarmValues = new Map<string, string | boolean>([
      ['@ALM:ALM_FN.state', 'active-unack'],
      ['@ALM:ALM_FN.unack', true],
    ]);
    const r = compileWatchExpr("@ALM:ALM_FN.state == 'active-unack' and @ALM:ALM_FN.unack", DEFS, alarmValues);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.evaluate(VALUES, 0)).toBe(true);
    expect(compileWatchExpr('@ALM:ALM_FN.unack', DEFS).ok).toBe(false);
    expect(compileWatchExpr('@ALM:KHONG_CO.unack', DEFS, alarmValues).ok).toBe(false);
  });
  it('tag lạ / @obs → lỗi mã rõ, không giá trị giả', () => {
    const bad = compileWatchExpr('KHONG_CO and ESTOP_OK', DEFS);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/TS-E/);
    const obs = compileWatchExpr('@CR01.speed > 0', DEFS);
    expect(obs.ok).toBe(false);
  });
});
