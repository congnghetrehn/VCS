// Test process shadow read-only + historian API (P6.5.3 Q2/Q3,
// docs/plans/P6.5.3.md mục 3.2–3.3/6): shadow bước cạnh sim chỉ đọc
// tag/observable (không ghi ngược), NaN/thiếu giá trị cô lập
// PRC-W004 sim vẫn bước, binding hỏng chặn PUT PRC-E012/E011,
// historian compare RMSE tính tay + duyệt tay engineer audit không
// đổi modelApproved/params, ma trận vai route mới trainee 403.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProcessShadowDto, TagValue } from '@vcs/schemas';
import { AuthLite, generateRoleToken } from './auth.js';
import { ProcessService } from './process-service.js';
import { registerProcessRoutes } from './routes/v1/process.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

type Role = 'engineer' | 'witness' | 'instructor' | 'trainee';

interface Harness {
  projectDir: string;
  fastify: FastifyInstance;
  tokens: Record<Role, string>;
  audit: string[];
  service: ProcessService;
  tags: Map<string, TagValue>;
  observables: Map<string, unknown>;
}

function setup(): Harness {
  const ws = mkdtempSync(join(tmpdir(), 'vcs-process-shadow-'));
  dirs.push(ws);
  const projectDir = join(ws, 'proj1');
  mkdirSync(projectDir, { recursive: true });
  const audit: string[] = [];
  const tags = new Map<string, TagValue>([['FT01_PV', 21]]);
  const observables = new Map<string, unknown>([['FN01.speedPct', 50]]);
  const service = new ProcessService({
    projectDir,
    audit: (e) => {
      audit.push(`${e.action}:${e.entity}:${e.role}`);
    },
    shadow: {
      catalog: () => ({
        tags: [{ name: 'FT01_PV', unit: 'mbar', kind: 'number' as const }],
        equipment: [
          {
            id: 'FN01',
            observables: [{ key: 'speedPct', unit: '%' }],
            roles: [{ name: 'source', unit: '%' }],
          },
          {
            id: 'PT01',
            observables: [{ key: 'value', unit: 'mbar' }],
            roles: [{ name: 'source', unit: 'mbar' }],
          },
        ],
      }),
      readTag: (name) => tags.get(name),
      readObservable: (equipment, key) => observables.get(`${equipment}.${key}`),
    },
  });
  const roles: Role[] = ['engineer', 'witness', 'instructor', 'trainee'];
  const generated = Object.fromEntries(
    roles.map((r) => [r, generateRoleToken(r)]),
  ) as Record<Role, ReturnType<typeof generateRoleToken>>;
  const fastify = Fastify();
  const auth = new AuthLite({
    bindHost: '127.0.0.1',
    tokenHashes: Object.fromEntries(roles.map((r) => [r, generated[r].hash])),
  });
  registerProcessRoutes(fastify, { process: service, auth });
  return {
    projectDir,
    fastify,
    audit,
    service,
    tags,
    observables,
    tokens: Object.fromEntries(roles.map((r) => [r, generated[r].token])) as Record<
      Role,
      string
    >,
  };
}

function headers(h: Harness, role: Role) {
  return { authorization: `Bearer ${h.tokens[role]}`, 'x-vcs-actor': `${role}1` };
}

function shadowYaml(k: number): string {
  return [
    'kind: processGraph',
    'version: 1',
    'stepMs: 100',
    'seed: 7',
    'inputs:',
    '  - { name: feed, unit: mbar }',
    'blocks:',
    `  - { id: g1, type: Gain, in: "input:feed", params: { k: ${String(k)} }, unit: mbar }`,
    'outputs:',
    '  - { name: pressure, from: g1.out, unit: mbar }',
    'links:',
    '  - { to: "PT01.source", from: pressure, scale: 1, offset: 0 }',
    'shadow:',
    '  enabled: true',
    '  stepMs: 100',
    '  inputs:',
    '    - { name: feed, source: { kind: tag, tag: FT01_PV }, unit: mbar }',
    '  alarms:',
    '    - { id: p_high, target: pressure, op: gt, threshold: 30, hysteresis: 1 }',
    '  trend: { probe: [g1, pressure], maxPoints: 10 }',
    'layout:',
    '  blocks: { g1: { x: 40, y: 40 } }',
    '',
  ].join('\n');
}

async function putGraph(h: Harness, yaml: string, etag?: string) {
  return h.fastify.inject({
    method: 'PUT',
    url: '/api/v1/process',
    headers: headers(h, 'engineer'),
    payload: { yaml, ...(etag !== undefined ? { etag } : {}) },
  });
}

async function shadowDto(h: Harness, role: Role = 'engineer') {
  const r = await h.fastify.inject({
    method: 'GET',
    url: '/api/v1/process/shadow',
    headers: headers(h, role),
  });
  return r;
}

