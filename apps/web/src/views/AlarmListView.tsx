// Trang AlarmList `/p/:p/hmi/alarms` — @vcs/web (M6 §10.2 HM-02/HM-06,
// P6.4.2 Q1–Q3=A): lọc trạng thái/lớp/chữ, chọn + ack/shelve/unshelve
// hàng loạt, lịch sử lọc + xuất CSV/JSON, thống kê chattering/
// standing/flood, cấu hình sửa trực tiếp etag atomic, gợi ý tick
// commit. Server ép quyền; UI ẩn/vô hiệu nút chỉ là phụ. Trạng thái
// kèm chữ + biểu tượng, không chỉ màu.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { can, type AlarmsFile } from '@vcs/schemas';
import {
  ackAlarm,
  bulkAckAlarms,
  bulkShelveAlarms,
  bulkUnshelveAlarms,
  commitAlarmSuggest,
  downloadAlarmHistory,
  fetchAlarmConfig,
  fetchAlarmHistory,
  fetchAlarmStats,
  fetchAlarmSuggest,
  fetchAlarms,
  putAlarmConfig,
  shelveAlarm,
  unshelveAlarm,
  type AlarmConfigView,
  type AlarmHistoryItem,
  type AlarmSnapshot,
  type AlarmStatsView,
  type AlarmSuggestView,
} from '../api/alarms.js';
import { fetchTrainingKiosk } from '../api/training.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import { canAckSingleAlarm, configToPutForm, filterAlarms } from './alarm-list-core.js';
import { useDirtyGuard } from '../router/router-react.js';

const STATE_ICON: Record<string, string> = {
  normal: '○',
  'active-unack': '▲',
  'active-ack': '△',
  'cleared-unack': '◆',
};
const STATES = ['active-unack', 'active-ack', 'cleared-unack', 'normal'];
const KINDS = [
  'activated', 'cleared', 'acknowledged', 'returned',
  'shelved', 'unshelved', 'suppressed', 'unsuppressed',
];
const TYPES = ['high', 'highHigh', 'low', 'lowLow', 'deviation', 'rate', 'discrete', 'expr'];

