// Test AuthLite roles-lite (M6 §3.4, P6.0.2 Q3).
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { encodeActorHeader } from '@vcs/schemas';
import {
  AuthError,
  authenticateRequest,
  AuthLite,
  generateRoleToken,
  hashToken,
  isLoopbackHost,
  loadWorkspaceTokenHashes,
  verifyTokenHash,
} from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');
const servers: RunningServer[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

describe('token vai trò + băm scrypt', () => {
  it('generate: định dạng vcs_<role>_<64 hex>, hash scrypt có tham số, verify đúng/sai', () => {
    const { token, hash } = generateRoleToken('witness');
    expect(token).toMatch(/^vcs_witness_[0-9a-f]{64}$/);
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(hash).not.toContain(token);
    expect(verifyTokenHash(token, hash)).toBe(true);
    expect(verifyTokenHash(`${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`, hash)).toBe(false);
    expect(verifyTokenHash(token, 'scrypt$999999999$8$1$AAAA$AAAA')).toBe(false);
    expect(verifyTokenHash(token, 'không-phải-băm')).toBe(false);
  });

  it('hashToken hai lần khác salt, cả hai verify được', () => {
    const t = generateRoleToken('engineer').token;
    const h1 = hashToken(t);
    const h2 = hashToken(t);
    expect(h1).not.toBe(h2);
    expect(verifyTokenHash(t, h1)).toBe(true);
    expect(verifyTokenHash(t, h2)).toBe(true);
  });
});

describe('AuthLite.authenticate / requireRole', () => {
  const witness = generateRoleToken('witness');
  const engineer = generateRoleToken('engineer');

  function makeAuth(extra?: Partial<ConstructorParameters<typeof AuthLite>[0]>): AuthLite {
    return new AuthLite({
      bindHost: '127.0.0.1',
      tokenHashes: { witness: witness.hash, engineer: engineer.hash },
      ...extra,
    });
  }

  it('localhost không token = engineer (bind loopback)', () => {
    const ctx = makeAuth().authenticate({});
    expect(ctx).toEqual({ role: 'engineer', actor: 'localhost', via: 'localhost' });
  });

  it('token đúng → vai của token + actor tự khai', () => {
    const ctx = makeAuth().authenticate({ token: witness.token, actor: 'Chị An' });
    expect(ctx).toEqual({ role: 'witness', actor: 'Chị An', via: 'token' });
  });

  it('header actor mã hóa UTF-8 (Tiến, witness) decode đúng; ASCII cũ nguyên văn (OQ-711)', () => {
    const auth = makeAuth();
    const req = (actorHeader: string) =>
      ({
        headers: { authorization: `Bearer ${witness.token}`, 'x-vcs-actor': actorHeader },
        ip: '127.0.0.1',
      }) as never;
    // Đường thật web gửi: encodeActorHeader('Tiến') thuần ASCII.
    expect(authenticateRequest(auth, req(encodeActorHeader('Tiến'))).actor).toBe('Tiến');
    expect(authenticateRequest(auth, req('witness1')).actor).toBe('witness1');
  });

  it('token sai → AUTH-E001 + audit auth.fail (vai khai, chưa xác thực)', () => {
    const audits: unknown[] = [];
    const auth = makeAuth({ onAudit: (e) => audits.push(e) });
    const bad = `vcs_witness_${'0'.repeat(64)}`;
    expect(() => auth.authenticate({ token: bad, actor: 'Kẻ lạ' })).toThrow(AuthError);
    try {
      auth.authenticate({ token: bad });
    } catch (err) {
      expect((err as AuthError).diagnostic.code).toBe('AUTH-E001');
      expect((err as AuthError).status).toBe(401);
    }
    expect(audits[0]).toMatchObject({
      actor: 'Kẻ lạ',
      role: 'witness',
      action: 'auth.fail',
      detail: { authenticated: false, claimedRole: 'witness' },
    });
  });

  it('vai chưa cấu hình token → AUTH-E001', () => {
    const trainee = generateRoleToken('trainee');
    expect(() => makeAuth().authenticate({ token: trainee.token })).toThrow(/AUTH-E001/);
  });

  it('ngoài loopback không token → AUTH-E001; có token engineer thì qua', () => {
    const auth = new AuthLite({
      bindHost: '0.0.0.0',
      tokenHashes: { engineer: engineer.hash },
    });
    expect(() => auth.authenticate({ remoteAddress: '192.168.1.50' })).toThrow(/AUTH-E001/);
    // Từ chính máy (loopback) khi bind 0.0.0.0 vẫn là engineer ngầm.
    expect(auth.authenticate({ remoteAddress: '127.0.0.1' }).role).toBe('engineer');
    expect(
      auth.authenticate({ token: engineer.token, remoteAddress: '192.168.1.50' }).via,
    ).toBe('token');
  });

  it('requireRole: witness sửa định nghĩa → AUTH-E002 403 + audit forbidden', () => {
    const audits: unknown[] = [];
    const auth = makeAuth({ onAudit: (e) => audits.push(e) });
    const ctx = auth.authenticate({ token: witness.token });
    expect(() => { auth.requireRole(ctx, 'editDefinitions'); }).toThrow(/AUTH-E002/);
    expect(() => { auth.requireRole(ctx, 'signFat'); }).not.toThrow();
    expect(audits[0]).toMatchObject({ action: 'auth.forbidden', entity: 'editDefinitions' });
  });

  it('VCS_ADMIN_TOKEN → engineer deprecated, cảnh báo AUTH-W001 một lần', () => {
    const warnings: string[] = [];
    const auth = new AuthLite({
      bindHost: '0.0.0.0',
      adminToken: 'secret-admin',
      onAdminTokenUsed: (d) => warnings.push(d.code),
    });
    const ctx = auth.authenticate({ token: 'secret-admin', remoteAddress: '192.168.1.9' });
    expect(ctx).toMatchObject({ role: 'engineer', via: 'admin-token' });
    auth.authenticate({ token: 'secret-admin', remoteAddress: '192.168.1.9' });
    expect(warnings).toEqual(['AUTH-W001']);
    expect(() => auth.authenticate({ token: 'sai', remoteAddress: '192.168.1.9' })).toThrow(
      /AUTH-E001/,
    );
  });

  it('assertCanBind: ngoài loopback không token → AUTH-E003; có token/admin/localhost thì qua', () => {
    expect(() => { new AuthLite({ bindHost: '0.0.0.0' }).assertCanBind(); }).toThrow(/AUTH-E003/);
    expect(() => { new AuthLite({ bindHost: '192.168.1.10', tokenHashes: { witness: witness.hash } }).assertCanBind(); },
    ).not.toThrow();
    expect(() => { new AuthLite({ bindHost: '0.0.0.0', adminToken: 'x' }).assertCanBind(); },
    ).not.toThrow();
    expect(() => { new AuthLite({ bindHost: '127.0.0.1' }).assertCanBind(); }).not.toThrow();
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('[::1]')).toBe(true);
    expect(isLoopbackHost('0.0.0.0')).toBe(false);
  });
});

