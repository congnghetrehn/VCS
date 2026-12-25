// Test REST TIA Import + adapters PLCSIM/S7 (P5.9a, M5 §11.2).
// Server thật trên bản sao hello-tags; export fixture = tags-basic.xml
// tổng hợp sẵn có của vendor-siemens (không file TIA thật).
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type RunningServer } from './server.js';
import { computeTiaTagDiff } from './tia-routes.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');
const TAGS_BASIC = join(
  ROOT,
  'packages',
  'vendor-siemens',
  'src',
  'simaticml',
  '__fixtures__',
  'tags-basic.xml',
);

const servers: RunningServer[] = [];
const tmpDirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of tmpDirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function makeProject(controllersYaml?: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'p59-srv-'));
  tmpDirs.push(dir);
  await cp(HELLO_TAGS, dir, { recursive: true });
  if (controllersYaml !== undefined) {
    await writeFile(
      join(dir, 'vcs.project.yaml'),
      [
        'schemaVersion: 1',
        'name: P59 Test',
        'language: vi',
        'seed: 1',
        'simulation: { stepMs: 10, plcScanMs: 10 }',
        'controllers:',
        controllersYaml,
        '',
      ].join('\n'),
      'utf8',
    );
  }
  return dir;
}

async function makeExportDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'p59-export-'));
  tmpDirs.push(dir);
  await cp(TAGS_BASIC, join(dir, 'tags-basic.xml'));
  return dir;
}

async function startServer(dir: string, opts?: { adminToken?: string }): Promise<RunningServer> {
  const server = await createServer(dir, {
    config: { port: 0, ...(opts?.adminToken !== undefined ? { adminToken: opts.adminToken } : {}) },
    silent: true,
    noComms: true,
  });
  servers.push(server);
  await server.start();
  return server;
}

async function postJson(
  server: RunningServer,
  path: string,
  body: unknown,
  token?: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${server.url}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const parsed: unknown = await res.json().catch(() => ({}));
  return { status: res.status, body: parsed as Record<string, unknown> };
}

