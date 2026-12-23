// Test HistoryService + routes trend (P6.4.4 Q1–Q3=A): sampler tính
// tay, epoch reset/suspend, query downsample, trends.json etag/
// symlink, quyền xem/xuất/sửa/xóa từng vai.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { TagDef, TagValue } from '@vcs/schemas';
import { StoreRepo, openStore, type RunStore } from '@vcs/store';
import { AuthLite, generateRoleToken } from './auth.js';
import { HistoryService } from './history-service.js';
import { registerHistoryRoutes } from './routes/v1/history.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
const apps: FastifyInstance[] = [];

afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const TAGS = [
  { name: 'M01_RUN', area: 'Q', type: 'Bool' },
  { name: 'TT01_PV', area: 'I', type: 'Real' },
  { name: 'MSG', area: 'M', type: 'String' },
] as unknown as TagDef[];

function setup(opts?: { hmiReadonly?: boolean }) {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-history-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const values = new Map<string, TagValue>([
    ['M01_RUN', false],
    ['TT01_PV', 20],
    ['MSG', 'xin chào'],
  ]);
  const audit: string[] = [];
  const diagnostics: string[] = [];
  const history = new HistoryService({
    dir,
    tags: TAGS,
    equipment: [],
    repo,
    audit: (e) => {
      audit.push(`${e.action}:${e.entity}:${e.role}`);
      repo.appendAudit({
        actor: e.actor, role: e.role, action: e.action, entity: e.entity,
        ...(e.detail !== undefined ? { detail: e.detail } : {}),
      });
    },
    readTag: (name) => values.get(name),
    onDiagnostic: (d) => diagnostics.push(`${d.code}:${d.message}`),
  });
  const engineer = generateRoleToken('engineer');
  const witness = generateRoleToken('witness');
  const instructor = generateRoleToken('instructor');
  const trainee = generateRoleToken('trainee');
  const fastify = Fastify();
  apps.push(fastify);
  registerHistoryRoutes(fastify, {
    history,
    auth: new AuthLite({
      bindHost: '127.0.0.1',
      tokenHashes: {
        engineer: engineer.hash, witness: witness.hash,
        instructor: instructor.hash, trainee: trainee.hash,
      },
    }),
    ...(opts?.hmiReadonly === true ? { hmiReadonly: true } : {}),
  });
  const auth = (t: { token: string }) => ({ authorization: `Bearer ${t.token}` });
  return { dir, repo, values, audit, diagnostics, history, fastify, engineer, witness, instructor, trainee, auth };
}

describe('HistoryService sampler', () => {
  it('ví dụ tính tay plan mục 4: mẫu đầu/đổi/chu kỳ, chuỗi không ghi', () => {
    const { history, values, repo } = setup();
    history.step(0);
    values.set('TT01_PV', 20.5);
    history.step(500); // chưa tới chu kỳ 1000
    history.step(1000);
    values.set('M01_RUN', true);
    values.set('TT01_PV', 21);
    history.step(2000);
    values.set('M01_RUN', false);
    history.step(3000);
    const q = history.query({
      tags: ['M01_RUN', 'TT01_PV'], fromMs: 0, toMs: 3000, maxPoints: 1000, method: 'lttb',
    });
    expect(q.epoch).toBe(1);
    expect(q.series[0]?.points).toEqual([
      { t: 0, v: 0 }, { t: 2000, v: 1 }, { t: 3000, v: 0 },
    ]);
    expect(q.series[1]?.points).toEqual([
      { t: 0, v: 20 }, { t: 1000, v: 20.5 }, { t: 2000, v: 21 },
    ]);
    expect(repo.historyStats().totalSamples).toBe(6);
  });

  it('reset/restore/thời gian lùi mở epoch mới; suspend replay không sinh mẫu', () => {
    const { history, values, repo } = setup();
    history.step(0);
    history.reset();
    values.set('TT01_PV', 30);
    history.step(0);
    expect(history.epoch).toBe(2);
    expect(
      history.query({ tags: ['TT01_PV'], fromMs: 0, toMs: 0, maxPoints: 10, method: 'lttb', epoch: 1 })
        .series[0]?.points,
    ).toEqual([{ t: 0, v: 20 }]);
    const resume = history.suspendHistory();
    values.set('TT01_PV', 99);
    history.step(1000);
    history.step(2000);
    resume();
    expect(history.epoch).toBe(3);
    values.set('TT01_PV', 31);
    history.step(0);
    expect(repo.listHistoryEpochs().map((e) => e.reason)).toEqual(['open', 'reset', 'replay-end']);
    expect(
      history.query({ tags: ['TT01_PV'], fromMs: 0, toMs: 5000, maxPoints: 10, method: 'lttb' })
        .series[0]?.points,
    ).toEqual([{ t: 0, v: 31 }]);
    history.step(5000);
    history.step(100); // thời gian lùi
    expect(history.epoch).toBe(4);
  });

  it('query tag lạ/chuỗi 400 HMI-E002/E008; downsample minmax giữ cực trị', () => {
    const { history, values } = setup();
    for (let i = 0; i < 100; i += 1) {
      values.set('TT01_PV', i === 50 ? 999 : i);
      history.step(i * 1000);
    }
    const q = history.query({
      tags: ['TT01_PV'], fromMs: 0, toMs: 99_000, maxPoints: 10, method: 'minmax',
    });
    expect(q.series[0]?.totalInRange).toBe(100);
    expect(q.series[0]?.downsampled).toBe(true);
    expect(q.series[0]?.points.some((p) => p.v === 999)).toBe(true);
    expect(() =>
      history.query({ tags: ['NOPE'], fromMs: 0, toMs: 1, maxPoints: 10, method: 'lttb' }),
    ).toThrow(/không tồn tại/);
    expect(() =>
      history.query({ tags: ['MSG'], fromMs: 0, toMs: 1, maxPoints: 10, method: 'lttb' }),
    ).toThrow(/chuỗi/);
  });
});

