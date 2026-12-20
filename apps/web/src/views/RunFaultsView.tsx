// Màn `/p/:p/run/faults` — @vcs/web (M6 §8.2 RC-04, P6.2.4 Q3):
// lỗi thiết bị/tín hiệu có lịch + đếm ngược, preset, source/manual,
// trạng thái nhanh; series-csv hiện disabled + RUN-W001. Server ép
// quyền injectFault/controlSim (§3.4), UI chỉ ẩn/disable theo vai.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { can, type FaultTiming, type SourceSpec } from '@vcs/schemas';
import {
  applyFaultPreset,
  clearAllFaults,
  clearFault,
  fetchFaults,
  injectFault,
  setFaultManual,
  setFaultSource,
  type FaultsView,
} from '../api/run-console.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { RunTabs } from '../run/RunTabs.js';
import { useShellStore } from '../shell/shell-store.js';

function parseScalar(text: string): number | boolean {
  const v = text.trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`giá trị '${text}' không phải số/true/false`);
  return n;
}

function parseSource(kind: string, text: string): SourceSpec {
  const parts = text.split(',').map((x) => x.trim());
  const num = (i: number): number => {
    const n = Number(parts[i]);
    if (!Number.isFinite(n)) throw new Error(`tham số nguồn '${parts[i] ?? ''}' không phải số`);
    return n;
  };
  switch (kind) {
    case 'manual': return { kind: 'manual', value: parseScalar(text) };
    case 'const': return { kind: 'const', value: parseScalar(text) };
    case 'ramp': return { kind: 'ramp', from: num(0), to: num(1), durationMs: num(2) };
    case 'sine': return { kind: 'sine', amplitude: num(0), offset: num(1), periodMs: num(2) };
    case 'link': return { kind: 'link', equipment: parts[0] ?? '', observable: parts[1] ?? '' };
    default: throw new Error(`nguồn '${kind}' chưa hỗ trợ`);
  }
}

