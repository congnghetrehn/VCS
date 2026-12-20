// Màn `/p/:p/run/snapshots` — @vcs/web (M6 §8.2 RC-06, P6.2.4 Q1):
// tạo/khôi phục/xóa mục snapshot; capability khóa hiện rõ, RUNNING
// khóa thao tác, confirm nêu mốc sim/bước + lịch lỗi có thể đổi.
import { useCallback, useEffect, useState } from 'react';
import { can } from '@vcs/schemas';
import {
  createSnapshot,
  deleteSnapshot,
  fetchSnapshots,
  restoreSnapshot,
  type SnapshotsView,
} from '../api/run-console.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { RunTabs } from '../run/RunTabs.js';
import { useShellStore } from '../shell/shell-store.js';

export default function RunSnapshotsView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canControl = role === null || can(role, 'controlSim');
  const canDelete = role === null || can(role, 'editDefinitions');
  const [view, setView] = useState<SnapshotsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  const reload = useCallback(async () => {
    try {
      setView(await fetchSnapshots());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => { void reload(); }, [reload, projectId]);
  useEffect(() => {
    const timer = setInterval(() => { void reload(); }, 2000);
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

  const inputCls = 'min-h-11 rounded border border-line bg-surface px-2 py-1';
  const btnCls = 'min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50';
  const ghostCls = 'min-h-11 rounded border border-line px-3 disabled:opacity-50';
  const blocked = view !== null && !view.capability.allowed;
  const running = view?.state === 'RUNNING';

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-snapshots-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'run.snapshots.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'run.snapshots.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="snapshots" navigate={navigate} />
      {!canControl && <p className="mt-2 text-sm text-muted">{t(lang, 'run.snapshots.readOnly')}</p>}
      {error !== null && (
        <p role="alert" className="mt-3 rounded border border-line px-3 py-2 text-sm" data-testid="snapshots-error">
          {error}
        </p>
      )}
      {notice !== null && <p className="mt-3 text-sm" data-testid="snapshots-notice">{notice}</p>}
      {view === null && error === null && <p className="mt-4">{t(lang, 'run.snapshots.loading')}</p>}
      {view !== null && (
        <>
          <p className="mt-3 text-sm" data-testid="snapshots-state">
            {t(lang, 'run.simTime')}: {view.simTimeMs} ms · {t(lang, 'run.stepCount')}: {view.stepCount} ·{' '}
            {view.state} · {t(lang, 'run.snapshots.deterministic')}:{' '}
            {view.capability.deterministic ? 'true' : 'false'} · {view.indexPath}
          </p>
          {blocked && (
            <p role="alert" className="mt-2 rounded border border-line px-3 py-2 text-sm" data-testid="snapshots-blocked">
              RUN-E002: {t(lang, 'run.snapshots.blocked')} ({view.capability.blockers.join(', ')})
            </p>
          )}
          {running && <p className="mt-2 text-sm text-muted">{t(lang, 'run.snapshots.running')}</p>}
          <p className="mt-1 text-sm text-muted">
            {view.capability.controllers.map((c) => (
              <span key={c.id}>{c.id} ({c.kind}): snapshot={String(c.snapshot)}, deterministic={String(c.deterministic)} · </span>
            ))}
          </p>

          <div className="mt-4 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'run.snapshots.name')}
              <input className={inputCls} value={name} data-testid="snapshot-name"
                onChange={(e) => { setName(e.target.value); }} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'run.snapshots.note')}
              <input className={inputCls} value={note} data-testid="snapshot-note"
                onChange={(e) => { setNote(e.target.value); }} />
            </label>
            <button type="button" className={btnCls} data-testid="snapshot-create"
              disabled={!canControl || busy || blocked || running || name.trim() === ''}
              onClick={() => {
                void runAction(async () => {
                  const r = await createSnapshot(name.trim(), note.trim());
                  setName('');
                  setNote('');
                  return `${t(lang, 'run.faults.done')}: ${r.entry.name} @ ${String(r.entry.simTimeMs)} ms`;
                });
              }}>
              {t(lang, 'run.snapshots.create')}
            </button>
          </div>

          {view.items.length === 0 && <p className="mt-4">{t(lang, 'run.snapshots.empty')}</p>}
          {view.items.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="snapshots-table">
                <thead>
                  <tr>
                    <th className="px-2 py-1">{t(lang, 'run.snapshots.name')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.simTime')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.stepCount')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.snapshots.size')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.snapshots.created')}</th>
                    <th className="px-2 py-1" />
                  </tr>
                </thead>
                <tbody>
                  {view.items.map((item) => (
                    <tr key={item.id} className="border-t border-line">
                      <td className="px-2 py-1">
                        {item.name}
                        {item.note !== undefined && <span className="text-muted"> — {item.note}</span>}
                        <br />
                        <span className="text-muted">{item.artifactId.slice(0, 12)}…</span>
                      </td>
                      <td className="px-2 py-1">{item.simTimeMs} ms</td>
                      <td className="px-2 py-1">{item.stepCount}</td>
                      <td className="px-2 py-1">{item.sizeBytes} B</td>
                      <td className="px-2 py-1">{item.createdAt}{item.createdBy !== undefined ? ` · ${item.createdBy}` : ''}</td>
                      <td className="px-2 py-1">
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className={ghostCls} data-testid={`snapshot-restore-${item.id}`}
                            disabled={!canControl || busy || blocked || running}
                            onClick={() => {
                              const ok = window.confirm(
                                `${t(lang, 'run.snapshots.restoreConfirm')}\n${item.name}: ${String(item.simTimeMs)} ms, step ${String(item.stepCount)}`,
                              );
                              if (!ok) return;
                              void runAction(async () => {
                                const r = await restoreSnapshot(item.id);
                                const warn = r.diagnostics.map((d) => `${d.code}: ${d.message}`).join(' ');
                                return `${t(lang, 'run.snapshots.restore')}: ${item.name} @ ${String(item.simTimeMs)} ms ${warn}`.trim();
                              });
                            }}>
                            {t(lang, 'run.snapshots.restore')}
                          </button>
                          <button type="button" className={ghostCls} data-testid={`snapshot-delete-${item.id}`}
                            disabled={!canDelete || busy}
                            onClick={() => {
                              if (!window.confirm(t(lang, 'run.snapshots.deleteConfirm'))) return;
                              void runAction(async () => {
                                await deleteSnapshot(item.id);
                                return `${t(lang, 'run.snapshots.delete')}: ${item.name}`;
                              });
                            }}>
                            {t(lang, 'run.snapshots.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
