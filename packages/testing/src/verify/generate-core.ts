// Lõi hợp nhất 3 nguồn sinh test — @vcs/testing (M6 §9.2, P6.3.3):
// template × thiết bị (scenario/), sequence GS-01…07 (sequence/),
// C&E (ce.test.yaml). Hàm thuần trên dữ liệu dự án đã nạp ở biên I/O
// (server/CLI); mỗi file ứng viên mang recipe để manifest tái sinh
// byte-identical. Alarm/PID/comms chưa khả dụng không qua đây —
// options API hiện rõ phase, không sinh test giả.

import {
  GS_CASES,
  VF_CATALOG,
  diag,
  type Bindings,
  type Diagnostic,
  type EquipmentInstance,
  type GenerateOptions,
  type GenerateUnbound,
  type GeneratedRecipe,
  type GsCase,
  type SequenceDef,
  type TagDef,
  type TopologyFile,
  type VerifyConfig,
} from '@vcs/schemas';

import {
  generateCeTests,
  serializeGeneratedTestFile,
  type GeneratedTest,
  type GeneratedTestFile,
} from '../ce/generate.js';
import type { CeMatrix } from '../ce/model.js';
import { buildMotorTestFile, generateMotorTests } from '../ce/motor-templates.js';
import { applicableEquipment, expandScenarioTemplate } from '../scenario/expand.js';
import type { ScenarioTemplateEntry } from '../scenario/library.js';
import { generateSequenceTests } from '../sequence/generate.js';

/** Một file ứng viên sinh ra (chưa dedupe/phân loại drift). */
export interface CandidateFile {
  path: string;
  recipe: GeneratedRecipe;
  suite: string;
  description: string;
  sourceRef: string;
  generatedBy: string;
  tests: GeneratedTest[];
  yaml: string;
}

/** Dữ liệu dự án đã nạp cho lõi sinh (biên I/O cấp). */
export interface GenerateContext {
  entries: ScenarioTemplateEntry[];
  equipment: EquipmentInstance[];
  tags: TagDef[];
  bindings: Bindings;
  sequences: { def: SequenceDef; hash: string }[];
  ce?: { matrix: CeMatrix; path: string; hash: string };
  topology?: TopologyFile;
}

export interface BuildCandidatesResult {
  files: CandidateFile[];
  unbound: GenerateUnbound[];
  diagnostics: Diagnostic[];
}

function vfDiag(code: string, message: string): Diagnostic {
  const info = VF_CATALOG.get(code);
  return diag(code, info?.severity ?? 'error', message, undefined, info?.hint);
}

function withSets(tests: GeneratedTest[], sets: string[]): GeneratedTest[] {
  if (sets.length === 0) return tests;
  return tests.map((t) => ({
    ...t,
    tags: [...new Set([...(t.tags ?? []), ...sets])].sort(),
  }));
}

function makeFile(
  ctx: GenerateContext,
  path: string,
  recipe: GeneratedRecipe,
  suite: string,
  description: string,
  sourceRef: string,
  generatedBy: string,
  tests: GeneratedTest[],
): CandidateFile {
  const sorted = [...tests].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const file: GeneratedTestFile = {
    suite,
    description,
    config: {
      defaults: {
        responseWindowMs: ctx.bindings.global.defaults.responseWindowMs,
        toleranceMs: ctx.bindings.global.defaults.toleranceMs,
        maxSimTimeMs: 600000,
        maxWallTimeMs: 60000,
      },
    },
    tests: sorted,
  };
  return {
    path,
    recipe,
    suite,
    description,
    sourceRef,
    generatedBy,
    tests: sorted,
    yaml: serializeGeneratedTestFile(file, sourceRef, generatedBy),
  };
}

/** Serialize lại file ứng viên sau khi dedupe loại test. */
export function reserializeCandidate(
  ctx: GenerateContext,
  file: CandidateFile,
  tests: GeneratedTest[],
): CandidateFile {
  return makeFile(
    ctx,
    file.path,
    file.recipe,
    file.suite,
    file.description,
    file.sourceRef,
    file.generatedBy,
    tests,
  );
}

function slug(id: string): string {
  return id.replace(/[^A-Za-z0-9_.-]+/g, '-');
}

