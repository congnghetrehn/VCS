// Màn `/p/:p/data/consistency` — @vcs/web (M6 §7.3, P6.1.3): ma trận
// hiện diện A/B/C (hàng thực thể, cột nguồn, ô ✔/✘/⚠) bằng DataTable
// ảo hóa + panel chi tiết 3 cột + lọc mức/mã/chỉ sai khác + xuất
// CSV/XLSX danh sách thay đổi (không tự sửa nguồn ngoài) + banner
// nguồn stale kèm hash/thời điểm. Đủ 4 trạng thái; trainee bị chặn ở
// registry (viewData) và server ép 403.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  downloadConsistencyExport,
  fetchConsistency,
  type ConsistencyCell,
  type ConsistencyFindingView,
  type ConsistencyEntityView,
  type ConsistencyResponse,
  type ConsistencyRowView,
  type ConsistencySetId,
} from '../api/data.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { DataTable } from '../ui/DataTable.js';
import type { DataColumn } from '../ui/data-table-core.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';

const SETS: ConsistencySetId[] = ['A', 'B', 'C'];
const CELL_SYMBOL: Record<ConsistencyCell, string> = {
  ok: '✔',
  warning: '⚠',
  error: '✘',
  missing: '✘',
  absent: '—',
};

function entityText(e: ConsistencyEntityView | undefined): string {
  if (e === undefined) return '—';
  const parts: string[] = [];
  if (e.type !== undefined) parts.push(e.type);
  if (e.addressRaw !== undefined) parts.push(e.addressRaw);
  if (e.engMin !== undefined || e.engMax !== undefined) {
    parts.push(
      `${e.engMin !== undefined ? String(e.engMin) : '?'}..${e.engMax !== undefined ? String(e.engMax) : '?'}`,
    );
  }
  if (e.unit !== undefined) parts.push(e.unit);
  if (e.description !== undefined) parts.push(`“${e.description}”`);
  if (e.origin !== undefined) parts.push(`[${e.origin}]`);
  return parts.length > 0 ? parts.join(' ') : e.name;
}

/** Số dòng ma trận mang một mã finding (khác tổng finding byCode:
 * finding standalone thiết bị không nằm trên dòng nào — P6.7.4 probe
 * tutorial: CON-W006 23 phát hiện nhưng chỉ 22 dòng). */
export function codeRowCount(rows: readonly ConsistencyRowView[], code: string): number {
  return rows.filter((row) => row.findings.some((f) => f.code === code)).length;
}

/** Finding không gắn dòng ma trận nào (vd CON-W006 thiết bị BIN01
 * không tín hiệu): trừ đa tập finding trên dòng khỏi tổng findings. */
export function standaloneFindings(
  rows: readonly ConsistencyRowView[],
  findings: readonly ConsistencyFindingView[],
): ConsistencyFindingView[] {
  const onRows = new Map<string, number>();
  const keyOf = (f: ConsistencyFindingView): string => `${f.code}\u0000${f.key}\u0000${f.message}`;
  for (const row of rows) {
    for (const f of row.findings) onRows.set(keyOf(f), (onRows.get(keyOf(f)) ?? 0) + 1);
  }
  const out: ConsistencyFindingView[] = [];
  for (const f of findings) {
    const left = onRows.get(keyOf(f)) ?? 0;
    if (left > 0) onRows.set(keyOf(f), left - 1);
    else out.push(f);
  }
  return out;
}

