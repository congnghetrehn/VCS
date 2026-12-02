// Test tích hợp ví dụ SCADA (P4.9, M4 §15, Phụ lục C).
// Chứng minh nội dung examples/scada/* đúng code thật:
// - 3 comms.yaml parse được bằng parseCommsFile thật;
// - export Modbus bằng lệnh CLI thật → byte-identical với CSV đã commit;
// - export OPC UA bằng server thật + REST → byte-identical với CSV đã commit;
// - tags.csv: mọi tag tồn tại trong tags.yaml, địa chỉ Modbus + nodeId
//   OPC UA khớp CSV đã xuất bằng code thật;
// - README + docs chính chứa các sự kiện đã kiểm;
// - schemaVersion: 1 được chấp nhận (bỏ qua) — OQ-419.
// Cổng mạng: server thật dùng port 0 (OS cấp); export CLI không mở cổng.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCommsFile, type CommsFile } from '@vcs/comms';
import { createServer, type RunningServer } from '@vcs/server';
import { commsExportCommand } from '../../apps/cli/src/commands/comms.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCADA = join(ROOT, 'examples', 'scada');
const MOTOR = join(ROOT, 'examples', 'motor-interlock');

const servers: RunningServer[] = [];
const tmpDirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of tmpDirs.splice(0)) await rm(d, { recursive: true, force: true });
});

/** Tách một dòng CSV (hỗ trợ "..." với "" thoát). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCsv(text: string): Array<Record<string, string>> {
  const lines = text.split('\n').filter((l) => l !== '');
  const header = parseCsvLine(lines[0] as string);
  return lines.slice(1).map((l) => {
    const cells = parseCsvLine(l);
    return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])) as Record<string, string>;
  });
}

async function makeMotorCopy(commsExample: 'uaexpert' | 'modbus' | 'tag-table'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'p49-scada-'));
  tmpDirs.push(dir);
  await cp(MOTOR, dir, { recursive: true });
  await mkdir(join(dir, 'comms'), { recursive: true });
  await cp(join(SCADA, commsExample, 'comms.yaml'), join(dir, 'comms', 'comms.yaml'));
  return dir;
}

function silenceConsole(): () => void {
  const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return () => {
    logSpy.mockRestore();
    errSpy.mockRestore();
  };
}

/** Parse comms.yaml ví dụ; fail test ngay nếu có diagnostic (COM-E001…). */
function parseExample(text: string, source: string): CommsFile {
  const parsed = parseCommsFile(text, source);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) throw new Error(`parse ${source} thất bại: ${JSON.stringify(parsed.diagnostics)}`);
  return parsed.file;
}

describe('examples/scada — comms.yaml parse được', () => {
  it('uaexpert: 1 server OPC UA (opcua-motor, 4840, s7-1500, ns 3, None/anonymous)', async () => {
    const text = await readFile(join(SCADA, 'uaexpert', 'comms.yaml'), 'utf8');
    const file = parseExample(text, 'examples/scada/uaexpert/comms.yaml');
    expect(file.opcuaServers).toHaveLength(1);
    expect(file.modbusServers).toHaveLength(0);
    const s = file.opcuaServers[0];
    expect(s).toMatchObject({
      id: 'opcua-motor',
      controller: 'PLC1',
      port: 4840,
      nodeIdScheme: 's7-1500',
      namespaceIndex: 3,
    });
    expect(s?.security?.policies).toEqual(['None']);
    expect(s?.security?.allowAnonymous).toBe(true);
  });

  it('modbus: 1 server Modbus (modbus-motor, 1502, unit 1, ABCD, map FAULT_LAMP coil 10)', async () => {
    const text = await readFile(join(SCADA, 'modbus', 'comms.yaml'), 'utf8');
    const file = parseExample(text, 'examples/scada/modbus/comms.yaml');
    expect(file.modbusServers).toHaveLength(1);
    expect(file.opcuaServers).toHaveLength(0);
    const s = file.modbusServers[0];
    expect(s).toMatchObject({
      id: 'modbus-motor',
      controller: 'PLC1',
      port: 1502,
      byteOrder: 'ABCD',
      addressBase: 0,
    });
    expect(s?.unitIds).toEqual([1]);
    expect(s?.map).toContainEqual({ tag: 'FAULT_LAMP', table: 'coil', address: 10 });
  });

  it('tag-table: hợp của cả hai server, id khớp hai ví dụ kia', async () => {
    const text = await readFile(join(SCADA, 'tag-table', 'comms.yaml'), 'utf8');
    const file = parseExample(text, 'examples/scada/tag-table/comms.yaml');
    expect(file.opcuaServers.map((s) => s.id)).toEqual(['opcua-motor']);
    expect(file.modbusServers.map((s) => s.id)).toEqual(['modbus-motor']);
    expect(file.opcuaServers[0]?.port).toBe(4840);
    expect(file.modbusServers[0]?.port).toBe(1502);
  });

  it('schemaVersion: 1 được chấp nhận (bỏ qua, không lỗi) — OQ-419', async () => {
    const text = await readFile(join(SCADA, 'uaexpert', 'comms.yaml'), 'utf8');
    const withVersion = `schemaVersion: 1\n${text}`;
    const file = parseExample(withVersion, 'comms.yaml');
    expect(file.opcuaServers).toHaveLength(1);
    // Parser không giữ trường lạ ở cấp cao nhất.
    expect('schemaVersion' in file).toBe(false);
  });
});

