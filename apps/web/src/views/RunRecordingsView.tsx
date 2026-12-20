// Màn `/p/:p/run/recordings` — @vcs/web (M6 §8.3/§8.4, P6.2.1):
// bắt đầu/dừng ghi journal, danh sách bản ghi, phát lại so hash
// (matched/mismatch/best-effort — không ✔ giả), xóa tường minh,
// lịch sử tag downsample. Đủ 4 trạng thái; server ép quyền từng API.
import { useCallback, useEffect, useState } from 'react';
import { can } from '@vcs/schemas';
import {
  deleteRecording,
  fetchHistory,
  fetchJobState,
  fetchRecordings,
  fetchReplayResult,
  replayRecording,
  startRecording,
  stopRecording,
  type HistoryResponse,
  type RecordingSummary,
  type ReplayResult,
} from '../api/recordings.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { RunTabs } from '../run/RunTabs.js';
import { useShellStore } from '../shell/shell-store.js';
import { RecordingDetail } from './RecordingDetail.js';

function shortHash(hash: string | undefined): string {
  return hash === undefined ? '—' : `${hash.slice(0, 12)}…`;
}

export default function RunRecordingsView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  // role null = localhost engineer ngầm; server vẫn ép quyền (tiền lệ P6.1).
  const canControl = role === null || can(role, 'controlSim');
  const canDelete = role === null || can(role, 'editDefinitions');
  const [items, setItems] = useState<RecordingSummary[] | null>(null);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState('');
  const [results, setResults] = useState<Record<string, ReplayResult | null>>({});
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [historyTag, setHistoryTag] = useState('');
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const page = await fetchRecordings();
      setItems(page.items);
      setActiveId(page.activeId);
      setError(null);
      const entries = await Promise.all(
        page.items
          .filter((r) => r.ended !== undefined)
          .map(async (r) => [r.id, (await fetchReplayResult(r.id)).result] as const),
      );
      setResults(Object.fromEntries(entries));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  // Đang ghi: làm mới đếm sự kiện/bước mỗi 2 s.
  useEffect(() => {
    if (activeId === undefined) return undefined;
    const timer = setInterval(() => { void reload(); }, 2000);
    return () => { clearInterval(timer); };
  }, [activeId, reload]);

  const runAction = async (fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onReplay = async (id: string): Promise<void> => {
    setReplayingId(id);
    setError(null);
    try {
      const { job } = await replayRecording(id);
      for (let i = 0; i < 600; i += 1) {
        const state = await fetchJobState(job.id);
        if (state.state === 'done' || state.state === 'error' || state.state === 'cancelled') break;
        await new Promise((r) => { setTimeout(r, 500); });
      }
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReplayingId(null);
    }
  };

  const onHistory = async (): Promise<void> => {
    if (historyTag.trim() === '') return;
    try {
      setHistory(await fetchHistory(historyTag.trim(), 500, 'lttb'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const sparkline = (h: HistoryResponse): string => {
    if (h.points.length === 0) return '';
    const maxT = Math.max(...h.points.map((p) => p.t), 1);
    const values = h.points.map((p) => p.v);
    const minV = Math.min(...values);
    const maxV = Math.max(...values);
    const span = maxV - minV || 1;
    return h.points
      .map((p) => `${String((p.t / maxT) * 560)},${String(76 - ((p.v - minV) / span) * 72)}`)
      .join(' ');
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-recordings-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'recordings.title')}
      </h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'recordings.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="recordings" navigate={navigate} />
      {!canControl && (
        <p className="mt-2 text-sm text-muted">{t(lang, 'recordings.readOnly')}</p>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'recordings.label')}
          <input
            className="rounded border border-line bg-surface px-2 py-1"
            value={label}
            onChange={(e) => { setLabel(e.target.value); }}
            disabled={!canControl || activeId !== undefined}
            data-testid="recording-label"
          />
        </label>
        {activeId === undefined ? (
          <button
            type="button"
            className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50"
            disabled={!canControl || busy}
            data-testid="recording-start"
            onClick={() => { void runAction(async () => { await startRecording(label); setLabel(''); }); }}
          >
            {t(lang, 'recordings.start')}
          </button>
        ) : (
          <button
            type="button"
            className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50"
            disabled={!canControl || busy}
            data-testid="recording-stop"
            onClick={() => { void runAction(() => stopRecording()); }}
          >
            {t(lang, 'recordings.stop')}
          </button>
        )}
        {activeId !== undefined && (
          <span className="text-sm font-semibold" data-testid="recording-active">
            ● {t(lang, 'recordings.recordingNow')}: {activeId}
          </span>
        )}
      </div>

      {error !== null && (
        <div className="mt-4 rounded border border-line p-3" role="alert">
          <p className="font-semibold">{t(lang, 'recordings.error')}</p>
          <p className="text-sm">{error}</p>
          <button
            type="button"
            className="mt-2 rounded border border-line px-2 py-1"
            onClick={() => { void reload(); }}
          >
            {t(lang, 'recordings.retry')}
          </button>
        </div>
      )}

      {items === null && error === null && (
        <p className="mt-4 text-sm text-muted">{t(lang, 'recordings.loading')}</p>
      )}
      {items !== null && items.length === 0 && (
        <p className="mt-4 text-sm text-muted" data-testid="recordings-empty">
          {t(lang, 'recordings.empty')}
        </p>
      )}
      {items !== null && items.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 pr-3">{t(lang, 'recordings.col.label')}</th>
                <th className="py-2 pr-3">{t(lang, 'recordings.col.created')}</th>
                <th className="py-2 pr-3">{t(lang, 'recordings.col.steps')}</th>
                <th className="py-2 pr-3">{t(lang, 'recordings.col.events')}</th>
                <th className="py-2 pr-3">{t(lang, 'recordings.col.hash')}</th>
                <th className="py-2 pr-3">{t(lang, 'recordings.col.mode')}</th>
                <th className="py-2 pr-3">{t(lang, 'recordings.replay')}</th>
                <th className="py-2" aria-label={t(lang, 'recordings.delete')} />
              </tr>
            </thead>
            <tbody>
              {items.map((rec) => {
                const result = results[rec.id];
                const statusKey = result === undefined || result === null
                  ? 'recordings.status.none'
                  : `recordings.status.${result.status}`;
                return (
                  <tr key={rec.id} className="border-b border-line" data-testid="recording-row">
                    <td className="py-2 pr-3">
                      <div className="font-semibold">{rec.label ?? rec.id}</div>
                      <div className="text-xs text-muted">{rec.id}</div>
                      {rec.warnings.length > 0 && (
                        <div className="text-xs text-muted">
                          {t(lang, 'recordings.warnings')}: {rec.warnings.join('; ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3">{rec.created}</td>
                    <td className="py-2 pr-3">{rec.totalSteps ?? '—'}</td>
                    <td className="py-2 pr-3">{rec.eventCount}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{shortHash(rec.traceHash)}</td>
                    <td className="py-2 pr-3">
                      {rec.deterministic
                        ? t(lang, 'recordings.deterministic')
                        : t(lang, 'recordings.bestEffort')}
                    </td>
                    <td className="py-2 pr-3">
                      <div data-testid="recording-replay-status">{t(lang, statusKey)}</div>
                      <button
                        type="button"
                        className="mt-1 rounded border border-line px-2 py-1 disabled:opacity-50"
                        disabled={!canControl || busy || replayingId !== null || rec.ended === undefined}
                        data-testid="recording-replay"
                        onClick={() => { void onReplay(rec.id); }}
                      >
                        {replayingId === rec.id
                          ? t(lang, 'recordings.replaying')
                          : t(lang, 'recordings.replay')}
                      </button>
                    </td>
                    <td className="py-2">
                      <button
                        type="button"
                        className="mr-1 rounded border border-line px-2 py-1 disabled:opacity-50"
                        disabled={rec.ended === undefined}
                        data-testid="recording-detail-open"
                        onClick={() => { setSelectedId(rec.id); }}
                      >
                        {t(lang, 'recordings.detail')}
                      </button>
                      <button
                        type="button"
                        className="rounded border border-line px-2 py-1 disabled:opacity-50"
                        disabled={!canDelete || busy || rec.id === activeId}
                        data-testid="recording-delete"
                        onClick={() => {
                          if (window.confirm(t(lang, 'recordings.deleteConfirm'))) {
                            void runAction(() => deleteRecording(rec.id));
                          }
                        }}
                      >
                        {t(lang, 'recordings.delete')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedId !== null && (
        <RecordingDetail
          lang={lang}
          recordingId={selectedId}
          canControl={canControl}
          canSave={canDelete}
          onChanged={() => { void reload(); }}
        />
      )}

      <div className="mt-8">
        <h2 className="font-bold">{t(lang, 'recordings.history')}</h2>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            {t(lang, 'recordings.historyTag')}
            <input
              className="rounded border border-line bg-surface px-2 py-1"
              value={historyTag}
              onChange={(e) => { setHistoryTag(e.target.value); }}
              data-testid="history-tag"
            />
          </label>
          <button
            type="button"
            className="rounded border border-line px-3 py-1.5"
            data-testid="history-load"
            onClick={() => { void onHistory(); }}
          >
            {t(lang, 'recordings.historyLoad')}
          </button>
        </div>
        {history !== null && history.points.length === 0 && (
          <p className="mt-2 text-sm text-muted">{t(lang, 'recordings.historyEmpty')}</p>
        )}
        {history !== null && history.points.length > 0 && (
          <div className="mt-2" data-testid="history-chart">
            <p className="text-sm text-muted">
              {history.tag}: {history.points.length}/{history.totalInRange}{' '}
              {t(lang, 'recordings.historyPoints')} ({history.method})
            </p>
            <svg
              viewBox="0 0 560 80"
              className="mt-1 w-full max-w-xl rounded border border-line"
              role="img"
              aria-label={`${history.tag} history`}
            >
              <polyline points={sparkline(history)} fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>
        )}
      </div>
    </section>
  );
}
