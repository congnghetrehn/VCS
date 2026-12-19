// Test DataTable core 20k dòng + ZodForm logic + EntityPicker lọc
// (P6.0.4): lọc/sắp xếp/CSV/chọn, lỗi tại ô, coerce số/bool.
import { describe, expect, it } from 'vitest';
import { createProjectBodySchema } from '@vcs/schemas';
import {
  filterRows,
  rowsToCsv,
  sortRows,
  toggleSelection,
  type DataColumn,
} from './data-table-core.js';
import { coerceValues, fieldErrors } from './ZodForm.js';
import { filterOptions } from './EntityPicker.js';

interface Row {
  id: string;
  name: string;
  value: number;
}
const columns: DataColumn<Row>[] = [
  { id: 'name', header: 'Name', accessor: (r) => r.name },
  { id: 'value', header: 'Value', accessor: (r) => r.value },
];
const rows: Row[] = Array.from({ length: 20_000 }, (_, i) => ({
  id: `tag-${String(i)}`,
  name: i % 1000 === 0 ? `MOTOR_${String(i)}` : `tag_${String(i)}`,
  value: 20_000 - i,
}));

describe('DataTable core 20k', () => {
  it('lọc 20 000 dòng đúng tập + nhanh (<100ms ngân sách §16)', () => {
    const start = performance.now();
    const shown = filterRows(rows, columns, 'motor_');
    const elapsed = performance.now() - start;
    expect(shown).toHaveLength(20);
    expect(elapsed).toBeLessThan(100);
  });

  it('sắp xếp số tăng/giảm, không sửa mảng gốc', () => {
    const asc = sortRows(rows.slice(0, 5), columns[1] as DataColumn<Row>, 'asc');
    expect(asc.map((r) => r.value)).toEqual([19996, 19997, 19998, 19999, 20000]);
    const desc = sortRows(rows.slice(0, 3), columns[0] as DataColumn<Row>, 'desc');
    expect(desc[0]?.name).toBe('tag_2');
    expect(rows[0]?.value).toBe(20_000);
  });

  it('CSV escape phẩy/nháy/xuống dòng', () => {
    const csv = rowsToCsv(
      [{ id: '1', name: 'a,"b"\nc', value: 3 }],
      columns,
    );
    expect(csv).toBe('Name,Value\n"a,""b""\nc",3\n');
  });

  it('toggleSelection bật/tắt không sửa tập gốc', () => {
    const a = toggleSelection(new Set(), 'x');
    expect([...a]).toEqual(['x']);
    expect([...toggleSelection(a, 'x')]).toEqual([]);
    expect([...a]).toEqual(['x']);
  });
});

describe('ZodForm logic', () => {
  it('fieldErrors gom issue đầu tiên theo trường', () => {
    expect(
      fieldErrors([
        { path: ['name'], message: 'thiếu tên' },
        { path: ['name'], message: 'tên trùng' },
        { path: ['stepMs'], message: 'phải ≥ 1' },
      ]),
    ).toEqual({ name: 'thiếu tên', stepMs: 'phải ≥ 1' });
  });

  it('coerce number/bool/text trước khi parse schema thật', () => {
    const fields = [
      { name: 'name', label: 'Tên', type: 'text' as const },
      { name: 'stepMs', label: 'stepMs', type: 'number' as const },
    ];
    const values = coerceValues(fields, { name: 'du-an', stepMs: '10' });
    expect(values).toEqual({ name: 'du-an', stepMs: 10 });
    const bad = createProjectBodySchema.safeParse(
      coerceValues(fields, { name: '', stepMs: 'abc' }),
    );
    expect(bad.success).toBe(false);
    if (!bad.success) {
      const errors = fieldErrors(bad.error.issues);
      expect(Object.keys(errors).length).toBeGreaterThan(0);
    }
  });
});

describe('filterOptions EntityPicker', () => {
  it('lọc theo nhãn/id + giới hạn kết quả', () => {
    const options = Array.from({ length: 100 }, (_, i) => ({
      id: `tag-${String(i)}`,
      label: i === 42 ? 'MOTOR_RUN' : `TAG_${String(i)}`,
    }));
    expect(filterOptions(options, 'motor')).toEqual([{ id: 'tag-42', label: 'MOTOR_RUN' }]);
    expect(filterOptions(options, '', 10)).toHaveLength(10);
  });
});
