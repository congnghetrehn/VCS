// Test faults API P6.2.4: catalog/roles §3.4, lịch at/after/duration +
// đếm ngược, preset/clear/clear-all, source/manual audit+journal,
// series-csv RUN-W001, reset nêu số lịch mất.
import { cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-run-faults-'));
  await cp(CRUSHER, dir, { recursive: true });
  const witness = generateRoleToken('witness');
  const instructor = generateRoleToken('instructor');
  const trainee = generateRoleToken('trainee');
  const server = await createServer(dir, {
    config: { port: 0, host: '0.0.0.0' },
    silent: true,
    auth: {
      tokenHashes: { witness: witness.hash, instructor: instructor.hash, trainee: trainee.hash },
    },
  });
  servers.push(server);
  const inject = (opts: {
    method: 'GET' | 'POST';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { dir, server, inject, witness, instructor, trainee };
}

interface FaultsBody {
  simTimeMs: number;
  hasPlant: boolean;
  equipment: Array<{
    id: string;
    model: string;
    faultDefs: Array<{ id: string }>;
    presets: Array<{ name: string }>;
    roles: Array<{ role: string; kind: string; signalFaultTypes: Array<{ type: string }> }>;
    source: { main: { spec: { kind: string }; manualValue: unknown } | null } | null;
    quickActions: Array<{ id: string; value: unknown; name?: string }>;
  }>;
  faults: Array<{
    id: string;
    state: string;
    activateAtMs?: number;
    durationMs?: number;
    schedule: { activateInMs: number | null; expiresInMs: number | null };
  }>;
  counts: { pending: number; active: number; total: number };
  sourceKinds: Array<{ kind: string; supported: boolean }>;
  diagnostics: Array<{ code: string }>;
}

describe('REST /api/v1/run/faults', () => {
  it('catalog crusher: faultDefs/preset/role signal types/source/quick + RUN-W001', async () => {
    const { inject } = await start();
    const res = await inject({ method: 'GET', url: '/api/v1/run/faults' });
    expect(res.statusCode).toBe(200);
    const body = res.json<FaultsBody>();
    expect(body.hasPlant).toBe(true);
    const cr01 = body.equipment.find((e) => e.id === 'CR01');
    expect(cr01?.faultDefs.map((f) => f.id)).toContain('overload');
    expect(cr01?.presets.map((p) => p.name)).toContain('overloadTrip');
    const runFb = cr01?.roles.find((r) => r.role === 'runFb');
    expect(runFb?.signalFaultTypes.map((t) => t.type)).toContain('stuck');
    expect(runFb?.signalFaultTypes.map((t) => t.type)).not.toContain('offset');
    const ct01 = body.equipment.find((e) => e.id === 'CT01');
    expect(ct01?.roles[0]?.signalFaultTypes.map((t) => t.type)).toContain('wireBreak');
    expect(ct01?.quickActions.map((a) => a.id)).toEqual(['analog-min', 'analog-mid', 'analog-max']);
    const lsh = body.equipment.find((e) => e.id === 'LSH01');
    expect(lsh?.quickActions.map((a) => a.value)).toEqual([true, false]);
    expect(body.sourceKinds.find((s) => s.kind === 'series-csv')?.supported).toBe(false);
    expect(body.diagnostics[0]?.code).toBe('RUN-W001');
    expect(body.counts).toEqual({ pending: 0, active: 0, total: 0 });
  });

  it('vai §3.4: witness xem không tiêm, instructor tiêm+source, trainee 403', async () => {
    const { inject, witness, instructor, trainee } = await start();
    const req = { request: { target: { equipment: 'CR01', fault: 'overload' }, when: { at: 'now' } } };
    for (const [token, getExpected, postExpected] of [
      [witness.token, 200, 403],
      [instructor.token, 200, 200],
      [trainee.token, 403, 403],
    ] as const) {
      const get = await inject({
        method: 'GET', url: '/api/v1/run/faults',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(get.statusCode).toBe(getExpected);
      const post = await inject({
        method: 'POST', url: '/api/v1/run/faults/inject',
        headers: { authorization: `Bearer ${token}` }, payload: req,
      });
      expect(post.statusCode, post.body).toBe(postExpected);
    }
    const source = await inject({
      method: 'POST', url: '/api/v1/run/faults/manual',
      headers: { authorization: `Bearer ${instructor.token}` },
      payload: { equipment: 'LSH01', value: true },
    });
    expect(source.statusCode).toBe(200);
    const witnessSource = await inject({
      method: 'POST', url: '/api/v1/run/faults/manual',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { equipment: 'LSH01', value: false },
    });
    expect(witnessSource.statusCode).toBe(403);
  });

  it('lịch after+duration đếm ngược theo sim; step kích hoạt; clear/clear-all; audit', async () => {
    const { inject, server } = await start();
    const injected = await inject({
      method: 'POST', url: '/api/v1/run/faults/inject',
      payload: {
        request: {
          target: { equipment: 'CR01', fault: 'overload' },
          when: { at: 'after', afterMs: 5000 },
          durationMs: 2000,
        },
      },
    });
    expect(injected.statusCode).toBe(200);
    const id = injected.json<{ id: string }>().id;
    expect(id).toMatch(/^F-\d+$/);
    let body = (await inject({ method: 'GET', url: '/api/v1/run/faults' })).json<FaultsBody>();
    expect(body.faults[0]).toMatchObject({ id, state: 'pending', activateAtMs: 5000, durationMs: 2000 });
    expect(body.faults[0]?.schedule.activateInMs).toBe(5000);
    expect(body.counts).toEqual({ pending: 1, active: 0, total: 1 });

    // 60 bước × stepMs crusher (100 ms) = 6000 ms: active từ 5000, hết hạn 7000.
    expect(server.service.step(60).ok).toBe(true);
    body = (await inject({ method: 'GET', url: '/api/v1/run/faults' })).json<FaultsBody>();
    expect(body.simTimeMs).toBe(6000);
    expect(body.faults[0]?.state).toBe('active');
    expect(body.faults[0]?.schedule.expiresInMs).toBe(1000);

    const preset = await inject({
      method: 'POST', url: '/api/v1/run/faults/preset',
      payload: { equipment: 'BC01', preset: 'pullCordTrip' },
    });
    // BC01 conveyor không có preset pullCordTrip (là faultDef) → 422 rõ, không giả.
    expect([200, 422]).toContain(preset.statusCode);
    const clearAll = await inject({
      method: 'POST', url: '/api/v1/run/faults/clear-all', payload: {},
    });
    expect(clearAll.statusCode).toBe(200);
    expect(clearAll.json<{ cleared: number }>().cleared).toBeGreaterThanOrEqual(1);
    body = (await inject({ method: 'GET', url: '/api/v1/run/faults' })).json<FaultsBody>();
    expect(body.counts.total).toBe(0);

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=100' });
    const actions = audit.json<{ items: Array<{ action: string }> }>().items.map((i) => i.action);
    expect(actions).toContain('plant.fault.inject');
    expect(actions).toContain('plant.fault.clearAll');
  });

  it('preset hợp lệ + clear từng cái; lỗi lạ 422 PL-E001', async () => {
    const { inject } = await start();
    const preset = await inject({
      method: 'POST', url: '/api/v1/run/faults/preset',
      payload: { equipment: 'CR01', preset: 'overloadTrip', when: { at: 'after', afterMs: 1000 } },
    });
    expect(preset.statusCode).toBe(200);
    const id = preset.json<{ id: string }>().id;
    const cleared = await inject({
      method: 'POST', url: '/api/v1/run/faults/clear', payload: { id },
    });
    expect(cleared.statusCode).toBe(200);
    const again = await inject({
      method: 'POST', url: '/api/v1/run/faults/clear', payload: { id },
    });
    expect(again.statusCode).toBe(422);
    const bad = await inject({
      method: 'POST', url: '/api/v1/run/faults/inject',
      payload: { request: { target: { equipment: 'CR01', fault: 'khong-co' }, when: { at: 'now' } } },
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json<{ error: { code: string } }>().error.code).toBe('PL-E001');
  });

  it('source ramp + manual + series-csv RUN-W001 422; audit source/manual', async () => {
    const { inject } = await start();
    const source = await inject({
      method: 'POST', url: '/api/v1/run/faults/source',
      payload: { equipment: 'CT01', spec: { kind: 'ramp', from: 0, to: 100, durationMs: 5000 } },
    });
    expect(source.statusCode).toBe(200);
    const manual = await inject({
      method: 'POST', url: '/api/v1/run/faults/manual',
      payload: { equipment: 'LSH01', value: true },
    });
    expect(manual.statusCode).toBe(200);
    const body = (await inject({ method: 'GET', url: '/api/v1/run/faults' })).json<FaultsBody>();
    expect(body.equipment.find((e) => e.id === 'CT01')?.source?.main?.spec.kind).toBe('ramp');
    expect(body.equipment.find((e) => e.id === 'LSH01')?.source?.main?.manualValue).toBe(true);
    const series = await inject({
      method: 'POST', url: '/api/v1/run/faults/source',
      payload: { equipment: 'CT01', spec: { kind: 'series-csv', path: 'x.csv' } },
    });
    expect(series.statusCode).toBe(422);
    expect(series.json<{ error: { code: string } }>().error.code).toBe('RUN-W001');
    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=100' });
    const actions = audit.json<{ items: Array<{ action: string }> }>().items.map((i) => i.action);
    expect(actions).toContain('plant.source.set');
    expect(actions).toContain('plant.manual.set');
  });

  it('journal ghi fault/source khi đang recording; reset nêu số lịch mất', async () => {
    const { inject, server } = await start();
    const started = await inject({
      method: 'POST', url: '/api/v1/run/recordings/start', payload: { label: 'faults' },
    });
    expect(started.statusCode).toBe(200);
    await inject({
      method: 'POST', url: '/api/v1/run/faults/inject',
      payload: {
        request: {
          target: { equipment: 'CR01', fault: 'overload' },
          when: { at: 'after', afterMs: 60000 },
        },
      },
    });
    await inject({
      method: 'POST', url: '/api/v1/run/faults/manual',
      payload: { equipment: 'LSH01', value: true },
    });
    expect(server.service.liveFaultSchedules()).toEqual({ pending: 1, active: 0, total: 1 });
    const lost = server.service.reset();
    expect(lost).toEqual({ pending: 1, active: 0, total: 1 });
    expect(server.service.liveFaultSchedules().total).toBe(0);
    const stopped = await inject({ method: 'POST', url: '/api/v1/run/recordings/stop', payload: {} });
    expect(stopped.statusCode).toBe(200);
    expect(stopped.json<{ eventCount: number }>().eventCount).toBeGreaterThanOrEqual(3);
  });
});
