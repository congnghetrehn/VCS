// Màn V9 `/p/:p/verify/equivalence` — @vcs/web (M6 §9.7,
// P6.3.11 Q1–Q3=A): định nghĩa chọn/tạo/validate, reference/
// candidate/đầu vào, chạy job lane sim + tiến độ + nhãn tất định,
// điểm/verdict/lệch đầu, bảng tag phân loại, biểu đồ đồng bộ uPlot
// reference vs candidate + vùng dung sai + dấu lệch đầu, chấp nhận
// khác biệt có lý do, lịch sử run + báo cáo/gói. Engineer chạy/
// lưu/chấp nhận; witness/instructor xem; trainee không vào module
// (server ép lại). Bốn trạng thái trống/tải/lỗi/dữ liệu.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  acceptEquivalenceDifference,
  buildEquivalencePackage,
  fetchEquivalenceDefinitions,
  fetchEquivalenceJob,
  fetchEquivalenceRun,
  fetchEquivalenceRuns,
  fetchEquivalenceSeries,
  runEquivalence,
  validateEquivalence,
  type EquivalenceDefinitionsDto,
  type EquivalenceRunDetailDto,
  type EquivalenceRunDto,
  type EquivalenceSeriesDto,
  type EquivalenceValidateDto,
} from '../api/equivalence.js';
import { buildReport, downloadReportArtifact, verifyFatPackageFile } from '../api/reports.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { TraceChart } from '../run/TraceChart.js';
import type { TraceSignal } from '../run/trace-data.js';
import { useShellStore } from '../shell/shell-store.js';
import { CHART_MARKERS, chartColor, currentUiTheme } from '../ui/tokens.js';
import { fatBtnCls as btnCls, fatInputCls as inputCls } from './fat-shared.js';