export default function AlarmListView({ lang }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canAck = role !== null && can(role, 'ackAlarm');
  // Trainee trong phiên training running được ack ĐƠN (ngoại lệ hẹp
  // server P6.4.7 Q1=A); bulk/shelve/unshelve vẫn theo ma trận canAck.
  const [traineeInTraining, setTraineeInTraining] = useState(false);
  useEffect(() => {
    if (role !== 'trainee') {
      setTraineeInTraining(false);
      return;
    }
    let alive = true;
    fetchTrainingKiosk()
      .then((k) => {
        if (alive) setTraineeInTraining(k.locked);
      })
      .catch(() => {
        if (alive) setTraineeInTraining(false);
      });
    return () => {
      alive = false;
    };
  }, [role]);
  const canAckSingle = canAckSingleAlarm(role, traineeInTraining);
  const canEdit = role !== null && can(role, 'editDefinitions');
  const [snap, setSnap] = useState<AlarmSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [textFilter, setTextFilter] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [history, setHistory] = useState<AlarmHistoryItem[]>([]);
  const [historyKind, setHistoryKind] = useState('');
  const [historyAlarm, setHistoryAlarm] = useState('');
  const [stats, setStats] = useState<AlarmStatsView | null>(null);
  const [config, setConfig] = useState<AlarmConfigView | null>(null);
  const [draft, setDraft] = useState<AlarmsFile | null>(null);
  const [suggest, setSuggest] = useState<AlarmSuggestView | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  // Dirty guard (OQ-712): draft cấu hình alarm khác bản đã lưu.
  useDirtyGuard(
    'alarm-config',
    draft !== null && config !== null && JSON.stringify(draft) !== JSON.stringify(config.file),
  );

  const reload = useCallback(async () => {
    try {
      setSnap(await fetchAlarms());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
    const timer = setInterval(() => { void reload(); }, 2000);
    return () => { clearInterval(timer); };
  }, [reload]);

  const run = useCallback(async (fn: () => Promise<void>) => {
    try {
      await fn();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const shown = useMemo(
    () =>
      snap === null
        ? []
        : filterAlarms(snap.alarms, { state: stateFilter, alarmClass: classFilter, text: textFilter }),
    [snap, stateFilter, classFilter, textFilter],
  );
  const classes = useMemo(
    () => [...new Set((snap?.alarms ?? []).map((a) => a.class))].sort(),
    [snap],
  );

  const toggle = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  const bulk = (op: 'ack' | 'shelve' | 'unshelve'): void => {
    void run(async () => {
      const ids = [...selected];
      const r =
        op === 'ack'
          ? await bulkAckAlarms(ids)
          : op === 'shelve'
            ? await bulkShelveAlarms(ids, 15 * 60 * 1000)
            : await bulkUnshelveAlarms(ids);
      setSnap(r.snapshot);
      const okCount = r.results.filter((x) => x.ok).length;
      const failed = r.results.filter((x) => !x.ok);
      setNotice(
        `${t(lang, 'alarm.list.bulkResult')}: ${String(okCount)}/${String(r.results.length)} ok` +
          (failed.length > 0
            ? ` · ${failed.map((x) => `${x.id}: ${x.error?.code ?? ''} ${x.error?.message ?? ''}`).join('; ')}`
            : ''),
      );
    });
  };

  const historyQuery = (): string => {
    const q = new URLSearchParams({ limit: '500' });
    if (historyKind !== '') q.set('kind', historyKind);
    if (historyAlarm.trim() !== '') q.set('alarmId', historyAlarm.trim());
    return q.toString();
  };

  const updateDraftAlarm = (index: number, patch: Partial<AlarmsFile['alarms'][number]>): void => {
    if (draft === null) return;
    const alarms = draft.alarms.map((a, i) => (i === index ? { ...a, ...patch } : a));
    setDraft({ ...draft, alarms });
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="alarm-list-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'alarm.list.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'alarm.list.subtitle')}</p>
      {error !== null && (
        <Alert level="error" lang={lang} testId="alarm-list-error">{error}</Alert>
      )}
      {notice !== null && (
        <Alert level="info" lang={lang} testId="alarm-list-notice">{notice}</Alert>
      )}
      {snap === null && error === null && <p className="mt-4">{t(lang, 'alarm.panel.loading')}</p>}
      {snap !== null && (
        <>
          <p className="mt-3 text-sm" data-testid="alarm-list-counts">
            {t(lang, 'alarm.panel.counts')}: active-unack {snap.counts.activeUnack} · active-ack{' '}
            {snap.counts.activeAck} · cleared-unack {snap.counts.clearedUnack} · shelved{' '}
            {snap.counts.shelved} · suppressed {snap.counts.suppressed} · sim {snap.simMs}ms
          </p>
          {snap.diagnostics.map((d) => (
            <Alert key={`${d.code}-${d.message}`} level="error" lang={lang}>
              {d.code}: {d.message}
            </Alert>
          ))}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'alarm.list.filter.state')}
              <select
                className={inputClassName}
                value={stateFilter}
                data-testid="alarm-filter-state"
                onChange={(e) => { setStateFilter(e.target.value); }}
              >
                <option value="">{t(lang, 'alarm.list.all')}</option>
                {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'alarm.list.filter.class')}
              <select
                className={inputClassName}
                value={classFilter}
                data-testid="alarm-filter-class"
                onChange={(e) => { setClassFilter(e.target.value); }}
              >
                <option value="">{t(lang, 'alarm.list.all')}</option>
                {classes.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'alarm.list.filter.text')}
              <input
                className={inputClassName}
                value={textFilter}
                data-testid="alarm-filter-text"
                onChange={(e) => { setTextFilter(e.target.value); }}
              />
            </label>
            <Button
              data-testid="alarm-select-all"
              onClick={() => { setSelected(new Set(shown.map((a) => a.id))); }}
            >
              {t(lang, 'alarm.list.selectAll')}
            </Button>
            <span className="text-sm" data-testid="alarm-selected-count">
              {t(lang, 'alarm.list.selected')}: {selected.size}
            </span>
            <Button data-testid="alarm-bulk-ack" disabled={!canAck || selected.size === 0}
              onClick={() => { bulk('ack'); }}>
              {t(lang, 'alarm.list.bulkAck')}
            </Button>
            <Button data-testid="alarm-bulk-shelve" disabled={!canAck || selected.size === 0}
              onClick={() => { bulk('shelve'); }}>
              {t(lang, 'alarm.list.bulkShelve')}
            </Button>
            <Button data-testid="alarm-bulk-unshelve" disabled={!canAck || selected.size === 0}
              onClick={() => { bulk('unshelve'); }}>
              {t(lang, 'alarm.list.bulkUnshelve')}
            </Button>
            {!canAckSingle && <span className="text-sm text-muted">{t(lang, 'alarm.panel.readonly')}</span>}
          </div>

          {shown.length === 0 && <p className="mt-4">{t(lang, 'alarm.panel.empty')}</p>}
          {shown.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="alarm-list-table">
                <thead>
                  <tr>
                    <th className="px-2 py-1" aria-label="select" />
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.state')}</th>
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.alarm')}</th>
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.value')}</th>
                    <th className="px-2 py-1">{t(lang, 'alarm.list.col.since')}</th>
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((a) => (
                    <tr key={a.id} className="border-t border-line" data-testid={`alarm-row-${a.id}`}>
                      <td className="px-2 py-1">
                        <input
                          type="checkbox"
                          aria-label={a.id}
                          data-testid={`alarm-select-${a.id}`}
                          checked={selected.has(a.id)}
                          onChange={() => { setSelected(toggle(selected, a.id)); }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <span aria-hidden="true">{STATE_ICON[a.state] ?? '?'}</span> {a.state}
                        {a.suppressed && <> · suppressed</>}
                        {a.shelvedUntilMs !== null && <> · shelved→{a.shelvedUntilMs}ms</>}
                      </td>
                      <td className="px-2 py-1">
                        <strong>{a.id}</strong> [{a.class}/P{a.priority}] {a.message[lang]}
                        {a.equipment !== undefined && <> · {a.equipment}</>}
                      </td>
                      <td className="px-2 py-1">
                        {a.lastValue === null ? '—' : String(a.lastValue)}
                        {a.unit !== undefined ? ` ${a.unit}` : ''}
                        {a.limit !== undefined ? ` / limit ${String(a.limit)}` : ''}
                      </td>
                      <td className="px-2 py-1">{a.activeSinceMs ?? '—'}</td>
                      <td className="px-2 py-1">
                        <div className="flex flex-wrap gap-1">
                          {(a.state === 'active-unack' || a.state === 'cleared-unack') && (
                            <Button data-testid={`alarm-ack-${a.id}`} disabled={!canAckSingle}
                              onClick={() => {
                                void run(async () => { setSnap((await ackAlarm(a.id)).snapshot); });
                              }}>
                              {t(lang, 'alarm.panel.ack')}
                            </Button>
                          )}
                          {a.shelvable && a.shelvedUntilMs === null && (
                            <Button data-testid={`alarm-shelve-${a.id}`} disabled={!canAck}
                              onClick={() => {
                                void run(async () => {
                                  setSnap((await shelveAlarm(a.id, 15 * 60 * 1000)).snapshot);
                                });
                              }}>
                              {t(lang, 'alarm.panel.shelve')}
                            </Button>
                          )}
                          {a.shelvedUntilMs !== null && (
                            <Button data-testid={`alarm-unshelve-${a.id}`} disabled={!canAck}
                              onClick={() => {
                                void run(async () => { setSnap((await unshelveAlarm(a.id)).snapshot); });
                              }}>
                              {t(lang, 'alarm.panel.unshelve')}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <section className="mt-8 rounded border border-line p-4" data-testid="alarm-history">
            <h2 className="text-base font-bold">{t(lang, 'alarm.history.title')}</h2>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'alarm.history.kind')}
                <select className={inputClassName} value={historyKind} data-testid="alarm-history-kind"
                  onChange={(e) => { setHistoryKind(e.target.value); }}>
                  <option value="">{t(lang, 'alarm.list.all')}</option>
                  {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'alarm.panel.col.alarm')}
                <input className={inputClassName} value={historyAlarm} data-testid="alarm-history-alarm"
                  onChange={(e) => { setHistoryAlarm(e.target.value); }} />
              </label>
              <Button data-testid="alarm-history-load" onClick={() => {
                void run(async () => { setHistory((await fetchAlarmHistory(historyQuery())).items); });
              }}>
                {t(lang, 'alarm.history.load')}
              </Button>
              <Button data-testid="alarm-history-export-csv" onClick={() => {
                void run(async () => {
                  const r = await downloadAlarmHistory('csv', historyQuery());
                  if (r.truncated) setNotice(`${t(lang, 'alarm.history.truncated')} (${String(r.total)})`);
                });
              }}>
                {t(lang, 'alarm.history.exportCsv')}
              </Button>
              <Button data-testid="alarm-history-export-json" onClick={() => {
                void run(async () => {
                  const r = await downloadAlarmHistory('json', historyQuery());
                  if (r.truncated) setNotice(`${t(lang, 'alarm.history.truncated')} (${String(r.total)})`);
                });
              }}>
                {t(lang, 'alarm.history.exportJson')}
              </Button>
            </div>
            {history.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm" data-testid="alarm-history-table">
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id} className="border-t border-line">
                        <td className="px-2 py-1">{h.simMs}ms</td>
                        <td className="px-2 py-1"><strong>{h.alarmId}</strong> {h.kind}</td>
                        <td className="px-2 py-1">{h.fromState} → {h.toState}</td>
                        <td className="px-2 py-1">{h.actor ?? '—'}{h.role ? `/${h.role}` : ''}</td>
                        <td className="px-2 py-1">{h.wallAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="mt-6 rounded border border-line p-4" data-testid="alarm-stats">
            <h2 className="text-base font-bold">{t(lang, 'alarm.stats.title')}</h2>
            <Button data-testid="alarm-stats-load" onClick={() => {
              void run(async () => { setStats(await fetchAlarmStats()); });
            }}>
              {t(lang, 'alarm.stats.load')}
            </Button>
            {stats !== null && (
              <div className="mt-2 text-sm" data-testid="alarm-stats-body">
                <p>
                  {t(lang, 'alarm.stats.chattering')}:{' '}
                  {stats.chatteringIds.length > 0 ? stats.chatteringIds.join(', ') : t(lang, 'alarm.stats.none')}
                  {' · '}{t(lang, 'alarm.stats.standing')}:{' '}
                  {stats.standingIds.length > 0 ? stats.standingIds.join(', ') : t(lang, 'alarm.stats.none')}
                  {' · '}{t(lang, 'alarm.stats.flood')}: {String(stats.flood.isFlood)}
                  {' '}(peak {stats.flood.peakActivations}
                  {stats.flood.peakWindowStartMs !== null
                    ? ` @${String(stats.flood.peakWindowStartMs)}ms`
                    : ''})
                </p>
                <p className="text-muted">
                  {t(lang, 'alarm.stats.thresholds')}: chattering &gt;
                  {stats.config.chatteringTransitions}/{stats.config.chatteringWindowMs}ms · standing &gt;
                  {stats.config.standingAfterMs}ms · flood &gt;
                  {stats.config.floodActivations}/{stats.config.floodWindowMs}ms
                </p>
                {stats.historyTruncated && <p>{t(lang, 'alarm.stats.truncated')}</p>}
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-sm" data-testid="alarm-stats-table">
                    <tbody>
                      {stats.rows.map((r) => (
                        <tr key={r.id} className="border-t border-line">
                          <td className="px-2 py-1"><strong>{r.id}</strong> [{r.class}] {r.state}</td>
                          <td className="px-2 py-1">activations {r.activations}</td>
                          <td className="px-2 py-1">transitions {r.transitions} (peak {r.maxTransitionsInWindow})</td>
                          <td className="px-2 py-1">
                            {r.chattering ? 'chattering ' : ''}
                            {r.standing ? `standing ${String(r.standingMs ?? 0)}ms` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="mt-6 rounded border border-line p-4" data-testid="alarm-config">
            <h2 className="text-base font-bold">{t(lang, 'alarm.config.title')}</h2>
            {!canEdit && <p className="mt-1 text-sm text-muted">{t(lang, 'alarm.config.readonly')}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button data-testid="alarm-config-load" onClick={() => {
                void run(async () => {
                  const loaded = await fetchAlarmConfig();
                  setConfig(loaded);
                  setDraft(structuredClone(loaded.file));
                });
              }}>
                {t(lang, 'alarm.config.load')}
              </Button>
              {draft !== null && config !== null && (
                <>
                  <Button data-testid="alarm-config-add" disabled={!canEdit} onClick={() => {
                    const firstClass = Object.keys(draft.classes)[0] ?? 'warning';
                    setDraft({
                      ...draft,
                      classes: draft.classes[firstClass] === undefined
                        ? { ...draft.classes, warning: { priority: 3, color: 'token:warn' } }
                        : draft.classes,
                      alarms: [
                        ...draft.alarms,
                        {
                          id: `ALM_NEW_${String(draft.alarms.length + 1)}`,
                          source: 'true', type: 'expr', deadband: 0,
                          onDelayMs: 0, offDelayMs: 0, class: firstClass,
                          message: { vi: 'Alarm mới', en: 'New alarm' },
                          ack: 'required', shelvable: false,
                        },
                      ],
                    });
                  }}>
                    {t(lang, 'alarm.config.add')}
                  </Button>
                  <Button variant="primary" data-testid="alarm-config-save" disabled={!canEdit}
                    onClick={() => {
                      void run(async () => {
                        const r = await putAlarmConfig(configToPutForm(draft), config.etag);
                        setSnap(r.snapshot);
                        setConfig({ ...config, file: draft, etag: r.etag });
                        setNotice(`${t(lang, 'alarm.config.saved')}: ${r.etag.slice(0, 12)}…`);
                      });
                    }}>
                    {t(lang, 'alarm.config.save')}
                  </Button>
                </>
              )}
            </div>
            {draft !== null && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm" data-testid="alarm-config-table">
                  <thead>
                    <tr>
                      <th className="px-2 py-1">id</th>
                      <th className="px-2 py-1">source</th>
                      <th className="px-2 py-1">type</th>
                      <th className="px-2 py-1">limit</th>
                      <th className="px-2 py-1">deadband</th>
                      <th className="px-2 py-1">onDelayMs</th>
                      <th className="px-2 py-1">class</th>
                      <th className="px-2 py-1">ack</th>
                      <th className="px-2 py-1">shelvable</th>
                      <th className="px-2 py-1">message vi</th>
                      <th className="px-2 py-1">message en</th>
                      <th className="px-2 py-1" aria-label="remove" />
                    </tr>
                  </thead>
                  <tbody>
                    {draft.alarms.map((a, i) => (
                      <tr key={`${a.id}-${String(i)}`} className="border-t border-line">
                        <td className="px-2 py-1">
                          <input className={inputClassName} value={a.id} disabled={!canEdit}
                            data-testid={`alarm-config-id-${String(i)}`} aria-label={`id ${a.id}`}
                            onChange={(e) => { updateDraftAlarm(i, { id: e.target.value }); }} />
                        </td>
                        <td className="px-2 py-1">
                          <input className={inputClassName} value={a.source} disabled={!canEdit} aria-label={`source ${a.id}`}
                            onChange={(e) => { updateDraftAlarm(i, { source: e.target.value }); }} />
                        </td>
                        <td className="px-2 py-1">
                          <select className={inputClassName} value={a.type} disabled={!canEdit} aria-label={`type ${a.id}`}
                            onChange={(e) => {
                              updateDraftAlarm(i, { type: e.target.value as typeof a.type });
                            }}>
                            {TYPES.map((ty) => <option key={ty} value={ty}>{ty}</option>)}
                          </select>
                        </td>
                        <td className="px-2 py-1">
                          <input className={inputClassName} type="number" disabled={!canEdit}
                            value={a.limit ?? ''} aria-label={`limit ${a.id}`}
                            onChange={(e) => {
                              updateDraftAlarm(i, {
                                limit: e.target.value === '' ? undefined : Number(e.target.value),
                              });
                            }} />
                        </td>
                        <td className="px-2 py-1">
                          <input className={inputClassName} type="number" disabled={!canEdit}
                            value={a.deadband} aria-label={`deadband ${a.id}`}
                            onChange={(e) => { updateDraftAlarm(i, { deadband: Number(e.target.value) }); }} />
                        </td>
                        <td className="px-2 py-1">
                          <input className={inputClassName} type="number" disabled={!canEdit}
                            value={a.onDelayMs} aria-label={`onDelayMs ${a.id}`}
                            onChange={(e) => { updateDraftAlarm(i, { onDelayMs: Number(e.target.value) }); }} />
                        </td>
                        <td className="px-2 py-1">
                          <select className={inputClassName} value={a.class} disabled={!canEdit} aria-label={`class ${a.id}`}
                            onChange={(e) => { updateDraftAlarm(i, { class: e.target.value }); }}>
                            {Object.keys(draft.classes).map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1">
                          <select className={inputClassName} value={a.ack} disabled={!canEdit} aria-label={`ack ${a.id}`}
                            onChange={(e) => {
                              updateDraftAlarm(i, { ack: e.target.value as typeof a.ack });
                            }}>
                            <option value="required">required</option>
                            <option value="none">none</option>
                          </select>
                        </td>
                        <td className="px-2 py-1">
                          <input type="checkbox" checked={a.shelvable} disabled={!canEdit}
                            aria-label={`shelvable ${a.id}`}
                            onChange={(e) => { updateDraftAlarm(i, { shelvable: e.target.checked }); }} />
                        </td>
                        <td className="px-2 py-1">
                          <input className={inputClassName} value={a.message.vi} disabled={!canEdit} aria-label={`message vi ${a.id}`}
                            onChange={(e) => {
                              updateDraftAlarm(i, { message: { ...a.message, vi: e.target.value } });
                            }} />
                        </td>
                        <td className="px-2 py-1">
                          <input className={inputClassName} value={a.message.en} disabled={!canEdit} aria-label={`message en ${a.id}`}
                            onChange={(e) => {
                              updateDraftAlarm(i, { message: { ...a.message, en: e.target.value } });
                            }} />
                        </td>
                        <td className="px-2 py-1">
                          <Button disabled={!canEdit} data-testid={`alarm-config-remove-${String(i)}`}
                            onClick={() => {
                              setDraft({ ...draft, alarms: draft.alarms.filter((_, j) => j !== i) });
                            }}>
                            {t(lang, 'alarm.config.remove')}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  {(
                    [
                      ['chatteringTransitions', 'chatteringTransitions'],
                      ['chatteringWindowMs', 'chatteringWindowMs'],
                      ['standingAfterMs', 'standingAfterMs'],
                      ['floodActivations', 'floodActivations'],
                      ['floodWindowMs', 'floodWindowMs'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-1">
                      statistics.{label}
                      <input
                        className={inputClassName}
                        type="number"
                        disabled={!canEdit}
                        data-testid={`alarm-config-stat-${key}`}
                        value={draft.statistics?.[key] ?? config?.statistics[key] ?? ''}
                        onChange={(e) => {
                          setDraft({
                            ...draft,
                            statistics: {
                              ...(draft.statistics ?? {}),
                              [key]: Number(e.target.value),
                            },
                          });
                        }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mt-6 rounded border border-line p-4" data-testid="alarm-suggest">
            <h2 className="text-base font-bold">{t(lang, 'alarm.suggest.title')}</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button data-testid="alarm-suggest-load" onClick={() => {
                void run(async () => {
                  setSuggest(await fetchAlarmSuggest());
                  setTicked(new Set());
                });
              }}>
                {t(lang, 'alarm.suggest.load')}
              </Button>
              {suggest !== null && (
                <Button variant="primary" data-testid="alarm-suggest-commit"
                  disabled={!canEdit || ticked.size === 0}
                  onClick={() => {
                    void run(async () => {
                      const r = await commitAlarmSuggest([...ticked], suggest.etag);
                      setNotice(`${t(lang, 'alarm.suggest.committed')}: ${r.committed.join(', ')}`);
                      setSuggest(await fetchAlarmSuggest());
                      setTicked(new Set());
                      await reload();
                    });
                  }}>
                  {t(lang, 'alarm.suggest.commit')} ({ticked.size})
                </Button>
              )}
            </div>
            {suggest !== null && (
              <ul className="mt-3 flex flex-col gap-2 text-sm" data-testid="alarm-suggest-list">
                {suggest.suggestions.map((s) => (
                  <li key={s.def.id} className="border-t border-line pt-2">
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        data-testid={`alarm-suggest-tick-${s.def.id}`}
                        disabled={!canEdit || s.conflict !== undefined}
                        checked={ticked.has(s.def.id)}
                        onChange={() => { setTicked(toggle(ticked, s.def.id)); }}
                      />
                      <span>
                        <strong>{s.def.id}</strong> [{s.sourceKind}] {s.def.type} source={s.def.source}
                        {s.def.limit !== undefined ? ` limit=${String(s.def.limit)}` : ''}
                        <br />
                        <span className="text-muted">{s.evidence}</span>
                        {s.conflict !== undefined && (
                          <>
                            <br />
                            <span>{t(lang, 'alarm.suggest.conflict')}: {s.conflict}</span>
                          </>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
