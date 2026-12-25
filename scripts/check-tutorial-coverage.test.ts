// Test scripts/check-tutorial-coverage.mjs (P6.9.1): ma trận thật khớp
// code → exit 0; thêm route/topic giả vào bản sao nguồn tạm, xóa một
// dòng ma trận, waiver thiếu lý do, chương đích không tồn tại, link/ảnh
// hỏng → exit 1 + nêu đối tượng. Không để route giả trong code thật.
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const SCRIPT = resolve(HERE, 'check-tutorial-coverage.mjs');
const MATRIX = resolve(ROOT, 'docs/tutorial/coverage-matrix.md');

function runChecker(extraArgs: string[] = []): { status: number; out: string } {
  const r = spawnSync(process.execPath, [SCRIPT, ...extraArgs], { encoding: 'utf8' });
  return { status: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
}

async function tempMatrix(transform: (text: string) => string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-matrix-'));
  const file = join(dir, 'coverage-matrix.md');
  await writeFile(file, transform(await readFile(MATRIX, 'utf8')), 'utf8');
  return file;
}

/** Bản sao tạm tối thiểu 3 file nguồn checker parse + ma trận thật. */
async function tempRoot(mutate: (rel: string, text: string) => string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-root-'));
  for (const rel of [
    'apps/web/src/modules/index.ts',
    'apps/web/src/help/help-core.ts',
    'apps/cli/src/commands/index.ts',
  ]) {
    await mkdir(join(dir, dirname(rel)), { recursive: true });
    await writeFile(join(dir, rel), mutate(rel, await readFile(join(ROOT, rel), 'utf8')), 'utf8');
  }
  await mkdir(join(dir, 'docs/tutorial'), { recursive: true });
  await cp(MATRIX, join(dir, 'docs/tutorial/coverage-matrix.md'));
  return dir;
}

describe('check-tutorial-coverage (P6.9.1)', () => {
  it('ma trận thật khớp route/help/cli + link/ảnh tutorial → exit 0', () => {
    const r = runChecker();
    expect(r.status).toBe(0);
    expect(r.out).toContain('KHỚP');
  });

  it('thêm route giả vào nguồn tạm → exit 1, nêu tên route thiếu dòng', async () => {
    const root = await tempRoot((rel, text) =>
      rel.endsWith('modules/index.ts')
        ? `${text}\nconst fakeRoute = { path: '/p/:p/fake-route-p691' };\nvoid fakeRoute;\n`
        : text,
    );
    const r = runChecker(['--root', root]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('/p/:p/fake-route-p691');
    expect(r.out).toContain('chưa khai trong ma trận');
  });

  it('thêm Help topic giả vào nguồn tạm → exit 1, nêu tên topic thiếu dòng', async () => {
    const root = await tempRoot((rel, text) =>
      rel.endsWith('help-core.ts')
        ? `${text}\nconst fakeTopic = topic('fake-topic-p691', 'shell', [], [], [], [], []);\nvoid fakeTopic;\n`
        : text,
    );
    const r = runChecker(['--root', root]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('fake-topic-p691');
  });

  it('xóa một dòng ma trận → exit 1 vì route trong code chưa được khai', async () => {
    const matrix = await tempMatrix((text) =>
      text
        .split('\n')
        .filter((line) => !line.startsWith('| route | `/p/:p/data/ce`'))
        .join('\n'),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('/p/:p/data/ce');
  });

  it('waiver thiếu lý do → exit 1', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace(
        /\| shell \| `electron-installer` \|([^|]*)\| waiver \| waiver \|[^|]*\|/,
        '| shell | `electron-installer` |$1| waiver | waiver | — |',
      ),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('electron-installer');
    expect(r.out).toContain('thiếu lý do');
  });

  it('chương đích không tồn tại (Chương 99) → exit 1', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace('| route | `/help` | Chương 1', '| route | `/help` | Chương 99'),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('chương 99 không tồn tại');
  });

  it('dòng shell trùng id → exit 1 nêu id trùng', async () => {
    const matrix = await tempMatrix((text) => {
      const line = text.split('\n').find((l) => l.startsWith('| shell | `sim-bar`'));
      return `${text}\n${line ?? ''}\n`;
    });
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('shell `sim-bar`');
    expect(r.out).toContain('trùng');
  });

  it('dòng shell sai format 5 cột → exit 1 nêu dòng, không bỏ qua lặng', async () => {
    const matrix = await tempMatrix(
      (text) => `${text}\n| shell | \`dong-thieu-cot\` | Chương 1 | làm theo | đã viết (P6.9.1) |\n`,
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('đủ 6 cột');
    expect(r.out).toContain('dong-thieu-cot');
  });

  it('waiver lý do "-" → exit 1 thiếu lý do', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace(
        /\| shell \| `electron-installer` \|([^|]*)\| waiver \| waiver \|[^|]*\|/,
        '| shell | `electron-installer` |$1| waiver | waiver | - |',
      ),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('electron-installer');
    expect(r.out).toContain('thiếu lý do');
  });

  it('trạng thái waiver nhưng loại làm theo → exit 1 không nhất quán', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace(
        /\| shell \| `electron-installer` \|([^|]*)\| waiver \| waiver \|/,
        '| shell | `electron-installer` |$1| làm theo | waiver |',
      ),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('electron-installer');
    expect(r.out).toContain('nhất quán');
  });

  it('loại waiver nhưng trạng thái dự kiến → exit 1 không nhất quán', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace(
        /\| shell \| `electron-installer` \|([^|]*)\| waiver \| waiver \|/,
        '| shell | `electron-installer` |$1| waiver | dự kiến P6.9.3 |',
      ),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('trạng thái waiver');
  });

  it('link chứa %zz → exit 1 báo lệch có tên, không crash stack', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-pct-'));
    await writeFile(join(dir, 'chuong.md'), '# Chương tạm\n\n[xem](file%zz.md)\n', 'utf8');
    const r = runChecker(['--tutorial-dir', dir]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('file%zz.md');
    expect(r.out).toContain('mã % không hợp lệ');
    expect(r.out).not.toContain('URIError');
  });

  it('route/topic nháy kép trong nguồn tạm vẫn bị bắt thiếu dòng', async () => {
    const root = await tempRoot((rel, text) => {
      if (rel.endsWith('modules/index.ts')) {
        return `${text}\nconst fakeRoute2 = { path: "/p/:p/fake-route-nhay-kep" };\nvoid fakeRoute2;\n`;
      }
      if (rel.endsWith('help-core.ts')) {
        return `${text}\nconst fakeTopic2 = topic("fake-topic-nhay-kep", 'shell', [], [], [], [], []);\nvoid fakeTopic2;\n`;
      }
      return text;
    });
    const r = runChecker(['--root', root]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('/p/:p/fake-route-nhay-kep');
    expect(r.out).toContain('fake-topic-nhay-kep');
  });

  it('anchor khớp tiêu đề tiếng Việt → xanh; anchor sai → exit 1 nêu anchor', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-anchor-'));
    await writeFile(
      join(dir, 'chuong.md'),
      '# Chương tạm\n\n## Kết quả phải thấy\n\n[đúng](#kết-quả-phải-thấy)\n',
      'utf8',
    );
    const ok = runChecker(['--tutorial-dir', dir]);
    expect(ok.status).toBe(0);
    await writeFile(
      join(dir, 'chuong.md'),
      '# Chương tạm\n\n## Kết quả phải thấy\n\n[sai](#khong-co-tieu-de-nay)\n',
      'utf8',
    );
    const bad = runChecker(['--tutorial-dir', dir]);
    expect(bad.status).toBe(1);
    expect(bad.out).toContain('#khong-co-tieu-de-nay');
  });

  it('link .md hỏng + ảnh thiếu alt trong tutorial tạm → exit 1', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-links-'));
    await writeFile(
      join(dir, 'chuong.md'),
      '# Chương tạm\n\n[xem chương sau](khong-co-file-nay.md)\n\n![](assets/thieu.png)\n',
      'utf8',
    );
    const r = runChecker(['--tutorial-dir', dir]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('khong-co-file-nay.md');
    expect(r.out).toContain('alt text rỗng');
  });

  it('tham chiếu training-data kiểu Windows backslash chưa khai → đỏ nêu đường chuẩn hóa', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-backslash-'));
    await writeFile(
      join(dir, 'chuong.md'),
      '# Chương tạm\n\nMở `training-data\\ch99\\fake.csv` để import.\n',
      'utf8',
    );
    const r = runChecker(['--tutorial-dir', dir]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('training-data/ch99/fake.csv');
    expect(r.out).toContain('chưa khai trong training-data.md');
  });

  it('manifest khai thư mục training-data không extension mà không tồn tại → đỏ', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-manifest-dir-'));
    await writeFile(join(dir, 'chuong.md'), '# Chương tạm\n', 'utf8');
    await writeFile(
      join(dir, 'training-data.md'),
      '# Manifest\n\n| `training-data/ch99` | Chương 99 | synthetic |\n',
      'utf8',
    );
    const r = runChecker(['--tutorial-dir', dir]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('training-data/ch99');
    expect(r.out).toContain('không tồn tại');
  });

  it('trạng thái đã viết (P6.9.2) gán chương chính 13 → đỏ không khớp phase-chương', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace(
        '| route | `/projects/new` | Chương 2',
        '| route | `/projects/new` | Chương 13',
      ),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('/projects/new');
    expect(r.out).toContain('không khớp chương chính Chương 13');
  });

  it('trạng thái dự kiến P6.9.3 gán chương chính 2 → đỏ không khớp phase-chương', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace('| cli | `vcs test` | Chương 13', '| cli | `vcs test` | Chương 2'),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('vcs test');
    expect(r.out).toContain('không khớp chương chính Chương 2');
  });

  it('trạng thái đã viết (P6.9.3) gán chương chính 2 → đỏ không khớp phase-chương', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace(
        '| cli | `vcs test` | Chương 13',
        '| cli | `vcs test` | Chương 2',
      ).replace(
        /(\| cli \| `vcs test` \|[^\n]*\|) (?:dự kiến P6\.9\.3|đã viết \(P6\.9\.3\)) \|/,
        '$1 đã viết (P6.9.3) |',
      ),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('vcs test');
    expect(r.out).toContain('không khớp chương chính Chương 2');
  });

  it('dòng help tutorial hạ trạng thái xuống P6.9.3 (chương chính 0) → đỏ không khớp phase-chương', async () => {
    const matrix = await tempMatrix((text) =>
      text.replace(
        /(\| help \| `tutorial` \|[^\n]*\|) đã viết \(P6\.9\.4\) \|/,
        '$1 đã viết (P6.9.3) |',
      ),
    );
    const r = runChecker(['--matrix', matrix]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('tutorial');
    expect(r.out).toContain('không khớp chương chính Chương 0');
  });

  it('tham chiếu training-data chưa khai manifest → đỏ; khai + file tồn tại → xanh', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-tutorial-training-'));
    await writeFile(
      join(dir, 'chuong.md'),
      '# Chương tạm\n\nMở `training-data/ch03/io-list-mau.csv` để import.\n',
      'utf8',
    );
    const bad = runChecker(['--tutorial-dir', dir]);
    expect(bad.status).toBe(1);
    expect(bad.out).toContain('training-data/ch03/io-list-mau.csv');
    await mkdir(join(dir, 'training-data', 'ch03'), { recursive: true });
    await writeFile(join(dir, 'training-data', 'ch03', 'io-list-mau.csv'), 'Tag\nTT02\n', 'utf8');
    await writeFile(
      join(dir, 'training-data.md'),
      '# Manifest\n\n| `training-data/ch03/io-list-mau.csv` | Chương 3 | synthetic |\n',
      'utf8',
    );
    const ok = runChecker(['--tutorial-dir', dir]);
    expect(ok.status).toBe(0);
    expect(ok.out).toContain('training-data 1 tham chiếu/1 mục manifest');
  });
});
