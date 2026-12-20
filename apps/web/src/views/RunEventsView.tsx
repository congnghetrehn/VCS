// Màn `/p/:p/run/events` — @vcs/web (M6 §8.2 RC-05, P6.2.4 Q2):
// lọc nguồn/loại/thiết bị/chữ/mức + khoảng sim và wall riêng, sắp theo
// một trục tường minh, xuất CSV/JSON đúng bộ lọc (trần 5000 nêu rõ).
import { useCallback, useEffect, useState } from 'react';
import { downloadEvents, fetchEvents, type EventsView } from '../api/run-console.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { RunTabs } from '../run/RunTabs.js';

const SOURCES = ['plant', 'audit', 'journal', 'diagnostic'];
const CATEGORIES = [
  'state', 'fault', 'alarm', 'write', 'source', 'control',
  'snapshot', 'runtime', 'assert', 'audit', 'diagnostic', 'info',
];

export default function RunEventsView({ lang, projectId, navigate }: RouteViewProps) {
  const [view, setView] = useState<EventsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState('');
  const [category, setCategory] = useState('');
  const [equipment, setEquipment] = useState('');
  const [text, setText] = useState('');
  const [severity, setSeverity] = useState('');
  const [simFrom, setSimFrom] = useState('');
  const [simTo, setSimTo] = useState('');
  const [wallFrom, setWallFrom] = useState('');
  const [wallTo, setWallTo] = useState('');
  const [axis, setAxis] = useState<'sim' | 'wall'>('sim');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');

  const query = useCallback((limit: number): string => {
    const q = new URLSearchParams();
    if (source !== '') q.set('source', source);
    if (category !== '') q.set('category', category);
    if (equipment.trim() !== '') q.set('equipment', equipment.trim());
    if (text.trim() !== '') q.set('text', text.trim());
    if (severity !== '') q.set('severity', severity);
    if (simFrom.trim() !== '') q.set('simFromMs', simFrom.trim());
    if (simTo.trim() !== '') q.set('simToMs', simTo.trim());
    if (wallFrom.trim() !== '') q.set('wallFrom', wallFrom.trim());
    if (wallTo.trim() !== '') q.set('wallTo', wallTo.trim());
    q.set('axis', axis);
    q.set('dir', dir);
    q.set('limit', String(limit));
    return q.toString();
  }, [source, category, equipment, text, severity, simFrom, simTo, wallFrom, wallTo, axis, dir]);

  const [applied, setApplied] = useState<string | null>(null);
  const reload = useCallback(async (q: string) => {
    try {
      setView(await fetchEvents(q));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const q = 'axis=sim&dir=desc&limit=500';
    setApplied(q);
    void reload(q);
  }, [projectId, reload]);

  const inputCls = 'min-h-11 rounded border border-line bg-surface px-2 py-1';
  const btnCls = 'min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50';
  const ghostCls = 'min-h-11 rounded border border-line px-3 disabled:opacity-50';

  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    testid: string,
  ) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <input className={inputCls} value={value} data-testid={testid}
        onChange={(e) => { set(e.target.value); }} />
    </label>
  );

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-events-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'run.events.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'run.events.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="events" navigate={navigate} />
      {error !== null && (
        <p role="alert" className="mt-3 rounded border border-line px-3 py-2 text-sm" data-testid="events-error">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.events.source')}
          <select className={inputCls} value={source} data-testid="events-source"
            onChange={(e) => { setSource(e.target.value); }}>
            <option value="">{t(lang, 'run.events.all')}</option>
            {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.events.category')}
          <select className={inputCls} value={category} data-testid="events-category"
            onChange={(e) => { setCategory(e.target.value); }}>
            <option value="">{t(lang, 'run.events.all')}</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        {field(t(lang, 'run.events.equipment'), equipment, setEquipment, 'events-equipment')}
        {field(t(lang, 'run.events.text'), text, setText, 'events-text')}
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.events.severity')}
          <select className={inputCls} value={severity} data-testid="events-severity"
            onChange={(e) => { setSeverity(e.target.value); }}>
            <option value="">{t(lang, 'run.events.all')}</option>
            <option value="info">info</option>
            <option value="warning">warning</option>
            <option value="error">error</option>
          </select>
        </label>
        {field(t(lang, 'run.events.simFrom'), simFrom, setSimFrom, 'events-sim-from')}
        {field(t(lang, 'run.events.simTo'), simTo, setSimTo, 'events-sim-to')}
        {field(t(lang, 'run.events.wallFrom'), wallFrom, setWallFrom, 'events-wall-from')}
        {field(t(lang, 'run.events.wallTo'), wallTo, setWallTo, 'events-wall-to')}
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.events.axis')}
          <select className={inputCls} value={axis} data-testid="events-axis"
            onChange={(e) => { setAxis(e.target.value as 'sim' | 'wall'); }}>
            <option value="sim">{t(lang, 'run.events.axis.sim')}</option>
            <option value="wall">{t(lang, 'run.events.axis.wall')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'run.events.dir')}
          <select className={inputCls} value={dir} data-testid="events-dir"
            onChange={(e) => { setDir(e.target.value as 'asc' | 'desc'); }}>
            <option value="desc">{t(lang, 'run.events.dir.desc')}</option>
            <option value="asc">{t(lang, 'run.events.dir.asc')}</option>
          </select>
        </label>
        <button type="button" className={btnCls} data-testid="events-apply"
          onClick={() => { const q = query(500); setApplied(q); void reload(q); }}>
          {t(lang, 'run.events.apply')}
        </button>
        <button type="button" className={ghostCls} data-testid="events-export-csv"
          onClick={() => {
            void downloadEvents((applied ?? query(5000)).replace('limit=500', 'limit=5000'), 'csv').catch((err: unknown) => {
              setError(err instanceof Error ? err.message : String(err));
            });
          }}>
          {t(lang, 'run.events.exportCsv')}
        </button>
        <button type="button" className={ghostCls} data-testid="events-export-json"
          onClick={() => {
            void downloadEvents((applied ?? query(5000)).replace('limit=500', 'limit=5000'), 'json-export').catch((err: unknown) => {
              setError(err instanceof Error ? err.message : String(err));
            });
          }}>
          {t(lang, 'run.events.exportJson')}
        </button>
      </div>

      {view === null && error === null && <p className="mt-4">{t(lang, 'run.events.loading')}</p>}
      {view !== null && (
        <>
          <p className="mt-3 text-sm" data-testid="events-total">
            {t(lang, 'run.events.total')}: {view.total} · plant {view.counts.bySource['plant'] ?? 0} ·
            audit {view.counts.bySource['audit'] ?? 0} · journal {view.counts.bySource['journal'] ?? 0} ·
            diagnostic {view.counts.bySource['diagnostic'] ?? 0}
          </p>
          {view.truncated && <p className="mt-1 text-sm text-muted">{t(lang, 'run.events.truncated')}</p>}
          {view.notes.map((note) => (
            <p key={note} className="mt-1 text-sm text-muted">{note}</p>
          ))}
          {view.items.length === 0 && <p className="mt-4">{t(lang, 'run.events.empty')}</p>}
          {view.items.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="events-table">
                <thead>
                  <tr>
                    <th className="px-2 py-1">{t(lang, 'run.events.col.sim')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.events.col.wall')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.events.col.source')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.events.equipment')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.events.col.summary')}</th>
                  </tr>
                </thead>
                <tbody>
                  {view.items.map((e) => (
                    <tr key={e.id} className="border-t border-line">
                      <td className="px-2 py-1">{e.simTimeMs ?? '—'}</td>
                      <td className="px-2 py-1">{e.wallAt ?? '—'}</td>
                      <td className="px-2 py-1">{e.source}/{e.category}<br />{e.kind}</td>
                      <td className="px-2 py-1">{e.equipment ?? '—'}</td>
                      <td className="px-2 py-1">{e.summary}</td>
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
