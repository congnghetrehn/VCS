// Test API Process Kit + Equipment DSL (P6.5.2 Q3=A,
// docs/plans/P6.5.2.md mục 3.3/6): ma trận vai (trainee 403 mọi
// route, witness xem/chạy/golden không lộ expect, ghi chỉ engineer),
// vắng process.yaml hợp lệ, PUT validate/etag/atomic, run step-test
// tính tay + PRC-W001 chưa modelApproved, equipment models built-in
// + golden, pack DSL golden lệch/thiếu bị chặn khi cài qua packs API.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MOTOR_DOL_DSL_YAML,
  buildSha256Sums,
  writePackZip,
  type PackFileInput,
} from '@vcs/packs';
import { AuthLite, generateRoleToken } from './auth.js';
import { PacksService } from './packs-service.js';
import { ProcessService } from './process-service.js';
import { registerPacksRoutes } from './routes/v1/packs.js';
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
}

function setup(): Harness {
  const ws = mkdtempSync(join(tmpdir(), 'vcs-process-api-'));
  dirs.push(ws);
  const projectDir = join(ws, 'proj1');
  const librariesDir = join(ws, 'libraries');
  mkdirSync(projectDir, { recursive: true });
  const audit: string[] = [];
  const auditSink = (e: { action: string; entity: string; role: string }): void => {
    audit.push(`${e.action}:${e.entity}:${e.role}`);
  };
  const processSvc = new ProcessService({ projectDir, librariesDir, audit: auditSink });
  const packsSvc = new PacksService({
    projectDir,
    librariesDir,
    workspaceDir: ws,
    audit: auditSink,
  });
  const roles: Role[] = ['engineer', 'witness', 'instructor', 'trainee'];
  const generated = Object.fromEntries(roles.map((r) => [r, generateRoleToken(r)])) as Record<
    Role,
    ReturnType<typeof generateRoleToken>
  >;
  const fastify = Fastify();
  const auth = new AuthLite({
    bindHost: '127.0.0.1',
    tokenHashes: Object.fromEntries(roles.map((r) => [r, generated[r].hash])),
  });
  registerProcessRoutes(fastify, { process: processSvc, auth });
  registerPacksRoutes(fastify, { packs: packsSvc, auth });
  return {
    projectDir,
    fastify,
    audit,
    tokens: Object.fromEntries(roles.map((r) => [r, generated[r].token])) as Record<Role, string>,
  };
}

function headers(h: Harness, role: Role) {
  return { authorization: `Bearer ${h.tokens[role]}`, 'x-vcs-actor': `${role}1` };
}

const GRAPH_YAML = [
  'kind: processGraph',
  'version: 1',
  'title: { vi: "Áp suất mẫu", en: "Sample pressure" }',
  'stepMs: 100',
  'seed: 7',
  'inputs:',
  '  - { name: feed, unit: mbar }',
  'blocks:',
  '  - { id: g1, type: Gain, in: "input:feed", params: { k: 2 }, unit: mbar }',
  '  - { id: lag1, type: FirstOrderLag, in: g1.out, params: { tau: "1s" } }',
  'outputs:',
  '  - { name: pressure, from: lag1.out, unit: mbar }',
  '',
].join('\n');

const LOOP_YAML = [
  'kind: processGraph',
  'version: 1',
  'blocks:',
  '  - { id: a, type: Gain, in: b.out, unit: mbar }',
  '  - { id: b, type: Gain, in: a.out, unit: mbar }',
  'outputs:',
  '  - { name: y, from: a.out, unit: mbar }',
  '',
].join('\n');

