// Test demo crusher-sequence (M3 §12.2, P3.7).
// Ground truth: file demo đã commit trong examples/crusher-sequence/
// (ma trận 20 hàng / 70 cell đúng bảng spec §12.2, bindings tay 48 field,
// test sinh 26 C&E + 87 motor + 1 tay). Parser + generator + suggest thật
// đối chiếu với file đã commit; đường dẫn repo-relative từ cwd (vitest
// chạy ở root) để `src.file` trong YAML khớp byte.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  equipmentFileSchema,
  sortDiagnostics,
  tagsFileSchema,
  type Bindings,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';
import { readXlsxFile, type RawGrid } from '@vcs/importers';
import { toPosixPath } from './posix-path.js';
import {
  applyAcceptedSuggestions,
  applyCeCommit,
  buildMotorTestFile,
  ceMatrixSchema,
  compareBindingsToExpected,
  diffCeMatrices,
  emptyBindings,
  generateCeTests,
  generateMotorTests,
  loadBindings,
  loadCeProfile,
  parseCeMatrix,
  serializeCeMatrix,
  serializeGeneratedTestFile,
  suggestBindings,
  validateCeMatrix,
  type CeMatrix,
} from './index.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const DEMO_DIR = join(ROOT, 'examples', 'crusher-sequence');

/** Đường dẫn repo-relative từ cwd (vitest chạy ở root) — cho `src.file`.
 *  Chuẩn hóa về POSIX (winfix PR #70): `relative` trả `\` trên Windows,
 *  mà YAML sinh ra (đã chuẩn hóa) + `replaceAll` so khớp đều dùng `/`. */
function relToCwd(abs: string): string {
  return toPosixPath(relative(resolve(process.cwd()), abs));
}

const XLSX_REL = relToCwd(join(DEMO_DIR, 'io', 'CE_matrix.xlsx'));

async function loadCtx(): Promise<{ tags: TagDef[]; equipment: EquipmentInstance[] }> {
  const tags = tagsFileSchema.parse(
    parseYaml(await readFile(join(DEMO_DIR, 'tags', 'tags.yaml'), 'utf8')),
  ).tags;
  const equipment = equipmentFileSchema.parse(
    parseYaml(await readFile(join(DEMO_DIR, 'plant', 'equipment.yaml'), 'utf8')),
  );
  return { tags, equipment };
}

