// Test `vcs ce import` + `vcs ce status` (M3 §7, P3.5).
// Gọi ceImportCommand/ceStatusCommand trực tiếp, capture console (theo mẫu
// import-io.test.ts). Ma trận CSV nhỏ dựng tay; project mẫu là
// examples/motor-interlock (tag PS01/CT01 + equipment AF01/CR01 không có
// trong project → CE-W005 ×2 + CE-W002 ×2, 0 lỗi).

import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ceImportCommand, ceStatusCommand } from './ce.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const MOTOR_DIR = join(ROOT, 'examples', 'motor-interlock');

const PROFILE_YAML = `name: ce-test
causeColumns:
  id: "No."
  tag: "Tag"
  description: "Cause"
  condition: "Condition"
  delay: null
effectHeaderRows:
  equipment: 5
  action: 6
firstCauseRow: 7
firstEffectColumn: "F"
`;

const CSV_OK =
  'C&E Matrix,,,,,,\n' +
  ',,,,,,\n' +
  ',,,,,,\n' +
  ',,,,,,\n' +
  ',,,,,AF01,CR01\n' +
  'No.,Tag,Cause,Condition,,Stop,Stop\n' +
  '1,PS01,PS low,low,,●5,●\n' +
  '2,CT01,CT high,> 110%,,●10,\n';

const CSV_BAD_SYMBOL = CSV_OK.replace('●5', 'Z');

function capture(): { stdout: string[]; stderr: string[]; restore: () => void } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    stdout.push(args.map(String).join(' '));
  });
  const errSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    stderr.push(args.map(String).join(' '));
  });
  return {
    stdout,
    stderr,
    restore: () => {
      logSpy.mockRestore();
      errSpy.mockRestore();
    },
  };
}

async function runImport(
  file: string | undefined,
  opts?: Parameters<typeof ceImportCommand>[1],
): Promise<{ code: number; out: string; err: string }> {
  const c = capture();
  try {
    const code = await ceImportCommand(file, opts);
    return { code, out: c.stdout.join('\n'), err: c.stderr.join('\n') };
  } finally {
    c.restore();
  }
}

async function runStatus(
  dir: string | undefined,
  opts?: Parameters<typeof ceStatusCommand>[1],
): Promise<{ code: number; out: string; err: string }> {
  const c = capture();
  try {
    const code = await ceStatusCommand(dir, opts);
    return { code, out: c.stdout.join('\n'), err: c.stderr.join('\n') };
  } finally {
    c.restore();
  }
}

async function setupProject(): Promise<{ tmp: string; proj: string; csvPath: string }> {
  const tmp = await mkdtemp(join(tmpdir(), 'vcs-ce-'));
  const proj = join(tmp, 'proj');
  await cp(MOTOR_DIR, proj, { recursive: true });
  await mkdir(join(proj, 'io'), { recursive: true });
  await writeFile(join(proj, 'io', 'ce-profile.yaml'), PROFILE_YAML, 'utf8');
  const csvPath = join(proj, 'CE_matrix.csv');
  await writeFile(csvPath, CSV_OK, 'utf8');
  return { tmp, proj, csvPath };
}

describe('vcs ce import — CSV', () => {
  it('preview exit 0: 2 cause · 2 effect · 3 cell, 4 cảnh báo (tag/equipment lạ)', async () => {
    const { tmp, csvPath } = await setupProject();
    try {
      const { code, out } = await runImport(csvPath);
      expect(code).toBe(0);
      expect(out).toContain('2 cause · 2 effect · 3 cell');
      expect(out).toContain('CE-W005');
      expect(out).toContain('CE-W002');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('--json: số lượng ma trận + diagnostics có cấu trúc', async () => {
    const { tmp, csvPath } = await setupProject();
    try {
      const { code, out } = await runImport(csvPath, { json: true });
      expect(code).toBe(0);
      const data = JSON.parse(out) as { causes: number; effects: number; cells: number; diagnostics: { code: string }[] };
      expect(data.causes).toBe(2);
      expect(data.effects).toBe(2);
      expect(data.cells).toBe(3);
      expect(data.diagnostics.map((d) => d.code).sort()).toEqual(['CE-W002', 'CE-W002', 'CE-W005', 'CE-W005']);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('ký hiệu lạ Z → CE-E003, exit 2, không ghi file', async () => {
    const { tmp, proj, csvPath } = await setupProject();
    try {
      await writeFile(csvPath, CSV_BAD_SYMBOL, 'utf8');
      const { code, out } = await runImport(csvPath);
      expect(code).toBe(2);
      expect(out).toContain('CE-E003');
      await expect(readdir(join(proj, 'reports'))).rejects.toThrow();
      await expect(readFile(join(proj, 'tests', 'ce-matrix.normalized.yaml'), 'utf8')).rejects.toThrow();
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('--commit ghi normalized + report; import lại idempotent (diff rỗng)', async () => {
    const { tmp, proj, csvPath } = await setupProject();
    try {
      const first = await runImport(csvPath, { commit: true });
      expect(first.code).toBe(0);
      expect(first.out).toContain('Đã commit: tests/ce-matrix.normalized.yaml');
      const normalized = await readFile(join(proj, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
      expect(normalized).toContain('id: CE-001');
      expect(normalized).toContain('id: E-01');
      const reports = (await readdir(join(proj, 'reports'))).filter((f) => f.startsWith('ce-import-')).sort();
      expect(reports).toHaveLength(2);
      const second = await runImport(csvPath, { commit: true, json: true });
      expect(second.code).toBe(0);
      const data = JSON.parse(second.out) as {
        diff: { addedCauses: string[]; addedEffects: string[]; addedCells: string[]; changed: unknown[] };
      };
      expect(data.diff.addedCauses).toEqual([]);
      expect(data.diff.addedEffects).toEqual([]);
      expect(data.diff.addedCells).toEqual([]);
      expect(data.diff.changed).toEqual([]);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('status: chưa import → báo chưa có; sau commit → tóm tắt đúng số', async () => {
    const { tmp, proj, csvPath } = await setupProject();
    try {
      const before = await runStatus(proj);
      expect(before.code).toBe(0);
      expect(before.out).toContain('chưa import ma trận nào');
      const imported = await runImport(csvPath, { commit: true });
      expect(imported.code).toBe(0);
      const after = await runStatus(proj);
      expect(after.code).toBe(0);
      expect(after.out).toContain('2 cause · 2 effect · 3 cell');
      expect(after.out).toContain('CE-001 PS01');
      expect(after.out).toContain('E-01 stop AF01');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);
});
