// Unit lõi equivalence (P6.3.11 commit 2): parse/chuẩn hóa spec
// §9.7, schema strict, serialize/hash tất định, validate EQ-*.
import { describe, expect, it } from 'vitest';
import {
  equivalenceHash,
  matchGlob,
  parseEquivalenceYaml,
  serializeEquivalence,
  validateEquivalence,
} from './equivalence.js';

const SPEC_YAML = `
id: eq_cooler_migration
reference: { controller: PLC_OLD }
candidate: { controller: PLC1 }
inputs: { mode: openLoopReplay, source: { recording: rec_2026_001 } }
compare:
  tags: [ "*_RUN_CMD", "CR01_*_SP", "ALM_*" ]
  analogTolerance: { abs: 0.5, rel: 0.01 }
  timeToleranceMs: 100
  ignore: [ "*_DIAG*" ]
  warmupMs: 2000
`;

const REC_YAML = `
schemaVersion: 1
id: eq_crusher
title: Crusher logic mới
reference: { kind: recording-trace, recording: rec-1 }
candidate: { kind: controller, controller: PLC1 }
inputs: { mode: openLoop, source: { recording: rec-1 } }
compare: { tags: ["*_RUN_CMD"], timeToleranceMs: 100 }
acceptance: { minScorePercent: 95 }
`;

describe('parseEquivalenceYaml', () => {
  it('chuẩn hóa dạng tắt spec §9.7 (controller/openLoopReplay)', () => {
    const r = parseEquivalenceYaml(SPEC_YAML, 'verify/equivalence/eq.yaml');
    expect(r.diagnostics).toEqual([]);
    expect(r.definition?.reference).toEqual({ kind: 'controller', controller: 'PLC_OLD' });
    expect(r.definition?.candidate).toEqual({ kind: 'controller', controller: 'PLC1' });
    expect(r.definition?.inputs.mode).toBe('openLoop');
    expect(r.definition?.compare.analogTolerance).toEqual({ abs: 0.5, rel: 0.01 });
    expect(r.definition?.acceptance.minScorePercent).toBe(100);
  });

  it('khóa lạ bị chối EQ-E001 (strict)', () => {
    const r = parseEquivalenceYaml(`${REC_YAML}\nunknownKey: 1\n`, 'x.yaml');
    expect(r.definition).toBeUndefined();
    expect(r.diagnostics[0]?.code).toBe('EQ-E001');
  });

  it('tolerance âm / minScore >100 bị chối EQ-E001', () => {
    const bad = REC_YAML.replace('timeToleranceMs: 100', 'analogTolerance: { abs: -1 }');
    expect(parseEquivalenceYaml(bad, 'x.yaml').diagnostics[0]?.code).toBe('EQ-E001');
    const bad2 = REC_YAML.replace('minScorePercent: 95', 'minScorePercent: 101');
    expect(parseEquivalenceYaml(bad2, 'x.yaml').diagnostics[0]?.code).toBe('EQ-E001');
  });

  it('YAML hỏng EQ-E001 kèm file', () => {
    const r = parseEquivalenceYaml('id: [', 'verify/equivalence/bad.yaml');
    expect(r.diagnostics[0]?.code).toBe('EQ-E001');
    expect(r.diagnostics[0]?.file).toBe('verify/equivalence/bad.yaml');
  });

  it('serialize tất định + parse lại bằng nhau + hash ổn định', () => {
    const def = parseEquivalenceYaml(REC_YAML, 'x.yaml').definition;
    expect(def).toBeDefined();
    const text = serializeEquivalence(def as NonNullable<typeof def>);
    const again = parseEquivalenceYaml(text, 'x.yaml');
    expect(again.definition).toEqual(def);
    expect(serializeEquivalence(again.definition as NonNullable<typeof def>)).toBe(text);
    expect(equivalenceHash(def as NonNullable<typeof def>)).toMatch(/^[0-9a-f]{64}$/);
    expect(equivalenceHash(again.definition as NonNullable<typeof def>)).toBe(
      equivalenceHash(def as NonNullable<typeof def>),
    );
  });
});

