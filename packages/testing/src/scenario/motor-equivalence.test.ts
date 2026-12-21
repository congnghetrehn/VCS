// Di trú 7 họ motor M.* → template core.motor.* (M6 §9.1, P6.3.1):
// expand template trên crusher-sequence thật phải cho cùng tập test id,
// cùng hash thân test và cùng byte thân test như generator cũ
// generateMotorTests. Khác biệt cố ý duy nhất: header GENERATED và dòng
// provenance `generated:` (source scenario + version/hash template thay
// source motor) — hai dòng đó bị loại trước khi so byte, và giới hạn này
// ghi ở docs/STATE.md/§57 + OQ tầng B.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  bindingsSchema,
  equipmentFileSchema,
  tagsFileSchema,
  type EquipmentInstance,
} from '@vcs/schemas';

import {
  buildMotorTestFile,
  canonicalJson,
  generateMotorTests,
  serializeGeneratedTestFile,
  type GeneratedTest,
} from '../ce/index.js';
import { coreScenarioEntries } from './core.js';
import { expandScenarioTemplate } from './expand.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const DEMO = join(ROOT, 'examples', 'crusher-sequence');
const MOTOR_TEMPLATES = [
  'core.motor.start_stop',
  'core.motor.start_inhibit',
  'core.motor.trip_overload',
  'core.motor.no_feedback',
  'core.motor.local_mode',
  'core.motor.abort_starting',
  'core.motor.contactor_stuck',
];

function loadCrusher(): {
  tags: ReturnType<typeof tagsFileSchema.parse>['tags'];
  equipment: EquipmentInstance[];
  bindings: ReturnType<typeof bindingsSchema.parse>;
} {
  const tags = tagsFileSchema.parse(
    parseYaml(readFileSync(join(DEMO, 'tags', 'tags.yaml'), 'utf8')),
  ).tags;
  const equipment = equipmentFileSchema.parse(
    parseYaml(readFileSync(join(DEMO, 'plant', 'equipment.yaml'), 'utf8')),
  );
  const bindings = bindingsSchema.parse(
    parseYaml(readFileSync(join(DEMO, 'tests', 'bindings.yaml'), 'utf8')),
  );
  return { tags, equipment, bindings };
}

/** Thân test không provenance — thứ phải tương đương byte/hash. */
function bodyOf(t: GeneratedTest): Record<string, unknown> {
  return {
    id: t.id,
    title: t.title,
    requirement: t.requirement,
    isolation: t.isolation,
    setup: t.setup,
    steps: t.steps,
    teardown: t.teardown,
  };
}

function bodyHash(t: GeneratedTest): string {
  return createHash('sha256').update(canonicalJson(bodyOf(t))).digest('hex');
}

/** Byte file bỏ header GENERATED + dòng generated: (provenance cố ý khác). */
function bodyBytes(yaml: string): string {
  return yaml
    .split('\n')
    .filter((l) => !l.startsWith('# GENERATED') && !l.trimStart().startsWith('generated:'))
    .join('\n');
}

describe('motor di trú — tương đương trên crusher-sequence', () => {
  const { tags, equipment, bindings } = loadCrusher();
  const motors = equipment.filter((e) =>
    ['motor_dol', 'motor_vfd', 'conveyor_simple'].includes(e.model),
  );

  it('7 thiết bị motor crusher', () => {
    expect(motors.map((e) => e.id).sort()).toEqual([
      'AF01', 'BC01', 'BC02', 'BC03', 'CR01', 'FN01', 'OP01',
    ]);
  });

  it.each(motors.map((e) => [e.id, e] as const))(
    '%s: id + hash thân + byte thân khớp generator cũ',
    (_id, eq) => {
      const old = generateMotorTests(eq, bindings, { tags, equipment });
      const entries = coreScenarioEntries().filter((e) =>
        MOTOR_TEMPLATES.includes(e.template.id),
      );
      expect(entries).toHaveLength(7);
      const fresh: GeneratedTest[] = [];
      for (const entry of entries) {
        const r = expandScenarioTemplate(entry.template, eq, {
          tags,
          equipment,
          bindings,
        });
        fresh.push(...r.tests);
      }
      const oldById = new Map(old.tests.map((t) => [t.id, t]));
      const newById = new Map(fresh.map((t) => [t.id, t]));
      expect([...newById.keys()].sort()).toEqual([...oldById.keys()].sort());
      for (const [id, oldTest] of oldById) {
        const newTest = newById.get(id) as GeneratedTest;
        expect(bodyHash(newTest), id).toBe(bodyHash(oldTest));
        expect(canonicalJson(bodyOf(newTest)), id).toBe(canonicalJson(bodyOf(oldTest)));
      }
      const oldYaml = serializeGeneratedTestFile(
        buildMotorTestFile(eq.id, old.tests, bindings),
        `tests/bindings.yaml#${eq.id}`,
      );
      const newYaml = serializeGeneratedTestFile(
        buildMotorTestFile(eq.id, fresh, bindings),
        `tests/bindings.yaml#${eq.id}`,
      );
      expect(bodyBytes(newYaml)).toBe(bodyBytes(oldYaml));
      // Và khớp file generated đã commit trên đĩa (ground truth P3.7).
      const committed = readFileSync(
        join(DEMO, 'tests', 'generated', 'motor', `${eq.id}.test.yaml`),
        'utf8',
      );
      expect(bodyBytes(newYaml)).toBe(bodyBytes(committed));
    },
  );

  it('AF01 (motor_vfd): mẫu không áp dụng là UNBOUND có lý do, không sinh giả', () => {
    const af01 = motors.find((e) => e.id === 'AF01') as EquipmentInstance;
    for (const id of ['core.motor.trip_overload', 'core.motor.no_feedback', 'core.motor.contactor_stuck']) {
      const entry = coreScenarioEntries().find((e) => e.template.id === id);
      const r = expandScenarioTemplate(entry?.template as never, af01, {
        tags,
        equipment,
        bindings,
      });
      expect(r.tests, id).toEqual([]);
      expect(r.unbound.length, id).toBeGreaterThan(0);
      expect(r.unbound[0]?.code).toBe('VF-E004');
    }
  });
});
