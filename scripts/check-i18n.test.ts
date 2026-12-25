// Test scripts/check-i18n.mjs (P6.0.4): repo thật khớp → exit 0; bản
// sao tạm cố ý thiếu khóa vi / dùng khóa chưa khai → exit 1 nêu khóa.
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, 'check-i18n.mjs');

function runI18n(root?: string): { status: number; out: string } {
  const argv = root === undefined ? [SCRIPT] : [SCRIPT, '--root', root];
  const r = spawnSync(process.execPath, argv, { encoding: 'utf8' });
  return { status: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
}

async function tempRoot(
  viBody: string,
  usage: string,
  enBody = "export const en = {\n  'a.one': 'One',\n  'a.two': 'Two',\n};\n",
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-i18n-'));
  const i18nDir = join(dir, 'apps', 'web', 'src', 'i18n');
  await mkdir(i18nDir, { recursive: true });
  await writeFile(
    join(i18nDir, 'index.ts'),
    "export const I18N_KEYS = [\n  'a.one',\n  'a.two',\n] as const;\n",
    'utf8',
  );
  await writeFile(join(i18nDir, 'vi.ts'), viBody, 'utf8');
  await writeFile(join(i18nDir, 'en.ts'), enBody, 'utf8');
  await writeFile(join(dir, 'apps', 'web', 'src', 'usage.ts'), usage, 'utf8');
  return dir;
}

describe('check-i18n (P6.0.4)', () => {
  it('repo thật: vi/en đầy đủ → exit 0', () => {
    const r = runI18n();
    expect(r.status).toBe(0);
    expect(r.out).toContain('KHỚP');
  });

  it('vi cố ý thiếu khóa → exit 1 nêu khóa thiếu', async () => {
    const root = await tempRoot(
      "export const vi = {\n  'a.one': 'Một',\n};\n",
      "export const x = t(lang, 'a.one');\n",
    );
    const r = runI18n(root);
    expect(r.status).toBe(1);
    expect(r.out).toContain("vi thiếu khóa 'a.two'");
  });

  it('placeholder lệch vi/en → exit 1 nêu khóa (P6.7.2)', async () => {
    const root = await tempRoot(
      "export const vi = {\n  'a.one': 'Một {count}',\n  'a.two': 'Hai',\n};\n",
      "export const x = t(lang, 'a.one');\n",
      "export const en = {\n  'a.one': 'One {total}',\n  'a.two': 'Two',\n};\n",
    );
    const r = runI18n(root);
    expect(r.status).toBe(1);
    expect(r.out).toContain("placeholder lệch vi/en 'a.one'");
  });

  it('giá trị rỗng → exit 1 nêu khóa (P6.7.2)', async () => {
    const root = await tempRoot(
      "export const vi = {\n  'a.one': '',\n  'a.two': 'Hai',\n};\n",
      "export const x = t(lang, 'a.one');\n",
    );
    const r = runI18n(root);
    expect(r.status).toBe(1);
    expect(r.out).toContain("vi giá trị rỗng 'a.one'");
  });

  it('code dùng khóa chưa khai → exit 1 nêu khóa + vị trí', async () => {
    const root = await tempRoot(
      "export const vi = {\n  'a.one': 'Một',\n  'a.two': 'Hai',\n};\n",
      "export const x = t(lang, 'a.three');\n",
    );
    const r = runI18n(root);
    expect(r.status).toBe(1);
    expect(r.out).toContain("'a.three'");
  });
});
