// Test ground truth fixture C&E (M3 §7, P3.5).
// Parser thật (không phải generator) đọc file fixture đã commit và đối
// chiếu với `tests/ce-matrix.normalized.yaml` + expected-diagnostics đã
// commit. Đường dẫn file truyền vào parser là repo-relative (từ cwd khi
// chạy `pnpm test` ở root) để `src.file` trong YAML khớp byte.

import { readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { equipmentFileSchema, sortDiagnostics, tagsFileSchema, type CeProfile, type Diagnostic, type EquipmentInstance, type TagDef } from '@vcs/schemas';
import { readCsvFile, readXlsxFile, type RawGrid } from '@vcs/importers';
import {
  applyCeCommit,
  ceMatrixSchema,
  diffCeMatrices,
  loadCeProfile,
  parseCeMatrix,
  serializeCeMatrix,
  validateCeMatrix,
  type CeMatrix,
} from './index.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const FIXTURE_DIR = join(ROOT, 'fixtures', 'ce-matrix-synth');

/** Đường dẫn repo-relative từ cwd (vitest chạy ở root) — cho `src.file`. */
function relToCwd(abs: string): string {
  return relative(resolve(process.cwd()), abs);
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
