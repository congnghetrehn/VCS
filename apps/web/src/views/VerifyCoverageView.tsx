// Màn `/p/:p/verify/coverage` — @vcs/web (M6 §9.5, P6.3.3): gauge 7
// loại tách lớp dự kiến (phân tích tĩnh) / chứng minh (PASS thật khớp
// generated.hash), vạch ngưỡng verify.yaml xét lớp chứng minh, dưới
// ngưỡng chỉ cảnh báo VF-W003 (cổng chặn P6.3.5). Alarm noData hiện
// phase mở, không 0% gây hiểu nhầm. Drill-down mục chưa phủ + nút
// sinh-test-để-phủ mở wizard V3 với hint; xuất CSV/XLSX.

import { useCallback, useEffect, useState } from 'react';
import {
  downloadCoverage,
  fetchCoverage,
  type CoverageResponse,
} from '../api/verify-generate.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';

export default function VerifyCoverageView({ lang, projectId }: RouteViewProps) {
  const [data, setData] = useState<CoverageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openKind, setOpenKind] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchCoverage();
      setData(fresh);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  async function runExport(format: 'csv' | 'xlsx'): Promise<void> {
    setExportError(null);
    try {
      await downloadCoverage(format);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    }
  }

  function generateToCover(hint: {
    source: string;
    templateId?: string;
    equipmentId?: string;
    sequenceId?: string;
  }): void {
    if (projectId === null) return;
    const q = new URLSearchParams({ source: hint.source });
    if (hint.templateId !== undefined) q.set('template', hint.templateId);
    if (hint.equipmentId !== undefined) q.set('equipment', hint.equipmentId);
    if (hint.sequenceId !== undefined) q.set('sequence', hint.sequenceId);
    window.location.assign(`/p/${projectId}/verify/generate?${q.toString()}`);
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-coverage-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.coverage.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.coverage.subtitle')}</p>

      {data === null && error === null && (
        <p role="status" data-testid="verify-coverage-loading" className="mt-3">
          {t(lang, 'verify.coverage.loading')}
        </p>
      )}
      {error !== null && (
        <div data-testid="verify-coverage-error" className="mt-3">
          <p role="alert">
            {t(lang, 'verify.coverage.error')}: {error}
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded border border-line px-4"
            onClick={() => void reload()}
          >
            {t(lang, 'verify.coverage.retry')}
          </button>
        </div>
      )}

      {data !== null && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="verify-coverage-export-csv"
              className="min-h-11 rounded border border-line px-4"
              onClick={() => void runExport('csv')}
            >
              {t(lang, 'verify.coverage.exportCsv')}
            </button>
            <button
              type="button"
              data-testid="verify-coverage-export-xlsx"
              className="min-h-11 rounded border border-line px-4"
              onClick={() => void runExport('xlsx')}
            >
              {t(lang, 'verify.coverage.exportXlsx')}
            </button>
          </div>
          {exportError !== null && (
            <p role="alert" className="mt-2 text-sm">
              {exportError}
            </p>
          )}
          <p className="mt-3 text-sm" data-testid="verify-coverage-evidence">
            {t(lang, 'verify.coverage.evidence')}: {String(data.evidence.files)} file ·{' '}
            {t(lang, 'verify.coverage.passTests')} {String(data.evidence.passTests)} ·{' '}
            {t(lang, 'verify.coverage.staleTests')} {String(data.evidence.staleTests)}
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {data.kinds.map((kind) => {
              const uncovered = kind.items.filter((item) => !item.proven);
              return (
                <div
                  key={kind.kind}
                  className="rounded border border-line p-4"
                  data-testid={`verify-coverage-${kind.kind}`}
                >
                  <h2 className="font-bold">
                    {t(lang, `verify.coverage.kind.${kind.kind}`)}
                  </h2>
                  {kind.noData ? (
                    <p className="mt-2 text-sm" data-testid={`verify-coverage-nodata-${kind.kind}`}>
                      {t(lang, 'verify.coverage.noData')} ·{' '}
                      {t(lang, 'verify.generate.opensAt')} {kind.unavailablePhase}
                    </p>
                  ) : (
                    <>
                      <div className="mt-2 text-sm">
                        {t(lang, 'verify.coverage.projected')}: {String(kind.projected)}/
                        {String(kind.total)} ({String(kind.projectedPct)}%)
                      </div>
                      <div
                        className="mt-1 h-3 rounded border border-line"
                        role="img"
                        aria-label={`${t(lang, 'verify.coverage.projected')} ${String(kind.projectedPct)}%`}
                      >
                        <div
                          className="h-full bg-current opacity-40"
                          style={{ width: `${String(kind.projectedPct ?? 0)}%` }}
                        />
                      </div>
                      <div className="mt-2 text-sm">
                        {t(lang, 'verify.coverage.proven')}: {String(kind.proven)}/
                        {String(kind.total)} ({String(kind.provenPct)}%)
                        {kind.threshold !== undefined &&
                          ` · ${t(lang, 'verify.coverage.threshold')} ${String(kind.threshold)}%`}
                      </div>
                      <div
                        className="relative mt-1 h-3 rounded border border-line"
                        role="img"
                        aria-label={`${t(lang, 'verify.coverage.proven')} ${String(kind.provenPct)}%`}
                      >
                        <div
                          className="h-full bg-current"
                          style={{ width: `${String(kind.provenPct ?? 0)}%` }}
                        />
                        {kind.threshold !== undefined && (
                          <div
                            className="absolute top-0 h-full w-0.5 bg-notice-error-border"
                            style={{ left: `${String(kind.threshold)}%` }}
                          />
                        )}
                      </div>
                      {kind.belowThreshold && (
                        <p
                          className="mt-2 text-sm font-bold"
                          data-testid={`verify-coverage-below-${kind.kind}`}
                        >
                          VF-W003 · {t(lang, 'verify.coverage.below')}
                        </p>
                      )}
                      {kind.unbound !== undefined && kind.unbound > 0 && (
                        <p className="mt-1 text-sm">
                          {String(kind.unbound)} {t(lang, 'verify.coverage.unbound')}
                        </p>
                      )}
                      <button
                        type="button"
                        data-testid={`verify-coverage-drill-${kind.kind}`}
                        className="mt-3 min-h-11 rounded border border-line px-3 text-sm"
                        aria-expanded={openKind === kind.kind}
                        onClick={() => {
                          setOpenKind(openKind === kind.kind ? null : kind.kind);
                        }}
                      >
                        {t(lang, 'verify.coverage.drilldown')} ({String(uncovered.length)})
                      </button>
                      {openKind === kind.kind && (
                        <ul
                          className="mt-2 max-h-72 overflow-y-auto text-sm"
                          data-testid={`verify-coverage-items-${kind.kind}`}
                        >
                          {uncovered.map((item) => (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-center gap-2 py-1"
                            >
                              <span>
                                {item.label}
                                {item.detail !== undefined ? ` — ${item.detail}` : ''} ·{' '}
                                {t(lang, 'verify.coverage.projected')}:{' '}
                                {item.projected ? '✓' : '✗'}
                              </span>
                              {item.generate !== undefined && (
                                <button
                                  type="button"
                                  data-testid={`verify-coverage-generate-${item.id}`}
                                  className="min-h-11 rounded border border-line px-2 text-xs"
                                  onClick={() => {
                                    if (item.generate !== undefined) {
                                      generateToCover(item.generate);
                                    }
                                  }}
                                >
                                  {t(lang, 'verify.coverage.generateToCover')}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {data.diagnostics.length > 0 && (
            <div className="mt-4" data-testid="verify-coverage-diagnostics">
              <ul className="text-sm">
                {data.diagnostics.map((d) => (
                  <li key={`${d.code}:${d.message}`}>
                    {d.severity} {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
