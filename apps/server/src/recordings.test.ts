// Test API recordings + ma trận vai (P6.2.1 commit 3) trên session
// crusher thật (bản sao tạm): start → ghi tag/step → stop → artifact
// gzip parse được, audit đủ, xóa tường minh.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthLite, generateRoleToken } from './auth.js';
import { resolveServerConfig } from './config.js';
import { ProjectSession } from './project-session.js';

const CRUSHER = join(
  fileURLToPath(new URL('../../..', import.meta.url)),
  'examples',
  'crusher-sequence',
);

const sessions: ProjectSession[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function openCrusher(): Promise<{
  session: ProjectSession;
  tokens: Record<'engineer' | 'witness' | 'instructor' | 'trainee', string>;
}> {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-rec-'));
  dirs.push(dir);
  const projectDir = join(dir, 'crusher-sequence');
  cpSync(CRUSHER, projectDir, { recursive: true });
  const tokens = {} as Record<'engineer' | 'witness' | 'instructor' | 'trainee', string>;
  const hashes: Record<string, string> = {};
  for (const role of ['engineer', 'witness', 'instructor', 'trainee'] as const) {
    const { token, hash } = generateRoleToken(role);
    tokens[role] = token;
    hashes[role] = hash;
  }
  const session = await ProjectSession.open('crusher-sequence', projectDir, {
    auth: new AuthLite({ bindHost: '127.0.0.1', tokenHashes: hashes }),
    config: resolveServerConfig({ port: 0 }),
    noComms: true,
  });
  sessions.push(session);
  return { session, tokens };
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

describe('API /api/v1/run/recordings', () => {
  it('engineer start→step→stop: artifact gzip, audit, list, delete', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const start = await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/start',
      headers: eng, payload: { label: 'ca 1' },
    });
    expect(start.statusCode).toBe(200);
    const started = start.json<{ id: string; deterministic: boolean }>();
    expect(started.deterministic).toBe(true);

    // Start chồng → REC-E001 409.
    const again = await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/start', headers: eng, payload: {},
    });
    expect(again.statusCode).toBe(409);
    expect(again.body).toContain('REC-E001');

    expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
    expect(session.service.step(5).ok).toBe(true);

    const stop = await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/stop', headers: eng, payload: {},
    });
    expect(stop.statusCode).toBe(200);
    const stopped = stop.json<{
      id: string; artifactId: string; eventCount: number;
      totalSteps: number; traceHash: string;
    }>();
    expect(stopped.id).toBe(started.id);
    expect(stopped.artifactId).toMatch(/^[0-9a-f]{64}$/);
    expect(stopped.totalSteps).toBe(5);
    expect(stopped.eventCount).toBeGreaterThanOrEqual(2); // runstop run + tag.write
    expect(stopped.traceHash).toMatch(/^[0-9a-f]{64}$/);

    const file = await session.recordings.loadFile(started.id);
    expect(file.header.id).toBe(started.id);
    expect(file.footer.eventCount).toBe(stopped.eventCount);
    expect(file.events.some((e) => e.kind === 'tag.write' && e.source === 'hmi')).toBe(true);

    const list = await session.routes.inject({
      method: 'GET', url: '/api/v1/run/recordings', headers: eng,
    });
    expect(list.json<{ total: number }>().total).toBe(1);

    const audit = session.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action);
    expect(audit).toContain('recording.started');
    expect(audit).toContain('recording.stopped');

    const del = await session.routes.inject({
      method: 'DELETE', url: `/api/v1/run/recordings/${started.id}`, headers: eng,
    });
    expect(del.statusCode).toBe(200);
    const list2 = await session.routes.inject({
      method: 'GET', url: '/api/v1/run/recordings', headers: eng,
    });
    expect(list2.json<{ total: number }>().total).toBe(0);
    expect(session.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action))
      .toContain('recording.deleted');
  }, 60000);

  it('ma trận vai: witness xem, instructor ghi, trainee chặn, delete chỉ engineer', async () => {
    const { session, tokens } = await openCrusher();
    const witness = auth(tokens['witness']);
    const instructor = auth(tokens['instructor']);
    const trainee = auth(tokens['trainee']);

    expect((await session.routes.inject({
      method: 'GET', url: '/api/v1/run/recordings', headers: witness,
    })).statusCode).toBe(200);
    expect((await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/start', headers: witness, payload: {},
    })).statusCode).toBe(403);
    expect((await session.routes.inject({
      method: 'GET', url: '/api/v1/run/recordings', headers: trainee,
    })).statusCode).toBe(403);

    const start = await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/start', headers: instructor, payload: {},
    });
    expect(start.statusCode).toBe(200);
    const id = start.json<{ id: string }>().id;
    // Xóa khi đang ghi → 409 kể cả engineer.
    expect((await session.routes.inject({
      method: 'DELETE', url: `/api/v1/run/recordings/${id}`,
      headers: auth(tokens['engineer']),
    })).statusCode).toBe(409);
    expect((await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/stop', headers: instructor, payload: {},
    })).statusCode).toBe(200);
    expect((await session.routes.inject({
      method: 'DELETE', url: `/api/v1/run/recordings/${id}`, headers: instructor,
    })).statusCode).toBe(403);
    // Stop khi không ghi → REC-E001; xóa id lạ → REC-E002.
    const stopAgain = await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/stop', headers: instructor, payload: {},
    });
    expect(stopAgain.statusCode).toBe(409);
    expect(stopAgain.body).toContain('REC-E001');
    const delMissing = await session.routes.inject({
      method: 'DELETE', url: '/api/v1/run/recordings/rec-khong-co',
      headers: auth(tokens['engineer']),
    });
    expect(delMissing.statusCode).toBe(404);
    expect(delMissing.body).toContain('REC-E002');
  }, 60000);

  it('replay job: hash trùng, runs kind=replay, audit; witness bị chặn', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const start = await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/start', headers: eng, payload: {},
    });
    const id = start.json<{ id: string }>().id;
    expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
    expect(session.service.plantManualSet('PS01', true).ok).toBe(true);
    expect(session.service.step(20).ok).toBe(true);
    expect(session.service.plantFaultPreset('CR01', 'noRunFeedback').ok).toBe(true);
    expect(session.service.step(10).ok).toBe(true);
    await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/stop', headers: eng, payload: {},
    });

    expect((await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/replay`,
      headers: auth(tokens['witness']), payload: {},
    })).statusCode).toBe(403);

    const replay = await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/replay`, headers: eng, payload: {},
    });
    expect(replay.statusCode).toBe(202);
    const jobId = replay.json<{ job: { id: string } }>().job.id;
    let job = session.jobs.get(jobId);
    for (let i = 0; i < 100 && job !== undefined && job.state !== 'done' && job.state !== 'error'; i += 1) {
      await new Promise((r) => { setTimeout(r, 100); });
      job = session.jobs.get(jobId);
    }
    expect(job?.state).toBe('done');
    const result = session.repo.getJob(jobId)?.result as { status: string; deterministic: boolean };
    expect(result.status).toBe('matched');
    expect(result.deterministic).toBe(true);
    const runs = session.repo.listRuns({ limit: 10, offset: 0 }).items;
    expect(runs.some((r) => r.kind === 'replay' && r.status === 'done')).toBe(true);
    expect(session.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action))
      .toContain('recording.replayed');
    const last = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/replay-result`, headers: eng,
    });
    expect(last.statusCode).toBe(200);
    expect(last.json<{ result: { status: string } }>().result.status).toBe('matched');
  }, 60000);

  it('history API: điểm ESTOP_OK sau step, downsample minmax, witness xem được', async () => {
    const { session, tokens } = await openCrusher();
    expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
    expect(session.service.step(10).ok).toBe(true);
    expect(session.service.tagWrite('ESTOP_OK', false).ok).toBe(true);
    expect(session.service.step(5).ok).toBe(true);
    const res = await session.routes.inject({
      method: 'GET',
      url: '/api/v1/run/history?tag=ESTOP_OK&maxPoints=10&method=minmax',
      headers: auth(tokens['witness']),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      tag: string; method: string; points: Array<{ t: number; v: number }>;
      totalInRange: number; droppedTotal: number;
    }>();
    expect(body.tag).toBe('ESTOP_OK');
    expect(body.method).toBe('minmax');
    expect(body.totalInRange).toBeGreaterThanOrEqual(2);
    expect(body.points.some((p) => p.v === 1)).toBe(true);
    expect(body.points.some((p) => p.v === 0)).toBe(true);
    expect(body.droppedTotal).toBe(0);
    const bad = await session.routes.inject({
      method: 'GET', url: '/api/v1/run/history?maxPoints=1',
      headers: auth(tokens['engineer']),
    });
    expect(bad.statusCode).toBe(400);
  }, 60000);

  it('đóng session khi đang ghi: bản ghi được dừng + lưu artifact', async () => {
    const { session, tokens } = await openCrusher();
    const start = await session.routes.inject({
      method: 'POST', url: '/api/v1/run/recordings/start',
      headers: auth(tokens['engineer']), payload: {},
    });
    const id = start.json<{ id: string }>().id;
    expect(session.service.step(2).ok).toBe(true);
    const diagnostics = await session.close();
    sessions.splice(sessions.indexOf(session), 1);
    expect(diagnostics).toEqual([]);
    // Store đã đóng theo session — mở lại DB kiểm hàng recording đã ended.
    const { openStore, StoreRepo } = await import('@vcs/store');
    const store = openStore(session.dir);
    try {
      const rec = new StoreRepo(store.driver).getRecording(id);
      expect(rec?.ended).toBeDefined();
      expect(rec?.artifactId).toMatch(/^[0-9a-f]{64}$/);
      expect(rec?.totalSteps).toBe(2);
    } finally {
      store.close();
    }
  }, 60000);
});
