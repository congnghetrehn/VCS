// Tab YAML / Chạy & xem / Tham số hóa của builder (M6 §9.3, P6.3.4):
// YAML hai chiều (lỗi giữ timeline cuối + diagnostic vị trí), chạy
// draft cô lập job lane sim (Q2: không bằng chứng, dấu kỳ vọng
// armed/deadline/resolved + trace, hủy được), wizard tham số hóa
// tick từng literal → template project.* preview expand so chữ ký (Q3).

import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BuilderDocumentDto,
  BuilderDraftResult,
  BuilderParameterSelection,
  BuilderParameterizeBody,
  BuilderParameterizePreview,
  BuilderTestResponse,
  Diagnostic,
  ScenarioParamType,
} from '@vcs/schemas';
import {
  applyParameterize,
  cancelBuilderDraft,
  fetchBuilderDraftResult,
  previewParameterize,
  runBuilderDraft,
  validateBuilder,
} from '../api/verify-builder.js';
import { t, type Lang } from '../i18n/index.js';
import { TraceChart } from '../run/TraceChart.js';
import type { TraceSignal } from '../run/trace-data.js';
import { CodeEditor } from '../ui/CodeEditor.js';
import {
  collectLiterals,
  dominantEquipment,
  type RawRecord,
} from './builder-core.js';

export interface BuilderPanelsProps {
  lang: Lang;
  tab: 'yaml' | 'draft' | 'parameterize';
  doc: BuilderDocumentDto;
  test: RawRecord;
  readOnly: boolean;
  canEdit: boolean;
  canDraft: boolean;
  picker: BuilderTestResponse['picker'];
  onDocChange: (doc: BuilderDocumentDto) => void;
  onDiagnostics: (diagnostics: Diagnostic[]) => void;
}

const PARAM_TYPES: ScenarioParamType[] = [
  'duration',
  'number',
  'integer',
  'boolean',
  'string',
  'tag',
  'equipment',
];

