// Test SourceService (P6.1.2 commit 3): sổ/stale/file mất, preview/commit
// motor+scada+io, hash đổi SRC-E002, giao dịch tiêm lỗi khôi phục,
// profile header không khớp SRC-E004, legacy một bấm.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SourceService, SourceServiceError } from './source-service.js';

const MOTOR_CSV = [
  'Equipment ID,Model,Description,Rated Power (kW),Rated Current (A)',
  'M01,motor_dol,Main motor,55,102',
  'M02,motor_dol,Second motor,30,57',
  '',
].join('\n');

const SCADA_CSV = [
  'Tag Name,Address,Data Type,Eng Min,Eng Max,Unit,Description',
  'RUN_CMD,%Q0.0,Bool,,,,Run command',
  'LT01_PV,%IW64,Real,0,100,%,Level',
  '',
].join('\n');

async function makeProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-sources-'));
  mkdirSync(join(dir, 'tags'), { recursive: true });
  mkdirSync(join(dir, 'plant'), { recursive: true });
  writeFileSync(join(dir, 'vcs.project.yaml'), [
    'schemaVersion: 1',
    'name: Sources Test',
    'language: vi',
    'seed: 1',
    'simulation: { stepMs: 100, plcScanMs: 100 }',
    'controllers:',
    '  - id: PLC1',
    '    mode: builtin',
    '    vendor: siemens',
    '',
  ].join('\n'));
  writeFileSync(join(dir, 'tags', 'tags.yaml'), [
    'tags:',
    '  - name: RUN_CMD',
    '    type: Bool',
    '    area: Q',
    '    address: "%Q0.0"',
    '    controller: PLC1',
    '    signal: { kind: DO }',
    '',
  ].join('\n'));
  writeFileSync(join(dir, 'plant', 'equipment.yaml'), [
    '- id: M01',
    '  model: motor_dol',
    '  controller: PLC1',
    '  params: { ratedPowerKw: 60 }',
    '  signals: { runCmd: RUN_CMD }',
    '',
  ].join('\n'));
  return dir;
}

