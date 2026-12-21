// Fixture group-line chạy thật (M6 §9.4, P6.3.2 Q3): generator GS sinh
// 7 test từ examples/group-line (SoftPlc logic nhóm thật) — mỗi ca PASS
// thật và đối chứng FAIL vật lý (bỏ/chặn tác nhân) phải FAIL do kỳ vọng,
// không ERROR. Crusher không bindings groups → 7/7 UNBOUND.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { parseSequenceYaml, validateSequence } from '@vcs/analysis';
import { loadProject, nodeFS } from '@vcs/project';
import { bindingsSchema, equipmentFileSchema, sequenceSchema, tagsFileSchema } from '@vcs/schemas';
import {
  TestExecutor,
  coreScenarioEntries,
  generateSequenceTests,
  loadTestFile,
  type LoadedTest,
  type TestStep,
} from '@vcs/testing';

import { createProjectSimulationFactory } from './test.js';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
const GROUP_DIR = join(ROOT, 'examples', 'group-line');
const CRUSHER_DIR = join(ROOT, 'examples', 'crusher-sequence');

function loadGroupLine() {
  const seq = sequenceSchema.parse(
    parseYaml(readFileSync(join(GROUP_DIR, 'sequences', 'group_line.yaml'), 'utf8')) as unknown,
  );
  const equipment = equipmentFileSchema.parse(
    parseYaml(readFileSync(join(GROUP_DIR, 'plant', 'equipment.yaml'), 'utf8')) as unknown,
  );
  const bindings = bindingsSchema.parse(
    parseYaml(readFileSync(join(GROUP_DIR, 'tests', 'bindings.yaml'), 'utf8')) as unknown,
  );
  const entry = coreScenarioEntries().find((e) => e.template.id === 'core.sequence.group_start');
  const result = generateSequenceTests(seq, {
    equipment,
    bindings,
    template: {
      id: 'core.sequence.group_start',
      version: entry?.template.version ?? 2,
      hash: entry?.hash ?? '',
    },
  });
  return { seq, equipment, bindings, result };
}

async function runOne(yaml: string, mutate?: (t: LoadedTest) => void) {
  const loaded = loadTestFile(yaml, 'gs.test.yaml', { stepMs: 100 });
  expect(loaded.program, JSON.stringify(loaded.diagnostics)).toBeDefined();
  const program = loaded.program as NonNullable<typeof loaded.program>;
  const test = program.tests[0] as LoadedTest;
  mutate?.(test);
  const model = await loadProject(nodeFS(GROUP_DIR));
  const factory = createProjectSimulationFactory(GROUP_DIR, model);
  const host = await factory.createHost({ seed: 1 });
  const executor = new TestExecutor({ host, config: program.config });
  return executor.runTest(test, program.suite);
}

const COUNTERS: Record<string, { note: string; mutate: (t: LoadedTest) => void }> = {
  'GS-01': {
    note: 'chặn permissive thì nhóm không start',
    mutate: (t) => {
      t.setup = [...t.setup, { set: { PERM_OK: false } }];
    },
  },
  'GS-02': {
    note: 'không mất feedback thì không fault/abort',
    mutate: (t) => {
      // Inject mất feedback nằm ở setup của GS-02.
      t.setup = t.setup.filter((s: TestStep) => !('inject' in s));
      t.steps = t.steps.filter((s: TestStep) => !('inject' in s));
    },
  },
  'GS-03': {
    note: 'không lệnh stop nhóm thì nhóm không dừng',
    mutate: (t) => {
      t.steps = t.steps.filter(
        (s: TestStep) => !('pulse' in s && s.pulse.tag === 'GRP_STOP'),
      );
    },
  },
  'GS-04': {
    note: 'không trip thì thượng nguồn không dừng',
    mutate: (t) => {
      t.steps = t.steps.filter((s: TestStep) => !('inject' in s));
    },
  },
  'GS-05': {
    note: 'không chặn permissive thì start được ngay',
    mutate: (t) => {
      t.steps = t.steps.filter(
        (s: TestStep) => !('set' in s && s.set['PERM_OK'] === false),
      );
    },
  },
  'GS-06': {
    note: 'không E-stop thì nhóm không dừng',
    mutate: (t) => {
      t.steps = t.steps.filter(
        (s: TestStep) => !('set' in s && s.set['ESTOP_OK'] === false),
      );
    },
  },
  'GS-07': {
    note: 'không reset thì start lại vẫn bị khóa',
    mutate: (t) => {
      const pulses = t.steps.filter(
        (s: TestStep) => 'pulse' in s && s.pulse.tag === 'GRP_RESET',
      );
      // Chỉ bỏ pulse reset (giữ start): pulse reset là pulse GRP_RESET duy nhất.
      t.steps = t.steps.filter((s: TestStep) => !pulses.includes(s));
    },
  },
};

