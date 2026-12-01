// Test `vcs test gen motor` (M3 §9.5, P3.6).
// Gọi testGenCommand trực tiếp, capture console (theo mẫu ce.test.ts).
// Project mẫu motor-interlock (M01 motor_dol) + bindings.yaml tay.

import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { testGenCommand } from './test-gen.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const MOTOR_DIR = join(ROOT, 'examples', 'motor-interlock');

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

async function runTestGen(
  dir: string,
  kind: string | undefined,
  target: string | undefined,
  opts?: Parameters<typeof testGenCommand>[3],
): Promise<{ code: number; out: string; err: string }> {
  const c = capture();
  try {
    const code = await testGenCommand(dir, kind, target, opts);
    return { code, out: c.stdout.join('\n'), err: c.stderr.join('\n') };
  } finally {
    c.restore();
  }
}

async function setupProject(): Promise<{ tmp: string; proj: string }> {
  const tmp = await mkdtemp(join(tmpdir(), 'vcs-testgen-'));
  const proj = join(tmp, 'proj');
  await cp(MOTOR_DIR, proj, { recursive: true });
  await mkdir(join(proj, 'tests'), { recursive: true });
  await writeFile(join(proj, 'tests', 'bindings.yaml'), BINDINGS_M01_YAML, 'utf8');
  return { tmp, proj };
}

describe('vcs test gen motor — P3.6', () => {
  it('gen motor M01: exit 0, ghi motor/M01.test.yaml với 10 test (7 mẫu)', async () => {
    const { tmp, proj } = await setupProject();
    try {
      const { code, out } = await runTestGen(proj, 'motor', 'M01');
      expect(code).toBe(0);
      expect(out).toContain('M01 — 10 test');
      const yaml = await readFile(join(proj, 'tests', 'generated', 'motor', 'M01.test.yaml'), 'utf8');
      expect(yaml).toContain('id: M01_start_stop');
      expect(yaml).toContain('id: M01_trip_overload');
      expect(yaml).toContain('id: M01_contactor_stuck');
      expect(yaml).toContain('id: M01_start_inhibit_STOP_OK');
      expect(yaml).toContain('suite: motor-M01');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('gen motor KHONG_CO: equipment không có → exit 3', async () => {
    const { tmp, proj } = await setupProject();
    try {
      const { code, err } = await runTestGen(proj, 'motor', 'KHONG_CO');
      expect(code).toBe(3);
      expect(err).toContain('KHONG_CO');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);
});