describe('SourceService sổ nguồn', () => {
  it('add chép file sources/files/<id>-<hash8> + sổ new; list tính trạng thái', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const view = svc.add({ kind: 'motor-list', name: 'Motors', filename: 'motors.csv', bytes: Buffer.from(MOTOR_CSV) });
    expect(view.id).toBe('motors');
    expect(view.path).toMatch(/^sources\/files\/motors-[0-9a-f]{8}\.csv$/);
    expect(view.computedStatus).toBe('new');
    expect(existsSync(join(dir, ...view.path.split('/')))).toBe(true);
    expect(svc.list().sources).toHaveLength(1);
  });

  it('add sai đuôi → SRC-E006; quá 50MB → SRC-E005', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    expect(() => svc.add({ kind: 'motor-list', name: 'x', filename: 'x.xml', bytes: Buffer.from('a') }))
      .toThrow(/SRC-E006/);
    expect(() => svc.add({
      kind: 'motor-list', name: 'x', filename: 'x.csv',
      bytes: Buffer.alloc(50 * 1024 * 1024 + 1),
    })).toThrow(/SRC-E005/);
  });

  it('preview motor: diff + giữ sửa tay; commit ghi equipment+profile+sổ imported', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const view = svc.add({ kind: 'motor-list', name: 'Motors', filename: 'motors.csv', bytes: Buffer.from(MOTOR_CSV) });
    const preview = await svc.preview(view.id);
    expect(preview.blocked).toBe(false);
    expect(preview.summary['keptManual']).toBe(1);
    expect(preview.diagnostics.some((d) => d.code === 'SRC-W001')).toBe(true);
    expect(preview.files[0]?.diff).toContain('M02');
    // Preview không ghi gì.
    expect(readFileSync(join(dir, 'plant', 'equipment.yaml'), 'utf8')).not.toContain('M02');
    const committed = await svc.commit(view.id, { actor: 'engineer', expectedHash: preview.hash });
    expect(committed.reimport).toBe(false);
    expect(committed.profileSaved).toBe(true);
    const equipment = readFileSync(join(dir, 'plant', 'equipment.yaml'), 'utf8');
    expect(equipment).toContain('M02');
    expect(equipment).toContain('ratedPowerKw: 60'); // sửa tay giữ
    expect(existsSync(join(dir, 'sources', 'profiles', 'motors.yaml'))).toBe(true);
    expect(svc.list().sources[0]?.computedStatus).toBe('imported');
  });

  it('file đổi 1 byte sau import → stale SRC-W004; file mất → error SRC-E001, mục còn', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const view = svc.add({ kind: 'motor-list', name: 'Motors', filename: 'motors.csv', bytes: Buffer.from(MOTOR_CSV) });
    await svc.commit(view.id, { actor: 'engineer' });
    const abs = join(dir, ...view.path.split('/'));
    writeFileSync(abs, `${readFileSync(abs, 'utf8')} `);
    let listed = svc.list().sources[0];
    expect(listed?.computedStatus).toBe('stale');
    expect(listed?.diagnostics[0]?.code).toBe('SRC-W004');
    rmSync(abs);
    listed = svc.list().sources[0];
    expect(listed?.computedStatus).toBe('error');
    expect(listed?.diagnostics[0]?.code).toBe('SRC-E001');
    expect(svc.list().sources).toHaveLength(1); // không tự xóa mục
  });

  it('hash đổi giữa preview/commit → SRC-E002, không ghi', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const view = svc.add({ kind: 'motor-list', name: 'Motors', filename: 'motors.csv', bytes: Buffer.from(MOTOR_CSV) });
    const preview = await svc.preview(view.id);
    const abs = join(dir, ...view.path.split('/'));
    writeFileSync(abs, MOTOR_CSV.replace('55', '56'));
    await expect(svc.commit(view.id, { actor: 'engineer', expectedHash: preview.hash }))
      .rejects.toThrow(/SRC-E002/);
    expect(readFileSync(join(dir, 'plant', 'equipment.yaml'), 'utf8')).not.toContain('M02');
  });

  it('header đổi so với profile đã lưu → preview blocked SRC-E004 + gợi ý mapping', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const view = svc.add({ kind: 'motor-list', name: 'Motors', filename: 'motors.csv', bytes: Buffer.from(MOTOR_CSV) });
    await svc.commit(view.id, { actor: 'engineer' });
    const abs = join(dir, ...view.path.split('/'));
    writeFileSync(abs, MOTOR_CSV.replace('Rated Power (kW)', 'Power kW'));
    const preview = await svc.preview(view.id);
    expect(preview.profileStatus).toBe('mismatch');
    expect(preview.blocked).toBe(true);
    expect(preview.diagnostics.some((d) => d.code === 'SRC-E004')).toBe(true);
    // Mapping lại tường minh → hết chặn.
    const remapped = await svc.preview(view.id, {
      mapping: { id: 'Equipment ID', model: 'Model', ratedPowerKw: 'Power kW', ratedCurrentA: 'Rated Current (A)' },
    });
    expect(remapped.blocked).toBe(false);
    expect(remapped.profileStatus).toBe('provided');
  });

  it('giao dịch tiêm lỗi giữa chừng → khôi phục toàn bộ byte gốc', async () => {
    const dir = await makeProject();
    const before = readFileSync(join(dir, 'plant', 'equipment.yaml'), 'utf8');
    let step = 0;
    const svc = new SourceService(dir, {
      transactionHook: () => {
        step += 1;
        if (step === 3) throw new Error('tiêm lỗi ghi');
      },
    });
    // add = 2 bước ghi (file + sổ); commit bước 3 = file đích đầu tiên... 
    // đặt lại đếm để lỗi rơi vào commit sau khi đã ghi 1 file.
    const view = svc.add({ kind: 'scada-tags', name: 'SCADA', filename: 'scada.csv', bytes: Buffer.from(SCADA_CSV) });
    step = 0;
    const failing = new SourceService(dir, {
      transactionHook: (s) => {
        if (s === 2) throw new Error('tiêm lỗi ghi');
      },
    });
    await expect(failing.commit(view.id, { actor: 'engineer' })).rejects.toBeInstanceOf(SourceServiceError);
    // entities.yaml (bước 1) đã khôi phục = không tồn tại; sổ chưa imported.
    expect(existsSync(join(dir, 'sources', 'scada.entities.yaml'))).toBe(false);
    expect(svc.list().sources[0]?.computedStatus).toBe('new');
    expect(readFileSync(join(dir, 'plant', 'equipment.yaml'), 'utf8')).toBe(before);
  });

  it('scada commit ghi entities.yaml, KHÔNG ghi tags.yaml, SRC-W002', async () => {
    const dir = await makeProject();
    const tagsBefore = readFileSync(join(dir, 'tags', 'tags.yaml'), 'utf8');
    const svc = new SourceService(dir);
    const view = svc.add({ kind: 'scada-tags', name: 'SCADA', filename: 'scada.csv', bytes: Buffer.from(SCADA_CSV) });
    const preview = await svc.preview(view.id);
    expect(preview.diagnostics.some((d) => d.code === 'SRC-W002')).toBe(true);
    await svc.commit(view.id, { actor: 'engineer', expectedHash: preview.hash });
    const entities = readFileSync(join(dir, 'sources', 'scada.entities.yaml'), 'utf8');
    expect(entities).toContain('LT01_PV');
    expect(readFileSync(join(dir, 'tags', 'tags.yaml'), 'utf8')).toBe(tagsBefore);
    // Re-import không đổi → entities byte-identical.
    await svc.commit(view.id, { actor: 'engineer' });
    expect(readFileSync(join(dir, 'sources', 'scada.entities.yaml'), 'utf8')).toBe(entities);
  });

  it('remove chỉ xóa mục sổ, dữ liệu import + file nguồn giữ nguyên', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const view = svc.add({ kind: 'scada-tags', name: 'SCADA', filename: 'scada.csv', bytes: Buffer.from(SCADA_CSV) });
    await svc.commit(view.id, { actor: 'engineer' });
    svc.remove(view.id);
    expect(svc.list().sources).toEqual([]);
    expect(existsSync(join(dir, 'sources', 'scada.entities.yaml'))).toBe(true);
    expect(existsSync(join(dir, ...view.path.split('/')))).toBe(true);
  });

  it('legacy: gợi ý từ io/import-profile.yaml + đăng ký một bấm không bịa lastImportAt', async () => {
    const dir = await makeProject();
    mkdirSync(join(dir, 'io'), { recursive: true });
    writeFileSync(join(dir, 'io', 'import-profile.yaml'), [
      'name: legacy-io',
      'file: io-list.csv',
      'mapping: { tag: Tag, address: Address }',
      'headers: [Tag, Address]',
      '',
    ].join('\n'));
    writeFileSync(join(dir, 'io', 'io-list.csv'), 'Tag,Address\nRUN_CMD,%Q0.0\n');
    const svc = new SourceService(dir);
    const listed = svc.list();
    expect(listed.suggestions).toHaveLength(1);
    expect(listed.suggestions[0]?.diagnostic.code).toBe('SRC-W003');
    const view = svc.registerLegacy('io-list');
    expect(view.computedStatus).toBe('new');
    expect(view.lastImportAt).toBeUndefined();
    expect(view.profile).toBe(`sources/profiles/${view.id}.yaml`);
    expect(existsSync(join(dir, 'sources', 'profiles', `${view.id}.yaml`))).toBe(true);
    expect(svc.list().suggestions).toEqual([]);
  });

  it('sổ path traversal → SRC-E003, không đọc/import file ngoài dự án (gate P6.1.2)', async () => {
    const dir = await makeProject();
    const outside = join(dir, '..', `outside-${String(Date.now())}.csv`);
    writeFileSync(outside, MOTOR_CSV);
    mkdirSync(join(dir, 'sources'), { recursive: true });
    writeFileSync(join(dir, 'sources', 'sources.yaml'), [
      'schemaVersion: 1',
      'sources:',
      '  - id: evil',
      '    kind: motor-list',
      '    name: evil',
      `    path: ../${outside.split('/').pop() as string}`,
      '    status: new',
      '    targets: []',
      '',
    ].join('\n'));
    const svc = new SourceService(dir);
    const listed = svc.list();
    expect(listed.sources).toEqual([]);
    expect(listed.diagnostics.some((d) => d.code === 'SRC-E003')).toBe(true);
    await expect(svc.preview('evil')).rejects.toThrow(/SRC-E003/);
    expect(readFileSync(join(dir, 'plant', 'equipment.yaml'), 'utf8')).not.toContain('M02');
    rmSync(outside);
  });

  it('legacy profile file traversal → không chép file ngoài dự án (gate P6.1.2)', async () => {
    const dir = await makeProject();
    const outsideName = `outside-legacy-${String(Date.now())}.csv`;
    writeFileSync(join(dir, '..', outsideName), 'Tag,Address\nEVIL,%Q9.9\n');
    mkdirSync(join(dir, 'io'), { recursive: true });
    writeFileSync(join(dir, 'io', 'import-profile.yaml'), [
      'name: legacy-io',
      `file: ../${outsideName}`,
      'mapping: { tag: Tag, address: Address }',
      'headers: [Tag, Address]',
      '',
    ].join('\n'));
    const svc = new SourceService(dir);
    const view = svc.registerLegacy('io-list');
    // Không tìm thấy trong io/ → mục sổ trỏ io/<basename>, không hash/chép file ngoài.
    expect(view.path).toBe(`io/${outsideName}`);
    expect(view.hash).toBeUndefined();
    expect(view.computedStatus).toBe('error');
    rmSync(join(dir, '..', outsideName));
  });

  it('io-list preview/commit qua sổ: diff tag + ghi tags.yaml', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const csv = [
      'Tag,Description,Signal Type,Address',
      'RUN_CMD,Run,DO,%Q0.0',
      'START_PB,Start,DI,%I0.0',
      '',
    ].join('\n');
    const view = svc.add({ kind: 'io-list', name: 'IO', filename: 'io.csv', bytes: Buffer.from(csv) });
    const preview = await svc.preview(view.id);
    expect(preview.summary['added']).toBe(1);
    await svc.commit(view.id, { actor: 'engineer', expectedHash: preview.hash });
    expect(readFileSync(join(dir, 'tags', 'tags.yaml'), 'utf8')).toContain('START_PB');
  });
  it('plc-archive bị chặn ở luồng generic, không chép sources/files (P6.8.2)', async () => {
    const dir = await makeProject();
    const svc = new SourceService(dir);
    const attempts = [
      () => svc.add({ kind: 'plc-archive', name: 'x', filename: 'x.zap21', bytes: Buffer.from('zip') }),
      () => svc.registerLegacy('plc-archive'),
      () => svc.registerImported({ kind: 'plc-archive', filename: 'x.zap21', bytes: Buffer.from('zip'), targets: [], actor: 'engineer' }),
    ];
    for (const attempt of attempts) {
      try {
        attempt();
        expect.unreachable('phải ném SourceServiceError');
      } catch (err) {
        expect(err).toBeInstanceOf(SourceServiceError);
        expect((err as SourceServiceError).diagnostic.code).toBe('SRC-E006');
        expect((err as SourceServiceError).diagnostic.message).toContain('/api/v1/intake/archives');
      }
    }
    expect(existsSync(join(dir, 'sources', 'files'))).toBe(false);
    // Xóa generic cũng bị chặn: plc-archive xóa qua intake (audit riêng).
    mkdirSync(join(dir, 'sources'), { recursive: true });
    const hash = 'a'.repeat(64);
    writeFileSync(join(dir, 'sources', 'sources.yaml'), [
      'schemaVersion: 1', 'sources:', '  - id: arch', '    kind: plc-archive',
      '    name: x.zap21', `    path: .vcs/artifacts/aa/${hash}`, `    hash: ${hash}`,
      '    status: imported', '    targets: []', '    intake:',
      `      fingerprint: ${'f'.repeat(64)}`, '      modelVersion: 1',
      '      fileSizeBytes: 4', `      originalArtifact: ${hash}`,
      `      snapshotArtifact: ${'b'.repeat(64)}`,
      '      counts: { programs: 0, dataTypes: 0, tags: 0, routines: 0, rungs: 0, textLines: 0, modules: 0, tasks: 0, addOns: 0, diagnostics: { error: 0, warning: 0, info: 0 } }',
      '      protectedBlocks: 0', '',
    ].join('\n'));
    expect(() => svc.remove('arch')).toThrow(/SRC-E006/);
  });
});