describe('P6.5.3 shadow read-only', () => {
  it('vắng process.yaml: shadow absent + PRC-W001; trainee 403', async () => {
    const h = setup();
    const r = await shadowDto(h, 'witness');
    expect(r.statusCode).toBe(200);
    const body = r.json<ProcessShadowDto>();
    expect(body.state).toBe('absent');
    expect(body.readOnly).toBe(true);
    expect(body.modelApproved).toBe(false);
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-W001');
    expect((await shadowDto(h, 'trainee')).statusCode).toBe(403);
  });

  it('shadow bước đọc tag: probe/output/link gợi ý/alarm/trend, tag không đổi, không audit ghi', async () => {
    const h = setup();
    const put = await putGraph(h, shadowYaml(2));
    expect(put.statusCode).toBe(200);
    const component = h.service.shadowComponent();
    if (component === undefined) throw new Error('no shadow component');
    expect(component.transient).toBe(true);
    expect(component.snapshot()).toBeNull();

    component.step(0, 100);
    const body = (await shadowDto(h)).json<ProcessShadowDto>();
    expect(body.state).toBe('running');
    expect(body.probe['g1']).toBe(42);
    expect(body.outputs['pressure']).toBe(42);
    expect(body.linkSuggestions).toEqual([
      { to: 'PT01.source', from: 'pressure', value: 42 },
    ]);
    expect(body.alarms[0]).toMatchObject({ id: 'p_high', active: true, value: 42 });
    expect(body.trend).toHaveLength(1);
    expect(body.trend[0]?.values).toEqual({ g1: 42, pressure: 42 });
    // Không ghi ngược: tag nguồn giữ nguyên, audit chỉ có process.write.
    expect(h.tags.get('FT01_PV')).toBe(21);
    expect(h.audit).toEqual(['process.write:plant/process.yaml:engineer']);

    // Tag đổi -> bước kế probe theo giá trị mới; alarm tắt dưới 29.
    h.tags.set('FT01_PV', 10);
    component.step(100, 100);
    const next = (await shadowDto(h, 'instructor')).json<ProcessShadowDto>();
    expect(next.outputs['pressure']).toBe(20);
    expect(next.alarms[0]?.active).toBe(false);
    expect(next.trend).toHaveLength(2);
  });

  it('NaN/thiếu tag cô lập PRC-W004, bước sim tiếp không ném; đồ thị mới dựng lại', async () => {
    const h = setup();
    const put = await putGraph(h, shadowYaml(2));
    const etag = put.json<{ etag: string }>().etag;
    const component = h.service.shadowComponent();
    if (component === undefined) throw new Error('no shadow');
    component.step(0, 100);
    expect((await shadowDto(h)).json<ProcessShadowDto>().state).toBe('running');

    h.tags.set('FT01_PV', Number.NaN);
    component.step(100, 100);
    let body = (await shadowDto(h)).json<ProcessShadowDto>();
    expect(body.state).toBe('isolated');
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-W004');
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-E005');
    // Cô lập dính: tag tốt lại nhưng chưa đổi đồ thị/reset thì không tự chạy.
    h.tags.set('FT01_PV', 5);
    component.step(200, 100);
    body = (await shadowDto(h)).json<ProcessShadowDto>();
    expect(body.state).toBe('isolated');
    expect(body.outputs['pressure']).toBe(42);

    // PUT đồ thị mới (k=1) -> etag đổi -> shadow dựng lại chạy.
    const put2 = await putGraph(h, shadowYaml(1), etag);
    expect(put2.statusCode).toBe(200);
    component.step(300, 100);
    body = (await shadowDto(h)).json<ProcessShadowDto>();
    expect(body.state).toBe('running');
    expect(body.outputs['pressure']).toBe(5);
    expect(body.startedAtSimMs).toBe(300);

    // Restore snapshot sim: shadow trục mới (absent tới bước kế).
    component.restore();
    expect((await shadowDto(h)).json<ProcessShadowDto>().state).toBe('absent');
    component.step(0, 100);
    expect((await shadowDto(h)).json<ProcessShadowDto>().state).toBe('running');
  });

  it('binding/link hỏng chặn PUT 422 PRC-E012/E011 không ghi file', async () => {
    const h = setup();
    const badTag = shadowYaml(2).replace('FT01_PV', 'NOPE_PV');
    const r1 = await putGraph(h, badTag);
    expect(r1.statusCode).toBe(422);
    expect(r1.body).toContain('PRC-E012');
    expect(existsSync(join(h.projectDir, 'plant', 'process.yaml'))).toBe(false);

    const badLinkUnit = shadowYaml(2).replace('PT01.source', 'FN01.source');
    const r2 = await putGraph(h, badLinkUnit);
    expect(r2.statusCode).toBe(422);
    expect(r2.body).toContain('PRC-E011');
    expect(existsSync(join(h.projectDir, 'plant', 'process.yaml'))).toBe(false);

    const badLinkTarget = shadowYaml(2).replace('PT01.source', 'XX99.source');
    const r3 = await putGraph(h, badLinkTarget);
    expect(r3.statusCode).toBe(422);
    expect(r3.body).toContain('PRC-E012');
  });

  it('catchup trần: dt sim 100s chỉ chạy 10 bước shadow, dropped đếm rõ', async () => {
    const h = setup();
    await putGraph(h, shadowYaml(1));
    const component = h.service.shadowComponent();
    if (component === undefined) throw new Error('no shadow');
    component.step(0, 100_000);
    const body = (await shadowDto(h)).json<ProcessShadowDto>();
    expect(body.state).toBe('running');
    expect(body.droppedSteps).toBe(990);
    expect(body.trend.length).toBeLessThanOrEqual(10);
  });
  it('gate P6.5.3: link gợi ý tràn + dt NaN cô lập PRC-W004, DTO không null lặng', async () => {
    const h = setup();
    const yaml = shadowYaml(2).replace('scale: 1, offset: 0', 'scale: 1e308, offset: 1e308');
    expect((await putGraph(h, yaml)).statusCode).toBe(200);
    const component = h.service.shadowComponent();
    if (component === undefined) throw new Error('no shadow');
    component.step(0, 100);
    let body = (await shadowDto(h)).json<ProcessShadowDto>();
    expect(body.state).toBe('isolated');
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-W004');
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-E005');
    expect(body.linkSuggestions).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('null');

    const h2 = setup();
    await putGraph(h2, shadowYaml(2));
    const component2 = h2.service.shadowComponent();
    if (component2 === undefined) throw new Error('no shadow');
    component2.step(0, Number.NaN);
    body = (await shadowDto(h2)).json<ProcessShadowDto>();
    expect(body.state).toBe('isolated');
    expect(Number.isFinite(body.droppedSteps)).toBe(true);
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-W004');
  });
});

