// Test `vcs ce import` + `vcs ce status` (M3 §7, P3.5).
// Gọi ceImportCommand/ceStatusCommand trực tiếp, capture console (theo mẫu
// import-io.test.ts). Ma trận CSV nhỏ dựng tay; project mẫu là
// examples/motor-interlock (tag PS01/CT01 + equipment AF01/CR01 không có
// trong project → CE-W005 ×2 + CE-W002 ×2, 0 lỗi).

import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { describe, expect, it, vi } from 'vitest';
import { loadProject, nodeFS } from '@vcs/project';
import { bindingsSchema } from '@vcs/schemas';
import {
  applyAcceptedSuggestions,
  emptyBindings,
  serializeBindings,
  serializeCeMatrix,
  suggestBindings,
  type CeMatrix,
} from '@vcs/testing';
import { ceGenerateCommand, ceImportCommand, ceStatusCommand, ceSuggestBindingsCommand } from './ce.js';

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

// --- `vcs ce suggest-bindings` / `vcs ce generate` (P3.6) ---
// Project mẫu motor-interlock (M01 motor_dol) + ma trận nhỏ viết tay:
// CE-001 (STOP_OK mất) → E-M01 stop, delay 5s.

const MATRIX_CLI: CeMatrix = {
  causes: [
    {
      id: 'CE-001',
      tag: 'STOP_OK',
      description: 'STOP_OK mất',
      condition: { kind: 'state', state: 'false' },
      confidence: 1,
      reasons: [],
      src: { file: 't', line: 1, col: 1 },
    },
  ],
  effects: [
    { id: 'E-M01', verb: 'stop', equipmentId: 'M01', description: 'M01 dừng', confidence: 1, reasons: [] },
  ],
  cells: [
    { cause: 'CE-001', effect: 'E-M01', action: 'stop', delayMs: 5000, symbol: '●', src: { file: 't', line: 1, col: 1 } },
  ],
};

const BINDINGS_M01_YAML = `global:
  setup:
    - set: {STOP_OK: true, PERM: true}
  startOrder: [M01]
  defaults: {responseWindowMs: 2000, toleranceMs: 500, negativeChecks: scoped, startTimeout: 15s}
  exempt: []
  skipGenerated: []
equipment:
  M01:
    start: {pulse: {tag: START_PB, ms: 200}}
    stop: {set: {STOP_OK: false}}
    reset: {pulse: {tag: RESET_PB, ms: 200}}
    runningExpr: $M01.runFb == true
    stoppedExpr: $M01.runCmd == false
    faultTag: FAULT_LAMP
    feedbackTimeoutMs: 3000
    permissives:
      - {tag: STOP_OK, blockedValue: false}
      - {tag: PERM, blockedValue: false}
`;

async function setupCeProject(): Promise<{ tmp: string; proj: string }> {
  const tmp = await mkdtemp(join(tmpdir(), 'vcs-ce-p36-'));
  const proj = join(tmp, 'proj');
  await cp(MOTOR_DIR, proj, { recursive: true });
  await mkdir(join(proj, 'tests'), { recursive: true });
  await writeFile(join(proj, 'tests', 'ce-matrix.normalized.yaml'), serializeCeMatrix(MATRIX_CLI), 'utf8');
  // Example chưa ghi polarity (chỉ chú thích NC) — virtual input cần
  // polarity để suggest stimulus: bổ sung NC cho STOP_OK trên bản sao.
  const tagsPath = join(proj, 'tags', 'tags.yaml');
  const tagsDoc = parseYaml(await readFile(tagsPath, 'utf8')) as {
    tags: { name: string; signal?: Record<string, unknown> }[];
  };
  const stopOk = tagsDoc.tags.find((t) => t.name === 'STOP_OK');
  if (stopOk !== undefined && stopOk.signal !== undefined) stopOk.signal['polarity'] = 'NC';
  await writeFile(tagsPath, stringifyYaml(tagsDoc), 'utf8');
  return { tmp, proj };
}

async function runSuggest(
  dir: string | undefined,
  opts?: Parameters<typeof ceSuggestBindingsCommand>[1],
): Promise<{ code: number; out: string; err: string }> {
  const c = capture();
  try {
    const code = await ceSuggestBindingsCommand(dir, opts);
    return { code, out: c.stdout.join('\n'), err: c.stderr.join('\n') };
  } finally {
    c.restore();
  }
}

