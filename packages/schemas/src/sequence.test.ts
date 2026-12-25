// Schema sequence strict + bindings groups (M6 §9.4, P6.3.2 commit 1).
import { describe, expect, it } from 'vitest';

import { bindingsSchema } from './bindings.js';
import { SEQ_CATALOG } from './diagnostics-catalog.js';
import { sequenceJsonSchema, sequenceSchema } from './sequence.js';

const VALID = {
  schemaVersion: 1,
  id: 'crusher_line',
  title: 'Dây chuyền nghiền',
  group: ['FN01', 'BC01'],
  start: [
    { eq: 'FN01', command: 'start', waitFor: '$FN01.runFb == true', timeout: '10s' },
    { eq: 'BC01', command: 'start', waitFor: '$BC01.runFb == true', timeout: 15000, delay: '1s', onTimeout: 'continue' },
  ],
  stop: [
    { eq: 'BC01', command: 'stop', waitFor: 'not $BC01.runFb', timeout: '20s' },
    { eq: 'FN01', command: 'stop', timeout: '20s', delay: '5s' },
  ],
  materialPath: ['BC01', 'BIN01'],
  trip: { propagation: 'upstream', delay: '0s', downstream: 'runOut' },
  permissives: [{ id: 'estop_ok', expr: '$ESTOP_OK == true' }],
  abortPolicy: 'stopStarted',
  restart: { requiresReset: true, resetScope: 'group' },
  na: { 'GS-06': 'E-stop kiểm ở FAT điện riêng' },
};

function rec(v: unknown): Record<string, unknown> {
  return v as Record<string, unknown>;
}
function arr(v: Record<string, unknown>, key: string): Record<string, unknown>[] {
  return v[key] as Record<string, unknown>[];
}

function issues(mut: (v: Record<string, unknown>) => void): string {
  const v = structuredClone(VALID) as unknown as Record<string, unknown>;
  mut(v);
  const r = sequenceSchema.safeParse(v);
  return r.success ? '' : r.error.issues.map((i) => i.message).join('; ');
}

describe('sequenceSchema strict (P6.3.2)', () => {
  it('parse hợp lệ: duration về ms, mặc định delay/onTimeout/trip/restart/na', () => {
    const seq = sequenceSchema.parse(VALID);
    expect(seq.start[0]).toMatchObject({ timeout: 10000, delay: 0, onTimeout: 'abort' });
    expect(seq.start[1]).toMatchObject({ timeout: 15000, delay: 1000, onTimeout: 'continue' });
    expect(seq.trip).toEqual({ propagation: 'upstream', delay: 0, downstream: 'runOut' });
    expect(seq.na['GS-06']).toContain('FAT');
    const minimal = sequenceSchema.parse({
      schemaVersion: 1,
      id: 'line_a',
      group: ['A', 'B'],
      start: [
        { eq: 'A', command: 'start', timeout: '1s' },
        { eq: 'B', command: 'start', timeout: '1s' },
      ],
      stop: [
        { eq: 'B', command: 'stop', timeout: '1s' },
        { eq: 'A', command: 'stop', timeout: '1s' },
      ],
    });
    expect(minimal.trip.propagation).toBe('upstream');
    expect(minimal.abortPolicy).toBe('stopStarted');
    expect(minimal.restart).toEqual({ requiresReset: true, resetScope: 'group' });
    expect(minimal.permissives).toEqual([]);
    expect(minimal.na).toEqual({});
  });

  it('khóa lạ bị từ chối ở mọi cấp (không nuốt im lặng)', () => {
    expect(issues((v) => { v['bogus'] = 1; })).not.toBe('');
    expect(issues((v) => { rec(arr(v, 'start')[0])['bogus'] = 1; })).not.toBe('');
    expect(issues((v) => { rec(v['trip'])['bogus'] = 1; })).not.toBe('');
  });

  it('group ≥2 không trùng; start/stop phủ đúng group, command khớp section', () => {
    expect(issues((v) => { v['group'] = ['FN01']; })).not.toBe('');
    expect(issues((v) => { v['group'] = ['FN01', 'FN01']; })).toContain('trùng');
    expect(issues((v) => { v['start'] = [(v['start'] as unknown[])[0]]; })).toContain('thiếu thiết bị');
    expect(issues((v) => {
      rec(arr(v, 'start')[1])['eq'] = 'FN01';
    })).toContain('trùng');
    expect(issues((v) => {
      rec(arr(v, 'start')[0])['eq'] = 'XX01';
    })).toContain('không thuộc group');
    expect(issues((v) => {
      rec(arr(v, 'stop')[0])['command'] = 'start';
    })).not.toBe('');
  });

  it('timeout > 0, delay ≥ 0', () => {
    expect(issues((v) => { rec(arr(v, 'start')[0])['timeout'] = 0; })).toContain('timeout phải > 0');
    expect(issues((v) => { rec(arr(v, 'stop')[0])['delay'] = -1; })).toContain('delay');
    expect(issues((v) => { rec(v['trip'])['delay'] = '-1s'; })).toContain('trip.delay');
  });

  it('trip explicit đúng điều kiện; materialPath không chu trình', () => {
    expect(issues((v) => { v['trip'] = { propagation: 'explicit' }; })).toContain('bắt buộc khai');
    expect(issues((v) => { v['trip'] = { propagation: 'explicit', explicit: [] }; })).toContain('bắt buộc khai');
    expect(issues((v) => { v['trip'] = { propagation: 'none', explicit: ['FN01'] }; })).toContain('chỉ khai khi');
    expect(issues((v) => { v['trip'] = { propagation: 'explicit', explicit: ['XX01'] }; })).toContain('không thuộc group');
    expect(
      sequenceSchema.safeParse({ ...VALID, trip: { propagation: 'explicit', explicit: ['FN01'] } }).success,
    ).toBe(true);
    expect(issues((v) => { v['materialPath'] = ['BC01', 'BC01']; })).toContain('materialPath trùng');
  });

  it('restart requiresReset/resetScope nhất quán; na lý do bắt buộc, khóa GS lạ từ chối', () => {
    expect(issues((v) => { v['restart'] = { requiresReset: true, resetScope: 'none' }; })).toContain('resetScope');
    expect(issues((v) => { v['restart'] = { requiresReset: false, resetScope: 'group' }; })).toContain('resetScope');
    expect(
      sequenceSchema.safeParse({ ...VALID, restart: { requiresReset: false, resetScope: 'none' } }).success,
    ).toBe(true);
    expect(issues((v) => { v['na'] = { 'GS-01': '' }; })).not.toBe('');
    expect(issues((v) => { v['na'] = { 'GS-99': 'x' }; })).not.toBe('');
    expect(issues((v) => {
      v['permissives'] = [
        { id: 'a', expr: '$X == true' },
        { id: 'a', expr: '$Y == true' },
      ];
    })).toContain('trùng id');
  });

  it('JSON Schema sinh được, catalog SEQ đủ mã + hint', () => {
    expect(JSON.stringify(sequenceJsonSchema)).toContain('schemaVersion');
    expect(SEQ_CATALOG.codes()).toEqual([
      'SEQ-E001', 'SEQ-E002', 'SEQ-E003', 'SEQ-E004', 'SEQ-E005',
      'SEQ-E006', 'SEQ-E007', 'SEQ-E008', 'SEQ-W001', 'SEQ-W002',
    ]);
    for (const [, info] of SEQ_CATALOG.entries()) expect(info.hint).toBeTruthy();
  });
});

