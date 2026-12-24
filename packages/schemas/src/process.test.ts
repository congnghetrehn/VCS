// Test schema process/equipment DSL strict + catalog PRC (P6.5.2 Q1/Q2).
import { describe, expect, it } from 'vitest';
import { PRC_CATALOG } from './diagnostics-catalog.js';
import {
  PROCESS_BLOCK_TYPES,
  equipmentModelSchema,
  processDiag,
  processGraphSchema,
} from './process.js';

describe('processGraphSchema strict', () => {
  it('đồ thị mẫu §11.1 parse đạt, đủ 23 khối catalog', () => {
    expect(PROCESS_BLOCK_TYPES).toHaveLength(23);
    const r = processGraphSchema.safeParse({
      version: 1,
      params: { k_bed: 1.2, tau_p: '4s' },
      blocks: [
        { id: 'p1', type: 'FirstOrderLag', in: 'dp1.out', params: { tau: '$tau_p' } },
      ],
      outputs: [{ name: 'underPressure1', from: 'p1.out', unit: 'mbar' }],
    });
    expect(r.success).toBe(true);
  });

  it('khóa lạ / khối ngoài catalog / số không hữu hạn bị từ chối', () => {
    expect(
      processGraphSchema.safeParse({
        version: 1,
        blocks: [{ id: 'a', type: 'Gain', in: '1', bogus: 1 }],
      }).success,
    ).toBe(false);
    expect(
      processGraphSchema.safeParse({
        version: 1,
        blocks: [{ id: 'a', type: 'PidController', in: '1' }],
      }).success,
    ).toBe(false);
    expect(
      processGraphSchema.safeParse({
        version: 1,
        blocks: [{ id: 'a', type: 'Gain', in: '1', params: { k: Number.NaN } }],
      }).success,
    ).toBe(false);
    expect(
      processGraphSchema.safeParse({
        version: 1,
        blocks: [{ id: 'a', type: 'Gain', in: '1', params: { k: Number.POSITIVE_INFINITY } }],
      }).success,
    ).toBe(false);
  });

  it('output thiếu unit vẫn parse schema (ngữ nghĩa PRC-E011 ở @vcs/process)', () => {
    const r = processGraphSchema.safeParse({
      version: 1,
      blocks: [{ id: 'a', type: 'Gain', in: '1' }],
      outputs: [{ name: 'y', from: 'a.out' }],
    });
    expect(r.success).toBe(true);
  });
});

describe('equipmentModelSchema strict', () => {
  const base = {
    kind: 'equipmentModelDsl',
    version: 1,
    id: 'demo_valve',
    title: { vi: 'Van mẫu', en: 'Demo valve' },
    roles: [
      { name: 'openCmd', kind: 'DO', dataType: 'Bool' },
      { name: 'openLs', kind: 'DI', dataType: 'Bool', output: 'posPct >= 99' },
    ],
    state: [{ name: 'posPct', type: 'number', init: 0 }],
    step: { equations: [{ set: 'posPct', expr: 'min(100, posPct + dtMs / 50)' }] },
    golden: {
      stepMs: 100,
      durationMs: 100,
      expect: [{ atMs: 0, values: { posPct: 2 } }],
      hash: 'a'.repeat(64),
    },
  };

  it('DSL mẫu parse đạt; khóa lạ/thiếu golden/hash sai bị từ chối', () => {
    expect(equipmentModelSchema.safeParse(base).success).toBe(true);
    expect(equipmentModelSchema.safeParse({ ...base, code: 'evil()' }).success).toBe(false);
    const noGolden: Record<string, unknown> = { ...base };
    delete noGolden.golden;
    expect(equipmentModelSchema.safeParse(noGolden).success).toBe(false);
    expect(
      equipmentModelSchema.safeParse({
        ...base,
        golden: { ...base.golden, hash: 'xyz' },
      }).success,
    ).toBe(false);
  });
});

describe('PRC_CATALOG', () => {
  it('E010 vòng đại số + E011 đơn vị đúng spec §11.1/§17, đủ E001…E011/W001…W003', () => {
    for (let i = 1; i <= 11; i += 1) {
      const code = `PRC-E${String(i).padStart(3, '0')}`;
      expect(PRC_CATALOG.has(code), code).toBe(true);
      expect(PRC_CATALOG.get(code)?.severity).toBe('error');
    }
    for (let i = 1; i <= 3; i += 1) {
      const code = `PRC-W${String(i).padStart(3, '0')}`;
      expect(PRC_CATALOG.get(code)?.severity).toBe('warning');
    }
    expect(PRC_CATALOG.get('PRC-E010')?.title).toContain('Vòng đại số');
    expect(PRC_CATALOG.get('PRC-E011')?.title).toContain('Đơn vị');
    const d = processDiag('PRC-E010', 'vòng a -> b -> a', 'plant/process.yaml');
    expect(d.code).toBe('PRC-E010');
    expect(d.hint).toBeTruthy();
  });
});
