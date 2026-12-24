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
});
