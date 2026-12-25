// Coverage hai lớp (M6 §9.5, P6.3.3 commit 3): dự kiến tĩnh tách
// chứng minh PASS thật, stale evidence không phủ, alarm noData.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VERIFY_CONFIG,
  verifyConfigSchema,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';

import {
  computeCoverage,
  coverageToCsv,
  parseEvidenceResults,
  type CoverageUniverse,
} from './coverage.js';
import type { TestBody } from './signature.js';

const HASH = 'b'.repeat(64);

function tag(partial: Partial<TagDef> & { name: string }): TagDef {
  return {
    type: 'Bool',
    area: 'I',
    address: '%I0.0',
    controller: 'PLC1',
    ...partial,
  };
}

const equipment: EquipmentInstance[] = [
  { id: 'CR01', model: 'motor_dol', signals: { runFb: 'CR01_RUN_FB', runCmd: 'CR01_RUN_CMD' } },
];

const universe: CoverageUniverse = {
  tags: [
    tag({ name: 'CR01_RUN_FB', equipment: 'CR01', signal: { kind: 'DI' } }),
    tag({
      name: 'CR01_RUN_CMD',
      area: 'Q',
      address: '%Q0.0',
      equipment: 'CR01',
      signal: { kind: 'DO' },
    }),
    tag({
      name: 'CR01_CURR',
      type: 'Real',
      address: '%IW64',
      equipment: 'CR01',
      signal: {
        kind: 'AI',
        scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100, unit: 'A' },
      },
    }),
    tag({ name: 'UNASSIGNED_DI', signal: { kind: 'DI' } }),
  ],
  equipment,
  ce: {
    causes: [{ id: 'CE-001', description: 'x', condition: { kind: 'state' }, confidence: 1, reasons: [] }],
    effects: [{ id: 'E-01', verb: 'stop', equipmentId: 'CR01', description: 'y', confidence: 1, reasons: [] }],
    cells: [
      { cause: 'CE-001', effect: 'E-01', action: 'stop', symbol: 'T', src: { file: 'x', line: 1, col: 1 } },
      { cause: 'CE-001', effect: 'E-02', action: 'stop', symbol: 'T', src: { file: 'x', line: 1, col: 1 } },
    ],
  },
  ceUnboundCells: new Set(['CE-001×E-02']),
  sequences: [{ id: 'crusher', na: { 'GS-06': 'kiểm riêng' } }],
  requirements: [{ id: 'REQ-1' }, { id: 'REQ-2' }],
};

const test1: TestBody = {
  id: 'CR01_trip',
  title: 'trip',
  requirement: ['REQ-1'],
  tags: [],
  setup: [{ set: { CR01_CURR: 10 } }],
  steps: [
    { set: { CR01_CURR: 50 } },
    { inject: { equipment: 'CR01', fault: 'overload' } },
    {
      expect: [
        {
          within: 2000,
          assert: '$CR01.runCmd == false',
          ceCell: { cause: 'CE-001', effect: 'E-01' },
          requirement: ['CE-001'],
        },
        { assert: 'CR01_CURR > 90' },
        { assert: '$CR01.runFb == true' },
        { assert: 'not $CR01.runFb' },
      ],
    },
  ],
  teardown: [{ clearFault: 'all' }],
  generated: { source: 'scenario', template: 'core.motor.trip_overload', version: 2, hash: HASH, equipment: 'CR01' },
  path: 'tests/generated/scenario/CR01.test.yaml',
};

const gsTests: TestBody[] = ['GS-01', 'GS-02', 'GS-03', 'GS-04', 'GS-05', 'GS-07'].map(
  (c) => ({
    id: `GS_crusher_${c}`,
    title: c,
    requirement: [],
    tags: [],
    setup: [],
    steps: [{ log: c }],
    teardown: [],
  }),
);

