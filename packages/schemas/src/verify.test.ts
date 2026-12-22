// Schema verify.yaml/manifest strict (M6 §9.2/§9.5, P6.3.3 commit 1).
import { describe, expect, it } from 'vitest';

import { VF_CATALOG } from './diagnostics-catalog.js';
import {
  COVERAGE_KINDS,
  DEFAULT_VERIFY_CONFIG,
  generateApplyBodySchema,
  generateOptionsSchema,
  generatedManifestJsonSchema,
  generatedManifestSchema,
  verifyConfigJsonSchema,
  verifyConfigSchema,
} from './verify.js';

const HASH = 'a'.repeat(64);

describe('verify config schema', () => {
  it('mặc định: skipExact, ngưỡng rỗng, gate warn, mutation không ngưỡng', () => {
    expect(DEFAULT_VERIFY_CONFIG).toEqual({
      schemaVersion: 1,
      generation: { dedupe: 'skipExact', sets: [] },
      coverage: { thresholds: {}, gate: { mode: 'warn', requiredSets: [], allowUnbound: true, requireGeneratedFresh: false } },
      // P6.3.12 Q2=A: mutation.minScore vắng = không chặn gate.
      mutation: {},
    });
  });

  it('đủ ngưỡng 7 loại + gate khai báo sẵn', () => {
    const r = verifyConfigSchema.safeParse({
      schemaVersion: 1,
      generation: { dedupe: 'keep', sets: ['fat'] },
      coverage: {
        thresholds: Object.fromEntries(COVERAGE_KINDS.map((k) => [k, 80])),
        gate: { mode: 'block', requiredSets: ['fat', 'regression'] },
      },
    });
    expect(r.success).toBe(true);
  });

  it('khóa lạ / ngưỡng ngoài 0..100 / loại lạ bị từ chối', () => {
    expect(
      verifyConfigSchema.safeParse({ schemaVersion: 1, la: true }).success,
    ).toBe(false);
    expect(
      verifyConfigSchema.safeParse({
        schemaVersion: 1,
        coverage: { thresholds: { ce: 101 } },
      }).success,
    ).toBe(false);
    expect(
      verifyConfigSchema.safeParse({
        schemaVersion: 1,
        coverage: { thresholds: { khongCo: 10 } },
      }).success,
    ).toBe(false);
    expect(
      verifyConfigSchema.safeParse({ schemaVersion: 2 }).success,
    ).toBe(false);
  });

  it('JSON Schema xuất được', () => {
    expect(JSON.stringify(verifyConfigJsonSchema)).toContain('schemaVersion');
    expect(JSON.stringify(generatedManifestJsonSchema)).toContain('entries');
  });
});

describe('generated manifest schema', () => {
  const entry = {
    path: 'tests/generated/scenario/CR01.test.yaml',
    recipe: {
      kind: 'template',
      equipmentId: 'CR01',
      templates: [{ id: 'core.motor.start_stop', version: 2, hash: HASH }],
    },
    fileHash: HASH,
    tests: [{ id: 'CR01_start_stop', signature: HASH, hash: HASH }],
  };

  it('recipe 4 loại hợp lệ, defaults điền', () => {
    const r = generatedManifestSchema.safeParse({
      schemaVersion: 1,
      entries: [
        entry,
        {
          path: 'tests/generated/sequence/crusher.test.yaml',
          recipe: {
            kind: 'sequence',
            sequenceId: 'crusher',
            sequenceHash: HASH,
            cases: ['GS-01'],
          },
          fileHash: HASH,
        },
        {
          path: 'tests/generated/ce.test.yaml',
          recipe: {
            kind: 'ce',
            matrixPath: 'tests/ce-matrix.normalized.yaml',
            matrixHash: HASH,
          },
          fileHash: HASH,
        },
        {
          path: 'tests/generated/motor/CR01.test.yaml',
          recipe: { kind: 'legacy-motor', equipmentId: 'CR01' },
          fileHash: HASH,
        },
      ],
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.entries[0]?.recipe.kind).toBe('template');
      expect(r.data.entries[1]?.tests).toEqual([]);
    }
  });

  it('đường ngoài tests/generated, hash sai, trùng path, khóa lạ bị từ chối', () => {
    const bad = (mut: (e: Record<string, unknown>) => void) => {
      const e = structuredClone(entry) as unknown as Record<string, unknown>;
      mut(e);
      return generatedManifestSchema.safeParse({
        schemaVersion: 1,
        entries: [e],
      }).success;
    };
    expect(bad((e) => { e['path'] = 'tests/manual/x.test.yaml'; })).toBe(false);
    expect(bad((e) => { e['path'] = 'tests/generated/../x.test.yaml'; })).toBe(false);
    expect(bad((e) => { e['fileHash'] = 'xyz'; })).toBe(false);
    expect(bad((e) => { e['la'] = 1; })).toBe(false);
    expect(
      generatedManifestSchema.safeParse({
        schemaVersion: 1,
        entries: [entry, entry],
      }).success,
    ).toBe(false);
  });
});

describe('generate options/apply + mã VF mới', () => {
  it('options mặc định 3 nguồn, destination generated', () => {
    const r = generateOptionsSchema.parse({});
    expect(r.sources).toEqual({ templates: true, sequences: true, ce: true });
    expect(r.destination).toBe('generated');
  });

  it('apply mặc định không tick ghi đè/xóa (Q1)', () => {
    const r = generateApplyBodySchema.parse({ options: {}, token: 't' });
    expect(r.overwrite).toEqual([]);
    expect(r.delete).toEqual([]);
  });

  it('VF-E010/E011/W003/W004 đăng ký đúng mức', () => {
    expect(VF_CATALOG.get('VF-E010')?.severity).toBe('error');
    expect(VF_CATALOG.get('VF-E011')?.severity).toBe('error');
    expect(VF_CATALOG.get('VF-W003')?.severity).toBe('warning');
    expect(VF_CATALOG.get('VF-W004')?.severity).toBe('warning');
  });
});