describe('bindings groups (P6.3.2)', () => {
  it('parse groups đầy đủ; vắng groups → {} (tương thích file cũ)', () => {
    expect(bindingsSchema.parse({}).groups).toEqual({});
    const b = bindingsSchema.parse({
      groups: {
        crusher_line: {
          start: { pulse: { tag: 'GRP_START', ms: 200 } },
          stop: { set: { GRP_STOP: true } },
          reset: { pulse: { tag: 'GRP_RESET', ms: 200 } },
          estop: { set: { ESTOP_OK: false } },
          estopRestore: { set: { ESTOP_OK: true } },
          runningExpr: '$BC01.runFb == true',
          stoppedExpr: '$BC01.runCmd == false',
          faultExpr: 'GRP_FAULT == true',
          permissives: [
            { id: 'estop_ok', block: { set: { ESTOP_OK: false } }, restore: { set: { ESTOP_OK: true } } },
          ],
          provenance: 'manual',
        },
      },
    });
    expect(b.groups['crusher_line']?.start).toEqual({ pulse: { tag: 'GRP_START', ms: 200 } });
  });

  it('estop chỉ dạng set; khóa lạ trong groups bị từ chối', () => {
    expect(
      bindingsSchema.safeParse({ groups: { x: { estop: { pulse: { tag: 'E', ms: 1 } } } } }).success,
    ).toBe(false);
    expect(bindingsSchema.safeParse({ groups: { x: { bogus: 1 } } }).success).toBe(false);
    expect(
      bindingsSchema.safeParse({
        groups: { x: { permissives: [{ id: 'p', block: { set: { A: false } } }] } },
      }).success,
    ).toBe(false);
  });

  it('set rỗng không phải lệnh thật; permissive groups trùng id bị từ chối (gate)', () => {
    for (const group of [
      { start: { set: {} } },
      { estop: { set: {} } },
      { permissives: [{ id: 'p', block: { set: {} }, restore: { set: { A: true } } }] },
    ]) {
      expect(bindingsSchema.safeParse({ groups: { x: group } }).success).toBe(false);
    }
    expect(
      bindingsSchema.safeParse({
        groups: {
          x: {
            permissives: [
              { id: 'p', block: { set: { A: false } }, restore: { set: { A: true } } },
              { id: 'p', block: { set: { A: false } }, restore: { set: { A: true } } },
            ],
          },
        },
      }).success,
    ).toBe(false);
  });
});
