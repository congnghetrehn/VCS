// Lõi thuần DataTable — @vcs/web (P6.0.4 §5.2): lọc/sắp xếp/CSV/chọn
// nhiều, test được với 20 000 dòng không cần DOM.

export type CellValue = string | number | boolean | null | undefined;

export interface DataColumn<Row> {
  id: string;
  header: string;
  accessor: (row: Row) => CellValue;
  sortable?: boolean;
  width?: number;
}

/** Lọc substring không phân biệt hoa/thường trên mọi cột hiển thị. */
export function filterRows<Row>(
  rows: readonly Row[],
  columns: readonly DataColumn<Row>[],
  query: string,
): Row[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...rows];
  return rows.filter((row) =>
    columns.some((col) => {
      const v = col.accessor(row);
      return v !== null && v !== undefined && String(v).toLowerCase().includes(q);
    }),
  );
}

export type SortDirection = 'asc' | 'desc';

/** Sắp xếp ổn định theo cột; số so số, còn lại so chuỗi locale. */
export function sortRows<Row>(
  rows: readonly Row[],
  column: DataColumn<Row>,
  direction: SortDirection,
): Row[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = column.accessor(a);
    const vb = column.accessor(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sign;
    return String(va ?? '').localeCompare(String(vb ?? '')) * sign;
  });
}

function csvCell(value: CellValue): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** CSV (header + dòng), escape dấu phẩy/nháy/xuống dòng theo RFC 4180. */
export function rowsToCsv<Row>(
  rows: readonly Row[],
  columns: readonly DataColumn<Row>[],
): string {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((c) => csvCell(c.accessor(row))).join(','));
  }
  return `${lines.join('\n')}\n`;
}

/** Bật/tắt một id trong tập chọn (không sửa tập gốc). */
export function toggleSelection(
  selected: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