describe('validateEquivalence', () => {
  const ctx = {
    controllers: ['PLC1', 'PLC_OLD'],
    recordings: ['rec-1', 'rec_2026_001'],
    testSets: ['smoke'],
    tags: ['CR01_RUN_CMD', 'CR01_DIAG_X', 'ALM_HIGH', 'CT01'],
  };

  it('định nghĩa recording-trace hợp lệ, resolve glob trừ ignore', () => {
    const def = parseEquivalenceYaml(REC_YAML, 'x.yaml').definition as NonNullable<
      ReturnType<typeof parseEquivalenceYaml>['definition']
    >;
    const r = validateEquivalence(def, 'x.yaml', ctx);
    expect(r.diagnostics).toEqual([]);
    expect(r.resolvedTags).toEqual(['CR01_RUN_CMD']);
  });

  it('tự so cùng controller EQ-E003', () => {
    const def = parseEquivalenceYaml(
      SPEC_YAML.replace('PLC_OLD', 'PLC1'),
      'x.yaml',
    ).definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    const r = validateEquivalence(def, 'x.yaml', ctx);
    expect(r.diagnostics.map((d) => d.code)).toContain('EQ-E003');
  });

  it('glob không khớp EQ-E004; ignore nuốt hết EQ-E004', () => {
    const def = parseEquivalenceYaml(
      REC_YAML.replace('"*_RUN_CMD"', '"ZZZ_*"'),
      'x.yaml',
    ).definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(validateEquivalence(def, 'x.yaml', ctx).diagnostics.map((d) => d.code)).toContain(
      'EQ-E004',
    );
    const def2 = parseEquivalenceYaml(
      REC_YAML.replace('tags: ["*_RUN_CMD"]', 'tags: ["*_RUN_CMD"], ignore: ["*"]'),
      'x.yaml',
    ).definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(validateEquivalence(def2, 'x.yaml', ctx).diagnostics.map((d) => d.code)).toContain(
      'EQ-E004',
    );
  });

  it('tham chiếu treo controller/recording/testSet EQ-E005', () => {
    const def = parseEquivalenceYaml(REC_YAML.replaceAll('rec-1', 'rec-x'), 'x.yaml')
      .definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(validateEquivalence(def, 'x.yaml', ctx).diagnostics.map((d) => d.code)).toContain(
      'EQ-E005',
    );
    const def2 = parseEquivalenceYaml(
      SPEC_YAML.replace('PLC_OLD', 'PLC_GONE'),
      'x.yaml',
    ).definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(validateEquivalence(def2, 'x.yaml', ctx).diagnostics.map((d) => d.code)).toContain(
      'EQ-E005',
    );
  });

  it('tổ hợp sai: recording-trace + testSet/khác recording EQ-E002; closedLoop recording-trace hợp lệ', () => {
    const a = parseEquivalenceYaml(
      REC_YAML.replace('source: { recording: rec-1 }', 'source: { testSet: smoke }'),
      'x.yaml',
    ).definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(validateEquivalence(a, 'x.yaml', ctx).diagnostics.map((d) => d.code)).toContain(
      'EQ-E002',
    );
    const b = parseEquivalenceYaml(REC_YAML.replace('mode: openLoop', 'mode: closedLoop'), 'x.yaml')
      .definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(
      validateEquivalence(b, 'x.yaml', ctx).diagnostics.filter((d) => d.severity === 'error'),
    ).toEqual([]);
    const c = parseEquivalenceYaml(
      REC_YAML.replace('source: { recording: rec-1 }', 'source: { recording: rec_2026_001 }'),
      'x.yaml',
    ).definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(validateEquivalence(c, 'x.yaml', ctx).diagnostics.map((d) => d.code)).toContain(
      'EQ-E002',
    );
  });

  it('glob chứa regex bị chối EQ-E002; matchGlob * và ?', () => {
    expect(matchGlob('*_RUN_CMD', 'CR01_RUN_CMD')).toBe(true);
    expect(matchGlob('CR0?_RUN_CMD', 'CR01_RUN_CMD')).toBe(true);
    expect(matchGlob('CR0?_RUN_CMD', 'CR011_RUN_CMD')).toBe(false);
    const def = parseEquivalenceYaml(REC_YAML.replace('"*_RUN_CMD"', '"CR[01]_*"'), 'x.yaml')
      .definition as NonNullable<ReturnType<typeof parseEquivalenceYaml>['definition']>;
    expect(validateEquivalence(def, 'x.yaml', ctx).diagnostics.map((d) => d.code)).toContain(
      'EQ-E002',
    );
  });
});
