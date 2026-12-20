// Màn `/p/:p/run/scope` — @vcs/web (M6 §8.2, P6.2.3 Q1/Q3): tối đa
// 16 tín hiệu (≥8 theo spec), bool bậc thang + analog nhiều trục Y
// qua TraceChart/uPlot nạp lười chỉ ở route này, trigger cạnh/mức/
// biểu thức pre/post, cursor A/B Δt/Δy, zoom/pan, ghim xem lại
// history (TraceStore qua /run/history) gộp live, xuất CSV BOM/PNG.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { can, type ScopeTrigger } from '@vcs/schemas';
import { fetchHistory, type HistoryResponse } from '../api/recordings.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { compileWatchExpr } from '../run/expr-eval.js';
import {
  cursorDelta,
  findTrigger,
  liveRange,
  mergeLivePoints,
  panRange,
  readCursor,
  seriesStats,
  seriesToCsv,
  triggerWindow,
  valueAt,
  windowPoints,
  zoomRange,
  type NamedSeries,
  type SeriesPoint,
  type TimeRange,
} from '../run/run-core.js';
import { RunLayoutBar } from '../run/RunLayoutBar.js';
import { RunTabs } from '../run/RunTabs.js';
import { subscribeRunTags, useRunStore } from '../run/run-store.js';
import { TraceChart, type TraceChartHandle } from '../run/TraceChart.js';
import { traceColor, type TraceSignal } from '../run/trace-data.js';
import { useRunLayouts } from '../run/use-run-layouts.js';
import { useShellStore } from '../shell/shell-store.js';

