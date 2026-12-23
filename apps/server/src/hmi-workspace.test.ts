// Test route HMI workspace/symbol/operator-log (P6.4.3 HM-01/HM-05):
// import SVG strict + etag + symlink/traversal, quyền từng vai,
// operator log đọc/xuất/xóa tường minh.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { StoreRepo, openStore, type RunStore } from '@vcs/store';
import { AuthLite, generateRoleToken } from './auth.js';
import { registerHmiRoutes } from './hmi-routes.js';
import { HmiStore } from './hmi-store.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
const apps: FastifyInstance[] = [];

afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(opts?: { hmiReadonly?: boolean }) {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-hmi-ws-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'hmi', 'screens'), { recursive: true });
  writeFileSync(
    join(dir, 'hmi', 'hmi.yaml'),
    'schemaVersion: 1\nstartScreen: overview\ntheme: auto\nstandard: default\n',
  );
  writeFileSync(
    join(dir, 'hmi', 'screens', 'overview.json'),
    JSON.stringify({
      schemaVersion: 1, id: 'overview', title: 'Tổng quan', size: { w: 1280, h: 720 },
      widgets: [
        { id: 'm1', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', inputs: {} },
        { id: 'b1', type: 'button', x: 0, y: 60, w: 100, h: 40, label: 'Chi tiết', mode: 'navigate', target: 'detail' },
      ],
    }),
  );
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const audit: string[] = [];
  const engineer = generateRoleToken('engineer');
  const witness = generateRoleToken('witness');
  const instructor = generateRoleToken('instructor');
  const trainee = generateRoleToken('trainee');
  const fastify = Fastify();
  apps.push(fastify);
  registerHmiRoutes(fastify, {
    store: new HmiStore(dir),
    tags: {},
    equipment: {},
    auth: new AuthLite({
      bindHost: '127.0.0.1',
      tokenHashes: {
        engineer: engineer.hash, witness: witness.hash,
        instructor: instructor.hash, trainee: trainee.hash,
      },
    }),
    repo,
    audit: (e) => { audit.push(`${e.action}:${e.entity}:${e.role}`); },
    ...(opts?.hmiReadonly === true ? { hmiReadonly: true } : {}),
  });
  const auth = (t: { token: string }) => ({ authorization: `Bearer ${t.token}` });
  return { dir, repo, audit, fastify, engineer, witness, instructor, trainee, auth };
}

const GOOD_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="token:bg"/></svg>';