describe('examples/scada — CSV đã commit khớp code thật', () => {
  it('Modbus export bằng CLI thật → byte-identical với CSV đã commit (modbus + tag-table)', async () => {
    const committedModbus = await readFile(join(SCADA, 'modbus', 'modbus-motor-interlock.generated.csv'), 'utf8');
    const committedTable = await readFile(
      join(SCADA, 'tag-table', 'modbus-motor-interlock.generated.csv'),
      'utf8',
    );
    expect(committedTable).toBe(committedModbus);
    for (const example of ['modbus', 'tag-table'] as const) {
      const dir = await makeMotorCopy(example);
      const restore = silenceConsole();
      try {
        expect(await commsExportCommand(dir, { server: 'modbus-motor' })).toBe(0);
      } finally {
        restore();
      }
      const fresh = await readFile(join(dir, 'comms', 'modbus-modbus-motor.generated.csv'), 'utf8');
      expect(fresh).toBe(committedModbus);
    }
    // Quy tắc autoMap sau max đã dùng (ghi đè coil 10 → RUN_CMD coil 11, không phải 0).
    const rows = parseCsv(committedModbus);
    expect(rows).toHaveLength(8);
    expect(rows.find((r) => r.tag === 'FAULT_LAMP')).toMatchObject({ table: 'coil', address0: '10' });
    expect(rows.find((r) => r.tag === 'RUN_CMD')).toMatchObject({ table: 'coil', address0: '11' });
    expect(rows.find((r) => r.tag === 'START_PB')).toMatchObject({ table: 'discrete', address0: '0' });
  });

  it('OPC UA export bằng server thật + REST → byte-identical với CSV đã commit', async () => {
    const committed = await readFile(join(SCADA, 'uaexpert', 'opcua-motor-interlock.generated.csv'), 'utf8');
    const dir = await makeMotorCopy('tag-table');
    // Cổng do OS cấp (port 0) để test không phụ thuộc cổng cố định;
    // nội dung CSV không phụ thuộc cổng.
    const commsPath = join(dir, 'comms', 'comms.yaml');
    const text = await readFile(commsPath, 'utf8');
    await writeFile(commsPath, text.replace('port: 4840', 'port: 0').replace('port: 1502', 'port: 0'), 'utf8');
    const server = await createServer(dir, { config: { port: 0 }, silent: true });
    servers.push(server);
    await server.start();
    const res = await fetch(`${server.url}api/comms/export/opcua-motor.csv`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(committed);
    const rows = parseCsv(committed);
    expect(rows).toHaveLength(8);
    expect(rows.find((r) => r.tag === 'START_PB')).toMatchObject({
      nodeId: 'ns=3;s="START_PB"',
      browsePath: 'PLC1/Inputs/START_PB',
      access: 'readwrite',
    });
    expect(rows.find((r) => r.tag === 'RUN_CMD')).toMatchObject({ access: 'read' });
    // REST Modbus export trên cùng server cũng khớp CSV đã commit.
    const mRes = await fetch(`${server.url}api/comms/export/modbus-motor.csv`);
    expect(mRes.status).toBe(200);
    const committedModbus = await readFile(join(SCADA, 'modbus', 'modbus-motor-interlock.generated.csv'), 'utf8');
    expect(await mRes.text()).toBe(committedModbus);
  }, 60_000);
});

describe('examples/scada — tags.csv và tài liệu', () => {
  it('tags.csv: mọi tag tồn tại trong tags.yaml; địa chỉ Modbus + nodeId OPC UA khớp CSV đã xuất', async () => {
    const tagsYaml = await readFile(join(MOTOR, 'tags', 'tags.yaml'), 'utf8');
    const tagNames = new Set([...tagsYaml.matchAll(/^  - name: (\S+)$/gm)].map((m) => m[1] as string));
    expect(tagNames.size).toBe(8);
    const table = parseCsv(await readFile(join(SCADA, 'tag-table', 'tags.csv'), 'utf8'));
    expect(table).toHaveLength(8);
    const modbus = parseCsv(
      await readFile(join(SCADA, 'modbus', 'modbus-motor-interlock.generated.csv'), 'utf8'),
    );
    const opcua = parseCsv(
      await readFile(join(SCADA, 'uaexpert', 'opcua-motor-interlock.generated.csv'), 'utf8'),
    );
    for (const row of table) {
      expect(tagNames.has(row.tag as string)).toBe(true);
      const m = modbus.find((r) => r.tag === row.tag);
      expect(m).toBeDefined();
      expect(row.modbus_table).toBe(m?.table);
      expect(row.modbus_address0).toBe(m?.address0);
      expect(row.modbus_fc).toBe(m?.fc);
      const u = opcua.find((r) => r.tag === row.tag);
      expect(u).toBeDefined();
      expect(row.opcua_nodeId).toBe(u?.nodeId);
      expect(row.opcua_browsePath).toBe(u?.browsePath);
      expect(row.access).toBe(u?.access);
    }
  });

  it('README + docs chính chứa các sự kiện đã kiểm', async () => {
    const uaReadme = await readFile(join(SCADA, 'uaexpert', 'README.md'), 'utf8');
    expect(uaReadme).toContain('opc.tcp://127.0.0.1:4840');
    expect(uaReadme).toContain('BadNotWritable');
    expect(uaReadme).toContain('ns=3');
    const mbReadme = await readFile(join(SCADA, 'modbus', 'README.md'), 'utf8');
    expect(mbReadme).toContain('1502');
    expect(mbReadme).toContain('coil 11');
    expect(mbReadme).toContain('exception 3');
    const ttReadme = await readFile(join(SCADA, 'tag-table', 'README.md'), 'utf8');
    expect(ttReadme).toContain('tags.csv');
    expect(ttReadme).toContain('coil 11');
    const doc = await readFile(join(ROOT, 'docs', 'scada-integration.md'), 'utf8');
    expect(doc).toContain('opc.tcp://127.0.0.1:4840');
    expect(doc).toContain('BadNotWritable');
    expect(doc).toContain('timeScale');
    expect(doc).toContain('COM-E001');
  });
});
