// Test inspect service với fake sidecar (P6.8.1 commit 5).
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { inspectArchive } from './inspect.js';
import { clearRungHealthCache } from './rung-manifest.js';
import { buildZip, fakeOpenJson, makeFakeSidecar, type FakeSidecar } from './test-helpers.js';

const onWindows = process.platform === 'win32';

describe.skipIf(onWindows)('inspectArchive với fake sidecar', () => {
  let root: string;
  let tempRoot: string;
  let fake: FakeSidecar;
  let archivePath: string;
  const archiveBytes = buildZip([
    { name: 'Program blocks/Main.xml', data: Buffer.from('<Main/>') },
  ]);

  beforeEach(async () => {
    clearRungHealthCache();
    root = await mkdtemp(join(tmpdir(), 'vcs-intake-inspect-'));
    tempRoot = join(root, 'tmp');
    await mkdir(tempRoot);
    fake = await makeFakeSidecar(root);
    archivePath = join(root, 'synthetic.zap21');
    await writeFile(archivePath, archiveBytes);
  });
  afterEach(async () => {
    clearRungHealthCache();
    await rm(root, { recursive: true, force: true });
  });

  function opts(mode = 'ok'): Parameters<typeof inspectArchive>[1] {
    return {
      packagedSidecarDir: fake.dir,
      env: {},
      tempRoot,
      killGraceMs: 100,
      extraEnv: {
        FAKE_RUNG_MODE: mode,
        FAKE_RUNG_LOG: fake.logPath,
        FAKE_RUNG_OPEN_INLINE: JSON.stringify(fakeOpenJson()),
      },
    };
  }

  async function expectTempClean(): Promise<void> {
    expect(await readdir(tempRoot)).toEqual([]);
    expect(await readFile(archivePath)).toEqual(archiveBytes);
  }

  it('đọc được: counts/fingerprint/facts, chạy hai lần giống hệt, dọn tạm', async () => {
    const first = await inspectArchive(archivePath, opts());
    expect(first.ok).toBe(true);
    expect(first.outcome).toBe('readable');
    expect(first.counts?.programs).toBe(1);
    expect(first.fingerprint).toBe('a'.repeat(64));
    expect(first.archiveEntries).toBe(1);
    expect(first.rungVersion).toBe('0.1.0');
    const second = await inspectArchive(archivePath, opts());
    expect(second).toEqual(first);
    await expectTempClean();
  });

  it('archive độc bị chặn trước khi spawn (fake log không tồn tại)', async () => {
    const evil = join(root, 'evil.zap21');
    await writeFile(evil, buildZip([{ name: '../evil.txt', data: Buffer.from('x') }]));
    const result = await inspectArchive(evil, opts());
    expect(result.outcome).toBe('rejected');
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E006');
    await expect(readFile(fake.logPath, 'utf8')).rejects.toThrow();
    expect(await readdir(tempRoot)).toEqual([]);
  });

  it('sidecar từ chối file exit 2 → rejected INTAKE-E008 giữ message gốc', async () => {
    const result = await inspectArchive(archivePath, opts('open-error'));
    expect(result.outcome).toBe('rejected');
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E008');
    expect(result.diagnostics[0]?.message).toContain('[rung:refused]');
    await expectTempClean();
  });

  it('gate đối kháng: message rung chứa đường bản sao tạm → thay bằng tên gốc', async () => {
    const result = await inspectArchive(archivePath, opts('open-error-path'));
    expect(result.outcome).toBe('rejected');
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E008');
    expect(result.diagnostics[0]?.message).toContain('synthetic.zap21: Zip archive');
    expect(result.diagnostics[0]?.message).not.toContain('vcs-intake-');
    expect(result.diagnostics[0]?.message).not.toContain(tempRoot);
    await expectTempClean();
  });

  it('JSON sai schema / không phải JSON → sidecar-unavailable INTAKE-E010', async () => {
    for (const mode of ['open-bad-schema', 'open-bad-json']) {
      clearRungHealthCache();
      const result = await inspectArchive(archivePath, opts(mode));
      expect(result.outcome, mode).toBe('sidecar-unavailable');
      expect(result.diagnostics[0]?.code, mode).toBe('INTAKE-E010');
    }
    await expectTempClean();
  });

  it('exit lạ 3 → INTAKE-E009; thiếu binary → INTAKE-E001', async () => {
    const exit3 = await inspectArchive(archivePath, opts('exit-3'));
    expect(exit3.outcome).toBe('sidecar-unavailable');
    expect(exit3.diagnostics[0]?.code).toBe('INTAKE-E009');
    clearRungHealthCache();
    await rm(fake.binaryPath);
    const missing = await inspectArchive(archivePath, opts());
    expect(missing.outcome).toBe('sidecar-unavailable');
    expect(missing.diagnostics[0]?.code).toBe('INTAKE-E001');
    await expectTempClean();
  });

  it('timeout giết sidecar treo → INTAKE-E009, dọn tạm', async () => {
    const result = await inspectArchive(archivePath, { ...opts('open-hang'), timeoutMs: 300 });
    expect(result.outcome).toBe('sidecar-unavailable');
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E009');
    expect(result.diagnostics[0]?.message).toContain('timeout');
    await expectTempClean();
  });

  it('timeout giết cả cây process con', async () => {
    const result = await inspectArchive(archivePath, {
      ...opts('open-child-hang'),
      timeoutMs: 500,
    });
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E009');
    const log = await readFile(fake.logPath, 'utf8');
    const childLine = log
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { childPid?: number })
      .find((entry) => entry.childPid !== undefined);
    expect(childLine?.childPid).toBeTypeOf('number');
    // Chờ ngắn cho SIGKILL lan tới process con.
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 300));
    expect(() => process.kill(childLine?.childPid as number, 0)).toThrow();
    await expectTempClean();
  });

  it('hủy qua AbortSignal → INTAKE-E009', async () => {
    const controller = new AbortController();
    const promise = inspectArchive(archivePath, {
      ...opts('open-hang'),
      timeoutMs: 30_000,
      signal: controller.signal,
    });
    setTimeout(() => { controller.abort(); }, 300);
    const result = await promise;
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E009');
    expect(result.diagnostics[0]?.message).toContain('hủy');
    await expectTempClean();
  });

  it('vượt trần stdout/stderr → INTAKE-E009 output-limit', async () => {
    for (const mode of ['open-big-stdout', 'open-big-stderr']) {
      clearRungHealthCache();
      const result = await inspectArchive(archivePath, {
        ...opts(mode),
        limits: { maxStdoutBytes: 1024 * 1024, maxStderrBytes: 1024 * 1024 },
      });
      expect(result.outcome, mode).toBe('sidecar-unavailable');
      expect(result.diagnostics[0]?.code, mode).toBe('INTAKE-E009');
      expect(result.diagnostics[0]?.message, mode).toContain('vượt trần output');
    }
    await expectTempClean();
  });
});
