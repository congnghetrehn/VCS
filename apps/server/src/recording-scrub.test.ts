// Test API scrub/derive/export recording (P6.2.5 commit 2) trên crusher thật.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, afterEach } from 'vitest';
import { buildTraceIndex, traceStateAt, type RecordingTraceFile } from '@vcs/schemas';
import { convertRecordingToTest } from '@vcs/testing';
import type { JournalEvent, RecordingFile } from '@vcs/schemas';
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
  const dir = mkdtempSync(join(tmpdir(), 'vcs-scrub-'));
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

async function recordCrusher(
  session: ProjectSession,
  eng: Record<string, string>,
): Promise<string> {
  const start = await session.routes.inject({
    method: 'POST', url: '/api/v1/run/recordings/start',
    headers: eng, payload: { label: 'scrub' },
  });
  const id = start.json<{ id: string }>().id;
  expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
  expect(session.service.step(10).ok).toBe(true);
  const stop = await session.routes.inject({
    method: 'POST', url: '/api/v1/run/recordings/stop', headers: eng, payload: {},
  });
  expect(stop.statusCode).toBe(200);
  return id;
}

describe('API recording scrub/derive/export (P6.2.5)', () => {
  it('record mới có trace artifact: detail/events/trace/state/export + audit', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const id = await recordCrusher(session, eng);

    const detail = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}`, headers: eng,
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json<{
      projectName: string;
      trace: { provenance: string; pointCount: number; tags: unknown[] } | null;
    }>();
    expect(body.trace?.provenance).toBe('recorded');
    expect(body.trace?.pointCount).toBeGreaterThan(0);

    const events = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/events?kind=tag.write`, headers: eng,
    });
    expect(events.json<{ total: number }>().total).toBeGreaterThanOrEqual(1);

    const trace = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/trace?tags=ESTOP_OK&maxPoints=100`,
      headers: eng,
    });
    expect(trace.statusCode).toBe(200);
    expect(trace.json<{ series: { tag: string }[] }>().series[0]?.tag).toBe('ESTOP_OK');

    const state = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/state?offset=5&tags=ESTOP_OK`,
      headers: eng,
    });
    expect(state.statusCode).toBe(200);
    expect(state.json<{ values: { value: unknown }[] }>().values[0]?.value).toBe(true);

    const csv = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/export?format=csv`, headers: eng,
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain('offset,simTimeMs,tag,value');
    const yaml = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/export?format=yaml`, headers: eng,
    });
    expect(yaml.body).toContain('source: recording');
    const gz = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/export?format=recording`, headers: eng,
    });
    expect(gz.rawPayload[0]).toBe(0x1f);
    const audit = session.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action);
    expect(audit).toContain('recording.exported');
  }, 60000);

  it('vai: witness xem/xuất, trainee 403, witness derive 403', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const id = await recordCrusher(session, eng);
    const witness = auth(tokens['witness']);
    const trainee = auth(tokens['trainee']);
    expect((await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/state?offset=0`, headers: witness,
    })).statusCode).toBe(200);
    expect((await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/export?format=csv`, headers: witness,
    })).statusCode).toBe(200);
    expect((await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}`, headers: trainee,
    })).statusCode).toBe(403);
    expect((await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/derive-trace`,
      headers: witness, payload: {},
    })).statusCode).toBe(403);
  }, 60000);

  it('derive recording cũ (không trace) → derived-replay matched + khôi phục sim sống', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const id = await recordCrusher(session, eng);
    // Giả lập recording cũ P6.2.1: chỉ journal artifact, không trace.
    session.store.driver
      .prepare("DELETE FROM run_traces WHERE kind='trace'")
      .run();
    expect(await session.recordings.loadTrace(id)).toBeUndefined();
    const stateBefore = await session.routes.inject({
      method: 'GET', url: `/api/v1/run/recordings/${id}/state?offset=0`, headers: eng,
    });
    expect(stateBefore.statusCode).toBe(409);
    const stepBefore = session.service.simState().stepCount;
    const ctx = { actor: 'eng', role: 'engineer' as const, via: 'token' as const };
    const out = await session.recordings.deriveTrace(ctx, id, false);
    expect(out['alreadyExisted']).toBe(false);
    expect(out['restoredLive']).toBe(true);
    const meta = out['meta'] as { provenance: string; status?: string };
    expect(meta.provenance).toBe('derived-replay');
    expect(meta.status).toBe('matched');
    expect(session.service.simState().stepCount).toBe(stepBefore);
    const audit = session.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action);
    expect(audit).toContain('recording.trace-derived');
    // Derive lần hai: đã có trace.
    const again = await session.recordings.deriveTrace(ctx, id, false);
    expect(again['alreadyExisted']).toBe(true);
  }, 60000);

  it('perf: state 1M điểm + converter 100k event (số thật)', () => {
    const points = [];
    for (let i = 0; i < 1_000_000; i++) {
      points.push({ tag: 'LEVEL', offset: i, simTimeMs: i * 10, value: i % 100 });
    }
    const trace: RecordingTraceFile = {
      header: {
        schema: 'vcs-recording-trace', version: 1, recordingId: 'rec-perf',
        provenance: 'recorded', deterministic: true, stepMs: 10,
        startSimTimeMs: 0, totalSteps: 1_000_000,
        tags: [{ name: 'LEVEL', kind: 'number' }],
        coverage: { capturedTags: 1, skippedStringTags: [], skippedMdbTags: [], droppedTotal: 0 },
      },
      points,
      footer: { schema: 'vcs-recording-trace-footer', version: 1, pointCount: points.length, droppedTotal: 0 },
    };
    const idx = buildTraceIndex(trace);
    const t0 = performance.now();
    for (let q = 0; q < 1000; q++) traceStateAt(idx, 500_000 + q);
    const stateMs = performance.now() - t0;
    console.log(`perf state 1M points x1000: ${stateMs.toFixed(2)}ms`);
    expect(stateMs).toBeLessThan(100);

    const events: JournalEvent[] = [];
    for (let i = 0; i < 100_000; i++) {
      events.push({
        seq: i, step: i, offset: i, simTimeMs: i * 100, source: 'hmi',
        applied: 'immediate', kind: 'tag.write',
        name: `TAG_${String(i % 50)}`, value: i % 2 === 0,
      });
    }
    const file: RecordingFile = {
      header: {
        schema: 'vcs-recording', version: 1, id: 'rec-perf', projectName: 'Perf',
        projectHash: 'a'.repeat(64), seed: 1, stepMs: 100, startStep: 0,
        startSimTimeMs: 0, deterministic: true, controllers: [], snapshot: {},
      },
      events,
      footer: {
        schema: 'vcs-recording-footer', version: 1, endStep: 100_000,
        endSimTimeMs: 10_000_000, totalSteps: 100_000, eventCount: events.length,
        traceHash: 'a'.repeat(64), warnings: [],
      },
    };
    const t1 = performance.now();
    const converted = convertRecordingToTest(file, { slug: 'perf' });
    const convertMs = performance.now() - t1;
    console.log(`perf convert 100k events: ${convertMs.toFixed(1)}ms steps=${String(converted.steps.length)}`);
    expect(converted.steps.length).toBeGreaterThan(100_000);
  }, 60000);

  it('seek đưa sim sống về mốc offset + audit; preview chạy thật đạt', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const id = await recordCrusher(session, eng);
    const ctx = { actor: 'eng', role: 'engineer' as const, via: 'token' as const };
    const seek = await session.recordings.seek(ctx, id, 5, false);
    expect(seek['offset']).toBe(5);
    expect(seek['stepsReplayed']).toBe(6);
    const audit = session.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action);
    expect(audit).toContain('recording.seek');

    const preview = await session.recordings.previewToTest(ctx, id, {
      slug: 'scrub-preview',
      expectations: [
        { kind: 'assert', expr: 'ESTOP_OK == true', offset: 10 },
      ],
      pulseSeqs: [],
      faultClearEquipment: {},
      isolation: 'baseline',
    });
    expect(preview['blocked']).toEqual([]);
    expect(preview['passed']).toBe(true);
    expect(String(preview['yaml'])).toContain('ESTOP_OK == true');
    expect(Array.isArray(preview['candidates'])).toBe(true);
  }, 120000);

  it('vai seek/preview: instructor được, witness/trainee 403; seek thiếu confirm 400', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const id = await recordCrusher(session, eng);
    const instructor = auth(tokens['instructor']);
    const witness = auth(tokens['witness']);
    expect((await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/seek`,
      headers: instructor, payload: { offset: 2 },
    })).statusCode).toBe(400);
    expect((await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/seek`,
      headers: witness, payload: { offset: 2, confirm: true },
    })).statusCode).toBe(403);
    const previewJob = await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/to-test/preview`,
      headers: instructor, payload: { slug: 'inst-preview' },
    });
    expect(previewJob.statusCode).toBe(202);
    expect((await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/to-test/preview`,
      headers: witness, payload: { slug: 'wit-preview' },
    })).statusCode).toBe(403);
  }, 120000);

  it('lưu test: preview đạt mới ghi, 409 khi đã có, etag ghi đè, instructor 403', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const instructor = auth(tokens['instructor']);
    const id = await recordCrusher(session, eng);
    const body = {
      slug: 'saved-one',
      expectations: [{ kind: 'assert', expr: 'ESTOP_OK == true', offset: 10 }],
    };
    expect((await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/to-test`,
      headers: instructor, payload: body,
    })).statusCode).toBe(403);

    const saved = await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/to-test`,
      headers: eng, payload: body,
    });
    expect(saved.statusCode).toBe(200);
    const savedBody = saved.json<{ path: string; etag: string }>();
    expect(savedBody.path).toBe('tests/recorded/saved-one.test.yaml');
    const abs = join(session.dir, 'tests', 'recorded', 'saved-one.test.yaml');
    expect(existsSync(abs)).toBe(true);
    expect(readFileSync(abs, 'utf8')).toContain('source: recording');

    const again = await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/to-test`,
      headers: eng, payload: body,
    });
    expect(again.statusCode).toBe(409);

    const overwrite = await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/to-test`,
      headers: eng, payload: { ...body, etag: savedBody.etag },
    });
    expect(overwrite.statusCode).toBe(200);
    const audit = session.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action);
    expect(audit).toContain('recording.to-test.saved');
  }, 120000);

  it('preview fail → không ghi file (422)', async () => {
    const { session, tokens } = await openCrusher();
    const eng = auth(tokens['engineer']);
    const id = await recordCrusher(session, eng);
    const res = await session.routes.inject({
      method: 'POST', url: `/api/v1/run/recordings/${id}/to-test`,
      headers: eng,
      payload: {
        slug: 'will-fail',
        expectations: [{ kind: 'assert', expr: 'ESTOP_OK == false', offset: 10 }],
      },
    });
    expect(res.statusCode).toBe(422);
    expect(existsSync(join(session.dir, 'tests', 'recorded', 'will-fail.test.yaml'))).toBe(false);
  }, 120000);
});