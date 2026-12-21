// Test CLI verify gate/compare/runs (P6.3.5 commit 6, FR-510) trên bản
// sao crusher: exit 0 xanh, 2 block đỏ, 3 tham số/run lạ, JUnit ghi,
// runs list/show, vcs test persist source=cli.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testCommand } from './test.js';
import {
  verifyCompareCommand,
  verifyGateCommand,
  verifyRunsListCommand,
  verifyRunsShowCommand,
} from './verify.js';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const dirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

const SMOKE_PASS = `suite: smoke-manual
tests:
  - id: SMOKE-1
    title: "Smoke AF01 không tự chạy"
    tags: [smoke]
    requirement: []
    isolation: baseline
    setup:
      - set: { ESTOP_OK: true }
    steps:
      - expect:
        - never: $AF01.runFb == true
          for: 500
          message: "AF01 không tự khởi động"
`;
const SMOKE_FAIL = SMOKE_PASS.replace(
  'never: $AF01.runFb == true\n          for: 500',
  'within: 500\n          assert: $AF01.runFb == true',
);

async function setupProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-cli-gate-'));
  dirs.push(dir);
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, 'run'), { recursive: true, force: true });
  await rm(join(dir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(dir, 'tests', 'manual'), { recursive: true });
  await mkdir(join(dir, 'verify'), { recursive: true });
  await writeFile(join(dir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_PASS, 'utf8');
  await writeFile(
    join(dir, 'verify', 'sets.yaml'),
    'schemaVersion: 1\nsets:\n  - id: smoke\n    tagsAny: [smoke]\n',
    'utf8',
  );
  await writeFile(
    join(dir, 'verify', 'verify.yaml'),
    'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: block\n    requiredSets: [smoke]\n',
    'utf8',
  );
  return dir;
}

describe('vcs verify gate/compare/runs (crusher thật)', () => {
  it('gate xanh exit 0 + JUnit; đỏ block exit 2; --run evaluate; compare/runs; tham số sai exit 3', async () => {
    const dir = await setupProject();
    const logs: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const junitPath = join(dir, 'gate-junit.xml');
    expect(await verifyGateCommand(dir, { junit: junitPath })).toBe(0);
    expect(existsSync(junitPath)).toBe(true);
    expect(await readFile(junitPath, 'utf8')).toContain('vcs-verify-gate');
    expect(logs.some((l) => l.includes('gate: pass'))).toBe(true);

    expect(await verifyRunsListCommand(dir, { set: 'smoke' })).toBe(0);
    const listLine = logs.find((l) => l.includes('gate=pass'));
    expect(listLine).toBeTruthy();
    const runId = (listLine as string).split(' ')[0] as string;
    expect(await verifyRunsShowCommand(dir, runId)).toBe(0);
    expect(await verifyGateCommand(dir, { run: runId })).toBe(0);
    expect(await verifyCompareCommand(dir, runId, runId)).toBe(0);

    await writeFile(join(dir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_FAIL, 'utf8');
    expect(await verifyGateCommand(dir)).toBe(2);
    expect(logs.some((l) => l.includes('gate: fail'))).toBe(true);

    expect(await verifyGateCommand(undefined)).toBe(3);
    expect(await verifyGateCommand(dir, { run: 'run-khong-co' })).toBe(3);
    expect(await verifyCompareCommand(dir, runId, 'run-khong-co')).toBe(3);
    expect(await verifyRunsShowCommand(dir, 'run-khong-co')).toBe(3);
  }, 180_000);

  it('vcs test persist run source=cli vào RunStore', async () => {
    const dir = await setupProject();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const code = await testCommand(dir, ['tests/manual/smoke.test.yaml'], {});
    expect(code).toBe(0);
    expect(await verifyRunsListCommand(dir, { json: true })).toBe(0);
  }, 180_000);
});
