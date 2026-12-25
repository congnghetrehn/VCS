// Test `vcs tia import` (M5 §9, P5.7).
// Gọi tiaImportCommand trực tiếp, capture console (theo mẫu import-io.test.ts).
// Project mẫu = bản sao examples/motor-interlock trong tmpdir (8 tag I/Q,
// controller PLC1) để report/commit không ghi vào cây repo.

import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { tiaImportCommand } from './tia-import.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const FIXTURE_DIR = join(ROOT, 'packages', 'vendor-siemens', 'src', 'simaticml', '__fixtures__');
const MOTOR_DIR = join(ROOT, 'examples', 'motor-interlock');
// 8 file fixture tổng hợp (giống import.test.ts): 4 tag bảng + 7 DB_Settings
// + 3 DB_Flags + 5 DB_Pump_Inst = 19 tag import; 1 W020 trong bảng
// (Count_SP %MW20 vs Speed_SP %MD20). udt-pump.xml bắt buộc: DB_Settings
// dùng UDT_Pump, thiếu UDT → U010 + bỏ cả DB.
const FIXTURE_XML = [
  'tags-basic.xml',
  'udt-pump.xml',
  'db-settings.xml',
  'db-flags.xml',
  'db-pump-inst.xml',
  'fb-pump.xml',
  'fc-add.xml',
  'ob-main.xml',
];

function capture(): { stdout: string[]; stderr: string[]; restore: () => void } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    stdout.push(args.map(String).join(' '));
  });
  const errSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    stderr.push(args.map(String).join(' '));
  });
  return {
    stdout,
    stderr,
    restore: () => {
      logSpy.mockRestore();
      errSpy.mockRestore();
    },
  };
}

async function runCaptured(
  opts?: Parameters<typeof tiaImportCommand>[0],
): Promise<{ code: number; out: string; err: string }> {
  const c = capture();
  try {
    const code = await tiaImportCommand(opts);
    return { code, out: c.stdout.join('\n'), err: c.stderr.join('\n') };
  } finally {
    c.restore();
  }
}