interface TemplateGroup {
  equipmentId: string;
  single: boolean;
  items: { entry: ScenarioTemplateEntry; params: Record<string, boolean | number | string> }[];
  tests: GeneratedTest[];
}

/**
 * Sinh ứng viên theo options. templateIds vắng = mọi template khả dụng
 * chỉ trên thiết bị áp dụng được (không ngập UNBOUND); templateIds có
 * = đúng danh sách trên thiết bị trong phạm vi (UNBOUND hiện rõ).
 */
export function buildCandidates(
  ctx: GenerateContext,
  options: GenerateOptions,
  config: VerifyConfig,
): BuildCandidatesResult {
  const files: CandidateFile[] = [];
  const unbound: GenerateUnbound[] = [];
  const diagnostics: Diagnostic[] = [];
  const sets = options.sets ?? config.generation.sets;
  const equipmentScope =
    options.equipmentIds === undefined
      ? ctx.equipment
      : ctx.equipment.filter((e) => options.equipmentIds?.includes(e.id));
  if (options.equipmentIds !== undefined) {
    for (const id of options.equipmentIds) {
      if (!ctx.equipment.some((e) => e.id === id)) {
        diagnostics.push(vfDiag('VF-E004', `thiết bị '${id}' không có trong dự án`));
      }
    }
  }

  if (options.sources.templates) {
    const explicit = options.templateIds !== undefined;
    const wanted = explicit
      ? ctx.entries.filter((e) => options.templateIds?.includes(e.template.id))
      : ctx.entries.filter((e) => e.template.unavailable === undefined);
    if (explicit) {
      for (const id of options.templateIds ?? []) {
        if (!ctx.entries.some((e) => e.template.id === id)) {
          diagnostics.push(
            vfDiag('VF-E005', `không tìm thấy template '${id}' trong thư viện`),
          );
        }
      }
    }
    const groups = new Map<string, TemplateGroup>();
    for (const entry of wanted) {
      const template = entry.template;
      if (template.unavailable !== undefined) {
        unbound.push({
          source: 'template',
          subject: template.id,
          code: 'VF-W001',
          reason: `template chưa khả dụng — mở ở ${template.unavailable.phase}: ${template.unavailable.reason.vi}`,
        });
        continue;
      }
      if (template.generates === 'perSequence') {
        if (explicit && !options.sources.sequences) {
          unbound.push({
            source: 'template',
            subject: template.id,
            code: 'VF-E004',
            reason: 'template perSequence sinh qua nguồn sequence (GS-01…07) — bật nguồn sequence',
          });
        }
        continue;
      }
      const params = options.paramsByTemplate[template.id] ?? {};
      const targets =
        template.generates === 'single'
          ? equipmentScope.slice(0, 1)
          : explicit
            ? equipmentScope
            : equipmentScope.filter((e) =>
                applicableEquipment(template, {
                  tags: ctx.tags,
                  equipment: ctx.equipment,
                  bindings: ctx.bindings,
                }).includes(e.id),
              );
      if (targets.length === 0) {
        unbound.push({
          source: 'template',
          subject: template.id,
          code: 'VF-E004',
          reason:
            template.generates === 'single'
              ? 'template single cần ít nhất một thiết bị trong phạm vi'
              : `không thiết bị nào trong phạm vi áp dụng được template ${template.id}`,
        });
        continue;
      }
      for (const eq of targets) {
        const r = expandScenarioTemplate(template, eq, {
          tags: ctx.tags,
          equipment: ctx.equipment,
          bindings: ctx.bindings,
          ...(Object.keys(params).length > 0 ? { params } : {}),
        });
        diagnostics.push(...r.diagnostics);
        for (const u of r.unbound) {
          unbound.push({
            source: 'template',
            subject: `${template.id} × ${eq.id}`,
            code: u.code,
            reason: u.reason,
          });
        }
        if (r.tests.length === 0) continue;
        const single = template.generates === 'single';
        const key = single ? `single:${template.id}` : `eq:${eq.id}`;
        let group = groups.get(key);
        if (group === undefined) {
          group = { equipmentId: eq.id, single, items: [], tests: [] };
          groups.set(key, group);
        }
        if (!group.items.some((i) => i.entry.template.id === template.id)) {
          group.items.push({ entry, params });
        }
        group.tests.push(...r.tests);
      }
    }
    for (const group of [...groups.values()].sort((a, b) =>
      a.equipmentId < b.equipmentId ? -1 : 1,
    )) {
      const first = group.items[0]?.entry.template;
      const path = group.single
        ? `tests/generated/scenario/single-${slug(first?.id ?? group.equipmentId)}.test.yaml`
        : `tests/generated/scenario/${group.equipmentId}.test.yaml`;
      const recipe: GeneratedRecipe = {
        kind: 'template',
        equipmentId: group.equipmentId,
        templates: group.items
          .map((i) => ({
            id: i.entry.template.id,
            version: i.entry.template.version,
            hash: i.entry.hash,
            params: i.params,
          }))
          .sort((a, b) => (a.id < b.id ? -1 : 1)),
        sets,
      };
      files.push(
        makeFile(
          ctx,
          path,
          recipe,
          group.single ? `scenario-single-${slug(first?.id ?? '')}` : `scenario-${group.equipmentId}`,
          group.single
            ? `Generated scenario tests from template ${first?.id ?? ''}`
            : `Generated scenario tests for ${group.equipmentId}`,
          group.items.map((i) => `${i.entry.template.id}@${String(i.entry.template.version)}`).join(' '),
          'vcs verify generate',
          withSets(group.tests, sets),
        ),
      );
    }
  }

  if (options.sources.sequences) {
    const wanted =
      options.sequenceIds === undefined
        ? ctx.sequences
        : ctx.sequences.filter((s) => options.sequenceIds?.includes(s.def.id));
    if (options.sequenceIds !== undefined) {
      for (const id of options.sequenceIds) {
        if (!ctx.sequences.some((s) => s.def.id === id)) {
          diagnostics.push(
            diag('SEQ-E006', 'error', `không tìm thấy sequence '${id}' trong sequences/*.yaml`),
          );
        }
      }
    }
    for (const seq of wanted) {
      const candidate = buildSequenceCandidate(ctx, seq.def, seq.hash, [...GS_CASES], sets);
      diagnostics.push(...candidate.diagnostics);
      unbound.push(...candidate.unbound);
      if (candidate.file !== undefined) files.push(candidate.file);
    }
  }

  if (options.sources.ce) {
    if (ctx.ce === undefined) {
      unbound.push({
        source: 'ce',
        subject: 'ce',
        code: 'VF-E004',
        reason: 'dự án chưa có tests/ce-matrix.normalized.yaml — import C&E trước khi sinh',
      });
    } else {
      const candidate = buildCeCandidate(ctx, sets);
      diagnostics.push(...candidate.diagnostics);
      unbound.push(...candidate.unbound);
      if (candidate.file !== undefined) files.push(candidate.file);
    }
  }

  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { files, unbound, diagnostics };
}