async function loadMatrix(): Promise<CeMatrix> {
  const yaml = await readFile(join(DEMO_DIR, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
  return ceMatrixSchema.parse(parseYaml(yaml)) as CeMatrix;
}

async function loadDemoBindings(
  tags: TagDef[],
  equipment: EquipmentInstance[],
  matrix: CeMatrix,
): Promise<Bindings> {
  const text = await readFile(join(DEMO_DIR, 'tests', 'bindings.yaml'), 'utf8');
  const loaded = loadBindings(text, { tags, equipment, matrix }, 'tests/bindings.yaml');
  expect(loaded.diagnostics).toEqual([]);
  return loaded.bindings as Bindings;
}

describe('demo crusher-sequence — ground truth (P3.7)', () => {
  it('import demo == expected (TC-P37-1): 20 cause · 9 effect · 70 cell, 0 lỗi, YAML byte-identical', async () => {
    const ctx = await loadCtx();
    const profile = loadCeProfile(await readFile(join(DEMO_DIR, 'io', 'ce-profile.yaml'), 'utf8'));
    const grid: RawGrid = await readXlsxFile(XLSX_REL);
    const parsed = parseCeMatrix(grid, profile, ctx);
    expect(parsed.matrix).not.toBeNull();
    const matrix = parsed.matrix as CeMatrix;
    expect(matrix.causes).toHaveLength(20);
    expect(matrix.effects).toHaveLength(9);
    expect(matrix.cells).toHaveLength(70);
    const diagnostics = sortDiagnostics([...parsed.diagnostics, ...validateCeMatrix(matrix).diagnostics]);
    expect(diagnostics.some((d) => d.severity === 'error')).toBe(false);
    const committed = applyCeCommit(null, diffCeMatrices(null, matrix), matrix);
    const yaml = serializeCeMatrix(committed);
    const expectedYaml = await readFile(join(DEMO_DIR, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    expect(yaml).toBe(expectedYaml);
  }, 60_000);

  it('suggest-bindings --check: khớp bindings.expected.yaml 48/48 (100%, ngưỡng 85%)', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const suggestions = suggestBindings(matrix, { tags, equipment, matrix });
    const applied = applyAcceptedSuggestions(emptyBindings(), suggestions);
    const expectedText = await readFile(join(DEMO_DIR, 'tests', 'bindings.expected.yaml'), 'utf8');
    const expected = loadBindings(expectedText, { tags, equipment, matrix }, 'tests/bindings.expected.yaml');
    expect(expected.bindings).toBeDefined();
    expect(expected.diagnostics).toEqual([]);
    const cmp = compareBindingsToExpected(applied.bindings, expected.bindings as Bindings);
    expect(cmp.total).toBe(48);
    expect(cmp.matched).toBe(48);
    expect(cmp.percent).toBeGreaterThanOrEqual(0.85);
    expect(cmp.mismatches).toEqual([]);
  });

  it('sinh C&E tất định: generateCeTests → YAML byte-identical với tests/generated/ce.test.yaml', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const bindings = await loadDemoBindings(tags, equipment, matrix);
    const normalizedText = await readFile(join(DEMO_DIR, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    const sourceRef = `tests/ce-matrix.normalized.yaml#${createHash('sha256').update(normalizedText, 'utf8').digest('hex')}`;
    const r = generateCeTests(matrix, bindings, { matrixName: 'ce', sourceRef, tags, equipment, bindings });
    expect(r.unbound).toEqual([]);
    expect(r.testFile.tests).toHaveLength(26);
    const committed = await readFile(join(DEMO_DIR, 'tests', 'generated', 'ce.test.yaml'), 'utf8');
    expect(r.yaml).toBe(committed);
  });

  it('sinh motor tất định: 7 file motor YAML byte-identical với tests/generated/motor/*.test.yaml', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const bindings = await loadDemoBindings(tags, equipment, matrix);
    const ctx = { tags, equipment };
    for (const eq of equipment.filter((e) => ['AF01', 'CR01', 'OP01', 'FN01', 'BC01', 'BC02', 'BC03'].includes(e.id))) {
      const { tests } = generateMotorTests(eq, bindings, ctx);
      const file = buildMotorTestFile(eq.id, tests, bindings);
      const yaml = serializeGeneratedTestFile(file, `tests/bindings.yaml#${eq.id}`);
      const committed = await readFile(join(DEMO_DIR, 'tests', 'generated', 'motor', `${eq.id}.test.yaml`), 'utf8');
      expect(yaml).toBe(committed);
    }
  });

  it('golden CE-008 (hàng 8, B64): CR01 trực tiếp within 5500 / notBefore 4500 (Bảng 1); AF01 chuỗi depth 1 within 6500 / notBefore 4500', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const bindings = await loadDemoBindings(tags, equipment, matrix);
    const r = generateCeTests(matrix, bindings, { matrixName: 'ce', sourceRef: 'tests/ce-matrix.normalized.yaml', tags, equipment, bindings });
    expect(r.unbound).toEqual([]);
    const t = r.testFile.tests.find((x) => x.id === 'CE-008');
    expect(t).toBeDefined();
    const observe = t?.steps.find((s) => 'expect' in s && s.expect.some((e) => 'within' in e));
    const items = (observe as { expect: { within?: number; notBefore?: number; assert?: string }[] }).expect;
    const byAssert = new Map(items.map((i) => [i.assert, i]));
    expect(byAssert.get('$CR01.runCmd == false')?.within).toBe(5500);
    expect(byAssert.get('$CR01.runCmd == false')?.notBefore).toBe(4500);
    expect(byAssert.get('$AF01.runCmd == false')?.within).toBe(6500);
    expect(byAssert.get('$AF01.runCmd == false')?.notBefore).toBe(4500);
  });

  it('golden CE-008_inhibit_CR01 (B50): setup khởi động FN01+OP01 (chuỗi trừ CR01); stimulus → wait 5000 → pressStart → never runFb 2000 ms', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const bindings = await loadDemoBindings(tags, equipment, matrix);
    const r = generateCeTests(matrix, bindings, { matrixName: 'ce', sourceRef: 'tests/ce-matrix.normalized.yaml', tags, equipment, bindings });
    expect(r.unbound).toEqual([]);
    const t = r.testFile.tests.find((x) => x.id === 'CE-008_inhibit_CR01');
    expect(t).toBeDefined();
    // Setup khởi động chuỗi của CR01 (FN01, OP01, BC03, BC02, BC01) —
    // không có CR01 (chính thiết bị bị khóa).
    for (const eqId of ['FN01', 'OP01', 'BC03', 'BC02', 'BC01']) {
      expect(t?.setup).toContainEqual({ run: { macro: 'std.startEquipment', args: { eq: eqId, timeout: '15s' } } });
    }
    expect(t?.setup).not.toContainEqual({ run: { macro: 'std.startEquipment', args: { eq: 'CR01', timeout: '15s' } } });
    expect(t?.steps).toEqual([
      { log: 'Khóa khởi động CR01 khi PS01 áp dầu thấp' },
      { source: { equipment: 'PS01', value: true } },
      { wait: 5000 },
      { run: { macro: 'std.pressStart', args: { eq: 'CR01' } } },
      {
        expect: [
          {
            never: '$CR01.runFb == true',
            for: 2000,
            message: 'C&E CE-008 → E-CR01 (I): khóa khởi động',
            requirement: ['CE-008'],
            ceCell: { cause: 'CE-008', effect: 'E-08' },
          },
        ],
      },
    ]);
  });

  it('golden CE-020 (B51 + B64): OP01 trực tiếp within 3500 / notBefore 2500; CR01 within 2000, AF01 within 3000, không notBefore', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const bindings = await loadDemoBindings(tags, equipment, matrix);
    const r = generateCeTests(matrix, bindings, { matrixName: 'ce', sourceRef: 'tests/ce-matrix.normalized.yaml', tags, equipment, bindings });
    expect(r.unbound).toEqual([]);
    const t = r.testFile.tests.find((x) => x.id === 'CE-020');
    expect(t).toBeDefined();
    expect(t?.steps).toContainEqual({ inject: { equipment: 'OP01', preset: 'noRunFeedback' } });
    const observe = t?.steps.find((s) => 'expect' in s && s.expect.some((e) => 'within' in e));
    const items = (observe as { expect: { within?: number; notBefore?: number; assert?: string }[] }).expect;
    const byAssert = new Map(items.map((i) => [i.assert, i]));
    expect(byAssert.get('$OP01.runCmd == false')?.within).toBe(3500);
    expect(byAssert.get('$OP01.runCmd == false')?.notBefore).toBe(2500);
    expect(byAssert.get('$CR01.runCmd == false')?.within).toBe(2000);
    expect(byAssert.get('$CR01.runCmd == false')?.notBefore).toBeUndefined();
    expect(byAssert.get('$AF01.runCmd == false')?.within).toBe(3000);
    expect(byAssert.get('$AF01.runCmd == false')?.notBefore).toBeUndefined();
  });

  it('bảng số lượng motor (D-P37-1/D-P37-3): 87 test + 3 UNBOUND (AF01: trip_overload, no_feedback, contactor_stuck)', async () => {
    const { tags, equipment } = await loadCtx();
    const bindings = await loadDemoBindings(tags, equipment, await loadMatrix());
    const ctx = { tags, equipment };
    const counts: Record<string, number> = {};
    let total = 0;
    const unboundAll: { eq: string; template: string }[] = [];
    for (const eq of equipment.filter((e) => ['AF01', 'CR01', 'OP01', 'FN01', 'BC01', 'BC02', 'BC03'].includes(e.id))) {
      const { tests, unbound } = generateMotorTests(eq, bindings, ctx);
      counts[eq.id] = tests.length;
      total += tests.length;
      for (const u of unbound) unboundAll.push({ eq: eq.id, template: u.template });
    }
    expect(counts).toEqual({ AF01: 11, CR01: 16, BC01: 14, BC02: 14, BC03: 12, OP01: 10, FN01: 10 });
    expect(total).toBe(87);
    expect(unboundAll).toEqual([
      { eq: 'AF01', template: 'M.trip_overload' },
      { eq: 'AF01', template: 'M.no_feedback' },
      { eq: 'AF01', template: 'M.contactor_stuck' },
    ]);
  });
});
