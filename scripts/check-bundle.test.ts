// Test scripts/check-bundle.mjs (P6.0.4): dist giả nhỏ → đạt; ngân
// sách cố ý nhỏ → đỏ; thiếu dist → đỏ nêu hướng sửa.
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, 'check-bundle.mjs');

function runBundle(args: string[]): { status: number; out: string } {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { status: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
}

async function tempDist(
  jsBytes: number,
  opts: { twinChunk?: boolean; twinInIndex?: boolean } = {},
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-bundle-'));
  await mkdir(join(dir, 'assets'), { recursive: true });
  await writeFile(
    join(dir, 'index.html'),
    `<script type="module" src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index-abc.css">${opts.twinInIndex === true ? '<script type="module" src="/assets/twin-scene-xyz.js"></script>' : ''}`,
    'utf8',
  );
  // Nội dung khó nén để gzip ≈ raw.
  let seed = 0x12345678;
  const chunk = Array.from({ length: jsBytes }, () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return String.fromCharCode(33 + ((seed >>> 0) % 90));
  }).join('');
  await writeFile(join(dir, 'assets', 'index-abc.js'), chunk, 'utf8');
  await writeFile(join(dir, 'assets', 'index-abc.css'), 'body{margin:0}', 'utf8');
  if (opts.twinChunk !== false) {
    // Chunk 3D lazy P6.6.1: tồn tại trong assets, không lọt index.
    await writeFile(join(dir, 'assets', 'twin-scene-xyz.js'), 'export const twin = 1;', 'utf8');
  }
  return dir;
}

describe('check-bundle (P6.0.4)', () => {
  it('dist nhỏ trong ngân sách → exit 0 + in số gzip thật', async () => {
    const dist = await tempDist(10_000);
    const r = runBundle(['--dist', dist]);
    expect(r.status).toBe(0);
    expect(r.out).toContain('ĐẠT');
    expect(r.out).toContain('KB gzip');
  });

  it('vượt ngân sách → exit 1', async () => {
    const dist = await tempDist(50_000);
    const r = runBundle(['--dist', dist, '--budget-kb', '10']);
    expect(r.status).toBe(1);
    expect(r.out).toContain('VƯỢT ngân sách');
  });

  it('thiếu chunk twin-scene (three lọt shell) → exit 1', async () => {
    const dist = await tempDist(10_000, { twinChunk: false });
    const r = runBundle(['--dist', dist]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('twin-scene');
  });

  it('chunk twin-scene lọt index.html → exit 1 (shell không tải Three.js)', async () => {
    const dist = await tempDist(10_000, { twinInIndex: true });
    const r = runBundle(['--dist', dist]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('lọt index.html');
  });

  it('thiếu dist → exit 1 nêu hướng sửa build', () => {
    const r = runBundle(['--dist', join(tmpdir(), 'vcs-bundle-khong-co-xyz')]);
    expect(r.status).toBe(1);
    expect(r.out).toContain('pnpm build');
  });
});
