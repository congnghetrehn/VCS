// Test FileService + REST /api/v1/files — @vcs/server (M6 §3.2, P6.0.2).

import { cp, mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { FileService, FileServiceError, TEXT_LIMIT_BYTES } from './files.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function tempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-files-'));
  await cp(HELLO_TAGS, dir, { recursive: true });
  return dir;
}

function expectFileError(fn: () => unknown, code: string, status: number): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(FileServiceError);
    expect((err as FileServiceError).diagnostic.code).toBe(code);
    expect((err as FileServiceError).status).toBe(status);
    return;
  }
  throw new Error(`kỳ vọng FileServiceError ${code}`);
}

describe('FileService whitelist + traversal', () => {
  it('list/read file whitelist kèm etag sha256', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    const items = files.list();
    expect(items.some((i) => i.path === 'vcs.project.yaml' && i.kind === 'file')).toBe(true);
    expect(items.some((i) => i.path === 'tags/tags.yaml')).toBe(true);
    const read = files.read('tags/tags.yaml');
    expect(read.content).toContain('BTN_START');
    expect(read.etag).toMatch(/^[0-9a-f]{64}$/);
    expect(files.list('tags').some((i) => i.path === 'tags/tags.yaml')).toBe(true);
  });

  it('chặn traversal/tuyệt đối/ổ đĩa/backslash/.vcs/ngoài whitelist → PJ-E001', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    for (const bad of [
      '../secret.yaml',
      'tags/../../secret.yaml',
      '/etc/passwd',
      'C:/windows/win.ini',
      'tags\\tags.yaml',
      '.vcs/vcs.db',
      'tags/.vcs/x.yaml',
      'node_modules/x.js',
      'README.md',
      'tags//tags.yaml',
      '',
    ]) {
      expectFileError(() => files.read(bad), 'PJ-E001', 400);
    }
  });

  it('symlink thoát gốc bị chặn PJ-E001', async () => {
    const dir = await tempProject();
    const outside = await mkdtemp(join(tmpdir(), 'vcs-outside-'));
    await writeFile(join(outside, 'secret.yaml'), 'secret');
    await mkdir(join(dir, 'tags'), { recursive: true });
    await symlink(join(outside, 'secret.yaml'), join(dir, 'tags', 'link.yaml'));
    const files = new FileService(dir);
    expectFileError(() => files.read('tags/link.yaml'), 'PJ-E001', 400);
  });

  it('không tồn tại → PJ-E004 404', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    expectFileError(() => files.read('tags/khong-co.yaml'), 'PJ-E004', 404);
    expectFileError(() => files.list('fat'), 'PJ-E004', 404);
  });
});

describe('FileService ghi + etag If-Match', () => {
  it('tạo mới không If-Match; ghi đè bắt If-Match đúng, lệch/thiếu 412 PJ-E002', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    const created = files.write('tests/new.test.yaml', Buffer.from('a: 1\n'), undefined);
    expect(created.etag).toMatch(/^[0-9a-f]{64}$/);
    expectFileError(
      () => files.write('tests/new.test.yaml', Buffer.from('a: 2\n'), undefined),
      'PJ-E002',
      412,
    );
    expectFileError(
      () => files.write('tests/new.test.yaml', Buffer.from('a: 2\n'), 'f'.repeat(64)),
      'PJ-E002',
      412,
    );
    const updated = files.write('tests/new.test.yaml', Buffer.from('a: 2\n'), created.etag);
    expect(updated.etag).not.toBe(created.etag);
    // Tạo mới mà gửi If-Match → 412.
    expectFileError(
      () => files.write('tests/other.yaml', Buffer.from('x'), created.etag),
      'PJ-E002',
      412,
    );
  });

  it('delete + rename bắt If-Match; rename đích tồn tại 412', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    const a = files.write('tests/a.yaml', Buffer.from('a'), undefined);
    files.write('tests/b.yaml', Buffer.from('b'), undefined);
    expectFileError(() => files.rename('tests/a.yaml', 'tests/b.yaml', a.etag), 'PJ-E002', 412);
    const moved = files.rename('tests/a.yaml', 'tests/c.yaml', a.etag);
    expect(moved.path).toBe('tests/c.yaml');
    expectFileError(() => { files.delete('tests/c.yaml', undefined); }, 'PJ-E002', 412);
    files.delete('tests/c.yaml', moved.etag);
    expectFileError(() => files.read('tests/c.yaml'), 'PJ-E004', 404);
  });

  it('giới hạn 5MB text ngoài io/ → PJ-E003 413; io/ nhận binary lớn hơn', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    expectFileError(
      () => files.write('tags/big.yaml', Buffer.alloc(TEXT_LIMIT_BYTES + 1), undefined),
      'PJ-E003',
      413,
    );
    const entry = files.write('io/blob.bin', Buffer.alloc(TEXT_LIMIT_BYTES + 1), undefined);
    expect(entry.size).toBe(TEXT_LIMIT_BYTES + 1);
    const read = files.read('io/blob.bin');
    expect(read.contentBase64).toBeDefined();
  });

  it('watcher: sửa ngoài phát files.changed; tự ghi không tự kích trùng', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    const changes: Array<{ path: string; etag: string | null }> = [];
    files.startWatching((c) => { changes.push(c); });
    try {
      // Đợi watcher ready (chokidar quét ban đầu).
      await new Promise((r) => setTimeout(r, 400));
      const entry = files.write('tests/self.yaml', Buffer.from('self'), undefined);
      expect(changes).toEqual([{ path: 'tests/self.yaml', etag: entry.etag }]);
      await new Promise((r) => setTimeout(r, 600));
      expect(changes).toHaveLength(1);
      await writeFile(join(dir, 'tests', 'external.yaml'), 'ext');
      await viWait(() => changes.some((c) => c.path === 'tests/external.yaml'));
      const ext = changes.find((c) => c.path === 'tests/external.yaml');
      expect(ext?.etag).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      await files.close();
    }
  });

  it('watcher: sau close không phát onChange nữa (callback async muộn của session)', async () => {
    const dir = await tempProject();
    const files = new FileService(dir);
    const changes: Array<{ path: string; etag: string | null }> = [];
    files.startWatching((c) => { changes.push(c); });
    expect(files.closed).toBe(false);
    await files.close();
    expect(files.closed).toBe(true);
    files.write('tests/after-close.yaml', Buffer.from('x'), undefined);
    await writeFile(join(dir, 'tests', 'external-after-close.yaml'), 'y');
    await new Promise((r) => setTimeout(r, 500));
    expect(changes).toEqual([]);
  });
});

