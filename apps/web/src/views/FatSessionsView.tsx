// Màn sessions tối thiểu `/p/:p/fat/sessions` — @vcs/web
// (M6 §9.9, P6.3.7 Q2): tạo phiên snapshot, ready gắn baseline khóa,
// ghi kết quả manual/measure/auto/gate tối thiểu, deviation.
// Màn thực hiện đầy đủ F2 + ký lite F3 ở P6.3.8 — không giả lập ở đây.
import { useCallback, useEffect, useState } from 'react';
import {
  createFatDeviation,
  createFatSession,
  decideFatDeviation,
  fetchFatProcedures,
  fetchFatSession,
  fetchFatSessions,
  transitionFatSession,
  writeFatResult,
  type FatProcedureDto,
  type FatSessionDetailDto,
  type FatSessionDto,
} from '../api/fat.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';

const inputCls = 'min-h-11 rounded border border-line bg-surface px-2';
const btnCls = 'min-h-11 rounded border border-line px-3';

interface SnapshotStep {
  id: string;
  kind: string;
  title: string;
  sectionTitle: string;
  test?: string;
  unit?: string;
}

function snapshotSteps(detail: FatSessionDetailDto): SnapshotStep[] {
  const snap = detail.snapshot as Record<string, unknown> | null;
  if (snap === null) return [];
  const sections = (snap['sections'] as Array<Record<string, unknown>> | undefined) ?? [];
  const out: SnapshotStep[] = [];
  for (const sec of sections) {
    const steps = (sec['steps'] as Array<Record<string, unknown>> | undefined) ?? [];
    for (const step of steps) {
      out.push({
        id: typeof step['id'] === 'string' ? step['id'] : '',
        kind: typeof step['kind'] === 'string' ? step['kind'] : '',
        title: typeof step['title'] === 'string' ? step['title'] : '',
        sectionTitle: typeof sec['title'] === 'string' ? sec['title'] : '',
        ...(typeof step['test'] === 'string' ? { test: step['test'] } : {}),
        ...(typeof step['unit'] === 'string' ? { unit: step['unit'] } : {}),
      });
    }
  }
  return out;
}

