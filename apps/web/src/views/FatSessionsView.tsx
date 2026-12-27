// F2 thực hiện phiên FAT `/p/:p/fat/sessions/:id` — @vcs/web
// (M6 §9.8/§9.12 F2, P6.3.8 Q1=A): cây bước theo section, panel bước
// theo loại (auto Chạy qua job/run engine + timeline kỳ vọng trực
// tiếp WS fat:<sessionId>/poll job, manual/measure/gate form), capture
// evidence screenshot/trace/bảng tag, bình luận/tạo punch, deviation,
// ngữ cảnh punch/lịch sử/witness. Danh sách + tạo phiên ở cùng màn
// khi chưa chọn phiên.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VerifyRunExpectationDto } from '@vcs/schemas';
import {
  captureFatEvidence,
  completeFatSession,
  createFatDeviation,
  createFatPunch,
  createFatSession,
  decideFatDeviation,
  executeFatStep,
  fetchFatProcedures,
  fetchFatPunch,
  fetchFatSession,
  fetchFatSessions,
  pollFatJob,
  retestFatPunch,
  transitionFatSession,
  writeFatResult,
  type FatProcedureDto,
  type FatPunchDto,
  type FatSessionDetailDto,
  type FatSessionDto,
} from '../api/fat.js';
import { fetchRunDetail } from '../api/verify-runs.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { onShellTopic } from '../shell/shell-connection.js';
import { useShellStore } from '../shell/shell-store.js';
import { EVIDENCE_CANVAS } from '../ui/tokens.js';
import FatGateSign from './fat-gate-sign.js';
import { formatFatProgress } from './fat-progress-core.js';
import {
  currentResult,
  evidenceRefs,
  fatInputCls as inputCls,
  snapshotSteps,
  statusMark,
  type SnapshotStep,
} from './fat-shared.js';
import { Check, ClipboardCheck, Play, Plus } from 'lucide-react';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';

