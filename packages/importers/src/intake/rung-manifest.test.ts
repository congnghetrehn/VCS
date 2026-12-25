// Test manifest/resolver/health sidecar rung (P6.8.1 commit 2).
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearRungHealthCache,
  getRungHealth,
  parseRungManifest,
} from './rung-manifest.js';
import { makeFakeSidecar, type FakeSidecar } from './test-helpers.js';

const onWindows = process.platform === 'win32';

describe('parseRungManifest', () => {
  it('entry verified thiếu sha / chưa verify có sha một nửa → INTAKE-E004', () => {
    const base = {
      schemaVersion: 1,
      name: 'rung',
      version: '0.1.0',
      expectedModelVersion: 1,
      expectedCanonicalVersion: 1,
      source: { project: 'tractian/rung', release: '0.1.0', url: 'https://example.invalid', note: '' },
      license: {
        spdx: 'Apache-2.0',
        noticeFile: 'NOTICE.md',
        licenseFileInArchive: 'LICENSE',
        thirdPartyLicensesDirInArchive: 'licenses',
        note: '',
      },
      binaries: [
        {
          platform: 'linux',
          arch: 'x64',
          relativePath: 'linux-x64/rung',
          sizeBytes: null,
          sha256: null,
          archiveName: null,
          archiveSha256: null,
          verified: true,
          verifiedNote: '',
        },
      ],
    };
    const bad = parseRungManifest(base);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.diagnostic.code).toBe('INTAKE-E004');
    const half = structuredClone(base) as unknown as { binaries: { verified: boolean; sha256: string | null; relativePath: string }[] };
    const first = half.binaries[0];
    if (first !== undefined) {
      first.verified = false;
      first.sha256 = 'a'.repeat(64);
    }
    expect(parseRungManifest(half).ok).toBe(false);
    const traversal = structuredClone(base) as unknown as { binaries: { relativePath: string }[] };
    const t = traversal.binaries[0];
    if (t !== undefined) t.relativePath = '../rung';
    expect(parseRungManifest(traversal).ok).toBe(false);
  });
});