export default function DataConsistencyView({ lang, projectId }: RouteViewProps) {
  const [data, setData] = useState<ConsistencyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [severity, setSeverity] = useState<'all' | 'error' | 'warning'>('all');
  const [code, setCode] = useState<string>('all');
  const [onlyDiff, setOnlyDiff] = useState(false);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchConsistency();
      setData(fresh);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const codes = useMemo(
    () => (data === null ? [] : Object.keys(data.summary.byCode).sort()),
    [data],
  );
  const rows = useMemo(() => {
    if (data === null) return [];
    return data.rows.filter((row) => {
      if (onlyDiff && row.findings.length === 0) return false;
      if (severity !== 'all' && !row.findings.some((f) => f.severity === severity)) return false;
      if (code !== 'all' && !row.findings.some((f) => f.code === code)) return false;
      return true;
    });
  }, [data, onlyDiff, severity, code]);
  const standalone = useMemo(() => {
    if (data === null) return [];
    return standaloneFindings(data.rows, data.findings).filter((f) => {
      if (severity !== 'all' && f.severity !== severity) return false;
      if (code !== 'all' && f.code !== code) return false;
      return true;
    });
  }, [data, severity, code]);
  const selected: ConsistencyRowView | null = data?.rows.find((r) => r.key === selectedKey) ?? null;
  const staleSources =
    data?.sources.filter((s) => s.status === 'stale' || s.status === 'error') ?? [];

  const columns: DataColumn<ConsistencyRowView>[] = [
    {
      id: 'entity',
      header: t(lang, 'consistency.entity'),
      accessor: (row) => row.name,
      width: 220,
    },
    ...SETS.map((set): DataColumn<ConsistencyRowView> => ({
      id: `set${set}`,
      header: t(lang, `consistency.set${set}`),
      accessor: (row) => `${CELL_SYMBOL[row.cells[set]]} ${entityText(row.entities[set][0])}`,
      width: 240,
    })),
    {
      id: 'findings',
      header: t(lang, 'consistency.findings'),
      accessor: (row) => row.findings.map((f) => f.code).join(' '),
      width: 200,
    },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="data-consistency-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'consistency.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      {data === null && error === null && (
        <p role="status" data-testid="consistency-loading" className="mt-3">
          {t(lang, 'consistency.loading')}
        </p>
      )}
      {error !== null && (
        <div data-testid="consistency-error" className="mt-3">
          <Alert level="error" lang={lang}>
            {t(lang, 'consistency.error')}: {error}
          </Alert>
          <Button className="mt-2" onClick={() => void reload()}>
            {t(lang, 'consistency.retry')}
          </Button>
        </div>
      )}
      {data !== null && (
        <>
          <p data-testid="consistency-summary" className="mt-2">
            {data.summary.entities} {t(lang, 'consistency.summary')} {data.summary.ok} ·{' '}
            {data.summary.errors} {t(lang, 'consistency.errors')} · {data.summary.warnings}{' '}
            {t(lang, 'consistency.warnings')} · A={data.summary.sets.A.count} B=
            {data.summary.sets.B.count} C={data.summary.sets.C.count}
          </p>
          <p className="mt-1 text-sm text-muted" data-testid="consistency-generated-from">
            {t(lang, 'consistency.generatedFrom')}: A {data.generatedFrom.A.file} · B{' '}
            {data.generatedFrom.B.files.join(', ') || '—'} · C{' '}
            {data.generatedFrom.C.sources.join(', ') || '—'} · F {data.generatedFrom.F.file}
          </p>
          {staleSources.length > 0 && (
            <Alert level="error" lang={lang} testId="consistency-stale-banner">
              <strong>{t(lang, 'consistency.stale')}</strong>
              <ul className="mt-1">
                {staleSources.map((s) => (
                  <li key={s.id} data-testid={`consistency-stale-${s.id}`}>
                    {s.id} ({s.kind}) {s.status} · {t(lang, 'consistency.hash')}{' '}
                    <span className="font-mono text-sm">{s.hash?.slice(0, 12) ?? '—'}</span> ·{' '}
                    {t(lang, 'consistency.currentHash')}{' '}
                    <span className="font-mono text-sm">{s.currentHash?.slice(0, 12) ?? '—'}</span>{' '}
                    · {t(lang, 'consistency.lastImport')} {s.lastImportAt ?? '—'}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
          {data.loadDiagnostics.length > 0 && (
            <details className="mt-3" data-testid="consistency-load-diagnostics">
              <summary className="min-h-11 cursor-pointer font-semibold">
                {t(lang, 'consistency.loadDiagnostics')} ({data.loadDiagnostics.length})
              </summary>
              <ul>
                {data.loadDiagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    {d.severity} {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              {t(lang, 'consistency.filterSeverity')}
              <select
                data-testid="consistency-filter-severity"
                className={inputClassName}
                value={severity}
                onChange={(e) => {
                  setSeverity(e.target.value as 'all' | 'error' | 'warning');
                }}
              >
                <option value="all">{t(lang, 'consistency.filterAll')}</option>
                <option value="error">{t(lang, 'consistency.errors')}</option>
                <option value="warning">{t(lang, 'consistency.warnings')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'consistency.filterCode')}
              <select
                data-testid="consistency-filter-code"
                className={inputClassName}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                }}
              >
                <option value="all">{t(lang, 'consistency.filterAll')}</option>
                {codes.map((c) => (
                  <option key={c} value={c}>
                    {c} ({data.summary.byCode[c]} {t(lang, 'consistency.findingUnit')} ·{' '}
                    {codeRowCount(data.rows, c)} {t(lang, 'ui.table.rows')})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                data-testid="consistency-only-diff"
                checked={onlyDiff}
                onChange={(e) => {
                  setOnlyDiff(e.target.checked);
                }}
              />
              {t(lang, 'consistency.onlyDiff')}
            </label>
            <span className="ml-auto flex gap-2">
              <Button
                data-testid="consistency-export-csv"

                onClick={() => {
                  void downloadConsistencyExport('csv').catch((err: unknown) => {
                    setError(err instanceof Error ? err.message : String(err));
                  });
                }}
              >
                {t(lang, 'consistency.exportCsv')}
              </Button>
              <Button
                data-testid="consistency-export-xlsx"

                onClick={() => {
                  void downloadConsistencyExport('xlsx').catch((err: unknown) => {
                    setError(err instanceof Error ? err.message : String(err));
                  });
                }}
              >
                {t(lang, 'consistency.exportXlsx')}
              </Button>
            </span>
          </div>
          {standalone.length > 0 && (
            <div
              data-testid="consistency-standalone-findings"
              className="mt-3 rounded-lg border border-line bg-warn-bg px-4 py-3 text-warn"
            >
              <h2 className="font-bold">
                {t(lang, 'consistency.standaloneTitle')} ({standalone.length})
              </h2>
              <ul className="mt-1 space-y-1">
                {standalone.map((f, i) => (
                  <li key={`${f.code}-${f.key}-${String(i)}`}>
                    <strong>
                      {f.severity} {f.code}
                    </strong>{' '}
                    {f.name}: {f.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.rows.length === 0 ? (
            <p data-testid="consistency-empty" className="mt-4">
              {t(lang, 'consistency.empty')}
            </p>
          ) : (
            <div data-testid="consistency-matrix">
              <DataTable
                rows={rows}
                columns={columns}
                rowId={(row) => row.key}
                lang={lang}
                height={420}
                testId="consistency-table"
                renderCell={(row, column) => {
                  if (column.id === 'entity') {
                    return (
                      <Button
                        variant="ghost"
                        data-testid={`consistency-row-${row.key}`}

                        onClick={() => {
                          setSelectedKey(row.key);
                        }}
                      >
                        {row.name}
                      </Button>
                    );
                  }
                  if (column.id.startsWith('set')) {
                    const set = column.id.slice(3) as ConsistencySetId;
                    const cell = row.cells[set];
                    const label =
                      cell === 'absent'
                        ? t(lang, 'consistency.absent')
                        : cell === 'missing'
                          ? t(lang, 'consistency.missing')
                          : cell === 'ok'
                            ? t(lang, 'consistency.ok')
                            : cell;
                    return (
                      <span data-testid={`consistency-cell-${row.key}-${set}`} title={label}>
                        {CELL_SYMBOL[cell]} {entityText(row.entities[set][0])}
                      </span>
                    );
                  }
                  return row.findings.map((f) => f.code).join(' ');
                }}
              />
            </div>
          )}
          {selected === null ? (
            data.rows.length > 0 && (
              <p className="mt-4 text-muted">{t(lang, 'consistency.select')}</p>
            )
          ) : (
            <div data-testid="consistency-detail" className="mt-4 rounded border border-line p-4">
              <h2 className="font-bold">
                {t(lang, 'consistency.detail')}: {selected.name}
              </h2>
              <div className="mt-2 grid gap-3 md:grid-cols-3">
                {SETS.map((set) => (
                  <div
                    key={set}
                    data-testid={`consistency-detail-${set}`}
                    className="rounded border border-line p-3"
                  >
                    <h3 className="font-semibold">
                      {t(lang, `consistency.set${set}`)} {CELL_SYMBOL[selected.cells[set]]}
                    </h3>
                    {selected.entities[set].length === 0 ? (
                      <p className="text-muted">
                        {selected.cells[set] === 'absent'
                          ? t(lang, 'consistency.absent')
                          : t(lang, 'consistency.missing')}
                      </p>
                    ) : (
                      <ul>
                        {selected.entities[set].map((e, i) => (
                          <li key={`${e.name}-${String(i)}`}>
                            <span className="font-mono text-sm">{entityText(e)}</span>
                            {e.file !== undefined && (
                              <span className="block text-sm text-muted">{e.file}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
              {selected.findings.length > 0 && (
                <ul className="mt-3 space-y-1" data-testid="consistency-detail-findings">
                  {selected.findings.map((f, i) => (
                    <li key={`${f.code}-${String(i)}`}>
                      <strong>
                        {f.severity} {f.code}
                      </strong>{' '}
                      [{f.sets.join('/') || 'F'}] {f.message}
                      {f.suggestion !== undefined && (
                        <span className="block text-muted">
                          {t(lang, 'consistency.suggestion')}: {f.suggestion}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {selected.suggestions.length > 0 && (
                <p className="mt-2 text-muted" data-testid="consistency-suggestions">
                  {t(lang, 'consistency.suggestion')}: {selected.suggestions.join('; ')}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
