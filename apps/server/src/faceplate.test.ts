// Test faceplate server (P6.4.5): nguồn plant/pid/group, route theo vai,
// đối chiếu lệnh WS (confirm nguy hiểm, tag lệch, vai chỉ xem).
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { TagDef } from '@vcs/schemas';
import { AuthLite, generateRoleToken } from './auth.js';
import { FaceplateService, type FaceplateBrokerTag } from './faceplate-service.js';
import { registerHmiRoutes } from './hmi-routes.js';
import { HmiStore } from './hmi-store.js';

const dirs: string[] = [];
const apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const brokerTags: FaceplateBrokerTag[] = [
  { name: 'RUN_FB', type: 'Bool', area: 'I', writable: false },
  { name: 'HMI_START', type: 'Bool', area: 'M', writable: true },
  { name: 'HMI_STOP', type: 'Bool', area: 'M', writable: true },
  { name: 'PID_PV', type: 'Real', area: 'DB', writable: true, scaling: { unit: '°C' } },
  { name: 'PID_SP', type: 'Real', area: 'DB', writable: true },
  { name: 'PID_HMI_SP', type: 'Real', area: 'DB', writable: true },
  { name: 'GRP_START', type: 'Bool', area: 'M', writable: true },
];

const catalog: TagDef[] = [
  { name: 'PID_PV', type: 'Real', area: 'DB', address: 'DB1.DBD0', controller: 'PLC1', equipment: 'PID01', role: 'pv', signal: { kind: null, scaling: { rawMin: 0, rawMax: 100, engMin: 0, engMax: 100, unit: '°C' } } },
  { name: 'PID_SP', type: 'Real', area: 'DB', address: 'DB1.DBD4', controller: 'PLC1', equipment: 'PID01', role: 'sp' },
  { name: 'PID_HMI_SP', type: 'Real', area: 'DB', address: 'DB1.DBD8', controller: 'PLC1', equipment: 'PID01', role: 'hmiSetpoint' },
  { name: 'GRP_START', type: 'Bool', area: 'M', address: '%M1.0', controller: 'PLC1' },
  { name: 'RUN_FB', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1' },
  { name: 'HMI_START', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
  { name: 'HMI_STOP', type: 'Bool', area: 'M', address: '%M0.1', controller: 'PLC1' },
];

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-faceplate-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'tests'), { recursive: true });
  writeFileSync(join(dir, 'tests', 'bindings.yaml'), [
    'groups:',
    '  group_line:',
    '    start: { pulse: { tag: GRP_START, ms: 500 } }',
    '',
  ].join('\n'));
  const service = new FaceplateService({
    dir,
    plant: () => [
      { id: 'M01', model: 'motor_dol', signals: { runFb: 'RUN_FB', hmiStart: 'HMI_START', hmiStop: 'HMI_STOP' } },
      { id: 'M02', model: 'motor_dol', signals: { runFb: 'RUN_FB' } },
      { id: 'X01', model: 'unknown_model', signals: {} },
    ],
    catalog: () => catalog,
    brokerTags: () => brokerTags,
    sequences: () => [{ id: 'group_line', title: 'Dây chuyền', path: 'sequences/group_line.yaml', etag: 'x', hash: 'y', group: ['M01', 'M02'], startOrder: ['M01'], stopOrder: ['M02'], bound: true, na: {} }],
  });
  return { dir, service };
}

describe('FaceplateService', () => {
  it('list gồm plant + pid + group, model lạ vào errors HMI-E009', () => {
    const { service } = setup();
    const { faceplates, errors } = service.list('engineer');
    expect(faceplates.map((f) => `${f.equipmentId}:${f.kind}`)).toEqual([
      'M01:motor', 'M02:motor', 'PID01:pid', 'group_line:group',
    ]);
    expect(errors.some((e) => e.code === 'HMI-E009' && e.message.includes('X01'))).toBe(true);
    expect(faceplates.find((f) => f.equipmentId === 'M02')?.readOnly).toBe(true);
    expect(faceplates.find((f) => f.equipmentId === 'group_line')?.members).toEqual(['M01', 'M02']);
    expect(faceplates.find((f) => f.equipmentId === 'group_line')
      ?.commands.find((c) => c.id === 'start')?.tag).toBe('GRP_START');
  });

  it('witness list khóa lệnh role-not-allowed; get lạ HMI-E009', () => {
    const { service } = setup();
    const { faceplates } = service.list('witness');
    expect(faceplates.every((f) => f.readOnly)).toBe(true);
    const got = service.get('NOPE', 'engineer');
    expect('diagnostics' in got && got.diagnostics[0]?.code).toBe('HMI-E009');
  });

  it('validateCommand: confirm nguy hiểm, tag lệch, pulse lệch, vai xem đều chặn', () => {
    const { service } = setup();
    const base = { equipment: 'M01', command: 'start', tag: 'HMI_START', value: true, pulseMs: 500, role: 'trainee' as const };
    expect(service.validateCommand({ ...base, confirm: false }).ok).toBe(false);
    expect(service.validateCommand({ ...base, confirm: true }).ok).toBe(true);
    expect(service.validateCommand({ ...base, confirm: true, tag: 'HMI_STOP' }).ok).toBe(false);
    expect(service.validateCommand({ ...base, confirm: true, pulseMs: 100 }).ok).toBe(false);
    expect(service.validateCommand({ ...base, confirm: true, role: 'witness' }).ok).toBe(false);
    expect(service.validateCommand({
      equipment: 'M01', command: 'stop', tag: 'HMI_STOP', value: true, pulseMs: 500, role: 'engineer',
    }).ok).toBe(true);
  });
});

