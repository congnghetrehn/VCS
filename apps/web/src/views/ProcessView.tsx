// Process Kit + Equipment DSL — @vcs/web (P6.5.2 Q3=A; P6.5.3
// Q1–Q3 Model Studio): canvas plant/process.yaml (engineer sửa/lưu
// etag, instructor/witness read-only), bảng khối/cổng/params/đơn
// vị/outputs/links/diagnostics, step-test probe + biểu đồ SVG
// thuần, panel equipment model DSL + chạy golden theo vai. Banner
// chưa modelApproved cố định: không dùng FAT/training official.
// Server ép quyền thật (viewProcess/runProcess/editDefinitions;
// trainee không vào route + API 403).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  EquipmentGoldenResultDto,
  EquipmentModelSummaryDto,
  ProcessGraphDto,
  ProcessRunResultDto,
} from '@vcs/schemas';
import {
  fetchEquipmentModels,
  fetchProcessGraph,
  runEquipmentGolden,
  runProcess,
} from '../api/process.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import {
  buildStepSeries,
  chartSeries,
  formatParamValue,
  formatProcessNumber,
  parseInputValues,
} from './process-core.js';
import ProcessShadowHistorian from './ProcessShadowHistorian.js';
import ProcessStudio from './ProcessStudio.js';

