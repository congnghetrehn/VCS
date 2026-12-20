// Test `vcs run record|replay` (P6.2.1 commit 4) trên crusher thật:
// record --set + steps → replay hash trùng exit 0; file hỏng exit 2.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runRecordCommand, runReplayCommand, runToTestCommand } from './run.js';
import { createProgram } from './index.js';

const CRUSHER = join(
  fileURLToPath(new URL('../../../..', import.meta.url)),
  'examples',
  'crusher-sequence',
);
const PID_LOOP = join(
  fileURLToPath(new URL('../../../..', import.meta.url)),
  'examples',
  'pid-loop',
);

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function captureConsole(): { lines: string[] } {
  const lines: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  return { lines };
}

describe('vcs run record|replay', () => {
  it('record crusher --set ESTOP_OK=true → replay hash trùng exit 0', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-rec-'));
    dirs.push(dir);
    const out = join(dir, 'ca1.recording.gz');
    const { lines } = captureConsole();
    const recordCode = await runRecordCommand(CRUSHER, {
      out, steps: '50', set: ['ESTOP_OK=true'], label: 'ca 1',
    });
    expect(recordCode).toBe(0);
    expect(lines.join('\n')).toContain('50 bước');
    expect(lines.join('\n')).toContain('1 sự kiện');

    lines.length = 0;
    const replayCode = await runReplayCommand(CRUSHER, out, { json: true });
    expect(replayCode).toBe(0);
    const result = JSON.parse(lines[lines.length - 1] as string) as {
      status: string; deterministic: boolean; eventCount: number;
    };
    expect(result.status).toBe('matched');
    expect(result.deterministic).toBe(true);
    expect(result.eventCount).toBe(1);
  }, 120000);

  it('record pid-loop (PID_SIM vòng kín) → replay hash trùng exit 0 (P6.2.2)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-rec-pid-'));
    dirs.push(dir);
    const out = join(dir, 'pid.recording.gz');
    const { lines } = captureConsole();
    const recordCode = await runRecordCommand(PID_LOOP, {
      out, steps: '200', label: 'pid loop 20s',
    });
    expect(recordCode).toBe(0);
    lines.length = 0;
    const replayCode = await runReplayCommand(PID_LOOP, out, { json: true });
    expect(replayCode).toBe(0);
    const result = JSON.parse(lines[lines.length - 1] as string) as {
      status: string; deterministic: boolean;
    };
    expect(result.status).toBe('matched');
    expect(result.deterministic).toBe(true);
  }, 120000);

  it('qua createProgram: `run record --steps` không bị option cha nuốt (gate P6.2.2)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-rec-prog-'));
    dirs.push(dir);
    const out = join(dir, 'pid.recording.gz');
    const { lines } = captureConsole();
    process.exitCode = undefined;
    await createProgram().parseAsync([
      'node', 'vcs', 'run', 'record', PID_LOOP, '--steps', '200', '--out', out,
    ]);
    expect(process.exitCode).toBe(0);
    expect(lines.join('\n')).toContain('200 bước');
    lines.length = 0;
    await createProgram().parseAsync([
      'node', 'vcs', 'run', 'replay', PID_LOOP, out, '--json',
    ]);
    expect(process.exitCode).toBe(0);
    expect(lines.join('\n')).toContain('"status": "matched"');
    process.exitCode = undefined;
  }, 120000);

  it('file hỏng → REC-E003 exit 2; thiếu file/tham số → exit 3', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-rec-'));
    dirs.push(dir);
    const bad = join(dir, 'bad.recording');
    writeFileSync(bad, 'không phải recording\n');
    const { lines } = captureConsole();
    expect(await runReplayCommand(CRUSHER, bad)).toBe(2);
    expect(lines.join('\n')).toContain('REC-E003');
    expect(await runReplayCommand(CRUSHER, join(dir, 'khong-co.gz'))).toBe(3);
    expect(await runRecordCommand(CRUSHER, { steps: '5' })).toBe(3);
    expect(await runRecordCommand(undefined, { out: join(dir, 'x.gz'), steps: '5' })).toBe(3);
  }, 120000);

  it('record → trace sidecar → to-test ghi tests/recorded, không ghi đè, exit 0/2/3', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-totest-'));
    dirs.push(dir);
    const projectDir = join(dir, 'crusher-sequence');
    cpSync(CRUSHER, projectDir, { recursive: true });
    const out = join(dir, 'ca1.recording.gz');
    const { lines } = captureConsole();
    expect(await runRecordCommand(projectDir, {
      out, steps: '50', set: ['ESTOP_OK=true'], label: 'ca 1',
    })).toBe(0);
    expect(existsSync(`${out}.trace.gz`)).toBe(true);
    lines.length = 0;
    expect(await runToTestCommand(projectDir, out, { slug: 'ca-1', json: true })).toBe(0);
    const dest = join(projectDir, 'tests', 'recorded', 'ca-1.test.yaml');
    expect(existsSync(dest)).toBe(true);
    const yaml = readFileSync(dest, 'utf8');
    expect(yaml).toContain('source: recording');
    expect(yaml).toContain('ESTOP_OK');
    // Không tự khẳng định expectation.
    expect(yaml).not.toContain('assert:');
    expect(await runToTestCommand(projectDir, out, { slug: 'ca-1' })).toBe(2);
    expect(await runToTestCommand(projectDir, join(dir, 'khong-co.gz'))).toBe(3);
    expect(await runToTestCommand(undefined, out)).toBe(3);
  }, 120000);
});