describe('loadWorkspaceTokenHashes', () => {
  async function tmp(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-auth-'));
    dirs.push(dir);
    return dir;
  }

  it('không có workspace.yaml → không token', async () => {
    const dir = await tmp();
    await expect(loadWorkspaceTokenHashes(join(dir, 'proj'))).resolves.toEqual({});
  });

  it('đọc workspace.yaml cạnh project; thư mục cha (workspace) cũng được', async () => {
    const dir = await tmp();
    const { hash } = generateRoleToken('instructor');
    await writeFile(
      join(dir, 'workspace.yaml'),
      `schemaVersion: 1\nauth:\n  tokens:\n    instructor: "${hash}"\n`,
      'utf8',
    );
    await expect(loadWorkspaceTokenHashes(join(dir, 'proj'))).resolves.toEqual({
      instructor: hash,
    });
  });

  it('workspace.yaml sai schema (token thô) → AUTH-E004', async () => {
    const dir = await tmp();
    await writeFile(
      join(dir, 'workspace.yaml'),
      `auth:\n  tokens:\n    witness: "vcs_witness_${'a'.repeat(64)}"\n`,
      'utf8',
    );
    await expect(loadWorkspaceTokenHashes(dir)).rejects.toThrow(/AUTH-E004/);
  });

  it('workspace.yaml sai YAML → AUTH-E004', async () => {
    const dir = await tmp();
    await writeFile(join(dir, 'workspace.yaml'), 'auth: [chưa đóng\n', 'utf8');
    await expect(loadWorkspaceTokenHashes(dir)).rejects.toThrow(/AUTH-E004/);
  });
});

