// Màn `/p/:p/data/design-review` — @vcs/web (M6 §7.5, P6.1.5): danh
// sách finding DR-001…012 lọc mức/quy tắc/trạng thái/thiết bị, nhóm
// theo thiết bị, chi tiết bằng chứng hàng/cột C&E + gợi ý sửa, chấp
// nhận/thu hồi rủi ro (engineer, ghi tests/design-review.yaml + audit),
// xuất CSV/XLSX/JSON, DR-010/011 hiện "chưa chạy — M6.3" tường minh.
// Đủ 4 trạng thái; witness/instructor xem+xuất, trainee chặn registry.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { can } from '@vcs/schemas';
import {
  acceptDesignReview,
  downloadDesignReviewExport,
  fetchDesignReview,
  revokeDesignReview,
  type DesignReviewFindingView,
  type DesignReviewResponse,
} from '../api/data.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { DataTable } from '../ui/DataTable.js';
import type { DataColumn } from '../ui/data-table-core.js';

function equipmentOf(f: DesignReviewFindingView): string {
  return f.subject.equipment ?? f.subject.members?.join('+') ?? '—';
}

export default function DataDesignReviewView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  // role null = chưa nạp token (localhost engineer ngầm phía server);
  // server vẫn ép quyền từng API (OQ-511 tiền lệ topology).
  const canEdit = role === null || can(role, 'editDefinitions');
  const [data, setData] = useState<DesignReviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [severity, setSeverity] = useState<'all' | 'error' | 'warning'>('all');
  const [rule, setRule] = useState<string>('all');
  const [status, setStatus] = useState<'all' | 'open' | 'accepted'>('all');
  const [equipment, setEquipment] = useState<string>('all');
  const [groupByEquipment, setGroupByEquipment] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchDesignReview();
      setData(fresh);
      setError(null);
      const focus = new URLSearchParams(window.location.search).get('focus');
      if (focus !== null) {
        const hit = fresh.findings.find(
          (f) => f.key === focus || equipmentOf(f) === focus || f.rule === focus,
        );
        if (hit !== undefined) setSelectedKey(hit.key);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const equipments = useMemo(
    () =>
      data === null
        ? []
        : [...new Set(data.findings.map(equipmentOf))].sort(),
    [data],
  );
  const rows = useMemo(() => {
    if (data === null) return [];
    return data.findings.filter((f) => {
      if (severity !== 'all' && f.severity !== severity) return false;
      if (rule !== 'all' && f.rule !== rule) return false;
      if (status !== 'all' && f.status !== status) return false;
      if (equipment !== 'all' && equipmentOf(f) !== equipment) return false;
      return true;
    });
  }, [data, severity, rule, status, equipment]);
  const grouped = useMemo(() => {
    const map = new Map<string, DesignReviewFindingView[]>();
    for (const f of rows) {
      const list = map.get(equipmentOf(f)) ?? [];
      list.push(f);
      map.set(equipmentOf(f), list);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }, [rows]);
  const selected = data?.findings.find((f) => f.key === selectedKey) ?? null;
  const notRun = data?.rules.filter((r) => r.status === 'not-run') ?? [];

  const columns: DataColumn<DesignReviewFindingView>[] = [
    { id: 'rule', header: t(lang, 'designReview.rule'), accessor: (f) => `${f.rule} ${f.severity}`, width: 140 },
    { id: 'equipment', header: t(lang, 'designReview.equipment'), accessor: equipmentOf, width: 160 },
    { id: 'message', header: t(lang, 'designReview.message'), accessor: (f) => f.message, width: 520 },
    {
      id: 'status',
      header: t(lang, 'designReview.filterStatus'),
      accessor: (f) => t(lang, `designReview.status.${f.status}`),
      width: 180,
    },
  ];

  const runAction = async (fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try {
      await fn();
      setNote('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="data-design-review-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'designReview.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'designReview.staticOnly')}</p>
      {data === null && error === null && (
        <p role="status" data-testid="design-review-loading" className="mt-3">
          {t(lang, 'designReview.loading')}
        </p>
      )}
      {error !== null && (
        <div data-testid="design-review-error" className="mt-3">
          <p role="alert">
            {t(lang, 'designReview.error')}: {error}
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded border border-line px-4"
            onClick={() => void reload()}
          >
            {t(lang, 'designReview.retry')}
          </button>
        </div>
      )}
      {data !== null && (
        <>
          <p data-testid="design-review-summary" className="mt-2">
            {data.summary.total} {t(lang, 'designReview.summary')} {data.summary.open} ·{' '}
            {data.summary.accepted} {t(lang, 'designReview.accepted')} · {data.summary.errors}{' '}
            {t(lang, 'designReview.errors')} · {data.summary.warnings}{' '}
            {t(lang, 'designReview.warnings')}
          </p>
          <p className="mt-1 text-sm text-muted" data-testid="design-review-generated-from">
            {t(lang, 'designReview.generatedFrom')}: C&amp;E {data.generatedFrom.ce.file} (
            {data.generatedFrom.ce.causes}/{data.generatedFrom.ce.effects}/
            {data.generatedFrom.ce.cells}) · topology {data.generatedFrom.topology.file} (
            {data.generatedFrom.topology.nodes}/{data.generatedFrom.topology.edges}) ·{' '}
            {data.generatedFrom.equipment.file} ({data.generatedFrom.equipment.count}) ·{' '}
            {data.generatedFrom.tags.file} ({data.generatedFrom.tags.count}) ·{' '}
            {data.acceptancePath} ({data.generatedFrom.acceptance.count})
          </p>
          {notRun.length > 0 && (
            <div
              role="status"
              data-testid="design-review-not-run"
              className="mt-3 rounded border border-line p-3"
            >
              <strong>{t(lang, 'designReview.notRun')}:</strong>
              <ul className="mt-1">
                {notRun.map((r) => (
                  <li key={r.rule} data-testid={`design-review-not-run-${r.rule}`}>
                    {r.rule} — {r.reason ?? ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-1 text-sm text-muted" data-testid="design-review-sequence-note">
            {data.sequenceNote}
          </p>
          {!canEdit && (
            <p role="status" data-testid="design-review-readonly" className="mt-2 text-sm font-semibold">
              {t(lang, 'designReview.readOnly')}
            </p>
          )}
          {data.loadDiagnostics.length > 0 && (
            <details className="mt-3" data-testid="design-review-load-diagnostics">
              <summary className="min-h-11 cursor-pointer font-semibold">
                {t(lang, 'designReview.loadDiagnostics')} ({data.loadDiagnostics.length})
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
          {data.staleAcceptances.length > 0 && (
            <div className="mt-3 rounded border border-line p-3" data-testid="design-review-stale">
              <strong>{t(lang, 'designReview.stale')}</strong>
              <ul className="mt-1">
                {data.staleAcceptances.map((a, i) => (
                  <li key={`${a.rule}-${String(i)}`}>
                    {a.rule} {a.equipment ?? ''} — {a.note} ({a.acceptedBy})
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              {t(lang, 'designReview.filterSeverity')}
              <select
                data-testid="design-review-filter-severity"
                className="min-h-11 rounded border border-line bg-surface px-2"
                value={severity}
                onChange={(e) => {
                  setSeverity(e.target.value as 'all' | 'error' | 'warning');
                }}
              >
                <option value="all">{t(lang, 'designReview.filterAll')}</option>
                <option value="error">{t(lang, 'designReview.errors')}</option>
                <option value="warning">{t(lang, 'designReview.warnings')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'designReview.filterRule')}
              <select
                data-testid="design-review-filter-rule"
                className="min-h-11 rounded border border-line bg-surface px-2"
                value={rule}
                onChange={(e) => {
                  setRule(e.target.value);
                }}
              >
                <option value="all">{t(lang, 'designReview.filterAll')}</option>
                {data.rules.map((r) => (
                  <option key={r.rule} value={r.rule}>
                    {r.rule} ({r.findings}){r.status === 'not-run' ? ' — chưa chạy' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'designReview.filterStatus')}
              <select
                data-testid="design-review-filter-status"
                className="min-h-11 rounded border border-line bg-surface px-2"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as 'all' | 'open' | 'accepted');
                }}
              >
                <option value="all">{t(lang, 'designReview.filterAll')}</option>
                <option value="open">{t(lang, 'designReview.status.open')}</option>
                <option value="accepted">{t(lang, 'designReview.status.accepted')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'designReview.filterEquipment')}
              <select
                data-testid="design-review-filter-equipment"
                className="min-h-11 rounded border border-line bg-surface px-2"
                value={equipment}
                onChange={(e) => {
                  setEquipment(e.target.value);
                }}
              >
                <option value="all">{t(lang, 'designReview.filterAll')}</option>
                {equipments.map((eq) => (
                  <option key={eq} value={eq}>
                    {eq}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                data-testid="design-review-group"
                checked={groupByEquipment}
                onChange={(e) => {
                  setGroupByEquipment(e.target.checked);
                }}
              />
              {t(lang, 'designReview.groupByEquipment')}
            </label>
            <span className="ml-auto flex gap-2">
              {(['csv', 'xlsx', 'json'] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  data-testid={`design-review-export-${format}`}
                  className="min-h-11 rounded border border-line px-4 font-semibold"
                  onClick={() => {
                    void downloadDesignReviewExport(format).catch((err: unknown) => {
                      setError(err instanceof Error ? err.message : String(err));
                    });
                  }}
                >
                  {t(lang, `designReview.export${format === 'csv' ? 'Csv' : format === 'xlsx' ? 'Xlsx' : 'Json'}`)}
                </button>
              ))}
            </span>
          </div>
          {data.findings.length === 0 ? (
            <p data-testid="design-review-empty" className="mt-4">
              {t(lang, 'designReview.empty')}
            </p>
          ) : groupByEquipment ? (
            <div data-testid="design-review-grouped" className="mt-4 space-y-4">
              {grouped.map(([eq, list]) => (
                <div key={eq} data-testid={`design-review-group-${eq}`}>
                  <h2 className="font-bold">
                    {eq} ({list.length})
                  </h2>
                  <ul>
                    {list.map((f) => (
                      <li key={f.key}>
                        <button
                          type="button"
                          data-testid={`design-review-row-${f.rule}-${eq}`}
                          className="min-h-11 text-left font-semibold"
                          onClick={() => {
                            setSelectedKey(f.key);
                          }}
                        >
                          {f.rule} [{t(lang, `designReview.status.${f.status}`)}] {f.message}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <div data-testid="design-review-table-wrap">
              <DataTable
                rows={rows}
                columns={columns}
                rowId={(f) => f.key}
                lang={lang}
                height={420}
                testId="design-review-table"
                renderCell={(f, column) => {
                  if (column.id === 'rule') {
                    return (
                      <button
                        type="button"
                        data-testid={`design-review-row-${f.rule}-${equipmentOf(f)}`}
                        className="min-h-11 font-semibold"
                        onClick={() => {
                          setSelectedKey(f.key);
                        }}
                      >
                        {f.rule} {f.severity}
                      </button>
                    );
                  }
                  if (column.id === 'equipment') return equipmentOf(f);
                  if (column.id === 'message') return f.message;
                  return t(lang, `designReview.status.${f.status}`);
                }}
              />
            </div>
          )}
          {selected === null ? (
            data.findings.length > 0 && (
              <p className="mt-4 text-muted">{t(lang, 'designReview.select')}</p>
            )
          ) : (
            <div data-testid="design-review-detail" className="mt-4 rounded border border-line p-4">
              <h2 className="font-bold">
                {t(lang, 'designReview.detail')}: {selected.rule} · {equipmentOf(selected)} ·{' '}
                {t(lang, `designReview.status.${selected.status}`)}
              </h2>
              <p className="mt-2">{selected.message}</p>
              <h3 className="mt-3 font-semibold">{t(lang, 'designReview.evidence')}</h3>
              <ul data-testid="design-review-evidence">
                {selected.evidence.map((e, i) => (
                  <li key={`${e.source}-${String(i)}`}>
                    {e.detail}
                    {e.row !== undefined
                      ? ` (hàng ${String(e.row)}, cột ${String(e.col ?? '')}${e.file !== undefined ? `, ${e.file}` : ''})`
                      : ''}
                  </li>
                ))}
              </ul>
              <p className="mt-3">
                <strong>{t(lang, 'designReview.suggestion')}:</strong> {selected.suggestion}
              </p>
              {selected.acceptance !== undefined && (
                <p className="mt-2" data-testid="design-review-acceptance">
                  {t(lang, 'designReview.acceptedBy')} {selected.acceptance.acceptedBy} ·{' '}
                  {selected.acceptance.acceptedAt} — {selected.acceptance.note}
                </p>
              )}
              {canEdit && selected.status === 'open' && (
                <div className="mt-3">
                  <label className="flex flex-col gap-1">
                    {t(lang, 'designReview.note')}
                    <textarea
                      data-testid="design-review-note"
                      className="min-h-11 rounded border border-line bg-surface px-3 py-2"
                      value={note}
                      placeholder={t(lang, 'designReview.notePlaceholder')}
                      onChange={(e) => {
                        setNote(e.target.value);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    data-testid="design-review-accept"
                    disabled={busy || note.trim() === ''}
                    className="mt-2 min-h-11 rounded border border-line px-4 font-semibold disabled:opacity-50"
                    onClick={() => {
                      void runAction(() => acceptDesignReview(selected.key, note.trim()));
                    }}
                  >
                    {t(lang, 'designReview.acceptConfirm')}
                  </button>
                </div>
              )}
              {canEdit && selected.status === 'accepted' && (
                <button
                  type="button"
                  data-testid="design-review-revoke"
                  disabled={busy}
                  className="mt-3 min-h-11 rounded border border-line px-4 font-semibold disabled:opacity-50"
                  onClick={() => {
                    void runAction(() => revokeDesignReview(selected.key));
                  }}
                >
                  {t(lang, 'designReview.revoke')}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
