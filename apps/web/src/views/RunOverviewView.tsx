// Màn `/p/:p/run/overview` — @vcs/web (M6 §8.1/§8.2, P6.2.3):
// thanh thời gian (sim time/tốc độ đạt/drift/locked), điều khiển
// Run/Pause/Step N/Reset xác nhận/tốc độ, trạng thái controller +
// tag/quality/force, bố cục đã lưu. Quyền §3.4: engineer/instructor
// điều khiển, witness xem, trainee chặn registry + server 403.

import { useEffect, useState } from 'react';
import { can } from '@vcs/schemas';
import { fetchRunLayouts, type RunLayoutsResponse } from '../api/run-layouts.js';
import { formatSimTime } from '../format.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { RunTabs } from '../run/RunTabs.js';
import { subscribeRunTags, useRunStore } from '../run/run-store.js';
import { shellCommand } from '../shell/shell-connection.js';
import { useShellStore } from '../shell/shell-store.js';

const TIME_SCALES: Array<{ value: number | 'max'; label: string }> = [
  { value: 0.1, label: '0.1×' },
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 10, label: '10×' },
  { value: 100, label: '100×' },
  { value: 'max', label: 'max' },
];

export default function RunOverviewView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const sim = useShellStore((s) => s.sim);
  const canControl = role === null || can(role, 'controlSim');
  const defs = useRunStore((s) => s.defs);
  const qualities = useRunStore((s) => s.qualities);
  const forced = useRunStore((s) => s.forced);
  const snapshotReady = useRunStore((s) => s.snapshotReady);
  const [layouts, setLayouts] = useState<RunLayoutsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState(10);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => subscribeRunTags(), []);
  useEffect(() => {
    let alive = true;
    fetchRunLayouts()
      .then((res) => { if (alive) setLayouts(res); })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => { alive = false; };
  }, [projectId]);

  const command = async (cmd: string, args: unknown): Promise<void> => {
    setNotice(null);
    try {
      await shellCommand(cmd, args);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const badQuality = qualities.filter((q) => q === 'bad').length;
  const writable = defs.filter((d) => d.writable).length;
  const state = sim?.state ?? 'IDLE';

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-overview-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'run.overview.title')}
      </h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'run.overview.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="overview" navigate={navigate} />
      {!canControl && (
        <p className="mt-2 text-sm text-muted" data-testid="run-readonly">
          {t(lang, 'run.readOnly')}
        </p>
      )}
      {notice !== null && (
        <p className="mt-2 text-sm font-semibold" role="alert" data-testid="run-notice">
          {notice}
        </p>
      )}
      {error !== null && (
        <div className="mt-4 rounded border border-line p-3" role="alert">
          <p className="font-semibold">{t(lang, 'run.error')}</p>
          <p className="text-sm">{error}</p>
        </div>
      )}
      {!snapshotReady && error === null && (
        <p className="mt-4 text-sm text-muted">{t(lang, 'run.loading')}</p>
      )}

      <h2 className="mt-6 font-bold">{t(lang, 'run.timeline')}</h2>
      <dl
        className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        data-testid="run-timeline"
      >
        <div className="rounded border border-line p-3">
          <dt className="text-sm text-muted">{t(lang, 'run.simTime')}</dt>
          <dd className="text-lg font-bold" data-testid="run-sim-time">
            {formatSimTime(sim?.simTimeMs ?? 0)}
          </dd>
          <dd className="text-sm text-muted">{sim?.simTimeMs ?? 0} ms</dd>
        </div>
        <div className="rounded border border-line p-3">
          <dt className="text-sm text-muted">{t(lang, 'run.state')}</dt>
          <dd className="text-lg font-bold" data-testid="run-state">{state}</dd>
          <dd className="text-sm text-muted">
            {t(lang, 'run.stepCount')}: {sim?.stepCount ?? 0}
          </dd>
        </div>
        <div className="rounded border border-line p-3">
          <dt className="text-sm text-muted">{t(lang, 'run.timeScale')}</dt>
          <dd className="text-lg font-bold">{String(sim?.timeScale ?? 1)}×</dd>
          <dd className="text-sm text-muted">
            {t(lang, 'run.achieved')}: {sim?.achievedScale ?? 1}×
          </dd>
        </div>
        <div className="rounded border border-line p-3">
          <dt className="text-sm text-muted">{t(lang, 'run.lagging')}</dt>
          <dd className="text-lg font-bold">{sim?.lagging === true ? 'TRUE' : 'FALSE'}</dd>
          <dd className="text-sm text-muted">
            {t(lang, 'run.locked')}: {sim?.locked === true ? 'TRUE' : 'FALSE'}
            {sim?.timeScaleRange !== undefined
              ? ` (${String(sim.timeScaleRange.min)}×–${String(sim.timeScaleRange.max)}×)`
              : ''}
          </dd>
        </div>
        <div className="rounded border border-line p-3">
          <dt className="text-sm text-muted">{t(lang, 'run.drift')}</dt>
          <dd className="text-sm" data-testid="run-drift">{t(lang, 'run.drift.none')}</dd>
        </div>
      </dl>

      <h2 className="mt-6 font-bold">{t(lang, 'run.control')}</h2>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <button
          type="button"
          className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50"
          disabled={!canControl || state === 'RUNNING'}
          data-testid="run-btn-run"
          onClick={() => { void command('sim.command', { action: 'run' }); }}
        >
          {t(lang, 'run.run')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-4 disabled:opacity-50"
          disabled={!canControl || state !== 'RUNNING'}
          data-testid="run-btn-pause"
          onClick={() => { void command('sim.command', { action: 'pause' }); }}
        >
          {t(lang, 'run.pause')}
        </button>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.stepN')}
          <input
            type="number"
            min={1}
            max={10000}
            className="w-28 rounded border border-line bg-surface px-2 py-1"
            value={steps}
            data-testid="run-step-count"
            onChange={(e) => { setSteps(Math.max(1, Math.min(10000, Number(e.target.value) || 1))); }}
          />
        </label>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-4 disabled:opacity-50"
          disabled={!canControl || state === 'RUNNING'}
          data-testid="run-btn-step"
          onClick={() => { void command('sim.command', { action: 'step', steps }); }}
        >
          {t(lang, 'run.step')} {steps}
        </button>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.timeScale')}
          <select
            className="rounded border border-line bg-surface px-2 py-1"
            value={String(sim?.timeScale ?? 1)}
            disabled={!canControl}
            data-testid="run-timescale"
            onChange={(e) => {
              const v = e.target.value;
              void command('sim.timeScale', { value: v === 'max' ? 'max' : Number(v) });
            }}
          >
            {TIME_SCALES.map((o) => (
              <option key={String(o.value)} value={String(o.value)}>{o.label}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-4 disabled:opacity-50"
          disabled={!canControl}
          data-testid="run-btn-reset"
          onClick={() => {
            if (window.confirm(t(lang, 'run.resetConfirm'))) {
              void command('sim.command', { action: 'reset' });
            }
          }}
        >
          {t(lang, 'run.reset')}
        </button>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <section className="rounded border border-line p-3">
          <h2 className="font-bold">{t(lang, 'run.controller')}</h2>
          {sim?.plc !== undefined ? (
            <p className="mt-1 text-sm" data-testid="run-plc-stats">
              {t(lang, 'run.plcScans')}: {sim.plc.scanCount} · {t(lang, 'run.plcFaults')}:{' '}
              {sim.plc.faultCount}
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted">{t(lang, 'run.noPlc')}</p>
          )}
          <h3 className="mt-3 font-semibold">{t(lang, 'run.forced')}</h3>
          {forced.length === 0 ? (
            <p className="text-sm text-muted">{t(lang, 'run.forced.none')}</p>
          ) : (
            <ul className="text-sm" data-testid="run-forced-list">
              {forced.map((f) => (
                <li key={f.ref}>{f.ref} = {String(f.value)}</li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded border border-line p-3">
          <h2 className="font-bold">{t(lang, 'run.tags')}</h2>
          <p className="mt-1 text-sm" data-testid="run-tag-counts">
            {t(lang, 'run.tags.total')}: {defs.length} · {t(lang, 'run.tags.writable')}:{' '}
            {writable} · {t(lang, 'run.tags.badQuality')}: {badQuality}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 rounded border border-line px-3"
              onClick={() => { if (projectId !== null) navigate(`/p/${projectId}/run/watch`); }}
            >
              {t(lang, 'run.openWatch')}
            </button>
            <button
              type="button"
              className="min-h-11 rounded border border-line px-3"
              onClick={() => { if (projectId !== null) navigate(`/p/${projectId}/run/scope`); }}
            >
              {t(lang, 'run.openScope')}
            </button>
            <button
              type="button"
              className="min-h-11 rounded border border-line px-3"
              onClick={() => { if (projectId !== null) navigate(`/p/${projectId}/run/recordings`); }}
            >
              {t(lang, 'run.openRecordings')}
            </button>
          </div>
        </section>
        <section className="rounded border border-line p-3">
          <h2 className="font-bold">{t(lang, 'run.layouts')}</h2>
          {layouts === null ? (
            <p className="mt-1 text-sm text-muted">{t(lang, 'run.loading')}</p>
          ) : layouts.exists ? (
            <p className="mt-1 text-sm" data-testid="run-layouts-count">
              {layouts.layouts.layouts.length} {t(lang, 'run.layouts.count')}
              {layouts.layouts.activeLayoutId !== undefined
                ? ` · ${layouts.layouts.activeLayoutId}`
                : ''}
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted">{t(lang, 'run.layouts.none')}</p>
          )}
          {layouts !== null && layouts.diagnostics.length > 0 && (
            <ul className="mt-1 text-sm" data-testid="run-layouts-diagnostics">
              {layouts.diagnostics.map((d, i) => (
                <li key={`${d.code}-${String(i)}`}>{d.code}: {d.message}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
