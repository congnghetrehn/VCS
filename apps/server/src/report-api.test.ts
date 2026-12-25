// Test API reports/gói FAT (P6.3.9 Q1–Q3) trên bản sao crusher:
// ma trận vai engineer/witness/instructor/trainee qua HTTP,
// templates/build preview+thật/download/package DRAFT/verify upload.
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const servers: RunningServer[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

describe('REST /api/v1/reports + package (crusher thật)', () => {
  it('ma trận vai + build/download/package DRAFT/verify', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-report-api-'));
    dirs.push(dir);
    await cp(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
    await rm(join(dir, 'run'), { recursive: true, force: true });
    await rm(join(dir, '.vcs'), { recursive: true, force: true });
    const witness = generateRoleToken('witness');
    const instructor = generateRoleToken('instructor');
    const trainee = generateRoleToken('trainee');
    const server = await createServer(dir, {
      config: { port: 0, host: '0.0.0.0' },
      silent: true,
      auth: {
        tokenHashes: {
          witness: witness.hash,
          instructor: instructor.hash,
          trainee: trainee.hash,
        },
      },
    });
    servers.push(server);
    const inject = server.fastify.inject.bind(server.fastify);
    const asWitness = { authorization: `Bearer ${witness.token}` };
    const asInstructor = { authorization: `Bearer ${instructor.token}` };
    const asTrainee = { authorization: `Bearer ${trainee.token}` };

    // Templates: trainee 403, còn lại 200.
    expect((await inject({ method: 'GET', url: '/api/v1/reports/templates', headers: asTrainee })).statusCode).toBe(403);
    const templates = await inject({ method: 'GET', url: '/api/v1/reports/templates', headers: asInstructor });
    expect(templates.statusCode).toBe(200);
    expect(templates.json<{ kinds: { kind: string; available: boolean }[] }>().kinds
      .find((k) => k.kind === 'loopcheck')?.available).toBe(true); // P6.3.10 mở loopcheck/sat

    // Procedure + phiên (chưa baseline/complete → chỉ DRAFT).
    const procedure = {
      kind: 'fat', id: 'FAT-API-RPT', version: 1, title: 'FAT API report',
      sections: [{ id: '1', title: 'S', steps: [{ id: '1.1', kind: 'manual', title: 'CPU' }] }],
    };
    expect((await inject({
      method: 'POST', url: '/api/v1/fat/procedures', payload: { procedure },
    })).statusCode).toBe(201);
    const sessionRes = await inject({
      method: 'POST', url: '/api/v1/fat/sessions', payload: { procedureId: 'FAT-API-RPT' },
    });
    expect(sessionRes.statusCode).toBe(201);
    const sessionId = sessionRes.json<{ id: string }>().id;

    // Preview witness được; sinh thật witness/instructor 403; engineer 201.
    const preview = await inject({
      method: 'POST', url: '/api/v1/reports/build', headers: asWitness,
      payload: { kind: 'fat', format: 'html', sourceId: sessionId, preview: true },
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json<{ html: string; draft: boolean }>().html).toContain('DRAFT');
    expect((await inject({
      method: 'POST', url: '/api/v1/reports/build', headers: asWitness,
      payload: { kind: 'fat', format: 'html', sourceId: sessionId },
    })).statusCode).toBe(403);
    expect((await inject({
      method: 'POST', url: '/api/v1/reports/build', headers: asTrainee,
      payload: { kind: 'coverage', format: 'html', preview: true },
    })).statusCode).toBe(403);
    const built = await inject({
      method: 'POST', url: '/api/v1/reports/build',
      payload: { kind: 'fat', format: 'xlsx', sourceId: sessionId },
    });
    expect(built.statusCode).toBe(201);
    const artifactId = built.json<{ artifactId: string }>().artifactId;
    const download = await inject({
      method: 'GET', url: `/api/v1/reports/download/${artifactId}`, headers: asInstructor,
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-disposition']).toContain('attachment');
    expect((await inject({
      method: 'GET', url: `/api/v1/reports/download/${artifactId}`, headers: asTrainee,
    })).statusCode).toBe(403);

    // Package: bản chính chặn 422 PKG-E002; DRAFT engineer 201.
    const main = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${sessionId}/package`, payload: {},
    });
    expect(main.statusCode).toBe(422);
    expect(main.json<{ error: { code: string } }>().error.code).toBe('PKG-E002');
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${sessionId}/package`,
      headers: asWitness, payload: { draft: true },
    })).statusCode).toBe(403);
    const pkg = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${sessionId}/package`,
      payload: { draft: true },
    });
    expect(pkg.statusCode).toBe(201);
    const pkgDto = pkg.json<{ artifactId: string; filename: string; draft: boolean }>();
    expect(pkgDto.draft).toBe(true);
    const pkgDownload = await inject({
      method: 'GET', url: `/api/v1/fat/packages/${pkgDto.artifactId}/download`,
      headers: asWitness,
    });
    expect(pkgDownload.statusCode).toBe(200);

    // Verify upload: witness được, instructor/trainee 403.
    const verifyBody = {
      filename: pkgDto.filename,
      contentBase64: pkgDownload.rawPayload.toString('base64'),
    };
    const verified = await inject({
      method: 'POST', url: '/api/v1/packages/verify', headers: asWitness, payload: verifyBody,
    });
    expect(verified.statusCode).toBe(200);
    expect(verified.json<{ exitCode: number; draft: boolean }>())
      .toMatchObject({ exitCode: 0, draft: true });
    expect((await inject({
      method: 'POST', url: '/api/v1/packages/verify', headers: asInstructor, payload: verifyBody,
    })).statusCode).toBe(403);
    expect((await inject({
      method: 'POST', url: '/api/v1/packages/verify', headers: asTrainee, payload: verifyBody,
    })).statusCode).toBe(403);

    const history = await inject({
      method: 'GET', url: '/api/v1/reports/history', headers: asInstructor,
    });
    expect(history.statusCode).toBe(200);
    expect(history.json<{ items: unknown[] }>().items.length).toBeGreaterThan(0);
  }, 90_000);
});
