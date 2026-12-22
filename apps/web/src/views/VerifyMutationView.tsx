// Màn V11 `/p/:p/verify/mutation` — @vcs/web (M6 §9.12,
// P6.3.12 Q1–Q3=A): cấu hình mẫu/seed/toán tử/set/worker/timeout,
// danh sách mutant + controller external hiện rõ không mutate, chạy
// job lane cpu + tiến độ + hủy, hai score kèm mẫu số, bảng mutant
// lọc trạng thái + diff splice, phân loại mutant sống có lý do,
// lịch sử run + trend score thật, báo cáo/gói ZIP + verify gói.
// Engineer chạy/hủy/phân loại/đóng gói; witness/instructor xem;
// trainee không vào module (server ép lại). Bốn trạng thái
// trống/tải/lỗi/dữ liệu.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildMutationPackage,
  cancelMutationRun,
  classifyMutation,
  fetchMutationJob,
  fetchMutationMutants,
  fetchMutationRun,
  fetchMutationRuns,
  fetchMutationTrend,
  runMutation,
  type MutationListDto,
  type MutationRunDetailDto,
  type MutationRunDto,
  type MutationTrendDto,
} from '../api/mutation.js';
import {
  buildReport,
  downloadReportArtifact,
  verifyFatPackageFile,
} from '../api/reports.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { fatBtnCls as btnCls, fatInputCls as inputCls } from './fat-shared.js';

const OPERATORS = [
  'M-NEG',
  'M-ANDOR',
  'M-DEL',
  'M-CONST',
  'M-EDGE',
  'M-NC',
  'M-ORD',
] as const;

const CLASSIFY_KINDS = [
  'equivalent',
  'missing-test',
  'missing-binding',
  'accepted-risk',
] as const;

