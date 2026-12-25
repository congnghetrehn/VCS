// Màn `/p/:p/verify/compare?a=&b=` — @vcs/web (M6 §9.6, P6.3.5).
import { useCallback, useEffect, useState } from 'react';
import { compareRuns, fetchRuns, type CompareResultDto } from '../api/verify-runs.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { StatusBadge } from '../ui/StatusBadge.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';

export default function VerifyCompareView({ lang, projectId }: RouteViewProps) {
  const query = new URLSearchParams(window.location.search);
  const [a, setA] = useState(query.get('a') ?? '');
  const [b, setB] = useState(query.get('b') ?? '');
  const [runIds, setRunIds] = useState<string[]>([]);
  const [result, setResult] = useState<CompareResultDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(async (runA: string, runB: string) => {
    if (runA === '' || runB === '') return;
    try {
      setResult(await compareRuns(runA, runB));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void fetchRuns({ limit: 100 })
      .then((page) => { setRunIds(page.items.map((r) => r.id)); })
      .catch(() => undefined);
    const qa = query.get('a');
    const qb = query.get('b');
    if (qa !== null && qb !== null) void apply(qa, qb);
    // Chỉ nạp lần đầu theo query.
  }, [projectId]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-compare-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.compare.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.compare.subtitle')}</p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="text-sm">
          {t(lang, 'verify.compare.runA')}
          <select
            data-testid="verify-compare-a"
            className="ml-2 min-h-11 max-w-72 rounded border border-line px-2"
            value={a}
            onChange={(e) => { setA(e.target.value); }}
          >
            <option value="">-</option>
            {runIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {t(lang, 'verify.compare.runB')}
          <select
            data-testid="verify-compare-b"
            className="ml-2 min-h-11 max-w-72 rounded border border-line px-2"
            value={b}
            onChange={(e) => { setB(e.target.value); }}
          >
            <option value="">-</option>
            {runIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <Button
          data-testid="verify-compare-apply"
          
          disabled={a === '' || b === ''}
          onClick={() => void apply(a, b)}
        >
          {t(lang, 'verify.compare.apply')}
        </Button>
      </div>
      {error !== null && (
        <Alert level="error" lang={lang} testId="verify-compare-error">
          {t(lang, 'verify.runs.error')}: {error}
        </Alert>
      )}
      {result !== null && (
        <>
          <div className="mt-4 flex flex-wrap gap-2" data-testid="verify-compare-counts">
            {Object.entries(result.counts).map(([k, v]) => (
              <span key={k} className="rounded border border-line px-2 py-1 text-sm">
                {k}: {String(v)}
              </span>
            ))}
          </div>
          {result.metaDiff.length > 0 && (
            <div className="mt-3 text-sm" data-testid="verify-compare-meta">
              <h2 className="font-semibold">{t(lang, 'verify.compare.metaDiff')}</h2>
              <ul>
                {result.metaDiff.map((m) => (
                  <li key={m.field}>
                    {m.field}: {m.a || '-'} → {m.b || '-'}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.coverageDelta.length > 0 && (
            <div className="mt-3 text-sm" data-testid="verify-compare-coverage">
              <h2 className="font-semibold">{t(lang, 'verify.compare.coverageDelta')}</h2>
              <ul>
                {result.coverageDelta.map((c) => (
                  <li key={c.kind}>
                    {c.kind}: {c.a === null ? 'noData' : `${c.a.toFixed(1)}%`} →{' '}
                    {c.b === null ? 'noData' : `${c.b.toFixed(1)}%`}
                    {c.delta !== null ? ` (${c.delta >= 0 ? '+' : ''}${c.delta.toFixed(1)})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="verify-compare-table">
              <thead>
                <tr>
                  <th className="py-2 pr-2">Test</th>
                  <th className="py-2 pr-2">{t(lang, 'verify.runs.colStatus')}</th>
                  <th className="py-2 pr-2">A → B</th>
                  <th className="py-2 pr-2">Δ sim ms</th>
                  <th className="py-2 pr-2">Δ wall ms</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.testId} className="border-t border-line">
                    <td className="py-2 pr-2">{row.testId}</td>
                    <td className="py-2 pr-2">
                      <StatusBadge lang={lang} status={row.category} />
                    </td>
                    <td className="py-2 pr-2">
                      {row.statusA ?? '-'} → {row.statusB ?? '-'}
                    </td>
                    <td className="py-2 pr-2">{String(row.simMsDelta ?? '-')}</td>
                    <td className="py-2 pr-2">{String(row.wallMsDelta ?? '-')}</td>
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