function buildSequenceCandidate(
  ctx: GenerateContext,
  def: SequenceDef,
  hash: string,
  cases: GsCase[],
  sets: string[],
): { file?: CandidateFile; unbound: GenerateUnbound[]; diagnostics: Diagnostic[] } {
  const template = ctx.entries.find((e) => e.template.id === 'core.sequence.group_start');
  const tests: GeneratedTest[] = [];
  const unbound: GenerateUnbound[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const gsCase of cases) {
    const r = generateSequenceTests(
      def,
      {
        equipment: ctx.equipment,
        bindings: ctx.bindings,
        tags: ctx.tags,
        ...(ctx.topology !== undefined ? { topology: ctx.topology } : {}),
        sequenceHash: hash,
        ...(template !== undefined
          ? {
              template: {
                id: template.template.id,
                version: template.template.version,
                hash: template.hash,
              },
            }
          : {}),
      },
      gsCase,
    );
    diagnostics.push(...r.diagnostics);
    for (const c of r.cases) {
      if (c.status === 'generated') tests.push(...c.tests);
      else if (c.status === 'unbound') {
        unbound.push({
          source: 'sequence',
          subject: `${def.id} ${c.case}`,
          code: c.code ?? 'SEQ-W001',
          reason: c.reason ?? '',
        });
      }
    }
  }
  if (tests.length === 0) return { unbound, diagnostics };
  const recipe: GeneratedRecipe = {
    kind: 'sequence',
    sequenceId: def.id,
    sequenceHash: hash,
    cases,
    sets,
  };
  const file = makeFile(
    ctx,
    `tests/generated/sequence/${def.id}.test.yaml`,
    recipe,
    `sequence-${def.id}`,
    `GS group tests for sequence ${def.id} (template core.sequence.group_start)`,
    `core.sequence.group_start sequence ${def.id}#${hash.slice(0, 12)}`,
    'vcs verify generate',
    withSets(tests, sets),
  );
  return { file, unbound, diagnostics };
}

