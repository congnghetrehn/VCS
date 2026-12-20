// Chi tiết + scrub recording — @vcs/web (M6 §8.3, P6.2.5 Q2).
// Metadata/deterministic/projectHash, journal lọc/nhảy mốc, slider
// play/pause/step/tốc độ, ≤16 tín hiệu TraceChart, bảng giá trị A/B,
// derive-trace cho recording cũ, seek sim sống (confirm riêng), xuất
// CSV/recording/YAML. Scrub đọc trace artifact qua API — không dùng
// history RAM của phiên sống.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deriveRecordingTrace,
  downloadRecordingExport,
  fetchRecordingDetail,
  fetchRecordingEvents,
  fetchRecordingState,
  fetchRecordingTrace,
  seekRecording,
  waitJobResult,
  type JournalEventView,
  type RecordingDetail as Detail,
  type RecordingStateResponse,
  type TraceSeriesResponse,
} from '../api/recordings.js';
import { t, type Lang } from '../i18n/index.js';
import { TraceChart } from '../run/TraceChart.js';
import { traceColor } from '../run/trace-data.js';
import { RecordingToTestWizard } from './RecordingToTestWizard.js';

const EVENT_KINDS = [
  '', 'tag.write', 'plc.write', 'force', 'unforce', 'fault.inject',
  'fault.clear', 'fault.clearAll', 'fault.preset', 'source.set',
  'manual.set', 'controller.runstop', 'timeScale', 'reset', 'snapshot.restore',
];

export interface RecordingDetailProps {
  lang: Lang;
  recordingId: string;
  canControl: boolean;
  canSave: boolean;
  onChanged: () => void;
}

