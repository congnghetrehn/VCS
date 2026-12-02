// Test `vcs comms export|lock` — @vcs/cli (M4 §6.3, AMENDMENTS A14).
// Fixture: copy examples/hello-tags (12 tags) vào thư mục tạm + ghi
// comms/comms.yaml. Mapping kỳ vọng (autoMap): discrete BTN_START 0,
// SW_AUTO 1; coil LAMP_RUN 0, LAMP_AUTO 1, LAMP_HEARTBEAT 2, M_FLAG 3,
// M_ALARM 4, DB1_FLAG 5; input PT01 0; holding SCAN_CNT 0, M_CNT 1, DB1_VAL 2.
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { commsExportCommand, commsLockCommand } from './comms.js';

const EXAMPLES = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'examples',
  'hello-tags',
);

const COMMS_ONE = `modbusServers:
  - id: modbus1
    controller: PLC1
`;

const COMMS_TWO = `modbusServers:
  - id: modbus1
    controller: PLC1
  - id: modbus2
    controller: PLC1
    port: 1503
`;

function capture(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  const errSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  return {
    lines,
    restore: () => {
      logSpy.mockRestore();
      errSpy.mockRestore();
    },
  };
}

async function makeProject(commsYaml?: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-comms-'));
  await mkdir(join(dir, 'tags'), { recursive: true });
  await writeFile(join(dir, 'vcs.project.yaml'), await readFile(join(EXAMPLES, 'vcs.project.yaml')));
  await writeFile(join(dir, 'tags', 'tags.yaml'), await readFile(join(EXAMPLES, 'tags', 'tags.yaml')));
  if (commsYaml !== undefined) {
    await mkdir(join(dir, 'comms'), { recursive: true });
    await writeFile(join(dir, 'comms', 'comms.yaml'), commsYaml);
  }
  return dir;
}

