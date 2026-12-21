// Màn `/p/:p/verify/runs/:id` — @vcs/web (M6 §9.6, P6.3.5): chi tiết
// run, tests, expectations, tải artifact results/report/junit, rerun.
import { useCallback, useEffect, useState } from 'react';
import {
  downloadRunArtifact,
  fetchRunDetail,
  pollJob,
  rerunFailed,
  type VerifyRunDetailDto,
} from '../api/verify-runs.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { StatusBadge, fmtTime } from './verify-runs-shared.js';

export default function VerifyRunDetailView({ lang, projectId, params, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canRun = role === 'engineer' || role === 'instructor';
  const id = params['id'] ?? '';
  const [detail, setDetail] = useState<VerifyRunDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setDetail(await fetchRunDetail(id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function onRerun(): Promise<void> {
    setBusy(true);
    try {
      const job = await rerunFailed(id);
      await pollJob(job.jobId);
      if (projectId !== null) navigate(`/p/${projectId}/verify/runs/${encodeURIComponent(job.runId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const run = detail?.run;
  const hasFailed = (detail?.tests ?? []).some(
    (x) => x.status === 'FAIL' || x.status === 'ERROR',
  );

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-run-detail-view">
      <button
        type="button"
        className="min-h-11 rounded border border-line px-3"
        onClick={() => {
          if (projectId !== null) navigate(`/p/${projectId}/verify/runs`);
        }}
      >
        {t(lang, 'verify.runDetail.back')}
      </button>
      <h1 data-route-focus className="mt-3 text-xl font-bold">
        {t(lang, 'verify.runDetail.title')} — {id}
      </h1>
      {detail === null && error === null && (
        <p role="status" className="mt-3">
          {t(lang, 'verify.runs.loading')}
        </p>
      )}
      {error !== null && (
        <p role="alert" className="mt-3" data-testid="verify-run-detail-error">
          {t(lang, 'verify.runs.error')}: {error}
        </p>
      )}
      {detail !== null && run !== undefined && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="verify-run-detail-meta">
            <StatusBadge status={run.status} />
            {run.gateVerdict !== undefined && <StatusBadge status={run.gateVerdict} />}
            <span className="text-sm">
              {fmtTime(run.started)} → {fmtTime(run.ended)} · set {(run.setIds ?? []).join(', ') || '-'} ·{' '}
              {run.actor ?? '-'} · {run.source ?? 'live'} · seed {String(run.seed ?? '-')} ·{' '}
              {run.controllerMode ?? '-'}
            </span>
          </div>
          <p className="mt-1 break-all text-xs">
            resultsHash {run.resultsHash ?? '-'} · projectHash {run.projectHash ?? '-'} · git{' '}
            {run.gitCommit ?? '-'}{run.gitDirty === true ? ' (dirty)' : ''}
            {run.summary?.rerunOf !== undefined ? ` · rerunOf ${run.summary.rerunOf}` : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 rounded border border-line px-4"
              onClick={() => void downloadRunArtifact(id, 'results')}
            >
              {t(lang, 'verify.runDetail.downloadResults')}
            </button>
            <button
              type="button"
              className="min-h-11 rounded border border-line px-4"
              onClick={() => void downloadRunArtifact(id, 'report')}
            >
              {t(lang, 'verify.runDetail.downloadReport')}
            </button>
            <button
              type="button"
              className="min-h-11 rounded border border-line px-4"
              data-testid="verify-run-detail-junit"
              onClick={() => void downloadRunArtifact(id, 'junit')}
            >
              {t(lang, 'verify.runDetail.downloadJunit')}
            </button>
            {canRun && hasFailed && (
              <button
                type="button"
                className="min-h-11 rounded border border-line px-4"
                data-testid="verify-run-detail-rerun"
                disabled={busy}
                onClick={() => void onRerun()}
              >
                {t(lang, 'verify.runs.rerunFailed')}
              </button>
            )}
          </div>

          <h2 className="mt-6 text-lg font-semibold">{t(lang, 'verify.runDetail.tests')}</h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="verify-run-detail-tests">
              <thead>
                <tr>
                  <th className="py-2 pr-2">Test</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colStatus')}</th>
                  <th className="py-2 pr-2">sim ms</th>
                  <th className="py-2 pr-2">wall ms</th>
                  <th className="py-2 pr-2">File</th>
                </tr>
              </thead>
              <tbody>
                {detail.tests.map((test) => (
                  <tr key={test.testId} className="border-t border-line">
                    <td className="py-2 pr-2">{test.testId}</td>
                    <td className="py-2 pr-2">
                      <StatusBadge status={test.status} />
                    </td>
                    <td className="py-2 pr-2">{String(test.simMs ?? '-')}</td>
                    <td className="py-2 pr-2">{String(test.wallMs ?? '-')}</td>
                    <td className="py-2 pr-2">{test.file ?? test.suite ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="mt-6 text-lg font-semibold">
            {t(lang, 'verify.runDetail.expectations')}
          </h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="verify-run-detail-expectations">
              <thead>
                <tr>
                  <th className="py-2 pr-2">Test</th>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colStatus')}</th>
                  <th className="py-2 pr-2">Expr</th>
                  <th className="py-2 pr-2">armed/deadline/resolved</th>
                  <th className="py-2 pr-2">timeTo ms</th>
                </tr>
              </thead>
              <tbody>
                {detail.expectations.map((e) => (
                  <tr key={`${e.testId}-${String(e.idx)}`} className="border-t border-line">
                    <td className="py-2 pr-2">{e.testId}</td>
                    <td className="py-2 pr-2">{String(e.idx)}</td>
                    <td className="py-2 pr-2">
                      <StatusBadge status={e.status} />
                    </td>
                    <td className="py-2 pr-2">{e.expr ?? e.kind ?? '-'}</td>
                    <td className="py-2 pr-2">
                      {String(e.armedMs ?? '-')} / {String(e.deadlineMs ?? '-')} /{' '}
                      {String(e.resolvedMs ?? '-')}
                    </td>
                    <td className="py-2 pr-2">{String(e.timeToMs ?? '-')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
