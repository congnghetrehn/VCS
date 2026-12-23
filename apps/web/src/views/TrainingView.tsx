// Panel training tối thiểu — @vcs/web (P6.4.6 TR-01/TR-04): kịch bản
// + banner modelApproved + tạo phiên practice/official + bảng phiên/
// điểm + chi tiết rule + finish/abort/replay. Instructor station/
// trainee kiosk/gương/debrief đầy đủ thuộc P6.4.7 (TR-02/TR-03).
import { useCallback, useEffect, useState } from 'react';
import {
  abortTrainingSession,
  createTrainingSession,
  fetchTraining,
  fetchTrainingSession,
  fetchTrainingSessions,
  finishTrainingSession,
  replayTrainingSession,
  type TrainingScoreWire,
  type TrainingSessionDetailWire,
  type TrainingSessionWire,
  type TrainingSnapshotWire,
} from '../api/training.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';

export default function TrainingView(props: RouteViewProps) {
  const lang = props.lang;
  const [snap, setSnap] = useState<TrainingSnapshotWire | null>(null);
  const [sessions, setSessions] = useState<TrainingSessionWire[]>([]);
  const [detail, setDetail] = useState<TrainingSessionDetailWire | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [scenarioId, setScenarioId] = useState('');
  const [trainee, setTrainee] = useState('');
  const [official, setOfficial] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const [s, list] = await Promise.all([fetchTraining(), fetchTrainingSessions()]);
    setSnap(s);
    setSessions(list.items);
    setScenarioId((prev) =>
      prev !== '' && s.scenarios.some((x) => x.scenario.id === prev)
        ? prev
        : (s.scenarios[0]?.scenario.id ?? ''),
    );
  }, []);

  useEffect(() => {
    let alive = true;
    reload().catch((err: unknown) => {
      if (alive) setError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      alive = false;
    };
  }, [reload]);

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openDetail = (id: string): void => {
    void run(async () => {
      setDetail(await fetchTrainingSession(id));
    });
  };

  const score: TrainingScoreWire | null = detail?.liveScore ?? null;

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="training-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'training.title')}
      </h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'training.subtitle')}</p>

      {error !== null && (
        <div className="mt-3">
          <Alert level="error" lang={lang}>
            {error}
          </Alert>
        </div>
      )}
      {notice !== null && (
        <div className="mt-3" data-testid="training-notice">
          <Alert level="info" lang={lang}>
            {notice}
          </Alert>
        </div>
      )}
      {snap === null && error === null && <p className="mt-4">{t(lang, 'training.loading')}</p>}

      {snap !== null && (
        <>
          <div className="mt-4" data-testid="training-model-banner">
            <Alert level={snap.officialAllowed ? 'info' : 'warning'} lang={lang}>
              {snap.officialAllowed
                ? `${t(lang, 'training.modelApproved')} (${snap.model.approvedBy ?? ''} · ${snap.model.approvedAt ?? ''})`
                : t(lang, 'training.modelNotApproved')}
            </Alert>
          </div>
          {snap.diagnostics.length > 0 && (
            <div className="mt-3" data-testid="training-diagnostics">
              <Alert level="warning" lang={lang}>
                {snap.diagnostics.map((d) => `${d.code}: ${d.message}`).join(' · ')}
              </Alert>
            </div>
          )}

          <h2 className="mt-6 font-bold">{t(lang, 'training.scenarios')}</h2>
          {snap.scenarios.length === 0 && (
            <p className="mt-2 text-sm" data-testid="training-empty">
              {t(lang, 'training.empty')}
            </p>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {snap.scenarios.map(({ scenario }) => (
              <article
                key={scenario.id}
                className="rounded border border-line bg-surface p-3"
                data-testid={`training-scenario-${scenario.id}`}
              >
                <h3 className="font-bold">{scenario.title[lang]}</h3>
                <p className="text-sm text-muted">
                  {scenario.id} · {scenario.level} · {t(lang, 'training.passScore')}{' '}
                  {String(scenario.passScore)}%
                </p>
                <ul className="mt-2 text-sm">
                  {scenario.scoring.map((r) => (
                    <li key={r.id}>
                      {r.id} [{r.kind}] {r.title[lang]} — {String(r.weight)}
                      {r.critical ? ` · ${t(lang, 'training.critical')}` : ''}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <h2 className="mt-6 font-bold">{t(lang, 'training.create')}</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'training.scenario')}
              <select
                className={inputClassName}
                data-testid="training-create-scenario"
                value={scenarioId}
                onChange={(e) => {
                  setScenarioId(e.target.value);
                }}
              >
                {snap.scenarios.map(({ scenario }) => (
                  <option key={scenario.id} value={scenario.id}>
                    {scenario.title[lang]} ({scenario.id})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'training.trainee')}
              <input
                className={inputClassName}
                data-testid="training-create-trainee"
                value={trainee}
                onChange={(e) => {
                  setTrainee(e.target.value);
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                data-testid="training-create-official"
                checked={official}
                disabled={!snap.officialAllowed}
                onChange={(e) => {
                  setOfficial(e.target.checked);
                }}
              />
              {t(lang, 'training.official')}
            </label>
            <button
              type="button"
              className={buttonClassName()}
              data-testid="training-create"
              disabled={busy || scenarioId === ''}
              onClick={() => {
                void run(async () => {
                  const r = await createTrainingSession({
                    scenarioId,
                    ...(trainee.trim() !== '' ? { trainee: trainee.trim() } : {}),
                    official,
                  });
                  setNotice(
                    `${t(lang, 'training.created')} ${r.session.id} · ${
                      r.session.official
                        ? t(lang, 'training.official')
                        : t(lang, 'training.practice')
                    }`,
                  );
                  await reload();
                  setDetail(await fetchTrainingSession(r.session.id));
                });
              }}
            >
              {t(lang, 'training.create')}
            </button>
            <button
              type="button"
              className={buttonClassName()}
              data-testid="training-refresh"
              disabled={busy}
              onClick={() => {
                void run(reload);
              }}
            >
              {t(lang, 'training.refresh')}
            </button>
          </div>
          {!snap.officialAllowed && (
            <p className="mt-2 text-sm text-muted">{t(lang, 'training.officialLocked')}</p>
          )}

          <h2 className="mt-6 font-bold">{t(lang, 'training.sessions')}</h2>
          {sessions.length === 0 && <p className="mt-2 text-sm">{t(lang, 'training.noSessions')}</p>}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">{t(lang, 'training.trainee')}</th>
                  <th className="p-2">{t(lang, 'training.scenario')}</th>
                  <th className="p-2">{t(lang, 'training.state')}</th>
                  <th className="p-2">{t(lang, 'training.kind')}</th>
                  <th className="p-2">{t(lang, 'training.verdict')}</th>
                  <th className="p-2">{t(lang, 'training.score')}</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} data-testid={`training-session-${s.id}`} className="border-t border-line">
                    <td className="p-2">{s.trainee}</td>
                    <td className="p-2">{s.scenarioId}</td>
                    <td className="p-2">{s.state}</td>
                    <td className="p-2">
                      {s.official ? t(lang, 'training.official') : t(lang, 'training.practice')}
                    </td>
                    <td className="p-2">{s.verdict ?? '—'}</td>
                    <td className="p-2">
                      {s.scorePercent !== undefined ? `${String(s.scorePercent)}%` : '—'}
                    </td>
                    <td className="p-2">
                      <button
                        type="button"
                        className={buttonClassName()}
                        data-testid={`training-open-${s.id}`}
                        onClick={() => {
                          openDetail(s.id);
                        }}
                      >
                        {t(lang, 'training.open')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {detail !== null && score !== null && (
            <article
              className="mt-6 rounded border border-line bg-surface p-4"
              data-testid="training-detail"
            >
              <h2 className="font-bold">
                {detail.session.scenarioId} · {detail.session.trainee} · {detail.session.state} ·{' '}
                {detail.session.official
                  ? t(lang, 'training.official')
                  : t(lang, 'training.practice')}
              </h2>
              <p className="mt-1 text-sm" data-testid="training-detail-score">
                {t(lang, 'training.score')}: {String(score.earned)}/{String(score.totalWeight)} (
                {String(score.percent)}%) · {score.verdict} · {String(score.eventCount)}{' '}
                {t(lang, 'training.events')}
                {score.criticalViolations.length > 0
                  ? ` · ${t(lang, 'training.criticalViolated')}: ${score.criticalViolations
                      .map((v) => v.ruleId)
                      .join(', ')}`
                  : ''}
              </p>
              <ul className="mt-3 text-sm">
                {score.rules.map((r) => (
                  <li key={r.id} data-testid={`training-rule-${r.id}`}>
                    {r.id} [{r.kind}
                    {r.critical ? `, ${t(lang, 'training.critical')}` : ''}] {r.status}{' '}
                    {String(r.earned)}/{String(r.weight)} ({r.reason})
                    {r.responseMs !== null
                      ? ` · ${t(lang, 'training.responseMs')} ${String(r.responseMs)} ms`
                      : ''}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid="training-finish"
                  disabled={busy || detail.session.state !== 'running'}
                  onClick={() => {
                    void run(async () => {
                      const r = await finishTrainingSession(detail.session.id);
                      setNotice(
                        `${t(lang, 'training.finished')}: ${r.result.verdict} ${String(r.result.percent)}%`,
                      );
                      await reload();
                      setDetail(await fetchTrainingSession(detail.session.id));
                    });
                  }}
                >
                  {t(lang, 'training.finish')}
                </button>
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid="training-abort"
                  disabled={busy || detail.session.state !== 'running'}
                  onClick={() => {
                    void run(async () => {
                      await abortTrainingSession(detail.session.id);
                      await reload();
                      setDetail(await fetchTrainingSession(detail.session.id));
                    });
                  }}
                >
                  {t(lang, 'training.abort')}
                </button>
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid="training-replay"
                  disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      const r = await replayTrainingSession(detail.session.id);
                      setNotice(
                        r.matches === null
                          ? t(lang, 'training.replayNoStored')
                          : r.matches
                            ? t(lang, 'training.replayMatches')
                            : t(lang, 'training.replayMismatch'),
                      );
                    });
                  }}
                >
                  {t(lang, 'training.replay')}
                </button>
              </div>
              <p className="mt-3 text-sm text-muted">{t(lang, 'training.p647Note')}</p>
            </article>
          )}
        </>
      )}
    </section>
  );
}
