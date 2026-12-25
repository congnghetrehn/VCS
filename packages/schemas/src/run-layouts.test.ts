// Test schema bố cục Run console (P6.2.3 Q3): strict, trùng id/tag,
// trigger thiếu tag/expr/level, trần tín hiệu scope.
import { describe, expect, it } from 'vitest';
import { runLayoutsFileSchema, scopeTriggerSchema } from './run-layouts.js';

describe('runLayoutsFileSchema', () => {
  it('file tối thiểu + mặc định nhóm/tín hiệu rỗng', () => {
    const parsed = runLayoutsFileSchema.parse({
      schemaVersion: 1,
      layouts: [{ id: 'main', name: 'Chính' }],
    });
    expect(parsed.layouts[0]?.watchGroups).toEqual([]);
    expect(parsed.layouts[0]?.scopeSignals).toEqual([]);
  });

  it('đủ watch tag/equipment/expr + scope + trigger', () => {
    const parsed = runLayoutsFileSchema.parse({
      schemaVersion: 1,
      activeLayoutId: 'crusher',
      layouts: [
        {
          id: 'crusher',
          name: 'Nghiền',
          watchGroups: [
            {
              id: 'g1',
              name: 'Liên động',
              items: [
                { kind: 'tag', tag: 'ESTOP_OK' },
                { kind: 'equipment', equipment: 'CR01' },
                { kind: 'expr', expr: 'ESTOP_OK and CR01_OVL_OK', label: 'OK' },
              ],
            },
          ],
          scopeSignals: [{ tag: 'CT01', axis: 'A', color: '#ff0000' }, { tag: 'ESTOP_OK' }],
          trigger: { mode: 'edge', tag: 'ESTOP_OK', edge: 'falling', preMs: 500, postMs: 2000 },
          windowMs: 30000,
        },
      ],
    });
    expect(parsed.layouts[0]?.trigger?.preMs).toBe(500);
  });

  it('khóa lạ bị strict chặn', () => {
    expect(
      runLayoutsFileSchema.safeParse({ schemaVersion: 1, layouts: [], bogus: 1 }).success,
    ).toBe(false);
  });

  it('trùng id bố cục / nhóm / tín hiệu scope → lỗi', () => {
    expect(
      runLayoutsFileSchema.safeParse({
        schemaVersion: 1,
        layouts: [
          { id: 'a', name: 'A' },
          { id: 'a', name: 'B' },
        ],
      }).success,
    ).toBe(false);
    expect(
      runLayoutsFileSchema.safeParse({
        schemaVersion: 1,
        layouts: [
          {
            id: 'a',
            name: 'A',
            watchGroups: [
              { id: 'g', name: 'G1', items: [] },
              { id: 'g', name: 'G2', items: [] },
            ],
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      runLayoutsFileSchema.safeParse({
        schemaVersion: 1,
        layouts: [{ id: 'a', name: 'A', scopeSignals: [{ tag: 'X' }, { tag: 'X' }] }],
      }).success,
    ).toBe(false);
  });

  it('activeLayoutId treo → lỗi; >16 tín hiệu → lỗi; màu sai → lỗi', () => {
    expect(
      runLayoutsFileSchema.safeParse({ schemaVersion: 1, layouts: [], activeLayoutId: 'x' })
        .success,
    ).toBe(false);
    expect(
      runLayoutsFileSchema.safeParse({
        schemaVersion: 1,
        layouts: [
          {
            id: 'a',
            name: 'A',
            scopeSignals: Array.from({ length: 17 }, (_, i) => ({ tag: `T${String(i)}` })),
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      runLayoutsFileSchema.safeParse({
        schemaVersion: 1,
        layouts: [{ id: 'a', name: 'A', scopeSignals: [{ tag: 'X', color: 'red' }] }],
      }).success,
    ).toBe(false);
  });
});

describe('scopeTriggerSchema', () => {
  it('mặc định off/rising/pre 1000/post 4000', () => {
    const t = scopeTriggerSchema.parse({});
    expect(t).toMatchObject({ mode: 'off', edge: 'rising', preMs: 1000, postMs: 4000 });
  });
  it('edge/level thiếu tag, level thiếu level, expr thiếu expr → lỗi', () => {
    expect(scopeTriggerSchema.safeParse({ mode: 'edge' }).success).toBe(false);
    expect(scopeTriggerSchema.safeParse({ mode: 'level', tag: 'X' }).success).toBe(false);
    expect(scopeTriggerSchema.safeParse({ mode: 'expr' }).success).toBe(false);
    expect(scopeTriggerSchema.safeParse({ mode: 'level', tag: 'X', level: 10 }).success).toBe(true);
  });
});