export default function RunFaultsView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canInject = role === null || can(role, 'injectFault');
  const canControl = role === null || can(role, 'controlSim');
  const [view, setView] = useState<FaultsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [equipmentId, setEquipmentId] = useState('');
  const [faultId, setFaultId] = useState('');
  const [preset, setPreset] = useState('');
  const [roleName, setRoleName] = useState('');
  const [signalType, setSignalType] = useState('');
  const [params, setParams] = useState<Record<string, string>>({});
  const [whenKind, setWhenKind] = useState<'now' | 'after' | 'time'>('now');
  const [whenValue, setWhenValue] = useState('5000');
  const [duration, setDuration] = useState('');
  const [sourceKind, setSourceKind] = useState('manual');
  const [sourceName, setSourceName] = useState('');
  const [sourceValue, setSourceValue] = useState('0');
  const [manualValue, setManualValue] = useState('0');

  const reload = useCallback(async () => {
    try {
      const next = await fetchFaults();
      setView(next);
      setError(null);
      setEquipmentId((prev) =>
        prev !== '' && next.equipment.some((e) => e.id === prev)
          ? prev
          : (next.equipment[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => { void reload(); }, [reload, projectId]);
  useEffect(() => {
    const timer = setInterval(() => { void reload(); }, 1000);
    return () => { clearInterval(timer); };
  }, [reload]);

  const equipment = useMemo(
    () => view?.equipment.find((e) => e.id === equipmentId),
    [view, equipmentId],
  );
  const roleView = equipment?.roles.find((r) => r.role === roleName) ?? equipment?.roles[0];
  const typeView = roleView?.signalFaultTypes.find((x) => x.type === signalType)
    ?? roleView?.signalFaultTypes[0];

  const timing = (): FaultTiming => {
    if (whenKind === 'now') return { at: 'now' };
    const v = Number(whenValue);
    if (!Number.isInteger(v) || v < 0) throw new Error('thời điểm phải là số nguyên ms ≥ 0');
    return whenKind === 'after' ? { at: 'after', afterMs: v } : { at: 'time', timeMs: v };
  };
  const durationMs = (): number | undefined => {
    if (duration.trim() === '') return undefined;
    const v = Number(duration);
    if (!Number.isInteger(v) || v <= 0) throw new Error('thời lượng phải là số nguyên ms > 0');
    return v;
  };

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

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-faults-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'run.faults.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'run.faults.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="faults" navigate={navigate} />
      {!canInject && <p className="mt-2 text-sm text-muted">{t(lang, 'run.faults.readOnly')}</p>}
      {error !== null && (
        <p role="alert" className="mt-3 rounded border border-line px-3 py-2 text-sm" data-testid="faults-error">
          {error}{' '}
          <button type="button" className={ghostCls} onClick={() => { void reload(); }}>
            {t(lang, 'run.retry')}
          </button>
        </p>
      )}
      {notice !== null && <p className="mt-3 text-sm" data-testid="faults-notice">{notice}</p>}
      {view === null && error === null && <p className="mt-4">{t(lang, 'run.faults.loading')}</p>}
      {view !== null && !view.hasPlant && <p className="mt-4">{t(lang, 'run.faults.empty')}</p>}
      {view !== null && view.hasPlant && (
        <>
          <p className="mt-3 text-sm" data-testid="faults-counts">
            {t(lang, 'run.simTime')}: {view.simTimeMs} ms · {view.state} ·{' '}
            {t(lang, 'run.faults.counts')}: {view.counts.pending} {t(lang, 'run.faults.pending')},{' '}
            {view.counts.active} {t(lang, 'run.faults.active')}
          </p>
          {view.diagnostics.map((d) => (
            <p key={d.code} className="mt-1 text-sm text-muted">{d.code}: {d.message}</p>
          ))}

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'run.faults.equipment')}
              <select
                className={inputCls} value={equipmentId} data-testid="fault-equipment"
                onChange={(e) => { setEquipmentId(e.target.value); setFaultId(''); setPreset(''); setRoleName(''); setSignalType(''); }}
              >
                {view.equipment.map((e) => (
                  <option key={e.id} value={e.id}>{e.id} ({e.model})</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'run.faults.when')}
              <select
                className={inputCls} value={whenKind} data-testid="fault-when"
                onChange={(e) => { setWhenKind(e.target.value as 'now' | 'after' | 'time'); }}
              >
                <option value="now">{t(lang, 'run.faults.when.now')}</option>
                <option value="after">{t(lang, 'run.faults.when.after')}</option>
                <option value="time">{t(lang, 'run.faults.when.time')}</option>
              </select>
            </label>
            {whenKind !== 'now' && (
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'run.faults.whenValue')}
                <input className={inputCls} value={whenValue} inputMode="numeric" data-testid="fault-when-value"
                  onChange={(e) => { setWhenValue(e.target.value); }} />
              </label>
            )}
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'run.faults.duration')}
              <input className={inputCls} value={duration} inputMode="numeric" data-testid="fault-duration"
                onChange={(e) => { setDuration(e.target.value); }} />
            </label>
          </div>

          {equipment !== undefined && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="rounded border border-line p-3">
                <h2 className="font-semibold">{equipment.id} · {t(lang, 'run.faults.model')} {equipment.model}</h2>
                <p className="mt-1 text-sm text-muted">
                  {t(lang, 'run.faults.observables')}:{' '}
                  {Object.entries(equipment.observables).map(([k, v]) => `${k}=${String(v)}`).join(' · ') || '—'}
                </p>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.deviceFault')}
                    <select className={inputCls} data-testid="fault-def"
                      value={faultId || (equipment.faultDefs[0]?.id ?? '')}
                      onChange={(e) => { setFaultId(e.target.value); }}>
                      {equipment.faultDefs.map((f) => (
                        <option key={f.id} value={f.id}>{f.id} — {f.description}</option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className={btnCls} data-testid="fault-inject"
                    disabled={!canInject || busy || equipment.faultDefs.length === 0}
                    onClick={() => {
                      void runAction(async () => {
                        const r = await injectFault({
                          target: { equipment: equipment.id, fault: faultId || (equipment.faultDefs[0]?.id ?? '') },
                          when: timing(),
                          ...(durationMs() !== undefined ? { durationMs: durationMs() } : {}),
                        });
                        return `${t(lang, 'run.faults.done')}: ${r.id}`;
                      });
                    }}>
                    {t(lang, 'run.faults.inject')}
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.preset')}
                    <select className={inputCls} data-testid="fault-preset"
                      value={preset || (equipment.presets[0]?.name ?? '')}
                      onChange={(e) => { setPreset(e.target.value); }}>
                      {equipment.presets.map((p) => (
                        <option key={p.name} value={p.name}>{p.name} — {p.description}</option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className={ghostCls} data-testid="fault-preset-apply"
                    disabled={!canInject || busy || equipment.presets.length === 0}
                    onClick={() => {
                      void runAction(async () => {
                        const r = await applyFaultPreset(
                          equipment.id, preset || (equipment.presets[0]?.name ?? ''), timing(),
                        );
                        return `${t(lang, 'run.faults.done')}: ${r.id}`;
                      });
                    }}>
                    {t(lang, 'run.faults.applyPreset')}
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.role')}
                    <select className={inputCls} data-testid="fault-role"
                      value={roleView?.role ?? ''}
                      onChange={(e) => { setRoleName(e.target.value); setSignalType(''); }}>
                      {equipment.roles.map((r) => (
                        <option key={r.role} value={r.role}>
                          {r.role} ({r.kind}{r.tag !== undefined ? ` → ${r.tag}` : ''})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.signalType')}
                    <select className={inputCls} data-testid="fault-signal-type"
                      value={typeView?.type ?? ''}
                      onChange={(e) => { setSignalType(e.target.value); }}>
                      {(roleView?.signalFaultTypes ?? []).map((x) => (
                        <option key={x.type} value={x.type}>{x.type}</option>
                      ))}
                    </select>
                  </label>
                  {(typeView?.params ?? []).map((name) => (
                    <label key={name} className="flex flex-col gap-1 text-sm">
                      {t(lang, 'run.faults.param')}: {name}
                      <input className={inputCls} value={params[name] ?? ''} data-testid={`fault-param-${name}`}
                        onChange={(e) => { setParams((prev) => ({ ...prev, [name]: e.target.value })); }} />
                    </label>
                  ))}
                  <button type="button" className={btnCls} data-testid="fault-signal-inject"
                    disabled={!canInject || busy || roleView === undefined || typeView === undefined}
                    onClick={() => {
                      void runAction(async () => {
                        if (roleView === undefined || typeView === undefined) throw new Error('chưa chọn role/loại lỗi');
                        const parsed: Record<string, unknown> = {};
                        for (const name of typeView.params) {
                          const raw = (params[name] ?? '').trim();
                          if (raw !== '') parsed[name] = parseScalar(raw);
                        }
                        const r = await injectFault({
                          target: {
                            equipment: equipment.id,
                            signal: roleView.role,
                            type: typeView.type as never,
                          },
                          when: timing(),
                          ...(durationMs() !== undefined ? { durationMs: durationMs() } : {}),
                          ...(Object.keys(parsed).length > 0 ? { params: parsed } : {}),
                        });
                        return `${t(lang, 'run.faults.done')}: ${r.id}`;
                      });
                    }}>
                    {t(lang, 'run.faults.signalFault')}
                  </button>
                </div>
              </div>

              <div className="rounded border border-line p-3">
                <h2 className="font-semibold">{t(lang, 'run.faults.source')}</h2>
                <p className="mt-1 text-sm text-muted">
                  {t(lang, 'run.faults.currentSource')}:{' '}
                  {equipment.source?.main !== null && equipment.source?.main !== undefined
                    ? `${equipment.source.main.spec.kind} = ${String(equipment.source.main.value)}`
                    : '—'}
                  {Object.entries(equipment.source?.named ?? {}).map(([name, s]) => (
                    <span key={name}> · {name}: {s.spec.kind} = {String(s.value)}</span>
                  ))}
                </p>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.sourceKind')}
                    <select className={inputCls} value={sourceKind} data-testid="fault-source-kind"
                      onChange={(e) => { setSourceKind(e.target.value); }}>
                      {view.sourceKinds.map((s) => (
                        <option key={s.kind} value={s.kind} disabled={!s.supported}>
                          {s.supported ? s.kind : t(lang, 'run.faults.seriesCsv')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.sourceName')}
                    <input className={inputCls} value={sourceName} data-testid="fault-source-name"
                      onChange={(e) => { setSourceName(e.target.value); }} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.sourceValue')}
                    <input className={inputCls} value={sourceValue} data-testid="fault-source-value"
                      onChange={(e) => { setSourceValue(e.target.value); }} />
                  </label>
                  <button type="button" className={ghostCls} data-testid="fault-source-set"
                    disabled={!canControl || busy}
                    onClick={() => {
                      void runAction(async () => {
                        await setFaultSource(equipment.id, parseSource(sourceKind, sourceValue), sourceName);
                        return t(lang, 'run.faults.done');
                      });
                    }}>
                    {t(lang, 'run.faults.setSource')}
                  </button>
                </div>
                <p className="mt-1 text-sm text-muted">{t(lang, 'run.faults.sourceHint')}</p>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'run.faults.manualValue')}
                    <input className={inputCls} value={manualValue} data-testid="fault-manual-value"
                      onChange={(e) => { setManualValue(e.target.value); }} />
                  </label>
                  <button type="button" className={ghostCls} data-testid="fault-manual-set"
                    disabled={!canControl || busy}
                    onClick={() => {
                      void runAction(async () => {
                        await setFaultManual(equipment.id, parseScalar(manualValue), sourceName);
                        return t(lang, 'run.faults.done');
                      });
                    }}>
                    {t(lang, 'run.faults.setManual')}
                  </button>
                </div>
                {equipment.quickActions.length > 0 && (
                  <>
                    <h3 className="mt-4 font-semibold">{t(lang, 'run.faults.quick')}</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {equipment.quickActions.map((a) => (
                        <button key={a.id} type="button" className={ghostCls}
                          data-testid={`fault-quick-${a.id}`}
                          disabled={!canControl || busy}
                          onClick={() => {
                            void runAction(async () => {
                              await setFaultManual(a.equipment, a.value, a.name);
                              return `${t(lang, a.labelKey)} = ${String(a.value)}`;
                            });
                          }}>
                          {t(lang, a.labelKey)} ({String(a.value)})
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-3">
            <h2 className="font-semibold">{t(lang, 'run.faults.activeList')}</h2>
            <button type="button" className={ghostCls} data-testid="fault-clear-all"
              disabled={!canInject || busy || view.counts.total === 0}
              onClick={() => {
                void runAction(async () => {
                  const r = await clearAllFaults();
                  return `${t(lang, 'run.faults.clearAll')}: ${String(r.cleared)}`;
                });
              }}>
              {t(lang, 'run.faults.clearAll')}
            </button>
          </div>
          {view.faults.length === 0 && <p className="mt-2">{t(lang, 'run.faults.none')}</p>}
          {view.faults.length > 0 && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="faults-table">
                <thead>
                  <tr>
                    <th className="px-2 py-1">ID</th>
                    <th className="px-2 py-1">{t(lang, 'run.faults.equipment')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.state')}</th>
                    <th className="px-2 py-1">{t(lang, 'run.simTime')}</th>
                    <th className="px-2 py-1" />
                  </tr>
                </thead>
                <tbody>
                  {view.faults.map((f) => (
                    <tr key={f.id} className="border-t border-line">
                      <td className="px-2 py-1">{f.id}</td>
                      <td className="px-2 py-1">
                        {f.target.equipment}{' '}
                        {'fault' in f.target ? f.target.fault : `${f.target.signal}:${f.target.type}`}
                      </td>
                      <td className="px-2 py-1">
                        {f.state === 'pending' ? t(lang, 'run.faults.pending')
                          : f.state === 'active' ? t(lang, 'run.faults.active')
                            : t(lang, 'run.faults.cleared')}
                      </td>
                      <td className="px-2 py-1">
                        {f.schedule.activateInMs !== null && (
                          <>{t(lang, 'run.faults.activateIn')} {f.schedule.activateInMs} ms
                            {f.schedule.overdue ? ` (${t(lang, 'run.faults.overdue')})` : ''}</>
                        )}
                        {f.schedule.expiresInMs !== null && (
                          <>{t(lang, 'run.faults.expiresIn')} {f.schedule.expiresInMs} ms</>
                        )}
                        {f.schedule.activeForMs !== null && f.schedule.expiresInMs === null && (
                          <>{t(lang, 'run.faults.activeFor')} {f.schedule.activeForMs} ms</>
                        )}
                      </td>
                      <td className="px-2 py-1">
                        {f.state !== 'cleared' && (
                          <button type="button" className={ghostCls} data-testid={`fault-clear-${f.id}`}
                            disabled={!canInject || busy}
                            onClick={() => {
                              void runAction(async () => {
                                await clearFault(f.id);
                                return `${t(lang, 'run.faults.clear')} ${f.id}`;
                              });
                            }}>
                            {t(lang, 'run.faults.clear')}
                          </button>
                        )}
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
