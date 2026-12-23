// Test @ALM:<id>.<field> (P6.4.2, đóng OQ-634 phần nối): compile +
// evaluate, id/trường lạ lỗi rõ, host chưa cấp alarm lỗi rõ, id chứa
// dấu chấm, print round-trip, biểu thức cũ không hồi quy.
import { describe, expect, it } from 'vitest';
import { printExpr } from './ast.js';
import { compileExpr } from './compile.js';
import { parseExpr } from './parser.js';
import { createMapResolver } from './resolver.js';

const resolver = createMapResolver({
  tags: { PT01: { type: 'number', area: 'I' }, RUN: { type: 'bool', area: 'Q' } },
  roles: {},
  obs: { 'M01.state': 'string' },
  alarms: ['ALM_PT01_HH', 'ALM.CR01.TEMP'],
});

describe('@ALM biểu thức', () => {
  it('state là string, active/unack/condition/suppressed/shelved là bool', () => {
    const state = compileExpr("@ALM:ALM_PT01_HH.state == 'active-unack'", resolver);
    expect(state.ok).toBe(true);
    if (state.ok) {
      expect(state.compiled.refs[0]).toMatchObject({ name: '@ALM:ALM_PT01_HH.state', route: 'alarm', type: 'string' });
      expect(state.compiled.evaluate({ nowMs: 0, values: ['active-unack'] })).toBe(true);
      expect(state.compiled.evaluate({ nowMs: 0, values: ['normal'] })).toBe(false);
    }
    const active = compileExpr('@ALM:ALM_PT01_HH.active and RUN', resolver);
    expect(active.ok).toBe(true);
    if (active.ok) {
      expect(active.compiled.evaluate({ nowMs: 0, values: [true, true] })).toBe(true);
      expect(active.compiled.evaluate({ nowMs: 0, values: [false, true] })).toBe(false);
    }
    for (const field of ['unack', 'condition', 'suppressed', 'shelved']) {
      expect(compileExpr(`@ALM:ALM_PT01_HH.${field}`, resolver).ok).toBe(true);
    }
  });

  it('id chứa dấu chấm: trường là đoạn cuối', () => {
    const r = compileExpr("@ALM:ALM.CR01.TEMP.state != 'normal'", resolver);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.compiled.refs[0]?.name).toBe('@ALM:ALM.CR01.TEMP.state');
  });

  it('id lạ / trường lạ lỗi TS-E001 nêu đối tượng + gợi ý', () => {
    const badId = compileExpr('@ALM:ALM_PT01_H.active', resolver);
    expect(badId.ok).toBe(false);
    if (!badId.ok) {
      expect(badId.diagnostics[0]?.code).toBe('TS-E001');
      expect(badId.diagnostics[0]?.message).toContain('ALM_PT01_H');
    }
    const badField = compileExpr('@ALM:ALM_PT01_HH.stat', resolver);
    expect(badField.ok).toBe(false);
    if (!badField.ok) expect(badField.diagnostics[0]?.message).toContain('stat');
  });

  it('host chưa cấp alarm: lỗi rõ, không mặc định normal', () => {
    const bare = createMapResolver({ tags: {}, roles: {}, obs: {} });
    const r = compileExpr('@ALM:ALM_PT01_HH.active', bare);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]?.message).toContain('chưa cấp danh sách alarm');
  });

  it('thiếu trường / thiếu id là lỗi cú pháp', () => {
    expect(parseExpr('@ALM:ALM_PT01_HH').ok).toBe(false);
    expect(parseExpr('@ALM:.state').ok).toBe(false);
  });

  it('print round-trip + biểu thức cũ @EQ.obs/$EQ.role/tag vẫn chạy', () => {
    const parsed = parseExpr("@ALM:ALM_PT01_HH.state == 'normal' and PT01 > 1");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(printExpr(parsed.ast)).toBe("@ALM:ALM_PT01_HH.state == 'normal' and PT01 > 1");
      const again = parseExpr(printExpr(parsed.ast));
      expect(again.ok).toBe(true);
    }
    expect(compileExpr("@M01.state == 'RUNNING'", resolver).ok).toBe(true);
    expect(compileExpr('PT01 > 1 and RUN', resolver).ok).toBe(true);
  });

  it('so sánh state với bool là lỗi kiểu TS-E005', () => {
    const r = compileExpr('@ALM:ALM_PT01_HH.state == true', resolver);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics.some((d) => d.code === 'TS-E005')).toBe(true);
  });
});