export function RecordingDetail({ lang, recordingId, canControl, canSave, onChanged }: RecordingDetailProps) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [events, setEvents] = useState<JournalEventView[]>([]);
  const [eventTotal, setEventTotal] = useState(0);
  const [kind, setKind] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [cursorB, setCursorB] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const [selected, setSelected] = useState<string[]>([]);
  const [series, setSeries] = useState<TraceSeriesResponse | null>(null);
  const [state, setState] = useState<RecordingStateResponse | null>(null);
  const [stateB, setStateB] = useState<RecordingStateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [confirmExternal, setConfirmExternal] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const playTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const totalSteps = detail?.totalSteps ?? detail?.trace?.totalSteps ?? 0;
  const stepMs = detail?.stepMs ?? 100;
  const startSim = detail?.startSimTimeMs ?? detail?.trace?.startSimTimeMs ?? 0;

  const reloadDetail = useCallback(async () => {
    const d = await fetchRecordingDetail(recordingId);
    setDetail(d);
    if (d.trace !== null) {
      setSelected((prev) =>
        prev.length > 0 ? prev : (d.trace?.tags.slice(0, 8).map((x) => x.name) ?? []),
      );
    }
    return d;
  }, [recordingId]);

  useEffect(() => {
    setOffset(0);
    setCursorB(null);
    setSelected([]);
    setSeries(null);
    void reloadDetail().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
    });
  }, [reloadDetail]);

  useEffect(() => {
    void fetchRecordingEvents(recordingId, { kind, search, limit: 200 })
      .then((page) => {
        setEvents(page.items);
        setEventTotal(page.total);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
      });
  }, [recordingId, kind, search]);

  useEffect(() => {
    if (detail?.trace === null || detail === null || selected.length === 0) return;
    void fetchRecordingTrace(recordingId, selected, 2000)
      .then(setSeries)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
      });
  }, [detail, recordingId, selected]);

  useEffect(() => {
    if (detail?.trace === null || detail === null) return;
    void fetchRecordingState(recordingId, offset, selected).then(setState).catch(() => undefined);
  }, [detail, recordingId, offset, selected]);

  useEffect(() => {
    if (detail?.trace === null || detail === null || cursorB === null) {
      setStateB(null);
      return;
    }
    void fetchRecordingState(recordingId, cursorB, selected).then(setStateB).catch(() => undefined);
  }, [detail, recordingId, cursorB, selected]);

  useEffect(() => {
    if (!playing) return undefined;
    playTimer.current = setInterval(() => {
      setOffset((prev) => {
        const next = prev + Math.max(1, Math.round(speed / 10));
        if (next >= totalSteps) {
          setPlaying(false);
          return totalSteps;
        }
        return next;
      });
    }, 100);
    return () => {
      if (playTimer.current !== null) clearInterval(playTimer.current);
    };
  }, [playing, speed, totalSteps]);

  const signals = useMemo(
    () =>
      (series?.series ?? []).map((s, i) => ({
        id: s.tag,
        label: s.tag,
        color: traceColor(i),
        stepped: s.kind === 'bool',
        points: s.points.map((p) => ({
          t: p.simTimeMs,
          v: typeof p.value === 'boolean' ? (p.value ? 1 : 0) : p.value,
        })),
      })),
    [series],
  );

  const runJob = async (label: string, fn: () => Promise<{ job: { id: string } }>): Promise<void> => {
    setBusy(label);
    setError(null);
    try {
      const { job } = await fn();
      await waitJobResult(job.id);
      await reloadDetail();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy('');
    }
  };

  if (detail === null) {
    return (
      <div className="mt-6 rounded border border-line p-4" data-testid="recording-detail">
        <p className="text-sm text-muted">{error ?? t(lang, 'recordings.loading')}</p>
      </div>
    );
  }

  const trace = detail.trace;
  return (
    <div className="mt-6 rounded border border-line p-4" data-testid="recording-detail">
      <h2 className="font-bold">
        {t(lang, 'recordings.detailTitle')}: {detail.label ?? detail.id}
      </h2>
      {error !== null && (
        <p className="mt-2 text-sm" role="alert">{error}</p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
        <div><dt className="text-muted">{t(lang, 'recordings.project')}</dt><dd>{detail.projectName ?? '—'}</dd></div>
        <div><dt className="text-muted">{t(lang, 'recordings.projectHash')}</dt><dd className="font-mono text-xs">{detail.projectHash.slice(0, 12)}…</dd></div>
        <div><dt className="text-muted">{t(lang, 'recordings.seed')}</dt><dd>{detail.seed}</dd></div>
        <div><dt className="text-muted">{t(lang, 'recordings.stepMs')}</dt><dd>{detail.stepMs}</dd></div>
        <div>
          <dt className="text-muted">{t(lang, 'recordings.col.mode')}</dt>
          <dd>{detail.deterministic ? t(lang, 'recordings.deterministic') : t(lang, 'recordings.bestEffort')}</dd>
        </div>
        <div>
          <dt className="text-muted">{t(lang, 'recordings.controllers')}</dt>
          <dd>{(detail.controllers ?? []).map((c) => `${c.id}:${c.kind}`).join(', ') || '—'}</dd>
        </div>
        <div><dt className="text-muted">{t(lang, 'recordings.col.steps')}</dt><dd>{totalSteps}</dd></div>
        <div><dt className="text-muted">{t(lang, 'recordings.col.events')}</dt><dd>{detail.eventCount}</dd></div>
      </dl>

      <div className="mt-4">
        <h3 className="font-semibold">{t(lang, 'recordings.trace')}</h3>
        {trace === null ? (
          <div>
            <p className="text-sm text-muted">{t(lang, 'recordings.traceNone')}</p>
            {!detail.deterministic && (
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={confirmExternal}
                  onChange={(e) => { setConfirmExternal(e.target.checked); }}
                  data-testid="recording-confirm-external"
                />
                {t(lang, 'recordings.confirmExternal')}
              </label>
            )}
            <button
              type="button"
              className="mt-2 rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-50"
              disabled={!canControl || busy !== ''}
              data-testid="recording-derive"
              onClick={() => {
                void runJob('derive', () => deriveRecordingTrace(recordingId, confirmExternal));
              }}
            >
              {busy === 'derive' ? t(lang, 'recordings.deriving') : t(lang, 'recordings.derive')}
            </button>
          </div>
        ) : (
          <p className="text-sm" data-testid="recording-trace-meta">
            {trace.provenance === 'recorded'
              ? t(lang, 'recordings.traceRecorded')
              : t(lang, 'recordings.traceDerived')}
            {trace.status !== undefined ? ` (${trace.status})` : ''}: {trace.pointCount}{' '}
            {t(lang, 'recordings.tracePoints')}; {t(lang, 'recordings.coverage')}{' '}
            {trace.coverage.capturedTags} tag,{' '}
            {trace.coverage.skippedStringTags.length + trace.coverage.skippedMdbTags.length}{' '}
            {t(lang, 'recordings.coverageSkipped')}; {trace.coverage.droppedTotal}{' '}
            {t(lang, 'recordings.dropped')}
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded border border-line px-3 py-1.5 disabled:opacity-50"
          disabled={trace === null}
          data-testid="recording-export-csv"
          onClick={() => { void downloadRecordingExport(recordingId, 'csv').catch((err: unknown) => { setError(err instanceof Error ? err.message : String(err)); }); }}
        >
          {t(lang, 'recordings.exportCsv')}
        </button>
        <button
          type="button"
          className="rounded border border-line px-3 py-1.5"
          data-testid="recording-export-file"
          onClick={() => { void downloadRecordingExport(recordingId, 'recording').catch((err: unknown) => { setError(err instanceof Error ? err.message : String(err)); }); }}
        >
          {t(lang, 'recordings.exportRecording')}
        </button>
        <button
          type="button"
          className="rounded border border-line px-3 py-1.5"
          data-testid="recording-export-yaml"
          onClick={() => { void downloadRecordingExport(recordingId, 'yaml').catch((err: unknown) => { setError(err instanceof Error ? err.message : String(err)); }); }}
        >
          {t(lang, 'recordings.exportYaml')}
        </button>
        <button
          type="button"
          className="rounded border border-line px-3 py-1.5 disabled:opacity-50"
          disabled={!canControl}
          data-testid="recording-to-test-open"
          onClick={() => { setShowWizard((v) => !v); }}
        >
          {t(lang, 'recordings.toTest')}
        </button>
      </div>

      {showWizard && (
        <RecordingToTestWizard
          lang={lang}
          recordingId={recordingId}
          canControl={canControl}
          canSave={canSave}
        />
      )}

      {trace !== null && (
        <div className="mt-6" data-testid="recording-scrub">
          <h3 className="font-semibold">{t(lang, 'recordings.scrub')}</h3>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <button
              type="button"
              className="rounded border border-line px-3 py-1.5"
              data-testid="scrub-play"
              onClick={() => { setPlaying((p) => !p); }}
            >
              {playing ? t(lang, 'recordings.pause') : t(lang, 'recordings.play')}
            </button>
            <button
              type="button"
              className="rounded border border-line px-3 py-1.5"
              aria-label={t(lang, 'recordings.stepBack')}
              data-testid="scrub-back"
              onClick={() => { setOffset((o) => Math.max(0, o - 1)); }}
            >
              −
            </button>
            <button
              type="button"
              className="rounded border border-line px-3 py-1.5"
              aria-label={t(lang, 'recordings.stepForward')}
              data-testid="scrub-forward"
              onClick={() => { setOffset((o) => Math.min(totalSteps, o + 1)); }}
            >
              +
            </button>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'recordings.speed')}
              <select
                className="rounded border border-line bg-surface px-2 py-1"
                value={speed}
                onChange={(e) => { setSpeed(Number(e.target.value)); }}
                data-testid="scrub-speed"
              >
                {[1, 5, 10, 50, 100, 500].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
            <span className="text-sm font-semibold" data-testid="scrub-offset">
              {t(lang, 'recordings.offset')}: {offset}/{totalSteps} · {startSim + offset * stepMs}ms
            </span>
          </div>
          <input
            type="range"
            className="mt-3 w-full"
            min={0}
            max={totalSteps}
            value={offset}
            aria-label={t(lang, 'recordings.scrub')}
            data-testid="scrub-slider"
            onChange={(e) => { setOffset(Number(e.target.value)); }}
          />
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold">{t(lang, 'recordings.signals')}</legend>
            <div className="mt-1 flex max-h-32 flex-wrap gap-2 overflow-y-auto">
              {trace.tags.map((tag) => (
                <label key={tag.name} className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={selected.includes(tag.name)}
                    data-testid={'scrub-signal-' + tag.name}
                    onChange={(e) => {
                      setSelected((prev) => {
                        if (e.target.checked) {
                          return prev.length >= 16 ? prev : [...prev, tag.name];
                        }
                        return prev.filter((x) => x !== tag.name);
                      });
                    }}
                  />
                  {tag.name}
                </label>
              ))}
            </div>
          </fieldset>
          {signals.length > 0 && (
            <div className="mt-3" data-testid="scrub-chart">
              <TraceChart
                signals={signals}
                range={{ from: startSim, to: startSim + Math.max(stepMs, totalSteps * stepMs) }}
                height={260}
                cursorA={startSim + offset * stepMs}
                {...(cursorB !== null ? { cursorB: startSim + cursorB * stepMs } : {})}
                ariaLabel={t(lang, 'recordings.scrub')}
                onCursor={(ms) => {
                  setOffset(Math.max(0, Math.min(totalSteps, Math.round((ms - startSim) / stepMs))));
                }}
              />
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm">
              {t(lang, 'recordings.cursorA')}: {offset}
              {cursorB !== null ? ` · ${t(lang, 'recordings.cursorB')}: ${String(cursorB)}` : ''}
            </span>
            <button
              type="button"
              className="rounded border border-line px-3 py-1.5"
              data-testid="scrub-set-b"
              onClick={() => { setCursorB(offset); }}
            >
              {t(lang, 'recordings.setB')}
            </button>
            {!detail.deterministic && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={confirmExternal}
                  onChange={(e) => { setConfirmExternal(e.target.checked); }}
                />
                {t(lang, 'recordings.confirmExternal')}
              </label>
            )}
            <button
              type="button"
              className="rounded border border-line px-3 py-1.5 disabled:opacity-50"
              disabled={!canControl || busy !== ''}
              data-testid="recording-seek"
              onClick={() => {
                if (window.confirm(t(lang, 'recordings.seekConfirm'))) {
                  void runJob('seek', () => seekRecording(recordingId, offset, confirmExternal));
                }
              }}
            >
              {busy === 'seek' ? t(lang, 'recordings.seeking') : t(lang, 'recordings.seek')}
            </button>
          </div>
          {state !== null && (
            <div className="mt-3 overflow-x-auto">
              <h4 className="text-sm font-semibold">{t(lang, 'recordings.stateAt')}</h4>
              <table className="w-full text-left text-sm" data-testid="scrub-state">
                <thead>
                  <tr className="border-b border-line">
                    <th className="py-1 pr-3">Tag</th>
                    <th className="py-1 pr-3">{t(lang, 'recordings.cursorA')} ({offset})</th>
                    {cursorB !== null && (
                      <th className="py-1">{t(lang, 'recordings.cursorB')} ({cursorB})</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {state.values.map((v, i) => (
                    <tr key={v.tag} className="border-b border-line">
                      <td className="py-1 pr-3">{v.tag}</td>
                      <td className="py-1 pr-3 font-mono">{String(v.value)}</td>
                      {cursorB !== null && (
                        <td className="py-1 font-mono">{String(stateB?.values[i]?.value ?? '—')}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="mt-6">
        <h3 className="font-semibold">
          {t(lang, 'recordings.events')} ({eventTotal})
        </h3>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            {t(lang, 'recordings.eventKind')}
            <select
              className="rounded border border-line bg-surface px-2 py-1"
              value={kind}
              onChange={(e) => { setKind(e.target.value); }}
              data-testid="recording-event-kind"
            >
              {EVENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k === '' ? t(lang, 'recordings.eventAll') : k}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t(lang, 'recordings.eventSearch')}
            <input
              className="rounded border border-line bg-surface px-2 py-1"
              value={search}
              onChange={(e) => { setSearch(e.target.value); }}
              data-testid="recording-event-search"
            />
          </label>
        </div>
        <ul className="mt-2 max-h-64 overflow-y-auto text-sm" data-testid="recording-events">
          {events.map((e) => (
            <li key={e.seq} className="flex flex-wrap items-center gap-2 border-b border-line py-1">
              <span className="font-mono text-xs">
                #{e.seq} @{e.offset} {e.kind} ({e.source}/{e.applied})
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs">
                {JSON.stringify(e)}
              </span>
              <button
                type="button"
                className="rounded border border-line px-2 py-0.5"
                data-testid="recording-event-jump"
                onClick={() => { setOffset(e.offset); }}
              >
                {t(lang, 'recordings.jump')}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