describe('routes history/trends quyền Q3=A', () => {
  it('trainee xem đạt, xuất/sửa/xóa 403; witness xuất đạt sửa 403; engineer đủ', async () => {
    const { history, fastify, engineer, witness, instructor, trainee, auth, dir } = setup();
    history.step(0);

    const view = await fastify.inject({
      method: 'GET', url: '/api/v1/history?tags=TT01_PV&toMs=0', headers: auth(trainee),
    });
    expect(view.statusCode).toBe(200);
    const exportDenied = await fastify.inject({
      method: 'GET', url: '/api/v1/history/export?tags=TT01_PV&toMs=0', headers: auth(trainee),
    });
    expect(exportDenied.statusCode).toBe(403);
    for (const role of [witness, instructor, engineer]) {
      const ok = await fastify.inject({
        method: 'GET', url: '/api/v1/history/export?tags=TT01_PV&toMs=0', headers: auth(role),
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.body).toContain('sim_ms,TT01_PV');
    }

    const file = {
      schemaVersion: 1,
      retention: { sampleMs: 500, maxAgeMs: null, maxPointsPerTag: null },
      trends: [{
        id: 'nhiet-do', title: 'Nhiệt độ', windowMs: 300_000,
        pens: [{ id: 'pv', tag: 'TT01_PV', label: 'PV', color: 'token:accent', axis: { kind: 'auto' }, style: 'line' }],
      }],
    };
    const putDenied = await fastify.inject({
      method: 'PUT', url: '/api/v1/hmi/trends', headers: auth(witness),
      payload: { expectedEtag: null, file },
    });
    expect(putDenied.statusCode).toBe(403);
    const put = await fastify.inject({
      method: 'PUT', url: '/api/v1/hmi/trends', headers: auth(engineer),
      payload: { expectedEtag: null, file },
    });
    expect(put.statusCode).toBe(200);
    const etag = put.json<{ etag: string }>().etag;
    expect(existsSync(join(dir, 'hmi', 'trends.json'))).toBe(true);
    expect(readFileSync(join(dir, 'hmi', 'trends.json'), 'utf8')).toContain('nhiet-do');

    const stale = await fastify.inject({
      method: 'PUT', url: '/api/v1/hmi/trends', headers: auth(engineer),
      payload: { expectedEtag: null, file },
    });
    expect(stale.statusCode).toBe(409);
    const badPen = await fastify.inject({
      method: 'PUT', url: '/api/v1/hmi/trends', headers: auth(engineer),
      payload: {
        expectedEtag: etag,
        file: { ...file, trends: [{ ...file.trends[0], pens: [{ id: 'x', tag: 'NOPE', label: 'X', color: 'token:accent' }] }] },
      },
    });
    expect(badPen.statusCode).toBe(400);
    expect(badPen.json<{ error: { code: string } }>().error.code).toBe('HMI-E002');

    const deleteDenied = await fastify.inject({
      method: 'POST', url: '/api/v1/history/delete', headers: auth(witness),
      payload: { confirm: true, reason: 'dọn', beforeSimMs: 1000 },
    });
    expect(deleteDenied.statusCode).toBe(403);
    const noConfirm = await fastify.inject({
      method: 'POST', url: '/api/v1/history/delete', headers: auth(engineer),
      payload: { confirm: false, reason: '', beforeSimMs: 1000 },
    });
    expect(noConfirm.statusCode).toBe(400);
    const deleted = await fastify.inject({
      method: 'POST', url: '/api/v1/history/delete', headers: auth(engineer),
      payload: { confirm: true, reason: 'hết đợt thử', beforeSimMs: 1000 },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json<{ deleted: number }>().deleted).toBe(2);
  });

  it('query sai dạng 400 HMI-E008; origin lạ + hmi-readonly chặn ghi', async () => {
    const { fastify, engineer, auth } = setup({ hmiReadonly: true });
    const bad = await fastify.inject({
      method: 'GET', url: '/api/v1/history?tags=TT01_PV&fromMs=5000&toMs=1000',
      headers: auth(engineer),
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json<{ error: { code: string } }>().error.code).toBe('HMI-E008');
    const readonly = await fastify.inject({
      method: 'PUT', url: '/api/v1/hmi/trends', headers: auth(engineer),
      payload: { expectedEtag: null, file: { schemaVersion: 1, trends: [] } },
    });
    expect(readonly.statusCode).toBe(403);
  });

  it('symlink hmi/ thoát gốc chặn PUT trends, không ghi ra ngoài', async () => {
    const { dir, fastify, engineer, auth } = setup();
    const outside = mkdtempSync(join(tmpdir(), 'vcs-history-outside-'));
    dirs.push(outside);
    mkdirSync(join(dir, 'hmi'), { recursive: true });
    rmSync(join(dir, 'hmi'), { recursive: true, force: true });
    symlinkSync(outside, join(dir, 'hmi'), 'junction');
    const res = await fastify.inject({
      method: 'PUT', url: '/api/v1/hmi/trends', headers: auth(engineer),
      payload: { expectedEtag: null, file: { schemaVersion: 1, trends: [] } },
    });
    expect(res.statusCode).toBe(400);
    expect(existsSync(join(outside, 'trends.json'))).toBe(false);
  });
});

describe('gate P6.4.4 đối kháng', () => {
  it('epoch lạ query/export/delete 400 HMI-E008, không trả rỗng im lặng', () => {
    const { history } = setup();
    history.step(0);
    expect(() =>
      history.query({ tags: ['TT01_PV'], fromMs: 0, toMs: 1, maxPoints: 10, method: 'lttb', epoch: 777 }),
    ).toThrow(/không tồn tại/);
    expect(() =>
      history.exportCsv({ tags: ['TT01_PV'], fromMs: 0, toMs: 1, epoch: 777 }),
    ).toThrow(/không tồn tại/);
    expect(() =>
      history.deleteHistory(
        { confirm: true, reason: 'dọn', beforeSimMs: 1000, epoch: 777 },
        { actor: 'e', role: 'engineer' },
      ),
    ).toThrow(/không tồn tại/);
  });

  it('điểm neo tính trong trần maxPoints; CSV anchor không sinh hàng ngoài khoảng', () => {
    const { history, values } = setup();
    for (let i = 0; i < 100; i += 1) {
      values.set('TT01_PV', i);
      history.step(i * 1000);
    }
    const q = history.query({
      tags: ['TT01_PV'], fromMs: 50_000, toMs: 99_000, maxPoints: 10, method: 'minmax',
    });
    expect(q.series[0]?.points.length).toBeLessThanOrEqual(10);
    expect(q.series[0]?.points[0]).toEqual({ t: 49_000, v: 49 });
    const csv = history.exportCsv({ tags: ['TT01_PV'], fromMs: 50_000, toMs: 51_000 });
    expect(csv.body).toContain('50000,50');
    expect(csv.body).not.toContain('49000');
  });

  it('xóa epoch hiện hành xong sampler ghi lại baseline ở mốc mẫu kế', () => {
    const { history, values } = setup();
    history.step(0);
    values.set('TT01_PV', 25);
    history.step(1000);
    const del = history.deleteHistory(
      { confirm: true, reason: 'dọn hết', beforeSimMs: 999_999 },
      { actor: 'e', role: 'engineer' },
    );
    expect(del.deleted).toBeGreaterThan(0);
    history.step(2000); // giá trị không đổi nhưng baseline phải ghi lại
    const q = history.query({
      tags: ['TT01_PV'], fromMs: 0, toMs: 9999, maxPoints: 10, method: 'lttb',
    });
    expect(q.series[0]?.points).toEqual([{ t: 2000, v: 25 }]);
  });
});
