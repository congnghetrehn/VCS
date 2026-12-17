// Test mapping (M2 §8.3, P2.5 commit 4): synonym theo tên + content
// sniffing + fill-down theo tên cột station/area.

import { describe, expect, it } from 'vitest';
import {
  detectFillDownColumns,
  FIELD_SYNONYMS,
  findStationAreaColumns,
  normalizeColumnName,
  suggestMapping,
} from './mapping.js';
import { detectHeader } from './header-detect.js';
import { readCsvFile } from './read-csv.js';
import { applyFillDown, readXlsxFile } from './read-xlsx.js';
import type { RawGrid } from './read-csv.js';

function grid(rows: (string | number | null)[][], rowNumbers?: number[]): RawGrid {
  const g: RawGrid = { headers: [], rows, origin: { file: '<test>' } };
  if (rowNumbers !== undefined) g.rowNumbers = rowNumbers;
  return g;
}

describe('normalizeColumnName', () => {
  it.each([
    ['Tag Name', 'tagname'],
    ['Tên thiết bị', 'tenthietbi'],
    ['Mã tín hiệu', 'matinhieu'],
    ['NO/NC', 'nonc'],
    ['Range Lo', 'rangelo'],
    ['Địa chỉ', 'diachi'],
  ])('%s → %s', (raw, expected) => {
    expect(normalizeColumnName(raw)).toBe(expected);
  });
});

describe('FIELD_SYNONYMS', () => {
  it('không synonym nào sau chuẩn hóa trỏ tới 2 field', () => {
    const seen = new Map<string, string>();
    for (const [field, synonyms] of Object.entries(FIELD_SYNONYMS)) {
      for (const syn of synonyms) {
        const key = normalizeColumnName(syn);
        const prev = seen.get(key);
        expect(prev === undefined || prev === field, `${key} ở cả ${String(prev)} và ${field}`).toBe(true);
        seen.set(key, field);
      }
    }
  });
});

describe('suggestMapping — theo tên', () => {
  it('fixture: đủ 10 field, controller là PLC (không phải Station)', async () => {
    const g = await readXlsxFile('fixtures/io-list-300.xlsx');
    const { suggestions, conflicts } = suggestMapping(g, 6);
    const byField = new Map(suggestions.map((s) => [s.field, s]));
    expect(byField.get('tag')?.column).toBe('Tag Name');
    expect(byField.get('description')?.column).toBe('Description');
    expect(byField.get('signalType')?.column).toBe('Type');
    expect(byField.get('address')?.column).toBe('Address');
    expect(byField.get('controller')?.column).toBe('PLC');
    expect(byField.get('engMin')?.column).toBe('Range Lo');
    expect(byField.get('engMax')?.column).toBe('Range Hi');
    expect(byField.get('unit')?.column).toBe('Unit');
    expect(byField.get('equipment')?.column).toBe('Equipment');
    expect(byField.get('station' as never)).toBeUndefined();
    for (const s of suggestions) expect(s.confidence).toBe('high');
    // Hồi quy F5: fixture G2 không có cột COMOS, không mâu thuẫn nội dung.
    expect(conflicts).toEqual([]);
  });

  it("synonym đứng trước thắng: 'PLC' thắng 'Station' cho controller", () => {
    const g = grid([
      ['Station', 'PLC', 'Tag'],
      ['CR01', 'PLC1', 'M01'],
    ]);
    const suggestions = suggestMapping(g, 1).suggestions;
    expect(suggestions.find((s) => s.field === 'controller')?.column).toBe('PLC');
    expect(suggestions.find((s) => s.field === 'controller')?.reason).toContain('"plc"');
  });

  it('tên cột tiếng Việt/Đức khớp synonym', () => {
    const g = grid([
      ['Tên thiết bị', 'Mô tả', 'Loại tín hiệu', 'Địa chỉ'],
      ['M01', 'Chạy', 'DI', 'I0.0'],
    ]);
    const byField = new Map(suggestMapping(g, 1).suggestions.map((s) => [s.field, s.column]));
    expect(byField.get('tag')).toBe('Tên thiết bị');
    expect(byField.get('description')).toBe('Mô tả');
    expect(byField.get('signalType')).toBe('Loại tín hiệu');
    expect(byField.get('address')).toBe('Địa chỉ');
  });

  it('header TIA Portal (OQ-401): Name→tag, Path→signalType (sniff IQ\\DI), Logical Address→address, Comment/Equipment→description; Data Type không map', () => {
    const g = grid([
      ['Name', 'Path', 'Data Type', 'Logical Address', 'Comment / Equipment', 'Hmi Visible'],
      ['DI_4G1ND01_P01_PS', 'IQ\\DI', 'Bool', '%I0.0', 'Pressure switch', 'True'],
      ['DQ_4G1ND01_Y01_PON1', 'IQ\\DQ', 'Bool', '%Q3.0', null, 'True'],
      ['DI_4G1ND01_P02_PS', 'IQ\\DI', 'Bool', '%I0.1', 'Pressure switch 2', 'True'],
    ]);
    const { suggestions, conflicts } = suggestMapping(g, 1);
    const byField = new Map(suggestions.map((x) => [x.field, x]));
    expect(byField.get('tag')?.column).toBe('Name');
    expect(byField.get('signalType')?.column).toBe('Path');
    expect(byField.get('address')?.column).toBe('Logical Address');
    expect(byField.get('description')?.column).toBe('Comment / Equipment');
    expect(suggestions.map((x) => x.column)).not.toContain('Data Type');
    expect(conflicts).toEqual([]);
  });

  it('headerRow ngoài lưới → không gợi ý, không conflict', () => {
    expect(suggestMapping(grid([['Tag']]), 99)).toEqual({ suggestions: [], conflicts: [] });
  });
});

