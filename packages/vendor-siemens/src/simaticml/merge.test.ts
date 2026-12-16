// Test merge tag import — @vcs/vendor-siemens (P5.7).
import { describe, expect, it } from 'vitest';
import type { TagDef } from '@vcs/schemas';
import { canonicalAddressKey, mergeImportedTags, mergeWithIoList } from './merge.js';

function tag(name: string, type: TagDef['type'], area: TagDef['area'], address: string, provenance?: TagDef['provenance']): TagDef {
  return { name, type, area, address, controller: 'PLC_1', ...(provenance !== undefined ? { provenance } : {}) };
}

describe('canonicalAddressKey', () => {
  it('%/case/DB/sym: chuan hoa; %MB10 != %MW10', () => {
    expect(canonicalAddressKey('%mw10')).toBe('%MW10');
    expect(canonicalAddressKey('MW10')).toBe('%MW10');
    expect(canonicalAddressKey('%I0.0')).toBe('%I0.0');
    expect(canonicalAddressKey('i0.0')).toBe('%I0.0');
    expect(canonicalAddressKey('db1.dbw0')).toBe('DB1.DBW0');
    expect(canonicalAddressKey('DB1.DBX0.0')).toBe('DB1.DBX0.0');
    expect(canonicalAddressKey('sym:"DB_A"."Go"')).toBe('sym:"db_a"."go"');
    expect(canonicalAddressKey('%MB10')).not.toBe(canonicalAddressKey('%MW10'));
  });
});

describe('mergeImportedTags (re-import)', () => {
  it('idempotent: import lai y het -> khong doi, khong diagnostic', () => {
    const existing = [tag('A', 'Bool', 'I', '%I0.0', 'import'), tag('B', 'Int', 'M', '%MW10', 'import')];
    const result = mergeImportedTags(existing, [...existing], 'x');
    expect(result.tags).toEqual(existing);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.conflicts).toHaveLength(0);
  });

  it('manual thang: cung ten -> giu manual, W020, import bi loai', () => {
    const existing = [tag('A', 'Bool', 'I', '%I0.0', 'manual')];
    const result = mergeImportedTags(existing, [tag('A', 'Bool', 'I', '%I0.1', 'import')], 'x');
    expect(result.tags).toEqual(existing);
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
    expect(result.conflicts).toHaveLength(1);
  });

  it('import-owned doi dia chi -> cap nhat tai cho, giu thu tu', () => {
    const existing = [tag('A', 'Bool', 'I', '%I0.0', 'import'), tag('B', 'Int', 'M', '%MW10', 'import')];
    const result = mergeImportedTags(existing, [tag('A', 'Bool', 'I', '%I0.5', 'import')], 'x');
    expect(result.tags.map((t) => t.address)).toEqual(['%I0.5', '%MW10']);
    expect(result.diagnostics).toHaveLength(0);
  });

  it('ten moi nhung trung dia chi -> W020, import bi loai', () => {
    const existing = [tag('A', 'Bool', 'I', '%I0.0', 'import')];
    const result = mergeImportedTags(existing, [tag('C', 'Bool', 'I', '%i0.0', 'import')], 'x');
    expect(result.tags).toEqual(existing);
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
  });

  it('tag moi -> append cuoi, giu thu tu import', () => {
    const existing = [tag('A', 'Bool', 'I', '%I0.0', 'import')];
    const result = mergeImportedTags(existing, [tag('B', 'Bool', 'I', '%I0.1', 'import'), tag('C', 'Bool', 'I', '%I0.2', 'import')], 'x');
    expect(result.tags.map((t) => t.name)).toEqual(['A', 'B', 'C']);
  });

  it('provenance vang -> coi nhu manual (khong ghi de)', () => {
    const existing = [tag('A', 'Bool', 'I', '%I0.0')];
    const result = mergeImportedTags(existing, [tag('A', 'Bool', 'I', '%I0.1', 'import')], 'x');
    expect(result.tags).toEqual(existing);
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
  });
});

describe('mergeWithIoList', () => {
  const IO = [tag('Start_PB', 'Bool', 'I', '%I0.0', 'manual'), tag('Speed_SP', 'Real', 'M', '%MD20', 'manual')];

  it('trung dia chi -> giu I/O list, W020', () => {
    const result = mergeWithIoList([tag('Speed_SP', 'Real', 'M', '%MD20', 'import')], IO, 'x');
    expect(result.tags).toEqual(IO);
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
    expect(result.conflicts[0]?.reason).toMatch(/địa chỉ/);
  });

  it('trung ten, khac dia chi -> giu I/O list, W020', () => {
    const result = mergeWithIoList([tag('Start_PB', 'Bool', 'I', '%I0.5', 'import')], IO, 'x');
    expect(result.tags).toEqual(IO);
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
    expect(result.conflicts[0]?.reason).toMatch(/tên/);
  });

  it('khong xung dot -> append sau I/O list', () => {
    const result = mergeWithIoList([tag('New_Tag', 'Bool', 'Q', '%Q0.1', 'import')], IO, 'x');
    expect(result.tags.map((t) => t.name)).toEqual(['Start_PB', 'Speed_SP', 'New_Tag']);
    expect(result.diagnostics).toHaveLength(0);
  });

  it('hai tag import trung dia chi nhau -> tag sau bi loai', () => {
    const result = mergeWithIoList(
      [tag('X', 'Bool', 'I', '%I0.1', 'import'), tag('Y', 'Bool', 'I', '%I0.1', 'import')],
      IO,
      'x',
    );
    expect(result.tags.map((t) => t.name)).toEqual(['Start_PB', 'Speed_SP', 'X']);
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
  });
});