describe('P6.5.2 process API quyền + process.yaml', () => {
  it('vắng process.yaml: exists=false, modelApproved=false; trainee 403 mọi route', async () => {
    const h = setup();
    const r = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/process',
      headers: headers(h, 'witness'),
    });
    expect(r.statusCode).toBe(200);
    const body = r.json<{ exists: boolean; modelApproved: boolean; blocks: unknown[] }>();
    expect(body.exists).toBe(false);
    expect(body.modelApproved).toBe(false);
    expect(body.blocks).toEqual([]);

    const traineeRoutes = [
      { method: 'GET' as const, url: '/api/v1/process' },
      { method: 'GET' as const, url: '/api/v1/process/equipment-models' },
      {
        method: 'POST' as const,
        url: '/api/v1/process/run',
        payload: { durationMs: 100 },
      },
      {
        method: 'POST' as const,
        url: '/api/v1/process/equipment-models/motor_dol_dsl/golden',
        payload: {},
      },
      {
        method: 'PUT' as const,
        url: '/api/v1/process',
        payload: { yaml: GRAPH_YAML },
      },
    ];
    for (const route of traineeRoutes) {
      const res = await h.fastify.inject({ ...route, headers: headers(h, 'trainee') });
      expect(res.statusCode, `${route.method} ${route.url}`).toBe(403);
    }
    await h.fastify.close();
  });

  it('PUT engineer ghi + etag; witness/instructor ghi 403; vòng đại số 422 PRC-E010 không ghi; etag lệch 409', async () => {
    const h = setup();
    for (const role of ['witness', 'instructor'] as const) {
      const res = await h.fastify.inject({
        method: 'PUT',
        url: '/api/v1/process',
        headers: headers(h, role),
        payload: { yaml: GRAPH_YAML },
      });
      expect(res.statusCode, role).toBe(403);
    }
    const put = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/process',
      headers: headers(h, 'engineer'),
      payload: { yaml: GRAPH_YAML },
    });
    expect(put.statusCode).toBe(200);
    const dto = put.json<{ exists: boolean; etag: string; blocks: { id: string }[] }>();
    expect(dto.exists).toBe(true);
    expect(dto.etag).toMatch(/^[0-9a-f]{64}$/);
    expect(dto.blocks.map((b) => b.id)).toEqual(['g1', 'lag1']);
    expect(readFileSync(join(h.projectDir, 'plant', 'process.yaml'), 'utf8')).toBe(GRAPH_YAML);
    expect(h.audit).toContain('process.write:plant/process.yaml:engineer');

    const bad = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/process',
      headers: headers(h, 'engineer'),
      payload: { yaml: LOOP_YAML, etag: dto.etag },
    });
    expect(bad.statusCode).toBe(422);
    expect(
      bad.json<{ diagnostics: { code: string }[] }>().diagnostics.map((d) => d.code),
    ).toContain('PRC-E010');
    // Không ghi một phần: file vẫn bản cũ.
    expect(readFileSync(join(h.projectDir, 'plant', 'process.yaml'), 'utf8')).toBe(GRAPH_YAML);

    const stale = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/process',
      headers: headers(h, 'engineer'),
      payload: { yaml: GRAPH_YAML, etag: '0'.repeat(64) },
    });
    expect(stale.statusCode).toBe(409);
    await h.fastify.close();
  });

  it('validate + run step-test tính tay: lag tau=1s đầu vào 21*2=42; PRC-W001; witness chạy được', async () => {
    const h = setup();
    const validate = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/validate',
      headers: headers(h, 'instructor'),
      payload: { yaml: GRAPH_YAML },
    });
    expect(validate.statusCode).toBe(200);
    expect(
      validate.json<{ diagnostics: { severity: string }[] }>().diagnostics.filter(
        (d) => d.severity === 'error',
      ),
    ).toEqual([]);
    expect(existsSync(join(h.projectDir, 'plant', 'process.yaml'))).toBe(false);

    const run = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/run',
      headers: headers(h, 'witness'),
      payload: {
        yaml: GRAPH_YAML,
        durationMs: 1000,
        inputs: { feed: 21 },
        probe: ['g1', 'lag1'],
      },
    });
    expect(run.statusCode).toBe(200);
    const body = run.json<{
      samples: { tMs: number; outputs: Record<string, number>; probe: Record<string, number> }[];
      diagnostics: { code: string }[];
      modelApproved: boolean;
    }>();
    expect(body.modelApproved).toBe(false);
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-W001');
    expect(body.samples).toHaveLength(11);
    // g1 = 42 hằng; lag1 bước đầu 42*(1-exp(-0.1)) = 3.9968...
    expect(body.samples[0]?.probe.g1).toBe(42);
    expect(body.samples[0]?.outputs.pressure).toBeCloseTo(42 * (1 - Math.exp(-0.1)), 9);
    // t=1000: 42*(1-exp(-1.1)) (11 bước dt=100ms)
    expect(body.samples[10]?.outputs.pressure).toBeCloseTo(42 * (1 - Math.exp(-1.1)), 9);
    expect(h.audit).toContain('process.run:plant/process.yaml:witness');

    // Thiếu đầu vào khai (không default) -> PRC-E002, không mặc định 0.
    const missing = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/run',
      headers: headers(h, 'engineer'),
      payload: { yaml: GRAPH_YAML, durationMs: 100 },
    });
    expect(missing.statusCode).toBe(200);
    const missingBody = missing.json<{ samples: unknown[]; diagnostics: { code: string }[] }>();
    expect(missingBody.samples).toEqual([]);
    expect(missingBody.diagnostics.map((d) => d.code)).toContain('PRC-E002');
    await h.fastify.close();
  });
});

