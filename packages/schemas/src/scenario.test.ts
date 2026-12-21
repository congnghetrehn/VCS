// Test schema thư viện kịch bản (M6 §9.1, P6.3.1).
import { describe, expect, it } from 'vitest';

import { VF_CATALOG } from './diagnostics-catalog.js';
import {
  DEFAULT_SCENARIO_SETS,
  isCoreTemplateId,
  scenarioSetsFileSchema,
  scenarioTemplateSchema,
} from './scenario.js';

const base = {
  kind: 'template',
  id: 'core.motor.trip_overload',
  version: 1,
  title: { vi: 'Motor trip khi quá tải', en: 'Motor trips on overload' },
  category: 'equipment/motor',
  severity: 'major',
  tags: ['interlock', 'fat'],
  applicability: { models: ['motor_dol'], rolesRequired: ['runCmd', 'runFb'] },
  parameters: [{ name: 'responseMs', type: 'duration', default: '2s' }],
  steps: [{ inject: { equipment: '${eq}', fault: 'overload' } }],
  expect: [{ within: '${responseMs}', assert: '$${eq}.runCmd == false' }],
};

describe('scenarioTemplateSchema (P6.3.1)', () => {
  it('parse template hợp lệ + điền mặc định', () => {
    const t = scenarioTemplateSchema.parse(base);
    expect(t.generates).toBe('perEquipment');
    expect(t.applicability.faultsRequired).toEqual([]);
    expect(t.parameters[0]?.required).toBe(false);
    expect(isCoreTemplateId(t.id)).toBe(true);
  });

  it('khóa lạ bị từ chối (strict, không nuốt im lặng)', () => {
    expect(scenarioTemplateSchema.safeParse({ ...base, bogus: 1 }).success).toBe(false);
    expect(
      scenarioTemplateSchema.safeParse({ ...base, steps: [{ script: 'rm -rf' }] }).success,
    ).toBe(false);
  });

  it('id lõi sai dạng core.<category>.<name> bị từ chối', () => {
    expect(scenarioTemplateSchema.safeParse({ ...base, id: 'core.motor' }).success).toBe(false);
    expect(scenarioTemplateSchema.safeParse({ ...base, id: 'Core.Motor.Trip' }).success).toBe(
      false,
    );
  });

  it('template rỗng không unavailable bị từ chối; unavailable có steps bị từ chối', () => {
    expect(scenarioTemplateSchema.safeParse({ ...base, steps: [], expect: [] }).success).toBe(
      false,
    );
    const unavailable = {
      ...base,
      id: 'core.sequence.group_start',
      steps: [],
      expect: [],
      unavailable: { phase: 'P6.3.2', reason: { vi: 'Chờ sequence', en: 'Waiting' } },
    };
    expect(scenarioTemplateSchema.safeParse(unavailable).success).toBe(true);
    expect(
      scenarioTemplateSchema.safeParse({ ...unavailable, steps: base.steps }).success,
    ).toBe(false);
  });

  it('tham số trùng tên / required+default bị từ chối', () => {
    expect(
      scenarioTemplateSchema.safeParse({
        ...base,
        parameters: [
          { name: 'a', type: 'number' },
          { name: 'a', type: 'number' },
        ],
      }).success,
    ).toBe(false);
    expect(
      scenarioTemplateSchema.safeParse({
        ...base,
        parameters: [{ name: 'a', type: 'number', required: true, default: 1 }],
      }).success,
    ).toBe(false);
  });

  it('action nguyên thủy đóng + khối if lồng nhau', () => {
    const t = scenarioTemplateSchema.parse({
      ...base,
      steps: [
        { action: 'startEquipment', equipment: '${eq}' },
        { if: 'binding.faultTag', steps: [{ log: 'có faultTag' }] },
      ],
    });
    expect(t.steps).toHaveLength(2);
    expect(
      scenarioTemplateSchema.safeParse({
        ...base,
        steps: [{ action: 'runScript', equipment: '${eq}' }],
      }).success,
    ).toBe(false);
  });

  it('perPermissive cần variants', () => {
    expect(
      scenarioTemplateSchema.safeParse({ ...base, generates: 'perPermissive' }).success,
    ).toBe(false);
  });
});

describe('scenarioSetsFileSchema + VF catalog (P6.3.1)', () => {
  it('set mặc định smoke/regression/fat/sat là truy vấn tag', () => {
    expect(DEFAULT_SCENARIO_SETS.map((s) => s.id)).toEqual(['smoke', 'regression', 'fat', 'sat']);
    for (const s of DEFAULT_SCENARIO_SETS) expect(s.tagsAny).toEqual([s.id]);
  });

  it('trùng id set bị từ chối', () => {
    expect(
      scenarioSetsFileSchema.safeParse({
        schemaVersion: 1,
        sets: [{ id: 'fat' }, { id: 'fat' }],
      }).success,
    ).toBe(false);
  });

  it('VF catalog đủ mã E001–E021/W001–W008 kèm hint (P6.3.6 thêm E018–E021/W008)', () => {
    expect(VF_CATALOG.codes()).toEqual([
      'VF-E001',
      'VF-E002',
      'VF-E003',
      'VF-E004',
      'VF-E005',
      'VF-E006',
      'VF-E007',
      'VF-E008',
      'VF-E009',
      'VF-E010',
      'VF-E011',
      'VF-E012',
      'VF-E013',
      'VF-E014',
      'VF-E015',
      'VF-E016',
      'VF-E017',
      'VF-E018',
      'VF-E019',
      'VF-E020',
      'VF-E021',
      'VF-W001',
      'VF-W002',
      'VF-W003',
      'VF-W004',
      'VF-W005',
      'VF-W006',
      'VF-W007',
      'VF-W008',
    ]);
    for (const [, info] of VF_CATALOG.entries()) expect(info.hint).toBeTruthy();
  });
});