describe('vcs comms export', () => {
  it('export 1 server → exit 0, CSV đúng nội dung', async () => {
    const dir = await makeProject(COMMS_ONE);
    try {
      const c = capture();
      try {
        expect(await commsExportCommand(dir)).toBe(0);
        expect(c.lines.join('\n')).toContain('OK: modbus1 →');
        expect(c.lines.join('\n')).toContain('(12 entries)');
      } finally {
        c.restore();
      }
      const csv = await readFile(join(dir, 'comms', 'modbus-modbus1.generated.csv'), 'utf8');
      const lines = csv.split('\n').filter((l) => l !== '');
      expect(lines).toHaveLength(13);
      expect(lines[0]).toBe(
        'table,address0,addressDisplay(addressBase),fc,tag,type,regs,access,unit,scaleRaw→Eng,controller',
      );
      expect(lines).toContain('discrete,0,0,2,BTN_START,Bool,1,read,,,PLC1');
      expect(lines).toContain('input,0,0,4,PT01,Int,1,read,bar,0-27648→0-10,PLC1');
      expect(lines).toContain('holding,0,0,3,SCAN_CNT,Int,1,read,,,PLC1');
      expect(lines).toContain('coil,3,3,1,M_FLAG,Bool,1,read/write,,,PLC1');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('export --json → JSON parse được, entries 12', async () => {
    const dir = await makeProject(COMMS_ONE);
    try {
      const c = capture();
      try {
        expect(await commsExportCommand(dir, { json: true })).toBe(0);
        const parsed = JSON.parse(c.lines.join('\n')) as { ok: boolean; results: Array<{ entries: number }> };
        expect(parsed.ok).toBe(true);
        expect(parsed.results[0]?.entries).toBe(12);
      } finally {
        c.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('export --out → ghi đúng file đích', async () => {
    const dir = await makeProject(COMMS_ONE);
    try {
      const out = join(dir, 'custom.csv');
      expect(await commsExportCommand(dir, { out })).toBe(0);
      expect(await readFile(out, 'utf8')).toContain('BTN_START');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('export --server không tồn tại → exit 2', async () => {
    const dir = await makeProject(COMMS_ONE);
    try {
      const c = capture();
      try {
        expect(await commsExportCommand(dir, { server: 'nope' })).toBe(2);
        expect(c.lines.join('\n')).toContain("'nope'");
      } finally {
        c.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('export --out với 2 server → exit 3', async () => {
    const dir = await makeProject(COMMS_TWO);
    try {
      expect(await commsExportCommand(dir, { out: join(dir, 'x.csv') })).toBe(3);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('export 2 server (không --out) → 2 file CSV', async () => {
    const dir = await makeProject(COMMS_TWO);
    try {
      expect(await commsExportCommand(dir)).toBe(0);
      expect(await readFile(join(dir, 'comms', 'modbus-modbus1.generated.csv'), 'utf8')).toContain('BTN_START');
      expect(await readFile(join(dir, 'comms', 'modbus-modbus2.generated.csv'), 'utf8')).toContain('BTN_START');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('thiếu comms.yaml → exit 2', async () => {
    const dir = await makeProject();
    try {
      const c = capture();
      try {
        expect(await commsExportCommand(dir)).toBe(2);
        expect(c.lines.join('\n')).toContain('không tìm thấy file comms');
      } finally {
        c.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('comms.yaml sai schema (port 65536) → exit 2', async () => {
    const dir = await makeProject(`modbusServers:
  - id: modbus1
    controller: PLC1
    port: 65536
`);
    try {
      expect(await commsExportCommand(dir)).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('map: chồng địa chỉ → exit 2, in COM-E011', async () => {
    const dir = await makeProject(`modbusServers:
  - id: modbus1
    controller: PLC1
    map:
      - { tag: SCAN_CNT, table: holding, address: 0 }
      - { tag: M_CNT, table: holding, address: 0 }
`);
    try {
      const c = capture();
      try {
        expect(await commsExportCommand(dir)).toBe(2);
        expect(c.lines.join('\n')).toContain('COM-E011');
      } finally {
        c.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('trùng id server → exit 2', async () => {
    const dir = await makeProject(`modbusServers:
  - id: modbus1
    controller: PLC1
  - id: modbus1
    controller: PLC1
    port: 1503
`);
    try {
      expect(await commsExportCommand(dir)).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('thiếu <dir> / thư mục không tồn tại → exit 3', async () => {
    expect(await commsExportCommand(undefined)).toBe(3);
    expect(await commsExportCommand(join(tmpdir(), 'vcs-comms-khong-ton-tai-xyz'))).toBe(3);
  });
});

describe('vcs comms lock', () => {
  it('lock → exit 0, file khóa đúng nội dung, chạy lại idempotent', async () => {
    const dir = await makeProject(COMMS_ONE);
    try {
      expect(await commsLockCommand(dir)).toBe(0);
      const lockPath = join(dir, 'comms', 'modbus-modbus1.lock.yaml');
      const first = await readFile(lockPath, 'utf8');
      expect(first).toContain('serverId: modbus1');
      expect(first).toContain('tag: BTN_START');
      expect(first).toContain('tag: M_CNT');
      expect(await commsLockCommand(dir)).toBe(0);
      expect(await readFile(lockPath, 'utf8')).toBe(first);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('lock giữ lỗ khi tag bị xóa khỏi tags.yaml', async () => {
    const dir = await makeProject(COMMS_ONE);
    try {
      expect(await commsLockCommand(dir)).toBe(0);
      const tagsPath = join(dir, 'tags', 'tags.yaml');
      const text = await readFile(tagsPath, 'utf8');
      const withoutMCnt = text.replace(
        `  - name: M_CNT
    type: Int
    area: M
    address: "%MW2"
    controller: PLC1
`,
        '',
      );
      expect(withoutMCnt).not.toContain('M_CNT');
      await writeFile(tagsPath, withoutMCnt);
      expect(await commsLockCommand(dir)).toBe(0);
      const lock = await readFile(join(dir, 'comms', 'modbus-modbus1.lock.yaml'), 'utf8');
      // M_CNT đã xóa nhưng assignment khóa vẫn còn → địa chỉ holding 1 giữ lỗ.
      expect(lock).toContain('tag: M_CNT');
      // Export (không dùng lock) thì M_CNT biến mất khỏi CSV.
      expect(await commsExportCommand(dir)).toBe(0);
      const csv = await readFile(join(dir, 'comms', 'modbus-modbus1.generated.csv'), 'utf8');
      expect(csv).not.toContain('M_CNT');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('lock --server không tồn tại → exit 2; thiếu comms.yaml → exit 2', async () => {
    const dir = await makeProject(COMMS_ONE);
    try {
      expect(await commsLockCommand(dir, { server: 'nope' })).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    const dir2 = await makeProject();
    try {
      expect(await commsLockCommand(dir2)).toBe(2);
    } finally {
      await rm(dir2, { recursive: true, force: true });
    }
  });
});
