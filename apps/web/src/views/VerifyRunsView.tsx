// Màn `/p/:p/verify/runs` V6 — @vcs/web (M6 §9.6, P6.3.5): danh sách
// run persist lọc set/status + cursor, chạy set, rerun failed, xóa
// (engineer confirm), chọn 2 run so sánh.
import { useCallback, useEffect, useState } from 'react';
import {
  deleteRun,
  fetchRuns,
  pollJob,
  rerunFailed,
  startRun,
  type VerifyRunDto,
} from '../api/verify-runs.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { StatusBadge, fmtTime } from './verify-runs-shared.js';

export default function VerifyRunsView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canRun = role === 'engineer' || role === 'instructor';
  const canDelete = role === 'engineer';
  const [items, setItems] = useState<VerifyRunDto[] | null>(null);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setFilter, setSetFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [setToRun, setSetToRun] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  const reload = useCallback(async () => {
    try {
      const page = await fetchRuns({ setId: setFilter, status: statusFilter, limit: 50 });
      setItems(page.items);
      setTotal(page.total);
      setNextCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [setFilter, statusFilter]);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  async function loadMore(): Promise<void> {
    if (nextCursor === null) return;
    const page = await fetchRuns({
      setId: setFilter,
      status: statusFilter,
      cursor: nextCursor,
      limit: 50,
    });
    setItems((prev) => [...(prev ?? []), ...page.items]);
    setNextCursor(page.nextCursor);
  }

  async function runSet(): Promise<void> {
    if (setToRun.trim() === '') return;
    setBusy(true);
    setNotice(null);
    try {
      const job = await startRun({ setIds: [setToRun.trim()] });
      setNotice(`${t(lang, 'verify.runs.jobStarted')} ${job.jobId} · run ${job.runId}`);
      await pollJob(job.jobId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRerun(id: string): Promise<void> {
    setBusy(true);
    try {
      const job = await rerunFailed(id);
      await pollJob(job.jobId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string): Promise<void> {
    if (!window.confirm(t(lang, 'verify.runs.deleteConfirm'))) return;
    try {
      await deleteRun(id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function togglePick(id: string): void {
    setPicked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id],
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-runs-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.runs.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.runs.subtitle')}</p>
      {!canRun && <p className="mt-1 text-sm">{t(lang, 'verify.runs.readOnly')}</p>}

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="text-sm">
          {t(lang, 'verify.runs.filterSet')}
          <input
            data-testid="verify-runs-filter-set"
            className="ml-2 min-h-11 rounded border border-line px-2"
            value={setFilter}
            onChange={(e) => { setSetFilter(e.target.value); }}
          />
        </label>
        <label className="text-sm">
          {t(lang, 'verify.runs.filterStatus')}
          <select
            data-testid="verify-runs-filter-status"
            className="ml-2 min-h-11 rounded border border-line px-2"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); }}
          >
            <option value="">{t(lang, 'verify.runs.all')}</option>
            <option value="done">done</option>
            <option value="running">running</option>
            <option value="cancelled">cancelled</option>
            <option value="error">error</option>
          </select>
        </label>
        {canRun && (
          <>
            <label className="text-sm">
              {t(lang, 'verify.runs.runSet')}
              <input
                data-testid="verify-runs-set-input"
                className="ml-2 min-h-11 rounded border border-line px-2"
                placeholder={t(lang, 'verify.runs.setPlaceholder')}
                value={setToRun}
                onChange={(e) => { setSetToRun(e.target.value); }}
              />
            </label>
            <button
              type="button"
              data-testid="verify-runs-run-set"
              className="min-h-11 rounded border border-line px-4"
              disabled={busy || setToRun.trim() === ''}
              onClick={() => void runSet()}
            >
              {t(lang, 'verify.runs.runSet')}
            </button>
          </>
        )}
        <button
          type="button"
          data-testid="verify-runs-compare"
          className="min-h-11 rounded border border-line px-4"
          disabled={picked.length !== 2 || projectId === null}
          onClick={() => {
            if (projectId !== null && picked.length === 2) {
              navigate(
                `/p/${projectId}/verify/compare?a=${encodeURIComponent(picked[0] as string)}&b=${encodeURIComponent(picked[1] as string)}`,
              );
            }
          }}
        >
          {t(lang, 'verify.runs.compare')} ({String(picked.length)}/2)
        </button>
      </div>
      <p className="mt-1 text-xs">{t(lang, 'verify.runs.comparePick')}</p>
      {notice !== null && (
        <p role="status" className="mt-2 text-sm" data-testid="verify-runs-notice">
          {notice}
        </p>
      )}
      {error !== null && (
        <div className="mt-3" data-testid="verify-runs-error">
          <p role="alert">
            {t(lang, 'verify.runs.error')}: {error}
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded border border-line px-4"
            onClick={() => void reload()}
          >
            {t(lang, 'verify.runs.retry')}
          </button>
        </div>
      )}
      {items === null && error === null && (
        <p role="status" className="mt-3" data-testid="verify-runs-loading">
          {t(lang, 'verify.runs.loading')}
        </p>
      )}
      {items !== null && items.length === 0 && (
        <p className="mt-3" data-testid="verify-runs-empty">
          {t(lang, 'verify.runs.empty')}
        </p>
      )}
      {items !== null && items.length > 0 && (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="verify-runs-table">
              <thead>
                <tr>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.compare')}</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colStarted')}</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colStatus')}</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colSet')}</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colResult')}</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colGate')}</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colActor')}</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colSource')}</th>
                  <th className="py-2 pr-2" />
                </tr>
              </thead>
              <tbody>
                {items.map((run) => (
                  <tr key={run.id} className="border-t border-line" data-testid={`verify-run-row-${run.id}`}>
                    <td className="py-2 pr-2">
                      <input
                        type="checkbox"
                        aria-label={`${t(lang, 'verify.runs.compare')} ${run.id}`}
                        checked={picked.includes(run.id)}
                        onChange={() => { togglePick(run.id); }}
                      />
                    </td>
                    <td className="py-2 pr-2">{fmtTime(run.started)}</td>
                    <td className="py-2 pr-2">
                      <StatusBadge status={run.status} />
                    </td>
                    <td className="py-2 pr-2">{(run.setIds ?? []).join(', ') || '-'}</td>
                    <td className="py-2 pr-2">
                      {run.summary !== undefined
                        ? `${String(run.summary.pass)}/${String(run.summary.total)} PASS · ${String(run.summary.fail)} FAIL`
                        : '-'}
                    </td>
                    <td className="py-2 pr-2">
                      {run.gateVerdict !== undefined ? (
                        <StatusBadge status={run.gateVerdict} />
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-2 pr-2">{run.actor ?? '-'}</td>
                    <td className="py-2 pr-2">{run.source ?? 'live'}</td>
                    <td className="py-2 pr-2">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          className="min-h-11 rounded border border-line px-3"
                          onClick={() => {
                            if (projectId !== null) {
                              navigate(`/p/${projectId}/verify/runs/${encodeURIComponent(run.id)}`);
                            }
                          }}
                        >
                          {t(lang, 'verify.runs.open')}
                        </button>
                        {canRun && (run.summary?.fail ?? 0) + (run.summary?.error ?? 0) > 0 && (
                          <button
                            type="button"
                            className="min-h-11 rounded border border-line px-3"
                            disabled={busy}
                            onClick={() => void onRerun(run.id)}
                          >
                            {t(lang, 'verify.runs.rerunFailed')}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="min-h-11 rounded border border-line px-3"
                            onClick={() => void onDelete(run.id)}
                          >
                            {t(lang, 'verify.runs.delete')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm">
            {String(items.length)}/{String(total)}
          </p>
          {nextCursor !== null && (
            <button
              type="button"
              className="mt-2 min-h-11 rounded border border-line px-4"
              onClick={() => void loadMore()}
            >
              {t(lang, 'verify.runs.loadMore')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