describe.skipIf(onWindows)('getRungHealth với fake sidecar', () => {
  let root: string;
  let fake: FakeSidecar;

  beforeEach(async () => {
    clearRungHealthCache();
    root = await mkdtemp(join(tmpdir(), 'vcs-intake-health-'));
    fake = await makeFakeSidecar(root);
  });
  afterEach(async () => {
    clearRungHealthCache();
    await rm(root, { recursive: true, force: true });
  });

  it('binary đóng gói khớp manifest + doctor đạt → available, cache theo hash', async () => {
    const health = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_LOG: fake.logPath },
    });
    expect(health.available).toBe(true);
    expect(health.source).toBe('packaged');
    expect(health.doctorVersion).toBe('0.1.0');
    expect(health.doctorModelVersion).toBe(1);
    expect(health.formats).toContain('tia');
    expect(health.diagnostics).toEqual([]);
    const again = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_LOG: fake.logPath },
    });
    expect(again.available).toBe(true);
    const log = await readFile(fake.logPath, 'utf8');
    expect(log.trim().split('\n')).toHaveLength(1); // doctor chỉ chạy 1 lần (cache)
  });

  it('thiếu binary đóng gói, env VCS_RUNG_BIN tường minh → env-override + INTAKE-W003', async () => {
    await rm(fake.binaryPath);
    const elsewhere = join(root, 'elsewhere-rung');
    const script = await readFile(join(fake.dir, 'manifest.json'), 'utf8');
    expect(script).toContain('0.1.0');
    // Tạo bản sao binary ở nơi khác từ fake mới.
    const fake2 = await makeFakeSidecar(join(root, 'second'));
    await writeFile(elsewhere, await readFile(fake2.binaryPath));
    const { chmod } = await import('node:fs/promises');
    await chmod(elsewhere, 0o755);
    const health = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: { VCS_RUNG_BIN: elsewhere },
    });
    expect(health.available).toBe(true);
    expect(health.source).toBe('env-override');
    expect(health.diagnostics.map((d) => d.code)).toContain('INTAKE-W003');
  });

  it('cấu hình nội bộ thắng đóng gói; env tường minh thiếu file → INTAKE-E001 không rơi xuống đóng gói', async () => {
    const health = await getRungHealth({
      packagedSidecarDir: fake.dir,
      configuredBinaryPath: fake.binaryPath,
      env: { VCS_RUNG_BIN: join(root, 'khong-co') },
    });
    expect(health.available).toBe(true);
    expect(health.source).toBe('configured');
    await rm(fake.binaryPath);
    const missing = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: { VCS_RUNG_BIN: join(root, 'khong-co') },
    });
    expect(missing.available).toBe(false);
    expect(missing.diagnostics[0]?.code).toBe('INTAKE-E001');
    expect(missing.source).toBe('env-override');
  });

  it('thiếu hẳn binary → INTAKE-E001, không spawn', async () => {
    await rm(fake.binaryPath);
    const health = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_LOG: fake.logPath },
    });
    expect(health.available).toBe(false);
    expect(health.diagnostics[0]?.code).toBe('INTAKE-E001');
  });

  it('sai checksum (sửa 1 byte, giữ kích thước) → INTAKE-E002, không thực thi', async () => {
    const bytes = await readFile(fake.binaryPath);
    const mutated = Buffer.from(bytes);
    mutated[mutated.length - 2] = (mutated[mutated.length - 2] ?? 0) ^ 0x01;
    await writeFile(fake.binaryPath, mutated);
    const health = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_LOG: fake.logPath },
    });
    expect(health.available).toBe(false);
    expect(health.diagnostics[0]?.code).toBe('INTAKE-E002');
    await expect(readFile(fake.logPath, 'utf8')).rejects.toThrow();
  });

  it('entry chưa verify → INTAKE-E002 dù binary có mặt', async () => {
    const unverified = await makeFakeSidecar(join(root, 'unverified'), { verified: false });
    const health = await getRungHealth({ packagedSidecarDir: unverified.dir, env: {} });
    expect(health.available).toBe(false);
    expect(health.diagnostics[0]?.code).toBe('INTAKE-E002');
  });

  it('doctor fail / version lệch / model lệch / JSON hỏng → INTAKE-E003', async () => {
    for (const mode of ['doctor-fail', 'doctor-version', 'doctor-model', 'doctor-bad-json']) {
      clearRungHealthCache();
      const health = await getRungHealth({
        packagedSidecarDir: fake.dir,
        env: {},
        extraEnv: { FAKE_RUNG_MODE: mode },
      });
      expect(health.available, mode).toBe(false);
      expect(health.diagnostics[0]?.code, mode).toBe('INTAKE-E003');
    }
  });

  it('gate đối kháng: doctor fail thoáng qua không ghim cache, gọi lại khi khỏe → available', async () => {
    const failed = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_MODE: 'doctor-fail', FAKE_RUNG_LOG: fake.logPath },
    });
    expect(failed.available).toBe(false);
    // Không clear cache: failure không được cache.
    const recovered = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_MODE: 'ok', FAKE_RUNG_LOG: fake.logPath },
    });
    expect(recovered.available).toBe(true);
  });

  it('gate đối kháng: env đặt nhưng binary đóng gói thắng → INTAKE-W003 nêu env không dùng', async () => {
    const health = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: { VCS_RUNG_BIN: join(root, 'binary-khac') },
    });
    expect(health.available).toBe(true);
    expect(health.source).toBe('packaged');
    expect(health.diagnostics.map((d) => d.code)).toContain('INTAKE-W003');
    expect(health.diagnostics[0]?.message).toContain('không được dùng');
  });

  it('platform không có entry → INTAKE-E013; manifest hỏng → INTAKE-E004', async () => {
    const noEntry = await getRungHealth({
      packagedSidecarDir: fake.dir,
      env: {},
      platform: 'freebsd',
      arch: 'x64',
    });
    expect(noEntry.diagnostics[0]?.code).toBe('INTAKE-E013');
    await writeFile(fake.manifestPath, '{hong', 'utf8');
    const bad = await getRungHealth({ packagedSidecarDir: fake.dir, env: {} });
    expect(bad.diagnostics[0]?.code).toBe('INTAKE-E004');
  });
});
