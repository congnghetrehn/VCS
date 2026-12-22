// Test script kiểm manifest/checksum/license sidecar rung (P6.8.1).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = join(process.cwd(), 'scripts', 'check-rung-sidecar.mjs');

function run(root: string, extra: string[] = []): { status: number; out: string } {
  const r = spawnSync(process.execPath, [SCRIPT, '--root', root, ...extra], {
    encoding: 'utf8',
  });
  return { status: r.status ?? 1, out: `${r.stdout}\n${r.stderr}` };
}

describe('check-rung-sidecar', () => {
  let root: string;
  let sidecarDir: string;
  const binaryBytes = Buffer.from('fake rung binary\n', 'utf8');
  const sha = createHash('sha256').update(binaryBytes).digest('hex');

  async function writeManifest(verified: boolean): Promise<void> {
    await mkdir(join(sidecarDir, 'linux-x64', 'licenses'), { recursive: true });
    await writeFile(
      join(sidecarDir, 'manifest.json'),
      JSON.stringify({
        schemaVersion: 1,
        name: 'rung',
        version: '0.1.0',
        expectedModelVersion: 1,
        expectedCanonicalVersion: 1,
        source: {
          project: 'tractian/rung',
          release: '0.1.0',
          url: 'https://github.com/tractian/rung/releases/tag/0.1.0',
          note: '',
        },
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
            sizeBytes: verified ? binaryBytes.length : null,
            sha256: verified ? sha : null,
            archiveName: null,
            archiveSha256: null,
            verified,
            verifiedNote: verified ? 'test' : 'chua verify',
          },
        ],
      }),
      'utf8',
    );
    await writeFile(join(sidecarDir, 'NOTICE.md'), 'tractian/rung Apache-2.0\n', 'utf8');
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'vcs-rung-script-'));
    sidecarDir = join(root, 'sidecars', 'rung');
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('manifest thật trong repo khớp (binary vắng chỉ báo rõ)', () => {
    const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', cwd: process.cwd() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('CHƯA VERIFY');
  });

  it('binary có mặt khớp checksum + LICENSE/licenses → đạt; sửa byte → đỏ', async () => {
    await writeManifest(true);
    await writeFile(join(sidecarDir, 'linux-x64', 'rung'), binaryBytes);
    await writeFile(join(sidecarDir, 'linux-x64', 'LICENSE'), 'Apache\n', 'utf8');
    const ok = run(root, ['--platform', 'linux', '--arch', 'x64']);
    expect(ok.status, ok.out).toBe(0);
    await writeFile(join(sidecarDir, 'linux-x64', 'rung'), Buffer.from('fake rung binarz\n'));
    const bad = run(root, ['--platform', 'linux', '--arch', 'x64']);
    expect(bad.status).toBe(1);
    expect(bad.out).toContain('SHA-256');
  });

  it('thiếu LICENSE cạnh binary → đỏ; --require-binary khi vắng → đỏ', async () => {
    await writeManifest(true);
    await writeFile(join(sidecarDir, 'linux-x64', 'rung'), binaryBytes);
    const noLicense = run(root, ['--platform', 'linux', '--arch', 'x64']);
    expect(noLicense.status).toBe(1);
    expect(noLicense.out).toContain('LICENSE');
    await rm(join(sidecarDir, 'linux-x64', 'rung'));
    expect(run(root, ['--platform', 'linux', '--arch', 'x64']).status).toBe(0);
    expect(
      run(root, ['--platform', 'linux', '--arch', 'x64', '--require-binary']).status,
    ).toBe(1);
  });

  it('entry chưa verify có sha một nửa → đỏ', async () => {
    await writeManifest(false);
    const manifest = JSON.parse(
      await import('node:fs').then((fs) =>
        fs.readFileSync(join(sidecarDir, 'manifest.json'), 'utf8'),
      ),
    ) as { binaries: { sha256: string | null }[] };
    const first = manifest.binaries[0];
    if (first !== undefined) first.sha256 = sha;
    await writeFile(join(sidecarDir, 'manifest.json'), JSON.stringify(manifest), 'utf8');
    const r = run(root, ['--platform', 'linux', '--arch', 'x64']);
    expect(r.status).toBe(1);
    expect(r.out).toContain('chưa verify');
  });
});