describe('guard route miền mutating qua createServer (P6.1.1: chỉ /api/v1/*)', () => {
  it('localhost POST qua; ngoài loopback không token 401; witness 403; engineer token qua', async () => {
    const witness = generateRoleToken('witness');
    const engineer = generateRoleToken('engineer');
    const server = await createServer(HELLO_TAGS, {
      config: { port: 0, host: '0.0.0.0' },
      silent: true,
      auth: { tokenHashes: { witness: witness.hash, engineer: engineer.hash } },
    });
    servers.push(server);
    const post = (headers: Record<string, string>, remoteAddress: string) =>
      server.fastify.inject({
        method: 'POST',
        url: '/api/v1/plc/build',
        headers,
        remoteAddress,
      });
    // Localhost không token = engineer → route chạy (200).
    expect((await post({}, '127.0.0.1')).statusCode).toBe(200);
    // Ngoài loopback không token → 401 AUTH-E001.
    const noToken = await post({}, '192.168.1.50');
    expect(noToken.statusCode).toBe(401);
    expect(noToken.json()).toMatchObject({ error: { code: 'AUTH-E001' } });
    // Witness token ngoài loopback → 403 AUTH-E002 (không sửa định nghĩa).
    const wit = await post({ authorization: `Bearer ${witness.token}` }, '192.168.1.50');
    expect(wit.statusCode).toBe(403);
    expect(wit.json()).toMatchObject({ error: { code: 'AUTH-E002' } });
    // Engineer token ngoài loopback → qua.
    const eng = await post({ authorization: `Bearer ${engineer.token}` }, '192.168.1.50');
    expect(eng.statusCode).toBe(200);
    // GET env/health ngoài loopback: route v1 tự ép quyền — không token 401,
    // witness token (viewEnv) qua. (Health cũ không token đã xóa P6.1.1.)
    const getNoToken = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/env/health',
      remoteAddress: '192.168.1.50',
    });
    expect(getNoToken.statusCode).toBe(401);
    const get = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/env/health',
      headers: { authorization: `Bearer ${witness.token}` },
      remoteAddress: '192.168.1.50',
    });
    expect(get.statusCode).toBe(200);
  });

  it('bind ngoài loopback không token nào → createServer từ chối AUTH-E003', async () => {
    await expect(
      createServer(HELLO_TAGS, { config: { port: 0, host: '0.0.0.0' }, silent: true }),
    ).rejects.toThrow(/AUTH-E003/);
  });

  it('VCS_ADMIN_TOKEN: startup warning AUTH-W001 + mutating ngoài loopback qua bằng admin', async () => {
    const server = await createServer(HELLO_TAGS, {
      config: { port: 0, host: '0.0.0.0', adminToken: 'legacy-secret' },
      silent: true,
    });
    servers.push(server);
    expect(server.startupWarnings.map((w) => w.code)).toContain('AUTH-W001');
    const res = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/plc/build',
      headers: { authorization: 'Bearer legacy-secret' },
      remoteAddress: '192.168.1.50',
    });
    expect(res.statusCode).toBe(200);
  });
});