/** SHA-256 chuẩn hóa như exporter (strip BOM, CRLF→LF). */
function normalizedSha256(text: string): string {
  const stripped = text.startsWith('\uFEFF') ? text.slice(1) : text;
  return createHash('sha256').update(stripped.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

interface ProjectCopy {
  root: string;
  exportDir: string;
  cleanup: () => Promise<void>;
}

async function makeProject(): Promise<ProjectCopy> {
  const root = await mkdtemp(join(tmpdir(), 'vcs-tia-import-'));
  await cp(MOTOR_DIR, root, { recursive: true });
  const exportDir = join(root, 'export');
  await cp(FIXTURE_DIR, exportDir, { recursive: true });
  // Chỉ giữ 7 file fixture + manifest (xóa file fixture khác khỏi bản sao).
  for (const name of await readdir(exportDir)) {
    if (!FIXTURE_XML.includes(name)) await rm(join(exportDir, name));
  }
  const manifestFiles = [];
  for (const name of FIXTURE_XML) {
    const content = await readFile(join(exportDir, name), 'utf8');
    manifestFiles.push({ path: name, sha256: normalizedSha256(content) });
  }
  await writeFile(
    join(exportDir, 'manifest.json'),
    JSON.stringify(
      {
        exporterVersion: '1.4.0',
        tiaVersion: 'V21',
        exportedAtUtc: '2026-12-11T06:05:29Z',
        files: manifestFiles,
      },
      null,
      2,
    ),
    'utf8',
  );
  return { root, exportDir, cleanup: () => rm(root, { recursive: true, force: true }) };
}

async function readReportJson(root: string): Promise<Record<string, unknown>> {
  const names = (await readdir(join(root, 'reports'))).filter((n) => n.startsWith('tia-import-') && n.endsWith('.json'));
  expect(names).toHaveLength(1);
  return JSON.parse(await readFile(join(root, 'reports', names[0] as string), 'utf8')) as Record<string, unknown>;
}

describe('vcs tia import — tham số', () => {
  it('thiếu --from → exit 3', async () => {
    const { code, err } = await runCaptured({});
    expect(code).toBe(3);
    expect(err).toContain('thiếu --from');
  });

  it("--mode logic → exit 0, report co metrics logic (P5.8)", async () => {
    const p = await makeProject();
    try {
      const { code, out } = await runCaptured({ from: p.exportDir, mode: 'logic' });
      expect(code).toBe(0);
      expect(out).toContain('Logic: 3 block');
      const report = await readReportJson(p.root);
      const metrics = report['metrics'] as Record<string, number>;
      expect(metrics['logicBlocks']).toBe(3);
      expect(metrics['logicConverted']).toBe(3);
      expect(metrics['logicRate']).toBe(1);
    } finally {
      await p.cleanup();
    }
  });

  it('--mode sai → exit 3', async () => {
    const { code, err } = await runCaptured({ from: '.', mode: 'nope' });
    expect(code).toBe(3);
    expect(err).toContain('symbols|logic|all');
  });

  it('--on-unsupported sai → exit 3', async () => {
    const { code, err } = await runCaptured({ from: '.', onUnsupported: 'nope' });
    expect(code).toBe(3);
    expect(err).toContain('skip|stub|fail');
  });

  it('--from không tồn tại → exit 2', async () => {
    const { code, err } = await runCaptured({ from: join(tmpdir(), 'vcs-tia-khong-co-thu-muc-nay') });
    expect(code).toBe(2);
    expect(err).toContain('không đọc được thư mục');
  });

  it('--merge-io .xlsx → exit 3', async () => {
    const p = await makeProject();
    try {
      const { code, err } = await runCaptured({ from: p.exportDir, mergeIo: 'io-list.xlsx' });
      expect(code).toBe(3);
      expect(err).toContain('chỉ nhận CSV chuẩn hóa');
    } finally {
      await p.cleanup();
    }
  });
});

describe('vcs tia import — dry-run + commit', () => {
  it('dry-run: exit 0, 8 file / 8 block / 25 tag (8 cũ + 19 import − 2 trùng địa chỉ manual), 3 cảnh báo, report ghi ra', async () => {
    const p = await makeProject();
    try {
      const before = await readFile(join(p.root, 'tags', 'tags.yaml'), 'utf8');
      const { code, out } = await runCaptured({ from: p.exportDir });
      expect(code).toBe(0);
      // Btn_Start %I0.0 trùng START_PB, Lamp_Run %Q0.0 trùng RUN_CMD (manual
      // thắng, W020) + 1 W020 trong bảng = 3 cảnh báo; 19 − 2 = 17 tag mới.
      expect(out).toContain('Import: 8 file · 8 block · 25 tag');
      expect(out).toContain('3 cảnh báo');
      expect(out).toContain('Dry-run');
      const report = await readReportJson(p.root);
      const metrics = report['metrics'] as Record<string, number>;
      expect(metrics['files']).toBe(8);
      expect(metrics['blocks']).toBe(8);
      expect(metrics['tags']).toBe(25);
      expect(metrics['warnings']).toBe(3);
      expect(metrics['errors']).toBe(0);
      expect(report['organization']).toEqual([{ ob: 1, block: 'Main' }]);
      // Dry-run không chạm tags.yaml.
      expect(await readFile(join(p.root, 'tags', 'tags.yaml'), 'utf8')).toBe(before);
    } finally {
      await p.cleanup();
    }
  });

  it('--commit: exit 0, tags.yaml có tag import, plc/import đủ 8 XML, organization.yaml có OB1=Main', async () => {
    const p = await makeProject();
    try {
      const { code, out } = await runCaptured({ from: p.exportDir, commit: true });
      expect(code).toBe(0);
      expect(out).toContain('Đã commit');
      const tagsYaml = await readFile(join(p.root, 'tags', 'tags.yaml'), 'utf8');
      expect(tagsYaml).toContain('DB_Settings.Pump.Level');
      expect(tagsYaml).toContain('DB_Pump_Inst.Go');
      // Tag manual trùng địa chỉ vẫn giữ nguyên.
      expect(tagsYaml).toContain('START_PB');
      expect(await readdir(join(p.root, 'plc', 'import'))).toHaveLength(8);
      const org = await readFile(join(p.root, 'plc', 'organization.yaml'), 'utf8');
      expect(org).toContain('ob: 1');
      expect(org).toContain('block: Main');
      // XML copy verbatim (byte-identical với fixture).
      const copied = await readFile(join(p.root, 'plc', 'import', 'ob-main.xml'), 'utf8');
      expect(copied).toBe(await readFile(join(FIXTURE_DIR, 'ob-main.xml'), 'utf8'));
    } finally {
      await p.cleanup();
    }
  });

  it('--commit --mode all: exit 0, plc/generated co SCL cho 3 block logic', async () => {
    const p = await makeProject();
    try {
      const { code, out } = await runCaptured({ from: p.exportDir, mode: 'all', commit: true });
      expect(code).toBe(0);
      expect(out).toContain('Logic: 3 block');
      const genDir = join(p.root, 'plc', 'generated');
      const names = (await readdir(genDir)).sort();
      expect(names).toEqual(['FB_Pump.scl', 'FC_Add.scl', 'Main.scl']);
      const main = await readFile(join(genDir, 'Main.scl'), 'utf8');
      expect(main).toContain('Generated SCL (simple render)');
    } finally {
      await p.cleanup();
    }
  });

  it('--merge-io CSV: tag I/O list thắng khi trùng địa chỉ, exit 0', async () => {
    const p = await makeProject();
    try {
      const csvPath = join(p.root, 'io-list.csv');
      await writeFile(
        csvPath,
        'tag,address,kind,type,controller,description,engMin,engMax,equipment,originRow\n' +
          'Btn_Start,%I0.0,DI,Bool,PLC1,nut tu IO list,,,,\n',
        'utf8',
      );
      const { code } = await runCaptured({ from: p.exportDir, mergeIo: csvPath, commit: true });
      expect(code).toBe(0);
      const tagsYaml = await readFile(join(p.root, 'tags', 'tags.yaml'), 'utf8');
      expect(tagsYaml).toContain('nut tu IO list');
    } finally {
      await p.cleanup();
    }
  });

  it('--merge-io CSV dòng sai schema → exit 2, nêu số dòng', async () => {
    const p = await makeProject();
    try {
      const csvPath = join(p.root, 'io-list-bad.csv');
      await writeFile(
        csvPath,
        'tag,address,kind,type,controller,description,engMin,engMax,equipment,originRow\n' +
          'OK_Tag,%I9.0,DI,Bool,PLC1,,,,,\n' +
          'Bad Tag,%I9.1,DI,Bool,PLC1,,,,,\n',
        'utf8',
      );
      const { code, err } = await runCaptured({ from: p.exportDir, mergeIo: csvPath });
      expect(code).toBe(2);
      expect(err).toContain('dòng 3');
    } finally {
      await p.cleanup();
    }
  });


  it('OQ-468: bố cục lồng plc/PLC_1/{blocks,types,tags}/ + manifest → import như thư mục phẳng', async () => {
    const p = await makeProject();
    try {
      const nested: Record<string, string> = {
        'tags-basic.xml': 'plc/PLC_1/tags/tags-basic.xml',
        'udt-pump.xml': 'plc/PLC_1/types/udt-pump.xml',
      };
      const manifestFiles = [];
      for (const name of FIXTURE_XML) {
        const rel = nested[name] ?? `plc/PLC_1/blocks/${name}`;
        await mkdir(join(p.exportDir, ...rel.split('/').slice(0, -1)), { recursive: true });
        await rename(join(p.exportDir, name), join(p.exportDir, ...rel.split('/')));
        const content = await readFile(join(p.exportDir, ...rel.split('/')), 'utf8');
        manifestFiles.push({ path: rel, sha256: normalizedSha256(content) });
      }
      await writeFile(
        join(p.exportDir, 'manifest.json'),
        JSON.stringify({ exporterVersion: '1.4.0', tiaVersion: 'V21', exportedAtUtc: '2026-12-15T00:00:00Z', files: manifestFiles }),
        'utf8',
      );
      const { code, out } = await runCaptured({ from: p.exportDir });
      expect(code).toBe(0);
      expect(out).toContain('Import: 8 file · 8 block · 25 tag');
    } finally {
      await p.cleanup();
    }
  });

  it('OQ-468: manifest liệt kê đường dẫn ngoài thư mục export → exit 2', async () => {
    const p = await makeProject();
    try {
      await writeFile(
        join(p.exportDir, 'manifest.json'),
        JSON.stringify({ files: [{ path: '../tags/tags.yaml.xml', sha256: '0'.repeat(64) }] }),
        'utf8',
      );
      const { code, err } = await runCaptured({ from: p.exportDir });
      expect(code).toBe(2);
      expect(err).toContain('ngoài thư mục export');
    } finally {
      await p.cleanup();
    }
  });

  it('manifest hash sai → exit 2', async () => {
    const p = await makeProject();
    try {
      const manifestPath = join(p.exportDir, 'manifest.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
        files: { path: string; sha256: string }[];
      };
      const first = manifest.files[0] as { path: string; sha256: string };
      first.sha256 = '0'.repeat(64);
      await writeFile(manifestPath, JSON.stringify(manifest), 'utf8');
      const { code, err } = await runCaptured({ from: p.exportDir });
      expect(code).toBe(2);
      expect(err).toContain('hash');
    } finally {
      await p.cleanup();
    }
  });
});
