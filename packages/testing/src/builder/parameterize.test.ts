// Unit tham số hóa — @vcs/testing (M6 §9.3, P6.3.4 Q3=A).
import { describe, expect, it } from 'vitest';
import {
  collectLiteralOccurrences,
  parameterizeTest,
  suggestApplicability,
  type ParameterizeInput,
} from './parameterize.js';

const TEST = {
  id: 'CR01-TRIP',
  title: 'CR01 trip quá tải',
  setup: [{ set: { ESTOP_OK: true } }],
  steps: [
    { inject: { equipment: 'CR01', fault: 'overload' } },
    { wait: 500 },
    {
      expect: [
        { within: 2000, assert: '$CR01.runFb == false' },
        { within: 2000, assert: '$CR01.runCmd == false' },
      ],
    },
  ],
  teardown: [{ clearFault: 'all' }],
};

function baseInput(overrides?: Partial<ParameterizeInput>): ParameterizeInput {
  return {
    test: structuredClone(TEST),
    sourceFile: 'tests/manual/cr01.test.yaml',
    id: 'project.motor.trip_custom',
    title: { vi: 'Trip tùy biến', en: 'Custom trip' },
    category: 'equipment/motor',
    severity: 'major',
    equipmentId: 'CR01',
    applicability: {
      models: ['motor_dol'],
      rolesRequired: ['runCmd', 'runFb'],
      faultsRequired: ['overload'],
    },
    parameters: [
      {
        name: 'responseMs',
        type: 'duration',
        occurrences: ['steps[2].expect[0].within'],
        default: 2000,
        min: 100,
        max: 10000,
      },
    ],
    ...overrides,
  };
}

describe('collectLiteralOccurrences', () => {
  it('quét literal + suy kiểu duration/equipment/tag', () => {
    const occ = collectLiteralOccurrences(TEST, {
      equipmentIds: new Set(['CR01']),
      tagNames: new Set(['ESTOP_OK']),
    });
    const byPath = new Map(occ.map((o) => [o.path, o]));
    expect(byPath.get('steps[0].inject.equipment')?.suggestedType).toBe('equipment');
    expect(byPath.get('steps[0].inject.fault')?.value).toBe('overload');
    expect(byPath.get('steps[2].expect[0].within')?.suggestedType).toBe('duration');
    expect(byPath.get('setup[0].set.ESTOP_OK#key')?.suggestedType).toBe('tag');
    expect(byPath.get('steps[1].wait')?.value).toBe(500);
  });
});

describe('parameterizeTest', () => {
  it('tick từng lần: chỉ lần tick thành placeholder, lần còn lại giữ literal', () => {
    const result = parameterizeTest(baseInput());
    expect(result.diagnostics).toEqual([]);
    const yaml = result.yaml ?? '';
    expect(yaml).toContain('within: ${responseMs}');
    expect(yaml).toContain('within: 2000');
    // Thiết bị gốc tổng quát hóa.
    expect(yaml).toContain('equipment: ${eq}');
    expect(yaml).toContain('$${eq}.runFb');
    expect(result.template?.id).toBe('project.motor.trip_custom');
    expect(result.template?.parameters[0]).toMatchObject({
      name: 'responseMs',
      type: 'duration',
      default: 2000,
      min: 100,
      max: 10000,
    });
    expect(result.sourceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(yaml).toContain('CR01-TRIP');
  });

  it('cấm shadow core.* (VF-E002) và id sai dạng project.* (VF-E013)', () => {
    const core = parameterizeTest(baseInput({ id: 'core.motor.trip_custom' }));
    expect(core.template).toBeUndefined();
    expect(core.diagnostics.some((d) => d.code === 'VF-E002')).toBe(true);
    const bad = parameterizeTest(baseInput({ id: 'motor.trip' }));
    expect(bad.diagnostics.some((d) => d.code === 'VF-E013')).toBe(true);
  });

  it('tham số chưa tick / trùng tick / default ngoài min-max → VF-E013', () => {
    const noTick = parameterizeTest(
      baseInput({ parameters: [{ name: 'x', type: 'number', occurrences: [] }] }),
    );
    expect(noTick.diagnostics.some((d) => d.code === 'VF-E013')).toBe(true);
    const dup = parameterizeTest(
      baseInput({
        parameters: [
          { name: 'a', type: 'duration', occurrences: ['steps[1].wait'], default: 500 },
          { name: 'b', type: 'duration', occurrences: ['steps[1].wait'], default: 500 },
        ],
      }),
    );
    expect(dup.diagnostics.some((d) => d.message.includes('hai tham số'))).toBe(true);
    const range = parameterizeTest(
      baseInput({
        parameters: [
          {
            name: 'responseMs',
            type: 'duration',
            occurrences: ['steps[1].wait'],
            default: 50,
            min: 100,
            max: 1000,
          },
        ],
      }),
    );
    expect(range.diagnostics.some((d) => d.message.includes('ngoài [min, max]'))).toBe(true);
  });

  it('bước controller/run macro/ceCell chặn VF-E013 liệt kê', () => {
    const withRun = baseInput({
      test: {
        id: 'X',
        steps: [{ run: { macro: 'std.pressStart', args: { eq: 'CR01' } } }],
      },
    });
    const result = parameterizeTest(withRun);
    expect(result.template).toBeUndefined();
    expect(result.diagnostics.some((d) => d.message.includes("'run'"))).toBe(true);
    const withCe = baseInput({
      test: {
        id: 'X',
        steps: [{ log: 'hi' }],
        expect: [{ assert: 'A == true', ceCell: { cause: 'C1', effect: 'E1' } }],
      },
    });
    expect(
      parameterizeTest(withCe).diagnostics.some((d) => d.message.includes('ceCell')),
    ).toBe(true);
  });

  it('đổi tên khóa tag của set thành placeholder tham số tag', () => {
    const result = parameterizeTest(
      baseInput({
        parameters: [
          {
            name: 'estopTag',
            type: 'tag',
            occurrences: ['setup[0].set.ESTOP_OK#key'],
            default: 'ESTOP_OK',
          },
        ],
      }),
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.yaml).toContain('${estopTag}: true');
  });

  it('suggestApplicability suy model/role/fault từ test', () => {
    const suggestion = suggestApplicability(
      TEST,
      'CR01',
      new Map([
        [
          'CR01',
          {
            model: 'motor_dol',
            roles: new Set(['runCmd', 'runFb']),
            faults: new Set(['overload']),
            presets: new Set<string>(),
          },
        ],
      ]),
    );
    expect(suggestion.models).toEqual(['motor_dol']);
    expect(suggestion.rolesRequired).toEqual(['runCmd', 'runFb']);
    expect(suggestion.faultsRequired).toEqual(['overload']);
  });
});
