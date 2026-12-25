// Lõi sinh hợp nhất + dedupe + drift (M6 §9.2, P6.3.3 commit 2) —
// ground truth crusher-sequence thật: ce/motor legacy khớp tái sinh.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  DEFAULT_VERIFY_CONFIG,
  equipmentFileSchema,
  generateOptionsSchema,
  tagsFileSchema,
  type GeneratedManifest,
} from '@vcs/schemas';

import { ceMatrixSchema } from '../ce/schema.js';
import { emptyBindings, loadBindings } from '../ce/bindings.js';
import type { CeMatrix } from '../ce/model.js';
import { coreScenarioEntries } from '../scenario/core.js';
import {
  buildCandidates,
  buildLegacyMotorCandidate,
  regenerateRecipe,
  type GenerateContext,
} from './generate-core.js';
import { classifyManifestDrift, planGeneration, type ExistingFile } from './plan.js';
import { parseExistingTests, sha256Hex, testSignature } from './signature.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const DEMO = join(ROOT, 'examples', 'crusher-sequence');

function crusherCtx(): GenerateContext {
  const tags = tagsFileSchema.parse(
    parseYaml(readFileSync(join(DEMO, 'tags', 'tags.yaml'), 'utf8')),
  ).tags;
  const equipment = equipmentFileSchema.parse(
    parseYaml(readFileSync(join(DEMO, 'plant', 'equipment.yaml'), 'utf8')),
  );
  const matrixText = readFileSync(
    join(DEMO, 'tests', 'ce-matrix.normalized.yaml'),
    'utf8',
  );
  const matrix = ceMatrixSchema.parse(parseYaml(matrixText)) as CeMatrix;
  const loaded = loadBindings(
    readFileSync(join(DEMO, 'tests', 'bindings.yaml'), 'utf8'),
    { tags, equipment, matrix },
    'tests/bindings.yaml',
  );
  return {
    entries: coreScenarioEntries(),
    equipment,
    tags,
    bindings: loaded.bindings ?? emptyBindings(),
    sequences: [],
    ce: {
      matrix,
      path: 'tests/ce-matrix.normalized.yaml',
      hash: createHash('sha256').update(matrixText, 'utf8').digest('hex'),
    },
  };
}

function existingGenerated(): ExistingFile[] {
  const out: ExistingFile[] = [];
  const walk = (dir: string, rel: string) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      if (name.isDirectory()) walk(join(dir, name.name), `${rel}/${name.name}`);
      else if (name.name.endsWith('.test.yaml')) {
        const path = `${rel}/${name.name}`;
        const text = readFileSync(join(dir, name.name), 'utf8');
        out.push({ path, text, tests: parseExistingTests(text, path).tests });
      }
    }
  };
  walk(join(DEMO, 'tests', 'generated'), 'tests/generated');
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

const MOTOR_TEMPLATES = [
  'core.motor.start_stop',
  'core.motor.start_inhibit',
  'core.motor.trip_overload',
  'core.motor.no_feedback',
  'core.motor.local_mode',
  'core.motor.abort_starting',
  'core.motor.contactor_stuck',
];

describe('chữ ký test', () => {
  it('loại id/title/requirement/tags/provenance/message, nhạy steps', () => {
    const base = {
      setup: [{ set: { A: true } }],
      steps: [{ expect: [{ within: 100, assert: 'A == true', message: 'x', requirement: ['R1'] }] }],
      teardown: [{ clearFault: 'all' }],
    };
    const renamed = {
      setup: [{ set: { A: true } }],
      steps: [{ expect: [{ within: 100, assert: 'A == true', message: 'khác', requirement: ['R2'] }] }],
      teardown: [{ clearFault: 'all' }],
    };
    expect(testSignature(base)).toBe(testSignature(renamed));
    expect(
      testSignature({ ...base, steps: [{ expect: [{ within: 200, assert: 'A == true' }] }] }),
    ).not.toBe(testSignature(base));
  });
});

