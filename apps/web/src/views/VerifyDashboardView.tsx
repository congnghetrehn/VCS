// Màn `/p/:p/verify/dashboard` — @vcs/web (M6 §9.6, P6.3.5): thẻ
// gate/pass-rate/coverage/flaky/run gần nhất, Run gate + đánh giá,
// trend uPlot (TraceChart), panel waiver (engineer).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createWaiver,
  evaluateGate,
  fetchDashboard,
  fetchTrend,
  fetchWaivers,
  pollJob,
  revokeWaiver,
  runGate,
  type GateEvaluationDto,
  type GateWaiverDto,
  type TrendPointDto,
  type VerifyDashboardDto,
} from '../api/verify-runs.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { TraceChart } from '../run/TraceChart.js';
import { useShellStore } from '../shell/shell-store.js';
import { chartColor } from '../ui/tokens.js';
import { fmtTime } from '../format.js';
import { StatusBadge } from '../ui/StatusBadge.js';
import { ClipboardCheck, Play } from 'lucide-react';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';

export default function VerifyDashboardView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canRun = role === 'engineer' || role === 'instructor';
  const canWaive = role === 'engineer';
  const [data, setData] = useState<VerifyDashboardDto | null>(null);
  const [trend, setTrend] = useState<TrendPointDto[]>([]);
  const [waivers, setWaivers] = useState<GateWaiverDto[]>([]);
  const [evaluation, setEvaluation] = useState<GateEvaluationDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scopeKind, setScopeKind] = useState<'coverage' | 'set' | 'test'>('set');
  const [scopeKey, setScopeKey] = useState('');
  const [reason, setReason] = useState('');
  const [expires, setExpires] = useState('');

  const reload = useCallback(async () => {
    try {
      const [dash, trendRes, waiverRes] = await Promise.all([
        fetchDashboard(),
        fetchTrend(),
        fetchWaivers(),
      ]);
      setData(dash);
      setTrend(trendRes.points);
      setWaivers(waiverRes.items);
      setEvaluation(dash.gate);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  async function onRunGate(): Promise<void> {
    setBusy(true);
    try {
      const job = await runGate();
      await pollJob(job.jobId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onEvaluate(): Promise<void> {
    setBusy(true);
    try {
      setEvaluation(await evaluateGate());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCreateWaiver(): Promise<void> {
    setBusy(true);
    try {
      await createWaiver({
        scopeKind,
        scopeKey: scopeKey.trim(),
        reason: reason.trim(),
        ...(expires.trim() !== '' ? { expires: new Date(expires).toISOString() } : {}),
      });
      setScopeKey('');
      setReason('');
      setExpires('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: string): Promise<void> {
    const why = window.prompt(t(lang, 'verify.dashboard.waiverReason'));
    if (why === null || why.trim() === '') return;
    try {
      await revokeWaiver(id, why.trim());
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const signals = useMemo(
    () => [
      {
        id: 'passRate',
        label: 'pass-rate %',
        color: chartColor(5),
        stepped: false,
        points: trend
          .map((p, i) => ({ t: i * 1000, v: p.passRate === null ? null : p.passRate * 100 }))
          .filter((p): p is { t: number; v: number } => p.v !== null),
      },
      {
        id: 'coverage',
        label: 'coverage %',
        color: chartColor(0),
        stepped: false,
        points: trend
          .map((p, i) => {
            const vals = Object.values(p.coverage).filter(
              (v): v is number => typeof v === 'number',
            );
            return {
              t: i * 1000,
              v: vals.length === 0 ? null : vals.reduce((a, b) => a + b, 0) / vals.length,
            };
          })
          .filter((p): p is { t: number; v: number } => p.v !== null),
      },
      {
        id: 'duration',
        label: 'wall s',
        color: chartColor(13),
        axis: 'duration',
        stepped: false,
        points: trend.map((p, i) => ({ t: i * 1000, v: p.wallMs / 1000 })),
      },
    ],
    [trend],
  );

  const gate = evaluation ?? data?.gate;

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-dashboard-view">
      <p className="text-[11px] font-bold tracking-wider text-group-verify uppercase">
        {t(lang, 'menu.group.verify')}
      </p>
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.dashboard.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.dashboard.subtitle')}</p>
      {error !== null && (
        <Alert level="error" lang={lang} testId="verify-dashboard-error">
          {t(lang, 'verify.runs.error')}: {error}
        </Alert>
      )}
      {data === null && error === null && (
        <p role="status" className="mt-3">
          {t(lang, 'verify.runs.loading')}
        </p>
      )}
      {data !== null && gate !== undefined && (
        <>
          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border border-line p-4" data-testid="verify-dashboard-gate">
              <h2 className="text-sm font-semibold">{t(lang, 'verify.dashboard.gate')}</h2>
              <p className="mt-2">
                <StatusBadge lang={lang} status={gate.verdict} />{' '}
                <span className="text-sm">mode {gate.mode}</span>
              </p>
              <ul className="mt-2 text-sm">
                {gate.items.map((item, i) => (
                  <li key={`${item.kind}-${item.key}-${String(i)}`}>
                    <StatusBadge lang={lang} status={item.status} /> {item.kind}:{item.key} — {item.reasons.join('; ')}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                {canRun && (
                  <Button variant="primary"
                    data-testid="verify-dashboard-run-gate"
                    
                    disabled={busy}
                    onClick={() => void onRunGate()}
                  >
                    <Play aria-hidden="true" size={16} />
                    {t(lang, 'verify.dashboard.runGate')}
                  </Button>
                )}
                <Button variant={canRun ? 'secondary' : 'primary'}
                  data-testid="verify-dashboard-evaluate"
                  
                  disabled={busy}
                  onClick={() => void onEvaluate()}
                >
                  <ClipboardCheck aria-hidden="true" size={16} />
                  {t(lang, 'verify.dashboard.evaluate')}
                </Button>
              </div>
            </div>
            <div className="rounded border border-line p-4" data-testid="verify-dashboard-passrate">
              <h2 className="text-sm font-semibold">{t(lang, 'verify.dashboard.passRate')}</h2>
              <p className="mt-2 text-2xl font-bold">
                {data.passRate === null ? '-' : `${(data.passRate * 100).toFixed(1)}%`}
              </p>
              {data.latestRun !== null && (
                <p className="text-sm">
                  {t(lang, 'verify.dashboard.latestRun')}: {fmtTime(data.latestRun.started)}{' '}
                  <Button variant="ghost"
                    
                    onClick={() => {
                      if (projectId !== null && data.latestRun !== null) {
                        navigate(
                          `/p/${projectId}/verify/runs/${encodeURIComponent(data.latestRun.id)}`,
                        );
                      }
                    }}
                  >
                    {data.latestRun.id}
                  </Button>
                </p>
              )}
            </div>
            <div className="rounded border border-line p-4" data-testid="verify-dashboard-baseline">
              <h2 className="text-sm font-semibold">{t(lang, 'verify.dashboard.baseline')}</h2>
              <p className="mt-2 text-2xl font-bold">
                {data.baseline.current?.label ?? '—'}
              </p>
              <p className="text-sm">
                {data.baseline.dirty.state === 'clean'
                  ? t(lang, 'verify.baselines.clean')
                  : data.baseline.dirty.state === 'dirty'
                    ? `${t(lang, 'verify.baselines.dirty')}: ${String(data.baseline.dirty.added.length + data.baseline.dirty.removed.length + data.baseline.dirty.changed.length)} ${t(lang, 'verify.baselines.dirtyFiles')}`
                    : t(lang, 'verify.baselines.noBaseline')}
              </p>
              <Button variant="ghost"
                
                onClick={() => {
                  if (projectId !== null) navigate(`/p/${projectId}/verify/baselines`);
                }}
              >
                {t(lang, 'verify.baselines.title')}
              </Button>
            </div>
            <div className="rounded border border-line p-4" data-testid="verify-dashboard-coverage">
              <h2 className="text-sm font-semibold">{t(lang, 'verify.dashboard.coverage')}</h2>
              <ul className="mt-2 text-sm">
                {data.coverage.map((c) => (
                  <li key={c.kind}>
                    {c.kind}: {c.provenPct === null ? 'noData' : `${c.provenPct.toFixed(1)}%`}
                    {c.threshold !== undefined ? ` / ${String(c.threshold)}%` : ''}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded border border-line p-4" data-testid="verify-dashboard-flaky">
              <h2 className="text-sm font-semibold">
                {t(lang, 'verify.dashboard.flaky')} ({String(data.flaky.length)})
              </h2>
              {data.flaky.length === 0 ? (
                <p className="mt-2 text-sm">{t(lang, 'verify.dashboard.flakyEmpty')}</p>
              ) : (
                <ul className="mt-2 text-sm">
                  {data.flaky.map((f) => (
                    <li key={`${f.testId}-${f.hash ?? ''}`}>
                      {f.testId}: {String(f.passCount)} PASS / {String(f.failCount)} FAIL
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <h2 className="mt-6 text-lg font-semibold">{t(lang, 'verify.dashboard.trend')}</h2>
          <p className="text-sm" data-testid="verify-dashboard-mutation">
            {data.mutation.latest === undefined
              ? t(lang, 'verify.dashboard.mutationNoData')
              : `${t(lang, 'verify.dashboard.mutationScore')} ${data.mutation.latest.classifiedScorePercent === null ? '—' : `${data.mutation.latest.classifiedScorePercent.toFixed(1)}%`} (${String(data.mutation.latest.killed)}/${String(data.mutation.latest.classifiedDenominator)}) · ${t(lang, 'verify.dashboard.mutationRaw')} ${data.mutation.latest.rawScorePercent === null ? '—' : `${data.mutation.latest.rawScorePercent.toFixed(1)}%`} (${String(data.mutation.latest.killed)}/${String(data.mutation.latest.rawDenominator)})`}
          </p>
          {trend.length > 0 ? (
            <div data-testid="verify-dashboard-trend">
              <TraceChart
                signals={signals}
                range={{ from: 0, to: Math.max(1000, (trend.length - 1) * 1000) }}
                height={220}
                ariaLabel={t(lang, 'verify.dashboard.trend')}
              />
            </div>
          ) : (
            <p className="mt-2 text-sm">{t(lang, 'verify.runs.empty')}</p>
          )}

          <h2 className="mt-6 text-lg font-semibold">{t(lang, 'verify.dashboard.waivers')}</h2>
          <p className="text-sm">{t(lang, 'verify.dashboard.engineerOnly')}</p>
          {waivers.length === 0 ? (
            <p className="mt-2 text-sm">{t(lang, 'verify.dashboard.waiverEmpty')}</p>
          ) : (
            <ul className="mt-2 text-sm" data-testid="verify-dashboard-waiver-list">
              {waivers.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2">
                  <StatusBadge
                    lang={lang} status={
                      w.active
                        ? t(lang, 'verify.dashboard.waiverActive')
                        : t(lang, 'verify.dashboard.waiverInactive')
                    }
                  />
                  <span>
                    {w.scopeKind}:{w.scopeKey} — {w.reason} · {w.actor} ·{' '}
                    {fmtTime(w.created)} → {fmtTime(w.expires)}
                  </span>
                  {canWaive && w.active && (
                    <Button
                      
                      onClick={() => void onRevoke(w.id)}
                    >
                      {t(lang, 'verify.dashboard.waiverRevoke')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canWaive && (
            <div className="mt-3 flex flex-wrap items-end gap-2" data-testid="verify-dashboard-waiver-form">
              <label className="text-sm">
                {t(lang, 'verify.dashboard.waiverScope')}
                <select
                  data-testid="verify-waiver-scope"
                  className="ml-2 min-h-11 rounded border border-line px-2"
                  value={scopeKind}
                  onChange={(e) => { setScopeKind(e.target.value as 'coverage' | 'set' | 'test'); }}
                >
                  <option value="set">set</option>
                  <option value="coverage">coverage</option>
                  <option value="test">test</option>
                </select>
              </label>
              <label className="text-sm">
                {t(lang, 'verify.dashboard.waiverKey')}
                <input
                  data-testid="verify-waiver-key"
                  className="ml-2 min-h-11 rounded border border-line px-2"
                  value={scopeKey}
                  onChange={(e) => { setScopeKey(e.target.value); }}
                />
              </label>
              <label className="text-sm">
                {t(lang, 'verify.dashboard.waiverReason')}
                <input
                  data-testid="verify-waiver-reason"
                  className="ml-2 min-h-11 rounded border border-line px-2"
                  value={reason}
                  onChange={(e) => { setReason(e.target.value); }}
                />
              </label>
              <label className="text-sm">
                {t(lang, 'verify.dashboard.waiverExpires')}
                <input
                  data-testid="verify-waiver-expires"
                  type="datetime-local"
                  className="ml-2 min-h-11 rounded border border-line px-2"
                  value={expires}
                  onChange={(e) => { setExpires(e.target.value); }}
                />
              </label>
              <Button
                data-testid="verify-waiver-create"
                
                disabled={busy || scopeKey.trim() === '' || reason.trim() === ''}
                onClick={() => void onCreateWaiver()}
              >
                {t(lang, 'verify.dashboard.waiverCreate')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