describe('probe đối kháng gate P6.4.5 (group binding/member pens)', () => {
  it('group pen thành viên từ runFb; binding pulse ms giữ nguyên khi đối chiếu', () => {
    const { service } = setup();
    const got = service.get('group_line', 'engineer');
    if (!('faceplate' in got)) throw new Error('group');
    expect(got.faceplate.displays.filter((d) => d.role.startsWith('member:')).map((d) => d.tag))
      .toEqual(['RUN_FB', 'RUN_FB']);
    expect(service.validateCommand({
      equipment: 'group_line', command: 'start', confirm: true,
      tag: 'GRP_START', value: true, pulseMs: 500, role: 'trainee',
    })).toEqual({ ok: true, kind: 'group' });
  });

  it('binding set:false/nhiều tag không đảo nghĩa thành pulse — chỉ đọc + HMI-E009', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-faceplate-set-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'tests'), { recursive: true });
    writeFileSync(join(dir, 'tests', 'bindings.yaml'), [
      'groups:',
      '  group_line:',
      '    start: { set: { GRP_START: false } }',
      '',
    ].join('\n'));
    const service = new FaceplateService({
      dir, plant: () => [], catalog: () => catalog, brokerTags: () => brokerTags,
      sequences: () => [{ id: 'group_line', title: 'x', path: 'sequences/group_line.yaml', etag: 'x', hash: 'y', group: [], startOrder: [], stopOrder: [], bound: true, na: {} }],
    });
    const { faceplates, errors } = service.list('engineer');
    const group = faceplates.find((f) => f.equipmentId === 'group_line');
    expect(group?.commands.find((c) => c.id === 'start')?.enabled).toBe(false);
    expect(errors.some((e) => e.code === 'HMI-E009' && e.message.includes('action set'))).toBe(true);
    expect(service.validateCommand({
      equipment: 'group_line', command: 'start', confirm: true,
      tag: 'GRP_START', value: true, pulseMs: 500, role: 'engineer',
    }).ok).toBe(false);
  });
});

describe('route faceplates theo vai', () => {
  it('trainee/witness xem được (witness khóa lệnh), lạ 404, localhost không token = engineer ngầm', async () => {
    const { dir, service } = setup();
    const trainee = generateRoleToken('trainee');
    const witness = generateRoleToken('witness');
    const fastify = Fastify();
    apps.push(fastify);
    registerHmiRoutes(fastify, {
      store: new HmiStore(dir),
      tags: {},
      equipment: {},
      faceplates: service,
      auth: new AuthLite({
        bindHost: '127.0.0.1',
        tokenHashes: { trainee: trainee.hash, witness: witness.hash },
      }),
    });
    const list = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/faceplates',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(list.statusCode).toBe(200);
    const body = list.json<{ faceplates: Array<{ equipmentId: string; readOnly: boolean }> }>();
    expect(body.faceplates.find((f) => f.equipmentId === 'M01')?.readOnly).toBe(false);

    const detail = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/faceplates/M01',
      headers: { authorization: `Bearer ${witness.token}` },
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json<{ faceplate: { readOnly: boolean } }>().faceplate.readOnly).toBe(true);

    const missing = await fastify.inject({
      method: 'GET', url: '/api/v1/hmi/faceplates/NOPE',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<{ error: { code: string } }>().error.code).toBe('HMI-E009');

    const anon = await fastify.inject({ method: 'GET', url: '/api/v1/hmi/faceplates' });
    expect(anon.statusCode).toBe(200);
  });
});
