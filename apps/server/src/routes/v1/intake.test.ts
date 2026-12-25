// Test route intake: health P6.8.1 + archives/staging/upload P6.8.2
// (ma trận vai Q3=A, trần stream INTAKE-E015, origin).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { RungHealth } from '@vcs/importers';
import { AuthLite, generateRoleToken } from '../../auth.js';
import type { IntakeService } from '../../intake-service.js';
import type { JobService } from '../../jobs.js';
import {
  registerIntakeProjectRoutes,
  registerIntakeRoutes,
  registerIntakeUploadRoute,
} from './intake.js';

function health(available: boolean): RungHealth {
  return {
    available,
    expectedVersion: '0.1.0',
    expectedModelVersion: 1,
    expectedCanonicalVersion: 1,
    platform: 'linux',
    arch: 'x64',
    ...(available ? { source: 'packaged' as const, doctorVersion: '0.1.0', formats: ['tia'] } : {}),
    diagnostics: available
      ? []
      : [
          {
            code: 'INTAKE-E001',
            severity: 'error' as const,
            message: 'thiếu binary rung',
            hint: 'đặt binary vào kit',
          },
        ],
  };
}

describe('GET /api/v1/intake/rung/health', () => {
  it('engineer localhost nhận health available; unavailable vẫn 200 + diagnostic', async () => {
    for (const available of [true, false]) {
      const fastify = Fastify();
      registerIntakeRoutes(fastify, {
        auth: new AuthLite({ bindHost: '127.0.0.1' }),
        healthFn: () => Promise.resolve(health(available)),
      });
      const res = await fastify.inject({ method: 'GET', url: '/api/v1/intake/rung/health' });
      expect(res.statusCode).toBe(200);
      const body = res.json<RungHealth>();
      expect(body.available).toBe(available);
      if (!available) expect(body.diagnostics[0]?.code).toBe('INTAKE-E001');
      await fastify.close();
    }
  });

  it('trainee bị 403 (viewData), witness xem được', async () => {
    const trainee = generateRoleToken('trainee');
    const witness = generateRoleToken('witness');
    const fastify = Fastify();
    registerIntakeRoutes(fastify, {
      auth: new AuthLite({
        bindHost: '127.0.0.1',
        tokenHashes: { trainee: trainee.hash, witness: witness.hash },
      }),
      healthFn: () => Promise.resolve(health(true)),
    });
    const denied = await fastify.inject({
      method: 'GET',
      url: '/api/v1/intake/rung/health',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(denied.statusCode).toBe(403);
    const allowed = await fastify.inject({
      method: 'GET',
      url: '/api/v1/intake/rung/health',
      headers: { authorization: `Bearer ${witness.token}` },
    });
    expect(allowed.statusCode).toBe(200);
    await fastify.close();
  });

  it('không có route inspect HTTP trần (upload là /archives P6.8.2)', async () => {
    const fastify = Fastify();
    registerIntakeRoutes(fastify, {
      auth: new AuthLite({ bindHost: '127.0.0.1' }),
      healthFn: () => Promise.resolve(health(true)),
    });
    for (const url of ['/api/v1/intake/inspect', '/api/v1/intake/upload']) {
      const res = await fastify.inject({ method: 'POST', url });
      expect(res.statusCode, url).toBe(404);
    }
    await fastify.close();
  });
});

describe('route intake archives/staging P6.8.2 (vai Q3=A)', () => {
  function stubService(): IntakeService {
    const entry = { id: 'x', kind: 'plc-archive', name: 'x.zap21' };
    return {
      list: () => Promise.resolve([{ entry, artifactsPresent: true }]),
      get: () => Promise.resolve({ entry, snapshot: { schemaVersion: 1 } }),
      remove: () => entry,
      exportTags: () =>
        Promise.resolve({ filename: 'x-tags.csv', mime: 'text/csv', bytes: Buffer.from('a,b') }),
      previewStaging: () => Promise.resolve({ items: [], summary: {}, diagnostics: [], diff: '' }),
      commitStaging: () => Promise.resolve({ committed: [], tagsFile: 'tags/tags.yaml' }),
      upload: () => Promise.resolve({ entry, snapshot: { schemaVersion: 1 } }),
      listBaselines: () => [{ baseline: { id: 'b1', archiveId: 'x' }, archivePresent: true }],
      createBaseline: () => Promise.resolve({ id: 'b1', archiveId: 'x' }),
      removeBaseline: () => ({ id: 'b1', archiveId: 'x' }),
      diffArchives: () => Promise.resolve({ diff: { items: [] }, meta: { leftId: 'x', rightId: 'x' } }),
      exportDiff: () =>
        Promise.resolve({ filename: 'diff.zip', mime: 'application/zip', bytes: Buffer.from('PK') }),
    } as unknown as IntakeService;
  }

  function setup() {
    const tokens = {
      engineer: generateRoleToken('engineer'),
      witness: generateRoleToken('witness'),
      instructor: generateRoleToken('instructor'),
      trainee: generateRoleToken('trainee'),
    };
    const auth = new AuthLite({
      bindHost: '127.0.0.1',
      tokenHashes: {
        engineer: tokens.engineer.hash,
        witness: tokens.witness.hash,
        instructor: tokens.instructor.hash,
        trainee: tokens.trainee.hash,
      },
    });
    const dir = mkdtempSync(join(tmpdir(), 'vcs-intake-route-'));
    const fastify = Fastify();
    fastify.addContentTypeParser('application/octet-stream', (_req, payload, done) => {
      done(null, payload);
    });
    registerIntakeProjectRoutes(fastify, { intake: stubService(), auth });
    registerIntakeUploadRoute(fastify, {
      auth,
      maxUploadBytes: 16,
      session: () => ({ intake: stubService(), dir }),
    });
    return { fastify, tokens, dir };
  }

  it('trainee 403 mọi route; witness xem/xuất/preview được, ghi bị 403; engineer ghi được', async () => {
    const { fastify, tokens, dir } = setup();
    const h = (t: { token: string }) => ({ authorization: `Bearer ${t.token}` });
    const cases: Array<[string, string, Record<string, unknown>?]> = [
      ['GET', '/api/v1/intake/archives'],
      ['GET', '/api/v1/intake/archives/x'],
      ['GET', '/api/v1/intake/archives/x/tags/export?format=csv'],
      ['POST', '/api/v1/intake/archives/x/staging/preview', {}],
      [
        'POST',
        '/api/v1/intake/archives/x/staging/commit',
        { selected: [], expectedTagsHash: 'a'.repeat(64) },
      ],
      ['DELETE', '/api/v1/intake/archives/x'],
      ['GET', '/api/v1/intake/baselines'],
      ['POST', '/api/v1/intake/diff', { leftId: 'x', rightId: 'x' }],
      ['POST', '/api/v1/intake/diff/export', { leftId: 'x', rightId: 'x', format: 'zip' }],
      ['POST', '/api/v1/intake/baselines', { archiveId: 'x' }],
      ['DELETE', '/api/v1/intake/baselines/b1'],
    ];
    for (const [method, url, payload] of cases) {
      const res = await fastify.inject({
        method: method as 'GET',
        url,
        headers: h(tokens.trainee),
        ...(payload !== undefined ? { payload } : {}),
      });
      expect(res.statusCode, `trainee ${method} ${url}`).toBe(403);
    }
    for (const role of ['witness', 'instructor'] as const) {
      for (const [method, url, payload] of cases.filter((_, i) => [0, 1, 2, 3, 6, 7, 8].includes(i))) {
        const res = await fastify.inject({
          method: method as 'GET',
          url,
          headers: h(tokens[role]),
          ...(payload !== undefined ? { payload } : {}),
        });
        expect(res.statusCode, `${role} ${method} ${url}`).toBe(200);
      }
      for (const [method, url, payload] of cases.filter((_, i) => [4, 5, 9, 10].includes(i))) {
        const res = await fastify.inject({
          method: method as 'GET',
          url,
          headers: h(tokens[role]),
          ...(payload !== undefined ? { payload } : {}),
        });
        expect(res.statusCode, `${role} ${method} ${url}`).toBe(403);
      }
    }
    const commit = await fastify.inject({
      method: 'POST',
      url: '/api/v1/intake/archives/x/staging/commit',
      headers: h(tokens.engineer),
      payload: { selected: [], expectedTagsHash: 'a'.repeat(64) },
    });
    expect(commit.statusCode).toBe(200);
    const baseline = await fastify.inject({
      method: 'POST',
      url: '/api/v1/intake/baselines',
      headers: h(tokens.engineer),
      payload: { archiveId: 'x', name: 'Baseline S3' },
    });
    expect(baseline.statusCode).toBe(201);
    await fastify.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('upload stream: engineer 201, witness 403, vượt trần INTAKE-E015, origin lạ 403', async () => {
    const { fastify, tokens, dir } = setup();
    const headers = (t: { token: string }) => ({
      authorization: `Bearer ${t.token}`,
      'content-type': 'application/octet-stream',
      'x-vcs-filename': encodeURIComponent('x.zap21'),
    });
    const ok = await fastify.inject({
      method: 'POST',
      url: '/api/v1/intake/archives',
      headers: headers(tokens.engineer),
      payload: Buffer.from('zip!'),
    });
    expect(ok.statusCode).toBe(201);
    const witness = await fastify.inject({
      method: 'POST',
      url: '/api/v1/intake/archives',
      headers: headers(tokens.witness),
      payload: Buffer.from('zip!'),
    });
    expect(witness.statusCode).toBe(403);
    const big = await fastify.inject({
      method: 'POST',
      url: '/api/v1/intake/archives',
      headers: headers(tokens.engineer),
      payload: Buffer.alloc(64, 1),
    });
    expect(big.statusCode).toBe(413);
    expect(big.json<{ error: { code: string } }>().error.code).toBe('INTAKE-E015');
    const origin = await fastify.inject({
      method: 'POST',
      url: '/api/v1/intake/archives',
      headers: { ...headers(tokens.engineer), origin: 'https://evil.example' },
      payload: Buffer.from('zip!'),
    });
    expect(origin.statusCode).toBe(403);
    await fastify.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('gate: upload lớn job bị hủy khi queued → 409 INTAKE-E009, không 500', async () => {
    const engineer = generateRoleToken('engineer');
    const auth = new AuthLite({
      bindHost: '127.0.0.1',
      tokenHashes: { engineer: engineer.hash },
    });
    const dir = mkdtempSync(join(tmpdir(), 'vcs-intake-job-'));
    const fastify = Fastify();
    fastify.addContentTypeParser('application/octet-stream', (_req, payload, done) => {
      done(null, payload);
    });
    const jobs = {
      submit: () => ({ id: 'job-1' }),
      waitFor: () => Promise.resolve({ id: 'job-1', state: 'cancelled' }),
      cancel: () => ({ id: 'job-1', state: 'cancelled' }),
    } as unknown as JobService;
    registerIntakeUploadRoute(fastify, {
      auth,
      maxUploadBytes: 16 * 1024 * 1024,
      session: () => ({ intake: stubService(), dir, jobs }),
    });
    const res = await fastify.inject({
      method: 'POST',
      url: '/api/v1/intake/archives',
      headers: {
        authorization: `Bearer ${engineer.token}`,
        'content-type': 'application/octet-stream',
        'x-vcs-filename': encodeURIComponent('big.zap21'),
      },
      payload: Buffer.alloc(5 * 1024 * 1024 + 1, 1),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('INTAKE-E009');
    await fastify.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
