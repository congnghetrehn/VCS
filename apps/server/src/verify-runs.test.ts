// Test API runs/gate (M6 §9.6, P6.3.5 commit 5) trên bản sao crusher:
// gate xanh → sửa logic đỏ block → waiver waived → thu hồi đỏ lại;
// vai engineer/instructor/witness/trainee; compare/trend/flaky/dashboard.
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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

const SMOKE_FAIL = SMOKE_PASS.replace(
  'never: $AF01.runFb == true\n          for: 500',
  'within: 500\n          assert: $AF01.runFb == true',
);

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-verify-runs-'));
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
  return { dir, server, inject, witness, instructor, trainee };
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

describe('REST /api/v1/verify/runs|gate|dashboard (crusher thật)', () => {
  it('gate xanh → đỏ block → waiver waived → thu hồi đỏ; vai + compare/trend/flaky', async () => {
    const { dir, inject, witness, instructor, trainee } = await start();
    const asWitness = { authorization: `Bearer ${witness.token}` };
    const asInstructor = { authorization: `Bearer ${instructor.token}` };
    const asTrainee = { authorization: `Bearer ${trainee.token}` };

    // Trainee 403 mọi verify; witness xem được, không chạy/waiver/xóa.
    expect((await inject({ method: 'GET', url: '/api/v1/verify/dashboard', headers: asTrainee })).statusCode).toBe(403);
    expect((await inject({ method: 'GET', url: '/api/v1/verify/runs', headers: asWitness })).statusCode).toBe(200);
    expect((await inject({ method: 'POST', url: '/api/v1/verify/gate/run', headers: asWitness, payload: {} })).statusCode).toBe(403);
    expect((await inject({
      method: 'POST', url: '/api/v1/verify/gate/waivers', headers: asInstructor,
      payload: { scopeKind: 'set', scopeKey: 'smoke', reason: 'instructor thử waiver' },
    })).statusCode).toBe(403);

    // Run gate xanh (engineer localhost).
    const gate1 = await inject({ method: 'POST', url: '/api/v1/verify/gate/run', payload: {} });
    expect(gate1.statusCode).toBe(202);
    const g1 = gate1.json<{ jobId: string; runId: string }>();
    const g1Result = await pollJob(inject, g1.jobId);
    expect((g1Result['gate'] as { verdict: string }).verdict).toBe('pass');

    const runs = await inject({ method: 'GET', url: '/api/v1/verify/runs?setId=smoke' });
    const runsBody = runs.json<{ items: { id: string; gateVerdict?: string }[]; total: number }>();
    expect(runsBody.total).toBe(1);
    expect(runsBody.items[0]?.gateVerdict).toBe('pass');

    // Sửa logic test thành đỏ → gate block chặn, lý do từng mục.
    await writeFile(join(dir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_FAIL, 'utf8');
    const gate2 = await inject({ method: 'POST', url: '/api/v1/verify/gate/run', payload: {} });
    const g2 = gate2.json<{ jobId: string; runId: string }>();
    const g2Result = await pollJob(inject, g2.jobId);
    const gate2Body = g2Result['gate'] as { verdict: string; items: { status: string; failed: string[] }[] };
    expect(gate2Body.verdict).toBe('fail');
    expect(gate2Body.items[0]?.failed).toEqual(['SMOKE-1']);

    const evalRed = await inject({ method: 'POST', url: '/api/v1/verify/gate/evaluate', payload: {} });
    expect(evalRed.json<{ verdict: string }>().verdict).toBe('fail');
    expect(
      evalRed.json<{ diagnostics: { code: string }[] }>().diagnostics.some((d) => d.code === 'VF-E015'),
    ).toBe(true);

    // Compare hai run: SMOKE-1 newFail.
    const cmp = await inject({
      method: 'POST', url: '/api/v1/verify/compare',
      payload: { a: g1.runId, b: g2.runId },
    });
    expect(cmp.json<{ counts: { newFail: number } }>().counts.newFail).toBe(1);

    // Waiver engineer → waived; thu hồi → đỏ lại.
    const waiver = await inject({
      method: 'POST', url: '/api/v1/verify/gate/waivers',
      payload: { scopeKind: 'set', scopeKey: 'smoke', reason: 'chờ sửa logic AF01' },
    });
    expect(waiver.statusCode).toBe(201);
    const waiverId = waiver.json<{ id: string }>().id;
    const evalWaived = await inject({ method: 'POST', url: '/api/v1/verify/gate/evaluate', payload: {} });
    expect(evalWaived.json<{ verdict: string }>().verdict).toBe('waived');
    const revoke = await inject({
      method: 'DELETE', url: `/api/v1/verify/gate/waivers/${waiverId}`,
      payload: { reason: 'hết hạn chờ, mở lại cổng' },
    });
    expect(revoke.statusCode).toBe(200);
    const evalRed2 = await inject({ method: 'POST', url: '/api/v1/verify/gate/evaluate', payload: {} });
    expect(evalRed2.json<{ verdict: string }>().verdict).toBe('fail');

    // Dashboard/trend/flaky đọc được; instructor chạy run được.
    const dash = await inject({ method: 'GET', url: '/api/v1/verify/dashboard', headers: asWitness });
    expect(dash.statusCode).toBe(200);
    expect(dash.json<{ gate: { verdict: string } }>().gate.verdict).toBe('fail');
    expect(dash.json<{ mutation: { points: unknown[] } }>().mutation.points).toEqual([]);
    const trend = await inject({ method: 'GET', url: '/api/v1/verify/trend?setId=smoke' });
    expect(trend.json<{ points: unknown[] }>().points).toHaveLength(2);
    const flaky = await inject({ method: 'GET', url: '/api/v1/verify/flaky' });
    expect(flaky.statusCode).toBe(200);

    const instrRun = await inject({
      method: 'POST', url: '/api/v1/verify/runs', headers: asInstructor,
      payload: { files: ['tests/manual/smoke.test.yaml'] },
    });
    expect(instrRun.statusCode).toBe(202);
    await pollJob(inject, instrRun.json<{ jobId: string }>().jobId);

    // Rerun failed + xóa: witness 403, engineer xóa được.
    const rerun = await inject({ method: 'POST', url: `/api/v1/verify/runs/${g2.runId}/rerun-failed`, payload: {} });
    expect(rerun.statusCode).toBe(202);
    await pollJob(inject, rerun.json<{ jobId: string }>().jobId);
    expect((await inject({ method: 'DELETE', url: `/api/v1/verify/runs/${g1.runId}`, headers: asWitness })).statusCode).toBe(403);
    expect((await inject({ method: 'DELETE', url: `/api/v1/verify/runs/${g1.runId}` })).statusCode).toBe(200);
    expect((await inject({ method: 'GET', url: `/api/v1/verify/runs/${g1.runId}` })).statusCode).toBe(404);
  }, 180_000);
});