describe('hợp nhất 3 nguồn trên crusher', () => {
  it('ce adoptable byte-identical, motor scenario mới, motor cũ superseded', () => {
    const ctx = crusherCtx();
    const options = generateOptionsSchema.parse({
      sources: { templates: true, sequences: false, ce: true },
      templateIds: MOTOR_TEMPLATES,
    });
    const built = buildCandidates(ctx, options, DEFAULT_VERIFY_CONFIG);
    expect(built.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const ce = built.files.find((f) => f.path === 'tests/generated/ce.test.yaml');
    expect(ce?.yaml).toBe(
      readFileSync(join(DEMO, 'tests', 'generated', 'ce.test.yaml'), 'utf8'),
    );
    const scenarioFiles = built.files.filter((f) =>
      f.path.startsWith('tests/generated/scenario/'),
    );
    expect(scenarioFiles).toHaveLength(7);

    const plan = planGeneration({
      ctx,
      candidates: built.files,
      existingGenerated: existingGenerated(),
      otherTests: [],
      dedupe: 'skipExact',
      destination: 'generated',
    });
    expect(plan.diagnostics).toEqual([]);
    const byPath = new Map(plan.files.map((f) => [f.path, f]));
    expect(byPath.get('tests/generated/ce.test.yaml')?.status).toBe('adoptable');
    for (const f of scenarioFiles) expect(byPath.get(f.path)?.status).toBe('new');
    const superseded = plan.files.filter((f) => f.status === 'superseded');
    expect(superseded).toHaveLength(7);
    expect(superseded.every((f) => f.needsDeleteTick)).toBe(true);
    // Không test nào bị skipExact oan: superseded loại khỏi pool.
    expect(plan.tests.some((t) => t.status === 'duplicate-skipped')).toBe(false);
  });

  it('recipe tái sinh byte-identical (template + ce + legacy-motor)', () => {
    const ctx = crusherCtx();
    const options = generateOptionsSchema.parse({
      sources: { templates: true, sequences: false, ce: true },
      templateIds: MOTOR_TEMPLATES,
      equipmentIds: ['CR01'],
    });
    const built = buildCandidates(ctx, options, DEFAULT_VERIFY_CONFIG);
    for (const file of built.files) {
      const regen = regenerateRecipe(ctx, file.recipe, file.path);
      expect(regen.file?.yaml, file.path).toBe(file.yaml);
    }
    const legacy = buildLegacyMotorCandidate(ctx, 'CR01');
    expect(legacy.file?.yaml).toBe(
      readFileSync(join(DEMO, 'tests', 'generated', 'motor', 'CR01.test.yaml'), 'utf8'),
    );
    const regenLegacy = regenerateRecipe(
      ctx,
      legacy.file?.recipe as never,
      legacy.file?.path as string,
    );
    expect(regenLegacy.file?.yaml).toBe(legacy.file?.yaml);
  });

  it('dedupe skipExact với test thủ công trùng nội dung; keep giữ', () => {
    const ctx = crusherCtx();
    const options = generateOptionsSchema.parse({
      sources: { templates: true, sequences: false, ce: false },
      templateIds: ['core.motor.start_stop'],
      equipmentIds: ['CR01'],
    });
    const built = buildCandidates(ctx, options, DEFAULT_VERIFY_CONFIG);
    const first = built.files[0]?.tests[0] as never as {
      id: string; title: string; requirement: string[]; setup: unknown[]; steps: unknown[]; teardown: unknown[];
    };
    const manual = [{
      id: 'manual_copy',
      title: 'bản tay',
      requirement: [],
      tags: [],
      setup: first.setup,
      steps: first.steps,
      teardown: first.teardown,
      path: 'tests/manual/copy.test.yaml',
    }];
    const skipped = planGeneration({
      ctx, candidates: built.files, existingGenerated: [], otherTests: manual,
      dedupe: 'skipExact', destination: 'generated',
    });
    expect(skipped.tests.filter((t) => t.status === 'duplicate-skipped')).toHaveLength(1);
    // Manifest phải ghi excludedTests để recipe tái sinh so byte đúng.
    const skippedFile = skipped.files.find((f) => f.excludedTests !== undefined);
    expect(skippedFile?.excludedTests).toHaveLength(1);
    expect(skippedFile?.excludedTests?.[0]?.id).toBe(
      skipped.tests.find((t) => t.status === 'duplicate-skipped')?.id,
    );
    const kept = planGeneration({
      ctx, candidates: built.files, existingGenerated: [], otherTests: manual,
      dedupe: 'keep', destination: 'generated',
    });
    expect(kept.tests.some((t) => t.status === 'duplicate-skipped')).toBe(false);
  });

  it('trùng id khác nội dung → VF-E011 chặn', () => {
    const ctx = crusherCtx();
    const options = generateOptionsSchema.parse({
      sources: { templates: true, sequences: false, ce: false },
      templateIds: ['core.motor.start_stop'],
      equipmentIds: ['CR01'],
    });
    const built = buildCandidates(ctx, options, DEFAULT_VERIFY_CONFIG);
    const first = built.files[0]?.tests[0];
    const clash = [{
      id: first?.id as string,
      title: 'khác',
      requirement: [],
      tags: [],
      setup: [],
      steps: [{ log: 'khác hẳn' }],
      teardown: [],
      path: 'tests/manual/clash.test.yaml',
    }];
    const plan = planGeneration({
      ctx, candidates: built.files, existingGenerated: [], otherTests: clash,
      dedupe: 'skipExact', destination: 'generated',
    });
    expect(plan.diagnostics.some((d) => d.code === 'VF-E011')).toBe(true);
  });

  it('phân loại stale/hand-edit/missing/orphan/unchanged', () => {
    const ctx = crusherCtx();
    const options = generateOptionsSchema.parse({
      sources: { templates: false, sequences: false, ce: true },
    });
    const built = buildCandidates(ctx, options, DEFAULT_VERIFY_CONFIG);
    const ce = built.files[0] as NonNullable<(typeof built.files)[number]>;
    const manifest: GeneratedManifest = {
      schemaVersion: 1,
      entries: [
        { path: ce.path, recipe: ce.recipe, fileHash: sha256Hex(ce.yaml), tests: [] },
        {
          path: 'tests/generated/scenario/GONE.test.yaml',
          recipe: { kind: 'legacy-motor', equipmentId: 'CR01', sets: [] },
          fileHash: sha256Hex('x'),
          tests: [],
        },
      ],
    };
    const regenerated = new Map([[ce.path, ce]]);
    const unchanged = classifyManifestDrift({
      manifest,
      existingGenerated: [
        { path: ce.path, text: ce.yaml, tests: [] },
        { path: 'tests/generated/la.test.yaml', text: 'suite: la\ntests: []\n', tests: [] },
      ],
      regenerated,
    });
    expect(unchanged).toContainEqual({ path: ce.path, status: 'unchanged' });
    expect(unchanged.find((d) => d.path.includes('GONE'))?.status).toBe('missing');
    expect(unchanged.find((d) => d.path.includes('la.test'))?.status).toBe('orphan');

    const handEdit = classifyManifestDrift({
      manifest,
      existingGenerated: [{ path: ce.path, text: `${ce.yaml}# sửa tay\n`, tests: [] }],
      regenerated,
    });
    expect(handEdit.find((d) => d.path === ce.path)?.status).toBe('hand-edit');

    const staleManifest: GeneratedManifest = {
      schemaVersion: 1,
      entries: [{ path: ce.path, recipe: ce.recipe, fileHash: sha256Hex('bản cũ'), tests: [] }],
    };
    const stale = classifyManifestDrift({
      manifest: staleManifest,
      existingGenerated: [{ path: ce.path, text: 'bản cũ', tests: [] }],
      regenerated,
    });
    expect(stale.find((d) => d.path === ce.path)?.status).toBe('stale');
  });

  it('template chưa khả dụng explicit → UNBOUND VF-W001, không file giả', () => {
    const ctx = crusherCtx();
    const options = generateOptionsSchema.parse({
      sources: { templates: true, sequences: false, ce: false },
      templateIds: ['core.alarm.trigger_ack'],
    });
    const built = buildCandidates(ctx, options, DEFAULT_VERIFY_CONFIG);
    expect(built.files).toEqual([]);
    expect(built.unbound[0]?.code).toBe('VF-W001');
    expect(built.unbound[0]?.reason).toContain('P6.4.2');
  });
});
