// Test API baselines/audit (M6 §9.9, P6.3.6 Q1–Q3) trên bản sao
// crusher: Run gate xanh → tạo baseline khóa → run gắn baseline_id →
// sửa tệp dirty → run không gắn + lý do → ma trận vai → audit
// lọc/xuất ghi audit.exported.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

const SMOKE_PASS = `suite: smoke-manual
tests:
  - id: SMOKE-1
    title: "Smoke AF01 không tự chạy"
    tags: [smoke]
    requirement: []
    isolation: baseline
    setup:
      - set: { ESTOP_OK: true }
    steps:
      - expect:
        - never: $AF01.runFb == true
          for: 500
          message: "AF01 không tự khởi động"
`;

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-baselines-api-'));
  dirs.push(dir);
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, 'run'), { recursive: true, force: true });
  await rm(join(dir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(dir, 'tests', 'manual'), { recursive: true });
  await mkdir(join(dir, 'verify'), { recursive: true });
  await writeFile(join(dir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_PASS, 'utf8');
  await writeFile(
    join(dir, 'verify', 'sets.yaml'),
    'schemaVersion: 1\nsets:\n  - id: smoke\n    tagsAny: [smoke]\n',
    'utf8',
  );
  await writeFile(
    join(dir, 'verify', 'verify.yaml'),
    'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: block\n    requiredSets: [smoke]\n',
    'utf8',
  );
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
  const inject = (opts: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { dir, inject, witness, instructor, trainee };
}

type Inject = Awaited<ReturnType<typeof start>>['inject'];

async function pollJob(inject: Inject, jobId: string): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 90_000;
  for (;;) {
    const res = await inject({ method: 'GET', url: `/api/v1/jobs/${jobId}/result` });
    const body = res.json<{ job: { state: string }; result?: Record<string, unknown> }>();
    if (['done', 'error', 'cancelled'].includes(body.job.state)) {
      expect(body.job.state).toBe('done');
      return body.result ?? {};
    }
    if (Date.now() > deadline) throw new Error(`job ${jobId} không xong: ${body.job.state}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

describe('REST /api/v1/baselines + /api/v1/audit (crusher thật)', () => {
  it('gate xanh→tạo khóa→run gắn→sửa dirty→run không gắn; vai; audit lọc/xuất', async () => {
    const { dir, inject, witness, instructor, trainee } = await start();
    const asWitness = { authorization: `Bearer ${witness.token}` };
    const asInstructor = { authorization: `Bearer ${instructor.token}` };
    const asTrainee = { authorization: `Bearer ${trainee.token}` };

    // Ma trận vai Q3 trước khi có baseline.
    expect((await inject({ method: 'GET', url: '/api/v1/baselines', headers: asTrainee })).statusCode).toBe(403);
    expect((await inject({ method: 'GET', url: '/api/v1/baselines', headers: asWitness })).statusCode).toBe(200);
    expect((await inject({ method: 'GET', url: '/api/v1/baselines', headers: asInstructor })).statusCode).toBe(200);
    expect((await inject({ method: 'GET', url: '/api/v1/audit', headers: asInstructor })).statusCode).toBe(403);
    expect((await inject({ method: 'GET', url: '/api/v1/audit', headers: asTrainee })).statusCode).toBe(403);
    expect((await inject({ method: 'GET', url: '/api/v1/audit', headers: asWitness })).statusCode).toBe(200);
    expect((await inject({
      method: 'POST', url: '/api/v1/baselines', headers: asWitness, payload: { label: 'B-x' },
    })).statusCode).toBe(403);
    expect((await inject({
      method: 'POST', url: '/api/v1/baselines', headers: asInstructor, payload: { label: 'B-x' },
    })).statusCode).toBe(403);

    // Chưa gate: preview chưa đủ điều kiện, tạo bị VF-E018.
    const preview0 = await inject({ method: 'POST', url: '/api/v1/baselines/preview', payload: {} });
    expect(preview0.statusCode).toBe(200);
    expect(preview0.json<{ gate: { eligible: boolean } }>().gate.eligible).toBe(false);
    const early = await inject({ method: 'POST', url: '/api/v1/baselines', payload: { label: 'B-001' } });
    expect(early.statusCode).toBe(422);
    expect(early.json<{ error: { code: string } }>().error.code).toBe('VF-E018');

    // Run gate xanh rồi tạo baseline khóa.
    const gate = await inject({ method: 'POST', url: '/api/v1/verify/gate/run', payload: {} });
    expect(gate.statusCode).toBe(202);
    const gateResult = await pollJob(inject, gate.json<{ jobId: string }>().jobId);
    expect((gateResult['gate'] as { verdict: string }).verdict).toBe('pass');

    const created = await inject({
      method: 'POST', url: '/api/v1/baselines',
      payload: { label: 'B-001', notes: 'phát hành FAT', programCode: 'CRUSHER-v1' },
    });
    expect(created.statusCode).toBe(201);
    const baseline = created.json<{
      id: string; label: string; locked: boolean; gateVerdict: string;
      definitionHash: string; current: boolean; fileCount: number;
    }>();
    expect(baseline.locked).toBe(true);
    expect(baseline.gateVerdict).toBe('pass');
    expect(baseline.fileCount).toBeGreaterThan(10);

    const dirtyClean = await inject({ method: 'GET', url: '/api/v1/baselines/dirty' });
    expect(dirtyClean.json<{ state: string }>().state).toBe('clean');
    const dash = await inject({ method: 'GET', url: '/api/v1/verify/dashboard' });
    expect(dash.json<{ baseline: { current: { label: string }; dirty: { state: string } } }>()
      .baseline.current.label).toBe('B-001');

    // Run chính thức lúc sạch gắn baseline_id + nhãn.
    const run1 = await inject({
      method: 'POST', url: '/api/v1/verify/runs', payload: { setIds: ['smoke'] },
    });
    const run1Result = await pollJob(inject, run1.json<{ jobId: string }>().jobId);
    const detail1 = await inject({
      method: 'GET', url: `/api/v1/verify/runs/${String(run1Result['runId'])}`,
    });
    expect(detail1.json<{ run: { baselineId?: string; baselineLabel?: string } }>().run.baselineId)
      .toBe(baseline.id);
    expect(detail1.json<{ run: { baselineLabel?: string } }>().run.baselineLabel).toBe('B-001');

    // Xóa run gắn baseline khóa + gate run đều bị chặn.
    const delAttached = await inject({
      method: 'DELETE', url: `/api/v1/verify/runs/${String(run1Result['runId'])}`,
    });
    expect(delAttached.statusCode).toBe(409);
    const delGate = await inject({
      method: 'DELETE', url: `/api/v1/verify/runs/${String(gateResult['runId'])}`,
    });
    expect(delGate.statusCode).toBe(409);

    // Sửa tệp định nghĩa → dirty nêu tệp, run mới không gắn + lý do.
    const smokePath = join(dir, 'tests', 'manual', 'smoke.test.yaml');
    const smokeText = await readFile(smokePath, 'utf8');
    await writeFile(smokePath, `${smokeText}# đổi sau baseline\n`, 'utf8');
    const dirty = await inject({ method: 'GET', url: '/api/v1/baselines/dirty', headers: asWitness });
    const dirtyBody = dirty.json<{ state: string; changed: string[]; baselineLabel: string }>();
    expect(dirtyBody.state).toBe('dirty');
    expect(dirtyBody.changed).toContain('tests/manual/smoke.test.yaml');
    expect(dirtyBody.baselineLabel).toBe('B-001');

    const run2 = await inject({
      method: 'POST', url: '/api/v1/verify/runs', payload: { setIds: ['smoke'] },
    });
    const run2Result = await pollJob(inject, run2.json<{ jobId: string }>().jobId);
    const detail2 = await inject({
      method: 'GET', url: `/api/v1/verify/runs/${String(run2Result['runId'])}`,
    });
    const run2Body = detail2.json<{
      run: { baselineId?: string; selection?: { baseline?: { state: string } } };
    }>().run;
    expect(run2Body.baselineId).toBeUndefined();
    expect(run2Body.selection?.baseline?.state).toBe('dirty');

    // Audit: witness lọc baseline.created; xuất CSV/JSON ghi audit.exported.
    const audit = await inject({
      method: 'GET', url: '/api/v1/audit?action=baseline.created', headers: asWitness,
    });
    expect(audit.json<{ total: number }>().total).toBe(1);
    const auditActor = await inject({
      method: 'GET', url: '/api/v1/audit?actor=khong-ton-tai', headers: asWitness,
    });
    expect(auditActor.json<{ total: number }>().total).toBe(0);
    const exportCsv = await inject({
      method: 'GET', url: '/api/v1/audit/export?format=csv', headers: asWitness,
    });
    expect(exportCsv.statusCode).toBe(200);
    expect(exportCsv.headers['content-type']).toContain('text/csv');
    expect(exportCsv.body).toContain('baseline.created');
    const exportJson = await inject({
      method: 'GET', url: '/api/v1/audit/export?format=json&action=audit.exported',
      headers: asWitness,
    });
    expect(exportJson.json<{ total: number }>().total).toBeGreaterThanOrEqual(1);
    expect((await inject({
      method: 'GET', url: '/api/v1/audit/export?format=csv', headers: asInstructor,
    })).statusCode).toBe(403);
    // Gate P6.3.6: actor header dạng công thức không chạy khi mở CSV.
    const formulaHeaders = { ...asWitness, 'x-vcs-actor': '=2+2' };
    await inject({ method: 'GET', url: '/api/v1/audit/export?format=csv', headers: formulaHeaders });
    const exportAfter = await inject({
      method: 'GET', url: '/api/v1/audit/export?format=csv', headers: asWitness,
    });
    expect(exportAfter.body).toContain("'=2+2");
    expect(exportAfter.body).not.toContain(',=2+2,');
  });
});