export default function FatSessionsView({ lang, projectId, params, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const [items, setItems] = useState<FatSessionDto[] | null>(null);
  const [procedures, setProcedures] = useState<FatProcedureDto[]>([]);
  const [detail, setDetail] = useState<FatSessionDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [procedureId, setProcedureId] = useState('');
  const [baselineId, setBaselineId] = useState('');
  const [stepId, setStepId] = useState('');
  const [status, setStatus] = useState('pass');
  const [value, setValue] = useState('');
  const [runId, setRunId] = useState('');
  const [reason, setReason] = useState('');
  const [punchTitle, setPunchTitle] = useState('');
  const [deviationReason, setDeviationReason] = useState('');

  const reload = useCallback(async () => {
    try {
      const [sessions, procs] = await Promise.all([fetchFatSessions(), fetchFatProcedures()]);
      setItems(sessions.items);
      setProcedures(procs.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const openSession = useCallback(async (id: string) => {
    try {
      const fresh = await fetchFatSession(id);
      setDetail(fresh);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  useEffect(() => {
    const id = params['id'];
    if (id !== undefined && id !== '') void openSession(id);
  }, [params, openSession]);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    try {
      await action();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const steps = detail !== null ? snapshotSteps(detail) : [];
  const currentStep = steps.find((s) => s.id === stepId);

  return (
    <section className="flex flex-col gap-4 p-4">
      <header>
        <h1 className="text-xl font-bold">{t(lang, 'fat.sessions.title')}</h1>
        <p className="text-muted">{t(lang, 'fat.sessions.subtitle')}</p>
      </header>
      {notice !== null && (
        <p data-testid="fat-session-notice" className="rounded border border-line px-3 py-2">{notice}</p>
      )}
      {error !== null && (
        <div role="alert" className="rounded border border-line px-3 py-2">
          <p>{error}</p>
          <button type="button" className="min-h-11 underline" onClick={() => { void reload(); }}>
            {t(lang, 'fat.procedures.retry')}
          </button>
        </div>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            {t(lang, 'fat.sessions.procedure')}
            <select data-testid="fat-session-procedure" className={inputCls} value={procedureId}
              onChange={(e) => { setProcedureId(e.target.value); }}>
              <option value="">—</option>
              {procedures.map((p) => (
                <option key={p.id} value={p.id}>{p.id} v{p.version}</option>
              ))}
            </select>
          </label>
          <button type="button" data-testid="fat-session-create" className={btnCls} disabled={busy}
            onClick={() => {
              void run(async () => {
                const created = await createFatSession({ procedureId });
                setDetail(created);
                setNotice(`${created.id} ${created.state}`);
                await reload();
              });
            }}>
            {t(lang, 'fat.sessions.create')}
          </button>
        </div>
      )}

      {items === null ? (
        <p>{t(lang, 'fat.procedures.loading')}</p>
      ) : items.length === 0 ? (
        <p data-testid="fat-sessions-empty">{t(lang, 'fat.sessions.empty')}</p>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="border border-line px-2 py-1 text-left">Id</th>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.sessions.procedure')}</th>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.sessions.state')}</th>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.sessions.progress')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="border border-line px-2 py-1">
                  <button type="button" className="min-h-11 underline" data-testid={`fat-session-${item.id}`}
                    onClick={() => {
                      if (projectId !== null) navigate(`/p/${projectId}/fat/sessions/${item.id}`);
                      void openSession(item.id);
                    }}>
                    {item.id}
                  </button>
                </td>
                <td className="border border-line px-2 py-1">{item.procedureId} v{item.procedureVersion ?? '?'}</td>
                <td className="border border-line px-2 py-1">
                  {item.state}{item.invalidated ? ` · ${t(lang, 'fat.sessions.invalidated')}` : ''}
                </td>
                <td className="border border-line px-2 py-1">
                  {item.progress.pass}/{item.progress.total}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {detail !== null && (
        <div data-testid="fat-session-detail" className="rounded border border-line p-3">
          <h2 className="text-lg font-bold">
            {detail.id} — {detail.procedureId} v{detail.procedureVersion ?? '?'} · {detail.state}
            {detail.invalidated ? ` · ${t(lang, 'fat.sessions.invalidated')}` : ''}
          </h2>
          <p className="text-muted">
            {t(lang, 'fat.sessions.progress')}: {detail.progress.pass} pass / {detail.progress.fail} fail /
            {' '}{detail.progress.na} na / {detail.progress.deferred} deferred / {detail.progress.notrun} notrun
            {' '}/ {detail.progress.total}
            {detail.baselineId !== undefined ? ` · baseline ${detail.baselineId}` : ''}
          </p>
          {detail.gate.diagnostics.length > 0 && (
            <ul>
              {detail.gate.diagnostics.map((d, i) => (
                <li key={i}>{d.code}: {d.message}</li>
              ))}
            </ul>
          )}
          {canEdit && (
            <div className="flex flex-wrap items-end gap-2">
              {detail.state === 'draft' && (
                <>
                  <label className="flex flex-col gap-1">
                    baselineId
                    <input data-testid="fat-session-baseline" className={inputCls} value={baselineId}
                      onChange={(e) => { setBaselineId(e.target.value); }} />
                  </label>
                  <button type="button" data-testid="fat-session-ready" className={btnCls} disabled={busy}
                    onClick={() => {
                      void run(async () => {
                        setDetail(await transitionFatSession(detail.id, 'ready', { baselineId }));
                        await reload();
                      });
                    }}>
                    {t(lang, 'fat.sessions.ready')}
                  </button>
                </>
              )}
              {detail.state === 'ready' && (
                <button type="button" data-testid="fat-session-start" className={btnCls} disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      setDetail(await transitionFatSession(detail.id, 'running'));
                      await reload();
                    });
                  }}>
                  {t(lang, 'fat.sessions.start')}
                </button>
              )}
              {detail.state === 'running' && (
                <button type="button" data-testid="fat-session-complete" className={btnCls} disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      setDetail(await transitionFatSession(detail.id, 'completed'));
                      await reload();
                    });
                  }}>
                  {t(lang, 'fat.sessions.complete')}
                </button>
              )}
              {detail.state !== 'closed' && (
                <button type="button" className={btnCls} disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      setDetail(await transitionFatSession(detail.id, 'closed'));
                      await reload();
                    });
                  }}>
                  {t(lang, 'fat.sessions.close')}
                </button>
              )}
            </div>
          )}

          <table className="mt-3 w-full border-collapse">
            <thead>
              <tr>
                <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.builder.stepId')}</th>
                <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.builder.stepKind')}</th>
                <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.builder.stepTitle')}</th>
                <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.sessions.status')}</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step) => {
                const current = detail.results.find((r) => r.stepId === step.id && r.current);
                return (
                  <tr key={step.id}>
                    <td className="border border-line px-2 py-1">{step.id}</td>
                    <td className="border border-line px-2 py-1">{step.kind}</td>
                    <td className="border border-line px-2 py-1">{step.title}</td>
                    <td className="border border-line px-2 py-1">{current?.status ?? 'notrun'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {canEdit && detail.state === 'running' && (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.stepId')}
                <select data-testid="fat-result-step" className={inputCls} value={stepId}
                  onChange={(e) => { setStepId(e.target.value); }}>
                  <option value="">—</option>
                  {steps.map((s) => (
                    <option key={s.id} value={s.id}>{s.id} ({s.kind})</option>
                  ))}
                </select>
              </label>
              {(currentStep?.kind === 'manual' || currentStep?.kind === 'note') && (
                <label className="flex flex-col gap-1">
                  {t(lang, 'fat.sessions.status')}
                  <select data-testid="fat-result-status" className={inputCls} value={status}
                    onChange={(e) => { setStatus(e.target.value); }}>
                    <option value="pass">pass</option>
                    <option value="fail">fail</option>
                    <option value="na">na</option>
                    <option value="deferred">deferred</option>
                  </select>
                </label>
              )}
              {currentStep?.kind === 'measure' && (
                <label className="flex flex-col gap-1">
                  {t(lang, 'fat.sessions.value')} ({currentStep.unit ?? ''})
                  <input data-testid="fat-result-value" className={inputCls} type="number" step="any"
                    value={value} onChange={(e) => { setValue(e.target.value); }} />
                </label>
              )}
              {currentStep?.kind === 'auto' && (
                <label className="flex flex-col gap-1">
                  {t(lang, 'fat.sessions.runId')}
                  <input data-testid="fat-result-run" className={inputCls} value={runId}
                    onChange={(e) => { setRunId(e.target.value); }} />
                </label>
              )}
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.sessions.reason')}
                <input className={inputCls} value={reason}
                  onChange={(e) => { setReason(e.target.value); }} />
              </label>
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.sessions.punchTitle')}
                <input className={inputCls} value={punchTitle}
                  onChange={(e) => { setPunchTitle(e.target.value); }} />
              </label>
              <button type="button" data-testid="fat-result-record" className={btnCls} disabled={busy}
                onClick={() => {
                  void run(async () => {
                    if (currentStep === undefined) return;
                    const body: Record<string, unknown> = { stepId: currentStep.id };
                    if (currentStep.kind === 'manual' || currentStep.kind === 'note') body['status'] = status;
                    if (currentStep.kind === 'measure') {
                      body['value'] = { value: Number(value), unit: currentStep.unit ?? '' };
                    }
                    if (currentStep.kind === 'auto') body['runId'] = runId;
                    if (reason.trim() !== '') body['reason'] = reason;
                    if (punchTitle.trim() !== '') body['punch'] = { title: punchTitle, severity: 'B' };
                    const result = await writeFatResult(detail.id, body);
                    setNotice(`${result.stepId}: ${result.status}`);
                    setDetail(await fetchFatSession(detail.id));
                    await reload();
                  });
                }}>
                {t(lang, 'fat.sessions.record')}
              </button>
            </div>
          )}

          <h3 className="mt-3 font-semibold">{t(lang, 'fat.sessions.results')}</h3>
          <ul>
            {detail.results.map((r) => (
              <li key={r.id} className="text-muted">
                {r.stepId}: {r.status} · {r.byName} · {r.at}
                {r.supersedesId !== undefined ? ` · supersedes ${r.supersedesId}` : ''}
              </li>
            ))}
          </ul>

          <h3 className="mt-3 font-semibold">{t(lang, 'fat.sessions.deviation')}</h3>
          <ul>
            {detail.deviations.map((d) => (
              <li key={d.id} className="text-muted">
                {d.stepId}: {d.reason} · {d.decision ?? 'pending'} · {d.createdBy}
                {canEdit && d.decision === undefined && (
                  <>
                    {' '}
                    <button type="button" className="min-h-11 underline" disabled={busy}
                      onClick={() => {
                        void run(async () => {
                          await decideFatDeviation(d.id, { decision: 'approved' });
                          setDetail(await fetchFatSession(detail.id));
                        });
                      }}>
                      approved
                    </button>
                    {' '}
                    <button type="button" className="min-h-11 underline" disabled={busy}
                      onClick={() => {
                        void run(async () => {
                          await decideFatDeviation(d.id, { decision: 'rejected' });
                          setDetail(await fetchFatSession(detail.id));
                        });
                      }}>
                      rejected
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.stepId')}
                <input className={inputCls} value={stepId}
                  onChange={(e) => { setStepId(e.target.value); }} />
              </label>
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.sessions.deviation')}
                <input className={inputCls} value={deviationReason}
                  onChange={(e) => { setDeviationReason(e.target.value); }} />
              </label>
              <button type="button" className={btnCls} disabled={busy}
                onClick={() => {
                  void run(async () => {
                    await createFatDeviation(detail.id, { stepId, reason: deviationReason });
                    setDetail(await fetchFatSession(detail.id));
                  });
                }}>
                {t(lang, 'fat.sessions.deviation')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
