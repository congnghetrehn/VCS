// Test header no-cache cho sw.js/manifest (P0.9, OQ-223) + fix Windows-only
// (OQ-418 điểm 11): setHeaders của @fastify/static nhận đường dẫn file tuyệt
// đối trên đĩa (metadata.path của @fastify/send) — trên Windows dùng dấu `\`
// nên so sánh literal `endsWith('/sw.js')` luôn false, header no-cache cho
// sw.js/manifest không bao giờ được set trên Windows.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, isNoCacheStaticPath, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');

const servers: RunningServer[] = [];
const tmpDirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of tmpDirs.splice(0)) await rm(d, { recursive: true, force: true });
});

describe('isNoCacheStaticPath', () => {
  it('đường dẫn POSIX: sw.js + manifest → true, asset khác → false', () => {
    expect(isNoCacheStaticPath('/srv/vcs/apps/web/dist/sw.js')).toBe(true);
    expect(isNoCacheStaticPath('/srv/vcs/apps/web/dist/manifest.webmanifest')).toBe(true);
    expect(isNoCacheStaticPath('/srv/vcs/apps/web/dist/index.html')).toBe(false);
    expect(isNoCacheStaticPath('/srv/vcs/apps/web/dist/assets/app-abc123.js')).toBe(false);
    // Hậu tố gần giống nhưng không phải đúng tên file.
    expect(isNoCacheStaticPath('/srv/vcs/apps/web/dist/sw.js.map')).toBe(false);
    expect(isNoCacheStaticPath('/srv/vcs/apps/web/dist/mysw.js')).toBe(false);
  });

  it('đường dẫn Windows (dấu \\): sw.js + manifest → true, asset khác → false', () => {
    expect(isNoCacheStaticPath('C:\\vcs\\apps\\web\\dist\\sw.js')).toBe(true);
    expect(isNoCacheStaticPath('D:\\Coding\\vcs\\apps\\web\\dist\\manifest.webmanifest')).toBe(true);
    expect(isNoCacheStaticPath('C:\\vcs\\apps\\web\\dist\\index.html')).toBe(false);
    expect(isNoCacheStaticPath('C:\\vcs\\apps\\web\\dist\\assets\\app-abc123.js')).toBe(false);
    expect(isNoCacheStaticPath('C:\\vcs\\apps\\web\\dist\\sw.js.map')).toBe(false);
  });
});

describe('header no-cache qua HTTP (server thật, webDistDir tạm)', () => {
  it('GET /sw.js + /manifest.webmanifest có no-cache, asset thường không có', async () => {
    const projectDir = await mkdtemp(join(tmpdir(), 'swjs-proj-'));
    tmpDirs.push(projectDir);
    const { cp } = await import('node:fs/promises');
    await cp(HELLO_TAGS, projectDir, { recursive: true });
    const distDir = await mkdtemp(join(tmpdir(), 'swjs-dist-'));
    tmpDirs.push(distDir);
    await writeFile(join(distDir, 'index.html'), '<!doctype html><title>vcs</title>', 'utf8');
    await writeFile(join(distDir, 'sw.js'), '// service worker', 'utf8');
    await writeFile(
      join(distDir, 'manifest.webmanifest'),
      '{"name":"Virtual Commissioning Studio"}',
      'utf8',
    );
    await mkdir(join(distDir, 'assets'), { recursive: true });
    await writeFile(join(distDir, 'assets', 'app.js'), '// bundle', 'utf8');

    const server = await createServer(projectDir, {
      config: { port: 0 },
      silent: true,
      webDistDir: distDir,
    });
    servers.push(server);
    await server.start();

    // server.url kết thúc bằng `/` (xem comms-routes.test.ts) nên path nối
    // vào KHÔNG có `/` đầu — `//sw.js` bị @fastify/static chặn 403 vì
    // không canonical.
    const sw = await fetch(`${server.url}sw.js`);
    expect(sw.status).toBe(200);
    expect(sw.headers.get('cache-control')).toContain('no-cache');

    const manifest = await fetch(`${server.url}manifest.webmanifest`);
    expect(manifest.status).toBe(200);
    expect(manifest.headers.get('cache-control')).toContain('no-cache');

    const asset = await fetch(`${server.url}assets/app.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get('cache-control') ?? '').not.toContain('no-cache');

    // P6.0.4 SPA fallback: deep-link/refresh route khung M6 trả
    // index.html (thay OQ-057 — nay đã có URL routing thật).
    for (const deep of ['p/hello-tags/dashboard', 'legacy/tags', 'env', 'duong-la']) {
      const res = await fetch(`${server.url}${deep}`);
      expect(res.status, deep).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(await res.text()).toContain('<title>vcs</title>');
    }
    // /api lạ + asset có đuôi file thiếu vẫn 404 tường minh (OQ-486).
    const apiUnknown = await fetch(`${server.url}api/v1/khong-co`);
    expect(apiUnknown.status).toBe(404);
    const assetMissing = await fetch(`${server.url}assets/thieu.js`);
    expect(assetMissing.status).toBe(404);
    const postUnknown = await fetch(`${server.url}p/x/dashboard`, { method: 'POST' });
    expect(postUnknown.status).toBe(404);
  });
});

describe('TLS D-007 (ADR-0009)', () => {
  it('cert/key cấu hình mà file không tồn tại → createServer ném nêu VCS_TLS_CERT, không rơi về HTTP', async () => {
    await expect(
      createServer(HELLO_TAGS, {
        config: { port: 0, tlsCertPath: 'khong-ton-tai.pem', tlsKeyPath: 'khong-ton-tai-key.pem' },
        silent: true,
      }),
    ).rejects.toThrow('VCS_TLS_CERT/VCS_TLS_KEY');
  });
});
