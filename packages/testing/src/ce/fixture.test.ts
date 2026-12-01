// Test ground truth fixture C&E (M3 §7, P3.5).
// Parser thật (không phải generator) đọc file fixture đã commit và đối
// chiếu với `tests/ce-matrix.normalized.yaml` + expected-diagnostics đã
// commit. Đường dẫn file truyền vào parser là repo-relative (từ cwd khi
// chạy `pnpm test` ở root) để `src.file` trong YAML khớp byte.

import { readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { equipmentFileSchema, sortDiagnostics, tagsFileSchema, type Bindings, type CeProfile, type Diagnostic, type EquipmentInstance, type TagDef } from '@vcs/schemas';
import { readCsvFile, readXlsxFile, type RawGrid } from '@vcs/importers';
import { toPosixPath } from './posix-path.js';
import {
  applyAcceptedSuggestions,
  applyCeCommit,
  ceMatrixSchema,
  compareBindingsToExpected,
  diffCeMatrices,
  emptyBindings,
  generateMotorTests,
  loadBindings,
  loadCeProfile,
  parseCeMatrix,
  serializeCeMatrix,
  suggestBindings,
  validateCeMatrix,
  type CeMatrix,
} from './index.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const FIXTURE_DIR = join(ROOT, 'fixtures', 'ce-matrix-synth');

/** Đường dẫn repo-relative từ cwd (vitest chạy ở root) — cho `src.file`.
 *  Chuẩn hóa về POSIX (winfix PR #70): `relative` trả `\` trên Windows,
 *  mà YAML sinh ra (đã chuẩn hóa) + `replaceAll` so khớp đều dùng `/`. */
function relToCwd(abs: string): string {
  return toPosixPath(relative(resolve(process.cwd()), abs));
}

const XLSX_REL = relToCwd(join(FIXTURE_DIR, 'io', 'CE_matrix.xlsx'));
const CSV_REL = relToCwd(join(FIXTURE_DIR, 'io', 'CE_matrix.csv'));
const TRANSPOSED_REL = relToCwd(join(FIXTURE_DIR, 'io', 'CE_matrix_transposed.xlsx'));
const ERRORS_REL = relToCwd(join(FIXTURE_DIR, 'io', 'CE_matrix_errors.xlsx'));

interface ExpectedDiagnosticsFile {
  diagnostics: { code: string; severity: string; line: number; col: number }[];
}

async function loadCtx(): Promise<{ tags: TagDef[]; equipment: EquipmentInstance[] }> {
  const tags = tagsFileSchema.parse(parseYaml(await readFile(join(FIXTURE_DIR, 'tags', 'tags.yaml'), 'utf8'))).tags;
  const equipment = equipmentFileSchema.parse(parseYaml(await readFile(join(FIXTURE_DIR, 'plant', 'equipment.yaml'), 'utf8')));
  return { tags, equipment };
}

async function loadProfile(name: string): Promise<CeProfile> {
  return loadCeProfile(await readFile(join(FIXTURE_DIR, 'io', name), 'utf8'));
}

function diagKey(d: Diagnostic): { code: string; severity: string; line: number | undefined; col: number | undefined } {
  return { code: d.code, severity: d.severity, line: d.line, col: d.col };
}

async function expectedDiagnostics(name: string): Promise<ExpectedDiagnosticsFile> {
  return JSON.parse(await readFile(join(FIXTURE_DIR, 'tests', name), 'utf8')) as ExpectedDiagnosticsFile;
}

/** Bỏ `src` khỏi ma trận (so sánh nội dung, không so vị trí file). */
type StrippedMatrix = {
  causes: Array<Omit<CeMatrix['causes'][number], 'src'>>;
  effects: Array<Omit<CeMatrix['effects'][number], 'src'>>;
  cells: Array<Omit<CeMatrix['cells'][number], 'src'>>;
};

function stripSrc(m: CeMatrix): StrippedMatrix {
  const strip = <T extends { src?: unknown }>(r: T): Omit<T, 'src'> => {
    const copy = { ...r };
    delete copy.src;
    return copy;
  };
  return {
    causes: m.causes.map(strip),
    effects: m.effects.map(strip),
    cells: m.cells.map(strip),
  };
}

describe('fixture C&E — ground truth', () => {
  it('XLSX chính: 14 cause · 9 effect · 39 cell, diagnostics khớp, YAML byte-identical', async () => {
    const ctx = await loadCtx();
    const profile = await loadProfile('ce-profile.yaml');
    const grid: RawGrid = await readXlsxFile(XLSX_REL);
    const parsed = parseCeMatrix(grid, profile, ctx);
    expect(parsed.matrix).not.toBeNull();
    const matrix = parsed.matrix as CeMatrix;
    expect(matrix.causes).toHaveLength(14);
    expect(matrix.effects).toHaveLength(9);
    expect(matrix.cells).toHaveLength(39);
    const diagnostics = sortDiagnostics([...parsed.diagnostics, ...validateCeMatrix(matrix).diagnostics]);
    const expected = await expectedDiagnostics('ce-matrix.expected-diagnostics.json');
    expect(diagnostics.map(diagKey)).toEqual(expected.diagnostics);
    expect(diagnostics.some((d) => d.severity === 'error')).toBe(false);
    const committed = applyCeCommit(null, diffCeMatrices(null, matrix), matrix);
    const yaml = serializeCeMatrix(committed);
    const expectedYaml = await readFile(join(FIXTURE_DIR, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    expect(yaml).toBe(expectedYaml);
  }, 60_000);

  it('CSV cùng nội dung: diagnostics khớp, YAML khớp sau khi đổi src.file', async () => {
    const ctx = await loadCtx();
    const profile = await loadProfile('ce-profile.yaml');
    const grid: RawGrid = await readCsvFile(CSV_REL);
    const parsed = parseCeMatrix(grid, profile, ctx);
    expect(parsed.matrix).not.toBeNull();
    const matrix = parsed.matrix as CeMatrix;
    const diagnostics = sortDiagnostics([...parsed.diagnostics, ...validateCeMatrix(matrix).diagnostics]);
    const expected = await expectedDiagnostics('ce-matrix.expected-diagnostics.json');
    expect(diagnostics.map(diagKey)).toEqual(expected.diagnostics);
    const committed = applyCeCommit(null, diffCeMatrices(null, matrix), matrix);
    const yaml = serializeCeMatrix(committed).replaceAll(CSV_REL, XLSX_REL);
    const expectedYaml = await readFile(join(FIXTURE_DIR, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    expect(yaml).toBe(expectedYaml);
  }, 60_000);

  it('transposed: normalized giống file chính trừ src (B27)', async () => {
    const ctx = await loadCtx();
    const profile = await loadProfile('ce-profile-transposed.yaml');
    const grid: RawGrid = await readXlsxFile(TRANSPOSED_REL);
    const parsed = parseCeMatrix(grid, profile, ctx);
    expect(parsed.matrix).not.toBeNull();
    const matrix = parsed.matrix as CeMatrix;
    expect(matrix.cells).toHaveLength(39);
    expect(parsed.diagnostics.some((d) => d.severity === 'error')).toBe(false);
    const expectedYaml = await readFile(join(FIXTURE_DIR, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    const expectedMatrix = ceMatrixSchema.parse(parseYaml(expectedYaml)) as CeMatrix;
    expect(stripSrc(matrix)).toEqual(stripSrc(expectedMatrix));
  }, 60_000);

  it('file lỗi: 3 lỗi (E001/E003/E004) + 6 cảnh báo + 1 info, đúng vị trí', async () => {
    const ctx = await loadCtx();
    const profile = await loadProfile('ce-profile.yaml');
    const grid: RawGrid = await readXlsxFile(ERRORS_REL);
    const parsed = parseCeMatrix(grid, profile, ctx);
    expect(parsed.matrix).not.toBeNull();
    const matrix = parsed.matrix as CeMatrix;
    const diagnostics = sortDiagnostics([...parsed.diagnostics, ...validateCeMatrix(matrix).diagnostics]);
    const expected = await expectedDiagnostics('ce-matrix-errors.expected-diagnostics.json');
    expect(diagnostics.map(diagKey)).toEqual(expected.diagnostics);
    expect(diagnostics.filter((d) => d.severity === 'error')).toHaveLength(3);
  }, 60_000);
});

describe('fixture C&E — bindings P3.6', () => {
  async function loadMatrix(): Promise<CeMatrix> {
    const yaml = await readFile(join(FIXTURE_DIR, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    return ceMatrixSchema.parse(parseYaml(yaml)) as CeMatrix;
  }

  it('suggest-bindings --check: khớp bindings.expected.yaml 42/42 (TC-P36-2, ngưỡng 85%)', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const suggestions = suggestBindings(matrix, { tags, equipment, matrix });
    const applied = applyAcceptedSuggestions(emptyBindings(), suggestions);
    const expectedText = await readFile(join(FIXTURE_DIR, 'tests', 'bindings.expected.yaml'), 'utf8');
    const expected = loadBindings(expectedText, { tags, equipment, matrix }, 'tests/bindings.expected.yaml');
    expect(expected.bindings).toBeDefined();
    expect(expected.diagnostics).toEqual([]);
    const cmp = compareBindingsToExpected(applied.bindings, expected.bindings as Bindings);
    expect(cmp.total).toBe(42);
    expect(cmp.matched).toBe(42);
    expect(cmp.percent).toBeGreaterThanOrEqual(0.85);
    expect(cmp.mismatches).toEqual([]);
  });

  it('tests/bindings.yaml: load được, setup/startOrder/permissive theo Bảng 1', async () => {
    const { tags, equipment } = await loadCtx();
    const matrix = await loadMatrix();
    const text = await readFile(join(FIXTURE_DIR, 'tests', 'bindings.yaml'), 'utf8');
    const loaded = loadBindings(text, { tags, equipment, matrix }, 'tests/bindings.yaml');
    expect(loaded.diagnostics).toEqual([]);
    const b = loaded.bindings as Bindings;
    expect(b.global.setup).toEqual([{ set: { ESTOP_OK: true } }]);
    expect(b.global.startOrder).toEqual(['FN01', 'OP01', 'BC03', 'BC02', 'BC01', 'CR01', 'AF01']);
    expect(b.global.defaults.responseWindowMs).toBe(2000);
    expect(b.global.defaults.toleranceMs).toBe(500);
    expect(b.global.defaults.negativeChecks).toBe('scoped');
    expect(b.global.defaults.startTimeout).toBe(15000);
    expect(b.equipment['CR01']?.permissives).toEqual([{ tag: 'OP01', blockedValue: false }]);
    expect(b.equipment['AF01']?.start).toEqual({ pulse: { tag: 'START_AF01', ms: 200 } });
    // Mọi motor/conveyor đều có đủ start/stop/reset (7 thiết bị).
    for (const id of ['AF01', 'CR01', 'OP01', 'FN01', 'BC01', 'BC02', 'BC03']) {
      expect(b.equipment[id]?.start).toBeDefined();
      expect(b.equipment[id]?.stop).toBeDefined();
      expect(b.equipment[id]?.reset).toBeDefined();
    }
  });

  it('tests/motor-golden/bindings.yaml: load được trên project motor-interlock, sinh đủ 10 test M01', async () => {
    const tags = tagsFileSchema.parse(
      parseYaml(await readFile(join(ROOT, 'examples', 'motor-interlock', 'tags', 'tags.yaml'), 'utf8')),
    ).tags;
    const equipment = equipmentFileSchema.parse(
      parseYaml(await readFile(join(ROOT, 'examples', 'motor-interlock', 'plant', 'equipment.yaml'), 'utf8')),
    );
    const text = await readFile(join(FIXTURE_DIR, 'tests', 'motor-golden', 'bindings.yaml'), 'utf8');
    const loaded = loadBindings(text, { tags, equipment }, 'tests/motor-golden/bindings.yaml');
    expect(loaded.diagnostics).toEqual([]);
    const b = loaded.bindings as Bindings;
    // Setup KHÔNG set OVL_OK (tag plant-owned — lệch Bảng 4, xem header file).
    expect(b.global.setup).toEqual([{ set: { STOP_OK: true, PERM: true } }]);
    const m01 = equipment.find((e) => e.id === 'M01');
    expect(m01).toBeDefined();
    const { tests, unbound } = generateMotorTests(m01 as EquipmentInstance, b, { tags, equipment });
    expect(unbound).toEqual([]);
    expect(tests.map((t) => t.id).sort()).toEqual([
      'M01_abort_starting',
      'M01_contactor_stuck',
      'M01_local_mode',
      'M01_no_feedback',
      'M01_start_inhibit_PERM',
      'M01_start_inhibit_PERM_control',
      'M01_start_inhibit_STOP_OK',
      'M01_start_inhibit_STOP_OK_control',
      'M01_start_stop',
      'M01_trip_overload',
    ]);
  });
});
