// Test HmiStore — @vcs/server (M4 §11.9, P4.8).
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MOTOR_SYMBOL, stringifyScreen, type HmiScreen } from '@vcs/hmi';
import { HmiStore, hmiEtag } from './hmi-store.js';

const tmpDirs: string[] = [];

afterEach(async () => {
  for (const d of tmpDirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function makeDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'p48-hmi-'));
  tmpDirs.push(dir);
  return dir;
}

function screen(id = 'main', title = 'Chính'): HmiScreen {
  return {
    schemaVersion: 1,
    id,
    title,
    size: { w: 1280, h: 720 },
    widgets: [{ id: 'r1', type: 'rect', x: 0, y: 0, w: 100, h: 50, fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 }],
  };
}

describe('HmiStore', () => {
  it('thư mục trống → list rỗng, read not-found', async () => {
    const store = new HmiStore(await makeDir());
    await expect(store.listScreens()).resolves.toEqual({ screens: [], errors: [] });
    await expect(store.readScreen('main')).resolves.toMatchObject({ ok: false, code: 'not-found' });
    await expect(store.deleteScreen('main')).resolves.toBe(false);
    await expect(store.listSymbols()).resolves.toEqual({ symbols: [], errors: [] });
  });

  it('write → read lại byte-identical chuẩn + etag sha256; list có entry', async () => {
    const dir = await makeDir();
    const store = new HmiStore(dir);
    const s = screen();
    const written = await store.writeScreen('main', s);
    expect(written.ok).toBe(true);
    if (!written.ok) throw new Error('write lỗi');
    expect(written.created).toBe(true);
    expect(written.etag).toBe(hmiEtag(stringifyScreen(s)));
    expect(await readFile(join(dir, 'hmi', 'screens', 'main.json'), 'utf8')).toBe(stringifyScreen(s));
    const read = await store.readScreen('main');
    expect(read).toEqual({ ok: true, screen: s, etag: written.etag });
    await expect(store.listScreens()).resolves.toEqual({
      screens: [{ id: 'main', title: 'Chính', etag: written.etag }],
      errors: [],
    });
  });

  it('write lần 2 cùng etag → ok (created false); ifMatch sai → conflict kèm etag hiện tại', async () => {
    const store = new HmiStore(await makeDir());
    const s = screen();
    const first = await store.writeScreen('main', s);
    if (!first.ok) throw new Error('write lỗi');
    const again = await store.writeScreen('main', s, first.etag);
    expect(again).toEqual({ ok: true, etag: first.etag, created: false });
    const conflict = await store.writeScreen('main', { ...s, title: 'Khác' }, 'etag-cu');
    expect(conflict).toMatchObject({ ok: false, code: 'conflict' });
    if (!conflict.ok) expect(conflict.etag).toBe(first.etag);
    // Không ifMatch → ghi đè (last-write-wins, import).
    const over = await store.writeScreen('main', { ...s, title: 'Khác' });
    expect(over.ok).toBe(true);
  });

  it('id trên URL khác screen.id → id-mismatch, không ghi file', async () => {
    const dir = await makeDir();
    const store = new HmiStore(dir);
    const r = await store.writeScreen('other', screen('main'));
    expect(r).toMatchObject({ ok: false, code: 'id-mismatch' });
    await expect(store.listScreens()).resolves.toEqual({ screens: [], errors: [] });
  });

  it('id traversal (../) → invalid, không chạm đĩa', async () => {
    const store = new HmiStore(await makeDir());
    await expect(store.readScreen('../secret')).resolves.toMatchObject({ ok: false, code: 'invalid' });
    await expect(store.deleteScreen('../../x')).resolves.toBe(false);
  });

  it('file hỏng → read invalid (diagnostics HMI-E001); list báo errors', async () => {
    const dir = await makeDir();
    const store = new HmiStore(dir);
    await mkdir(join(dir, 'hmi', 'screens'), { recursive: true });
    await writeFile(join(dir, 'hmi', 'screens', 'bad.json'), '{không json', 'utf8');
    const read = await store.readScreen('bad');
    expect(read.ok).toBe(false);
    if (!read.ok) {
      expect(read.code).toBe('invalid');
      expect(read.diagnostics[0]?.code).toBe('HMI-E001');
    }
    const listed = await store.listScreens();
    expect(listed.screens).toEqual([]);
    expect(listed.errors).toHaveLength(1);
    expect(listed.errors[0]?.code).toBe('HMI-E001');
  });

  it('tên file khác id trong JSON → list báo lỗi, không đưa vào danh sách', async () => {
    const dir = await makeDir();
    const store = new HmiStore(dir);
    await mkdir(join(dir, 'hmi', 'screens'), { recursive: true });
    await writeFile(join(dir, 'hmi', 'screens', 'wrong.json'), stringifyScreen(screen('main')), 'utf8');
    const listed = await store.listScreens();
    expect(listed.screens).toEqual([]);
    expect(listed.errors).toHaveLength(1);
    expect(listed.errors[0]?.message).toContain("tên file 'wrong.json' khác id");
  });

  it('delete → mất khỏi list; delete lại → false', async () => {
    const store = new HmiStore(await makeDir());
    await store.writeScreen('main', screen());
    expect(await store.deleteScreen('main')).toBe(true);
    expect(await store.deleteScreen('main')).toBe(false);
    await expect(store.listScreens()).resolves.toEqual({ screens: [], errors: [] });
  });

  it('listSymbols: symbol hợp lệ + file hỏng báo lỗi', async () => {
    const dir = await makeDir();
    const store = new HmiStore(dir);
    await mkdir(join(dir, 'hmi', 'symbols'), { recursive: true });
    await writeFile(
      join(dir, 'hmi', 'symbols', 'motor.json'),
      JSON.stringify(MOTOR_SYMBOL),
      'utf8',
    );
    await writeFile(join(dir, 'hmi', 'symbols', 'bad.json'), '{"id":1}', 'utf8');
    const { symbols, errors } = await store.listSymbols();
    expect(symbols.map((s) => s.id)).toEqual(['motor']);
    // Một file hỏng có thể cho nhiều diagnostic (mỗi lỗi zod một dòng).
    expect(errors.length).toBeGreaterThanOrEqual(1);
    expect(errors.every((e) => e.code === 'HMI-E001')).toBe(true);
  });

  it('hmiRel tùy chỉnh (vcs.project.yaml files.hmi)', async () => {
    const dir = await makeDir();
    const store = new HmiStore(dir, 'ui/hmi/');
    await store.writeScreen('main', screen());
    expect(await readFile(join(dir, 'ui', 'hmi', 'screens', 'main.json'), 'utf8')).toBe(
      stringifyScreen(screen()),
    );
  });
});