async function runGenerate(
  dir: string | undefined,
  opts?: Parameters<typeof ceGenerateCommand>[1],
): Promise<{ code: number; out: string; err: string }> {
  const c = capture();
  try {
    const code = await ceGenerateCommand(dir, opts);
    return { code, out: c.stdout.join('\n'), err: c.stderr.join('\n') };
  } finally {
    c.restore();
  }
}

describe('vcs ce suggest-bindings — P3.6', () => {
  it('suggest in: exit 0, gợi ý stimulus STOP_OK false + observe runCmd', async () => {
    const { tmp, proj } = await setupCeProject();
    try {
      const { code, out } = await runSuggest(proj);
      expect(code).toBe(0);
      expect(out).toContain('CE-001');
      expect(out).toContain('STOP_OK');
      expect(out).toContain('2/2 cause/effect confident');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('--accept-confident: ghi tests/bindings.yaml với stimulus + observe đã chấp nhận', async () => {
    const { tmp, proj } = await setupCeProject();
    try {
      const { code } = await runSuggest(proj, { acceptConfident: true });
      expect(code).toBe(0);
      const text = await readFile(join(proj, 'tests', 'bindings.yaml'), 'utf8');
      const parsed = bindingsSchema.safeParse(parseYaml(text));
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      expect(parsed.data.causes['CE-001']?.stimulus).toEqual([{ set: { STOP_OK: false } }]);
      expect(parsed.data.effects['E-M01']?.observe).toBe('$M01.runCmd == false');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('--check pass: expected.yaml đúng bằng suggest → exit 0, ĐẠT', async () => {
    const { tmp, proj } = await setupCeProject();
    try {
      const model = await loadProject(nodeFS(proj));
      const suggestions = suggestBindings(MATRIX_CLI, {
        tags: model.tags,
        equipment: model.plant ?? [],
        matrix: MATRIX_CLI,
      });
      const applied = applyAcceptedSuggestions(emptyBindings(), suggestions);
      await writeFile(join(proj, 'tests', 'bindings.expected.yaml'), serializeBindings(applied.bindings), 'utf8');
      const { code, out } = await runSuggest(proj, { check: true });
      expect(code).toBe(0);
      expect(out).toContain('2/2');
      expect(out).toContain('ĐẠT');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('--check mismatch: expected.yaml sai stimulus → 50% < 85%, exit 1, CHƯA ĐẠT', async () => {
    const { tmp, proj } = await setupCeProject();
    try {
      const model = await loadProject(nodeFS(proj));
      const suggestions = suggestBindings(MATRIX_CLI, {
        tags: model.tags,
        equipment: model.plant ?? [],
        matrix: MATRIX_CLI,
      });
      const applied = applyAcceptedSuggestions(emptyBindings(), suggestions);
      const expected = applied.bindings;
      expected.causes['CE-001'] = { stimulus: [{ set: { STOP_OK: true } }], provenance: 'suggested' };
      await writeFile(join(proj, 'tests', 'bindings.expected.yaml'), serializeBindings(expected), 'utf8');
      const { code, out } = await runSuggest(proj, { check: true });
      expect(code).toBe(1);
      expect(out).toContain('1/2');
      expect(out).toContain('CHƯA ĐẠT');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('vcs ce generate — P3.6', () => {
  it('generate: exit 0, ghi ce.test.yaml với test CE-001 (within 5500)', async () => {
    const { tmp, proj } = await setupCeProject();
    try {
      await writeFile(join(proj, 'tests', 'bindings.yaml'), BINDINGS_M01_YAML, 'utf8');
      const { code, out } = await runGenerate(proj);
      expect(code).toBe(0);
      expect(out).toContain('1 test · 0 unbound');
      const yaml = await readFile(join(proj, 'tests', 'generated', 'ce.test.yaml'), 'utf8');
      expect(yaml).toContain('id: CE-001');
      expect(yaml).toContain('within: 5500');
      expect(yaml).toContain('notBefore: 4500');
      await expect(readFile(join(proj, 'tests', 'generated', 'ce.unbound.yaml'), 'utf8')).rejects.toThrow();
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);
});