describe('REST /api/v1/files', () => {
  it('list/read/write/delete/rename + etag 412 + quyền witness/trainee', async () => {
    const dir = await tempProject();
    const witness = generateRoleToken('witness');
    const trainee = generateRoleToken('trainee');
    const server = await createServer(dir, {
      config: { port: 0, host: '0.0.0.0' },
      silent: true,
      auth: { tokenHashes: { witness: witness.hash, trainee: trainee.hash } },
    });
    servers.push(server);
    const inject = (opts: {
      method: 'GET' | 'PUT' | 'POST' | 'DELETE';
      url: string;
      headers?: Record<string, string>;
      payload?: Record<string, unknown>;
      remoteAddress?: string;
    }) => server.fastify.inject(opts);

    const list = await inject({ method: 'GET', url: '/api/v1/files?dir=tags' });
    expect(list.statusCode).toBe(200);
    expect(list.json<{ items: unknown[] }>().items.length).toBeGreaterThan(0);

    const put = await inject({
      method: 'PUT',
      url: '/api/v1/files/content?path=tests/rest.yaml',
      payload: { content: 'x: 1\n' },
    });
    expect(put.statusCode).toBe(200);
    const etag = put.json<{ etag: string }>().etag;

    const conflict = await inject({
      method: 'PUT',
      url: '/api/v1/files/content?path=tests/rest.yaml',
      payload: { content: 'x: 2\n' },
    });
    expect(conflict.statusCode).toBe(412);
    expect(conflict.json<{ error: { code: string } }>().error.code).toBe('PJ-E002');

    const read = await inject({
      method: 'GET',
      url: '/api/v1/files/content?path=tests/rest.yaml',
      headers: { authorization: `Bearer ${witness.token}` },
      remoteAddress: '192.168.1.50',
    });
    expect(read.statusCode).toBe(200);
    expect(read.json<{ content: string }>().content).toBe('x: 1\n');

    const witnessWrite = await inject({
      method: 'PUT',
      url: '/api/v1/files/content?path=tests/rest.yaml',
      headers: { authorization: `Bearer ${witness.token}`, 'if-match': etag },
      payload: { content: 'x: 3\n' },
      remoteAddress: '192.168.1.50',
    });
    expect(witnessWrite.statusCode).toBe(403);
    expect(witnessWrite.json<{ error: { code: string } }>().error.code).toBe('AUTH-E002');

    const traineeRead = await inject({
      method: 'GET',
      url: '/api/v1/files',
      headers: { authorization: `Bearer ${trainee.token}` },
      remoteAddress: '192.168.1.50',
    });
    expect(traineeRead.statusCode).toBe(403);

    const rename = await inject({
      method: 'POST',
      url: '/api/v1/files/rename',
      headers: { 'if-match': etag },
      payload: { from: 'tests/rest.yaml', to: 'tests/rest2.yaml' },
    });
    expect(rename.statusCode).toBe(200);
    const del = await inject({
      method: 'DELETE',
      url: '/api/v1/files/content?path=tests/rest2.yaml',
      headers: { 'if-match': etag },
    });
    expect(del.statusCode).toBe(200);

    const traversal = await inject({
      method: 'GET',
      url: '/api/v1/files/content?path=..%2Fsecret',
    });
    expect(traversal.statusCode).toBe(400);
    expect(traversal.json<{ error: { code: string } }>().error.code).toBe('PJ-E001');
  });
});

async function viWait(pred: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error('viWait timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
}