function pct(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value.toFixed(1)}%`;
}

export default function VerifyMutationView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const [list, setList] = useState<MutationListDto | null>(null);
  const [runs, setRuns] = useState<MutationRunDto[]>([]);
  const [detail, setDetail] = useState<MutationRunDetailDto | null>(null);
  const [trend, setTrend] = useState<MutationTrendDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const [sample, setSample] = useState('100');
  const [seed, setSeed] = useState('1');
  const [operators, setOperators] = useState<string[]>([...OPERATORS]);
  const [setId, setSetId] = useState('');
  const [workers, setWorkers] = useState('4');
  const [timeoutMs, setTimeoutMs] = useState('120000');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedMutant, setSelectedMutant] = useState('');
  const [classifyKind, setClassifyKind] = useState<string>('equivalent');
  const [classifyReason, setClassifyReason] = useState('');

  const reload = useCallback(async () => {
    try {
      const [l, r, tr] = await Promise.all([
        fetchMutationMutants(),
        fetchMutationRuns(),
        fetchMutationTrend(),
      ]);
      setList(l);
      setRuns(r.items);
      setTrend(tr);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, [reload, projectId]);

  const openRun = useCallback(async (runId: string) => {
    const fresh = await fetchMutationRun(runId);
    setDetail(fresh);
    const alive = fresh.results.find((r) => r.status === 'alive');
    setSelectedMutant(alive?.id ?? fresh.results[0]?.id ?? '');
    return fresh;
  }, []);

  const doRun = async () => {
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      const job = await runMutation({
        sample: Number.parseInt(sample, 10) || 100,
        seed: Number.parseInt(seed, 10) || 0,
        ...(operators.length < OPERATORS.length ? { operators } : {}),
        ...(setId !== '' ? { setId } : {}),
        workers: Number.parseInt(workers, 10) || 4,
        timeoutMs: Number.parseInt(timeoutMs, 10) || 120000,
      });
      await new Promise<void>((resolve, reject) => {
        pollRef.current = window.setInterval(() => {
          void fetchMutationJob(job.id)
            .then(async (fresh) => {
              setProgress(fresh.progress);
              const running = (await fetchMutationRuns()).items.find(
                (r) => r.status === 'running',
              );
              if (running !== undefined) setActiveRunId(running.id);
              if (fresh.state === 'done') {
                if (pollRef.current !== null) window.clearInterval(pollRef.current);
                resolve();
              } else if (fresh.state === 'error' || fresh.state === 'cancelled') {
                if (pollRef.current !== null) window.clearInterval(pollRef.current);
                reject(new Error(fresh.error?.message ?? fresh.state));
              }
            })
            .catch(reject);
        }, 800);
      });
      setNotice(t(lang, 'verify.mutation.runDone'));
      await reload();
      const freshRuns = await fetchMutationRuns();
      setRuns(freshRuns.items);
      const latest = freshRuns.items[0];
      if (latest !== undefined) await openRun(latest.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      await reload();
      const freshRuns = await fetchMutationRuns().catch(() => null);
      if (freshRuns !== null) {
        setRuns(freshRuns.items);
        const latest = freshRuns.items[0];
        if (latest !== undefined) await openRun(latest.id).catch(() => undefined);
      }
    } finally {
      setBusy(false);
      setProgress(null);
      setActiveRunId(null);
    }
  };

  const doCancel = async () => {
    if (activeRunId === null) return;
    try {
      await cancelMutationRun(activeRunId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const doClassify = async () => {
    if (detail === null || selectedMutant === '') return;
    setBusy(true);
    try {
      const fresh = await classifyMutation(detail.id, {
        mutantId: selectedMutant,
        kind: classifyKind,
        reason: classifyReason,
      });
      setDetail(fresh);
      setClassifyReason('');
      setNotice(`${t(lang, 'verify.mutation.classified')}: ${selectedMutant}`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const doReport = async (format: 'html' | 'xlsx') => {
    if (detail === null) return;
    setBusy(true);
    try {
      const built = await buildReport({
        kind: 'mutation',
        format,
        sourceId: detail.id,
        language: lang,
      });
      if (built.artifactId !== undefined) {
        await downloadReportArtifact(built.artifactId, built.filename);
      }
      setNotice(built.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const doPackage = async () => {
    if (detail === null) return;
    setBusy(true);
    try {
      const draft = detail.status !== 'done';
      const built = await buildMutationPackage(detail.id, { draft, language: lang });
      await downloadReportArtifact(built.artifactId, built.filename, true);
      setNotice(built.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const doVerifyPackage = async (file: File | null) => {
    if (file === null) return;
    setBusy(true);
    try {
      const verified = await verifyFatPackageFile(file);
      setNotice(
        `${file.name}: ${verified.ok ? 'OK' : verified.diagnostics.map((d) => d.code).join(', ')}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const filteredResults = useMemo(
    () =>
      (detail?.results ?? []).filter(
        (r) => statusFilter === '' || r.status === statusFilter,
      ),
    [detail, statusFilter],
  );
  const selected = useMemo(
    () => detail?.results.find((r) => r.id === selectedMutant),
    [detail, selectedMutant],
  );

  if (list === null && error === null) {
    return <p data-testid="mut-loading">{t(lang, 'verify.mutation.loading')}</p>;
  }
  if (list === null) {
    return (
      <div data-testid="mut-error">
        <p role="alert">{error}</p>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            void reload();
          }}
        >
          {t(lang, 'verify.mutation.retry')}
        </button>
      </div>
    );
  }

  const score = detail?.score;

  return (
    <section data-testid="mut-view" className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">{t(lang, 'verify.mutation.title')}</h1>
        <p className="text-sm">{t(lang, 'verify.mutation.subtitle')}</p>
        {!canEdit && <p data-testid="mut-readonly">{t(lang, 'verify.mutation.readOnly')}</p>}
        {error !== null && (
          <p role="alert" data-testid="mut-error">
            {error}
          </p>
        )}
        {notice !== null && <p data-testid="mut-notice">{notice}</p>}
      </header>

      <fieldset className="space-y-2">
        <legend className="font-semibold">{t(lang, 'verify.mutation.controllers')}</legend>
        <ul data-testid="mut-controllers">
          {list.controllers.map((c) => (
            <li key={c.id}>
              {c.id} ({c.mode}
              {c.vendor !== undefined ? ` ${c.vendor}` : ''}):{' '}
              {c.mutatable
                ? t(lang, 'verify.mutation.mutatable')
                : `${t(lang, 'verify.mutation.notMutatable')} — ${c.reason ?? ''}`}
            </li>
          ))}
        </ul>
        <p data-testid="mut-total">
          {t(lang, 'verify.mutation.mutants')}: {String(list.total)} (
          {Object.entries(list.byOperator)
            .sort()
            .map(([op, count]) => `${op}: ${String(count)}`)
            .join(', ')}
          )
        </p>
        <p data-testid="mut-minscore">
          {list.minScore !== undefined
            ? `${t(lang, 'verify.mutation.minScore')}: ${String(list.minScore)}%`
            : t(lang, 'verify.mutation.noMinScore')}
        </p>
        {list.diagnostics.length > 0 && (
          <div data-testid="mut-diagnostics">
            <p className="font-semibold">{t(lang, 'verify.mutation.diagnostics')}</p>
            {list.diagnostics.map((d) => (
              <p key={`${d.code}-${d.message}`}>
                {d.code}: {d.message}
              </p>
            ))}
          </div>
        )}
        {list.total === 0 && <p data-testid="mut-empty">{t(lang, 'verify.mutation.empty')}</p>}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="font-semibold">{t(lang, 'verify.mutation.config')}</legend>
        <label>
          {t(lang, 'verify.mutation.sample')}{' '}
          <input
            data-testid="mut-sample"
            className={inputCls}
            type="number"
            min={1}
            max={1000}
            value={sample}
            onChange={(e) => {
              setSample(e.target.value);
            }}
          />
        </label>{' '}
        <label>
          {t(lang, 'verify.mutation.seed')}{' '}
          <input
            data-testid="mut-seed"
            className={inputCls}
            type="number"
            min={0}
            value={seed}
            onChange={(e) => {
              setSeed(e.target.value);
            }}
          />
        </label>{' '}
        <label>
          {t(lang, 'verify.mutation.set')}{' '}
          <select
            data-testid="mut-set"
            className={inputCls}
            value={setId}
            onChange={(e) => {
              setSetId(e.target.value);
            }}
          >
            <option value="">{t(lang, 'verify.mutation.allTests')}</option>
            {list.sets.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          {t(lang, 'verify.mutation.workers')}{' '}
          <input
            data-testid="mut-workers"
            className={inputCls}
            type="number"
            min={1}
            max={16}
            value={workers}
            onChange={(e) => {
              setWorkers(e.target.value);
            }}
          />
        </label>{' '}
        <label>
          {t(lang, 'verify.mutation.timeout')}{' '}
          <input
            data-testid="mut-timeout"
            className={inputCls}
            type="number"
            min={1000}
            value={timeoutMs}
            onChange={(e) => {
              setTimeoutMs(e.target.value);
            }}
          />
        </label>
        <div data-testid="mut-operators">
          <span className="font-semibold">{t(lang, 'verify.mutation.operators')}: </span>
          {OPERATORS.map((op) => (
            <label key={op} className="mr-2">
              <input
                type="checkbox"
                data-testid={`mut-operator-${op}`}
                checked={operators.includes(op)}
                onChange={(e) => {
                  setOperators((prev) =>
                    e.target.checked
                      ? [...prev, op]
                      : prev.filter((x) => x !== op),
                  );
                }}
              />{' '}
              {op} ({String(list.byOperator[op] ?? 0)})
            </label>
          ))}
        </div>
        <div className="space-x-2">
          <button
            type="button"
            data-testid="mut-run"
            className={btnCls}
            disabled={!canEdit || busy || list.total === 0}
            onClick={() => {
              void doRun();
            }}
          >
            {busy && progress !== null
              ? `${t(lang, 'verify.mutation.running')} ${String(progress)}%`
              : t(lang, 'verify.mutation.run')}
          </button>
          {progress !== null && (
            <span data-testid="mut-progress">{String(progress)}%</span>
          )}
          {activeRunId !== null && canEdit && (
            <button
              type="button"
              data-testid="mut-cancel"
              className={btnCls}
              onClick={() => {
                void doCancel();
              }}
            >
              {t(lang, 'verify.mutation.cancel')}
            </button>
          )}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-semibold">{t(lang, 'verify.mutation.runs')}</legend>
        {runs.length === 0 ? (
          <p data-testid="mut-no-runs">{t(lang, 'verify.mutation.noRuns')}</p>
        ) : (
          <ul data-testid="mut-runs">
            {runs.map((run) => (
              <li key={run.id}>
                <button
                  type="button"
                  data-testid={`mut-run-item-${run.id}`}
                  className={btnCls}
                  onClick={() => {
                    void openRun(run.id).catch((err: unknown) => {
                      setError(err instanceof Error ? err.message : String(err));
                    });
                  }}
                >
                  {run.id} · {run.status} · sample={String(run.sample ?? '?')} seed=
                  {String(run.seed ?? '?')}
                  {run.score !== undefined
                    ? ` · ${pct(run.score.classifiedScorePercent)} (${String(run.score.killed)}/${String(run.score.classifiedDenominator)})`
                    : ''}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div data-testid="mut-trend">
          <p className="font-semibold">{t(lang, 'verify.mutation.trend')}</p>
          {trend === null || trend.points.length === 0 ? (
            <p>{t(lang, 'verify.mutation.trendEmpty')}</p>
          ) : (
            <ul>
              {trend.points.map((p) => (
                <li key={p.runId}>
                  {p.started} · {t(lang, 'verify.mutation.scoreClassified')}{' '}
                  {pct(p.classifiedScorePercent)} ({String(p.killed)}/
                  {String(p.classifiedDenominator)}) ·{' '}
                  {t(lang, 'verify.mutation.scoreRaw')} {pct(p.rawScorePercent)} (
                  {String(p.killed)}/{String(p.rawDenominator)})
                </li>
              ))}
            </ul>
          )}
        </div>
      </fieldset>

      {detail !== null && (
        <fieldset className="space-y-3" data-testid="mut-result">
          <legend className="font-semibold">
            {detail.id} · {detail.status}
          </legend>
          {score !== undefined && (
            <p data-testid="mut-score">
              {t(lang, 'verify.mutation.scoreClassified')}:{' '}
              {pct(score.classifiedScorePercent)} ({String(score.killed)}/
              {String(score.classifiedDenominator)}) ·{' '}
              {t(lang, 'verify.mutation.scoreRaw')}: {pct(score.rawScorePercent)} (
              {String(score.killed)}/{String(score.rawDenominator)}) ·{' '}
              {t(lang, 'verify.mutation.killed')} {String(score.killed)},{' '}
              {t(lang, 'verify.mutation.alive')} {String(score.alive)},{' '}
              {t(lang, 'verify.mutation.invalid')} {String(score.invalid)},{' '}
              {t(lang, 'verify.mutation.errorCount')} {String(score.error)},{' '}
              {t(lang, 'verify.mutation.equivalent')} {String(score.equivalent)}
            </p>
          )}
          {detail.baseline !== undefined && (
            <p data-testid="mut-baseline">
              {t(lang, 'verify.mutation.baseline')}: {String(detail.baseline.passed)}/
              {String(detail.baseline.total)} PASS (exit{' '}
              {String(detail.baseline.exitCode)})
            </p>
          )}
          <div className="space-x-2">
            <button
              type="button"
              data-testid="mut-report-html"
              className={btnCls}
              disabled={busy}
              onClick={() => {
                void doReport('html');
              }}
            >
              {t(lang, 'verify.mutation.reportHtml')}
            </button>
            <button
              type="button"
              data-testid="mut-report-xlsx"
              className={btnCls}
              disabled={busy}
              onClick={() => {
                void doReport('xlsx');
              }}
            >
              {t(lang, 'verify.mutation.reportXlsx')}
            </button>
            <button
              type="button"
              data-testid="mut-package"
              className={btnCls}
              disabled={!canEdit || busy}
              onClick={() => {
                void doPackage();
              }}
            >
              {detail.status === 'done'
                ? t(lang, 'verify.mutation.package')
                : t(lang, 'verify.mutation.packageDraft')}
            </button>
            <label>
              {t(lang, 'verify.mutation.verifyPackage')}{' '}
              <input
                type="file"
                accept=".zip"
                data-testid="mut-verify-package"
                onChange={(e) => {
                  void doVerifyPackage(e.target.files?.[0] ?? null);
                }}
              />
            </label>
          </div>

          <label>
            {t(lang, 'verify.mutation.filterStatus')}{' '}
            <select
              data-testid="mut-filter-status"
              className={inputCls}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
              }}
            >
              <option value="">{t(lang, 'verify.mutation.allStatuses')}</option>
              <option value="killed">killed</option>
              <option value="alive">alive</option>
              <option value="invalid">invalid</option>
              <option value="error">error</option>
            </select>
          </label>
          <table data-testid="mut-table">
            <thead>
              <tr>
                <th>{t(lang, 'verify.mutation.colMutant')}</th>
                <th>{t(lang, 'verify.mutation.colOperator')}</th>
                <th>{t(lang, 'verify.mutation.colLocation')}</th>
                <th>{t(lang, 'verify.mutation.colStatus')}</th>
                <th>{t(lang, 'verify.mutation.colDescription')}</th>
                <th>{t(lang, 'verify.mutation.colClassification')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredResults.map((r) => (
                <tr key={r.id} data-testid={`mut-row-${r.id}`}>
                  <td>
                    <button
                      type="button"
                      className={btnCls}
                      data-testid={`mut-select-${r.id}`}
                      onClick={() => {
                        setSelectedMutant(r.id);
                      }}
                    >
                      {r.id}
                    </button>
                  </td>
                  <td>{r.operator}</td>
                  <td>
                    {r.file}:{String(r.line)}
                  </td>
                  <td>{r.status}</td>
                  <td>{r.description}</td>
                  <td>
                    {r.classification !== undefined
                      ? `${r.classification.kind}: ${r.classification.reason}`
                      : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {selected !== undefined && (
            <div data-testid="mut-diff" className="space-y-2">
              <p className="font-semibold">
                {t(lang, 'verify.mutation.diff')} — {selected.id} ({selected.file}:
                {String(selected.line)})
              </p>
              <pre data-testid="mut-diff-original">- {selected.original}</pre>
              <pre data-testid="mut-diff-replacement">+ {selected.replacement}</pre>
              {selected.reason !== undefined && <p>{selected.reason}</p>}
              {selected.status === 'alive' && (
                <div className="space-y-2">
                  <p className="font-semibold">
                    {t(lang, 'verify.mutation.classify')}
                  </p>
                  <label>
                    {t(lang, 'verify.mutation.classifyKind')}{' '}
                    <select
                      data-testid="mut-classify-kind"
                      className={inputCls}
                      value={classifyKind}
                      onChange={(e) => {
                        setClassifyKind(e.target.value);
                      }}
                    >
                      {CLASSIFY_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {kind === 'equivalent'
                            ? t(lang, 'verify.mutation.kindEquivalent')
                            : kind === 'missing-test'
                              ? t(lang, 'verify.mutation.kindMissingTest')
                              : kind === 'missing-binding'
                                ? t(lang, 'verify.mutation.kindMissingBinding')
                                : t(lang, 'verify.mutation.kindAcceptedRisk')}
                        </option>
                      ))}
                    </select>
                  </label>{' '}
                  <label>
                    {t(lang, 'verify.mutation.classifyReason')}{' '}
                    <input
                      data-testid="mut-classify-reason"
                      className={inputCls}
                      value={classifyReason}
                      onChange={(e) => {
                        setClassifyReason(e.target.value);
                      }}
                    />
                  </label>{' '}
                  <button
                    type="button"
                    data-testid="mut-classify-save"
                    className={btnCls}
                    disabled={!canEdit || busy || classifyReason.trim().length < 3}
                    onClick={() => {
                      void doClassify();
                    }}
                  >
                    {t(lang, 'verify.mutation.classifySave')}
                  </button>
                </div>
              )}
            </div>
          )}
        </fieldset>
      )}
    </section>
  );
}
