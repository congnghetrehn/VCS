// Panel training — @vcs/web (P6.4.6 TR-01/TR-04 + P6.4.7 TR-02/
// TR-03): kịch bản + banner modelApproved + tạo phiên + điểm trực
// tiếp + trạm giảng viên (timeline/tiêm lỗi/freeze/tin nhắn/
// checkpoint/gương) + góc nhìn trainee rút gọn (không đáp án) +
// nhận xét append-only + debrief HTML verify được. Kiosk khóa shell
// ở App.tsx (training-kiosk.ts); server vẫn là cổng quyền thật.
import { useCallback, useEffect, useState } from 'react';
import {
  abortTrainingSession,
  addTrainingComment,
  createTrainingCheckpoint,
  createTrainingSession,
  deleteTrainingCheckpoint,
  deleteTrainingDebrief,
  fetchTraining,
  fetchTrainingDebrief,
  fetchTrainingMirror,
  fetchTrainingSession,
  fetchTrainingSessions,
  finishTrainingSession,
  generateTrainingDebrief,
  instructorCommand,
  replayTrainingSession,
  restoreTrainingCheckpoint,
  verifyTrainingCheckpoint,
  verifyTrainingDebrief,
  type TrainingInstructorInput,
  type TrainingMirrorWire,
  type TrainingScoreWire,
  type TrainingSessionDetailWire,
  type TrainingSessionWire,
  type TrainingSnapshotWire,
} from '../api/training.js';
import { useShellStore } from '../shell/shell-store.js';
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
  const role = useShellStore((st) => st.role);
  const canInstruct = role === 'engineer' || role === 'instructor';
  const isTrainee = role === 'trainee';
  const isEngineer = role === 'engineer';
  const [msgText, setMsgText] = useState('');
  const [equipment, setEquipment] = useState('');
  const [fault, setFault] = useState('');
  const [faultId, setFaultId] = useState('');
  const [sourceTag, setSourceTag] = useState('');
  const [sourceValue, setSourceValue] = useState('true');
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [mirror, setMirror] = useState<TrainingMirrorWire | null>(null);
  const [debriefHtml, setDebriefHtml] = useState<string | null>(null);
  const [verifyText, setVerifyText] = useState<string | null>(null);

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

  const refreshDetail = async (id: string): Promise<void> => {
    setDetail(await fetchTrainingSession(id));
  };

  const sendInstructor = (input: Omit<TrainingInstructorInput, 'commandId'>): void => {
    if (detail === null) return;
    const sessionId = detail.session.id;
    void run(async () => {
      const commandId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? `ui-${crypto.randomUUID()}`
          : `ui-${String(Date.now())}-${String(Math.random())}`;
      await instructorCommand(sessionId, { ...input, commandId });
      setNotice(t(lang, 'training.commandSent'));
      await refreshDetail(sessionId);
    });
  };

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
          {snap.redacted === true && (
            <div className="mt-3" data-testid="training-redacted-note">
              <Alert level="info" lang={lang}>
                {t(lang, 'training.redactedNote')} {t(lang, 'training.traineeNote')}
              </Alert>
            </div>
          )}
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
            {!isTrainee && (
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
            )}
            {!isTrainee && (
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
            )}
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

              {detail.origin !== null && (
                <p className="mt-2 text-sm" data-testid="training-origin">
                  {t(lang, 'training.origin')} {detail.origin.parentSessionId} · checkpoint{' '}
                  {detail.origin.checkpointId}
                </p>
              )}
              {detail.frozen && (
                <p className="mt-2 text-sm font-bold" data-testid="training-frozen">
                  {t(lang, 'training.frozen')}
                </p>
              )}
              {(detail.session.scenario?.objectives.length ?? 0) > 0 && (
                <div className="mt-3" data-testid="training-objectives">
                  <h3 className="font-bold">{t(lang, 'training.objectives')}</h3>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {detail.session.scenario?.objectives.map((o, i) => (
                      <li key={i}>{o[lang]}</li>
                    ))}
                  </ul>
                </div>
              )}
              {detail.messages.length > 0 && (
                <div className="mt-3" data-testid="training-messages">
                  <h3 className="font-bold">{t(lang, 'training.messages')}</h3>
                  <ul className="mt-1 text-sm">
                    {detail.messages.map((m) => (
                      <li key={m.commandId}>
                        [{String(m.simMs)} ms] {m.actor}: {m.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {isTrainee && detail.session.state === 'running' && (
                <p className="mt-3 text-sm" data-testid="training-kiosk-links">
                  {t(lang, 'training.kioskBanner')}{' '}
                  <a className="text-accent underline" href={`/p/${props.projectId ?? ''}/hmi/screens`}>
                    {t(lang, 'training.kioskHmi')}
                  </a>{' '}
                  <a className="text-accent underline" href={`/p/${props.projectId ?? ''}/hmi/alarms`}>
                    {t(lang, 'training.kioskAlarms')}
                  </a>
                </p>
              )}

              {canInstruct && detail.session.state === 'running' && (
                <div className="mt-5 border-t border-line pt-4" data-testid="training-instructor">
                  <h3 className="font-bold">{t(lang, 'training.instructor')}</h3>
                  <h4 className="mt-3 font-bold">{t(lang, 'training.timeline')}</h4>
                  <ul className="mt-1 text-sm">
                    {detail.timelineStates.map((st) => (
                      <li
                        key={st.index}
                        className="flex flex-wrap items-center gap-2 py-1"
                        data-testid={`training-timeline-${String(st.index)}`}
                      >
                        <span>
                          [{String(st.index)}]{' '}
                          {(() => {
                            const item = detail.session.scenario?.timeline[st.index];
                            if (item === undefined) return '';
                            if (item.inject !== undefined)
                              return `inject ${item.inject.equipment}/${item.inject.fault}`;
                            if (item.source !== undefined) return `source ${item.source.tag}`;
                            if (item.message !== undefined) return 'message';
                            if (item.end) return 'end';
                            return '';
                          })()}{' '}
                          · {st.state} ·{' '}
                          {t(lang, 'training.dueMs')}{' '}
                          {st.effectiveDueMs === null ? '—' : String(st.effectiveDueMs)}
                        </span>
                        <button
                          type="button"
                          className={buttonClassName()}
                          data-testid={`training-timeline-trigger-${String(st.index)}`}
                          disabled={busy || st.state === 'triggered' || st.state === 'skipped'}
                          onClick={() => {
                            sendInstructor({ kind: 'timeline.trigger', index: st.index });
                          }}
                        >
                          {t(lang, 'training.trigger')}
                        </button>
                        <button
                          type="button"
                          className={buttonClassName()}
                          data-testid={`training-timeline-defer-${String(st.index)}`}
                          disabled={busy || st.state === 'triggered' || st.state === 'skipped'}
                          onClick={() => {
                            sendInstructor({ kind: 'timeline.defer', index: st.index, deferMs: 60_000 });
                          }}
                        >
                          {t(lang, 'training.defer')}
                        </button>
                        <button
                          type="button"
                          className={buttonClassName()}
                          data-testid={`training-timeline-skip-${String(st.index)}`}
                          disabled={busy || st.state === 'triggered' || st.state === 'skipped'}
                          onClick={() => {
                            sendInstructor({ kind: 'timeline.skip', index: st.index });
                          }}
                        >
                          {t(lang, 'training.skip')}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1 text-sm">
                      {t(lang, 'training.equipment')}
                      <input className={inputClassName} data-testid="training-fault-equipment" value={equipment} onChange={(e) => { setEquipment(e.target.value); }} />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      {t(lang, 'training.fault')}
                      <input className={inputClassName} data-testid="training-fault-name" value={fault} onChange={(e) => { setFault(e.target.value); }} />
                    </label>
                    <button type="button" className={buttonClassName()} data-testid="training-fault-inject" disabled={busy || equipment.trim() === '' || fault.trim() === ''} onClick={() => { sendInstructor({ kind: 'fault.inject', equipment: equipment.trim(), fault: fault.trim() }); }}>
                      {t(lang, 'training.faultInject')}
                    </button>
                    <label className="flex flex-col gap-1 text-sm">
                      {t(lang, 'training.faultId')}
                      <input className={inputClassName} data-testid="training-fault-id" value={faultId} onChange={(e) => { setFaultId(e.target.value); }} />
                    </label>
                    <button type="button" className={buttonClassName()} data-testid="training-fault-clear" disabled={busy || faultId.trim() === ''} onClick={() => { sendInstructor({ kind: 'fault.clear', faultId: faultId.trim() }); }}>
                      {t(lang, 'training.faultClear')}
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1 text-sm">
                      {t(lang, 'training.sourceTag')}
                      <input className={inputClassName} data-testid="training-source-tag" value={sourceTag} onChange={(e) => { setSourceTag(e.target.value); }} />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      {t(lang, 'training.sourceValue')}
                      <input className={inputClassName} data-testid="training-source-value" value={sourceValue} onChange={(e) => { setSourceValue(e.target.value); }} />
                    </label>
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid="training-source-set"
                      disabled={busy || sourceTag.trim() === ''}
                      onClick={() => {
                        let value: unknown = sourceValue;
                        try { value = JSON.parse(sourceValue) as unknown; } catch { value = sourceValue; }
                        sendInstructor({ kind: 'source.set', tag: sourceTag.trim(), value });
                      }}
                    >
                      {t(lang, 'training.sourceSet')}
                    </button>
                    <button type="button" className={buttonClassName()} data-testid="training-freeze" disabled={busy || detail.frozen} onClick={() => { sendInstructor({ kind: 'freeze' }); }}>
                      {t(lang, 'training.freeze')}
                    </button>
                    <button type="button" className={buttonClassName()} data-testid="training-unfreeze" disabled={busy || !detail.frozen} onClick={() => { sendInstructor({ kind: 'unfreeze' }); }}>
                      {t(lang, 'training.unfreeze')}
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm">
                      {t(lang, 'training.message')}
                      <input className={inputClassName} data-testid="training-message-text" value={msgText} onChange={(e) => { setMsgText(e.target.value); }} />
                    </label>
                    <button type="button" className={buttonClassName()} data-testid="training-message-send" disabled={busy || msgText.trim() === ''} onClick={() => { sendInstructor({ kind: 'message', text: msgText.trim() }); setMsgText(''); }}>
                      {t(lang, 'training.messageSend')}
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1 text-sm">
                      {t(lang, 'training.checkpointLabel')}
                      <input className={inputClassName} data-testid="training-checkpoint-label" value={checkpointLabel} onChange={(e) => { setCheckpointLabel(e.target.value); }} />
                    </label>
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid="training-checkpoint-create"
                      disabled={busy}
                      onClick={() => {
                        const sessionId = detail.session.id;
                        void run(async () => {
                          await createTrainingCheckpoint(sessionId, checkpointLabel.trim());
                          setCheckpointLabel('');
                          await refreshDetail(sessionId);
                        });
                      }}
                    >
                      {t(lang, 'training.checkpointCreate')}
                    </button>
                  </div>
                </div>
              )}

              {!isTrainee && (
                <div className="mt-5 border-t border-line pt-4" data-testid="training-mirror-section">
                  <h3 className="font-bold">{t(lang, 'training.mirror')}</h3>
                  <button
                    type="button"
                    className={buttonClassName()}
                    data-testid="training-mirror-load"
                    disabled={busy}
                    onClick={() => {
                      const sessionId = detail.session.id;
                      void run(async () => {
                        setMirror(await fetchTrainingMirror(sessionId));
                      });
                    }}
                  >
                    {t(lang, 'training.mirrorLoad')}
                  </button>
                  {mirror !== null && (
                    <div className="mt-2 text-sm" data-testid="training-mirror">
                      <p>
                        {t(lang, 'training.lastScreen')}: {mirror.lastScreenId ?? '—'}
                        {mirror.mirrorAvailable ? '' : ` · ${t(lang, 'training.mirrorUnavailable')}`}
                      </p>
                      <h4 className="mt-2 font-bold">{t(lang, 'training.operatorLog')}</h4>
                      <ul className="mt-1">
                        {mirror.operatorRecent.slice(-10).map((entry, i) => (
                          <li key={i}>{JSON.stringify(entry).slice(0, 240)}</li>
                        ))}
                      </ul>
                      {mirror.mirror !== null && (
                        <details className="mt-2">
                          <summary>{t(lang, 'training.mirror')}</summary>
                          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap">
                            {JSON.stringify(mirror.mirror, null, 1).slice(0, 4000)}
                          </pre>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="mt-5 border-t border-line pt-4" data-testid="training-checkpoints">
                <h3 className="font-bold">{t(lang, 'training.checkpoints')}</h3>
                <ul className="mt-1 text-sm">
                  {detail.checkpoints.map((cp) => (
                    <li key={cp.id} className="flex flex-wrap items-center gap-2 py-1" data-testid={`training-checkpoint-${cp.id}`}>
                      <span>
                        {cp.label === '' ? cp.id : cp.label} · {String(cp.simMs)} ms ·{' '}
                        {String(cp.eventCount)} {t(lang, 'training.events')} ·{' '}
                        {cp.checkpointHash.slice(0, 12)}…
                      </span>
                      {canInstruct && (
                        <button
                          type="button"
                          className={buttonClassName()}
                          data-testid={`training-checkpoint-restore-${cp.id}`}
                          disabled={busy}
                          onClick={() => {
                            void run(async () => {
                              const r = await restoreTrainingCheckpoint(cp.id, false);
                              setNotice(`${t(lang, 'training.restored')} ${r.session.id}`);
                              await reload();
                              await refreshDetail(r.session.id);
                            });
                          }}
                        >
                          {t(lang, 'training.checkpointRestore')}
                        </button>
                      )}
                      <button
                        type="button"
                        className={buttonClassName()}
                        data-testid={`training-checkpoint-verify-${cp.id}`}
                        disabled={busy}
                        onClick={() => {
                          void run(async () => {
                            const r = await verifyTrainingCheckpoint(cp.id);
                            setVerifyText(r.matches ? t(lang, 'training.verifyMatches') : t(lang, 'training.verifyMismatch'));
                          });
                        }}
                      >
                        {t(lang, 'training.checkpointVerify')}
                      </button>
                      {isEngineer && (
                        <button
                          type="button"
                          className={buttonClassName()}
                          data-testid={`training-checkpoint-delete-${cp.id}`}
                          disabled={busy || deleteReason.trim() === ''}
                          onClick={() => {
                            const sessionId = detail.session.id;
                            void run(async () => {
                              await deleteTrainingCheckpoint(cp.id, deleteReason.trim());
                              await refreshDetail(sessionId);
                            });
                          }}
                        >
                          {t(lang, 'training.checkpointDelete')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {isEngineer && (
                  <label className="mt-2 flex max-w-md flex-col gap-1 text-sm">
                    {t(lang, 'training.deleteReason')}
                    <input className={inputClassName} data-testid="training-delete-reason" value={deleteReason} onChange={(e) => { setDeleteReason(e.target.value); }} />
                  </label>
                )}
              </div>

              <div className="mt-5 border-t border-line pt-4" data-testid="training-comments">
                <h3 className="font-bold">{t(lang, 'training.comments')}</h3>
                <ul className="mt-1 text-sm">
                  {detail.comments.map((c) => (
                    <li key={c.id}>
                      {c.actor} ({c.role}) · {c.createdWallAt}: {c.body}
                    </li>
                  ))}
                </ul>
                {canInstruct && (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm">
                      {t(lang, 'training.commentAdd')}
                      <input className={inputClassName} data-testid="training-comment-body" value={commentBody} onChange={(e) => { setCommentBody(e.target.value); }} />
                    </label>
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid="training-comment-add"
                      disabled={busy || commentBody.trim() === ''}
                      onClick={() => {
                        const sessionId = detail.session.id;
                        void run(async () => {
                          await addTrainingComment(sessionId, commentBody.trim());
                          setCommentBody('');
                          await refreshDetail(sessionId);
                        });
                      }}
                    >
                      {t(lang, 'training.commentAdd')}
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-line pt-4" data-testid="training-debrief">
                <h3 className="font-bold">{t(lang, 'training.debrief')}</h3>
                {detail.debrief === null ? (
                  <p className="mt-1 text-sm">{t(lang, 'training.debriefNone')}</p>
                ) : (
                  <p className="mt-1 text-sm">
                    {detail.debrief.id} · {detail.debrief.createdBy} · {detail.debrief.createdWallAt} ·{' '}
                    {detail.debrief.htmlHash.slice(0, 12)}…
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {canInstruct && (
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid="training-debrief-generate"
                      disabled={busy || detail.session.state !== 'finished'}
                      onClick={() => {
                        const sessionId = detail.session.id;
                        void run(async () => {
                          await generateTrainingDebrief(sessionId, lang);
                          await refreshDetail(sessionId);
                        });
                      }}
                    >
                      {t(lang, 'training.debriefGenerate')}
                    </button>
                  )}
                  <button
                    type="button"
                    className={buttonClassName()}
                    data-testid="training-debrief-view"
                    disabled={busy || detail.debrief === null}
                    onClick={() => {
                      const sessionId = detail.session.id;
                      void run(async () => {
                        const r = await fetchTrainingDebrief(sessionId, lang);
                        setDebriefHtml(r.html);
                      });
                    }}
                  >
                    {t(lang, 'training.debriefView')}
                  </button>
                  <button
                    type="button"
                    className={buttonClassName()}
                    data-testid="training-debrief-download"
                    disabled={busy || detail.debrief === null}
                    onClick={() => {
                      const sessionId = detail.session.id;
                      void run(async () => {
                        const r = await fetchTrainingDebrief(sessionId, lang);
                        const url = URL.createObjectURL(new Blob([r.html], { type: 'text/html' }));
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `debrief-${sessionId}.html`;
                        a.click();
                        URL.revokeObjectURL(url);
                      });
                    }}
                  >
                    {t(lang, 'training.debriefDownload')}
                  </button>
                  <button
                    type="button"
                    className={buttonClassName()}
                    data-testid="training-debrief-verify"
                    disabled={busy || detail.debrief === null}
                    onClick={() => {
                      const sessionId = detail.session.id;
                      void run(async () => {
                        const r = await verifyTrainingDebrief(sessionId);
                        setVerifyText(
                          (r.matches ? t(lang, 'training.verifyMatches') : t(lang, 'training.verifyMismatch')) +
                            (r.commentsStale ? ` ${t(lang, 'training.commentsStale')}` : ''),
                        );
                      });
                    }}
                  >
                    {t(lang, 'training.debriefVerify')}
                  </button>
                  {isEngineer && detail.debrief !== null && (
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid="training-debrief-delete"
                      disabled={busy || deleteReason.trim() === ''}
                      onClick={() => {
                        const sessionId = detail.session.id;
                        const debriefId = detail.debrief?.id ?? '';
                        void run(async () => {
                          await deleteTrainingDebrief(debriefId, deleteReason.trim());
                          setDebriefHtml(null);
                          await refreshDetail(sessionId);
                        });
                      }}
                    >
                      {t(lang, 'training.debriefDelete')}
                    </button>
                  )}
                </div>
                {verifyText !== null && (
                  <p className="mt-2 text-sm" data-testid="training-verify-result" role="status">
                    {verifyText}
                  </p>
                )}
                {debriefHtml !== null && (
                  <iframe
                    className="mt-3 h-96 w-full rounded border border-line bg-surface"
                    data-testid="training-debrief-frame"
                    title={t(lang, 'training.debrief')}
                    sandbox=""
                    srcDoc={debriefHtml}
                  />
                )}
              </div>
              <p className="mt-3 text-sm text-muted">{t(lang, 'training.p647Note')}</p>
            </article>
          )}
        </>
      )}
    </section>
  );
}
