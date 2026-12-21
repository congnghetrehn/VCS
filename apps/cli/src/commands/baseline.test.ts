// Test CLI baseline (P6.3.6 Q1–Q3) trên bản sao crusher: dirty
// exit 2 chưa baseline → gate xanh → create exit 0 → dirty exit 0 →
// sửa tệp dirty exit 2 + create stale exit 2 → tham số exit 3;
// list/show/compare.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  baselineCompareCommand,
  baselineCreateCommand,
  baselineDirtyCommand,
  baselineListCommand,
  baselineShowCommand,
} from './baseline.js';
import { verifyGateCommand } from './verify.js';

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

async function setupProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-cli-baseline-'));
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

describe('vcs baseline (crusher thật)', () => {
  it('dirty 2 chưa baseline → gate → create 0 → dirty 0 → sửa dirty 2/stale 2 → tham số 3', async () => {
    const dir = await setupProject();
    const logs: string[] = [];
    const errors: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.join(' '));
    });

    expect(await baselineDirtyCommand(dir)).toBe(2);
    expect(errors.join('\n')).toContain('VF-W008');
    expect(await baselineCreateCommand(dir, { label: 'B-001' })).toBe(2);
    expect(errors.join('\n')).toContain('VF-E018');

    expect(await verifyGateCommand(dir)).toBe(0);
    expect(
      await baselineCreateCommand(dir, { label: 'B-001', programCode: 'CRUSHER-v1' }),
    ).toBe(0);
    expect(logs.join('\n')).toContain('B-001 đã tạo+khóa');
    expect(await baselineCreateCommand(dir, { label: 'B-001' })).toBe(2);
    expect(await baselineDirtyCommand(dir)).toBe(0);
    expect(await baselineListCommand(dir)).toBe(0);
    expect(logs.join('\n')).toContain('[hiện hành]');
    expect(await baselineShowCommand(dir, 'B-001')).toBe(0);
    expect(await baselineShowCommand(dir, 'khong-co')).toBe(2);

    const smokePath = join(dir, 'tests', 'manual', 'smoke.test.yaml');
    await writeFile(smokePath, `${await readFile(smokePath, 'utf8')}# đổi\n`, 'utf8');
    expect(await baselineDirtyCommand(dir)).toBe(2);
    expect(errors.join('\n')).toContain('VF-E021');
    expect(errors.join('\n')).toContain('tests/manual/smoke.test.yaml');
    // Gate stale: cây đổi sau gate → create chặn exit 2.
    expect(await baselineCreateCommand(dir, { label: 'B-002' })).toBe(2);

    expect(await verifyGateCommand(dir)).toBe(0);
    expect(await baselineCreateCommand(dir, { label: 'B-002' })).toBe(0);
    expect(await baselineCompareCommand(dir, 'B-001', 'B-002')).toBe(0);
    expect(logs.join('\n')).toContain('compare B-001 → B-002');
    expect(logs.join('\n')).toContain('SMOKE-1');

    expect(await baselineCreateCommand(dir, {})).toBe(3);
    expect(await baselineDirtyCommand(undefined)).toBe(3);
    expect(await baselineDirtyCommand(join(dir, 'khong-ton-tai'))).toBe(3);
    expect(await baselineCompareCommand(dir, 'B-001', undefined)).toBe(3);
  });
});
