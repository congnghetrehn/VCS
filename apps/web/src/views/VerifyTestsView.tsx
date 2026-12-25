// Màn `/p/:p/verify/tests` V5 — @vcs/web (M6 §9.6, P6.3.5): kết quả
// gần nhất từng test + badge flaky, link sang run/builder.
import { useCallback, useEffect, useState } from 'react';
import { fetchTestsSummary, type TestSummaryItem } from '../api/verify-runs.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { fmtTime } from '../format.js';
import { StatusBadge } from '../ui/StatusBadge.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';

export default function VerifyTestsView({ lang, projectId, navigate }: RouteViewProps) {
  const [items, setItems] = useState<TestSummaryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setItems((await fetchTestsSummary()).items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-tests-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.tests.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.tests.subtitle')}</p>
      {error !== null && (
        <Alert level="error" lang={lang} testId="verify-tests-error">
          {t(lang, 'verify.runs.error')}: {error}
        </Alert>
      )}
      {items === null && error === null && (
        <p role="status" className="mt-3">
          {t(lang, 'verify.runs.loading')}
        </p>
      )}
      {items !== null && items.length === 0 && (
        <p className="mt-3" data-testid="verify-tests-empty">
          {t(lang, 'verify.tests.empty')}
        </p>
      )}
      {items !== null && items.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="verify-tests-table">
            <thead>
              <tr>
                <th className="py-2 pr-2">{t(lang, 'verify.tests.colTest')}</th>
                <th className="py-2 pr-2">{t(lang, 'verify.tests.colLatest')}</th>
                <th className="py-2 pr-2">{t(lang, 'verify.tests.colRun')}</th>
                <th className="py-2 pr-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.testId} className="border-t border-line">
                  <td className="py-2 pr-2">
                    {item.testId}{' '}
                    {item.flaky && <StatusBadge lang={lang} status={t(lang, 'verify.tests.flaky')} />}
                  </td>
                  <td className="py-2 pr-2">
                    <StatusBadge lang={lang} status={item.status} /> {fmtTime(item.started)}
                  </td>
                  <td className="py-2 pr-2">{item.runId}</td>
                  <td className="py-2 pr-2">
                    <Button
                      
                      onClick={() => {
                        if (projectId !== null) {
                          navigate(
                            `/p/${projectId}/verify/runs/${encodeURIComponent(item.runId)}`,
                          );
                        }
                      }}
                    >
                      {t(lang, 'verify.runs.open')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
