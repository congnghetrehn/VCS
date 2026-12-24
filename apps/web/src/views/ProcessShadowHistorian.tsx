// Panel shadow read-only + historian CSV — @vcs/web (P6.5.3 Q2/Q3=A,
// docs/plans/P6.5.3.md mục 3.2–3.3): shadow poll DTO chỉ-đọc
// (probe/output/link gợi ý/trend/alarm gợi ý, nhãn không ghi ngược/
// không FAT/PRC-W001), historian dán/tải CSV + mapping cột→input/
// probe kèm đơn vị + RMSE/biểu đồ chồng + tải báo cáo HTML/JSON/CSV
// + duyệt tay engineer ghi audit. UI chỉ qua API (Electron
// guardrail); server ép quyền + kiểm strict PRC-E011/E013/W004.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  HistorianCompareResultDto,
  HistorianMappingDto,
  HistorianReviewDto,
  ProcessGraphDto,
  ProcessShadowDto,
} from '@vcs/schemas';
import {
  compareHistorian,
  fetchProcessShadow,
  reviewHistorian,
} from '../api/process.js';
import { t, type Lang } from '../i18n/index.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import { formatProcessNumber } from './process-core.js';
import {
  buildHistorianMapping,
  historianInputDrafts,
  historianReviewSummary,
  historianTargetOptions,
  overlayChart,
  parseCsvHeaders,
  suggestColumn,
  suggestTimeColumn,
  trendChart,
  trendKeys,
  type HistorianInputDraft,
  type HistorianProbeDraft,
} from './process-shadow-historian-core.js';

export interface ProcessShadowHistorianProps {
  lang: Lang;
  graph: ProcessGraphDto;
  role: string | null;
}

const MAX_CSV_BYTES = 8 * 1024 * 1024;
const MAX_TREND_CHARTS = 12;