describe('coverage hai lớp', () => {
  it('dự kiến tĩnh: IO hai trạng thái/3 dải, C&E trừ UNBOUND, fault, sequence N/A, requirement', () => {
    const r = computeCoverage({
      universe,
      tests: [test1, ...gsTests],
      evidence: [],
      config: DEFAULT_VERIFY_CONFIG,
    });
    const byKind = new Map(r.kinds.map((k) => [k.kind, k]));
    // UNASSIGNED_DI ngoài mẫu số (chưa gán thiết bị).
    expect(byKind.get('ioDigital')?.total).toBe(2);
    expect(byKind.get('ioDigital')?.items.find((i) => i.id === 'CR01_RUN_FB')?.projected).toBe(true);
    // runCmd chỉ thấy false → chưa phủ dự kiến.
    expect(byKind.get('ioDigital')?.items.find((i) => i.id === 'CR01_RUN_CMD')?.projected).toBe(false);
    expect(byKind.get('ioAnalog')?.items[0]?.projected).toBe(true);
    expect(byKind.get('ce')?.total).toBe(1);
    expect(byKind.get('ce')?.unbound).toBe(1);
    expect(byKind.get('ce')?.projected).toBe(1);
    expect(
      byKind.get('equipmentFault')?.items.find((i) => i.id === 'CR01:overload')?.projected,
    ).toBe(true);
    expect(byKind.get('sequence')?.items[0]?.projected).toBe(true);
    expect(byKind.get('requirement')?.projected).toBe(1);
    // Chưa bằng chứng: chứng minh 0 mọi loại có dữ liệu, alarm noData.
    for (const k of r.kinds) {
      if (k.kind === 'alarm') {
        expect(k.noData).toBe(true);
        expect(k.provenPct).toBeNull();
        expect(k.unavailablePhase).toBe('sau M6 (chưa xếp phase)');
      } else {
        expect(k.proven, k.kind).toBe(0);
      }
    }
  });

  it('chứng minh chỉ PASS khớp hash; stale/FAIL không phủ; ngưỡng VF-W003', () => {
    const config = verifyConfigSchema.parse({
      schemaVersion: 1,
      coverage: { thresholds: { ce: 100, requirement: 100 } },
    });
    const evidence = parseEvidenceResults({
      tests: [
        {
          id: 'CR01_trip',
          status: 'PASS',
          requirement: ['REQ-1'],
          generated: { source: 'scenario', template: 'core.motor.trip_overload', version: 2, hash: HASH },
          expectations: [
            {
              status: 'pass',
              ceCell: { cause: 'CE-001', effect: 'E-01' },
              observed: [{ ref: 'CR01_RUN_CMD', value: true }],
            },
          ],
          trace: { events: [{ t: 0, ref: 'CR01_RUN_CMD', value: false }] },
        },
        {
          id: 'GS_crusher_GS-01',
          status: 'FAIL',
          requirement: [],
          expectations: [],
          trace: { events: [] },
        },
        {
          id: 'CR01_trip',
          status: 'PASS',
          requirement: ['REQ-2'],
          generated: { source: 'scenario', template: 'x', version: 1, hash: 'c'.repeat(64) },
          expectations: [],
          trace: { events: [] },
        },
      ],
    }) as NonNullable<ReturnType<typeof parseEvidenceResults>>;
    const r = computeCoverage({
      universe,
      tests: [test1, ...gsTests],
      evidence,
      config,
    });
    const byKind = new Map(r.kinds.map((k) => [k.kind, k]));
    expect(r.evidence.passTests).toBe(1);
    expect(r.evidence.staleTests).toBe(1);
    expect(byKind.get('ce')?.proven).toBe(1);
    expect(byKind.get('ce')?.belowThreshold).toBe(false);
    // REQ-2 chỉ có trong bằng chứng stale → không phủ, dưới ngưỡng.
    expect(byKind.get('requirement')?.proven).toBe(1);
    expect(byKind.get('requirement')?.belowThreshold).toBe(true);
    expect(r.diagnostics.some((d) => d.code === 'VF-W003')).toBe(true);
    // runCmd chứng minh hai trạng thái nhờ trace + observed.
    expect(byKind.get('ioDigital')?.items.find((i) => i.id === 'CR01_RUN_CMD')?.proven).toBe(true);
    // Sequence chưa chứng minh (GS-01 FAIL, còn lại chưa chạy).
    expect(byKind.get('sequence')?.items[0]?.proven).toBe(false);
  });

  it('sequence id tiền tố GS-01evil không tính phủ (gate P6.3.3)', () => {
    const fake = {
      id: 'GS_crusher_GS-01evil',
      title: 'fake',
      requirement: [],
      tags: [],
      setup: [],
      steps: [],
      teardown: [],
    };
    const r = computeCoverage({
      universe: {
        ...universe,
        sequences: [
          {
            id: 'crusher',
            na: {
              'GS-02': 'x', 'GS-03': 'x', 'GS-04': 'x',
              'GS-05': 'x', 'GS-06': 'x', 'GS-07': 'x',
            },
          },
        ],
      },
      tests: [fake],
      evidence: [
        { id: fake.id, status: 'PASS', requirement: [], expectations: [], traceEvents: [] },
      ],
      config: DEFAULT_VERIFY_CONFIG,
    });
    const seq = r.kinds.find((k) => k.kind === 'sequence');
    expect(seq?.items[0]?.projected).toBe(false);
    expect(seq?.items[0]?.proven).toBe(false);
  });

  it('CSV BOM + hàng noData alarm', () => {
    const r = computeCoverage({
      universe,
      tests: [test1],
      evidence: [],
      config: DEFAULT_VERIFY_CONFIG,
    });
    const csv = coverageToCsv(r.kinds);
    expect(csv.startsWith('\uFEFFkind,id,label')).toBe(true);
    expect(csv).toContain('alarm,,noData (sau M6 (chưa xếp phase))');
    expect(csv).toContain('ce,CE-001×E-01');
  });

  it('parseEvidenceResults dạng lạ → null', () => {
    expect(parseEvidenceResults(null)).toBeNull();
    expect(parseEvidenceResults({ tests: 'x' })).toBeNull();
    expect(parseEvidenceResults({ tests: [] })).toEqual([]);
  });
});
