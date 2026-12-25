// Generator GS-01…07 thuần (M6 §9.4, P6.3.2 commit 3): ma trận
// generated/UNBOUND/N/A, provenance template+sequence hash, loader lỗi
// trả 0 test. Chạy thật SoftPlc ở fixture group-line (commit 4).
import { describe, expect, it } from 'vitest';
import {
  bindingsSchema,
  sequenceSchema,
  type EquipmentInstance,
  type SequenceDef,
  type TagDef,
} from '@vcs/schemas';

import { generateSequenceTests } from './generate.js';

const EQUIPMENT: EquipmentInstance[] = ['A', 'B', 'C'].map((id) => ({
  id,
  model: 'motor_dol',
  controller: 'PLC1',
  signals: { runCmd: `${id}_RUN_CMD`, runFb: `${id}_RUN_FB`, overloadOk: `${id}_OVL_OK` },
}));

function makeSequence(extra: Record<string, unknown> = {}): SequenceDef {
  return sequenceSchema.parse({
    schemaVersion: 1,
    id: 'group_line',
    group: ['C', 'B', 'A'],
    start: ['C', 'B', 'A'].map((eq) => ({
      eq,
      command: 'start',
      waitFor: `$${eq}.runFb == true`,
      timeout: '5s',
    })),
    stop: [
      { eq: 'A', command: 'stop', waitFor: 'not $A.runFb', timeout: '5s' },
      { eq: 'B', command: 'stop', waitFor: 'not $B.runFb', timeout: '5s', delay: '1s' },
      { eq: 'C', command: 'stop', waitFor: 'not $C.runFb', timeout: '5s', delay: '1s' },
    ],
    materialPath: ['A', 'B', 'C'],
    trip: { propagation: 'upstream', downstream: 'runOut' },
    permissives: [{ id: 'perm_ok', expr: 'PERM_OK == true' }],
    abortPolicy: 'stopStarted',
    restart: { requiresReset: true, resetScope: 'group' },
    ...extra,
  });
}

const FULL_BINDINGS = bindingsSchema.parse({
  global: { setup: [{ set: { ESTOP_OK: true, PERM_OK: true } }] },
  equipment: Object.fromEntries(
    ['A', 'B', 'C'].map((id) => [
      id,
      { runningExpr: `$${id}.runFb == true`, stoppedExpr: `$${id}.runCmd == false` },
    ]),
  ),
  groups: {
    group_line: {
      start: { pulse: { tag: 'GRP_START', ms: 200 } },
      stop: { pulse: { tag: 'GRP_STOP', ms: 200 } },
      reset: { pulse: { tag: 'GRP_RESET', ms: 200 } },
      estop: { set: { ESTOP_OK: false } },
      estopRestore: { set: { ESTOP_OK: true } },
      faultExpr: 'GRP_FAULT == true',
      permissives: [
        { id: 'perm_ok', block: { set: { PERM_OK: false } }, restore: { set: { PERM_OK: true } } },
      ],
    },
  },
});