function splitList(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

function yamlQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export default function VerifyEquivalenceView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const [defs, setDefs] = useState<EquivalenceDefinitionsDto | null>(null);
  const [runs, setRuns] = useState<EquivalenceRunDto[]>([]);
  const [detail, setDetail] = useState<EquivalenceRunDetailDto | null>(null);
  const [series, setSeries] = useState<EquivalenceSeriesDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const pollRef = useRef<number | null>(null);

  const [definitionId, setDefinitionId] = useState('');
  const [formId, setFormId] = useState('EQ-01');
  const [formTitle, setFormTitle] = useState('');
  const [refKind, setRefKind] = useState<'recording-trace' | 'controller'>('recording-trace');
  const [refRecording, setRefRecording] = useState('');
  const [refController, setRefController] = useState('');
  const [candidate, setCandidate] = useState('');
  const [mode, setMode] = useState<'openLoop' | 'closedLoop'>('openLoop');
  const [sourceKind, setSourceKind] = useState<'recording' | 'testSet'>('recording');
  const [sourceRecording, setSourceRecording] = useState('');
  const [sourceTestSet, setSourceTestSet] = useState('');
  const [tagsText, setTagsText] = useState('*_RUN_CMD, FAULT_*');
  const [ignoreText, setIgnoreText] = useState('');
  const [tagMapText, setTagMapText] = useState('');
  const [absTol, setAbsTol] = useState('0');
  const [relTol, setRelTol] = useState('0');
  const [timeTol, setTimeTol] = useState('0');
  const [warmup, setWarmup] = useState('0');
  const [minScore, setMinScore] = useState('100');
  const [validated, setValidated] = useState<EquivalenceValidateDto | null>(null);
  const [acceptReason, setAcceptReason] = useState<Record<string, string>>({});
  const [selectedTag, setSelectedTag] = useState('');

  const reload = useCallback(async () => {
    try {
      const [d, r] = await Promise.all([fetchEquivalenceDefinitions(), fetchEquivalenceRuns()]);
      setDefs(d);
      setRuns(r.items);
      setError(null);
      setDefinitionId((prev) =>
        prev !== '' && d.items.some((i) => i.id === prev) ? prev : (d.items[0]?.id ?? ''),
      );
      setCandidate((prev) => (prev !== '' ? prev : (d.controllers[0]?.id ?? '')));
      setRefController((prev) => (prev !== '' ? prev : (d.controllers[1]?.id ?? '')));
      setRefRecording((prev) => (prev !== '' ? prev : (d.recordings[0]?.id ?? '')));
      setSourceRecording((prev) => (prev !== '' ? prev : (d.recordings[0]?.id ?? '')));
      setSourceTestSet((prev) => (prev !== '' ? prev : (d.testSets[0] ?? '')));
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
    const fresh = await fetchEquivalenceRun(runId);
    setDetail(fresh);
    const firstDiff = fresh.result?.tags.find((x) => x.classification === 'value-diff');
    const tag = firstDiff?.tag ?? fresh.result?.tags[0]?.tag ?? '';
    setSelectedTag(tag);
    setSeries(tag === '' ? null : await fetchEquivalenceSeries(runId, tag));
    return fresh;
  }, []);

  const selectedDef = useMemo(
    () => defs?.items.find((i) => i.id === definitionId),
    [defs, definitionId],
  );

  const buildYaml = useCallback((): string => {
    const tagMap = splitList(tagMapText)
      .map((pair) => pair.split('=').map((s) => s.trim()))
      .filter((pair) => pair.length === 2 && pair[0] !== '' && pair[1] !== '')
      .map((pair) => `${pair[0] as string}: ${pair[1] as string}`)
      .join(', ');
    const lines = [
      'schemaVersion: 1',
      `id: ${formId.trim()}`,
      ...(formTitle.trim() !== '' ? [`title: ${yamlQuote(formTitle.trim())}`] : []),
      refKind === 'recording-trace'
        ? `reference: { kind: recording-trace, recording: ${refRecording} }`
        : `reference: { kind: controller, controller: ${refController} }`,
      `candidate: { kind: controller, controller: ${candidate} }`,
      'inputs:',
      `  mode: ${mode}`,
      sourceKind === 'recording'
        ? `  source: { recording: ${sourceRecording} }`
        : `  source: { testSet: ${sourceTestSet} }`,
      'compare:',
      `  tags: [${splitList(tagsText).map(yamlQuote).join(', ')}]`,
      ...(ignoreText.trim() !== ''
        ? [`  ignore: [${splitList(ignoreText).map(yamlQuote).join(', ')}]`]
        : []),
      `  analogTolerance: { abs: ${absTol || '0'}, rel: ${relTol || '0'} }`,
      `  timeToleranceMs: ${timeTol || '0'}`,
      `  warmupMs: ${warmup || '0'}`,
      ...(tagMap !== '' ? [`  tagMap: { ${tagMap} }`] : []),
      `acceptance: { minScorePercent: ${minScore || '100'} }`,
      '',
    ];
    return lines.join('\n');
  }, [
    formId, formTitle, refKind, refRecording, refController, candidate, mode,
    sourceKind, sourceRecording, sourceTestSet, tagsText, ignoreText, tagMapText,
    absTol, relTol, timeTol, warmup, minScore,
  ]);

  const doValidate = async (save: boolean) => {
    setBusy(true);
    try {
      const result = await validateEquivalence({ yaml: buildYaml(), save });
      setValidated(result);
      setError(null);
      if (save && result.ok) {
        setNotice(t(lang, 'verify.equivalence.saved'));
        await reload();
        setDefinitionId(formId.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const doRun = async () => {
    if (definitionId === '') return;
    setBusy(true);
    setProgress(0);
    try {
      const job = await runEquivalence(definitionId);
      await new Promise<void>((resolve, reject) => {
        pollRef.current = window.setInterval(() => {
          void fetchEquivalenceJob(job.id)
            .then((fresh) => {
              setProgress(fresh.progress);
              if (fresh.state === 'done') {
                if (pollRef.current !== null) window.clearInterval(pollRef.current);
                resolve();
              } else if (fresh.state === 'error' || fresh.state === 'cancelled') {
                if (pollRef.current !== null) window.clearInterval(pollRef.current);
                reject(new Error(fresh.error?.message ?? fresh.state));
              }
            })
            .catch(reject);
        }, 400);
      });
      setNotice(t(lang, 'verify.equivalence.runDone'));
      await reload();
      const freshRuns = await fetchEquivalenceRuns();
      setRuns(freshRuns.items);
      const latest = freshRuns.items[0];
      if (latest !== undefined) await openRun(latest.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const doAccept = async (tag: string) => {
    if (detail === null) return;
    setBusy(true);
    try {
      const fresh = await acceptEquivalenceDifference(detail.id, {
        tag,
        reason: acceptReason[tag] ?? '',
      });
      setDetail(fresh);
      setNotice(`${t(lang, 'verify.equivalence.accepted')}: ${tag}`);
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
        kind: 'equivalence',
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
      const draft = detail.effectiveVerdict !== 'pass';
      const built = await buildEquivalencePackage(detail.id, { draft, language: lang });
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

  const chartSignals = useMemo<TraceSignal[]>(() => {
    if (series === null) return [];
    const stepped = series.kind === 'bool';
    const toPoints = (points: Array<{ tMs: number; value: boolean | number }>) =>
      points.map((p) => ({
        t: p.tMs,
        v: typeof p.value === 'boolean' ? (p.value ? 1 : 0) : p.value,
      }));
    const signals: TraceSignal[] = [
      {
        id: 'reference',
        label: `reference ${series.tag}`,
        color: chartColor(0),
        stepped,
        points: toPoints(series.reference),
      },
      {
        id: 'candidate',
        label: `candidate ${series.tag}`,
        color: chartColor(4),
        stepped,
        points: toPoints(series.candidate),
      },
    ];
    if (series.toleranceBand.length > 0) {
      signals.push(
        {
          id: 'band-low',
          label: 'tolerance low',
          color: CHART_MARKERS[currentUiTheme()].band,
          stepped: false,
          points: series.toleranceBand.map((p) => ({ t: p.tMs, v: p.low })),
        },
        {
          id: 'band-high',
          label: 'tolerance high',
          color: CHART_MARKERS[currentUiTheme()].band,
          stepped: false,
          points: series.toleranceBand.map((p) => ({ t: p.tMs, v: p.high })),
        },
      );
    }
    return signals;
  }, [series]);

  const chartRange = useMemo(() => {
    const all = chartSignals.flatMap((s) => s.points.map((p) => p.t));
    const max = all.length === 0 ? 1000 : Math.max(...all);
    return { from: 0, to: Math.max(max, 100) };
  }, [chartSignals]);

  if (defs === null && error === null) {
    return <p data-testid="eq-loading">{t(lang, 'verify.equivalence.loading')}</p>;
  }
  if (defs === null) {
    return (
      <div data-testid="eq-error">
        <p>{t(lang, 'verify.equivalence.error')}: {error}</p>
        <button type="button" className={btnCls} onClick={() => void reload()}>
          {t(lang, 'verify.equivalence.retry')}
        </button>
      </div>
    );
  }

  const result = detail?.result;
  return (
    <section data-testid="eq-view" className="space-y-4">
      <header>
        <h1>{t(lang, 'verify.equivalence.title')}</h1>
        <p>{t(lang, 'verify.equivalence.subtitle')}</p>
        {!canEdit && <p data-testid="eq-readonly">{t(lang, 'verify.equivalence.readOnly')}</p>}
        {error !== null && <p role="alert" data-testid="eq-error">{error}</p>}
        {notice !== null && <p data-testid="eq-notice">{notice}</p>}
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <fieldset className="space-y-2">
          <legend>{t(lang, 'verify.equivalence.definitions')}</legend>
          {defs.items.length === 0 ? (
            <p data-testid="eq-empty">{t(lang, 'verify.equivalence.empty')}</p>
          ) : (
            <>
              <label>
                {t(lang, 'verify.equivalence.id')}
                <select
                  data-testid="eq-definition-select"
                  className={inputCls}
                  value={definitionId}
                  onChange={(e) => { setDefinitionId(e.target.value); }}
                >
                  {defs.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id}{item.title !== undefined ? ` — ${item.title}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              {selectedDef?.definition !== undefined && (
                <p data-testid="eq-definition-summary">
                  {selectedDef.definition.reference.kind === 'recording-trace'
                    ? `reference recording ${selectedDef.definition.reference.recording}`
                    : `reference ${selectedDef.definition.reference.controller}`}
                  {` → candidate ${selectedDef.definition.candidate.controller}`}
                  {` · ${selectedDef.definition.inputs.mode}`}
                  {` · ${'recording' in selectedDef.definition.inputs.source
                    ? `recording ${selectedDef.definition.inputs.source.recording}`
                    : `testSet ${selectedDef.definition.inputs.source.testSet}`}`}
                  {` · tags ${selectedDef.definition.compare.tags.join(', ')}`}
                </p>
              )}
              {(selectedDef?.diagnostics ?? []).map((d) => (
                <p key={`${d.code}-${d.message}`} data-testid="eq-diagnostic">
                  {d.code}: {d.message}
                </p>
              ))}
              <button
                type="button"
                data-testid="eq-run"
                className={btnCls}
                disabled={!canEdit || busy || definitionId === ''}
                onClick={() => void doRun()}
              >
                {busy && progress !== null
                  ? `${t(lang, 'verify.equivalence.running')} ${String(progress)}%`
                  : t(lang, 'verify.equivalence.run')}
              </button>
            </>
          )}
        </fieldset>

        <fieldset className="space-y-2">
          <legend>{t(lang, 'verify.equivalence.create')}</legend>
          <label>{t(lang, 'verify.equivalence.id')}
            <input data-testid="eq-form-id" className={inputCls} value={formId}
              onChange={(e) => { setFormId(e.target.value); }} />
          </label>
          <label>{t(lang, 'verify.equivalence.defTitle')}
            <input className={inputCls} value={formTitle}
              onChange={(e) => { setFormTitle(e.target.value); }} />
          </label>
          <label>{t(lang, 'verify.equivalence.referenceKind')}
            <select data-testid="eq-form-refkind" className={inputCls} value={refKind}
              onChange={(e) => { setRefKind(e.target.value as typeof refKind); }}>
              <option value="recording-trace">{t(lang, 'verify.equivalence.refRecordingTrace')}</option>
              <option value="controller">{t(lang, 'verify.equivalence.refController')}</option>
            </select>
          </label>
          {refKind === 'recording-trace' ? (
            <label>{t(lang, 'verify.equivalence.recording')}
              <select data-testid="eq-form-recording" className={inputCls} value={refRecording}
                onChange={(e) => { setRefRecording(e.target.value); setSourceRecording(e.target.value); }}>
                {defs.recordings.map((r) => (
                  <option key={r.id} value={r.id}>{r.label ?? r.id}</option>
                ))}
              </select>
            </label>
          ) : (
            <label>{t(lang, 'verify.equivalence.refController')}
              <select className={inputCls} value={refController}
                onChange={(e) => { setRefController(e.target.value); }}>
                {defs.controllers.map((c) => (
                  <option key={c.id} value={c.id}>{c.id} ({c.mode})</option>
                ))}
              </select>
            </label>
          )}
          <label>{t(lang, 'verify.equivalence.candidate')}
            <select data-testid="eq-form-candidate" className={inputCls} value={candidate}
              onChange={(e) => { setCandidate(e.target.value); }}>
              {defs.controllers.map((c) => (
                <option key={c.id} value={c.id}>{c.id} ({c.mode})</option>
              ))}
            </select>
          </label>
          <label>{t(lang, 'verify.equivalence.mode')}
            <select data-testid="eq-form-mode" className={inputCls} value={mode}
              onChange={(e) => { setMode(e.target.value as typeof mode); }}>
              <option value="openLoop">{t(lang, 'verify.equivalence.openLoop')}</option>
              <option value="closedLoop">{t(lang, 'verify.equivalence.closedLoop')}</option>
            </select>
          </label>
          <label>{t(lang, 'verify.equivalence.source')}
            <select className={inputCls} value={sourceKind}
              onChange={(e) => { setSourceKind(e.target.value as typeof sourceKind); }}>
              <option value="recording">{t(lang, 'verify.equivalence.sourceRecording')}</option>
              <option value="testSet">{t(lang, 'verify.equivalence.sourceTestSet')}</option>
            </select>
          </label>
          {sourceKind === 'recording' ? (
            <label>{t(lang, 'verify.equivalence.recording')}
              <select className={inputCls} value={sourceRecording}
                onChange={(e) => { setSourceRecording(e.target.value); }}>
                {defs.recordings.map((r) => (
                  <option key={r.id} value={r.id}>{r.label ?? r.id}</option>
                ))}
              </select>
            </label>
          ) : (
            <label>{t(lang, 'verify.equivalence.testSet')}
              <select className={inputCls} value={sourceTestSet}
                onChange={(e) => { setSourceTestSet(e.target.value); }}>
                {defs.testSets.map((id) => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
            </label>
          )}
          <label>{t(lang, 'verify.equivalence.tags')}
            <input data-testid="eq-form-tags" className={inputCls} value={tagsText}
              onChange={(e) => { setTagsText(e.target.value); }} />
          </label>
          <label>{t(lang, 'verify.equivalence.ignore')}
            <input className={inputCls} value={ignoreText}
              onChange={(e) => { setIgnoreText(e.target.value); }} />
          </label>
          <label>{t(lang, 'verify.equivalence.tagMap')}
            <input className={inputCls} value={tagMapText}
              onChange={(e) => { setTagMapText(e.target.value); }} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label>{t(lang, 'verify.equivalence.absTol')}
              <input className={inputCls} value={absTol} onChange={(e) => { setAbsTol(e.target.value); }} />
            </label>
            <label>{t(lang, 'verify.equivalence.relTol')}
              <input className={inputCls} value={relTol} onChange={(e) => { setRelTol(e.target.value); }} />
            </label>
            <label>{t(lang, 'verify.equivalence.timeTol')}
              <input className={inputCls} value={timeTol} onChange={(e) => { setTimeTol(e.target.value); }} />
            </label>
            <label>{t(lang, 'verify.equivalence.warmup')}
              <input className={inputCls} value={warmup} onChange={(e) => { setWarmup(e.target.value); }} />
            </label>
            <label>{t(lang, 'verify.equivalence.minScore')}
              <input data-testid="eq-form-minscore" className={inputCls} value={minScore} onChange={(e) => { setMinScore(e.target.value); }} />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" data-testid="eq-validate" className={btnCls} disabled={busy}
              onClick={() => void doValidate(false)}>
              {t(lang, 'verify.equivalence.validate')}
            </button>
            <button type="button" data-testid="eq-save" className={btnCls}
              disabled={!canEdit || busy} onClick={() => void doValidate(true)}>
              {t(lang, 'verify.equivalence.save')}
            </button>
          </div>
          {validated !== null && (
            <div data-testid="eq-validated">
              <p>
                {validated.ok ? t(lang, 'verify.equivalence.valid') : t(lang, 'verify.equivalence.invalid')}
                {` · ${String(validated.resolvedTags?.length ?? 0)} ${t(lang, 'verify.equivalence.resolvedTags')}`}
              </p>
              {validated.diagnostics.map((d) => (
                <p key={`${d.code}-${d.message}`}>{d.code}: {d.message}</p>
              ))}
            </div>
          )}
        </fieldset>
      </div>

      <fieldset className="space-y-2">
        <legend>{t(lang, 'verify.equivalence.runs')}</legend>
        {runs.length === 0 ? (
          <p data-testid="eq-no-runs">{t(lang, 'verify.equivalence.noRuns')}</p>
        ) : (
          <ul>
            {runs.map((run) => (
              <li key={run.id}>
                <button type="button" data-testid={`eq-run-item-${run.definitionId ?? run.id}`}
                  className={btnCls} onClick={() => void openRun(run.id)}>
                  {run.definitionId ?? run.id} · {run.status}
                  {run.scorePercent !== undefined ? ` · ${run.scorePercent.toFixed(1)}%` : ''}
                  {run.effectiveVerdict !== undefined ? ` · ${run.effectiveVerdict}` : ''}
                  {run.bestEffort === true ? ` · ${t(lang, 'verify.equivalence.bestEffort')}` : ''}
                </button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      {detail !== null && result !== undefined && (
        <fieldset className="space-y-3" data-testid="eq-result">
          <legend>{detail.definitionId ?? detail.id}</legend>
          <p data-testid="eq-score">
            {t(lang, 'verify.equivalence.score')}: {result.scorePercent.toFixed(1)}%
            {` · ${t(lang, 'verify.equivalence.timeMatch')}: ${result.timeMatchPercent.toFixed(1)}%`}
            {` · ${t(lang, 'verify.equivalence.verdict')}: ${result.verdict}`}
            {` · ${t(lang, 'verify.equivalence.effectiveVerdict')}: ${detail.effectiveVerdict ?? result.verdict}`}
            {` · ${t(lang, 'verify.equivalence.firstDiff')}: ${result.firstDiffMs === null ? '—' : `${String(result.firstDiffMs)}ms`}`}
            {result.bestEffort
              ? ` · ${t(lang, 'verify.equivalence.bestEffort')}`
              : ` · ${t(lang, 'verify.equivalence.deterministic')}`}
            {detail.baselineState !== undefined
              ? ` · ${t(lang, 'verify.equivalence.baseline')}: ${detail.baselineState}`
              : ''}
          </p>
          <p>
            reference {result.reference.label} ({result.reference.provenance})
            {` → candidate ${result.candidate.label} (${result.candidate.provenance})`}
            {` · identical ${String(result.counts.identical)}`}
            {` · time-shift ${String(result.counts['time-shift'])}`}
            {` · value-diff ${String(result.counts['value-diff'])}`}
            {` · missing ${String(result.counts.missing)}`}
          </p>
          {result.warnings.length > 0 && (
            <div data-testid="eq-warnings">
              <h2>{t(lang, 'verify.equivalence.warnings')}</h2>
              {result.warnings.map((w) => (
                <p key={`${w.code}-${w.message}`}>{w.code}: {w.message}</p>
              ))}
            </div>
          )}
          <table data-testid="eq-tag-table">
            <thead>
              <tr>
                <th>{t(lang, 'verify.equivalence.colTag')}</th>
                <th>{t(lang, 'verify.equivalence.colClass')}</th>
                <th>{t(lang, 'verify.equivalence.colDiffSteps')}</th>
                <th>{t(lang, 'verify.equivalence.firstDiff')}</th>
                <th>{t(lang, 'verify.equivalence.colMaxError')}</th>
                <th>{t(lang, 'verify.equivalence.colShift')}</th>
                <th>{t(lang, 'verify.equivalence.colNote')}</th>
                <th>{t(lang, 'verify.equivalence.accept')}</th>
              </tr>
            </thead>
            <tbody>
              {result.tags.map((tag) => (
                <tr key={tag.tag} data-testid={`eq-tag-${tag.tag}`}>
                  <td>
                    <button type="button" className={btnCls}
                      onClick={() => {
                        setSelectedTag(tag.tag);
                        void fetchEquivalenceSeries(detail.id, tag.tag).then(setSeries);
                      }}>
                      {tag.tag}
                    </button>
                  </td>
                  <td>{tag.classification}</td>
                  <td>{tag.diffSteps}</td>
                  <td>{tag.firstDiffMs === null ? '—' : `${String(tag.firstDiffMs)}ms`}</td>
                  <td>{tag.maxAbsError === null ? '—' : String(tag.maxAbsError)}</td>
                  <td>{tag.maxTimeShiftMs === null ? '—' : `${String(tag.maxTimeShiftMs)}ms`}</td>
                  <td>{tag.note ?? ''}</td>
                  <td>
                    {tag.classification === 'value-diff' && (
                      <span className="flex gap-1">
                        <input
                          aria-label={`${t(lang, 'verify.equivalence.acceptReason')} ${tag.tag}`}
                          data-testid={`eq-accept-reason-${tag.tag}`}
                          className={inputCls}
                          value={acceptReason[tag.tag] ?? ''}
                          onChange={(e) => { setAcceptReason((prev) => ({ ...prev, [tag.tag]: e.target.value })); }
                          }
                        />
                        <button type="button" data-testid={`eq-accept-${tag.tag}`}
                          className={btnCls} disabled={!canEdit || busy}
                          onClick={() => void doAccept(tag.tag)}>
                          {t(lang, 'verify.equivalence.accept')}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {detail.accepted.length > 0 && (
            <ul data-testid="eq-accepted-list">
              {detail.accepted.map((a, i) => (
                <li key={`${a.tag}-${String(i)}`}>
                  {t(lang, 'verify.equivalence.accepted')}: {a.tag} — {a.reason} ({a.actor})
                </li>
              ))}
            </ul>
          )}
          {series !== null && (
            <div data-testid="eq-chart">
              <h2>{t(lang, 'verify.equivalence.chart')}: {selectedTag}</h2>
              <TraceChart
                signals={chartSignals}
                range={chartRange}
                height={260}
                triggerT={series.firstDiffMs ?? undefined}
                ariaLabel={`${t(lang, 'verify.equivalence.chart')} ${selectedTag}`}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" data-testid="eq-report-html" className={btnCls}
              disabled={busy} onClick={() => void doReport('html')}>
              {t(lang, 'verify.equivalence.reportHtml')}
            </button>
            <button type="button" data-testid="eq-report-xlsx" className={btnCls}
              disabled={busy} onClick={() => void doReport('xlsx')}>
              {t(lang, 'verify.equivalence.reportXlsx')}
            </button>
            <button type="button" data-testid="eq-package" className={btnCls}
              disabled={!canEdit || busy} onClick={() => void doPackage()}>
              {detail.effectiveVerdict === 'pass'
                ? t(lang, 'verify.equivalence.package')
                : t(lang, 'verify.equivalence.packageDraft')}
            </button>
            <label>
              {t(lang, 'verify.equivalence.verifyPackage')}
              <input type="file" accept=".zip" data-testid="eq-verify-package"
                onChange={(e) => void doVerifyPackage(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        </fieldset>
      )}
    </section>
  );
}
