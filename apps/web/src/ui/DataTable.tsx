// DataTable — @vcs/web (P6.0.4 §5.2): ảo hóa react-virtual (20 000
// dòng), lọc, sắp xếp theo cột, chọn nhiều, xuất CSV. Sửa ô để phase
// dùng nó bổ sung qua renderCell tùy biến.

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Download } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import { Button } from './Button.js';
import {
  filterRows,
  rowsToCsv,
  sortRows,
  toggleSelection,
  type DataColumn,
  type SortDirection,
} from './data-table-core.js';

export interface DataTableProps<Row> {
  rows: readonly Row[];
  columns: readonly DataColumn<Row>[];
  rowId: (row: Row) => string;
  lang: Lang;
  height?: number;
  rowHeight?: number;
  selectable?: boolean;
  onSelectionChange?: (selectedIds: string[]) => void;
  csvFileName?: string;
  renderCell?: (row: Row, column: DataColumn<Row>) => ReactNode;
  testId?: string;
}

export function DataTable<Row>(props: DataTableProps<Row>) {
  const { rows, columns, rowId, lang } = props;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ columnId: string; direction: SortDirection } | null>(
    null,
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const parentRef = useRef<HTMLDivElement | null>(null);

  const shown = useMemo(() => {
    const filtered = filterRows(rows, columns, query);
    if (sort === null) return filtered;
    const column = columns.find((c) => c.id === sort.columnId);
    return column === undefined ? filtered : sortRows(filtered, column, sort.direction);
  }, [rows, columns, query, sort]);

  const rowHeight = props.rowHeight ?? 36;
  const virtualizer = useVirtualizer({
    count: shown.length,
    estimateSize: () => rowHeight,
    getScrollElement: () => parentRef.current,
    overscan: 10,
  });

  const updateSelection = (next: Set<string>): void => {
    setSelected(next);
    props.onSelectionChange?.([...next]);
  };

  const exportCsv = (): void => {
    const blob = new Blob([rowsToCsv(shown, columns)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = props.csvFileName ?? 'export.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const gridTemplate = `${props.selectable === true ? '44px ' : ''}${columns
    .map((c) => (c.width !== undefined ? `${String(c.width)}px` : '1fr'))
    .join(' ')}`;

  return (
    <div data-testid={props.testId ?? 'data-table'}>
      <div className="flex flex-wrap items-center gap-2 py-2">
        <input
          data-testid="table-filter"
          type="search"
          className="min-h-11 rounded border border-line bg-surface px-2"
          placeholder={t(lang, 'ui.table.filter')}
          aria-label={t(lang, 'ui.table.filter')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
        <span data-testid="table-count">
          {shown.length} / {rows.length} {t(lang, 'ui.table.rows')}
          {props.selectable === true && selected.size > 0
            ? ` · ${String(selected.size)} ${t(lang, 'ui.table.selected')}`
            : ''}
        </span>
        <Button data-testid="table-export-csv" className="ml-auto" onClick={exportCsv}>
          <Download aria-hidden="true" size={16} />
          {t(lang, 'ui.table.exportCsv')}
        </Button>
      </div>
      <div
        role="table"
        aria-rowcount={shown.length}
        className="overflow-hidden rounded border border-line bg-table-bg"
      >
        <div
          role="row"
          className="grid items-center bg-panel font-semibold"
          style={{ gridTemplateColumns: gridTemplate, minHeight: rowHeight }}
        >
          {props.selectable === true && (
            <span role="columnheader" className="flex justify-center">
              <input
                type="checkbox"
                data-testid="table-select-all"
                aria-label={t(lang, 'ui.table.selectAll')}
                checked={shown.length > 0 && shown.every((r) => selected.has(rowId(r)))}
                onChange={(e) => {
                  updateSelection(
                    e.target.checked ? new Set(shown.map(rowId)) : new Set(),
                  );
                }}
              />
            </span>
          )}
          {columns.map((col) => {
            const active = sort?.columnId === col.id;
            return (
              <span
                key={col.id}
                role="columnheader"
                aria-sort={
                  active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined
                }
                className="px-2"
              >
                {col.sortable === false ? (
                  col.header
                ) : (
                  <button
                    type="button"
                    data-testid={`table-sort-${col.id}`}
                    className="min-h-11 font-semibold"
                    onClick={() => {
                      setSort((old) =>
                        old?.columnId === col.id
                          ? {
                              columnId: col.id,
                              direction: old.direction === 'asc' ? 'desc' : 'asc',
                            }
                          : { columnId: col.id, direction: 'asc' },
                      );
                    }}
                  >
                    {col.header}
                    {active ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                )}
              </span>
            );
          })}
        </div>
        {shown.length === 0 ? (
          <p className="px-3 py-4" data-testid="table-empty">
            {t(lang, 'ui.table.empty')}
          </p>
        ) : (
          <div
            ref={parentRef}
            data-testid="table-scroll"
            className="overflow-y-auto"
            style={{ height: props.height ?? 400 }}
          >
            <div
              style={{ height: virtualizer.getTotalSize(), position: 'relative' }}
            >
              {virtualizer.getVirtualItems().map((item) => {
                const row = shown[item.index] as Row;
                const id = rowId(row);
                return (
                  <div
                    key={id}
                    role="row"
                    aria-rowindex={item.index + 1}
                    data-testid="table-row"
                    aria-selected={selected.has(id)}
                    className={`absolute right-0 left-0 grid items-center border-t border-line hover:bg-row-hover ${
                      selected.has(id) ? 'bg-row-selected' : ''
                    }`}
                    style={{
                      gridTemplateColumns: gridTemplate,
                      height: rowHeight,
                      transform: `translateY(${String(item.start)}px)`,
                    }}
                  >
                    {props.selectable === true && (
                      <span role="cell" className="flex justify-center">
                        <input
                          type="checkbox"
                          aria-label={`${t(lang, 'ui.table.selectRow')} ${id}`}
                          checked={selected.has(id)}
                          onChange={() => {
                            updateSelection(toggleSelection(selected, id));
                          }}
                        />
                      </span>
                    )}
                    {columns.map((col) => (
                      <span key={col.id} role="cell" className="truncate px-2">
                        {props.renderCell !== undefined
                          ? props.renderCell(row, col)
                          : String(col.accessor(row) ?? '')}
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