function buildCeCandidate(
  ctx: GenerateContext,
  sets: string[],
): { file?: CandidateFile; unbound: GenerateUnbound[]; diagnostics: Diagnostic[] } {
  const ce = ctx.ce as NonNullable<GenerateContext['ce']>;
  const r = generateCeTests(ce.matrix, ctx.bindings, {
    matrixName: 'ce',
    sourceRef: `${ce.path}#${ce.hash}`,
    tags: ctx.tags,
    equipment: ctx.equipment,
    bindings: ctx.bindings,
  });
  const unbound: GenerateUnbound[] = r.unbound.map((u) => ({
    source: 'ce' as const,
    subject: u.effect !== undefined ? `${u.cause} × ${u.effect}` : u.cause,
    code: 'VF-E004',
    reason: u.reason,
  }));
  if (r.testFile.tests.length === 0) return { unbound, diagnostics: [] };
  const recipe: GeneratedRecipe = {
    kind: 'ce',
    matrixPath: ce.path,
    matrixHash: ce.hash,
    sets,
  };
  // Giữ nguyên byte/header generator C&E cũ để nhận nuôi legacy ce.test.yaml.
  const tests = withSets(r.testFile.tests, sets);
  const file: CandidateFile = {
    path: 'tests/generated/ce.test.yaml',
    recipe,
    suite: r.testFile.suite,
    description: r.testFile.description,
    sourceRef: `${ce.path}#${ce.hash}`,
    generatedBy: 'vcs ce generate',
    tests,
    yaml:
      sets.length === 0
        ? r.yaml
        : serializeGeneratedTestFile(
            { ...r.testFile, tests },
            `${ce.path}#${ce.hash}`,
          ),
  };
  return { file, unbound, diagnostics: [] };
}

/** Ứng viên legacy motor M.* (nhận nuôi/check/superseded). */
export function buildLegacyMotorCandidate(
  ctx: GenerateContext,
  equipmentId: string,
): { file?: CandidateFile; unbound: GenerateUnbound[] } {
  const eq = ctx.equipment.find((e) => e.id === equipmentId);
  if (eq === undefined) return { unbound: [] };
  const r = generateMotorTests(eq, ctx.bindings, {
    tags: ctx.tags,
    equipment: ctx.equipment,
  });
  const unbound = r.unbound.map((u) => ({
    source: 'template' as const,
    subject: `${u.template} × ${equipmentId}`,
    code: 'VF-E004',
    reason: u.reason,
  }));
  if (r.tests.length === 0) return { unbound };
  const testFile = buildMotorTestFile(equipmentId, r.tests, ctx.bindings);
  const file: CandidateFile = {
    path: `tests/generated/motor/${equipmentId}.test.yaml`,
    recipe: { kind: 'legacy-motor', equipmentId, sets: [] },
    suite: testFile.suite,
    description: testFile.description,
    sourceRef: `tests/bindings.yaml#${equipmentId}`,
    generatedBy: 'vcs ce generate',
    tests: testFile.tests,
    yaml: serializeGeneratedTestFile(testFile, `tests/bindings.yaml#${equipmentId}`),
  };
  return { file, unbound };
}

/**
 * Tái sinh một recipe từ manifest (--check/nhận nuôi). Nguồn mất
 * (template/sequence/matrix/thiết bị) → diagnostic VF-E010, không file.
 * Hash nguồn lệch vẫn tái sinh bản hiện tại để so byte (stale lộ ra).
 */