describe('P6.5.2 equipment models + golden + pack chặn', () => {
  it('list built-in motor/valve DSL; golden pass; witness không lộ expect/actual; model lạ 404', async () => {
    const h = setup();
    const list = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/process/equipment-models',
      headers: headers(h, 'witness'),
    });
    expect(list.statusCode).toBe(200);
    const models = list.json<{
      models: { id: string; source: string; golden: { hash: string }; modelApproved: boolean }[];
    }>().models;
    expect(models.map((m) => m.id).sort()).toEqual(['motor_dol_dsl', 'valve_onoff_dsl']);
    expect(models.every((m) => m.source.startsWith('builtin:core-equipment@'))).toBe(true);
    expect(models.every((m) => !m.modelApproved)).toBe(true);

    for (const role of ['engineer', 'witness', 'instructor'] as const) {
      const golden = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/process/equipment-models/motor_dol_dsl/golden',
        headers: headers(h, role),
        payload: {},
      });
      expect(golden.statusCode, role).toBe(200);
      const body = golden.json<{ pass: boolean; checked: number; mismatches: unknown[] }>();
      expect(body.pass).toBe(true);
      expect(body.checked).toBeGreaterThan(0);
      expect(body.mismatches).toEqual([]);
    }
    expect(h.audit).toContain('process.golden:motor_dol_dsl:engineer');

    const unknown = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/process/equipment-models/khong-co/golden',
      headers: headers(h, 'engineer'),
      payload: {},
    });
    expect(unknown.statusCode).toBe(404);
    await h.fastify.close();
  });

  it('pack DSL golden sửa tay -> cài bị chặn PRC-E007; thiếu golden -> PRC-E009', async () => {
    const h = setup();
    const packZip = (dslYaml: string): Buffer => {
      const manifest = [
        'id: acme-dsl',
        'version: 1.0.0',
        'title: { vi: "DSL Acme", en: "Acme DSL" }',
        'provides:',
        '  equipmentModels: ["equipment-models/*.yaml"]',
        'checksums: { algorithm: sha256, file: SHA256SUMS }',
        '',
      ].join('\n');
      const files: PackFileInput[] = [
        { path: 'pack.yaml', data: Buffer.from(manifest) },
        { path: 'equipment-models/motor-dol.yaml', data: Buffer.from(dslYaml) },
      ];
      files.push({ path: 'SHA256SUMS', data: Buffer.from(buildSha256Sums(files)) });
      return writePackZip(files);
    };
    const install = async (zip: Buffer) =>
      h.fastify.inject({
        method: 'POST',
        url: '/api/v1/packs/install',
        headers: headers(h, 'engineer'),
        payload: { target: 'workspace', zipBase64: zip.toString('base64') },
      });

    // Sửa expect speedPct 40 -> 41 mà không cập nhật hash: PRC-E007.
    const tampered = MOTOR_DOL_DSL_YAML.replace('speedPct: 40', 'speedPct: 41');
    expect(tampered).not.toBe(MOTOR_DOL_DSL_YAML);
    const r1 = await install(packZip(tampered));
    expect(r1.statusCode).toBe(422);
    expect(JSON.stringify(r1.json())).toContain('PRC-E007');

    // Cắt golden khỏi DSL: PRC-E009 chặn.
    const noGolden = MOTOR_DOL_DSL_YAML.slice(0, MOTOR_DOL_DSL_YAML.indexOf('\ngolden:'));
    const r2 = await install(packZip(`${noGolden}\n`));
    expect(r2.statusCode).toBe(422);
    expect(JSON.stringify(r2.json())).toContain('PRC-E009');

    // DSL nguyên bản cài được.
    const r3 = await install(packZip(MOTOR_DOL_DSL_YAML));
    expect(r3.statusCode).toBe(201);
    await h.fastify.close();
  });
});