describe('generateSequenceTests', () => {
  it('đủ bindings nhóm thật → 7/7 GS generated, id/provenance/YAML loader qua', () => {
    const r = generateSequenceTests(makeSequence(), {
      equipment: EQUIPMENT,
      bindings: FULL_BINDINGS,
      template: { id: 'core.sequence.group_start', version: 2, hash: 'a'.repeat(64) },
    });
    expect(r.cases.map((c) => c.status)).toEqual(Array(7).fill('generated'));
    expect(r.cases.map((c) => c.tests[0]?.id)).toEqual([
      'GS_group_line_GS-01',
      'GS_group_line_GS-02',
      'GS_group_line_GS-03',
      'GS_group_line_GS-04',
      'GS_group_line_GS-05_perm_ok',
      'GS_group_line_GS-06',
      'GS_group_line_GS-07',
    ]);
    for (const c of r.cases) {
      expect(c.yaml).toContain('source: sequence');
      expect(c.yaml).toContain(`hash: ${r.hash}`);
      expect(c.tests[0]?.generated).toMatchObject({
        source: 'sequence',
        template: 'core.sequence.group_start',
        version: 2,
        sequence: 'group_line',
      });
    }
    expect(r.yaml).toContain('GS_group_line_GS-04');
    // DSL đủ ordered/within/notBefore/never/stableFor.
    const all = r.cases.map((c) => c.yaml).join('\n');
    for (const kind of ['ordered:', 'within:', 'notBefore:', 'never:', 'stableFor:']) {
      expect(all).toContain(kind);
    }
    expect(r.diagnostics).toEqual([]);
  });

  it('không bindings groups → 7/7 UNBOUND SEQ-W001 lý do lệnh nhóm, 0 test', () => {
    const r = generateSequenceTests(makeSequence(), {
      equipment: EQUIPMENT,
      bindings: bindingsSchema.parse({}),
    });
    expect(r.cases.every((c) => c.status === 'unbound' && c.code === 'SEQ-W001')).toBe(true);
    expect(r.cases.flatMap((c) => c.tests)).toEqual([]);
    expect(r.cases[0]?.reason).toContain('bindings groups.group_line');
    expect(r.diagnostics.filter((d) => d.code === 'SEQ-W001')).toHaveLength(7);
  });

  it('UNBOUND từng ca đúng điều kiện thiếu (faultExpr/estop/permissive/waitFor)', () => {
    const partial = structuredClone(FULL_BINDINGS);
    const g = partial.groups['group_line'] as Record<string, unknown>;
    delete g['faultExpr'];
    delete g['estop'];
    g['permissives'] = [];
    const seq = makeSequence();
    const noWait = structuredClone(seq);
    delete noWait.start[0]?.waitFor;
    const r = generateSequenceTests(noWait, { equipment: EQUIPMENT, bindings: partial });
    const byCase = new Map(r.cases.map((c) => [c.case, c]));
    expect(byCase.get('GS-01')?.reason).toContain('waitFor');
    expect(byCase.get('GS-02')?.reason).toContain('faultExpr');
    expect(byCase.get('GS-03')?.status).toBe('generated');
    expect(byCase.get('GS-04')?.status).toBe('generated');
    expect(byCase.get('GS-05')?.reason).toContain('perm_ok');
    expect(byCase.get('GS-06')?.reason).toContain('estop');
    expect(byCase.get('GS-07')?.reason).toContain('faultExpr');
  });

  it('na → status na kèm lý do, không sinh test; lọc một ca', () => {
    const seq = makeSequence({ na: { 'GS-06': 'E-stop kiểm ở FAT điện' } });
    const r = generateSequenceTests(seq, { equipment: EQUIPMENT, bindings: FULL_BINDINGS }, 'GS-06');
    expect(r.cases).toHaveLength(1);
    expect(r.cases[0]).toMatchObject({ status: 'na', reason: 'E-stop kiểm ở FAT điện', tests: [] });
  });

  it('GS-04 upstream không materialPath/topology → UNBOUND; explicit sinh được', () => {
    const noPath = makeSequence({ materialPath: undefined });
    const r = generateSequenceTests(noPath, { equipment: EQUIPMENT, bindings: FULL_BINDINGS }, 'GS-04');
    expect(r.cases[0]?.status).toBe('unbound');
    expect(r.cases[0]?.reason).toContain('materialPath');
    const explicit = makeSequence({
      materialPath: undefined,
      trip: { propagation: 'explicit', explicit: ['A', 'B'] },
    });
    const r2 = generateSequenceTests(explicit, { equipment: EQUIPMENT, bindings: FULL_BINDINGS }, 'GS-04');
    expect(r2.cases[0]?.status).toBe('generated');
  });

  it('action set rỗng → UNBOUND đúng lý do, không bound giả (gate)', () => {
    const b = structuredClone(FULL_BINDINGS);
    const g = b.groups['group_line'] as Record<string, unknown>;
    g['start'] = { set: {} };
    g['estop'] = { set: {} };
    const r = generateSequenceTests(makeSequence(), { equipment: EQUIPMENT, bindings: b });
    const byCase = new Map(r.cases.map((c) => [c.case, c]));
    expect(byCase.get('GS-01')?.status).toBe('unbound');
    expect(byCase.get('GS-01')?.reason).toContain('set rỗng');
    expect(byCase.get('GS-06')?.status).toBe('unbound');
    expect(byCase.get('GS-06')?.reason).toContain('set rỗng');
  });

  it('cấp tags: waitFor/tag lệnh treo → SEQ-E004/E005 + 0 test generated (gate)', () => {
    const tags: TagDef[] = [
      ...['A', 'B', 'C'].flatMap((id) => [`${id}_RUN_CMD`, `${id}_RUN_FB`, `${id}_OVL_OK`]),
      'PERM_OK', 'ESTOP_OK', 'GRP_START', 'GRP_STOP', 'GRP_RESET', 'GRP_FAULT',
    ].map((name) => ({ name, type: 'Bool', area: 'M', address: '%M0.0' }) as TagDef);
    const ok = generateSequenceTests(makeSequence(), {
      equipment: EQUIPMENT, bindings: FULL_BINDINGS, tags,
    });
    expect(ok.cases.every((c) => c.status === 'generated')).toBe(true);
    const bad = makeSequence();
    (bad.start[0] as { waitFor?: string }).waitFor = 'NOPE_TAG == true';
    const r = generateSequenceTests(bad, { equipment: EQUIPMENT, bindings: FULL_BINDINGS, tags });
    expect(r.diagnostics.some((d) => d.code === 'SEQ-E004')).toBe(true);
    expect(r.cases.flatMap((c) => c.tests)).toEqual([]);
    expect(r.cases.every((c) => c.status === 'unbound')).toBe(true);
    const b2 = structuredClone(FULL_BINDINGS);
    (b2.groups['group_line'] as { start?: unknown }).start = { pulse: { tag: 'NOPE', ms: 1 } };
    const r2 = generateSequenceTests(makeSequence(), { equipment: EQUIPMENT, bindings: b2, tags });
    expect(r2.diagnostics.some((d) => d.code === 'SEQ-E005')).toBe(true);
    expect(r2.cases.flatMap((c) => c.tests)).toEqual([]);
  });

  it('loader DSL lỗi (expr waitFor sai cú pháp) → SEQ-E008 + 0 test', () => {
    const seq = makeSequence();
    const bad = structuredClone(seq);
    (bad.start[0] as { waitFor?: string }).waitFor = '$C.runFb ==';
    const r = generateSequenceTests(bad, { equipment: EQUIPMENT, bindings: FULL_BINDINGS });
    expect(r.diagnostics.some((d) => d.code === 'SEQ-E008')).toBe(true);
    expect(r.cases.flatMap((c) => c.tests)).toEqual([]);
    expect(r.yaml).toBe('');
  });
});