const MAX_SIGNALS = 16;

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function RunScopeView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const simTimeMs = useShellStore((s) => s.sim?.simTimeMs ?? 0);
  const canSave = role === null || can(role, 'editDefinitions');
  const defs = useRunStore((s) => s.defs);
  const values = useRunStore((s) => s.values);
  const liveSeries = useRunStore((s) => s.series);
  const droppedLive = useRunStore((s) => s.droppedLive);
  const layouts = useRunLayouts(projectId, defs);
  const layout = layouts.activeLayout;
  const [notice, setNotice] = useState<string | null>(null);
  const [addDraft, setAddDraft] = useState('');
  const [history, setHistory] = useState<Record<string, HistoryResponse>>({});
  const [pinned, setPinned] = useState<TimeRange | null>(null);
  const [cursorA, setCursorA] = useState<number | null>(null);
  const [cursorB, setCursorB] = useState<number | null>(null);
  const [triggerAt, setTriggerAt] = useState<number | null>(null);
  const chartRef = useRef<TraceChartHandle | null>(null);

  useEffect(() => subscribeRunTags(), []);

  const windowMs = layout.windowMs ?? 60_000;
  // Lượng tử hóa đầu sống 250 ms để không render lại mỗi delta 10 Hz.
  const liveEnd = Math.floor(simTimeMs / 250) * 250;
  const range: TimeRange = pinned ?? liveRange(Math.max(liveEnd, windowMs), windowMs);

  const signalTags = useMemo(
    () => layout.scopeSignals.map((s) => s.tag),
    [layout.scopeSignals],
  );
  const triggerTag = layout.trigger?.tag;
  const historyTags = useMemo(() => {
    const tags = new Set(signalTags);
    if (triggerTag !== undefined) tags.add(triggerTag);
    return [...tags];
  }, [signalTags, triggerTag]);

  const reloadHistory = useCallback(async (): Promise<void> => {
    const entries = await Promise.all(
      historyTags.map(async (tag) => {
        try {
          return [tag, await fetchHistory(tag, 4000, 'minmax')] as const;
        } catch {
          return null;
        }
      }),
    );
    setHistory((prev) => {
      const next = { ...prev };
      for (const entry of entries) {
        if (entry !== null) next[entry[0]] = entry[1];
      }
      return next;
    });
  }, [historyTags]);

  useEffect(() => {
    void reloadHistory();
  }, [reloadHistory]);

  const mergedPoints = useCallback(
    (tag: string): SeriesPoint[] =>
      mergeLivePoints(history[tag]?.points ?? [], liveSeries.get(tag) ?? [], 20_000).points,
    [history, liveSeries],
  );

  const signals = useMemo<TraceSignal[]>(
    () =>
      layout.scopeSignals.map((signal, i) => {
        const def = defs.find((d) => d.name === signal.tag);
        return {
          id: signal.tag,
          label:
            def?.scaling?.unit !== undefined
              ? `${signal.tag} (${def.scaling.unit})`
              : signal.tag,
          color: signal.color ?? traceColor(i),
          ...(signal.axis !== undefined ? { axis: signal.axis } : {}),
          stepped: def?.type === 'Bool',
          points: mergedPoints(signal.tag),
        };
      }),
    [layout.scopeSignals, defs, mergedPoints],
  );

  const updateTrigger = (patch: Partial<ScopeTrigger>): void => {
    layouts.updateActiveLayout((l) => ({
      ...l,
      trigger: {
        mode: 'off',
        edge: 'rising',
        preMs: 5000,
        postMs: 5000,
        ...(l.trigger ?? {}),
        ...patch,
      },
    }));
  };

  const findAndPinTrigger = (): void => {
    const trigger = layout.trigger;
    if (trigger === undefined || trigger.mode === 'off') return;
    let points: SeriesPoint[] = [];
    if (trigger.mode === 'expr') {
      const expr = trigger.expr ?? '';
      const compiled = compileWatchExpr(expr, defs);
      if (!compiled.ok) {
        setNotice(compiled.error);
        return;
      }
      // Lưới thời gian = hợp điểm của tín hiệu đang vẽ + trigger tag.
      const times = new Set<number>();
      for (const signal of signals) {
        for (const p of signal.points) times.add(p.t);
      }
      const sorted = [...times].sort((a, b) => a - b).slice(-4000);
      const seriesByTag = new Map(defs.map((d) => [d.name, mergedPoints(d.name)]));
      points = sorted.map((time) => {
        const valuesByTag = new Map<string, boolean | number | string>();
        defs.forEach((def, i) => {
          const pts = seriesByTag.get(def.name) ?? [];
          const v = pts.length > 0 ? valueAt(pts, time) : undefined;
          const current = values[i];
          if (v !== undefined) valuesByTag.set(def.name, def.type === 'Bool' ? v !== 0 : v);
          else if (current !== undefined) valuesByTag.set(def.name, current);
        });
        const value = compiled.evaluate(valuesByTag, time);
        return { t: time, v: value === true ? 1 : value === false ? 0 : Number(value) || 0 };
      });
    } else if (trigger.tag !== undefined) {
      points = mergedPoints(trigger.tag);
    }
    const at = findTrigger(points, {
      edge: trigger.edge,
      ...(trigger.mode === 'level' && trigger.level !== undefined
        ? { level: trigger.level }
        : {}),
    });
    if (at === undefined) {
      setTriggerAt(null);
      setNotice(t(lang, 'run.scope.trigger.none'));
      return;
    }
    setNotice(null);
    setTriggerAt(at);
    setPinned(triggerWindow(at, trigger.preMs, trigger.postMs));
    setCursorA(at);
  };

  const exportCsv = (): void => {
    const named: NamedSeries[] = signals.map((signal) => ({
      id: signal.id,
      stepped: signal.stepped,
      points: signal.points,
    }));
    download(
      'scope.csv',
      new Blob([seriesToCsv(named, range)], { type: 'text/csv;charset=utf-8' }),
    );
  };

  const exportPng = (): void => {
    const dataUrl = chartRef.current?.toPng();
    if (dataUrl === undefined || dataUrl === null) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'scope.png';
    a.click();
  };

  const readingA = cursorA !== null ? readCursor(signals, cursorA) : null;
  const readingB = cursorB !== null ? readCursor(signals, cursorB) : null;
  const delta =
    readingA !== null && readingB !== null ? cursorDelta(readingA, readingB) : null;
  const trigger = layout.trigger;

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-scope-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'run.scope.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'run.scope.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="scope" navigate={navigate} />
      <RunLayoutBar lang={lang} layouts={layouts} canSave={canSave} />
      {(notice !== null || layouts.error !== null) && (
        <p className="mt-2 text-sm font-semibold" role="alert" data-testid="scope-notice">
          {notice ?? layouts.error}
        </p>
      )}
      {droppedLive > 0 && (
        <p className="mt-1 text-sm" data-testid="scope-dropped-live">
          {t(lang, 'run.scope.droppedLive')}: {droppedLive}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.signal')}
          <input
            className="min-h-11 rounded border border-line bg-surface px-2"
            list="scope-tag-list"
            data-testid="scope-add-signal"
            value={addDraft}
            onChange={(e) => { setAddDraft(e.target.value); }}
          />
        </label>
        <datalist id="scope-tag-list">
          {defs.map((def) => (
            <option key={def.name} value={def.name} />
          ))}
        </datalist>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
          disabled={addDraft.trim() === '' || signalTags.length >= MAX_SIGNALS}
          data-testid="scope-add-signal-btn"
          onClick={() => {
            const tag = addDraft.trim();
            if (signalTags.includes(tag)) return;
            layouts.updateActiveLayout((l) => ({
              ...l,
              scopeSignals: [...l.scopeSignals, { tag }],
            }));
            setAddDraft('');
          }}
        >
          {t(lang, 'run.scope.addSignal')}
        </button>
        <span className="text-sm text-muted" data-testid="scope-signal-count">
          {signalTags.length}/{MAX_SIGNALS}
        </span>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.window')}
          <input
            type="number"
            min={1000}
            step={1000}
            className="min-h-11 w-32 rounded border border-line bg-surface px-2"
            data-testid="scope-window"
            value={windowMs}
            onChange={(e) => {
              const value = Math.max(1000, Number(e.target.value) || 60_000);
              layouts.updateActiveLayout((l) => ({ ...l, windowMs: value }));
            }}
          />
        </label>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-mode"
          onClick={() => { setPinned(pinned === null ? range : null); }}
        >
          {pinned === null ? t(lang, 'run.scope.pinned') : t(lang, 'run.scope.live')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-zoom-in"
          onClick={() => { setPinned(zoomRange(range, 0.5)); }}
        >
          {t(lang, 'run.scope.zoomIn')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-zoom-out"
          onClick={() => { setPinned(zoomRange(range, 2)); }}
        >
          {t(lang, 'run.scope.zoomOut')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-pan-left"
          onClick={() => { setPinned(panRange(range, -(range.to - range.from) / 4)); }}
        >
          {t(lang, 'run.scope.panLeft')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-pan-right"
          onClick={() => { setPinned(panRange(range, (range.to - range.from) / 4)); }}
        >
          {t(lang, 'run.scope.panRight')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-live"
          onClick={() => { setPinned(null); }}
        >
          {t(lang, 'run.scope.zoomReset')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-refresh-history"
          onClick={() => { void reloadHistory(); }}
        >
          {t(lang, 'run.scope.refreshHistory')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-export-csv"
          onClick={exportCsv}
        >
          {t(lang, 'run.scope.exportCsv')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded border border-line px-3"
          data-testid="scope-export-png"
          onClick={exportPng}
        >
          {t(lang, 'run.scope.exportPng')}
        </button>
      </div>

      {signals.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{t(lang, 'run.scope.empty')}</p>
      ) : (
        <div className="mt-3" data-testid="scope-chart-wrap">
          <TraceChart
            ref={chartRef}
            signals={signals}
            range={range}
            cursorA={cursorA ?? undefined}
            cursorB={cursorB ?? undefined}
            triggerT={triggerAt ?? undefined}
            ariaLabel={t(lang, 'run.scope.title')}
            onCursor={(timeMs, which) => {
              if (which === 'A') setCursorA(timeMs);
              else setCursorB(timeMs);
            }}
            onRangeChange={(next) => { setPinned(next); }}
          />
          <p className="text-sm text-muted">{t(lang, 'run.scope.cursorHint')}</p>
        </div>
      )}

      <ul className="mt-3 grid gap-2 lg:grid-cols-2" data-testid="scope-legend">
        {layout.scopeSignals.map((signal, i) => {
          const trace = signals[i] as TraceSignal;
          const stats = seriesStats(windowPoints(trace.points, range.from, range.to));
          const hist = history[signal.tag];
          return (
            <li
              key={signal.tag}
              className="flex flex-wrap items-center gap-2 rounded border border-line p-2"
              data-testid={`scope-signal-${signal.tag}`}
            >
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-sm"
                style={{ background: trace.color }}
              />
              <strong className="font-mono">{trace.label}</strong>
              <span className="text-sm text-muted">
                {t(lang, 'run.scope.min')} {stats?.min ?? '—'} · {t(lang, 'run.scope.maxStat')}{' '}
                {stats?.max ?? '—'} · {t(lang, 'run.scope.last')} {stats?.last ?? '—'}
              </span>
              {hist !== undefined && (hist.downsampled || hist.droppedTotal > 0) && (
                <span className="text-sm">
                  {t(lang, 'run.scope.historyInfo')}: {hist.points.length}/{hist.totalInRange}
                  {hist.droppedTotal > 0 ? ` dropped ${String(hist.droppedTotal)}` : ''}
                </span>
              )}
              <label className="flex items-center gap-1 text-sm">
                {t(lang, 'run.scope.axis')}
                <input
                  className="min-h-11 w-24 rounded border border-line bg-surface px-2"
                  data-testid={`scope-axis-${signal.tag}`}
                  value={signal.axis ?? ''}
                  placeholder="analog"
                  onChange={(e) => {
                    const axis = e.target.value.trim();
                    layouts.updateActiveLayout((l) => ({
                      ...l,
                      scopeSignals: l.scopeSignals.map((s) =>
                        s.tag === signal.tag
                          ? { tag: s.tag, ...(s.color !== undefined ? { color: s.color } : {}), ...(axis !== '' ? { axis } : {}) }
                          : s,
                      ),
                    }));
                  }}
                />
              </label>
              <label className="flex items-center gap-1 text-sm">
                {t(lang, 'run.scope.color')}
                <input
                  type="color"
                  className="min-h-11 w-14 rounded border border-line bg-surface"
                  data-testid={`scope-color-${signal.tag}`}
                  value={trace.color}
                  onChange={(e) => {
                    layouts.updateActiveLayout((l) => ({
                      ...l,
                      scopeSignals: l.scopeSignals.map((s) =>
                        s.tag === signal.tag ? { ...s, color: e.target.value } : s,
                      ),
                    }));
                  }}
                />
              </label>
              <button
                type="button"
                className="min-h-11 rounded border border-line px-2"
                data-testid={`scope-remove-${signal.tag}`}
                onClick={() => {
                  layouts.updateActiveLayout((l) => ({
                    ...l,
                    scopeSignals: l.scopeSignals.filter((s) => s.tag !== signal.tag),
                  }));
                }}
              >
                {t(lang, 'run.scope.remove')}
              </button>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-6 font-bold">{t(lang, 'run.scope.trigger')}</h2>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.trigger.mode')}
          <select
            className="min-h-11 rounded border border-line bg-surface px-2"
            data-testid="scope-trigger-mode"
            value={trigger?.mode ?? 'off'}
            onChange={(e) => {
              updateTrigger({ mode: e.target.value as ScopeTrigger['mode'] });
            }}
          >
            <option value="off">{t(lang, 'run.scope.trigger.off')}</option>
            <option value="edge">{t(lang, 'run.scope.trigger.edge')}</option>
            <option value="level">{t(lang, 'run.scope.trigger.level')}</option>
            <option value="expr">{t(lang, 'run.scope.trigger.expr')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.trigger.tag')}
          <input
            className="min-h-11 rounded border border-line bg-surface px-2"
            list="scope-tag-list"
            data-testid="scope-trigger-tag"
            value={trigger?.tag ?? ''}
            onChange={(e) => { updateTrigger({ tag: e.target.value }); }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.trigger.exprLabel')}
          <input
            className="min-h-11 w-64 rounded border border-line bg-surface px-2"
            data-testid="scope-trigger-expr"
            value={trigger?.expr ?? ''}
            onChange={(e) => { updateTrigger({ expr: e.target.value }); }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.trigger.edge')}
          <select
            className="min-h-11 rounded border border-line bg-surface px-2"
            data-testid="scope-trigger-edge"
            value={trigger?.edge ?? 'rising'}
            onChange={(e) => {
              updateTrigger({ edge: e.target.value as ScopeTrigger['edge'] });
            }}
          >
            <option value="rising">{t(lang, 'run.scope.trigger.rising')}</option>
            <option value="falling">{t(lang, 'run.scope.trigger.falling')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.trigger.levelValue')}
          <input
            type="number"
            className="min-h-11 w-28 rounded border border-line bg-surface px-2"
            data-testid="scope-trigger-level"
            value={trigger?.level ?? ''}
            onChange={(e) => { updateTrigger({ level: Number(e.target.value) }); }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.trigger.pre')}
          <input
            type="number"
            min={0}
            className="min-h-11 w-28 rounded border border-line bg-surface px-2"
            data-testid="scope-trigger-pre"
            value={trigger?.preMs ?? 5000}
            onChange={(e) => { updateTrigger({ preMs: Math.max(0, Number(e.target.value) || 0) }); }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.trigger.post')}
          <input
            type="number"
            min={0}
            className="min-h-11 w-28 rounded border border-line bg-surface px-2"
            data-testid="scope-trigger-post"
            value={trigger?.postMs ?? 5000}
            onChange={(e) => { updateTrigger({ postMs: Math.max(0, Number(e.target.value) || 0) }); }}
          />
        </label>
        <button
          type="button"
          className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50"
          disabled={trigger === undefined || trigger.mode === 'off'}
          data-testid="scope-trigger-find"
          onClick={findAndPinTrigger}
        >
          {t(lang, 'run.scope.trigger.find')}
        </button>
        {triggerAt !== null && (
          <span className="text-sm font-semibold" data-testid="scope-trigger-at">
            {t(lang, 'run.scope.trigger.at')} {triggerAt} ms
          </span>
        )}
      </div>

      <h2 className="mt-6 font-bold">Cursor</h2>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.cursorA')}
          <input
            type="number"
            className="min-h-11 w-36 rounded border border-line bg-surface px-2"
            data-testid="scope-cursor-a"
            value={cursorA ?? ''}
            onChange={(e) => { setCursorA(e.target.value === '' ? null : Number(e.target.value)); }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.scope.cursorB')}
          <input
            type="number"
            className="min-h-11 w-36 rounded border border-line bg-surface px-2"
            data-testid="scope-cursor-b"
            value={cursorB ?? ''}
            onChange={(e) => { setCursorB(e.target.value === '' ? null : Number(e.target.value)); }}
          />
        </label>
        {delta !== null && (
          <span className="text-sm font-semibold" data-testid="scope-delta-t">
            {t(lang, 'run.scope.deltaT')} = {delta.dtMs} ms
          </span>
        )}
      </div>
      {delta !== null && (
        <table className="mt-2 w-full max-w-3xl text-left text-sm" data-testid="scope-cursor-table">
          <thead>
            <tr>
              <th className="py-1">{t(lang, 'run.scope.signal')}</th>
              <th>{t(lang, 'run.scope.valueA')}</th>
              <th>{t(lang, 'run.scope.valueB')}</th>
              <th>{t(lang, 'run.scope.deltaY')}</th>
            </tr>
          </thead>
          <tbody>
            {signals.map((signal, i) => (
              <tr key={signal.id} data-testid={`scope-cursor-row-${signal.id}`}>
                <td className="py-1 font-mono">{signal.id}</td>
                <td>{readingA?.values[i] ?? '—'}</td>
                <td>{readingB?.values[i] ?? '—'}</td>
                <td>{delta.dy[i] ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