export default function FatSessionsView({ lang, projectId, params, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const [items, setItems] = useState<FatSessionDto[] | null>(null);
  const [procedures, setProcedures] = useState<FatProcedureDto[]>([]);
  const [detail, setDetail] = useState<FatSessionDetailDto | null>(null);
  const [punch, setPunch] = useState<FatPunchDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [procedureId, setProcedureId] = useState('');
  const [baselineId, setBaselineId] = useState('');
  const [stepId, setStepId] = useState('');
  const [status, setStatus] = useState('pass');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [punchTitle, setPunchTitle] = useState('');
  const [punchSeverity, setPunchSeverity] = useState('B');
  const [deviationReason, setDeviationReason] = useState('');
  const [executePhase, setExecutePhase] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<VerifyRunExpectationDto[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const detailIdRef = useRef<string | null>(null);
  detailIdRef.current = detail?.id ?? null;

  const reload = useCallback(async () => {
    try {
      const [sessions, procs, punchItems] = await Promise.all([
        fetchFatSessions(),
        fetchFatProcedures(),
        fetchFatPunch({}),
      ]);
      setItems(sessions.items);
      setProcedures(procs.items);
      setPunch(punchItems.items);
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
      return fresh;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  useEffect(() => {
    const id = params['id'];
    if (id !== undefined && id !== '') void openSession(id);
    else setDetail(null);
  }, [params, openSession]);

  // WS fat:<sessionId>: execute progress + mọi thay đổi phiên → nạp lại.
  const detailId = detail?.id;
  useEffect(() => {
    if (detailId === undefined) return undefined;
    return onShellTopic(`fat:${detailId}`, (event) => {
      const data = event.data as { phase?: string; stepId?: string } | undefined;
      if (event.type === 'fat.execute' && data?.phase !== undefined) {
        setExecutePhase(`${data.stepId ?? ''} ${data.phase}`);
      }
      if (detailIdRef.current === detailId) void openSession(detailId);
    });
  }, [detailId, openSession]);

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
  const step: SnapshotStep | undefined = steps.find((s) => s.id === stepId) ?? steps[0];
  const result = detail !== null && step !== undefined ? currentResult(detail, step.id) : undefined;
  const sections: Array<{ id: string; title: string; steps: SnapshotStep[] }> = [];
  for (const s of steps) {
    const found = sections.find((sec) => sec.id === s.sectionId);
    if (found !== undefined) found.steps.push(s);
    else sections.push({ id: s.sectionId, title: s.sectionTitle, steps: [s] });
  }
  const relatedPunch = punch.filter((p) => {
    const source = p.source as { sessionId?: string; stepId?: string } | undefined;
    return source?.sessionId === detail?.id && (step === undefined || source?.stepId === step.id);
  });

  // Timeline kỳ vọng của run gắn kết quả hiện hành bước auto.
  const resultRunId = result?.runId;
  const stepTestId = step?.testId;
  useEffect(() => {
    if (resultRunId === undefined) {
      setTimeline([]);
      return;
    }
    let cancelled = false;
    void fetchRunDetail(resultRunId)
      .then((runDetail) => {
        if (!cancelled) {
          setTimeline(
            runDetail.expectations.filter(
              (e) => stepTestId === undefined || e.testId === stepTestId,
            ),
          );
        }
      })
      .catch(() => {
        if (!cancelled) setTimeline([]);
      });
    return () => {
      cancelled = true;
    };
  }, [resultRunId, stepTestId]);

  async function executeStep(): Promise<void> {
    if (detail === null || step === undefined) return;
    const sessionId = detail.id;
    const body: Record<string, unknown> = {};
    if (comment.trim() !== '') body['comment'] = comment;
    // Punch dự phòng khai trước, chỉ tạo khi fail (Fail bắt buộc punch).
    body['punch'] = {
      title: punchTitle.trim() !== '' ? punchTitle : `${step.id} ${step.title} fail`,
      severity: punchSeverity,
    };
    const started = await executeFatStep(sessionId, step.id, body);
    setExecutePhase(`${step.id} queued job ${started.jobId} run ${started.runId}`);
    const job = await pollFatJob(started.jobId, (j) => {
      setExecutePhase(`${step.id} ${j.state} ${String(Math.round(j.progress ?? 0))}%`);
    });
    await openSession(sessionId);
    await reload();
    if (job.job.state !== 'done') {
      throw new Error(
        `${t(lang, 'fat.f2.jobError')}: ${job.job.error?.code ?? job.job.state} ${job.job.error?.message ?? ''} (run ${started.runId})`,
      );
    }
    const jobStatus = typeof job.result?.['status'] === 'string' ? job.result['status'] : 'done';
    setNotice(`${step.id}: ${jobStatus} run ${started.runId}`);
    setExecutePhase(null);
  }

  async function capture(kind: 'screenshot' | 'trace' | 'tags'): Promise<void> {
    if (detail === null || step === undefined) return;
    let body: Record<string, unknown> = { kind };
    if (kind === 'screenshot') {
      const canvas = canvasRef.current;
      if (canvas === null) return;
      const ctx = canvas.getContext('2d');
      if (ctx !== null) {
        ctx.fillStyle = EVIDENCE_CANVAS.bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = EVIDENCE_CANVAS.fg;
        ctx.font = '16px sans-serif';
        ctx.fillText(`FAT ${detail.procedureId} ${step.id} ${step.title}`, 12, 28);
        ctx.font = '13px monospace';
        ctx.fillText(
          `state=${detail.state} result=${result?.status ?? 'notrun'} run=${result?.runId ?? '-'}`,
          12, 52,
        );
        timeline.slice(0, 8).forEach((e, i) => {
          ctx.fillText(`${e.status} ${e.expr ?? e.kind ?? ''}`, 12, 76 + i * 18);
        });
      }
      body = {
        kind,
        name: `screenshot-${step.id}.png`,
        contentBase64: canvas.toDataURL('image/png').split(',')[1] ?? '',
      };
    }
    const ref = await captureFatEvidence(detail.id, step.id, body);
    setNotice(`${kind}: ${ref.name} (${String(ref.size)}B)`);
    await openSession(detail.id);
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <header>
        <p className="text-[11px] font-bold tracking-wider text-group-verify uppercase">
          {t(lang, 'menu.group.verify')}
        </p>
        <h1 className="text-xl font-bold">{t(lang, 'fat.f2.title')}</h1>
        <p className="text-muted">{t(lang, 'fat.sessions.subtitle')}</p>
      </header>
      {notice !== null && (
        <p data-testid="fat-session-notice" className="rounded border border-line px-3 py-2">{notice}</p>
      )}
      {error !== null && (
        <Alert level="error" lang={lang}>
          <p>{error}</p>
          <Button variant="ghost"  onClick={() => { void reload(); }}>
            {t(lang, 'fat.procedures.retry')}
          </Button>
        </Alert>
      )}

      {detail === null && (
        <>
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
              <Button variant="primary" data-testid="fat-session-create"  disabled={busy}
                onClick={() => {
                  void run(async () => {
                    const created = await createFatSession({ procedureId });
                    setNotice(`${created.id} ${created.state}`);
                    await reload();
                    if (projectId !== null) navigate(`/p/${projectId}/fat/sessions/${created.id}`);
                    setDetail(created);
                  });
                }}>
                <Plus aria-hidden="true" size={16} />
                {t(lang, 'fat.sessions.create')}
              </Button>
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
                      <Button variant="ghost"  data-testid={`fat-session-${item.id}`}
                        onClick={() => {
                          if (projectId !== null) navigate(`/p/${projectId}/fat/sessions/${item.id}`);
                          void openSession(item.id);
                        }}>
                        {item.id}
                      </Button>
                    </td>
                    <td className="border border-line px-2 py-1">{item.procedureId} v{item.procedureVersion ?? '?'}</td>
                    <td className="border border-line px-2 py-1">
                      {item.state}{item.invalidated ? ` · ${t(lang, 'fat.sessions.invalidated')}` : ''}
                    </td>
                    <td className="border border-line px-2 py-1">{formatFatProgress(item.progress, { steps: t(lang, 'fat.sessions.steps'), required: t(lang, 'fat.sessions.requiredSteps') })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {detail !== null && (
        <div data-testid="fat-session-detail" className="flex flex-col gap-3">
          <div className="rounded border border-line p-3">
            <h2 className="text-lg font-bold">
              {detail.procedureId} v{detail.procedureVersion ?? '?'} · {detail.state}
              {detail.parentSessionId !== undefined ? ` · delta ← ${detail.parentSessionId}` : ''}
            </h2>
            <p className="text-muted">
              {t(lang, 'fat.f2.baseline')}: {detail.baselineId ?? '—'}
              {' · '}{t(lang, 'fat.sessions.progress')}: {formatFatProgress(detail.progress, { steps: t(lang, 'fat.sessions.steps'), required: t(lang, 'fat.sessions.requiredSteps') })}
              {' · '}{detail.progress.pass} pass / {detail.progress.fail} fail / {detail.progress.notrun} notrun
              {detail.witnessMissingStepIds.length > 0
                ? ` · ${t(lang, 'fat.sessions.witnessMissing')}: ${detail.witnessMissingStepIds.join(', ')}`
                : ''}
            </p>
            {detail.invalidated && (
              <Alert level="error" lang={lang} testId="fat-dirty-banner">
                {t(lang, 'fat.f2.dirtyBanner')}
              </Alert>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="ghost"
                onClick={() => {
                  if (projectId !== null) navigate(`/p/${projectId}/fat/witness/${detail.id}`);
                }}>
                {t(lang, 'fat.f2.witnessLink')}
              </Button>
              {canEdit && detail.state === 'draft' && (
                <>
                  <label className="flex flex-col gap-1">
                    baselineId
                    <input data-testid="fat-session-baseline" className={inputCls} value={baselineId}
                      onChange={(e) => { setBaselineId(e.target.value); }} />
                  </label>
                  <Button variant="primary" data-testid="fat-session-ready"  disabled={busy}
                    onClick={() => {
                      void run(async () => {
                        setDetail(await transitionFatSession(detail.id, 'ready', { baselineId }));
                        await reload();
                      });
                    }}>
                    <ClipboardCheck aria-hidden="true" size={16} />
                    {t(lang, 'fat.sessions.ready')}
                  </Button>
                </>
              )}
              {canEdit && detail.state === 'ready' && (
                <Button variant="primary" data-testid="fat-session-start"  disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      setDetail(await transitionFatSession(detail.id, 'running'));
                      await reload();
                    });
                  }}>
                  <Play aria-hidden="true" size={16} />
                  {t(lang, 'fat.sessions.start')}
                </Button>
              )}
              {canEdit && detail.state === 'running' && (
                <Button variant="primary" data-testid="fat-session-complete"  disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      setDetail(await completeFatSession(detail.id));
                      await reload();
                    });
                  }}>
                  <Check aria-hidden="true" size={16} />
                  {t(lang, 'fat.sessions.complete')}
                </Button>
              )}
              {canEdit && detail.state !== 'closed' && detail.state !== 'signed' && (
                <Button variant="danger-outline" className="ml-auto"  disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      setDetail(await transitionFatSession(detail.id, 'closed'));
                      await reload();
                    });
                  }}>
                  {t(lang, 'fat.sessions.close')}
                </Button>
              )}
            </div>
            {detail.gate.diagnostics.length > 0 && (
              <ul className="mt-2">
                {detail.gate.diagnostics.map((d, i) => (
                  <li key={i} className="text-muted">{d.code}: {d.message}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-[minmax(220px,1fr)_minmax(320px,2fr)_minmax(220px,1fr)]">
            <nav aria-label={t(lang, 'fat.f2.tree')} className="rounded border border-line p-3">
              <h3 className="font-semibold">{t(lang, 'fat.f2.tree')}</h3>
              {sections.map((sec) => (
                <div key={sec.id} className="mt-2">
                  <p className="font-medium">{sec.id} {sec.title}</p>
                  <ul>
                    {sec.steps.map((s) => {
                      const r = currentResult(detail, s.id);
                      return (
                        <li key={s.id}>
                          <Button variant="ghost" data-testid={`fat-step-${s.id}`}
                            aria-current={step?.id === s.id ? 'step' : undefined}
                            className="w-full text-left underline-offset-2 hover:underline"
                            onClick={() => { setStepId(s.id); }}>
                            {statusMark(r?.status)} {s.id} {s.title}
                            {s.witnessRequired ? ' · witness' : ''}
                            {r !== undefined ? ` · ${r.status}` : ''}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>

            <div className="rounded border border-line p-3" data-testid="fat-step-panel">
              {step === undefined ? (
                <p>{t(lang, 'fat.f2.selectStep')}</p>
              ) : (
                <>
                  <h3 className="font-semibold">
                    {step.id} {step.title} ({step.kind})
                    {result !== undefined ? ` — ${result.status}` : ' — notrun'}
                  </h3>
                  {step.instruction !== undefined && (
                    <p><strong>{t(lang, 'fat.f2.instruction')}:</strong> {step.instruction}</p>
                  )}
                  {step.acceptance !== undefined && (
                    <p><strong>{t(lang, 'fat.f2.acceptance')}:</strong> {step.acceptance}</p>
                  )}
                  {step.requirement.length > 0 && (
                    <p className="text-muted">
                      {t(lang, 'fat.f2.requirement')}: {step.requirement.join(', ')}
                    </p>
                  )}
                  <p className="text-muted">
                    {step.witnessRequired ? `${t(lang, 'fat.f2.witnessRequired')} · ` : ''}
                    {step.evidenceRequired ? `${t(lang, 'fat.f2.evidenceRequired')} · ` : ''}
                    {step.testId !== undefined ? `test ${step.testId}` : ''}
                    {step.rule !== undefined ? `rule ${step.rule}` : ''}
                    {result?.runId !== undefined ? ` · run ${result.runId}` : ''}
                  </p>

                  {step.kind === 'auto' && (
                    <>
                      <p className="text-muted">{t(lang, 'fat.f2.autoNote')}</p>
                      {canEdit && detail.state === 'running' && (
                        <div className="mt-2 flex flex-wrap items-end gap-2">
                          <label className="flex flex-col gap-1">
                            {t(lang, 'fat.sessions.punchTitle')}
                            <input data-testid="fat-execute-punch" className={inputCls} value={punchTitle}
                              onChange={(e) => { setPunchTitle(e.target.value); }} />
                          </label>
                          <label className="flex flex-col gap-1">
                            {t(lang, 'fat.f2.punchSeverity')}
                            <select className={inputCls} value={punchSeverity}
                              onChange={(e) => { setPunchSeverity(e.target.value); }}>
                              <option value="A">A</option>
                              <option value="B">B</option>
                              <option value="C">C</option>
                            </select>
                          </label>
                          <Button data-testid="fat-execute-run" 
                            disabled={busy || detail.invalidated}
                            onClick={() => { void run(executeStep); }}>
                            {busy ? t(lang, 'fat.f2.running') : `▶ ${t(lang, 'fat.f2.run')}`}
                          </Button>
                        </div>
                      )}
                      {executePhase !== null && (
                        <p data-testid="fat-execute-phase" className="mt-2">{executePhase}</p>
                      )}
                      <h4 className="mt-3 font-semibold">{t(lang, 'fat.f2.timeline')}</h4>
                      {timeline.length === 0 ? (
                        <p className="text-muted">{t(lang, 'fat.f2.timelineEmpty')}</p>
                      ) : (
                        <ol data-testid="fat-timeline">
                          {timeline.map((e) => (
                            <li key={`${e.testId}-${String(e.idx)}`}>
                              {statusMark(e.status === 'PASS' ? 'pass' : e.status === 'FAIL' ? 'fail' : undefined)}
                              {' '}{e.expr ?? e.kind ?? ''} — {e.status}
                              {e.resolvedMs !== undefined ? ` @${String(e.resolvedMs)}ms` : ''}
                              {e.deadlineMs !== undefined ? ` deadline ${String(e.deadlineMs)}ms` : ''}
                            </li>
                          ))}
                        </ol>
                      )}
                    </>
                  )}

                  {canEdit && detail.state === 'running' && step.kind !== 'auto' && (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      {(step.kind === 'manual' || step.kind === 'note') && (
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
                      {step.kind === 'measure' && (
                        <label className="flex flex-col gap-1">
                          {t(lang, 'fat.sessions.value')} ({step.unit ?? ''}
                          {step.min !== undefined ? ` ≥${String(step.min)}` : ''}
                          {step.max !== undefined ? ` ≤${String(step.max)}` : ''})
                          <input data-testid="fat-result-value" className={inputCls} type="number" step="any"
                            value={value} onChange={(e) => { setValue(e.target.value); }} />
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
                      <Button data-testid="fat-result-record" 
                        disabled={busy || detail.invalidated}
                        onClick={() => {
                          void run(async () => {
                            const body: Record<string, unknown> = { stepId: step.id };
                            if (step.kind === 'manual' || step.kind === 'note') body['status'] = status;
                            if (step.kind === 'measure') {
                              body['value'] = Number(value);
                              if (step.unit !== undefined) body['unit'] = step.unit;
                            }
                            if (reason.trim() !== '') body['reason'] = reason;
                            if (comment.trim() !== '') body['comment'] = comment;
                            if (punchTitle.trim() !== '') {
                              body['punch'] = { title: punchTitle, severity: punchSeverity };
                            }
                            const recorded = await writeFatResult(detail.id, body);
                            setNotice(`${recorded.stepId}: ${recorded.status}`);
                            await openSession(detail.id);
                            await reload();
                          });
                        }}>
                        {t(lang, 'fat.sessions.record')}
                      </Button>
                    </div>
                  )}

                  <h4 className="mt-3 font-semibold">{t(lang, 'fat.f2.evidence')}</h4>
                  <ul>
                    {evidenceRefs(result).map((ref) => (
                      <li key={ref.artifactId} className="text-muted">
                        {ref.name} · {ref.mime} · {ref.size}B · {ref.artifactId.slice(0, 12)}…
                      </li>
                    ))}
                  </ul>
                  {(canEdit || role === 'witness') &&
                    detail.state !== 'signed' && detail.state !== 'closed' && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button data-testid="fat-capture-screenshot" 
                        disabled={busy} onClick={() => { void run(async () => capture('screenshot')); }}>
                        {t(lang, 'fat.f2.captureScreenshot')}
                      </Button>
                      <Button data-testid="fat-capture-trace" 
                        disabled={busy} onClick={() => { void run(async () => capture('trace')); }}>
                        {t(lang, 'fat.f2.captureTrace')}
                      </Button>
                      <Button data-testid="fat-capture-tags" 
                        disabled={busy} onClick={() => { void run(async () => capture('tags')); }}>
                        {t(lang, 'fat.f2.captureTags')}
                      </Button>
                    </div>
                  )}
                  <canvas ref={canvasRef} width={640} height={240} className="hidden" aria-hidden="true" />

                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1">
                      {t(lang, 'fat.f2.comment')}
                      <input data-testid="fat-step-comment" className={inputCls} value={comment}
                        onChange={(e) => { setComment(e.target.value); }} />
                    </label>
                    {(canEdit || role === 'witness') && (
                      <Button data-testid="fat-step-punch"  disabled={busy}
                        onClick={() => {
                          void run(async () => {
                            const created = await createFatPunch({
                              title: punchTitle.trim() !== '' ? punchTitle : `${step.id} ${step.title}`,
                              severity: punchSeverity,
                              ...(comment.trim() !== '' ? { description: comment } : {}),
                              source: {
                                sessionId: detail.id,
                                stepId: step.id,
                                ...(step.testId !== undefined ? { testId: step.testId } : {}),
                                ...(result?.runId !== undefined ? { runId: result.runId } : {}),
                              },
                            });
                            setNotice(`punch ${created.id} ${created.status}`);
                            await reload();
                          });
                        }}>
                        {t(lang, 'fat.f2.createPunch')}
                      </Button>
                    )}
                  </div>

                  <h4 className="mt-3 font-semibold">{t(lang, 'fat.sessions.deviation')}</h4>
                  <ul>
                    {detail.deviations
                      .filter((d) => d.stepId === step.id)
                      .map((d) => (
                        <li key={d.id} className="text-muted">
                          {d.reason} · {d.decision ?? 'pending'} · {d.createdBy}
                          {canEdit && d.decision === undefined && (
                            <>
                              {' '}
                              <Button variant="ghost"  disabled={busy}
                                onClick={() => {
                                  void run(async () => {
                                    await decideFatDeviation(d.id, { decision: 'approved' });
                                    await openSession(detail.id);
                                  });
                                }}>
                                approved
                              </Button>
                              {' '}
                              <Button variant="ghost"  disabled={busy}
                                onClick={() => {
                                  void run(async () => {
                                    await decideFatDeviation(d.id, { decision: 'rejected' });
                                    await openSession(detail.id);
                                  });
                                }}>
                                rejected
                              </Button>
                            </>
                          )}
                        </li>
                      ))}
                  </ul>
                  {canEdit && (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1">
                        {t(lang, 'fat.sessions.deviation')}
                        <input className={inputCls} value={deviationReason}
                          onChange={(e) => { setDeviationReason(e.target.value); }} />
                      </label>
                      <Button  disabled={busy}
                        onClick={() => {
                          void run(async () => {
                            await createFatDeviation(detail.id, {
                              stepId: step.id, reason: deviationReason,
                            });
                            await openSession(detail.id);
                          });
                        }}>
                        {t(lang, 'fat.sessions.deviation')}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>

            <aside aria-label={t(lang, 'fat.f2.context')} className="rounded border border-line p-3">
              <h3 className="font-semibold">{t(lang, 'fat.f2.context')}</h3>
              <h4 className="mt-2 font-medium">{t(lang, 'fat.f2.relatedPunch')}</h4>
              {relatedPunch.length === 0 ? (
                <p className="text-muted">—</p>
              ) : (
                <ul>
                  {relatedPunch.map((p) => (
                    <li key={p.id}>
                      [{p.severity}] {p.status} — {p.title}
                      {canEdit && !['verified', 'closed', 'waived'].includes(p.status) && (
                        <Button variant="ghost" data-testid={`fat-retest-${p.id}`}
                          className="ml-2" disabled={busy}
                          onClick={() => {
                            void run(async () => {
                              const retest = await retestFatPunch(p.id, {});
                              setNotice(
                                retest.verified
                                  ? t(lang, 'fat.delta.verified')
                                  : `delta ${retest.sessionId} ${retest.stepId}`,
                              );
                              await reload();
                              await openSession(detail.id);
                            });
                          }}>
                          {t(lang, 'fat.delta.retest')}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <h4 className="mt-3 font-medium">{t(lang, 'fat.f2.history')}</h4>
              <ul>
                {detail.results
                  .filter((r) => step === undefined || r.stepId === step.id)
                  .map((r) => (
                    <li key={r.id} className="text-muted">
                      {r.stepId}: {r.status} · {r.byName} · {r.at}
                      {r.current ? ' · current' : ''}
                      {r.supersedesId !== undefined ? ` · supersedes ${r.supersedesId}` : ''}
                    </li>
                  ))}
              </ul>
              <h4 className="mt-3 font-medium">Witness</h4>
              <ul>
                {detail.witnessConfirmations
                  .filter((c) => step === undefined || c.stepId === step.id)
                  .map((c) => (
                    <li key={c.id} className="text-muted">
                      {c.stepId}: {c.decision} · {c.byName} · {c.at}
                      {c.current ? ' · current' : ''}
                    </li>
                  ))}
              </ul>
            </aside>
          </div>

          <FatGateSign
            lang={lang}
            detail={detail}
            role={role}
            projectId={projectId}
            navigate={navigate}
            onChanged={async () => {
              await openSession(detail.id);
              await reload();
            }}
          />
        </div>
      )}
    </section>
  );
}