describe('fixture group-line GS-01…07 (SoftPlc thật)', () => {
  it('sequence validate sạch + 7/7 generated', () => {
    const { seq, equipment, bindings, result } = loadGroupLine();
    const tags = tagsFileSchema.parse(
      parseYaml(readFileSync(join(GROUP_DIR, 'tags', 'tags.yaml'), 'utf8')) as unknown,
    ).tags;
    expect(validateSequence(seq, { equipment, bindings, tags })).toEqual([]);
    expect(result.cases.map((c) => c.status)).toEqual(Array(7).fill('generated'));
  });

  it.each(['GS-01', 'GS-02', 'GS-03', 'GS-04', 'GS-05', 'GS-06', 'GS-07'])(
    '%s PASS thật + đối chứng FAIL vật lý',
    async (gsCase) => {
      const { result } = loadGroupLine();
      const c = result.cases.find((x) => x.case === gsCase);
      expect(c?.status).toBe('generated');
      const yaml = c?.yaml as string;
      const pass = await runOne(yaml);
      expect(
        pass.status,
        `${gsCase}: ${JSON.stringify(pass.expectations)} ${JSON.stringify(pass.error)}`,
      ).toBe('PASS');
      const counter = COUNTERS[gsCase] as { note: string; mutate: (t: LoadedTest) => void };
      const fail = await runOne(yaml, counter.mutate);
      expect(
        fail.status,
        `${gsCase} đối chứng (${counter.note}): ${JSON.stringify(fail.error)}`,
      ).toBe('FAIL');
      expect(fail.expectations.some((e) => e.status === 'fail')).toBe(true);
    },
    60_000,
  );

  it('crusher: sequence parse/validate sạch, GS 7/7 UNBOUND thiếu bindings groups', () => {
    const parsed = parseSequenceYaml(
      readFileSync(join(CRUSHER_DIR, 'sequences', 'crusher.yaml'), 'utf8'),
      'sequences/crusher.yaml',
    );
    expect(parsed.diagnostics).toEqual([]);
    const seq = parsed.sequence as NonNullable<typeof parsed.sequence>;
    expect(seq.group).toEqual(['FN01', 'OP01', 'BC03', 'BC02', 'BC01', 'CR01', 'AF01']);
    expect(seq.materialPath).toEqual(['AF01', 'CR01', 'BC01', 'BC02', 'BC03', 'BIN01']);
    const equipment = equipmentFileSchema.parse(
      parseYaml(readFileSync(join(CRUSHER_DIR, 'plant', 'equipment.yaml'), 'utf8')) as unknown,
    );
    const bindings = bindingsSchema.parse(
      parseYaml(readFileSync(join(CRUSHER_DIR, 'tests', 'bindings.yaml'), 'utf8')) as unknown,
    );
    expect(bindings.groups).toEqual({});
    const result = generateSequenceTests(seq, { equipment, bindings });
    expect(result.cases.every((c) => c.status === 'unbound' && c.code === 'SEQ-W001')).toBe(true);
    expect(result.cases[0]?.reason).toContain('bindings groups.crusher_line');
  });
});
