// Test scripts/check-contrast.mjs + check-ui-tokens.mjs (P6.7.0 Q1):
// repo thật đạt; fixture cố ý hỏng (cặp dưới ngưỡng WCAG, thiếu
// token, hex/palette hard-code) phải đỏ nêu vị trí — chứng minh cơ
// chế gate, không chỉ chạy xanh trên repo sạch.
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONTRAST = resolve(HERE, 'check-contrast.mjs');
const TOKENS_SCAN = resolve(HERE, 'check-ui-tokens.mjs');
const REAL_CSS = resolve(HERE, '..', 'apps', 'web', 'src', 'index.css');
const REAL_TOKENS = resolve(HERE, '..', 'apps', 'web', 'src', 'ui', 'tokens.ts');

function run(script: string, args: string[]): { status: number; out: string } {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { status: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
}

describe('check-contrast (P6.7.0 + P6.7.1 màu nhóm/accent-2)', () => {
  it('repo thật: 3 theme đạt WCAG 2.1 AA + tokens.ts khớp CSS', () => {
    const r = run(CONTRAST, []);
    expect(r.status).toBe(0);
    expect(r.out).toContain('ĐẠT');
    // 369 cặp P6.7.0 + 93 cặp P6.7.1 (6 nhóm×3 theme×4 + accent-2×5×3
    // + danger-outline×2×3) = 462.
    expect(r.out).toContain('462 cặp');
  });

  it('cặp chữ/nền dưới ngưỡng → đỏ nêu cặp + tỷ lệ', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-contrast-'));
    const css = await readFile(REAL_CSS, 'utf8');
    // Chữ chính light thành xám nhạt trên trắng: ~2.3:1 < 4.5:1.
    const broken = css.replace('--vcs-text: #0f1e33;', '--vcs-text: #9ca3af;');
    expect(broken).not.toBe(css);
    const cssPath = join(dir, 'index.css');
    await writeFile(cssPath, broken, 'utf8');
    const r = run(CONTRAST, ['--css', cssPath, '--tokens', REAL_TOKENS]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('chữ chính trên surface');
    expect(r.out).toContain('WCAG 2.1 AA');
  });

  it('thiếu token ngữ nghĩa → đỏ nêu token thiếu', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-contrast-'));
    const css = await readFile(REAL_CSS, 'utf8');
    const broken = css.replace(/--vcs-status-blocked-bg: #[0-9a-f]{6};\n/, '');
    expect(broken).not.toBe(css);
    const cssPath = join(dir, 'index.css');
    await writeFile(cssPath, broken, 'utf8');
    const r = run(CONTRAST, ['--css', cssPath, '--tokens', REAL_TOKENS]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('--vcs-status-blocked-bg');
  });

  it('thiếu token nhóm P6.7.1 → đỏ nêu token thiếu', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-contrast-'));
    const css = await readFile(REAL_CSS, 'utf8');
    const broken = css.replace(/--vcs-group-design-tile: #[0-9a-f]{6};\n/, '');
    expect(broken).not.toBe(css);
    const cssPath = join(dir, 'index.css');
    await writeFile(cssPath, broken, 'utf8');
    const r = run(CONTRAST, ['--css', cssPath, '--tokens', REAL_TOKENS]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('--vcs-group-design-tile');
  });

  it('tokens.ts lệch CSS var → đỏ', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-contrast-'));
    const tokens = await readFile(REAL_TOKENS, 'utf8');
    const broken = tokens.replace("'#2563eb'", "'#123456'");
    expect(broken).not.toBe(tokens);
    const tokensPath = join(dir, 'tokens.ts');
    await writeFile(tokensPath, broken, 'utf8');
    const r = run(CONTRAST, ['--css', REAL_CSS, '--tokens', tokensPath]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('không khớp CSS var');
  });
});

describe('check-ui-tokens (P6.7.0)', () => {
  it('repo thật: không màu hard-code ngoài file token/ngoại lệ', () => {
    const r = run(TOKENS_SCAN, []);
    expect(r.status).toBe(0);
    expect(r.out).toContain('ĐẠT');
  });

  it('hex + palette trong views → đỏ nêu vị trí; legacy palette ngoài phạm vi', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-uitokens-'));
    const views = join(dir, 'apps', 'web', 'src', 'views');
    const legacy = join(dir, 'apps', 'web', 'src', 'components');
    await mkdir(views, { recursive: true });
    await mkdir(legacy, { recursive: true });
    await writeFile(
      join(views, 'Bad.tsx'),
      "export const x = <span className=\"bg-red-500\" style={{ color: '#123456' }} />;\n",
      'utf8',
    );
    await writeFile(
      join(legacy, 'Old.tsx'),
      "export const y = <span className=\"bg-red-500\" />;\n",
      'utf8',
    );
    const r = run(TOKENS_SCAN, ['--root', dir]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('views/Bad.tsx:1');
    expect(r.out).toContain('#123456');
    expect(r.out).toContain('bg-red-500');
    expect(r.out).not.toContain('Old.tsx');
  });

  it('gate độc lập: palette ở run/, hex sau https://, .css, oklch/màu tên → đỏ', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-uitokens2-'));
    const views = join(dir, 'apps', 'web', 'src', 'views');
    const runDir = join(dir, 'apps', 'web', 'src', 'run');
    await mkdir(views, { recursive: true });
    await mkdir(runDir, { recursive: true });
    await writeFile(join(runDir, 'Bad.tsx'), 'export const a = <span className="bg-red-500" />;\n', 'utf8');
    await writeFile(
      join(views, 'Bad2.tsx'),
      'export const u = "https://x"; export const c = "#123456";\n',
      'utf8',
    );
    await writeFile(join(views, 'bad.css'), '.x { color: #123456; }\n', 'utf8');
    await writeFile(
      join(views, 'Bad3.tsx'),
      'export const s = { color: "red", background: "oklch(0.5 0.1 20)" };\n',
      'utf8',
    );
    const r = run(TOKENS_SCAN, ['--root', dir]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('run/Bad.tsx:1');
    expect(r.out).toContain('views/Bad2.tsx:1');
    expect(r.out).toContain('views/bad.css:1');
    expect(r.out).toContain('oklch');
    expect(r.out).toContain('màu đặt tên');
  });
});
