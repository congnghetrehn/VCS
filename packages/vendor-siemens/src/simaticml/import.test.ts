// Test dieu phoi import SimaticML — @vcs/vendor-siemens (P5.7, M5 §9).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TagDef } from '@vcs/schemas';
import { importSimaticML, buildTagResolveGlobal, type SimaticFile, type SimaticManifest } from './import.js';

const FULL_FILES = ['tags-basic.xml', 'udt-pump.xml', 'db-settings.xml', 'db-flags.xml', 'db-pump-inst.xml', 'fb-pump.xml', 'fc-add.xml', 'ob-main.xml'];

function loadFiles(names: readonly string[] = FULL_FILES): SimaticFile[] {
  return names.map((name) => ({
    path: name,
    content: readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8'),
  }));
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function manifestFor(files: readonly SimaticFile[]): SimaticManifest {
  return {
    tiaVersion: 'V21',
    exporterVersion: '1.4.0',
    exportedAtUtc: '2026-12-11T06:05:29Z',
    files: files.map((f) => ({ path: f.path, sha256: sha256(f.content) })),
  };
}

const OPTS = { controller: 'PLC_1', generatedAt: '2026-12-11T06:05:29Z' };

describe('importSimaticML — full synthetic set', () => {
  it('19 tag = 4 bang + 7 DB_Settings + 3 DB_Flags + 5 DB_Pump_Inst; 1 W020; 0 loi', () => {
    const result = importSimaticML(loadFiles(), OPTS);
    expect(result.tags).toHaveLength(19);
    expect(result.tags.map((t) => t.name)).toEqual([
      'Btn_Start', 'Lamp_Run', 'Count_SP', 'Speed_SP',
      'DB_Settings.Pump.Go', 'DB_Settings.Pump.Stop', 'DB_Settings.Pump.Active', 'DB_Settings.Pump.Alarm',
      'DB_Settings.Pump.Level', 'DB_Settings.Flow_SP', 'DB_Settings.Cycles',
      'DB_Flags.High', 'DB_Flags.Low', 'DB_Flags.Reset',
      'DB_Pump_Inst.Go', 'DB_Pump_Inst.Stop', 'DB_Pump_Inst.Enable', 'DB_Pump_Inst.Active', 'DB_Pump_Inst.Latch',
    ]);
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
    expect(result.organization).toEqual([{ ob: 1, block: 'Main' }]);
    expect(result.dbs.map((d) => [d.name, d.leaves.length])).toEqual([
      ['DB_Settings', 7],
      ['DB_Flags', 3],
      ['DB_Pump_Inst', 5],
    ]);
    expect(result.report.metrics).toEqual({
      // partial: 1 — bảng Tags_Fixture mang 1 W020 (Count_SP %MW20 chồng
      // Speed_SP %MD20) nên status PARTIAL theo quy tắc import.ts.
      files: 8, blocks: 8, tags: 19, skipped: 0, partial: 1, warnings: 1, errors: 0,
    });
    expect(result.report.blocks.find((b) => b.name === 'Tags_Fixture')?.status).toBe('PARTIAL');
    expect(result.report.tiaVersion).toBe('V21');
    expect(result.report.notes).toHaveLength(4);
  });
});

describe('importSimaticML — mode', () => {
  it("mode 'symbols' (mac dinh): khong co logic", () => {
    const result = importSimaticML(loadFiles(), OPTS);
    expect(result.logic).toBeUndefined();
    expect(result.report.metrics.logicBlocks).toBeUndefined();
  });

  it.each(['logic', 'all'] as const)("mode '%s': 3 block logic converted (khong co network), tags van du o mode all", (mode) => {
    const result = importSimaticML(loadFiles(), { ...OPTS, mode });
    expect(result.logic?.metrics.blocksTotal).toBe(3);
    expect(result.logic?.metrics.blocksConverted).toBe(3);
    expect(result.logic?.metrics.blocksSkipped).toBe(0);
    expect(result.logic?.metrics.networksTotal).toBe(0);
    expect(result.logic?.metrics.networksEmpty).toBe(0);
    expect(result.report.metrics.logicNetworksEmpty).toBe(0);
    expect(result.logic?.irBlocks).toHaveLength(3);
    expect(result.report.metrics.logicBlocks).toBe(3);
    expect(result.report.metrics.logicRate).toBe(1);
    if (mode === 'all') expect(result.tags).toHaveLength(19);
  });
});

describe('buildTagResolveGlobal', () => {
  const TAGS: TagDef[] = [
    { name: 'Start_PB', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC_1' },
    { name: 'Speed_SP', type: 'Real', area: 'M', address: '%MD10', controller: 'PLC_1' },
    { name: 'Name_Str', type: 'String', area: 'M', address: '%MB20', controller: 'PLC_1' },
    { name: 'Db_Sym', type: 'Bool', area: 'DB', address: 'sym:"DB_X"."Go"', controller: 'PLC_1' },
  ];

  it('tag PLC 1 thanh phan -> abs (khong phan biet hoa/thuong)', () => {
    const { resolveGlobal } = buildTagResolveGlobal(TAGS);
    expect(resolveGlobal(['Start_PB'])).toEqual({
      ref: { k: 'abs', area: 'I', byte: 0, bit: 0, width: 8, type: 'Bool' },
      type: 'Bool',
    });
    expect(resolveGlobal(['start_pb'])?.ref).toEqual({ k: 'abs', area: 'I', byte: 0, bit: 0, width: 8, type: 'Bool' });
    expect(resolveGlobal(['Speed_SP'])).toEqual({
      ref: { k: 'abs', area: 'M', byte: 10, width: 32, type: 'Real' },
      type: 'Real',
    });
  });

  it('tag String / sym: / nhieu thanh phan / ten la -> undefined (E010 o lowerer)', () => {
    const { resolveGlobal } = buildTagResolveGlobal(TAGS);
    expect(resolveGlobal(['Name_Str'])).toBeUndefined();
    expect(resolveGlobal(['Db_Sym'])).toBeUndefined();
    expect(resolveGlobal(['Start_PB', 'Sub'])).toBeUndefined();
    expect(resolveGlobal(['Khong_Co'])).toBeUndefined();
  });
});

describe('importSimaticML — manifest hash', () => {
  it('hash khop -> OK', () => {
    const files = loadFiles();
    const manifest = manifestFor(files);
    const hashes = new Map(files.map((f) => [f.path, sha256(f.content)]));
    const result = importSimaticML(files, { ...OPTS, manifest, hashes, verifyHashes: true });
    expect(result.tags).toHaveLength(19);
  });

  it('hash sai -> throw', () => {
    const files = loadFiles();
    const manifest = manifestFor(files);
    manifest.files[0] = { path: 'tags-basic.xml', sha256: '0'.repeat(64) };
    const hashes = new Map(files.map((f) => [f.path, sha256(f.content)]));
    expect(() => importSimaticML(files, { ...OPTS, manifest, hashes, verifyHashes: true })).toThrow(/không khớp/);
  });

  it('manifest lieu ke file vang -> throw', () => {
    const files = loadFiles();
    const manifest = manifestFor(files);
    manifest.files.push({ path: 'missing.xml', sha256: '0'.repeat(64) });
    const hashes = new Map(files.map((f) => [f.path, sha256(f.content)]));
    expect(() => importSimaticML(files, { ...OPTS, manifest, hashes, verifyHashes: true })).toThrow(/không có trong đợt import/);
  });

  it('thieu hash -> throw', () => {
    const files = loadFiles();
    const manifest = manifestFor(files);
    expect(() => importSimaticML(files, { ...OPTS, manifest, hashes: new Map(), verifyHashes: true })).toThrow(/thiếu hash/);
  });
});

describe('importSimaticML — loi file + trung ten', () => {
  it('file hong -> W001 + tiep tuc (19 tag, files 9, blocks 9)', () => {
    const files = [...loadFiles(), { path: 'broken.xml', content: '<Document><oops' }];
    const result = importSimaticML(files, OPTS);
    expect(result.tags).toHaveLength(19);
    expect(result.diagnostics.some((d) => d.code === 'SML-W001' && /broken\.xml/.test(d.message))).toBe(true);
    expect(result.report.metrics.files).toBe(9);
    expect(result.report.metrics.skipped).toBe(1);
  });

  it('trung ten block -> SML-E020, giu block dau', () => {
    const files = [...loadFiles(), { path: 'ob-main-2.xml', content: loadFiles(['ob-main.xml'])[0]?.content ?? '' }];
    const result = importSimaticML(files, OPTS);
    expect(result.diagnostics.filter((d) => d.code === 'SML-E020')).toHaveLength(1);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(1);
    expect(result.organization).toEqual([{ ob: 1, block: 'Main' }]);
    expect(result.tags).toHaveLength(19);
  });

  it('hai bang tag cung ten khong phai trung (tag-table ngoai cuoc)', () => {
    const files = [...loadFiles(), { path: 'tags-basic-2.xml', content: loadFiles(['tags-basic.xml'])[0]?.content ?? '' }];
    const result = importSimaticML(files, OPTS);
    expect(result.diagnostics.filter((d) => d.code === 'SML-E020')).toHaveLength(0);
    // 4 tag bang thu hai: trung ten -> merge? Khong — import thuan chua merge:
    // tag trung ten xuat hien 2 lan (ghi de o buoc merge, khong phai o day).
    expect(result.tags.filter((t) => t.name === 'Btn_Start')).toHaveLength(2);
  });
});

describe('importSimaticML — merge', () => {
  function tag(name: string, type: TagDef['type'], area: TagDef['area'], address: string, provenance?: TagDef['provenance']): TagDef {
    return { name, type, area, address, controller: 'PLC_1', ...(provenance !== undefined ? { provenance } : {}) };
  }

  it('existingTags: manual thang (19 tag, W020 x2: overlap + manual)', () => {
    const result = importSimaticML(loadFiles(), {
      ...OPTS,
      existingTags: [tag('Btn_Start', 'Bool', 'I', '%I0.0', 'manual')],
    });
    expect(result.tags).toHaveLength(19);
    expect(result.tags[0]).toMatchObject({ name: 'Btn_Start', provenance: 'manual' });
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(2);
  });

  it('ioListTags: I/O list thang (Speed_SP giu lai)', () => {
    const result = importSimaticML(loadFiles(), {
      ...OPTS,
      ioListTags: [tag('Speed_SP', 'Real', 'M', '%MD20', 'manual')],
    });
    expect(result.tags).toHaveLength(19);
    expect(result.report.conflicts.some((c) => c.imported === 'Speed_SP' && c.kept === 'Speed_SP')).toBe(true);
  });
});
