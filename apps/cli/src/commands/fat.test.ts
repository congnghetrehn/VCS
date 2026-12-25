// Test CLI vcs fat (P6.3.7): exit 0/2/3 thật trên bản sao crusher.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fatProcedureImportCommand,
  fatSessionDeltaCommand,
  fatSessionGateCommand,
  fatSessionSignCommand,
  fatProcedureValidateCommand,
  fatPunchListCommand,
  fatSessionListCommand,
  parseMappingArg,
} from './fat.js';

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-cli-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  rmSync(join(dir, '.vcs'), { recursive: true, force: true });
  mkdirSync(join(dir, 'fat', 'procedures'), { recursive: true });
  writeFileSync(
    join(dir, 'tests', 'requirements.yaml'),
    'requirements:\n  - id: FAT-1.1\n    title: Phần cứng\n',
    'utf8',
  );
  writeFileSync(
    join(dir, 'fat', 'procedures', 'FAT-CLI.yaml'),
    [
      'kind: fat',
      'id: FAT-CLI',
      'version: 1',
      'title: FAT CLI (fixture tổng hợp)',
      'sections:',
      '  - id: "1"',
      '    title: Phần cứng',
      '    steps:',
      '      - id: "1.1"',
      '        kind: manual',
      '        title: Kiểm tra CPU',
      '        requirement: [FAT-1.1]',
      '',
    ].join('\n'),
    'utf8',
  );
  return dir;
}

describe('vcs fat CLI', () => {
  it('parseMappingArg đúng/sai', () => {
    expect(parseMappingArg('stepId=Mục,title=Hạng mục')).toEqual({
      columns: { stepId: 'Mục', title: 'Hạng mục' },
    });
    expect(parseMappingArg('title=X')).toBeUndefined();
    expect(parseMappingArg(undefined)).toBeUndefined();
  });

  it('validate 0 đạt, 2 treo, 3 tham số; session/punch list 0', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = setup();
    expect(await fatProcedureValidateCommand(dir, undefined)).toBe(0);
    expect(await fatProcedureValidateCommand(dir, 'FAT-CLI')).toBe(0);
    expect(await fatProcedureValidateCommand(undefined, undefined)).toBe(3);
    writeFileSync(
      join(dir, 'fat', 'procedures', 'FAT-CLI.yaml'),
      'kind: fat\nid: FAT-CLI\nversion: 1\ntitle: X\nsections:\n  - id: "1"\n    title: S\n    steps:\n      - { id: "1.1", kind: auto, title: A, test: NOPE }\n',
      'utf8',
    );
    expect(await fatProcedureValidateCommand(dir, 'FAT-CLI')).toBe(2);
    expect(await fatSessionListCommand(dir)).toBe(0);
    expect(await fatPunchListCommand(dir)).toBe(0);
    expect(await fatPunchListCommand(undefined)).toBe(3);
  });

  it('import Excel 0 + validate lại đạt; mapping thiếu 3', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = setup();
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('FAT');
    sheet.addRow(['Mục', 'Hạng mục']);
    sheet.addRow(['2.1', 'Kiểm tra tủ điện']);
    const file = join(dir, 'fat-import.xlsx');
    writeFileSync(file, Buffer.from(await wb.xlsx.writeBuffer()));
    expect(
      await fatProcedureImportCommand(dir, file, {
        id: 'FAT-IMPORT-CLI',
        title: 'FAT import CLI',
        mapping: 'stepId=Mục,title=Hạng mục',
      }),
    ).toBe(0);
    expect(await fatProcedureValidateCommand(dir, 'FAT-IMPORT-CLI')).toBe(0);
    expect(await fatProcedureImportCommand(dir, file, { id: 'X' })).toBe(3);
    expect(
      await fatProcedureImportCommand(dir, file, {
        id: 'FAT-KIND', title: 'Kind sai', kind: 'bogus',
        mapping: 'stepId=Mục,title=Hạng mục',
      }),
    ).toBe(3);
  });
  it('session gate/sign/delta exit 0/2/3 trên phiên completed thật', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = setup();
    // Dựng phiên completed qua FatService thật (cùng đường CLI dùng).
    const { FatService, FileService, RunStoreService, SourceService, VerifyService } =
      await import('@vcs/server');
    const { ArtifactStore, StoreRepo, openStore } = await import('@vcs/store');
    const store = openStore(dir);
    const repo = new StoreRepo(store.driver);
    const artifacts = new ArtifactStore(store, repo);
    const verify = new VerifyService(dir);
    const runStore = new RunStoreService(dir, repo, artifacts, verify);
    const fat = new FatService(dir, {
      repo, artifacts, files: new FileService(dir),
      baseline: runStore.baseline, verify, sources: new SourceService(dir),
    });
    const ENG = { actor: 'eng', role: 'engineer' as const };
    const hash = runStore.baseline.scan().definitionHash;
    repo.insertRun({
      id: 'run-gate-cli', kind: 'test', started: '2026-12-21T09:00:00.000Z',
      status: 'running', actor: 'eng', role: 'engineer', source: 'live',
      selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
    });
    repo.closeRun('run-gate-cli', {
      ended: '2026-12-21T09:01:00.000Z', status: 'done', gateVerdict: 'pass',
      projectHash: 'ph',
      summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    });
    const baseline = await runStore.baseline.create({ label: 'B-CLI-1' }, ENG);
    const session = await fat.createSession(
      { procedureId: 'FAT-CLI', baselineId: baseline.id }, ENG,
    );
    await fat.transitionSession(session.id, 'running', ENG);
    // Gate complete chưa đạt (chưa kết quả) → 2; tham số sai → 3.
    expect(await fatSessionGateCommand(dir, session.id, { target: 'complete' })).toBe(2);
    expect(await fatSessionGateCommand(dir, session.id, { target: 'bogus' })).toBe(3);
    expect(await fatSessionGateCommand(undefined, session.id)).toBe(3);
    await fat.writeResult(session.id, { stepId: '1.1', status: 'pass' }, ENG);
    await fat.completeSession(session.id, ENG);
    store.close();
    expect(await fatSessionGateCommand(dir, session.id, { target: 'sign' })).toBe(0);
    expect(await fatSessionSignCommand(dir, session.id, { name: 'Tiến' })).toBe(3);
    expect(
      await fatSessionSignCommand(dir, session.id, { name: 'Tiến', role: 'engineer' }),
    ).toBe(0);
    expect(
      await fatSessionSignCommand(dir, session.id, { name: 'Lan', role: 'witness' }),
    ).toBe(0);
    expect(await fatSessionDeltaCommand(dir, session.id, { steps: '1.1' })).toBe(0);
    expect(await fatSessionDeltaCommand(dir, 'khong-co', {})).toBe(2);
    expect(await fatSessionDeltaCommand(undefined, session.id)).toBe(3);
  });
});