function downloadText(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ShadowPanel(props: { lang: Lang }) {
  const { lang } = props;
  const [shadow, setShadow] = useState<ProcessShadowDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const reload = useCallback(async (): Promise<void> => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      setShadow(await fetchProcessShadow());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void reload();
    const timer = setInterval(() => {
      void reload();
    }, 2000);
    return () => {
      clearInterval(timer);
    };
  }, [reload]);

  const stateLabel =
    shadow === null
      ? t(lang, 'process.shadow.loading')
      : t(lang, `process.shadow.state.${shadow.state}`);
  const keys = shadow === null ? [] : trendKeys(shadow.trend);
  const charts =
    shadow === null
      ? []
      : keys
          .slice(0, MAX_TREND_CHARTS)
          .map((key) => trendChart(shadow.trend, key))
          .filter((chart) => chart !== undefined);

  return (
    <article
      className="mt-6 rounded border border-line bg-surface p-4"
      data-testid="process-shadow"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold">{t(lang, 'process.shadow.title')}</h2>
        <button
          type="button"
          className={buttonClassName()}
          data-testid="process-shadow-refresh"
          onClick={() => {
            void reload();
          }}
        >
          {t(lang, 'process.shadow.refresh')}
        </button>
      </div>
      <div className="mt-3">
        <Alert level="warning" lang={lang}>
          {t(lang, 'process.shadow.hint')}
        </Alert>
      </div>
      {error !== null && (
        <div className="mt-3" data-testid="process-shadow-error">
          <Alert level="error" lang={lang}>
            {error}
          </Alert>
        </div>
      )}
      <p className="mt-3 text-sm" data-testid="process-shadow-state">
        <strong>{stateLabel}</strong>
        {shadow !== null && (
          <>
            {' '}
            · {t(lang, 'process.stepMs')}={shadow.stepMs} ·{' '}
            {t(lang, 'process.shadow.lastStep')}=
            {shadow.lastStepSimMs !== undefined ? shadow.lastStepSimMs : '—'} ·{' '}
            {t(lang, 'process.shadow.droppedSteps')}={shadow.droppedSteps}
            {shadow.graphEtag !== undefined && (
              <>
                {' '}
                · {t(lang, 'process.etag')}={shadow.graphEtag.slice(0, 12)}…
              </>
            )}
          </>
        )}
      </p>

      {shadow !== null && (
        <>
          <div className="mt-3 grid gap-4 lg:grid-cols-3">
            <div data-testid="process-shadow-probe">
              <h3 className="text-sm font-bold">{t(lang, 'process.shadow.probe')}</h3>
              <ul className="mt-1 text-sm">
                {Object.entries(shadow.probe).map(([name, value]) => (
                  <li key={name}>
                    {name} = {formatProcessNumber(value)}
                  </li>
                ))}
                {Object.keys(shadow.probe).length === 0 && (
                  <li>{t(lang, 'process.none')}</li>
                )}
              </ul>
              <h3 className="mt-3 text-sm font-bold">{t(lang, 'process.outputs')}</h3>
              <ul className="mt-1 text-sm">
                {Object.entries(shadow.outputs).map(([name, value]) => (
                  <li key={name}>
                    {name} = {formatProcessNumber(value)}
                  </li>
                ))}
                {Object.keys(shadow.outputs).length === 0 && (
                  <li>{t(lang, 'process.none')}</li>
                )}
              </ul>
            </div>
            <div data-testid="process-shadow-links">
              <h3 className="text-sm font-bold">
                {t(lang, 'process.shadow.linkSuggestions')}
              </h3>
              <ul className="mt-1 text-sm">
                {shadow.linkSuggestions.map((link) => (
                  <li key={`${link.from}-${link.to}`}>
                    {link.from} → {link.to} = {formatProcessNumber(link.value)}
                  </li>
                ))}
                {shadow.linkSuggestions.length === 0 && (
                  <li>{t(lang, 'process.none')}</li>
                )}
              </ul>
            </div>
            <div data-testid="process-shadow-alarms">
              <h3 className="text-sm font-bold">{t(lang, 'process.shadow.alarms')}</h3>
              <ul className="mt-1 text-sm">
                {shadow.alarms.map((alarm) => (
                  <li key={alarm.id}>
                    <strong>{alarm.id}</strong> [{alarm.severity}] {alarm.target}{' '}
                    {alarm.op} {formatProcessNumber(alarm.threshold)} —{' '}
                    {alarm.active
                      ? t(lang, 'process.shadow.alarmActive')
                      : t(lang, 'process.shadow.alarmInactive')}
                    {alarm.value !== undefined && (
                      <>
                        {' '}
                        · {t(lang, 'process.shadow.value')}=
                        {formatProcessNumber(alarm.value)}
                      </>
                    )}
                    {alarm.sinceMs !== undefined && (
                      <>
                        {' '}
                        · {t(lang, 'process.shadow.since')}={alarm.sinceMs}
                      </>
                    )}
                    {alarm.message !== undefined && <> · {alarm.message}</>}
                  </li>
                ))}
                {shadow.alarms.length === 0 && <li>{t(lang, 'process.none')}</li>}
              </ul>
            </div>
          </div>

          <div className="mt-4" data-testid="process-shadow-trend">
            <h3 className="text-sm font-bold">{t(lang, 'process.shadow.trend')}</h3>
            {charts.length === 0 ? (
              <p className="mt-1 text-sm text-muted">
                {t(lang, 'process.shadow.noTrend')}
              </p>
            ) : (
              <div className="mt-2 grid gap-3 lg:grid-cols-2">
                {charts.map((chart) => (
                  <figure
                    key={chart.key}
                    className="rounded border border-line p-2"
                    data-testid={`process-shadow-trend-${chart.key}`}
                  >
                    <figcaption className="text-sm">
                      <strong>{chart.key}</strong> · {t(lang, 'process.lastValue')}=
                      {formatProcessNumber(chart.last)} · min=
                      {formatProcessNumber(chart.min)} · max=
                      {formatProcessNumber(chart.max)}
                    </figcaption>
                    <svg
                      viewBox="0 0 640 120"
                      className="mt-1 h-24 w-full text-muted"
                      role="img"
                      aria-label={`${chart.key}: ${t(lang, 'process.lastValue')} ${formatProcessNumber(chart.last)}`}
                      preserveAspectRatio="none"
                    >
                      <polyline
                        points={chart.points}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                    </svg>
                  </figure>
                ))}
              </div>
            )}
            {keys.length > MAX_TREND_CHARTS && (
              <p className="mt-1 text-sm text-muted">
                +{keys.length - MAX_TREND_CHARTS}
              </p>
            )}
          </div>

          {shadow.diagnostics.length > 0 && (
            <div className="mt-4" data-testid="process-shadow-diagnostics">
              <h3 className="text-sm font-bold">{t(lang, 'process.diagnostics')}</h3>
              <ul className="mt-1 text-sm">
                {shadow.diagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </article>
  );
}

function HistorianPanel(props: ProcessShadowHistorianProps) {
  const { lang, graph, role } = props;
  const targetOptions = useMemo(() => historianTargetOptions(graph), [graph]);
  const firstTarget = targetOptions[0];
  const [csv, setCsv] = useState('');
  const [timeColumn, setTimeColumn] = useState('');
  const [timeUnit, setTimeUnit] =
    useState<HistorianMappingDto['timeUnit']>('s');
  const [inputs, setInputs] = useState<HistorianInputDraft[]>(() =>
    historianInputDrafts(graph),
  );
  const [probes, setProbes] = useState<HistorianProbeDraft[]>(() => [
    {
      column: '',
      target: firstTarget?.target ?? '',
      unit: firstTarget?.unit ?? '',
    },
  ]);
  const [result, setResult] = useState<HistorianCompareResultDto | null>(null);
  const [review, setReview] = useState<HistorianReviewDto | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);

  const headers = useMemo(() => parseCsvHeaders(csv), [csv]);
  const headersKey = headers.join('\u0000');

  // Đồ thị lưu lại (etag mới) -> đích mapping dựng lại, kết quả cũ bỏ
  // để không duyệt tay nhầm hash/chỉ số của đồ thị trước.
  useEffect(() => {
    setInputs(historianInputDrafts(graph, headers));
    const first = historianTargetOptions(graph)[0];
    setProbes([
      {
        column:
          first === undefined ? '' : suggestColumn(headers, first.target),
        target: first?.target ?? '',
        unit: first?.unit ?? '',
      },
    ]);
    setResult(null);
    setReview(null);
    // Chỉ theo etag file; headers dùng tại thời điểm đồ thị đổi.
  }, [graph.etag]);

  // Header CSV đổi -> gợi ý cột thời gian + điền cột còn trống theo
  // tên đích; không ghi đè lựa chọn người dùng đã chọn.
  useEffect(() => {
    if (headers.length === 0) return;
    const suggestedTime = suggestTimeColumn(headers);
    setTimeColumn((prev) => (headers.includes(prev) ? prev : suggestedTime));
    const suggest = (target: string): string => {
      const column = suggestColumn(headers, target);
      return column === suggestedTime ? '' : column;
    };
    setInputs((prev) =>
      prev.map((row) =>
        row.column === '' ? { ...row, column: suggest(row.name) } : row,
      ),
    );
    setProbes((prev) =>
      prev.map((row) =>
        row.column === '' ? { ...row, column: suggest(row.target) } : row,
      ),
    );
    // headersKey là dấu vân tay của headers.
  }, [headersKey]);

  const columnOptions = (
    <>
      <option value="">—</option>
      {headers.map((header, i) => (
        <option key={`${String(i)}-${header}`} value={header}>
          {header}
        </option>
      ))}
    </>
  );

  const loadFile = async (file: File): Promise<void> => {
    setError(null);
    if (file.size > MAX_CSV_BYTES) {
      setError(
        `${t(lang, 'process.historian.invalidMapping')} (${String(file.size)} > ${String(MAX_CSV_BYTES)} byte)`,
      );
      return;
    }
    try {
      setCsv(await file.text());
      setResult(null);
      setReview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const submitCompare = async (): Promise<void> => {
    const built = buildHistorianMapping({
      csv,
      headers,
      timeColumn,
      timeUnit,
      inputs,
      probes,
    });
    if (built.mapping === undefined) {
      setError(
        `${t(lang, 'process.historian.invalidMapping')} [${built.errors.join(', ')}]`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(await compareHistorian(csv, built.mapping));
      setReview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async (): Promise<void> => {
    if (result === null || note.trim() === '') return;
    setReviewBusy(true);
    setError(null);
    try {
      setReview(
        await reviewHistorian({
          csvSha256: result.csvSha256,
          note: note.trim(),
          summary: historianReviewSummary(result),
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReviewBusy(false);
    }
  };

  return (
    <article
      className="mt-6 rounded border border-line bg-surface p-4"
      data-testid="process-historian"
    >
      <h2 className="font-bold">{t(lang, 'process.historian.title')}</h2>
      <p className="mt-1 text-sm text-muted">{t(lang, 'process.historian.hint')}</p>
      {error !== null && (
        <div className="mt-3" data-testid="process-historian-error">
          <Alert level="error" lang={lang}>
            {error}
          </Alert>
        </div>
      )}

      <label className="mt-3 block text-sm">
        {t(lang, 'process.historian.csv')}
        <textarea
          className={`${inputClassName} mt-1 w-full font-mono`}
          data-testid="process-historian-csv"
          rows={8}
          value={csv}
          placeholder={'time,feed,pressure\n0,21,12.5\n1,21,13.1'}
          onChange={(e) => {
            setCsv(e.target.value);
            setResult(null);
            setReview(null);
          }}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <label>
          {t(lang, 'process.historian.file')}
          <input
            className="ml-2"
            data-testid="process-historian-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file !== undefined) void loadFile(file);
            }}
          />
        </label>
        <label>
          {t(lang, 'process.historian.timeColumn')}
          <select
            className={`${inputClassName} ml-2`}
            data-testid="process-historian-time-column"
            value={timeColumn}
            onChange={(e) => {
              setTimeColumn(e.target.value);
            }}
          >
            {columnOptions}
          </select>
        </label>
        <label>
          {t(lang, 'process.historian.timeUnit')}
          <select
            className={`${inputClassName} ml-2`}
            data-testid="process-historian-time-unit"
            value={timeUnit}
            onChange={(e) => {
              setTimeUnit(e.target.value as HistorianMappingDto['timeUnit']);
            }}
          >
            <option value="s">s</option>
            <option value="ms">ms</option>
            <option value="iso">ISO 8601</option>
          </select>
        </label>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-bold">{t(lang, 'process.historian.inputs')}</h3>
          {inputs.length === 0 ? (
            <p className="mt-1 text-sm text-muted">{t(lang, 'process.none')}</p>
          ) : (
            <table className="mt-1 w-full text-left text-sm">
              <thead>
                <tr>
                  <th scope="col" className="p-1">
                    {t(lang, 'process.historian.input')}
                  </th>
                  <th scope="col" className="p-1">
                    {t(lang, 'process.historian.column')}
                  </th>
                  <th scope="col" className="p-1">
                    {t(lang, 'process.historian.unit')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {inputs.map((row, i) => (
                  <tr key={row.name} className="border-t border-line">
                    <td className="p-1">
                      {row.name}
                      {row.required
                        ? ` (${t(lang, 'process.historian.required')})`
                        : ''}
                    </td>
                    <td className="p-1">
                      <select
                        className={inputClassName}
                        aria-label={`${t(lang, 'process.historian.column')} ${row.name}`}
                        data-testid={`process-historian-input-column-${row.name}`}
                        value={row.column}
                        onChange={(e) => {
                          setInputs((prev) =>
                            prev.map((r, j) =>
                              j === i ? { ...r, column: e.target.value } : r,
                            ),
                          );
                        }}
                      >
                        {columnOptions}
                      </select>
                    </td>
                    <td className="p-1">
                      <input
                        className={`${inputClassName} w-24`}
                        aria-label={`${t(lang, 'process.historian.unit')} ${row.name}`}
                        data-testid={`process-historian-input-unit-${row.name}`}
                        value={row.unit}
                        onChange={(e) => {
                          setInputs((prev) =>
                            prev.map((r, j) =>
                              j === i ? { ...r, unit: e.target.value } : r,
                            ),
                          );
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div>
          <h3 className="text-sm font-bold">{t(lang, 'process.historian.probes')}</h3>
          <table className="mt-1 w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="p-1">
                  {t(lang, 'process.historian.column')}
                </th>
                <th scope="col" className="p-1">
                  {t(lang, 'process.historian.target')}
                </th>
                <th scope="col" className="p-1">
                  {t(lang, 'process.historian.unit')}
                </th>
                <th scope="col" className="p-1">
                  {t(lang, 'process.studio.remove')}
                </th>
              </tr>
            </thead>
            <tbody>
              {probes.map((row, i) => (
                <tr key={String(i)} className="border-t border-line">
                  <td className="p-1">
                    <select
                      className={inputClassName}
                      aria-label={`${t(lang, 'process.historian.column')} ${String(i + 1)}`}
                      data-testid={`process-historian-probe-column-${String(i)}`}
                      value={row.column}
                      onChange={(e) => {
                        setProbes((prev) =>
                          prev.map((r, j) =>
                            j === i ? { ...r, column: e.target.value } : r,
                          ),
                        );
                      }}
                    >
                      {columnOptions}
                    </select>
                  </td>
                  <td className="p-1">
                    <select
                      className={inputClassName}
                      aria-label={`${t(lang, 'process.historian.target')} ${String(i + 1)}`}
                      data-testid={`process-historian-probe-target-${String(i)}`}
                      value={row.target}
                      onChange={(e) => {
                        const option = targetOptions.find(
                          (o) => o.target === e.target.value,
                        );
                        setProbes((prev) =>
                          prev.map((r, j) =>
                            j === i
                              ? {
                                  ...r,
                                  target: e.target.value,
                                  unit: option?.unit ?? '',
                                  column:
                                    r.column === ''
                                      ? suggestColumn(headers, e.target.value)
                                      : r.column,
                                }
                              : r,
                          ),
                        );
                      }}
                    >
                      <option value="">—</option>
                      {targetOptions.map((option) => (
                        <option key={option.target} value={option.target}>
                          {option.target}
                          {option.unit !== undefined ? ` (${option.unit})` : ''}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-1">
                    <input
                      className={`${inputClassName} w-24`}
                      aria-label={`${t(lang, 'process.historian.unit')} ${String(i + 1)}`}
                      data-testid={`process-historian-probe-unit-${String(i)}`}
                      value={row.unit}
                      onChange={(e) => {
                        setProbes((prev) =>
                          prev.map((r, j) =>
                            j === i ? { ...r, unit: e.target.value } : r,
                          ),
                        );
                      }}
                    />
                  </td>
                  <td className="p-1">
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid={`process-historian-probe-remove-${String(i)}`}
                      onClick={() => {
                        setProbes((prev) => prev.filter((_, j) => j !== i));
                      }}
                    >
                      {t(lang, 'process.studio.remove')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className={`${buttonClassName()} mt-2`}
            data-testid="process-historian-probe-add"
            onClick={() => {
              const used = new Set(probes.map((p) => p.target));
              const option =
                targetOptions.find((o) => !used.has(o.target)) ?? firstTarget;
              setProbes((prev) => [
                ...prev,
                {
                  column:
                    option === undefined
                      ? ''
                      : suggestColumn(headers, option.target),
                  target: option?.target ?? '',
                  unit: option?.unit ?? '',
                },
              ]);
            }}
          >
            {t(lang, 'process.historian.addProbe')}
          </button>
        </div>
      </div>

      <button
        type="button"
        className={`${buttonClassName()} mt-4`}
        data-testid="process-historian-compare"
        disabled={busy || !graph.exists}
        onClick={() => {
          void submitCompare();
        }}
      >
        {busy
          ? t(lang, 'process.historian.comparing')
          : t(lang, 'process.historian.compare')}
      </button>

      {result !== null && (
        <div className="mt-4" data-testid="process-historian-result">
          <h3 className="font-bold">{t(lang, 'process.historian.result')}</h3>
          <p className="mt-1 text-sm text-muted">
            {result.rows} {t(lang, 'process.historian.rows')} ·{' '}
            {t(lang, 'process.historian.duration')}={result.durationMs} ·{' '}
            {t(lang, 'process.stepMs')}={result.stepMs} · {t(lang, 'process.seed')}=
            {result.seed} · {t(lang, 'process.historian.hash')}=
            <span title={result.csvSha256}>{result.csvSha256.slice(0, 16)}…</span>{' '}
            · modelApproved=false
          </p>
          <div className="mt-2 overflow-x-auto">
            <table
              className="w-full text-left text-sm"
              data-testid="process-historian-metrics"
            >
              <thead>
                <tr>
                  <th scope="col" className="p-2">
                    {t(lang, 'process.historian.target')}
                  </th>
                  <th scope="col" className="p-2">
                    {t(lang, 'process.historian.column')}
                  </th>
                  <th scope="col" className="p-2">
                    {t(lang, 'process.historian.unit')}
                  </th>
                  <th scope="col" className="p-2">n</th>
                  <th scope="col" className="p-2">RMSE</th>
                  <th scope="col" className="p-2">MAE</th>
                  <th scope="col" className="p-2">max</th>
                  <th scope="col" className="p-2">
                    {t(lang, 'process.historian.maxAt')}
                  </th>
                  <th scope="col" className="p-2">
                    {t(lang, 'process.historian.bias')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.probes.map((probe) => (
                  <tr
                    key={probe.target}
                    className="border-t border-line"
                    data-testid={`process-historian-metric-${probe.target}`}
                  >
                    <td className="p-2">
                      <strong>{probe.target}</strong>
                    </td>
                    <td className="p-2">{probe.column}</td>
                    <td className="p-2">{probe.unit}</td>
                    <td className="p-2">{probe.n}</td>
                    <td className="p-2">{formatProcessNumber(probe.rmse)}</td>
                    <td className="p-2">{formatProcessNumber(probe.mae)}</td>
                    <td className="p-2">
                      {formatProcessNumber(probe.maxAbsError)}
                    </td>
                    <td className="p-2">{probe.maxAtMs}</td>
                    <td className="p-2">{formatProcessNumber(probe.bias)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="mt-4 text-sm font-bold">
            {t(lang, 'process.historian.chart')} · {t(lang, 'process.historian.csvSeries')}{' '}
            - - · {t(lang, 'process.historian.modelSeries')} —
          </h3>
          <div className="mt-2 grid gap-3 lg:grid-cols-2">
            {result.probes.map((probe) => {
              const chart = overlayChart(probe.samples);
              if (chart === undefined) return null;
              return (
                <figure
                  key={probe.target}
                  className="rounded border border-line p-2"
                  data-testid={`process-historian-chart-${probe.target}`}
                >
                  <figcaption className="text-sm">
                    <strong>{probe.target}</strong> ({probe.unit}) · RMSE=
                    {formatProcessNumber(probe.rmse)} · min=
                    {formatProcessNumber(chart.min)} · max=
                    {formatProcessNumber(chart.max)}
                  </figcaption>
                  <svg
                    viewBox="0 0 640 160"
                    className="mt-1 h-32 w-full text-muted"
                    role="img"
                    aria-label={`${probe.target}: RMSE ${formatProcessNumber(probe.rmse)}`}
                    preserveAspectRatio="none"
                  >
                    <polyline
                      points={chart.csvPoints}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                      opacity="0.65"
                    />
                    <polyline
                      points={chart.modelPoints}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                  </svg>
                </figure>
              );
            })}
          </div>

          {result.diagnostics.length > 0 && (
            <div className="mt-3" data-testid="process-historian-diagnostics">
              <h3 className="text-sm font-bold">{t(lang, 'process.diagnostics')}</h3>
              <ul className="mt-1 text-sm">
                {result.diagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClassName()}
              data-testid="process-historian-download-html"
              onClick={() => {
                downloadText(
                  'historian-compare.html',
                  result.reportHtml,
                  'text/html;charset=utf-8',
                );
              }}
            >
              {t(lang, 'process.historian.downloadHtml')}
            </button>
            <button
              type="button"
              className={buttonClassName()}
              data-testid="process-historian-download-json"
              onClick={() => {
                downloadText(
                  'historian-compare.json',
                  JSON.stringify(
                    {
                      csvSha256: result.csvSha256,
                      rows: result.rows,
                      durationMs: result.durationMs,
                      stepMs: result.stepMs,
                      seed: result.seed,
                      probes: result.probes,
                      diagnostics: result.diagnostics,
                      modelApproved: result.modelApproved,
                    },
                    null,
                    2,
                  ),
                  'application/json;charset=utf-8',
                );
              }}
            >
              {t(lang, 'process.historian.downloadJson')}
            </button>
            <button
              type="button"
              className={buttonClassName()}
              data-testid="process-historian-download-csv"
              onClick={() => {
                downloadText(
                  'historian-compare.csv',
                  result.reportCsv,
                  'text/csv;charset=utf-8',
                );
              }}
            >
              {t(lang, 'process.historian.downloadCsv')}
            </button>
          </div>

          <div className="mt-4" data-testid="process-historian-review">
            <h3 className="text-sm font-bold">
              {t(lang, 'process.historian.reviewTitle')}
            </h3>
            <p className="mt-1 text-sm text-muted">
              {t(lang, 'process.historian.reviewHint')}
            </p>
            {role === 'engineer' ? (
              <>
                <label className="mt-2 block text-sm">
                  {t(lang, 'process.historian.note')}
                  <textarea
                    className={`${inputClassName} mt-1 w-full`}
                    data-testid="process-historian-review-note"
                    rows={3}
                    maxLength={2000}
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                    }}
                  />
                </label>
                <button
                  type="button"
                  className={`${buttonClassName()} mt-2`}
                  data-testid="process-historian-review-submit"
                  disabled={reviewBusy || note.trim() === ''}
                  onClick={() => {
                    void submitReview();
                  }}
                >
                  {reviewBusy
                    ? t(lang, 'process.historian.reviewing')
                    : t(lang, 'process.historian.reviewSubmit')}
                </button>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">
                {t(lang, 'process.historian.reviewReadOnly')}
              </p>
            )}
            {review !== null && (
              <div className="mt-3" data-testid="process-historian-review-result">
                <Alert level="success" lang={lang}>
                  {t(lang, 'process.historian.reviewed')}: {review.reviewedBy} ·{' '}
                  {t(lang, 'process.historian.hash')}=
                  {review.csvSha256.slice(0, 16)}… · modelApproved=false
                </Alert>
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

export default function ProcessShadowHistorian(
  props: ProcessShadowHistorianProps,
) {
  return (
    <>
      <ShadowPanel lang={props.lang} />
      <HistorianPanel {...props} />
    </>
  );
}
