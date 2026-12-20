// Test consistency server (P6.1.3 commit 3): nạp A tags.yaml +
// B plc/import/*.xml gốc (tag table + DB optimized sym:) + C entities
// mọi nguồn scada-tags + F equipment; API viewData/trainee 403, xuất
// CSV BOM/XLSX sheet tóm tắt + audit consistency.exported, Problems/
// Dashboard đếm CON.
import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { ConsistencyService, consistencyToCsv, consistencyToXlsx } from './consistency-service.js';
import { buildDashboardSummary } from './dashboard.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const MOTOR = join(ROOT, 'examples', 'motor-interlock');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

const TAG_TABLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<Document>
  <Engineering version="V21" />
  <SW.Tags.PlcTagTable ID="0">
    <AttributeList><Name>Tags</Name></AttributeList>
    <ObjectList>
      <SW.Tags.PlcTag ID="1" CompositionName="Tags"><AttributeList>
        <DataTypeName>Bool</DataTypeName><LogicalAddress>%Q0.0</LogicalAddress><Name>RUN_CMD</Name>
      </AttributeList></SW.Tags.PlcTag>
      <SW.Tags.PlcTag ID="2" CompositionName="Tags"><AttributeList>
        <DataTypeName>Bool</DataTypeName><LogicalAddress>%I0.4</LogicalAddress><Name>RUN_FB</Name>
      </AttributeList></SW.Tags.PlcTag>
      <SW.Tags.PlcTag ID="3" CompositionName="Tags"><AttributeList>
        <DataTypeName>Int</DataTypeName><LogicalAddress>%MW20</LogicalAddress><Name>PLC_ONLY</Name>
      </AttributeList></SW.Tags.PlcTag>
    </ObjectList>
  </SW.Tags.PlcTagTable>
</Document>
`;

const DB_OPT_XML = `<?xml version="1.0" encoding="utf-8"?>
<Document>
  <Engineering version="V21" />
  <SW.Blocks.GlobalDB ID="0">
    <AttributeList>
      <Interface>
        <Sections xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5">
          <Section Name="Static">
            <Member Name="Speed" Datatype="Int" />
          </Section>
        </Sections>
      </Interface>
      <MemoryLayout>Optimized</MemoryLayout>
      <Name>DB_Motor</Name>
      <Number>10</Number>
      <ProgrammingLanguage>DB</ProgrammingLanguage>
    </AttributeList>
  </SW.Blocks.GlobalDB>