describe('HMI workspace + symbol manager routes', () => {
  it('workspace: màn hình + dùng-ở-đâu + symbol chuẩn; trainee xem được', async () => {
    const { fastify, trainee, auth } = setup();
    const res = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/workspace', headers: auth(trainee),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      screens: Array<{ id: string; isStartScreen: boolean; symbolsUsed: string[] }>;
      symbols: Array<{ id: string; source: string; usedIn: string[] }>;
    }>();
    expect(body.screens[0]).toMatchObject({ id: 'overview', isStartScreen: true, symbolsUsed: ['motor'] });
    expect(body.symbols.find((s) => s.id === 'motor')).toMatchObject({ source: 'standard', usedIn: ['overview'] });
  });

  it('import đạt → file + audit; trùng không overwrite 409; overwrite etag lệch 409, đúng 200', async () => {
    const { dir, fastify, engineer, witness, auth, audit } = setup();
    const payload = { id: 'my_pump', title: 'Bơm riêng', category: 'pumps', svg: GOOD_SVG };
    const denied = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(witness), payload,
    });
    expect(denied.statusCode).toBe(403);

    const ok = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer), payload,
    });
    expect(ok.statusCode).toBe(200);
    const etag = ok.json<{ etag: string }>().etag;
    expect(existsSync(join(dir, 'hmi', 'symbols', 'my_pump.json'))).toBe(true);
    expect(audit).toContain('hmi.symbol.imported:my_pump:engineer');

    const dup = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer), payload,
    });
    expect(dup.statusCode).toBe(409);
    const stale = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer),
      payload: { ...payload, title: 'Khác', overwrite: true, expectedEtag: 'a'.repeat(64) },
    });
    expect(stale.statusCode).toBe(409);
    expect(readFileSync(join(dir, 'hmi', 'symbols', 'my_pump.json'), 'utf8')).toContain('Bơm riêng');

    const over = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer),
      payload: { ...payload, title: 'Bơm mới', overwrite: true, expectedEtag: etag },
    });
    expect(over.statusCode).toBe(200);
    expect(readFileSync(join(dir, 'hmi', 'symbols', 'my_pump.json'), 'utf8')).toContain('Bơm mới');
  });

  it('import SVG độc/traversal bị từ chối, không ghi file', async () => {
    const { dir, fastify, engineer, auth } = setup();
    for (const payload of [
      { id: 'evil', title: 'E', category: 'x', svg: '<g><script>alert(1)</script></g>' },
      { id: 'evil', title: 'E', category: 'x', svg: '<rect width="1" height="1" fill="url(http://evil.example/x)"/>' },
      { id: '../evil', title: 'E', category: 'x', svg: '<g><circle r="1"/></g>' },
      { id: 'evil', title: 'E', category: 'x', svg: '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><g/>' },
    ]) {
      const res = await fastify.inject({
        method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer), payload,
      });
      expect(res.statusCode).toBe(400);
      expect(res.json<{ error: { code: string } }>().error.code).toMatch(/^HMI-E00[57]$/);
    }
    expect(existsSync(join(dir, 'hmi', 'symbols', 'evil.json'))).toBe(false);
    expect(existsSync(join(dir, 'evil.json'))).toBe(false);
  });

  it('symlink hmi/symbols thoát gốc chặn import; sửa metadata + xóa symbol dự án; chuẩn không xóa', async () => {
    const { dir, fastify, engineer, auth, audit } = setup();
    const outside = mkdtempSync(join(tmpdir(), 'vcs-hmi-outside-'));
    dirs.push(outside);
    mkdirSync(join(dir, 'hmi'), { recursive: true });
    symlinkSync(outside, join(dir, 'hmi', 'symbols'), 'junction');
    const blocked = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer),
      payload: { id: 'my_pump', title: 'Bơm', category: 'pumps', svg: GOOD_SVG },
    });
    expect(blocked.statusCode).toBe(400);
    expect(existsSync(join(outside, 'my_pump.json'))).toBe(false);
    rmSync(join(dir, 'hmi', 'symbols'), { recursive: true, force: true });

    const ok = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer),
      payload: { id: 'my_pump', title: 'Bơm', category: 'pumps', svg: GOOD_SVG },
    });
    const etag = ok.json<{ etag: string }>().etag;
    const put = await fastify.inject({
      method: 'PUT', url: '/api/v1/hmi/symbols/my_pump', headers: auth(engineer),
      payload: {
        title: 'Bơm sửa', category: 'pumps-2', inputs: [],
        states: [{ name: 'normal', when: 'true' }], expectedEtag: etag,
      },
    });
    expect(put.statusCode).toBe(200);
    expect(audit).toContain('hmi.symbol.updated:my_pump:engineer');

    const delStandard = await fastify.inject({
      method: 'DELETE', url: '/api/v1/hmi/symbols/motor', headers: auth(engineer),
    });
    expect(delStandard.statusCode).toBe(404);
    const del = await fastify.inject({
      method: 'DELETE', url: '/api/v1/hmi/symbols/my_pump', headers: auth(engineer),
    });
    expect(del.statusCode).toBe(200);
    expect(existsSync(join(dir, 'hmi', 'symbols', 'my_pump.json'))).toBe(false);
    expect(audit).toContain('hmi.symbol.deleted:my_pump:engineer');
  });

  it('symlink file symbol thoát gốc: đọc/list bị chặn, không lộ nội dung ngoài dự án (gate P6.4.3)', async () => {
    const { dir, fastify, engineer, trainee, auth } = setup();
    const outside = mkdtempSync(join(tmpdir(), 'vcs-hmi-outside-file-'));
    dirs.push(outside);
    const outsideFile = join(outside, 'linked.json');
    writeFileSync(
      outsideFile,
      JSON.stringify({
        id: 'linked', title: 'SECRET-TITLE', category: 'x', size: { w: 48, h: 48 },
        inputs: [], states: [{ name: 'normal', when: 'true' }], svg: '<circle r="1"/>',
      }),
    );
    mkdirSync(join(dir, 'hmi', 'symbols'), { recursive: true });
    symlinkSync(outsideFile, join(dir, 'hmi', 'symbols', 'linked.json'));

    const read = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/symbols/linked', headers: auth(trainee),
    });
    expect(read.statusCode).toBe(400);
    expect(read.body).not.toContain('SECRET-TITLE');

    const workspace = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/workspace', headers: auth(engineer),
    });
    expect(workspace.statusCode).toBe(200);
    expect(workspace.body).not.toContain('SECRET-TITLE');
    const body = workspace.json<{ symbols: Array<{ id: string }>; errors: Array<{ message: string }> }>();
    expect(body.symbols.find((s) => s.id === 'linked')).toBeUndefined();
    expect(body.errors.some((e) => e.message.includes('thoát gốc dự án qua symlink'))).toBe(true);
  });

  it('hai import đồng thời cùng id: đúng một thắng', async () => {
    const { fastify, engineer, auth } = setup();
    const payload = { id: 'race_pump', title: 'Bơm', category: 'pumps', svg: GOOD_SVG };
    const [a, b] = await Promise.all([
      fastify.inject({ method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer), payload }),
      fastify.inject({ method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer), payload }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
  });

  it('--hmi-readonly chặn import/xóa log', async () => {
    const { fastify, engineer, auth } = setup({ hmiReadonly: true });
    const res = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/symbols/import', headers: auth(engineer),
      payload: { id: 'my_pump', title: 'Bơm', category: 'pumps', svg: GOOD_SVG },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('operator log routes', () => {
  it('trainee đọc 403; witness/instructor đọc; xuất CSV chống formula; xóa chỉ engineer + confirm/lý do/mốc', async () => {
    const { repo, fastify, engineer, witness, instructor, trainee, auth } = setup();
    repo.appendOperatorAction({
      actor: '=2+5', role: 'trainee', kind: 'tag.momentary.press',
      tag: 'START_PB', value: true, screenId: 'overview', simMs: 1200,
    });
    repo.appendOperatorAction({
      actor: 'eng-1', role: 'engineer', kind: 'tag.write', tag: 'SETPOINT', value: -5, simMs: 2000,
    });

    const denied = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/operator-log', headers: auth(trainee),
    });
    expect(denied.statusCode).toBe(403);
    for (const token of [witness, instructor, engineer]) {
      const res = await fastify.inject({
        method: 'GET', url: '/api/v1/hmi/operator-log', headers: auth(token),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json<{ total: number }>().total).toBe(2);
    }

    const csv = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/operator-log/export?format=csv', headers: auth(witness),
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain("'=2+5");
    expect(csv.body).toContain(',-5,');

    const witnessDelete = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/operator-log/delete', headers: auth(witness),
      payload: { confirm: true, reason: 'dọn', beforeId: 3 },
    });
    expect(witnessDelete.statusCode).toBe(403);
    const noMark = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/operator-log/delete', headers: auth(engineer),
      payload: { confirm: true, reason: 'dọn' },
    });
    expect(noMark.statusCode).toBe(400);
    const noReason = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/operator-log/delete', headers: auth(engineer),
      payload: { confirm: true, reason: ' ', beforeId: 3 },
    });
    expect(noReason.statusCode).toBe(400);
    expect(repo.listOperatorActions({ limit: 10, offset: 0 }).total).toBe(2);

    const deleted = await fastify.inject({
      method: 'POST', url: '/api/v1/hmi/operator-log/delete', headers: auth(engineer),
      payload: { confirm: true, reason: 'hết đợt FAT', beforeId: 2 },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json<{ deleted: number }>().deleted).toBe(1);
    expect(repo.listOperatorActions({ limit: 10, offset: 0 }).total).toBe(1);
    expect(repo.listAudit({ limit: 10, offset: 0, action: 'hmi.operator_log.deleted' }).total).toBe(1);
  });
});
