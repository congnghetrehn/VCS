// Test AlarmService + route quyền (P6.4.1 Q2/Q3=A): trainee xem,
// witness/instructor ack, commit gợi ý chỉ engineer + etag, lịch sử
// append-only, preview không ghi file.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAlarmsYaml, type TagDef, type TagValue } from '@vcs/schemas';
import { StoreRepo, openStore, type RunStore } from '@vcs/store';
import { AlarmService, loadAlarmsFile } from './alarm-service.js';
import { AuthLite, generateRoleToken } from './auth.js';
import { registerAlarmRoutes } from './routes/v1/alarms.js';

const TAGS: TagDef[] = [
  { name: 'TEMP', type: 'Real', area: 'I', address: '%IW0', controller: 'plc1', signal: { kind: 'AI', scaling: { rawMin: 0, rawMax: 1000, engMin: 0, engMax: 200, unit: '°C' } }, equipment: 'CR01' },
  { name: 'FN01_FAULT', type: 'Bool', area: 'I', address: '%I0.0', controller: 'plc1', signal: { kind: 'DI' }, equipment: 'FN01' },
];

const dirs: string[] = [];
const stores: RunStore[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(values: Record<string, TagValue>) {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-alarm-svc-'));
  dirs.push(dir);
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const audit: string[] = [];
  const file = parseAlarmsYaml(`classes: { warning: { priority: 3, color: token:warn } }
alarms:
  - { id: ALM_FN, source: FN01_FAULT, type: discrete, shelvable: true, class: warning, message: { vi: "Quạt lỗi", en: "Fan fault" } }
`).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
  const svc = new AlarmService({
    dir,
    tags: TAGS,
    equipment: [],
    repo,
    audit: (e) => { audit.push(`${e.action}:${e.entity}:${e.role}`); },
    publish: () => undefined,
    readTag: (n) => values[n],
    writeTag: () => undefined,
    initialFile: file,
    initialEtag: null,
  });
  return { dir, repo, svc, audit, values };
}

describe('AlarmService + routes', () => {
  it('engine step → lịch sử; trainee xem 200 ack 403; witness ack 200 + audit', async () => {
    const { svc, repo, audit } = setup({ FN01_FAULT: true, TEMP: 100 });
    svc.engine.step(0, 1000);
    expect(repo.listAlarmHistory({ limit: 10, offset: 0 }).total).toBe(1);

    const trainee = generateRoleToken('trainee');
    const witness = generateRoleToken('witness');
    const instructor = generateRoleToken('instructor');
    const fastify = Fastify();
    registerAlarmRoutes(fastify, {
      alarms: svc,
      auth: new AuthLite({
        bindHost: '127.0.0.1',
        tokenHashes: { trainee: trainee.hash, witness: witness.hash, instructor: instructor.hash },
      }),
    });
    const view = await fastify.inject({
      method: 'GET', url: '/api/v1/alarms',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(view.statusCode).toBe(200);
    expect(view.json<{ counts: { activeUnack: number } }>().counts.activeUnack).toBe(1);

    const denied = await fastify.inject({
      method: 'POST', url: '/api/v1/alarms/ALM_FN/ack',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(denied.statusCode).toBe(403);

    const ack = await fastify.inject({
      method: 'POST', url: '/api/v1/alarms/ALM_FN/ack',
      headers: { authorization: `Bearer ${witness.token}`, 'x-vcs-actor': 'w1' },
    });
    expect(ack.statusCode).toBe(200);
    expect(svc.engine.stateOf('ALM_FN')).toBe('active-ack');
    expect(audit).toContain('alarm.ack:ALM_FN:witness');
    expect(repo.listAlarmHistory({ limit: 10, offset: 0 }).total).toBe(2);

    const shelve = await fastify.inject({
      method: 'POST', url: '/api/v1/alarms/ALM_FN/shelve',
      headers: { authorization: `Bearer ${instructor.token}` },
      payload: { durationMs: 60000 },
    });
    expect(shelve.statusCode).toBe(200);
    const history = await fastify.inject({
      method: 'GET', url: '/api/v1/alarms/history?alarmId=ALM_FN',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(history.json<{ total: number }>().total).toBe(3);
    await fastify.close();
  });

  it('suggest preview không ghi file; commit etag lệch 409, đúng ghi + audit', async () => {
    const { dir, svc, audit } = setup({ FN01_FAULT: false, TEMP: 100 });
    const preview = await svc.suggest();
    expect(preview.suggestions.map((s) => s.def.id)).toContain('ALM_TEMP_H');
    expect(existsSync(join(dir, 'alarms', 'alarms.yaml'))).toBe(false);

    await expect(
      svc.commitSuggest(['ALM_TEMP_H'], 'a'.repeat(64), { actor: 'e', role: 'engineer' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(existsSync(join(dir, 'alarms', 'alarms.yaml'))).toBe(false);

    const r = await svc.commitSuggest(['ALM_TEMP_H'], null, { actor: 'e', role: 'engineer' });
    expect(r.committed).toEqual(['ALM_TEMP_H']);
    const text = readFileSync(join(dir, 'alarms', 'alarms.yaml'), 'utf8');
    expect(text).toContain('ALM_TEMP_H');
    expect(text).toContain('ALM_FN');
    expect(audit).toContain('alarm.suggest_committed:alarms/alarms.yaml:engineer');
    expect(svc.snapshot().alarms.map((a) => a.id)).toContain('ALM_TEMP_H');
  });

  it('commit gợi ý witness bị 403 ở route (editDefinitions)', async () => {
    const { svc } = setup({ FN01_FAULT: false, TEMP: 100 });
    const witness = generateRoleToken('witness');
    const fastify = Fastify();
    registerAlarmRoutes(fastify, {
      alarms: svc,
      auth: new AuthLite({ bindHost: '127.0.0.1', tokenHashes: { witness: witness.hash } }),
    });
    const res = await fastify.inject({
      method: 'POST', url: '/api/v1/alarms/suggest/commit',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { selected: ['ALM_TEMP_H'], expectedEtag: null },
    });
    expect(res.statusCode).toBe(403);
    await fastify.close();
  });
});

describe('gate P6.4.1: commit gợi ý đối kháng', () => {
  it('tick trùng id: 409, không ghi file trùng alarm', async () => {
    const { dir, svc } = setup({ FN01_FAULT: false, TEMP: 100 });
    await expect(
      svc.commitSuggest(['ALM_TEMP_H', 'ALM_TEMP_H'], null, { actor: 'e', role: 'engineer' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(existsSync(join(dir, 'alarms', 'alarms.yaml'))).toBe(false);
  });

  it('file trên đĩa đổi ngoài sau preview (chưa reload): etag đĩa lệch 409, không ghi đè', async () => {
    const { dir, svc } = setup({ FN01_FAULT: false, TEMP: 100 });
    mkdirSync(join(dir, 'alarms'), { recursive: true });
    const external = 'classes: { warning: { priority: 3, color: token:warn } }\nalarms:\n  - { id: EXTERNAL1, source: FN01_FAULT, type: discrete, class: warning, message: { vi: ngoai, en: external } }\n';
    writeFileSync(join(dir, 'alarms', 'alarms.yaml'), external);
    await expect(
      svc.commitSuggest(['ALM_TEMP_H'], null, { actor: 'e', role: 'engineer' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(readFileSync(join(dir, 'alarms', 'alarms.yaml'), 'utf8')).toBe(external);
  });

  it('thư mục alarms là symlink thoát gốc: commit + load đều bị chặn, không ghi ra ngoài', async () => {
    const { dir, svc } = setup({ FN01_FAULT: false, TEMP: 100 });
    const outside = mkdtempSync(join(tmpdir(), 'vcs-alarm-outside-'));
    dirs.push(outside);
    symlinkSync(outside, join(dir, 'alarms'), 'dir');
    await expect(
      svc.commitSuggest(['ALM_TEMP_H'], null, { actor: 'e', role: 'engineer' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(existsSync(join(outside, 'alarms.yaml'))).toBe(false);
    writeFileSync(join(outside, 'alarms.yaml'), 'classes: {}\nalarms: []\n');
    const loaded = await loadAlarmsFile(dir, TAGS, []);
    expect(loaded.diagnostics.map((d) => d.code)).toContain('ALM-E001');
    expect(loaded.file.alarms).toEqual([]);
  });
});

describe('gate P6.4.1/P6.4.2: replay không nhân đôi lịch sử + journal ack', () => {
  it('suspendHistory: mọi transition kể cả ack không ghi hàng mới khi replay', () => {
    const { svc, repo } = setup({ FN01_FAULT: true, TEMP: 100 });
    const resume = svc.suspendHistory();
    svc.engine.step(0, 1000);
    expect(svc.engine.stateOf('ALM_FN')).toBe('active-unack');
    expect(repo.listAlarmHistory({ limit: 10, offset: 0 }).total).toBe(0);
    // Gate P6.4.2: ack thật qua service trong lúc replay bị chặn 409
    // (không nuốt lịch sử/journal mà vẫn audit); replay áp thẳng
    // engine như applier thật thì không nhân đôi hàng gốc.
    expect(() => svc.ack('ALM_FN', { actor: 'e', role: 'engineer' }))
      .toThrow(/đang replay/);
    expect(svc.engine.stateOf('ALM_FN')).toBe('active-unack');
    svc.engine.ack('ALM_FN', 'e', 'engineer');
    expect(svc.engine.stateOf('ALM_FN')).toBe('active-ack');
    expect(repo.listAlarmHistory({ limit: 10, offset: 0 }).total).toBe(0);
    resume();
    resume(); // idempotent
    svc.engine.step(1000, 1000);
    expect(repo.listAlarmHistory({ limit: 10, offset: 0 }).total).toBe(0);
  });

  it('ack/shelve/unshelve thành công ghi journal, lỗi không ghi, replay không ghi lại', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-alarm-journal-'));
    dirs.push(dir);
    const store = openStore(dir);
    stores.push(store);
    const repo = new StoreRepo(store.driver);
    const journal: string[] = [];
    const file = parseAlarmsYaml(`classes: { warning: { priority: 3, color: token:warn } }
alarms:
  - { id: ALM_FN, source: FN01_FAULT, type: discrete, shelvable: true, class: warning, message: { vi: "Quạt lỗi", en: "Fan fault" } }
`).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    const svc = new AlarmService({
      dir, tags: TAGS, equipment: [], repo,
      audit: () => undefined,
      publish: () => undefined,
      readTag: (n) => ({ FN01_FAULT: true, TEMP: 100 })[n],
      writeTag: () => undefined,
      initialFile: file,
      initialEtag: null,
      recordJournal: (input) => { journal.push(`${input.kind}:${input.alarmId}:${input.actor}`); },
    });
    // Ack khi normal = lỗi, không vào journal.
    expect(() => svc.ack('ALM_FN', { actor: 'e', role: 'engineer' })).toThrow();
    expect(journal).toEqual([]);
    svc.engine.step(0, 1000);
    svc.ack('ALM_FN', { actor: 'e', role: 'engineer' });
    svc.shelve('ALM_FN', 60_000, { actor: 'w', role: 'witness' });
    svc.unshelve('ALM_FN', { actor: 'w', role: 'witness' });
    expect(journal).toEqual(['alarm.ack:ALM_FN:e', 'alarm.shelve:ALM_FN:w', 'alarm.unshelve:ALM_FN:w']);
    const resume = svc.suspendHistory();
    svc.engine.step(2000, 1000);
    resume();
    expect(journal).toHaveLength(3);
  });
});

describe('P6.4.2 bulk/config/stats/export', () => {
  it('bulk ack trộn đạt/lỗi: mục lỗi không hủy mục đạt, audit chỉ mục đạt', () => {
    const { svc, audit } = setup({ FN01_FAULT: true, TEMP: 100 });
    svc.engine.step(0, 1000);
    const r = svc.bulkAck(['ALM_FN', 'KHONG_CO'], { actor: 'e', role: 'engineer' });
    expect(r.results.map((x) => x.ok)).toEqual([true, false]);
    expect(r.results[1]?.error?.code).toBe('ALM-E007');
    expect(svc.engine.stateOf('ALM_FN')).toBe('active-ack');
    expect(audit.filter((a) => a.startsWith('alarm.ack'))).toHaveLength(1);
    expect(() => svc.bulkAck(['ALM_FN', 'ALM_FN'], { actor: 'e', role: 'engineer' }))
      .toThrow(/id trùng/);
    expect(() => svc.bulkAck([], { actor: 'e', role: 'engineer' })).toThrow(/rỗng/);
  });

  it('bulk shelve/unshelve + stats + export csv/json đúng bộ lọc', () => {
    const { svc } = setup({ FN01_FAULT: true, TEMP: 100 });
    svc.engine.step(0, 1000);
    const shelved = svc.bulkShelve(['ALM_FN'], 60_000, { actor: 'w', role: 'witness' });
    expect(shelved.results[0]?.ok).toBe(true);
    expect(svc.snapshot().counts.shelved).toBe(1);
    svc.bulkUnshelve(['ALM_FN'], { actor: 'w', role: 'witness' });
    expect(svc.snapshot().counts.shelved).toBe(0);
    const stats = svc.stats();
    expect(stats.totals.activations).toBe(1);
    expect(stats.historyTruncated).toBe(false);
    expect(stats.config.chatteringTransitions).toBe(3);
    const csv = svc.historyExport('csv', { alarmId: 'ALM_FN' });
    expect(csv.body).toContain('alarmId');
    expect(csv.body).toContain('ALM_FN');
    expect(csv.truncated).toBe(false);
    const json = svc.historyExport('json', { kind: 'activated' });
    expect((JSON.parse(json.body) as { total: number }).total).toBe(1);
  });

  it('config: etag lệch 409 không đổi file, đạt ghi atomic giữ trạng thái + statistics', async () => {
    const { dir, svc, audit } = setup({ FN01_FAULT: true, TEMP: 100 });
    svc.engine.step(0, 1000);
    expect(svc.engine.stateOf('ALM_FN')).toBe('active-unack');
    const next = parseAlarmsYaml(`classes: { warning: { priority: 3, color: token:warn } }
statistics: { chatteringTransitions: 5 }
alarms:
  - { id: ALM_FN, source: FN01_FAULT, type: discrete, shelvable: true, class: warning, message: { vi: "Quạt lỗi 2", en: "Fan fault 2" } }
`).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    await expect(svc.updateConfig(next, 'b'.repeat(64), { actor: 'e', role: 'engineer' }))
      .rejects.toMatchObject({ status: 409 });
    expect(existsSync(join(dir, 'alarms', 'alarms.yaml'))).toBe(false);
    const r = await svc.updateConfig(next, null, { actor: 'e', role: 'engineer' });
    expect(r.etag).toMatch(/^[0-9a-f]{64}$/);
    expect(svc.engine.stateOf('ALM_FN')).toBe('active-unack');
    expect(svc.config().statistics.chatteringTransitions).toBe(5);
    expect(readFileSync(join(dir, 'alarms', 'alarms.yaml'), 'utf8')).toContain('chatteringTransitions: 5');
    expect(audit).toContain('alarm.config_updated:alarms/alarms.yaml:engineer');
    // Commit gợi ý sau config không làm mất statistics.
    const preview = await svc.suggest();
    const suggestion = preview.suggestions.find((s) => s.conflict === undefined);
    expect(suggestion).toBeDefined();
    await svc.commitSuggest([suggestion?.def.id as string], r.etag, { actor: 'e', role: 'engineer' });
    expect(readFileSync(join(dir, 'alarms', 'alarms.yaml'), 'utf8')).toContain('chatteringTransitions: 5');
  });

  it('gate P6.4.2: CSV export chống formula injection qua actor, số âm giữ nguyên', () => {
    const { svc } = setup({ FN01_FAULT: true, TEMP: 100 });
    svc.engine.step(0, 1000);
    svc.ack('ALM_FN', { actor: '=2+5+cmd', role: 'engineer' });
    const csv = svc.historyExport('csv', {});
    expect(csv.body).not.toMatch(/,=2\+5/);
    expect(csv.body).toContain("'=2+5+cmd");
  });

  it('gate P6.4.2: hai updateConfig đồng thời cùng etag — đúng một thắng, một 409', async () => {
    const { dir, svc } = setup({ FN01_FAULT: false, TEMP: 100 });
    const mk = (msg: string) => parseAlarmsYaml(`classes: { warning: { priority: 3, color: token:warn } }
alarms:
  - { id: ALM_FN, source: FN01_FAULT, type: discrete, shelvable: true, class: warning, message: { vi: "${msg}", en: "${msg}" } }
`).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    const rs = await Promise.allSettled([
      svc.updateConfig(mk('AAAA'), null, { actor: 'e', role: 'engineer' }),
      svc.updateConfig(mk('BBBB'), null, { actor: 'e', role: 'engineer' }),
    ]);
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = rs.filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    const text = readFileSync(join(dir, 'alarms', 'alarms.yaml'), 'utf8');
    expect(text.includes('AAAA') !== text.includes('BBBB')).toBe(true);
  });

  it('route quyền: trainee stats/config đọc 200, bulk ack 403; witness PUT config 403', async () => {
    const { svc } = setup({ FN01_FAULT: true, TEMP: 100 });
    svc.engine.step(0, 1000);
    const trainee = generateRoleToken('trainee');
    const witness = generateRoleToken('witness');
    const engineer = generateRoleToken('engineer');
    const fastify = Fastify();
    registerAlarmRoutes(fastify, {
      alarms: svc,
      auth: new AuthLite({
        bindHost: '127.0.0.1',
        tokenHashes: { trainee: trainee.hash, witness: witness.hash, engineer: engineer.hash },
      }),
    });
    const stats = await fastify.inject({
      method: 'GET', url: '/api/v1/alarms/stats',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(stats.statusCode).toBe(200);
    const bulk = await fastify.inject({
      method: 'POST', url: '/api/v1/alarms/bulk/ack',
      headers: { authorization: `Bearer ${trainee.token}` },
      payload: { ids: ['ALM_FN'] },
    });
    expect(bulk.statusCode).toBe(403);
    const put = await fastify.inject({
      method: 'PUT', url: '/api/v1/alarms/config',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { expectedEtag: null, config: { classes: {}, alarms: [] } },
    });
    expect(put.statusCode).toBe(403);
    const badConfig = await fastify.inject({
      method: 'PUT', url: '/api/v1/alarms/config',
      headers: { authorization: `Bearer ${engineer.token}` },
      payload: { expectedEtag: null, config: { classes: {}, alarms: [], khoaLa: 1 } },
    });
    expect(badConfig.statusCode).toBe(400);
    expect(badConfig.json<{ error: { code: string } }>().error.code).toBe('ALM-E001');
    const exported = await fastify.inject({
      method: 'GET', url: '/api/v1/alarms/history/export?format=csv',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(exported.statusCode).toBe(200);
    expect(exported.headers['content-type']).toContain('text/csv');
    await fastify.close();
  });
});
