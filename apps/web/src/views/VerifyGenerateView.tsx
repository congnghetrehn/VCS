// Màn `/p/:p/verify/generate` — @vcs/web (M6 §9.2, P6.3.3): wizard
// 4 bước nguồn/phạm vi → mẫu/tham số → xem trước (tick ghi đè/xóa mặc
// định tắt, Q1) → sinh (đích/sets/dedupe, chỉ engineer). Nguồn
// alarm/PID/comms chưa khả dụng hiện rõ phase, không sinh test giả.
// Nhận query ?template=&equipment=&sequence=&source=ce từ thư viện V2
// và coverage V7. Server ép quyền §3.4 (witness/instructor xem+preview).

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyGenerate,
  fetchGenerateOptions,
  previewGenerate,
  type GenerateApplyResponse,
  type GenerateOptions,
  type GenerateOptionsResponse,
  type GeneratePreviewResponse,
} from '../api/verify-generate.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';

function queryList(name: string): string[] {
  if (typeof window === 'undefined') return [];
  const raw = new URLSearchParams(window.location.search).get(name);
  return raw === null || raw === '' ? [] : raw.split(',').filter((s) => s !== '');
}

export default function VerifyGenerateView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canApply = role === 'engineer';
  const [data, setData] = useState<GenerateOptionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(1);
  const [sources, setSources] = useState({ templates: true, sequences: true, ce: true });
  const [templateIds, setTemplateIds] = useState<string[]>(() => queryList('template'));
  const [equipmentIds, setEquipmentIds] = useState<string[]>(() => queryList('equipment'));
  const [sequenceIds, setSequenceIds] = useState<string[]>(() => queryList('sequence'));
  const [paramText, setParamText] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<GeneratePreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [overwrite, setOverwrite] = useState<string[]>([]);
  const [deletePaths, setDeletePaths] = useState<string[]>([]);
  const [destination, setDestination] = useState<'generated' | 'manual'>('generated');
  const [setsText, setSetsText] = useState('');
  const [dedupe, setDedupe] = useState<'skipExact' | 'keep'>('skipExact');
  const [busy, setBusy] = useState<'preview' | 'apply' | null>(null);
  const [result, setResult] = useState<GenerateApplyResponse | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchGenerateOptions();
      setData(fresh);
      setError(null);
      setDedupe(fresh.config.generation.dedupe);
      setSetsText(fresh.config.generation.sets.join(','));
      if (!fresh.ce.available) {
        setSources((s) => ({ ...s, ce: false }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const buildOptions = useCallback(
    (deletes: string[]): GenerateOptions => {
      const paramsByTemplate: Record<string, Record<string, boolean | number | string>> =
        {};
      for (const [key, raw] of Object.entries(paramText)) {
        if (raw === '') continue;
        const [templateId, name] = key.split('::');
        if (templateId === undefined || name === undefined) continue;
        const tpl = data?.templates.find((x) => x.id === templateId);
        const param = tpl?.parameters.find((p) => p.name === name);
        const value =
          param?.type === 'number' || param?.type === 'integer'
            ? Number(raw)
            : param?.type === 'boolean'
              ? raw === 'true'
              : raw;
        paramsByTemplate[templateId] = {
          ...(paramsByTemplate[templateId] ?? {}),
          [name]: value,
        };
      }
      const sets = setsText.split(',').map((s) => s.trim()).filter((s) => s !== '');
      return {
        sources,
        ...(templateIds.length > 0 ? { templateIds } : {}),
        ...(equipmentIds.length > 0 ? { equipmentIds } : {}),
        ...(sequenceIds.length > 0 ? { sequenceIds } : {}),
        paramsByTemplate,
        ...(sets.length > 0 ? { sets } : {}),
        dedupe,
        destination,
        deletePaths: deletes,
      };
    },
    [data, dedupe, destination, equipmentIds, paramText, sequenceIds, setsText, sources, templateIds],
  );

  const runPreview = useCallback(
    async (deletes: string[]): Promise<GeneratePreviewResponse | null> => {
      setBusy('preview');
      setPreviewError(null);
      try {
        const fresh = await previewGenerate(buildOptions(deletes));
        setPreview(fresh);
        return fresh;
      } catch (err) {
        setPreview(null);
        setPreviewError(err instanceof Error ? err.message : String(err));
        return null;
      } finally {
        setBusy(null);
      }
    },
    [buildOptions],
  );

  async function runApply(): Promise<void> {
    setBusy('apply');
    setApplyError(null);
    setResult(null);
    try {
      const options = buildOptions(deletePaths);
      const fresh = await previewGenerate(options);
      setPreview(fresh);
      const applied = await applyGenerate({
        options,
        token: fresh.token,
        overwrite,
        delete: deletePaths,
      });
      setResult(applied);
      await reload();
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  const duplicates = useMemo(
    () => preview?.tests.filter((x) => x.status === 'duplicate-skipped') ?? [],
    [preview],
  );
  const selectedFile = preview?.files.find((f) => f.path === selectedPath);

  const sourceLabel = (id: string): string =>
    t(lang, `verify.generate.source${id.charAt(0).toUpperCase()}${id.slice(1)}`);

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-generate-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.generate.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.generate.subtitle')}</p>
      {!canApply && (
        <p className="mt-2 text-sm" data-testid="verify-generate-role-note">
          {t(lang, 'verify.generate.engineerOnly')}
        </p>
      )}

      {data === null && error === null && (
        <p role="status" data-testid="verify-generate-loading" className="mt-3">
          {t(lang, 'verify.generate.loading')}
        </p>
      )}
      {error !== null && (
        <div data-testid="verify-generate-error" className="mt-3">
          <p role="alert">
            {t(lang, 'verify.generate.error')}: {error}
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded border border-line px-4"
            onClick={() => void reload()}
          >
            {t(lang, 'verify.generate.retry')}
          </button>
        </div>
      )}

      {data !== null && (
        <>
          <ol className="mt-4 flex flex-wrap gap-2" data-testid="verify-generate-steps">
            {[1, 2, 3, 4].map((n) => (
              <li key={n}>
                <button
                  type="button"
                  data-testid={`verify-generate-step-${String(n)}`}
                  aria-current={step === n ? 'step' : undefined}
                  className={`min-h-11 rounded border border-line px-3 ${step === n ? 'font-bold' : ''}`}
                  onClick={() => {
                    setStep(n);
                    if (n === 3) void runPreview(deletePaths);
                  }}
                >
                  {t(lang, `verify.generate.step${String(n)}`)}
                </button>
              </li>
            ))}
          </ol>

          {step === 1 && (
            <div data-testid="verify-generate-step1" className="mt-4">
              <div className="flex flex-col gap-2">
                {data.sources.map((source) => {
                  const key =
                    source.id === 'template'
                      ? 'templates'
                      : source.id === 'sequence'
                        ? 'sequences'
                        : source.id === 'ce'
                          ? 'ce'
                          : null;
                  return (
                    <label key={source.id} className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        data-testid={`verify-source-${source.id}`}
                        disabled={!source.available || key === null}
                        checked={key !== null && sources[key]}
                        onChange={(e) => {
                          if (key !== null) {
                            setSources((s) => ({ ...s, [key]: e.target.checked }));
                          }
                        }}
                      />
                      <span>
                        {sourceLabel(source.id)}
                        {!source.available && (
                          <span
                            data-testid={`verify-source-unavailable-${source.id}`}
                            className="ml-2 rounded border border-line px-2 py-0.5 text-xs"
                          >
                            {t(lang, 'verify.generate.unavailable')} ·{' '}
                            {t(lang, 'verify.generate.opensAt')} {source.phase}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
              {data.ce.available && (
                <p className="mt-2 text-sm" data-testid="verify-generate-ce-info">
                  {t(lang, 'verify.generate.ceInfo')}: {data.ce.path} ·{' '}
                  {String(data.ce.cells)} {t(lang, 'verify.generate.ceCells')}
                </p>
              )}
              <h2 className="mt-4 font-bold">{t(lang, 'verify.generate.equipment')}</h2>
              <div className="mt-2 flex max-h-48 flex-wrap gap-2 overflow-y-auto">
                {data.equipment.map((eq) => (
                  <label key={eq.id} className="flex min-h-11 items-center gap-1 text-sm">
                    <input
                      type="checkbox"
                      data-testid={`verify-equipment-${eq.id}`}
                      checked={equipmentIds.includes(eq.id)}
                      onChange={() => { setEquipmentIds((list) => toggle(list, eq.id)); }}
                    />
                    {eq.id} ({eq.model})
                  </label>
                ))}
              </div>
              {data.manifest.drift.length > 0 && (
                <div className="mt-4" data-testid="verify-generate-drift">
                  <h2 className="font-bold">{t(lang, 'verify.generate.manifestDrift')}</h2>
                  <ul className="mt-1 text-sm">
                    {data.manifest.drift.map((d) => (
                      <li key={d.path}>
                        {d.status} {d.path}
                        {d.reason !== undefined ? ` — ${d.reason}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div data-testid="verify-generate-step2" className="mt-4">
              <h2 className="font-bold">{t(lang, 'verify.generate.templates')}</h2>
              <div className="mt-2 max-h-72 overflow-y-auto">
                {data.templates.map((tpl) => (
                  <div key={tpl.id} className="py-1">
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        data-testid={`verify-gen-template-${tpl.id}`}
                        disabled={tpl.unavailable !== undefined}
                        checked={templateIds.includes(tpl.id)}
                        onChange={() => { setTemplateIds((list) => toggle(list, tpl.id)); }}
                      />
                      <span>
                        {tpl.title[lang]} ({tpl.id})
                        {tpl.unavailable !== undefined && (
                          <span className="ml-2 rounded border border-line px-2 py-0.5 text-xs">
                            {t(lang, 'verify.generate.unavailable')} ·{' '}
                            {t(lang, 'verify.generate.opensAt')} {tpl.unavailable.phase}
                          </span>
                        )}
                      </span>
                    </label>
                    {templateIds.includes(tpl.id) &&
                      tpl.parameters.map((param) => (
                        <label
                          key={param.name}
                          className="ml-8 flex items-center gap-2 text-sm"
                        >
                          {t(lang, 'verify.generate.param')} {param.name} ({param.type})
                          <input
                            data-testid={`verify-gen-param-${tpl.id}-${param.name}`}
                            className="min-h-11 rounded border border-line bg-transparent px-2"
                            value={paramText[`${tpl.id}::${param.name}`] ?? ''}
                            placeholder={
                              param.default !== undefined ? String(param.default) : ''
                            }
                            onChange={(e) => {
                              setParamText((prev) => ({
                                ...prev,
                                [`${tpl.id}::${param.name}`]: e.target.value,
                              }));
                            }}
                          />
                        </label>
                      ))}
                  </div>
                ))}
              </div>
              <h2 className="mt-4 font-bold">{t(lang, 'verify.generate.sequences')}</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.sequences.map((seq) => (
                  <label key={seq.id} className="flex min-h-11 items-center gap-1 text-sm">
                    <input
                      type="checkbox"
                      data-testid={`verify-gen-sequence-${seq.id}`}
                      checked={sequenceIds.includes(seq.id)}
                      onChange={() => { setSequenceIds((list) => toggle(list, seq.id)); }}
                    />
                    {seq.id}
                    {!seq.bound && (
                      <span className="rounded border border-line px-2 py-0.5 text-xs">
                        {t(lang, 'verify.generate.unboundBadge')}
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div data-testid="verify-generate-step3" className="mt-4">
              <button
                type="button"
                data-testid="verify-generate-preview"
                className="min-h-11 rounded border border-line px-4"
                disabled={busy !== null}
                onClick={() => void runPreview(deletePaths)}
              >
                {busy === 'preview'
                  ? t(lang, 'verify.generate.previewing')
                  : t(lang, 'verify.generate.preview')}
              </button>
              {previewError !== null && (
                <p role="alert" className="mt-2 text-sm" data-testid="verify-generate-preview-error">
                  {t(lang, 'verify.generate.previewError')}: {previewError}
                </p>
              )}
              {preview !== null && (
                <>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-sm" data-testid="verify-generate-files">
                      <thead>
                        <tr>
                          <th className="py-2 pr-3">{t(lang, 'verify.generate.colPath')}</th>
                          <th className="py-2 pr-3">{t(lang, 'verify.generate.colStatus')}</th>
                          <th className="py-2 pr-3">{t(lang, 'verify.generate.colTests')}</th>
                          <th className="py-2">{t(lang, 'verify.generate.colTick')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.files.map((file) => (
                          <tr key={file.path} data-testid={`verify-gen-file-${file.path}`}>
                            <td className="py-2 pr-3">
                              <button
                                type="button"
                                className="min-h-11 text-left underline-offset-2 hover:underline"
                                onClick={() => { setSelectedPath(file.path); }}
                              >
                                {file.path}
                              </button>
                              {file.reason !== undefined && (
                                <div className="text-xs">{file.reason}</div>
                              )}
                            </td>
                            <td className="py-2 pr-3">{file.status}</td>
                            <td className="py-2 pr-3">{String(file.testIds.length)}</td>
                            <td className="py-2">
                              {(file.status === 'stale' ||
                                file.status === 'hand-edit' ||
                                file.status === 'conflict') && (
                                <label className="flex min-h-11 items-center gap-1">
                                  <input
                                    type="checkbox"
                                    data-testid={`verify-gen-overwrite-${file.path}`}
                                    checked={overwrite.includes(file.path)}
                                    onChange={() => {
                                      setOverwrite((list) => toggle(list, file.path));
                                    }}
                                  />
                                  {t(lang, 'verify.generate.tickOverwrite')}
                                </label>
                              )}
                              {(file.status === 'orphan' ||
                                file.status === 'superseded') && (
                                <label className="flex min-h-11 items-center gap-1">
                                  <input
                                    type="checkbox"
                                    data-testid={`verify-gen-delete-${file.path}`}
                                    checked={deletePaths.includes(file.path)}
                                    onChange={() => {
                                      const next = toggle(deletePaths, file.path);
                                      setDeletePaths(next);
                                      void runPreview(next);
                                    }}
                                  />
                                  {t(lang, 'verify.generate.tickDelete')}
                                </label>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {selectedFile?.yaml !== undefined && (
                    <div className="mt-3">
                      <h2 className="font-bold">{t(lang, 'verify.generate.diff')}</h2>
                      <pre
                        className="mt-1 max-h-96 overflow-auto rounded border border-line p-3 text-xs"
                        data-testid="verify-generate-yaml"
                      >
                        {selectedFile.yaml}
                      </pre>
                    </div>
                  )}
                  {duplicates.length > 0 && (
                    <div className="mt-3" data-testid="verify-generate-duplicates">
                      <h2 className="font-bold">{t(lang, 'verify.generate.duplicates')}</h2>
                      <ul className="mt-1 text-sm">
                        {duplicates.map((dup) => (
                          <li key={`${dup.path}:${dup.id}`}>
                            {dup.id} ≈ {dup.duplicateOf}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {preview.unbound.length > 0 && (
                    <div className="mt-3" data-testid="verify-generate-unbound">
                      <h2 className="font-bold">{t(lang, 'verify.generate.unbound')}</h2>
                      <ul className="mt-1 text-sm">
                        {preview.unbound.map((u) => (
                          <li key={`${u.source}:${u.subject}:${u.code}`}>
                            {u.code} {u.subject}: {u.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="mt-3" data-testid="verify-generate-coverage-delta">
                    <h2 className="font-bold">{t(lang, 'verify.generate.coverageDelta')}</h2>
                    <ul className="mt-1 text-sm">
                      {preview.coverageDelta.map((delta) => (
                        <li key={delta.kind}>
                          {delta.kind}: {String(delta.beforeProjected)} →{' '}
                          {String(delta.afterProjected)}/{String(delta.total)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {preview.diagnostics.length > 0 && (
                    <div className="mt-3" data-testid="verify-generate-diagnostics">
                      <h2 className="font-bold">{t(lang, 'verify.generate.diagnostics')}</h2>
                      <ul className="mt-1 text-sm">
                        {preview.diagnostics.map((d) => (
                          <li key={`${d.code}:${d.message}`}>
                            {d.severity} {d.code}: {d.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {step === 4 && (
            <div data-testid="verify-generate-step4" className="mt-4">
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'verify.generate.destination')}
                <select
                  data-testid="verify-generate-destination"
                  className="min-h-11 rounded border border-line bg-transparent px-2"
                  value={destination}
                  onChange={(e) => {
                    setDestination(e.target.value === 'manual' ? 'manual' : 'generated');
                  }}
                >
                  <option value="generated">
                    {t(lang, 'verify.generate.destinationGenerated')}
                  </option>
                  <option value="manual">
                    {t(lang, 'verify.generate.destinationManual')}
                  </option>
                </select>
              </label>
              <label className="mt-3 flex flex-col gap-1 text-sm">
                {t(lang, 'verify.generate.sets')}
                <input
                  data-testid="verify-generate-sets"
                  className="min-h-11 rounded border border-line bg-transparent px-2"
                  value={setsText}
                  onChange={(e) => { setSetsText(e.target.value); }}
                />
              </label>
              <label className="mt-3 flex flex-col gap-1 text-sm">
                {t(lang, 'verify.generate.dedupe')}
                <select
                  data-testid="verify-generate-dedupe"
                  className="min-h-11 rounded border border-line bg-transparent px-2"
                  value={dedupe}
                  onChange={(e) => {
                    setDedupe(e.target.value === 'keep' ? 'keep' : 'skipExact');
                  }}
                >
                  <option value="skipExact">skipExact</option>
                  <option value="keep">keep</option>
                </select>
              </label>
              <button
                type="button"
                data-testid="verify-generate-apply"
                className="mt-4 min-h-11 rounded border border-line px-4 font-bold"
                disabled={!canApply || busy !== null}
                onClick={() => void runApply()}
              >
                {busy === 'apply'
                  ? t(lang, 'verify.generate.applying')
                  : t(lang, 'verify.generate.apply')}
              </button>
              {applyError !== null && (
                <p role="alert" className="mt-2 text-sm" data-testid="verify-generate-apply-error">
                  {t(lang, 'verify.generate.applyError')}: {applyError}
                </p>
              )}
              {result !== null && (
                <div className="mt-3 text-sm" data-testid="verify-generate-result">
                  <p>
                    {t(lang, 'verify.generate.written')}: {String(result.written.length)} ·{' '}
                    {t(lang, 'verify.generate.deleted')}: {String(result.deleted.length)} ·{' '}
                    {t(lang, 'verify.generate.skipped')}: {String(result.skipped.length)}
                  </p>
                  <ul className="mt-1">
                    {result.written.map((path) => (
                      <li key={path}>written {path}</li>
                    ))}
                    {result.deleted.map((path) => (
                      <li key={path}>deleted {path}</li>
                    ))}
                    {result.skipped.map((path) => (
                      <li key={path}>skipped {path}</li>
                    ))}
                  </ul>
                  {result.diagnostics.length > 0 && (
                    <ul className="mt-2">
                      {result.diagnostics.map((d) => (
                        <li key={`${d.code}:${d.message}`}>
                          {d.severity} {d.code}: {d.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="mt-6 flex gap-2">
            <button
              type="button"
              data-testid="verify-generate-back"
              className="min-h-11 rounded border border-line px-4"
              disabled={step <= 1}
              onClick={() => { setStep((s) => Math.max(1, s - 1)); }}
            >
              {t(lang, 'verify.generate.back')}
            </button>
            <button
              type="button"
              data-testid="verify-generate-next"
              className="min-h-11 rounded border border-line px-4"
              disabled={step >= 4}
              onClick={() => {
                const next = Math.min(4, step + 1);
                setStep(next);
                if (next === 3) void runPreview(deletePaths);
              }}
            >
              {t(lang, 'verify.generate.next')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