export function regenerateRecipe(
  ctx: GenerateContext,
  recipe: GeneratedRecipe,
  path: string,
): { file?: CandidateFile; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const missing = (what: string) => {
    diagnostics.push(
      vfDiag('VF-E010', `recipe ${path}: ${what} không còn trong dự án — không tái sinh được`),
    );
    return { diagnostics };
  };
  switch (recipe.kind) {
    case 'template': {
      const eq = ctx.equipment.find((e) => e.id === recipe.equipmentId);
      if (eq === undefined) return missing(`thiết bị '${recipe.equipmentId ?? ''}'`);
      const tests: GeneratedTest[] = [];
      for (const item of recipe.templates) {
        const entry = ctx.entries.find((e) => e.template.id === item.id);
        if (entry === undefined) return missing(`template '${item.id}'`);
        if (entry.hash !== item.hash) {
          diagnostics.push(
            vfDiag(
              'VF-W004',
              `recipe ${path}: template ${item.id} hash đã đổi (manifest ${item.hash.slice(0, 12)}… → hiện tại ${entry.hash.slice(0, 12)}…)`,
            ),
          );
        }
        const r = expandScenarioTemplate(entry.template, eq, {
          tags: ctx.tags,
          equipment: ctx.equipment,
          bindings: ctx.bindings,
          ...(Object.keys(item.params).length > 0 ? { params: item.params } : {}),
        });
        diagnostics.push(...r.diagnostics);
        tests.push(...r.tests);
      }
      const single = path.includes('/single-');
      const file = makeFile(
        ctx,
        path,
        recipe,
        single
          ? `scenario-single-${slug(recipe.templates[0]?.id ?? '')}`
          : `scenario-${eq.id}`,
        single
          ? `Generated scenario tests from template ${recipe.templates[0]?.id ?? ''}`
          : `Generated scenario tests for ${eq.id}`,
        recipe.templates
          .map((i) => {
            const entry = ctx.entries.find((e) => e.template.id === i.id);
            return `${i.id}@${String(entry?.template.version ?? i.version)}`;
          })
          .join(' '),
        'vcs verify generate',
        withSets(tests, recipe.sets),
      );
      return { file, diagnostics };
    }
    case 'sequence': {
      const seq = ctx.sequences.find((s) => s.def.id === recipe.sequenceId);
      if (seq === undefined) return missing(`sequence '${recipe.sequenceId}'`);
      if (seq.hash !== recipe.sequenceHash) {
        diagnostics.push(
          vfDiag(
            'VF-W004',
            `recipe ${path}: sequence ${recipe.sequenceId} hash đã đổi (manifest ${recipe.sequenceHash.slice(0, 12)}… → hiện tại ${seq.hash.slice(0, 12)}…)`,
          ),
        );
      }
      const r = buildSequenceCandidate(ctx, seq.def, seq.hash, recipe.cases, recipe.sets);
      diagnostics.push(...r.diagnostics);
      if (r.file === undefined) {
        diagnostics.push(
          vfDiag('VF-W004', `recipe ${path}: tái sinh không còn test GS nào (UNBOUND/N/A toàn bộ)`),
        );
        return { diagnostics };
      }
      return { file: { ...r.file, path, recipe }, diagnostics };
    }
    case 'ce': {
      if (ctx.ce === undefined) return missing(`ma trận C&E '${recipe.matrixPath}'`);
      if (ctx.ce.hash !== recipe.matrixHash) {
        diagnostics.push(
          vfDiag(
            'VF-W004',
            `recipe ${path}: ma trận C&E hash đã đổi (manifest ${recipe.matrixHash.slice(0, 12)}… → hiện tại ${ctx.ce.hash.slice(0, 12)}…)`,
          ),
        );
      }
      const r = buildCeCandidate(ctx, recipe.sets);
      if (r.file === undefined) {
        diagnostics.push(
          vfDiag('VF-W004', `recipe ${path}: tái sinh C&E không còn test nào`),
        );
        return { diagnostics };
      }
      return { file: { ...r.file, path, recipe }, diagnostics };
    }
    case 'legacy-motor': {
      const r = buildLegacyMotorCandidate(ctx, recipe.equipmentId);
      if (r.file === undefined) return missing(`thiết bị motor '${recipe.equipmentId}'`);
      return { file: { ...r.file, path, recipe }, diagnostics };
    }
  }
}