describe('suggestMapping — content sniffing', () => {
  it("cột 'Kanal' không có trong từ điển nhưng chứa địa chỉ → address (ví dụ 4 của plan)", () => {
    const g = grid([
      ['Kanal', 'Wert'],
      ['I0.0', '10'],
      ['I 0.1', '20'],
      ['Q0.0', '30'],
      ['%I0.2', '40'],
      ['E0.3:P', '50'],
    ]);
    const suggestions = suggestMapping(g, 1).suggestions;
    const address = suggestions.find((s) => s.field === 'address');
    expect(address?.column).toBe('Kanal');
    expect(address?.confidence).toBe('medium');
    expect(address?.reason).toContain('5/5');
  });

  it("cột chứa 'O0.0' (biến thể Đức của Q, §8.5) → address (OQ-341)", () => {
    const g = grid([
      ['Kanal', 'Wert'],
      ['O0.0', '10'],
      ['O0.1', '20'],
      ['O1.0', '30'],
      ['%Q0.2', '40'],
    ]);
    const suggestions = suggestMapping(g, 1).suggestions;
    const address = suggestions.find((s) => s.field === 'address');
    expect(address?.column).toBe('Kanal');
    expect(address?.confidence).toBe('medium');
    expect(address?.reason).toContain('4/4');
  });

  it('cột chứa DI/DO/AI/AO > 70% → signalType khi tên không khớp', () => {
    const g = grid([
      ['K1', 'K2'],
      ['DI', 'x'],
      ['DO', 'y'],
      ['AI', 'z'],
      ['DI', 'w'],
    ]);
    const suggestions = suggestMapping(g, 1).suggestions;
    expect(suggestions.find((s) => s.field === 'signalType')?.column).toBe('K1');
  });

  it('cột số ≥ 70% trong [0,100] → engMin rồi engMax (trái→phải)', () => {
    const g = grid([
      ['Lo', 'Hi'],
      [0, 90],
      [10, 95],
      [20, 100],
      [5, 80],
    ]);
    const byField = new Map(suggestMapping(g, 1).suggestions.map((s) => [s.field, s]));
    expect(byField.get('engMin')?.column).toBe('Lo');
    expect(byField.get('engMax')?.column).toBe('Hi');
    expect(byField.get('engMin')?.reason).toContain('không phân biệt được min/max');
  });

  it('cột ID 1..300 (chỉ 33% trong [0,100]) → không gợi ý range (OQ-334)', () => {
    const rows: (string | number | null)[][] = [['ID']];
    for (let i = 1; i <= 300; i += 1) rows.push([i]);
    const suggestions = suggestMapping(grid(rows), 1).suggestions;
    expect(suggestions.find((s) => s.field === 'engMin')).toBeUndefined();
    expect(suggestions.find((s) => s.field === 'engMax')).toBeUndefined();
  });

  it("'M01' trơ không tính là địa chỉ; địa chỉ có khoảng trắng/hậu tố :P vẫn khớp", () => {
    const g = grid([
      ['Kanal'],
      ['M01'],
      ['M02'],
      ['I 0.0'],
      ['%I0.1:P'],
    ]);
    const suggestions = suggestMapping(g, 1).suggestions;
    // 2/4 khớp (I 0.0, %I0.1:P) = 50% ≤ 70% → không gợi ý
    expect(suggestions.find((s) => s.field === 'address')).toBeUndefined();
  });

  it('gợi ý signalType theo tên bị nội dung mâu thuẫn thì bị gỡ, sniffing điền address (OQ-402 F5)', () => {
    const g = grid([
      ['Type', 'Tag'],
      ['I0.0', 'M01'],
      ['I0.1', 'M02'],
      ['Q0.0', 'M03'],
    ]);
    const { suggestions, conflicts } = suggestMapping(g, 1);
    const byField = new Map(suggestions.map((s) => [s.field, s]));
    // 'Type' chứa 0/3 giá trị thuộc tập kind → gợi ý theo tên bị gỡ.
    expect(byField.get('signalType')).toBeUndefined();
    // Sniffing điền lại: 'Type' chứa 3/3 địa chỉ → address [medium].
    expect(byField.get('address')?.column).toBe('Type');
    expect(byField.get('address')?.confidence).toBe('medium');
    expect(byField.get('address')?.reason).toContain('3/3');
    expect(byField.get('tag')?.column).toBe('Tag');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.field).toBe('signalType');
    expect(conflicts[0]?.column).toBe('Type');
    expect(conflicts[0]?.matched).toBe(0);
    expect(conflicts[0]?.total).toBe(3);
  });

  it('gợi ý address theo tên bị mâu thuẫn thì bị gỡ, sniffing điền lại từ cột khác (OQ-402 F5)', () => {
    const g = grid([
      ['Address', 'Kanal'],
      ['M01', 'I0.0'],
      ['M02', 'I0.1'],
      ['M03', 'Q0.0'],
    ]);
    const { suggestions, conflicts } = suggestMapping(g, 1);
    const byField = new Map(suggestions.map((s) => [s.field, s]));
    expect(byField.get('address')?.column).toBe('Kanal');
    expect(byField.get('address')?.confidence).toBe('medium');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.field).toBe('address');
    expect(conflicts[0]?.column).toBe('Address');
    expect(conflicts[0]?.matched).toBe(0);
    expect(conflicts[0]?.total).toBe(3);
  });

  it('gợi ý tag theo tên mà cột gần như không phân biệt → bị gỡ + conflict (OQ-402 F5)', () => {
    const rows: (string | number | null)[][] = [['Tag', 'Note']];
    for (let i = 0; i < 100; i += 1) rows.push([i === 0 ? 'OTHER' : 'SAME', 'ghi chú chung']);
    const { suggestions, conflicts } = suggestMapping(grid(rows), 1);
    expect(suggestions.find((s) => s.field === 'tag')).toBeUndefined();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.field).toBe('tag');
    expect(conflicts[0]?.column).toBe('Tag');
    expect(conflicts[0]?.matched).toBe(2);
    expect(conflicts[0]?.total).toBe(100);
  });

  it("synonym COMOS: 'Signal labeling (POLCID)' → tag, 'Signal data' → signalType [high] (OQ-402 F5)", () => {
    const g = grid([
      ['Signal name', 'Signal type', 'Signal labeling (POLCID)', 'Signal data', 'address'],
      ['PON1', 'Hardware', '4G1ND01STE01P01_PS', 'DI', 'I0.0'],
      ['PON1', 'Hardware', '4G1ND01STE01P02_PS', 'DO', 'I0.1'],
      ['PON1', 'Hardware', '4G1ND01STE01P03_PS', 'AI', 'Q0.0'],
    ]);
    const { suggestions, conflicts } = suggestMapping(g, 1);
    const byField = new Map(suggestions.map((s) => [s.field, s]));
    expect(byField.get('tag')?.column).toBe('Signal labeling (POLCID)');
    expect(byField.get('tag')?.confidence).toBe('high');
    expect(byField.get('signalType')?.column).toBe('Signal data');
    expect(byField.get('signalType')?.confidence).toBe('high');
    expect(byField.get('address')?.column).toBe('address');
    expect(conflicts).toEqual([]);
  });

  it('sniffing tag: đúng 1 cột tag-like → điền [medium] (OQ-402 F5)', () => {
    const g = grid([
      ['K1', 'K2'],
      ['M01', 10],
      ['M02', 20],
      ['M03', 30],
      ['M04', 40],
    ]);
    const { suggestions, conflicts } = suggestMapping(g, 1);
    const tag = suggestions.find((s) => s.field === 'tag');
    expect(tag?.column).toBe('K1');
    expect(tag?.confidence).toBe('medium');
    expect(conflicts).toEqual([]);
  });

  it('sniffing tag: ≥ 2 cột tag-like → không điền + conflict (OQ-402 F5)', () => {
    const g = grid([
      ['A', 'B'],
      ['M01', 'N01'],
      ['M02', 'N02'],
      ['M03', 'N03'],
    ]);
    const { suggestions, conflicts } = suggestMapping(g, 1);
    expect(suggestions.find((s) => s.field === 'tag')).toBeUndefined();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.field).toBe('tag');
    expect(conflicts[0]?.column).toBeNull();
  });
});