</Document>
`;

/** Dự án lệch có chủ đích: B thiếu 6 tag A, PLC_ONLY/DB_Motor.Speed chỉ B,
 * C có RUN_CMD đúng + SCADA_ONLY + trùng RUN_CMD ở nguồn C thứ hai. */
async function tempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-consistency-'));
  await cp(MOTOR, dir, { recursive: true });
  await mkdir(join(dir, 'plc', 'import'), { recursive: true });
  await writeFile(join(dir, 'plc', 'import', 'tags.xml'), TAG_TABLE_XML);
  await writeFile(join(dir, 'plc', 'import', 'db-motor.xml'), DB_OPT_XML);
  await mkdir(join(dir, 'sources', 'files'), { recursive: true });
  await writeFile(join(dir, 'sources', 'files', 'scada-a.csv'), 'name\nRUN_CMD\n');
  await writeFile(
    join(dir, 'sources', 'sources.yaml'),
    [
      'schemaVersion: 1',
      'sources:',
      '  - id: scada-a',
      '    kind: scada-tags',
      '    name: SCADA A',
      '    path: sources/files/scada-a.csv',
      `    hash: '${'0'.repeat(64)}'`,
      '    lastImportAt: 2026-12-20T00:00:00.000Z',
      '    lastImportBy: engineer',
      '    status: imported',
      '    targets: [sources/scada-a.entities.yaml]',
      '  - id: scada-b',
      '    kind: scada-tags',
      '    name: SCADA B',
      '    path: sources/files/scada-a.csv',
      '    status: new',
      '    targets: [sources/scada-b.entities.yaml]',
      '',
    ].join('\n'),
  );
  await writeFile(
    join(dir, 'sources', 'scada-a.entities.yaml'),
    [
      'schemaVersion: 1',
      'source: scada-a',
      'entities:',
      '  - name: RUN_CMD',
      '    address: Q0.0',
      '    type: boolean',
      '  - name: SCADA_ONLY',
      '    address: "%M30.0"',
      '    type: Bool',
      '',
    ].join('\n'),
  );
  await writeFile(
    join(dir, 'sources', 'scada-b.entities.yaml'),
    [
      'schemaVersion: 1',
      'source: scada-b',
      'entities:',
      '  - name: run_cmd',
      '    address: "%Q0.0"',
      '    type: Bool',
      '',
    ].join('\n'),
  );
  return dir;
}

describe('ConsistencyService nạp A/B/C/F', () => {
  it('B đọc XML gốc: tag table + DB optimized sym:, XML hỏng lộ diagnostic', async () => {
    const dir = await tempProject();
    const report = new ConsistencyService(dir).report();
    expect(report.generatedFrom.A.count).toBe(8);
    expect(report.generatedFrom.B.files).toEqual([
      'plc/import/db-motor.xml',
      'plc/import/tags.xml',
    ]);
    expect(report.generatedFrom.B.count).toBe(4); // 3 tag table + 1 lá DB
    expect(report.generatedFrom.C).toEqual({ sources: ['scada-a', 'scada-b'], count: 3 });
    expect(report.generatedFrom.F.count).toBe(1);
    const sym = report.rows.find((r) => r.key === 'db_motor.speed');
    expect(sym?.entities.B[0]?.address?.kind).toBe('sym');
    // RUN_CMD: đủ A/B/C nhưng C trùng 2 nguồn → E004; địa chỉ Q0.0≡%Q0.0 ok.
    const runCmd = report.rows.find((r) => r.key === 'run_cmd');
    expect(runCmd?.findings.map((f) => f.code)).toEqual(['CON-E004']);
    expect(runCmd?.entities.C.map((e) => e.origin)).toEqual(['scada-a', 'scada-b']);
    // PLC_ONLY + SCADA_ONLY hiện diện chéo E001.
    expect(report.summary.byCode['CON-E001']).toBeGreaterThanOrEqual(2);
    // Nguồn stale: hash sổ 0… khác hash file thật → stale + hash/thời điểm.
    const scadaA = report.sources.find((s) => s.id === 'scada-a');
    expect(scadaA?.status).toBe('stale');
    expect(scadaA?.hash).toBe('0'.repeat(64));
    expect(scadaA?.currentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(scadaA?.lastImportAt).toBe('2026-12-20T00:00:00.000Z');
  });

  it('XML hỏng trong plc/import lộ SML-W001, file khác vẫn đọc (service)', async () => {
    const dir = await tempProject();
    await writeFile(join(dir, 'plc', 'import', 'broken.xml'), '<Document><oops');
    const report = new ConsistencyService(dir).report();
    expect(report.loadDiagnostics.map((d) => d.code)).toContain('SML-W001');
    expect(report.generatedFrom.B.count).toBe(4);
  });

  it('cache fingerprint: file đổi → báo cáo đổi sau invalidate/fingerprint mới', async () => {
    const dir = await tempProject();
    const svc = new ConsistencyService(dir);
    const before = svc.report().summary.entities;
    await writeFile(
      join(dir, 'sources', 'scada-b.entities.yaml'),
      'schemaVersion: 1\nsource: scada-b\nentities:\n  - name: NEW_TAG\n    address: "%M31.0"\n    type: Bool\n',
    );
    // mtime/size đổi → fingerprint khác, không cần invalidate tay.
    expect(svc.report().rows.some((r) => r.key === 'new_tag')).toBe(true);
    expect(svc.report().summary.entities).toBeGreaterThanOrEqual(before);
  });

  it('CSV UTF-8 BOM, 1 hàng/finding; XLSX có sheet tóm tắt + sai khác', async () => {
    const dir = await tempProject();
    const report = new ConsistencyService(dir).report();
    const csv = consistencyToCsv(report);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines).toHaveLength(report.findings.length + 1);
    expect(lines[0]).toContain('code,severity,entity');
    expect(csv).toContain('CON-E004');

    const xlsx = await consistencyToXlsx(report);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx as never);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Tóm tắt', 'Sai khác']);
    expect(wb.getWorksheet('Sai khác')?.rowCount).toBe(report.findings.length + 1);
    expect(wb.getWorksheet('Tóm tắt')?.getCell('A1').value).toContain('Nhất quán');
  });

  it('Dashboard đếm CON + todo consistency-error', async () => {
    const dir = await tempProject();
    const dash = buildDashboardSummary({
      project: {
        id: 'motor-interlock',
        name: 'Motor',
        path: dir,
        kind: 'project',
        status: 'valid',
        diagnostics: [],
      } as never,
      dir,
      open: false,
    });
    expect(dash.counts.consistencyError).toBeGreaterThan(0);
    expect(dash.todos.some((t) => t.code === 'consistency-error')).toBe(true);
    const dataStage = dash.stages.find((s) => s.id === 'data');
    expect(dataStage?.counts['consistencyError']).toBe(dash.counts.consistencyError);
  });
});

describe('REST /api/v1/data/consistency', () => {
  it('viewData xem+xuất+audit; witness xem; trainee 403', async () => {
    const dir = await tempProject();
    const witness = generateRoleToken('witness');
    const trainee = generateRoleToken('trainee');
    const server = await createServer(dir, {
      config: { port: 0, host: '0.0.0.0' },
      silent: true,
      auth: { tokenHashes: { witness: witness.hash, trainee: trainee.hash } },
    });
    servers.push(server);

    const res = await server.fastify.inject({ method: 'GET', url: '/api/v1/data/consistency' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ summary: { errors: number }; sources: unknown[] }>();
    expect(body.summary.errors).toBeGreaterThan(0);
    expect(body.sources.length).toBe(2);

    const csv = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/data/consistency/export?format=csv',
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.charCodeAt(0)).toBe(0xfeff);
    expect(csv.body).toContain('CON-E004');

    const xlsx = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/data/consistency/export?format=xlsx',
    });
    expect(xlsx.statusCode).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');

    const bad = await server.fastify.inject({
      method: 'GET',
      url: '/api/v1/data/consistency/export?format=pdf',
    });
    expect(bad.statusCode).toBe(400);

    const audit = await server.fastify.inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    const actions = audit.json<{ items: Array<{ action: string }> }>().items.map((i) => i.action);
    expect(actions.filter((a) => a === 'consistency.exported')).toHaveLength(2);

    for (const [token, expected] of [
      [witness.token, 200],
      [trainee.token, 403],
    ] as const) {
      const headers = { authorization: `Bearer ${token}` };
      const view = await server.fastify.inject({
        method: 'GET', url: '/api/v1/data/consistency', headers, remoteAddress: '192.168.1.50',
      });
      expect(view.statusCode).toBe(expected);
      const exp = await server.fastify.inject({
        method: 'GET', url: '/api/v1/data/consistency/export?format=csv',
        headers, remoteAddress: '192.168.1.50',
      });
      expect(exp.statusCode).toBe(expected);
    }
  });
});