describe('gate độc lập P6.5.2 — regression probe đối kháng API', () => {
  it('hai PUT đồng thời cùng etag: một 200 một 409, không ghi đè lặng', async () => {
    const h = setup();
    const first = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/process',
      headers: headers(h, 'engineer'), payload: { yaml: GRAPH_YAML },
    });
    expect(first.statusCode).toBe(200);
    const etag = first.json<{ etag: string }>().etag;
    const yamlB = GRAPH_YAML.replace('seed: 7', 'seed: 8');
    const yamlC = GRAPH_YAML.replace('seed: 7', 'seed: 9');
    const [rB, rC] = await Promise.all([
      h.fastify.inject({
        method: 'PUT', url: '/api/v1/process',
        headers: headers(h, 'engineer'), payload: { yaml: yamlB, etag },
      }),
      h.fastify.inject({
        method: 'PUT', url: '/api/v1/process',
        headers: headers(h, 'engineer'), payload: { yaml: yamlC, etag },
      }),
    ]);
    expect([rB.statusCode, rC.statusCode].sort()).toEqual([200, 409]);
    await h.fastify.close();
  });

  it('process.yaml là thư mục -> exists=true + PRC-E001, không coi vắng lặng', async () => {
    const h = setup();
    mkdirSync(join(h.projectDir, 'plant', 'process.yaml'), { recursive: true });
    const r = await h.fastify.inject({
      method: 'GET', url: '/api/v1/process', headers: headers(h, 'engineer'),
    });
    expect(r.statusCode).toBe(200);
    const body = r.json<{ exists: boolean; diagnostics: Array<{ code: string }> }>();
    expect(body.exists).toBe(true);
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-E001');
    await h.fastify.close();
  });

  it('process.yaml quá 1 MiB trên đĩa -> PRC-E006 không nạp hết vào bộ nhớ', async () => {
    const h = setup();
    mkdirSync(join(h.projectDir, 'plant'), { recursive: true });
    writeFileSync(join(h.projectDir, 'plant', 'process.yaml'), 'x'.repeat(1024 * 1024 + 1));
    const r = await h.fastify.inject({
      method: 'GET', url: '/api/v1/process', headers: headers(h, 'engineer'),
    });
    const body = r.json<{ exists: boolean; diagnostics: Array<{ code: string }> }>();
    expect(body.exists).toBe(true);
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-E006');
    await h.fastify.close();
  });

  it('body run quá trần route 8 MiB -> 413 (không theo bodyLimit toàn cục 30MB)', async () => {
    const h = setup();
    const r = await h.fastify.inject({
      method: 'POST', url: '/api/v1/process/run',
      headers: headers(h, 'witness'),
      payload: { yaml: 'x'.repeat(9 * 1024 * 1024), durationMs: 0 },
    });
    expect(r.statusCode).toBe(413);
    await h.fastify.close();
  });
});
