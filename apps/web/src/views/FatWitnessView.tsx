// F3 witness tablet `/p/:p/fat/witness/:id` — @vcs/web
// (M6 §9.8/§9.12 F3, P6.3.8 Q2=A): danh sách bước theo trạng thái,
// xem evidence, xác nhận/rút chứng kiến (chỉ vai witness), bình
// luận, tạo punch; không điều khiển/chạy/ghi kết quả. Checklist cổng
// + ký lite dùng chung với F2.
import { useCallback, useEffect, useState } from 'react';
import {
  commentFatPunch,
  confirmFatWitness,
  createFatPunch,
  fetchFatPunch,
  fetchFatSession,
  withdrawFatWitness,
  type FatPunchDto,
  type FatSessionDetailDto,
} from '../api/fat.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { onShellTopic } from '../shell/shell-connection.js';
import { useShellStore } from '../shell/shell-store.js';
import FatGateSign from './fat-gate-sign.js';
import { formatFatProgress } from './fat-progress-core.js';
import {
  currentResult,
  evidenceRefs,
  fatInputCls as inputCls,
  snapshotSteps,
  statusMark,
} from './fat-shared.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';

type Filter = 'all' | 'witness' | 'missing';

export default function FatWitnessView({ lang, projectId, params, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const isWitness = role === 'witness';
  const [detail, setDetail] = useState<FatSessionDetailDto | null>(null);
  const [punch, setPunch] = useState<FatPunchDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('witness');
  const [comment, setComment] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('');
  const [punchTitle, setPunchTitle] = useState('');
  const sessionId = params['id'];

  const reload = useCallback(async () => {
    if (sessionId === undefined || sessionId === '') return;
    try {
      const [fresh, punchItems] = await Promise.all([
        fetchFatSession(sessionId),
        fetchFatPunch({}),
      ]);
      setDetail(fresh);
      setPunch(punchItems.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [sessionId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (sessionId === undefined || sessionId === '') return undefined;
    return onShellTopic(`fat:${sessionId}`, () => {
      void reload();
    });
  }, [sessionId, reload]);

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

  if (detail === null) {
    return (
      <section className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{t(lang, 'fat.f3.title')}</h1>
        {error !== null ? <Alert level="error" lang={lang}>{error}</Alert> : <p>{t(lang, 'fat.procedures.loading')}</p>}
      </section>
    );
  }

  const steps = snapshotSteps(detail).filter((s) => {
    if (filter === 'witness') return s.witnessRequired;
    if (filter === 'missing') return detail.witnessMissingStepIds.includes(s.id);
    return true;
  });

  return (
    <section className="flex flex-col gap-4 p-4" data-testid="fat-witness">
      <header>
        <h1 className="text-xl font-bold">{t(lang, 'fat.f3.title')}</h1>
        <p className="text-muted">{t(lang, 'fat.f3.subtitle')}</p>
        <p>
          {detail.procedureId} v{detail.procedureVersion ?? '?'} · {detail.state}
          {' · '}{formatFatProgress(detail.progress, { steps: t(lang, 'fat.sessions.steps'), required: t(lang, 'fat.sessions.requiredSteps') })}
          {detail.invalidated ? ` · ${t(lang, 'fat.sessions.invalidated')}` : ''}
        </p>
        {!isWitness && <p data-testid="fat-witness-only-note">{t(lang, 'fat.f3.onlyWitness')}</p>}
      </header>
      {notice !== null && (
        <p data-testid="fat-witness-notice" className="rounded border border-line px-3 py-2">{notice}</p>
      )}
      {error !== null && (
        <Alert level="error" lang={lang}>
          <p>{error}</p>
          <Button variant="ghost"  onClick={() => { void reload(); }}>
            {t(lang, 'fat.procedures.retry')}
          </Button>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label={t(lang, 'fat.f3.title')}>
        {(
          [
            ['all', 'fat.f3.filterAll'],
            ['witness', 'fat.f3.filterWitness'],
            ['missing', 'fat.f3.filterMissing'],
          ] as const
        ).map(([value, key]) => (
          <Button key={value} data-testid={`fat-witness-filter-${value}`}
            aria-pressed={filter === value} 
            onClick={() => { setFilter(value); }}>
            {t(lang, key)}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.f2.comment')}
          <input data-testid="fat-witness-comment" className={inputCls} value={comment}
            onChange={(e) => { setComment(e.target.value); }} />
        </label>
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.f3.withdrawReason')}
          <input data-testid="fat-witness-withdraw-reason" className={inputCls} value={withdrawReason}
            onChange={(e) => { setWithdrawReason(e.target.value); }} />
        </label>
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.sessions.punchTitle')}
          <input data-testid="fat-witness-punch-title" className={inputCls} value={punchTitle}
            onChange={(e) => { setPunchTitle(e.target.value); }} />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map((step) => {
          const result = currentResult(detail, step.id);
          const covered = detail.witnessCoveredStepIds.includes(step.id);
          const myConfirmation = detail.witnessConfirmations.find(
            (c) => c.current && c.decision === 'confirmed' && c.stepId === step.id,
          );
          const stepPunch = punch.filter((p) => {
            const source = p.source as { sessionId?: string; stepId?: string } | undefined;
            return source?.sessionId === detail.id && source.stepId === step.id;
          });
          return (
            <article key={step.id} data-testid={`fat-witness-step-${step.id}`}
              className="rounded border border-line p-3">
              <h2 className="font-semibold">
                {statusMark(result?.status)} {step.id} {step.title} ({step.kind})
              </h2>
              <p className="text-muted">
                {result !== undefined
                  ? `${result.status} · ${result.byName} · ${result.at}${result.runId !== undefined ? ` · run ${result.runId}` : ''}`
                  : 'notrun'}
              </p>
              {step.instruction !== undefined && <p>{step.instruction}</p>}
              {step.acceptance !== undefined && (
                <p className="text-muted">{t(lang, 'fat.f2.acceptance')}: {step.acceptance}</p>
              )}
              {step.witnessRequired && (
                <p data-testid={`fat-witness-coverage-${step.id}`}>
                  {covered ? `✔ ${t(lang, 'fat.f3.confirmed')}` : `○ ${t(lang, 'fat.f3.missing')}`}
                </p>
              )}
              <h3 className="mt-2 font-medium">{t(lang, 'fat.f2.evidence')}</h3>
              <ul>
                {evidenceRefs(result).map((ref) => (
                  <li key={ref.artifactId} className="text-muted">
                    {ref.name} · {ref.mime} · {ref.size}B
                  </li>
                ))}
              </ul>
              {stepPunch.length > 0 && (
                <>
                  <h3 className="mt-2 font-medium">{t(lang, 'fat.f2.relatedPunch')}</h3>
                  <ul>
                    {stepPunch.map((p) => (
                      <li key={p.id}>
                        [{p.severity}] {p.status} — {p.title}
                        {isWitness && comment.trim() !== '' && (
                          <Button variant="ghost" className="ml-2" disabled={busy}
                            onClick={() => {
                              void run(async () => {
                                await commentFatPunch(p.id, comment);
                                setNotice(`comment ${p.id}`);
                                await reload();
                              });
                            }}>
                            {t(lang, 'fat.f2.comment')}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {isWitness && step.witnessRequired && !covered &&
                  detail.state !== 'signed' && detail.state !== 'closed' && (
                  <Button data-testid={`fat-witness-confirm-${step.id}`}
                     disabled={busy || result === undefined}
                    onClick={() => {
                      void run(async () => {
                        const conf = await confirmFatWitness(detail.id, {
                          stepId: step.id,
                          ...(comment.trim() !== '' ? { comment } : {}),
                        });
                        setNotice(`${step.id}: ${conf.decision} ${conf.id}`);
                        await reload();
                      });
                    }}>
                    {t(lang, 'fat.f3.confirm')}
                  </Button>
                )}
                {isWitness && myConfirmation !== undefined &&
                  detail.state !== 'signed' && detail.state !== 'closed' && (
                  <Button data-testid={`fat-witness-withdraw-${step.id}`}
                     disabled={busy || withdrawReason.trim() === ''}
                    onClick={() => {
                      void run(async () => {
                        const conf = await withdrawFatWitness(detail.id, {
                          confirmationId: myConfirmation.id,
                          reason: withdrawReason,
                        });
                        setNotice(`${step.id}: ${conf.decision}`);
                        await reload();
                      });
                    }}>
                    {t(lang, 'fat.f3.withdraw')}
                  </Button>
                )}
                {isWitness && (
                  <Button data-testid={`fat-witness-punch-${step.id}`}
                     disabled={busy}
                    onClick={() => {
                      void run(async () => {
                        const created = await createFatPunch({
                          title: punchTitle.trim() !== '' ? punchTitle : `${step.id} ${step.title}`,
                          severity: 'B',
                          ...(comment.trim() !== '' ? { description: comment } : {}),
                          source: {
                            sessionId: detail.id,
                            stepId: step.id,
                            ...(step.testId !== undefined ? { testId: step.testId } : {}),
                            ...(result?.runId !== undefined ? { runId: result.runId } : {}),
                          },
                        });
                        setNotice(`punch ${created.id}`);
                        await reload();
                      });
                    }}>
                    {t(lang, 'fat.f2.createPunch')}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <FatGateSign
        lang={lang}
        detail={detail}
        role={role}
        projectId={projectId}
        navigate={navigate}
        onChanged={reload}
      />
    </section>
  );
}