async function getJson(
  server: RunningServer,
  path: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${server.url}${path}`);
  const parsed: unknown = await res.json().catch(() => ({}));
  return { status: res.status, body: parsed as Record<string, unknown> };
}

function errorMessage(body: Record<string, unknown>): string {
  const e = body['error'] as { code?: string; message?: string } | undefined;
  return `${e?.code ?? ''}: ${e?.message ?? ''}`;
}

describe('REST /api/v1/tia/import (P5.9a)', () => {
  it('dry-run: Compatibility Report + tag diff, không ghi file', async () => {
    const project = await makeProject();
    const exportDir = await makeExportDir();
    const server = await startServer(project);
    const r = await postJson(server, 'api/v1/tia/import', { dir: exportDir, mode: 'symbols' });
    expect(r.status).toBe(200);
    const report = r.body['report'] as {
      metrics: { tags: number; files: number };
      blocks: unknown[];
    };
    expect(report.metrics.files).toBe(1);
    // metrics.tags = tổng sau merge với baseline (12 tag hello-tags + 2 tag mới;
    // Btn_Start/Lamp_Run xung đột địa chỉ với tag cũ nên bị giữ bản cũ).
    expect(report.metrics.tags).toBe(14);
    expect(report.blocks.length).toBeGreaterThan(0);
    const diff = r.body['tagDiff'] as { added: string[]; removed: string[] };
    expect(diff.added).toContain('Count_SP');
    expect(diff.added).toContain('Speed_SP');
    expect(diff.removed).toEqual([]);
    expect((r.body['commit'] as { applied: boolean }).applied).toBe(false);
    await expect(stat(join(project, 'reports'))).rejects.toThrow();
    await expect(stat(join(project, 'plc'))).rejects.toThrow();
  });


  it('OQ-468: bố cục lồng plc/PLC_1/tags/ + manifest → dry-run 200 như thư mục phẳng', async () => {
    const project = await makeProject();
    const exportDir = await mkdtemp(join(tmpdir(), 'p59-export-nested-'));
    tmpDirs.push(exportDir);
    await mkdir(join(exportDir, 'plc', 'PLC_1', 'tags'), { recursive: true });
    await cp(TAGS_BASIC, join(exportDir, 'plc', 'PLC_1', 'tags', 'tags-basic.xml'));
    const content = await readFile(join(exportDir, 'plc', 'PLC_1', 'tags', 'tags-basic.xml'), 'utf8');
    const sha256 = createHash('sha256')
      .update(content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), 'utf8')
      .digest('hex');
    await writeFile(
      join(exportDir, 'manifest.json'),
      JSON.stringify({ files: [{ path: 'plc/PLC_1/tags/tags-basic.xml', sha256 }] }),
      'utf8',
    );
    const server = await startServer(project);
    const r = await postJson(server, 'api/v1/tia/import', { dir: exportDir, mode: 'symbols' });
    expect(r.status).toBe(200);
    const report = r.body['report'] as { metrics: { files: number; tags: number } };
    expect(report.metrics.files).toBe(1);
    expect(report.metrics.tags).toBe(14);
  });

  it('commit: ghi tags.yaml + plc/import + organization + reports như CLI --commit', async () => {
    const project = await makeProject();
    const exportDir = await makeExportDir();
    const server = await startServer(project);
    const r = await postJson(server, 'api/v1/tia/import/commit', { dir: exportDir, mode: 'symbols' });
    expect(r.status).toBe(200);
    expect((r.body['commit'] as { applied: boolean }).applied).toBe(true);
    expect(r.body['restartRequired']).toBe(true);
    const written = r.body['filesWritten'] as string[];
    expect(written).toContain('tags/tags.yaml');
    expect(written).toContain('plc/import/tags-basic.xml');
    expect(written).toContain('plc/organization.yaml');
    const tagsYaml = await readFile(join(project, 'tags', 'tags.yaml'), 'utf8');
    expect(tagsYaml).toContain('Count_SP');
    await stat(join(project, 'plc', 'import', 'tags-basic.xml'));
  });

  it('thư mục không tồn tại → 400 COM-E001 nêu đường dẫn', async () => {
    const server = await startServer(await makeProject());
    const r = await postJson(server, 'api/v1/tia/import', { dir: '/khong/co/thu-muc-nay' });
    expect(r.status).toBe(400);
    expect(errorMessage(r.body)).toContain('COM-E001');
    expect(errorMessage(r.body)).toContain('/khong/co/thu-muc-nay');
  });

  it('thư mục không có .xml → 400; mode sai → 400; thiếu dir → 400', async () => {
    const server = await startServer(await makeProject());
    const empty = await mkdtemp(join(tmpdir(), 'p59-empty-'));
    tmpDirs.push(empty);
    expect((await postJson(server, 'api/v1/tia/import', { dir: empty })).status).toBe(400);
    const exportDir = await makeExportDir();
    expect((await postJson(server, 'api/v1/tia/import', { dir: exportDir, mode: 'sai' })).status).toBe(
      400,
    );
    expect((await postJson(server, 'api/v1/tia/import', {})).status).toBe(400);
  });

  it('controller lạ → 400 nêu controller có trong project', async () => {
    const server = await startServer(await makeProject());
    const exportDir = await makeExportDir();
    const r = await postJson(server, 'api/v1/tia/import', { dir: exportDir, controller: 'PLC9' });
    expect(r.status).toBe(400);
    expect(errorMessage(r.body)).toContain('PLC1');
  });

  it('admin token: thiếu token → 401, đúng token → 200', async () => {
    const server = await startServer(await makeProject(), { adminToken: 'secret-admin' });
    const exportDir = await makeExportDir();
    expect((await postJson(server, 'api/v1/tia/import', { dir: exportDir })).status).toBe(401);
    expect(
      (await postJson(server, 'api/v1/tia/import', { dir: exportDir }, 'secret-admin')).status,
    ).toBe(200);
  });

  it('computeTiaTagDiff: added/removed/changed/unchanged', () => {
    const base = {
      type: 'Bool' as const,
      area: 'I' as const,
      address: '%I0.0',
      controller: 'PLC1',
    };
    const diff = computeTiaTagDiff(
      [
        { name: 'A', ...base },
        { name: 'B', ...base },
        { name: 'C', ...base },
      ],
      [
        { name: 'A', ...base },
        { name: 'B', ...base, address: '%I0.1' },
        { name: 'D', ...base },
      ],
    );
    expect(diff).toEqual({ added: ['D'], removed: ['C'], changed: ['B'], unchanged: 1 });
  });
});

const PLCSIM_CONTROLLER = [
  '  - id: PLC1',
  '    mode: external',
  '    adapter: plcsim-advanced',
  '    endpoint: tcp://127.0.0.1:1',
  '    config: {}',
].join('\n');

const S7_CONTROLLER = [
  '  - id: PLC1',
  '    mode: external',
  '    adapter: s7',
  '    endpoint: tcp://127.0.0.1:1',
  '    config: { pduSize: 480 }',
].join('\n');

describe('REST /api/v1/comms/adapters (P5.9a)', () => {
  it('GET adapters: PLCSIM chưa nối agent hiện rõ connected=false', async () => {
    const server = await startServer(await makeProject(PLCSIM_CONTROLLER));
    const r = await getJson(server, 'api/v1/comms/adapters');
    expect(r.status).toBe(200);
    const adapters = r.body['adapters'] as Array<{
      id: string;
      kind: string;
      diagnostics: { info: Record<string, unknown> };
    }>;
    expect(adapters).toHaveLength(1);
    expect(adapters[0]?.kind).toBe('plcsim-adapter');
    expect(adapters[0]?.diagnostics.info['connected']).toBe(false);
    expect(adapters[0]?.diagnostics.info['sync']).toBe('realtime');
  });

  it('cpu stop/reset + tags/update khi chưa nối → 400 tường minh, không fake success', async () => {
    const server = await startServer(await makeProject(PLCSIM_CONTROLLER));
    for (const action of ['stop', 'reset']) {
      const r = await postJson(server, 'api/v1/comms/adapters/PLC1/cpu', { action });
      expect(r.status).toBe(400);
      expect(errorMessage(r.body)).toContain('chưa nối');
    }
    const tags = await postJson(server, 'api/v1/comms/adapters/PLC1/tags/update', {});
    expect(tags.status).toBe(400);
    expect(errorMessage(tags.body)).toContain('chưa nối');
  });

  it('cpu action sai → 400; adapter lạ → 404 (cpu + tags)', async () => {
    const server = await startServer(await makeProject(PLCSIM_CONTROLLER));
    expect(
      (await postJson(server, 'api/v1/comms/adapters/PLC1/cpu', { action: 'pause' })).status,
    ).toBe(400);
    expect(
      (await postJson(server, 'api/v1/comms/adapters/KHONG_CO/cpu', { action: 'run' })).status,
    ).toBe(404);
    expect((await postJson(server, 'api/v1/comms/adapters/KHONG_CO/tags/update', {})).status).toBe(
      404,
    );
  });

  it('S7 adapter: diagnostics có pduSize + itemCount; cpu/tags → 400 không phải PLCSIM', async () => {
    const server = await startServer(await makeProject(S7_CONTROLLER));
    const r = await getJson(server, 'api/v1/comms/adapters');
    const adapters = r.body['adapters'] as Array<{
      kind: string;
      diagnostics: { info: Record<string, unknown> };
    }>;
    expect(adapters[0]?.kind).toBe('s7-adapter');
    expect(adapters[0]?.diagnostics.info['pduSize']).toBe(480);
    expect(typeof adapters[0]?.diagnostics.info['itemCount']).toBe('number');
    expect(adapters[0]?.diagnostics.info['itemCount'] as number).toBeGreaterThan(0);
    const cpu = await postJson(server, 'api/v1/comms/adapters/PLC1/cpu', { action: 'run' });
    expect(cpu.status).toBe(400);
    expect(errorMessage(cpu.body)).toContain('không phải PLCSIM');
    const tags = await postJson(server, 'api/v1/comms/adapters/PLC1/tags/update', {});
    expect(tags.status).toBe(400);
  });

  it('cpu/tags POST qua admin guard: thiếu token → 401', async () => {
    const server = await startServer(await makeProject(PLCSIM_CONTROLLER), {
      adminToken: 'secret-admin',
    });
    expect((await postJson(server, 'api/v1/comms/adapters/PLC1/cpu', { action: 'stop' })).status).toBe(
      401,
    );
    expect((await postJson(server, 'api/v1/comms/adapters/PLC1/tags/update', {})).status).toBe(401);
    // GET adapters là read-only, không cần token.
    expect((await getJson(server, 'api/v1/comms/adapters')).status).toBe(200);
  });

  it('project không adapter ngoài → GET adapters rỗng', async () => {
    const dir = await makeProject();
    await mkdir(join(dir, 'comms'), { recursive: true });
    const server = await startServer(dir);
    const r = await getJson(server, 'api/v1/comms/adapters');
    expect(r.body['adapters']).toEqual([]);
  });
});