describe('fill-down theo tên cột', () => {
  it("fixture: detectFillDownColumns → ['A']; applyFillDown điền station", async () => {
    const g = await readXlsxFile('fixtures/io-list-300.xlsx');
    expect(detectFillDownColumns(g, 6)).toEqual(['A']);
    expect(findStationAreaColumns(g, 6)).toEqual([{ letter: 'A', name: 'Station' }]);
    const filled = applyFillDown(g, detectFillDownColumns(g, 6));
    expect(filled.rows[7]?.[0]).toBe('CR01');
    expect(filled.rows[305]?.[0]).toBe('CR02');
  });

  it('cột station không merge → []', () => {
    const g = grid([
      ['Station', 'Tag'],
      ['CR01', 'M01'],
      ['CR02', 'M02'],
    ]);
    expect(detectFillDownColumns(g, 1)).toEqual([]);
  });

  it('chuỗi đầy đủ trên fixture CSV: detectHeader → suggestMapping → build mapping', async () => {
    const g = await readCsvFile('fixtures/io-list-300.csv');
    const guess = detectHeader(g);
    expect(guess?.headerRow).toBe(6);
    const suggestions = suggestMapping(g, guess?.headerRow ?? 6).suggestions;
    // 10 cột nhưng chỉ 9 field: Station và PLC cùng khớp controller,
    // PLC thắng (synonym 'plc' đứng trước 'station') nên Station không
    // có gợi ý — đúng theo §4.4 (station không phải field mapping).
    expect(suggestions).toHaveLength(9);
    expect(suggestions.every((s) => s.confidence === 'high')).toBe(true);
  });
});
