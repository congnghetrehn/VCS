// Test CLI vcs packs (P6.5.1): validate/list/install/create exit
// 0/2/3, cài không ghi đè lặng, tạo pack loại secret không lộ giá trị.
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSha256Sums, writePackZip, type PackFileInput } from '@vcs/packs';
import {
  packsCreateCommand,
  packsInstallCommand,
  packsListCommand,
  packsValidateCommand,
} from './packs.js';

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(): { ws: string; project: string } {
  const ws = mkdtempSync(join(tmpdir(), 'vcs-packs-cli-'));
  dirs.push(ws);
  const project = join(ws, 'proj1');
  mkdirSync(join(project, 'scenarios'), { recursive: true });
  writeFileSync(join(project, 'scenarios', 'local.yaml'), 'id: local_scenario\n');
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return { ws, project };
}

function packZipFile(ws: string, version = '1.0.0', extra: PackFileInput[] = []): string {
  const files: PackFileInput[] = [
    {
      path: 'pack.yaml',
      data: Buffer.from(
        [
          'id: cli-pack',
          `version: ${version}`,
          'title: { vi: "Pack CLI", en: "CLI pack" }',
          'provides:',
          '  scenarioTemplates: ["scenarios/*.yaml"]',
          'checksums: { algorithm: sha256, file: SHA256SUMS }',
          '',
        ].join('\n'),
      ),
    },
    { path: 'scenarios/a.yaml', data: Buffer.from(`id: a\nversion: ${version}\n`) },
    ...extra,
  ];
  files.push({ path: 'SHA256SUMS', data: Buffer.from(buildSha256Sums(files)) });
  const path = join(ws, `cli-pack-${version}.zip`);
  writeFileSync(path, writePackZip(files));
  return path;
}

describe('vcs packs CLI', () => {
  it('validate đạt 0, checksum sai 2, thiếu file/tham số 3', async () => {
    const { ws } = setup();
    const zip = packZipFile(ws);
    expect(await packsValidateCommand(zip)).toBe(0);
    expect(await packsValidateCommand(join(ws, 'khong-co.zip'))).toBe(3);
    expect(await packsValidateCommand(undefined)).toBe(3);
    const bad = join(ws, 'bad.zip');
    writeFileSync(bad, Buffer.from('khong phai zip'));
    expect(await packsValidateCommand(bad)).toBe(2);
  });

  it('install workspace + list thấy pack; cài lại 0; bản khác cùng version 2; thiếu đích 3', async () => {
    const { ws, project } = setup();
    const zip = packZipFile(ws);
    expect(await packsInstallCommand(zip, { workspace: ws })).toBe(0);
    expect(existsSync(join(ws, 'libraries', 'cli-pack', '1.0.0', 'pack.yaml'))).toBe(true);
    expect(await packsInstallCommand(zip, { workspace: ws })).toBe(0);
    const modified = packZipFile(ws, '1.0.0', [
      { path: 'scenarios/b.yaml', data: Buffer.from('id: b\n') },
    ]);
    // packZipFile ghi đè cùng tên file — nội dung khác, đích đã có bản cũ.
    expect(await packsInstallCommand(modified, { workspace: ws })).toBe(2);
    expect(await packsInstallCommand(zip, {})).toBe(3);
    expect(await packsListCommand(project, { workspace: ws })).toBe(0);
    expect(await packsListCommand(join(ws, 'khong-co'), { workspace: ws })).toBe(3);
  });

  it('create từ dự án 0 + validate lại đạt; secret 2 không lộ; thiếu option 3; out tồn tại 3', async () => {
    const { ws, project } = setup();
    const out = join(ws, 'from-project.zip');
    const opts = {
      id: 'from-project',
      version: '1.0.0',
      titleVi: 'Từ dự án',
      titleEn: 'From project',
      files: 'scenarios/local.yaml',
      out,
    };
    expect(await packsCreateCommand(project, opts)).toBe(0);
    expect(await packsValidateCommand(out)).toBe(0);
    expect(await packsCreateCommand(project, opts)).toBe(3);
    expect(await packsCreateCommand(project, { ...opts, force: true })).toBe(0);
    expect(await packsCreateCommand(project, { id: 'x' })).toBe(3);

    writeFileSync(join(project, 'scenarios', 'secret.yaml'), 'api_key: "khoa-bi-mat-456"\n');
    const errors: string[] = [];
    vi.mocked(console.error).mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
    expect(
      await packsCreateCommand(project, {
        ...opts,
        files: 'scenarios/secret.yaml',
        out: join(ws, 'leak.zip'),
      }),
    ).toBe(2);
    expect(errors.join('\n')).not.toContain('khoa-bi-mat-456');
    expect(existsSync(join(ws, 'leak.zip'))).toBe(false);
  });

  it('create qua symlink thư mục cha ra ngoài dự án bị từ chối (gate probe)', async () => {
    const { ws, project } = setup();
    const outside = join(ws, 'outside');
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, 'leak.yaml'), 'id: leak\n');
    symlinkSync(outside, join(project, 'link-out'));
    const out = join(ws, 'leak2.zip');
    expect(
      await packsCreateCommand(project, {
        id: 'leak-pack',
        version: '1.0.0',
        titleVi: 'Rò',
        titleEn: 'Leak',
        files: 'link-out/leak.yaml',
        out,
      }),
    ).toBe(2);
    expect(existsSync(out)).toBe(false);
  });
});