function csv(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

export function BuilderPanels(props: BuilderPanelsProps) {
  if (props.tab === 'yaml') return <YamlPanel {...props} />;
  if (props.tab === 'draft') return <DraftPanel {...props} />;
  return <ParameterizePanel {...props} />;
}

function YamlPanel(props: BuilderPanelsProps) {
  const { lang, doc } = props;
  const [yaml, setYaml] = useState('');
  const [yamlError, setYamlError] = useState(false);
  const loadedFor = useRef<string>('');

  useEffect(() => {
    const key = `${doc.file}#${String(props.test['id'])}`;
    if (loadedFor.current === key && yaml !== '') return;
    loadedFor.current = key;
    void validateBuilder({ document: doc })
      .then((res) => {
        if (res.yaml !== undefined) setYaml(res.yaml);
      })
      .catch(() => undefined);
    // Chỉ nạp YAML khi mở tab/test khác; sửa timeline không ghi đè nháp YAML.
  }, [doc.file, props.test]);

  return (
    <section className="mt-4" data-testid="builder-panel-yaml">
      <h2 className="font-semibold">{t(lang, 'verify.builder.tab.yaml')}</h2>
      {yamlError && (
        <p role="alert" className="mt-2 rounded border border-red-400 p-3" data-testid="builder-yaml-error">
          {t(lang, 'verify.builder.yamlError')}
        </p>
      )}
      <div className="mt-2">
        <CodeEditor
          lang={lang}
          value={yaml}
          language="yaml"
          readOnly={props.readOnly}
          ariaLabel={t(lang, 'verify.builder.tab.yaml')}
          height={480}
          onChange={setYaml}
        />
      </div>
      <button
        type="button"
        data-testid="builder-yaml-apply"
        className="mt-2 min-h-11 rounded border border-line px-4"
        disabled={props.readOnly}
        onClick={() => {
          void (async () => {
            try {
              const res = await validateBuilder({
                yaml,
                path: doc.file,
                id: String(props.test['id']),
              });
              props.onDiagnostics(res.diagnostics);
              if (res.document === undefined) {
                setYamlError(true);
                return;
              }
              setYamlError(false);
              if (res.yaml !== undefined) setYaml(res.yaml);
              props.onDocChange(res.document);
            } catch (err) {
              setYamlError(true);
              props.onDiagnostics([
                {
                  code: 'VF-E012',
                  severity: 'error',
                  message: err instanceof Error ? err.message : String(err),
                },
              ]);
            }
          })();
        }}
      >
        {t(lang, 'verify.builder.yamlApply')}
      </button>
    </section>
  );
}

const TRACE_COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2'];

function DraftPanel(props: BuilderPanelsProps) {
  const { lang, doc } = props;
  const [jobId, setJobId] = useState<string | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [result, setResult] = useState<BuilderDraftResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (poll.current !== null) clearInterval(poll.current);
    },
    [],
  );

  const signals = useMemo<TraceSignal[]>(() => {
    if (result === null) return [];
    const byTag = new Map<string, { t: number; v: number }[]>();
    for (const point of result.trace) {
      const list = byTag.get(point.tag) ?? [];
      list.push({
        t: point.t,
        v: point.value === true ? 1 : point.value === false ? 0 : Number(point.value) || 0,
      });
      byTag.set(point.tag, list);
    }
    return [...byTag.entries()].slice(0, 12).map(([tag, points], i) => ({
      id: tag,
      stepped: true,
      label: tag,
      color: TRACE_COLORS[i % TRACE_COLORS.length] as string,
      points,
    }));
  }, [result]);

  const run = async (): Promise<void> => {
    setError(null);
    setResult(null);
    setState('queued');
    try {
      const submitted = await runBuilderDraft({ document: doc, timeoutMs: 60000 });
      setJobId(submitted.jobId);
      if (poll.current !== null) clearInterval(poll.current);
      poll.current = setInterval(() => {
        void fetchBuilderDraftResult(submitted.jobId)
          .then((fresh) => {
            setState(fresh.job.state);
            if (fresh.result !== null) setResult(fresh.result);
            if (['done', 'error', 'cancelled'].includes(fresh.job.state)) {
              if (poll.current !== null) clearInterval(poll.current);
              poll.current = null;
            }
          })
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : String(err));
            if (poll.current !== null) clearInterval(poll.current);
            poll.current = null;
          });
      }, 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState(null);
    }
  };

  return (
    <section className="mt-4" data-testid="builder-panel-draft">
      <h2 className="font-semibold">{t(lang, 'verify.builder.tab.draft')}</h2>
      <p className="text-muted">{t(lang, 'verify.builder.draftNote')}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          data-testid="builder-draft-run"
          className="min-h-11 rounded border border-line px-4 font-semibold"
          disabled={!props.canDraft || state === 'queued' || state === 'running'}
          onClick={() => {
            void run();
          }}
        >
          {state === 'queued' || state === 'running'
            ? t(lang, 'verify.builder.draftRunning')
            : t(lang, 'verify.builder.draftRun')}
        </button>
        <button
          type="button"
          data-testid="builder-draft-cancel"
          className="min-h-11 rounded border border-line px-4"
          disabled={jobId === null || (state !== 'queued' && state !== 'running')}
          onClick={() => {
            if (jobId !== null) void cancelBuilderDraft(jobId).catch(() => undefined);
          }}
        >
          {t(lang, 'verify.builder.draftCancel')}
        </button>
      </div>
      {error !== null && (
        <p role="alert" className="mt-2 rounded border border-red-400 p-3">
          {error}
        </p>
      )}
      {state !== null && (
        <p className="mt-2" data-testid="builder-draft-state">
          {t(lang, 'verify.builder.draftStatus')}: {state}
          {result !== null && ` · ${result.testId} · ${result.status} · ${String(result.simDurationMs)} ms`}
        </p>
      )}
      {result !== null && (
        <>
          {result.error !== undefined && (
            <p role="alert" className="mt-2 rounded border border-red-400 p-3">
              {result.error.code}: {result.error.message}
            </p>
          )}
          {result.warnings.map((w) => (
            <p key={w.code} className="mt-1 font-mono text-sm">
              {w.code} [{w.severity}] {w.message}
            </p>
          ))}
          <h3 className="mt-4 font-semibold">{t(lang, 'verify.builder.draftMarks')}</h3>
          <table className="mt-1 w-full" data-testid="builder-draft-marks">
            <thead>
              <tr className="text-left">
                <th>id</th>
                <th>kind</th>
                <th>expr</th>
                <th>status</th>
                <th>armed</th>
                <th>deadline</th>
                <th>resolved</th>
              </tr>
            </thead>
            <tbody>
              {result.expectations.map((exp) => (
                <tr key={exp.id} className="border-t border-line font-mono text-sm">
                  <td>{exp.id}</td>
                  <td>{exp.kind}</td>
                  <td>{exp.expr}</td>
                  <td>{exp.status}</td>
                  <td>{exp.armedAtMs}</td>
                  <td>{exp.deadlineMs ?? ''}</td>
                  <td>{exp.resolvedAtMs ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="mt-4 font-semibold">{t(lang, 'verify.builder.draftTrace')}</h3>
          {signals.length > 0 ? (
            <TraceChart
              signals={signals}
              range={{ from: 0, to: Math.max(1, result.simDurationMs) }}
              height={260}
              ariaLabel={t(lang, 'verify.builder.draftTrace')}
              {...(result.expectations.find((e) => e.resolvedAtMs !== undefined)?.resolvedAtMs !==
              undefined
                ? {
                    triggerT: result.expectations.find((e) => e.resolvedAtMs !== undefined)
                      ?.resolvedAtMs,
                  }
                : {})}
            />
          ) : (
            <p className="text-muted">—</p>
          )}
          <ul className="mt-2 font-mono text-sm">
            {result.steps.map((step, i) => (
              <li key={`${String(step.t)}-${String(i)}`}>
                {step.t} ms · {step.kind} · {step.summary} · {step.ok ? 'ok' : 'FAIL'}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

interface ParamRow {
  path: string;
  value: boolean | number | string;
  ticked: boolean;
  name: string;
  type: ScenarioParamType;
}

function ParameterizePanel(props: BuilderPanelsProps) {
  const { lang, test, picker } = props;
  const literals = useMemo(
    () =>
      collectLiterals(
        test,
        new Set(picker.equipment.map((eq) => eq.id)),
        new Set(picker.tags),
      ),
    [picker, test],
  );
  const [rows, setRows] = useState<ParamRow[]>([]);
  const [templateId, setTemplateId] = useState('project.manual.my_template');
  const [titleVi, setTitleVi] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [category, setCategory] = useState('manual');
  const [equipmentId, setEquipmentId] = useState(() => dominantEquipment(test));
  const [models, setModels] = useState('');
  const [roles, setRoles] = useState('');
  const [faults, setFaults] = useState('');
  const [where, setWhere] = useState('');
  const [preview, setPreview] = useState<BuilderParameterizePreview | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRows(
      literals.map((lit, i) => ({
        path: lit.path,
        value: lit.value,
        ticked: false,
        name: `p${String(i + 1)}`,
        type: (PARAM_TYPES as string[]).includes(lit.suggestedType)
          ? (lit.suggestedType as ScenarioParamType)
          : 'string',
      })),
    );
    const eq = dominantEquipment(test);
    setEquipmentId(eq);
    const model = picker.equipment.find((e) => e.id === eq)?.model;
    if (model !== undefined) setModels(model);
  }, [literals, picker, test]);

  const body = (): BuilderParameterizeBody => {
    const byName = new Map<string, BuilderParameterSelection>();
    for (const row of rows.filter((r) => r.ticked)) {
      const existing = byName.get(row.name);
      if (existing !== undefined) {
        existing.occurrences.push(row.path);
      } else {
        byName.set(row.name, {
          name: row.name,
          type: row.type,
          occurrences: [row.path],
          required: false,
          default: row.value,
        });
      }
    }
    return {
      test,
      sourceFile: props.doc.file,
      id: templateId,
      title: { vi: titleVi || templateId, en: titleEn || templateId },
      category,
      severity: 'major',
      tags: [],
      requirement: [],
      ...(equipmentId !== '' ? { equipmentId } : {}),
      applicability: {
        models: csv(models),
        rolesRequired: csv(roles),
        faultsRequired: csv(faults),
        presetsRequired: [],
        ...(where.trim() !== '' ? { where: where.trim() } : {}),
      },
      parameters: [...byName.values()],
      etag: preview?.etag ?? null,
    };
  };

  const textInput = (
    testid: string,
    label: string,
    value: string,
    set: (v: string) => void,
  ) => (
    <label className="block">
      {label}
      <input
        data-testid={testid}
        type="text"
        className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
        value={value}
        readOnly={!props.canEdit}
        onChange={(e) => {
          set(e.target.value);
        }}
      />
    </label>
  );

  return (
    <section className="mt-4" data-testid="builder-panel-parameterize">
      <h2 className="font-semibold">{t(lang, 'verify.builder.tab.parameterize')}</h2>
      <p className="text-muted">{t(lang, 'verify.builder.paramIntro')}</p>
      {!props.canEdit && <p className="text-muted">{t(lang, 'verify.builder.engineerOnly')}</p>}
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {textInput('builder-param-id', t(lang, 'verify.builder.paramId'), templateId, setTemplateId)}
        {textInput('builder-param-category', t(lang, 'verify.builder.paramCategory'), category, setCategory)}
        {textInput('builder-param-title-vi', t(lang, 'verify.builder.paramTitleVi'), titleVi, setTitleVi)}
        {textInput('builder-param-title-en', t(lang, 'verify.builder.paramTitleEn'), titleEn, setTitleEn)}
        {textInput('builder-param-equipment', t(lang, 'verify.builder.paramEquipment'), equipmentId, setEquipmentId)}
        {textInput('builder-param-models', t(lang, 'verify.builder.paramModels'), models, setModels)}
        {textInput('builder-param-roles', t(lang, 'verify.builder.paramRoles'), roles, setRoles)}
        {textInput('builder-param-faults', t(lang, 'verify.builder.paramFaults'), faults, setFaults)}
        {textInput('builder-param-where', t(lang, 'verify.builder.paramWhere'), where, setWhere)}
      </div>

      <h3 className="mt-4 font-semibold">{t(lang, 'verify.builder.paramLiterals')}</h3>
      <table className="mt-1 w-full" data-testid="builder-param-literals">
        <thead>
          <tr className="text-left">
            <th />
            <th>path</th>
            <th>value</th>
            <th>{t(lang, 'verify.builder.paramName')}</th>
            <th>{t(lang, 'verify.builder.paramType')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.path} className="border-t border-line">
              <td>
                <input
                  type="checkbox"
                  aria-label={row.path}
                  data-testid={`builder-param-tick-${String(i)}`}
                  checked={row.ticked}
                  disabled={!props.canEdit}
                  onChange={(e) => {
                    setRows(rows.map((r, j) => (j === i ? { ...r, ticked: e.target.checked } : r)));
                  }}
                />
              </td>
              <td className="font-mono text-sm">{row.path}</td>
              <td className="font-mono text-sm">{String(row.value)}</td>
              <td>
                <input
                  aria-label={`${t(lang, 'verify.builder.paramName')} ${row.path}`}
                  data-testid={`builder-param-name-${String(i)}`}
                  type="text"
                  className="min-h-11 rounded border border-line bg-surface px-2 font-mono"
                  value={row.name}
                  readOnly={!props.canEdit}
                  onChange={(e) => {
                    setRows(rows.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)));
                  }}
                />
              </td>
              <td>
                <select
                  aria-label={`${t(lang, 'verify.builder.paramType')} ${row.path}`}
                  data-testid={`builder-param-type-${String(i)}`}
                  className="min-h-11 rounded border border-line bg-surface px-2"
                  value={row.type}
                  disabled={!props.canEdit}
                  onChange={(e) => {
                    setRows(
                      rows.map((r, j) =>
                        j === i ? { ...r, type: e.target.value as ScenarioParamType } : r,
                      ),
                    );
                  }}
                >
                  {PARAM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          data-testid="builder-param-preview"
          className="min-h-11 rounded border border-line px-4"
          disabled={!props.canEdit}
          onClick={() => {
            void (async () => {
              setError(null);
              try {
                setPreview(await previewParameterize(body()));
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              }
            })();
          }}
        >
          {t(lang, 'verify.builder.paramPreview')}
        </button>
        <button
          type="button"
          data-testid="builder-param-apply"
          className="min-h-11 rounded border border-line px-4 font-semibold"
          disabled={!props.canEdit}
          onClick={() => {
            void (async () => {
              setError(null);
              try {
                const applied = await applyParameterize(body());
                setSaved(
                  `${t(lang, 'verify.builder.paramSaved')}: ${applied.path} v${String(applied.version)}`,
                );
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              }
            })();
          }}
        >
          {t(lang, 'verify.builder.paramApply')}
        </button>
      </div>
      {error !== null && (
        <p role="alert" className="mt-2 rounded border border-red-400 p-3" data-testid="builder-param-error">
          {error}
        </p>
      )}
      {saved !== null && (
        <p className="mt-2 rounded border border-green-600 p-3" data-testid="builder-param-saved">
          {saved}
        </p>
      )}
      {preview !== null && (
        <div className="mt-3" data-testid="builder-param-preview-result">
          {preview.expansions.map((exp) => (
            <p key={exp.equipmentId} className="font-mono text-sm">
              {exp.equipmentId}: {exp.testIds.join(', ') || '—'} ·{' '}
              {exp.signatureMatchesSource === null
                ? '—'
                : exp.signatureMatchesSource
                  ? t(lang, 'verify.builder.paramSignatureMatch')
                  : t(lang, 'verify.builder.paramSignatureDiff')}
              {exp.unbound.map((u) => (
                <span key={`${u.template}-${u.code}`}>
                  {' '}
                  · {t(lang, 'verify.builder.paramUnbound')} {u.code}: {u.reason}
                </span>
              ))}
            </p>
          ))}
          {preview.diagnostics.map((d, i) => (
            <p key={`${d.code}-${String(i)}`} className="font-mono text-sm">
              {d.code} [{d.severity}] {d.message}
            </p>
          ))}
          <pre className="mt-2 max-h-80 overflow-auto rounded border border-line p-3 text-sm">
            {preview.yaml}
          </pre>
        </div>
      )}
    </section>
  );
}
