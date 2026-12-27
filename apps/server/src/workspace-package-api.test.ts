// Test API gói dự án (P6.0.5 Q2=A): export → job → artifact download,
// import raw octet-stream ?id=, audit exported/imported, id trùng 409.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type RunningServer } from './server.js';
import { WorkspaceService } from './workspace.js';

const servers: RunningServer[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-pkg-api-'));
}

function makeWorkspace(ids: string[]): string {
  const dir = tmp();
  const ws = new WorkspaceService(dir);
  for (const id of ids) {
    ws.create({
      id,
      name: `Project ${id}`,
      language: 'vi',
      seed: 1,
      stepMs: 10,
      controller: 'demo-loopback',
      template: 'empty',
    });
  }
  return dir;
}

async function start(dir: string): Promise<RunningServer> {
  const server = await createServer(dir, { config: { port: 0 }, silent: true });
  servers.push(server);
  await server.start();
  return server;
}

async function waitJob(server: RunningServer, jobId: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 100; i += 1) {
    const res = await server.fastify.inject({
      method: 'GET',
      url: `/api/v1/workspace/jobs/${jobId}`,
      remoteAddress: '127.0.0.1',
    });
    const body = res.json<Record<string, unknown>>();
    if (body['state'] === 'done' || body['state'] === 'error') return body;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('job không xong');
}

describe('export job + artifact + import (P6.0.5)', () => {
  it('export 202 → job done → artifact zip → import id mới 201 + audit', async () => {
    const dir = makeWorkspace(['a']);
    writeFileSync(join(dir, 'a', '.env'), 'SECRET=1');
    const server = await start(dir);
    const exported = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/workspace/projects/a/export',
      payload: { includeResults: false },
      remoteAddress: '127.0.0.1',
    });
    expect(exported.statusCode).toBe(202);
    const job = exported.json<Record<string, unknown>>();
    const done = await waitJob(server, job['id'] as string);
    expect(done['state']).toBe('done');
    expect(done['excludedCount']).toBeGreaterThanOrEqual(1);
    const artifact = await server.fastify.inject({
      method: 'GET',
      url: `/api/v1/workspace/jobs/${job['id'] as string}/artifact`,
      remoteAddress: '127.0.0.1',
    });
    expect(artifact.statusCode).toBe(200);
    expect(artifact.headers['content-type']).toContain('application/zip');
    const zip = artifact.rawPayload;
    expect(zip.subarray(0, 2).toString()).toBe('PK');
    // OQ-711: job done hiện tên file + hash đối chiếu được sau tải.
    expect(done['filename']).toBe('a.zip');
    expect(done['sha256']).toBe(createHash('sha256').update(zip).digest('hex'));
    expect(done['manifestSha256']).toMatch(/^[0-9a-f]{64}$/);

    const imported = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/workspace/import?id=b',
      headers: { 'content-type': 'application/octet-stream' },
      payload: zip,
      remoteAddress: '127.0.0.1',
    });
    expect(imported.statusCode).toBe(201);
    expect(imported.json<Record<string, unknown>>()['id']).toBe('b');
    expect(existsSync(join(dir, 'b', 'vcs.project.yaml'))).toBe(true);
    expect(existsSync(join(dir, 'b', '.env'))).toBe(false);

    const dashA = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/workspace/projects/a/dashboard',
      remoteAddress: '127.0.0.1',
    });
    const auditA = dashA.json<Record<string, unknown>>()['recentAudit'] as Array<{
      action: string;
    }>;
    expect(auditA.map((x) => x.action)).toContain('project.exported');
    const dashB = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/workspace/projects/b/dashboard',
      remoteAddress: '127.0.0.1',
    });
    const auditB = dashB.json<Record<string, unknown>>()['recentAudit'] as Array<{
      action: string;
    }>;
    expect(auditB.map((x) => x.action)).toContain('project.imported');
  });

  it('import id trùng → 409 PJ-E010; id sai → 400 PJ-E006; zip hỏng → 422 PJ-E012', async () => {
    const dir = makeWorkspace(['a']);
    const server = await start(dir);
    const exported = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/workspace/projects/a/export',
      payload: {},
      remoteAddress: '127.0.0.1',
    });
    const job = exported.json<Record<string, unknown>>();
    await waitJob(server, job['id'] as string);
    const artifact = await server.fastify.inject({
      method: 'GET',
      url: `/api/v1/workspace/jobs/${job['id'] as string}/artifact`,
      remoteAddress: '127.0.0.1',
    });
    const dup = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/workspace/import?id=a',
      headers: { 'content-type': 'application/octet-stream' },
      payload: artifact.rawPayload,
      remoteAddress: '127.0.0.1',
    });
    expect(dup.statusCode).toBe(409);
    expect((dup.json<Record<string, unknown>>()['error'] as { code: string }).code).toBe('PJ-E010');
    const badId = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/workspace/import?id=..%2Fx',
      headers: { 'content-type': 'application/octet-stream' },
      payload: artifact.rawPayload,
      remoteAddress: '127.0.0.1',
    });
    expect(badId.statusCode).toBe(400);
    const badZip = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/workspace/import?id=c',
      headers: { 'content-type': 'application/octet-stream' },
      payload: Buffer.from('khong phai zip'),
      remoteAddress: '127.0.0.1',
    });
    expect(badZip.statusCode).toBe(422);
    expect((badZip.json<Record<string, unknown>>()['error'] as { code: string }).code).toBe(
      'PJ-E012',
    );
    expect(existsSync(join(dir, 'c'))).toBe(false);
  });

  it('job không tồn tại → 404 JOB-E001; artifact chưa done → 404', async () => {
    const server = await start(makeWorkspace(['a']));
    const missing = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/workspace/jobs/pkg-khong-co',
      remoteAddress: '127.0.0.1',
    });
    expect(missing.statusCode).toBe(404);
    expect((missing.json<Record<string, unknown>>()['error'] as { code: string }).code).toBe(
      'JOB-E001',
    );
    const artifact = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/workspace/jobs/pkg-khong-co/artifact',
      remoteAddress: '127.0.0.1',
    });
    expect(artifact.statusCode).toBe(404);
  });

  it('export dự án không tồn tại → 404 PJ-E004', async () => {
    const server = await start(makeWorkspace(['a']));
    const res = await server.fastify.inject({
      method: 'POST',
      url: '/api/v1/workspace/projects/zzz/export',
      payload: {},
      remoteAddress: '127.0.0.1',
    });
    expect(res.statusCode).toBe(404);
    expect(readFileSync(join(server.workspace.root, 'workspace.yaml'), 'utf8')).toContain(
      'schemaVersion',
    );
  });
});
