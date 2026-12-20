// Màn `/p/:p/run/controller` — @vcs/web (M6 §8.2 RC-09, P6.2.4):
// thẻ từng controller, lệnh run/stop/reset theo availability server,
// metrics thiếu nguồn đo hiện lý do thay vì số bịa.
import { useCallback, useEffect, useState } from 'react';
import { can } from '@vcs/schemas';
import {
  controllerCommand,
  fetchControllers,
  type ControllersView,
} from '../api/run-console.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { RunTabs } from '../run/RunTabs.js';
import { useShellStore } from '../shell/shell-store.js';

export default function RunControllerView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canControl = role === null || can(role, 'controlSim');
  const [view, setView] = useState<ControllersView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setView(await fetchControllers());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => { void reload(); }, [reload, projectId]);
  useEffect(() => {
    const timer = setInterval(() => { void reload(); }, 1000);
    return () => { clearInterval(timer); };
  }, [reload]);

  const runAction = async (fn: () => Promise<string>): Promise<void> => {
    setBusy(true);
    try {
      setNotice(await fn());
      setError(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const btnCls = 'min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50';
  const ghostCls = 'min-h-11 rounded border border-line px-3 disabled:opacity-50';

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-controller-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'run.controller.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'run.controller.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="controller" navigate={navigate} />
      {!canControl && <p className="mt-2 text-sm text-muted">{t(lang, 'run.controller.readOnly')}</p>}
      {error !== null && (
        <p role="alert" className="mt-3 rounded border border-line px-3 py-2 text-sm" data-testid="controller-error">
          {error}
        </p>
      )}
      {notice !== null && <p className="mt-3 text-sm" data-testid="controller-notice">{notice}</p>}
      {view === null && error === null && <p className="mt-4">{t(lang, 'run.controller.loading')}</p>}
      {view !== null && view.items.length === 0 && <p className="mt-4">{t(lang, 'run.controller.empty')}</p>}
      {view !== null && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {view.items.map((c) => (
            <article key={c.id} className="rounded border border-line p-4" data-testid={`controller-${c.id}`}>
              <h2 className="font-semibold">
                {c.id} · {c.kind}
                {c.vendor !== undefined ? ` · ${c.vendor}` : ''}
                {c.model !== undefined ? ` ${c.model}` : ''}
                {c.adapter !== undefined ? ` · ${c.adapter}` : ''}
              </h2>
              <p className="mt-1 text-sm">
                {t(lang, 'run.state')}: <strong>{c.state}</strong> · {t(lang, 'run.controller.scan')}: {c.scanCount} ·{' '}
                {t(lang, 'run.controller.lastScan')}: {c.lastScanSimMs}
              </p>
              <p className="mt-1 text-sm text-muted">
                {t(lang, 'run.controller.capability')}: snapshot={String(c.capabilities.snapshot)},
                deterministic={String(c.capabilities.deterministic)}
                {c.timeScale !== null && (
                  <> · {t(lang, 'run.controller.timeScale')}: {c.timeScale.min}–{c.timeScale.max}
                    {c.timeScale.locked ? ` (${t(lang, 'run.locked')})` : ''}</>
                )}
              </p>
              <p className="mt-1 text-sm text-muted">
                {t(lang, 'run.controller.metrics')}: RTT avg {c.metrics.rttMsAvg ?? '—'} ms ·
                RTT max {c.metrics.rttMsMax ?? '—'} ms · drift {c.metrics.driftMs ?? '—'} ms ·{' '}
                {t(lang, 'run.controller.missing')}:{' '}
                {c.metrics.missingTags === null ? '—' : c.metrics.missingTags.join(', ') || '0'}
                {c.metrics.missingReason !== undefined ? ` (${c.metrics.missingReason})` : ''}
              </p>
              <div className="mt-2 text-sm">
                <h3 className="font-semibold">{t(lang, 'run.controller.faults')}</h3>
                {c.faults.length === 0 && <p className="text-muted">{t(lang, 'run.controller.noFaults')}</p>}
                {c.faults.map((f) => (
                  <p key={`${f.code}-${f.message}`}>{f.code} ×{f.count}: {f.message}</p>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {c.actions.map((a) => (
                  <button
                    key={a.action}
                    type="button"
                    className={a.action === 'run' ? btnCls : ghostCls}
                    data-testid={`controller-${c.id}-${a.action}`}
                    disabled={!canControl || busy || !a.available}
                    title={a.reason}
                    onClick={() => {
                      if (a.action === 'reset' && !window.confirm(t(lang, 'run.controller.resetConfirm'))) return;
                      void runAction(async () => {
                        await controllerCommand(c.id, a.action);
                        return `${c.id}: ${a.action}`;
                      });
                    }}
                  >
                    {t(lang, `run.controller.${a.action}`)}
                  </button>
                ))}
              </div>
              {c.actions.filter((a) => !a.available && a.reason !== undefined).map((a) => (
                <p key={a.action} className="mt-1 text-sm text-muted">{a.action}: {a.reason}</p>
              ))}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