export default function ProcessView(props: RouteViewProps) {
  const lang = props.lang;
  const role = useShellStore((s) => s.role);
  const [graph, setGraph] = useState<ProcessGraphDto | null>(null);
  const [models, setModels] = useState<EquipmentModelSummaryDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [durationS, setDurationS] = useState('5');
  const [stepMs, setStepMs] = useState('');
  const [seed, setSeed] = useState('');
  const [inputsText, setInputsText] = useState('');
  const [stepAtMs, setStepAtMs] = useState('');
  const [stepValuesText, setStepValuesText] = useState('');
  const [probe, setProbe] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<ProcessRunResultDto | null>(null);
  const [golden, setGolden] = useState<Record<string, EquipmentGoldenResultDto>>({});

  const reload = useCallback(async () => {
    const [g, m] = await Promise.all([fetchProcessGraph(), fetchEquipmentModels()]);
    setGraph(g);
    setModels(m.models);
    setProbe(new Set(g.blocks.map((b) => b.id)));
    setStepMs((prev) => (prev === '' ? String(g.stepMs) : prev));
    setSeed((prev) => (prev === '' ? String(g.seed) : prev));
    setInputsText((prev) => {
      if (prev !== '') return prev;
      const lines = [
        ...g.declaredInputs.map(
          (i) => `${i.name}=${i.default !== undefined ? String(i.default) : '0'}`,
        ),
        ...g.externalInputs.map((name) => `${name}=0`),
      ];
      return lines.join('\n');
    });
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

  const submitStepTest = (): void => {
    const duration = Number(durationS);
    const step = Number(stepMs);
    const seedValue = Number(seed);
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !Number.isInteger(step) ||
      step < 1 ||
      step > 60_000 ||
      !Number.isInteger(seedValue) ||
      seedValue < 0
    ) {
      setError(t(lang, 'process.numberError'));
      return;
    }
    const initial = parseInputValues(inputsText);
    if (initial.errorLine !== undefined) {
      setError(`${t(lang, 'process.inputError')} ${String(initial.errorLine)}`);
      return;
    }
    let series: Record<string, Array<{ atMs: number; value: number }>> | undefined;
    if (stepAtMs.trim() !== '' || stepValuesText.trim() !== '') {
      const atMs = Number(stepAtMs);
      const stepValues = parseInputValues(stepValuesText);
      if (!Number.isInteger(atMs) || atMs < 0) {
        setError(t(lang, 'process.numberError'));
        return;
      }
      if (stepValues.errorLine !== undefined) {
        setError(`${t(lang, 'process.inputError')} ${String(stepValues.errorLine)}`);
        return;
      }
      const built = buildStepSeries(initial.values, stepValues.values, atMs);
      if (built.missingInitial !== undefined) {
        setError(`${t(lang, 'process.stepMissingInitial')} ${built.missingInitial}`);
        return;
      }
      series = built.series;
    }
    void run(async () => {
      setResult(
        await runProcess({
          durationMs: Math.round(duration * 1000),
          stepMs: step,
          seed: seedValue,
          ...(Object.keys(initial.values).length > 0 ? { inputs: initial.values } : {}),
          ...(series !== undefined && Object.keys(series).length > 0 ? { series } : {}),
          probe: [...probe],
        }),
      );
    });
  };

  const charts = useMemo(() => {
    if (result === null || graph === null) return [];
    const out = graph.outputs
      .map((o) => chartSeries(result.samples, 'outputs', o.name))
      .filter((c) => c !== undefined);
    const probeCharts = [...probe]
      .map((id) => chartSeries(result.samples, 'probe', id))
      .filter((c) => c !== undefined)
      .map((c) => ({ ...c, key: `${c.key}.out` }));
    return [...out, ...probeCharts];
  }, [result, graph, probe]);

  const sampleKeys = useMemo(() => {
    if (result === null || result.samples.length === 0) return { outputs: [], probe: [] };
    const first = result.samples[0];
    return {
      outputs: Object.keys(first?.outputs ?? {}),
      probe: Object.keys(first?.probe ?? {}),
    };
  }, [result]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="process-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'process.title')}
      </h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'process.subtitle')}</p>
      <div className="mt-3" data-testid="process-not-approved">
        <Alert level="warning" lang={lang}>
          {t(lang, 'process.notApproved')}
        </Alert>
      </div>
      {error !== null && (
        <div className="mt-3">
          <Alert level="error" lang={lang}>
            {error}
          </Alert>
        </div>
      )}

      {graph === null ? (
        <p className="mt-4 text-sm">{t(lang, 'process.loading')}</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={buttonClassName()}
              disabled={busy}
              onClick={() => {
                void run(reload);
              }}
            >
              {t(lang, 'process.refresh')}
            </button>
            {graph.exists && (
              <span className="text-sm text-muted">
                {t(lang, 'process.graphSummary')}: {t(lang, 'process.stepMs')}={graph.stepMs} ·{' '}
                {t(lang, 'process.seed')}={graph.seed}
                {graph.etag !== undefined && (
                  <>
                    {' '}
                    · {t(lang, 'process.etag')}={graph.etag.slice(0, 12)}…
                  </>
                )}
              </span>
            )}
          </div>

          {role !== 'trainee' && (
            <ProcessStudio
              lang={lang}
              graph={graph}
              readOnly={role !== 'engineer'}
              onSaved={(saved) => {
                setGraph(saved);
                setProbe(new Set(saved.blocks.map((b) => b.id)));
                setStepMs(String(saved.stepMs));
                setSeed(String(saved.seed));
                setResult(null);
              }}
            />
          )}

          {role !== 'trainee' && (
            <ProcessShadowHistorian lang={lang} graph={graph} role={role} />
          )}

          {!graph.exists ? (
            <p className="mt-4 text-sm text-muted" data-testid="process-empty">
              {t(lang, 'process.empty')}
            </p>
          ) : (
            <>
              <h2 className="mt-6 font-bold">{t(lang, 'process.blocks')}</h2>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-sm" data-testid="process-blocks">
                  <thead>
                    <tr>
                      <th scope="col" className="p-2">{t(lang, 'process.col.block')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.type')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.inputs')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.params')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.unit')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.stateful')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {graph.blocks.map((block) => (
                      <tr
                        key={block.id}
                        className="border-t border-line"
                        data-testid={`process-block-${block.id}`}
                      >
                        <td className="p-2">
                          <strong>{block.id}</strong>
                        </td>
                        <td className="p-2">{block.type}</td>
                        <td className="p-2">
                          {Object.entries(block.inputs)
                            .map(([port, ref]) => `${port} → ${ref}`)
                            .join('; ') || t(lang, 'process.none')}
                        </td>
                        <td className="p-2">
                          {Object.entries(block.params)
                            .map(([name, value]) => `${name}=${formatParamValue(value)}`)
                            .join('; ') || t(lang, 'process.none')}
                        </td>
                        <td className="p-2">{block.unit ?? '—'}</td>
                        <td className="p-2">
                          {block.stateful
                            ? t(lang, 'process.statefulYes')
                            : t(lang, 'process.statefulNo')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <h3 className="text-sm font-bold">{t(lang, 'process.outputs')}</h3>
                  <ul className="mt-1 text-sm">
                    {graph.outputs.map((o) => (
                      <li key={o.name}>
                        {o.name} ← {o.from}
                        {o.unit !== undefined ? ` (${o.unit})` : ''}
                      </li>
                    ))}
                    {graph.outputs.length === 0 && <li>{t(lang, 'process.none')}</li>}
                  </ul>
                  <h3 className="mt-3 text-sm font-bold">{t(lang, 'process.links')}</h3>
                  <ul className="mt-1 text-sm">
                    {graph.links.map((l) => (
                      <li key={`${l.to}-${l.from}`}>
                        {l.from} → {l.to} (×{formatProcessNumber(l.scale)} +{' '}
                        {formatProcessNumber(l.offset)})
                      </li>
                    ))}
                    {graph.links.length === 0 && <li>{t(lang, 'process.none')}</li>}
                  </ul>
                </div>
                <div>
                  <h3 className="text-sm font-bold">{t(lang, 'process.declaredInputs')}</h3>
                  <ul className="mt-1 text-sm">
                    {graph.declaredInputs.map((i) => (
                      <li key={i.name}>
                        {i.name} ({i.unit})
                        {i.default !== undefined
                          ? ` = ${formatProcessNumber(i.default)}`
                          : ''}
                      </li>
                    ))}
                    {graph.declaredInputs.length === 0 && <li>{t(lang, 'process.none')}</li>}
                  </ul>
                  <h3 className="mt-3 text-sm font-bold">{t(lang, 'process.externalInputs')}</h3>
                  <ul className="mt-1 text-sm">
                    {graph.externalInputs.map((name) => (
                      <li key={name}>@{name}</li>
                    ))}
                    {graph.externalInputs.length === 0 && <li>{t(lang, 'process.none')}</li>}
                  </ul>
                </div>
              </div>

              {graph.diagnostics.length > 0 && (
                <div className="mt-4" data-testid="process-diagnostics">
                  <h3 className="text-sm font-bold">{t(lang, 'process.diagnostics')}</h3>
                  <ul className="mt-1 text-sm">
                    {graph.diagnostics.map((d, i) => (
                      <li key={`${d.code}-${String(i)}`}>
                        {d.code}: {d.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <article
                className="mt-6 rounded border border-line bg-surface p-4"
                data-testid="process-step-test"
              >
                <h2 className="font-bold">{t(lang, 'process.stepTest')}</h2>
                <p className="mt-1 text-sm text-muted">{t(lang, 'process.stepTestHint')}</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <label className="text-sm">
                    {t(lang, 'process.durationS')}
                    <input
                      className={`${inputClassName} ml-2 w-24`}
                      data-testid="process-duration"
                      inputMode="decimal"
                      value={durationS}
                      onChange={(e) => {
                        setDurationS(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'process.stepMs')}
                    <input
                      className={`${inputClassName} ml-2 w-24`}
                      data-testid="process-step-ms"
                      inputMode="numeric"
                      value={stepMs}
                      onChange={(e) => {
                        setStepMs(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'process.seed')}
                    <input
                      className={`${inputClassName} ml-2 w-24`}
                      data-testid="process-seed"
                      inputMode="numeric"
                      value={seed}
                      onChange={(e) => {
                        setSeed(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'process.stepAtMs')}
                    <input
                      className={`${inputClassName} ml-2 w-32`}
                      data-testid="process-step-at"
                      inputMode="numeric"
                      value={stepAtMs}
                      onChange={(e) => {
                        setStepAtMs(e.target.value);
                      }}
                    />
                  </label>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <label className="text-sm">
                    {t(lang, 'process.inputsLabel')}
                    <textarea
                      className={`${inputClassName} mt-1 w-full font-mono`}
                      data-testid="process-inputs"
                      rows={4}
                      value={inputsText}
                      onChange={(e) => {
                        setInputsText(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'process.stepValuesLabel')}
                    <textarea
                      className={`${inputClassName} mt-1 w-full font-mono`}
                      data-testid="process-step-values"
                      rows={4}
                      value={stepValuesText}
                      onChange={(e) => {
                        setStepValuesText(e.target.value);
                      }}
                    />
                  </label>
                </div>
                <fieldset className="mt-3">
                  <legend className="text-sm font-bold">{t(lang, 'process.probe')}</legend>
                  <div className="mt-1 flex flex-wrap gap-3">
                    {graph.blocks.map((block) => (
                      <label key={block.id} className="text-sm">
                        <input
                          type="checkbox"
                          data-testid={`process-probe-${block.id}`}
                          checked={probe.has(block.id)}
                          onChange={(e) => {
                            setProbe((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(block.id);
                              else next.delete(block.id);
                              return next;
                            });
                          }}
                        />{' '}
                        {block.id}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button
                  type="button"
                  className={`${buttonClassName()} mt-3`}
                  data-testid="process-run"
                  disabled={busy}
                  onClick={submitStepTest}
                >
                  {busy ? t(lang, 'process.running') : t(lang, 'process.run')}
                </button>

                {result !== null && (
                  <div className="mt-4" data-testid="process-result">
                    <p className="text-sm text-muted">
                      {t(lang, 'process.samples')}: {result.samples.length} ·{' '}
                      {t(lang, 'process.stride')}={result.stride} ·{' '}
                      {t(lang, 'process.stepMs')}={result.stepMs} · {t(lang, 'process.seed')}=
                      {result.seed}. {t(lang, 'process.samplesNote')}
                    </p>
                    {result.diagnostics.length > 0 && (
                      <ul className="mt-2 text-sm" data-testid="process-run-diagnostics">
                        {result.diagnostics.map((d, i) => (
                          <li key={`${d.code}-${String(i)}`}>
                            {d.code}: {d.message}
                          </li>
                        ))}
                      </ul>
                    )}
                    {charts.length > 0 && (
                      <div className="mt-3">
                        <h3 className="text-sm font-bold">{t(lang, 'process.chart')}</h3>
                        <div className="mt-2 grid gap-3 lg:grid-cols-2">
                          {charts.map((chart) => (
                            <figure
                              key={chart.key}
                              className="rounded border border-line p-2"
                              data-testid={`process-chart-${chart.key}`}
                            >
                              <figcaption className="text-sm">
                                <strong>{chart.key}</strong> · {t(lang, 'process.lastValue')}=
                                {formatProcessNumber(chart.last)} · min=
                                {formatProcessNumber(chart.min)} · max=
                                {formatProcessNumber(chart.max)}
                              </figcaption>
                              <svg
                                viewBox="0 0 640 160"
                                className="mt-1 h-32 w-full text-muted"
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
                      </div>
                    )}
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-sm" data-testid="process-samples">
                        <thead>
                          <tr>
                            <th scope="col" className="p-2">t (ms)</th>
                            {sampleKeys.outputs.map((key) => (
                              <th key={key} scope="col" className="p-2">
                                {key}
                              </th>
                            ))}
                            {sampleKeys.probe.map((key) => (
                              <th key={key} scope="col" className="p-2">
                                {key}.out
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {result.samples.slice(0, 50).map((sample) => (
                            <tr key={sample.tMs} className="border-t border-line">
                              <td className="p-2">{sample.tMs}</td>
                              {sampleKeys.outputs.map((key) => (
                                <td key={key} className="p-2">
                                  {sample.outputs[key] !== undefined
                                    ? formatProcessNumber(sample.outputs[key])
                                    : '—'}
                                </td>
                              ))}
                              {sampleKeys.probe.map((key) => (
                                <td key={key} className="p-2">
                                  {sample.probe[key] !== undefined
                                    ? formatProcessNumber(sample.probe[key])
                                    : '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </article>
            </>
          )}

          <article className="mt-6 rounded border border-line bg-surface p-4">
            <h2 className="font-bold">{t(lang, 'process.equipment')}</h2>
            <p className="mt-1 text-sm text-muted">{t(lang, 'process.equipmentHint')}</p>
            {models === null || models.length === 0 ? (
              <p className="mt-3 text-sm text-muted">{t(lang, 'process.equipmentEmpty')}</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm" data-testid="process-equipment">
                  <thead>
                    <tr>
                      <th scope="col" className="p-2">{t(lang, 'process.col.model')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.source')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.roles')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.observables')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.faults')}</th>
                      <th scope="col" className="p-2">{t(lang, 'process.col.golden')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((model) => {
                      const g = golden[model.id];
                      return (
                        <tr
                          key={model.id}
                          className="border-t border-line"
                          data-testid={`process-model-${model.id}`}
                        >
                          <td className="p-2">
                            <strong>{model.id}</strong>
                            <br />
                            <span className="text-muted">{model.title[lang]}</span>
                          </td>
                          <td className="p-2">{model.source}</td>
                          <td className="p-2">
                            {model.roles.map((r) => `${r.name}:${r.kind}`).join(', ')}
                          </td>
                          <td className="p-2">{model.observables.join(', ')}</td>
                          <td className="p-2">{model.faults.join(', ') || t(lang, 'process.none')}</td>
                          <td className="p-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>
                                {model.golden.expectPoints} · {model.golden.hash.slice(0, 12)}…
                              </span>
                              <button
                                type="button"
                                className={buttonClassName()}
                                data-testid={`process-golden-${model.id}`}
                                disabled={busy}
                                onClick={() => {
                                  void run(async () => {
                                    const r = await runEquipmentGolden(model.id);
                                    setGolden((prev) => ({ ...prev, [model.id]: r }));
                                  });
                                }}
                              >
                                {t(lang, 'process.goldenRun')}
                              </button>
                              {g !== undefined && (
                                <span data-testid={`process-golden-result-${model.id}`}>
                                  {g.pass
                                    ? t(lang, 'process.goldenPass')
                                    : t(lang, 'process.goldenFail')}{' '}
                                  · {g.checked} {t(lang, 'process.goldenChecked')} ·{' '}
                                  {g.mismatches.length} {t(lang, 'process.goldenMismatches')}
                                </span>
                              )}
                            </div>
                            {model.diagnostics.length > 0 && (
                              <ul className="mt-1">
                                {model.diagnostics.map((d, i) => (
                                  <li key={`${d.code}-${String(i)}`}>
                                    {d.code}: {d.message}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </>
      )}
    </section>
  );
}