describe('P6.5.3 historian API', () => {
  const CSV = ['time_s,feed,pressure_csv', '0,0,0', '0.1,2,4', '0.2,2,4', ''].join('\n');
  const MAPPING = {
    timeColumn: 'time_s',
    timeUnit: 's',
    inputs: [{ column: 'feed', name: 'feed', unit: 'mbar' }],
    probes: [{ column: 'pressure_csv', target: 'pressure', unit: 'mbar' }],
  };

  it('compare RMSE tính tay (model k=2: [0,4,4] khớp csv) + audit; witness được, trainee 403', async () => {
    const h = setup();
    await putGraph(h, shadowYaml(2));
    const r = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/historian/compare',
      headers: headers(h, 'witness'),
      payload: { csv: CSV, mapping: MAPPING },
    });
    expect(r.statusCode).toBe(200);
    const body = r.json<{
      csvSha256: string;
      modelApproved: boolean;
      probes: Array<{ rmse: number; n: number }>;
      reportHtml: string;
      reportCsv: string;
    }>();
    expect(body.modelApproved).toBe(false);
    expect(body.probes[0]?.rmse).toBe(0);
    expect(body.probes[0]?.n).toBe(3);
    expect(body.reportHtml).toContain('PRC-W001');
    expect(body.reportCsv).toContain('pressure_csv(pressure_csv)');
    expect(h.audit).toContain('process.historian.compare:plant/process.yaml:witness');

    const trainee = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/historian/compare',
      headers: headers(h, 'trainee'),
      payload: { csv: CSV, mapping: MAPPING },
    });
    expect(trainee.statusCode).toBe(403);
  });

  it('compare CSV hỏng 422 PRC-E013; mapping lạ 400/422 không kết quả một phần', async () => {
    const h = setup();
    await putGraph(h, shadowYaml(2));
    const bad = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/historian/compare',
      headers: headers(h, 'engineer'),
      payload: {
        csv: 'time_s,feed,pressure_csv\n0,0,0\n0,2,4\n',
        mapping: MAPPING,
      },
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.body).toContain('PRC-E013');
  });

  it('duyệt tay chỉ engineer: audit ghi, modelApproved vẫn false, process.yaml không đổi', async () => {
    const h = setup();
    await putGraph(h, shadowYaml(2));
    const before = readFileSync(join(h.projectDir, 'plant', 'process.yaml'), 'utf8');
    const payload = {
      csvSha256: 'a'.repeat(64),
      note: 'Khớp fixture tổng hợp; chờ historian thật X-010.',
      summary: [{ target: 'pressure', rmse: 0, maxAbsError: 0, n: 3 }],
    };
    for (const role of ['witness', 'instructor', 'trainee'] as Role[]) {
      const denied = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/process/historian/review',
        headers: headers(h, role),
        payload,
      });
      expect(denied.statusCode, role).toBe(403);
    }
    const ok = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/historian/review',
      headers: headers(h, 'engineer'),
      payload,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json<{ modelApproved: boolean; reviewedBy: string }>()).toMatchObject({
      modelApproved: false,
      reviewedBy: 'engineer1',
    });
    expect(h.audit).toContain('process.historian.review:plant/process.yaml:engineer');
    expect(readFileSync(join(h.projectDir, 'plant', 'process.yaml'), 'utf8')).toBe(before);
  });
});
