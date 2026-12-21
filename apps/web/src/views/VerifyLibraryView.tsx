// Màn `/p/:p/verify/library` — @vcs/web (M6 §9.1, P6.3.1): cây/lọc
// danh mục + bảng mẫu (tên/loại/mức/nguồn/version-hash/áp dụng N thiết
// bị), chi tiết + tham số, preview expand DSL M3, sao chép vào
// scenarios/*.yaml (chỉ engineer, etag 409 hiện nguyên VF-*), sets truy
// vấn tag. Mẫu chưa khả dụng hiện badge + phase, preview/copy disabled.
// Đủ trạng thái loading/error/empty/data; server ép quyền §3.4.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ScenarioTemplateSummary } from '@vcs/schemas';
import {
  copyScenario,
  fetchScenarioLibrary,
  previewScenario,
  type ScenarioLibraryResponse,
  type ScenarioPreviewResponse,
} from '../api/verify-library.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';

function unique(values: string[]): string[] {
  return [...new Set(values)].sort();
}

export default function VerifyLibraryView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canCopy = role === 'engineer';
  const [data, setData] = useState<ScenarioLibraryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState('');
  const [severity, setSeverity] = useState('');
  const [source, setSource] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [equipmentId, setEquipmentId] = useState('');
  const [paramText, setParamText] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ScenarioPreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'preview' | 'copy' | null>(null);
  const [copyId, setCopyId] = useState('');
  const [copyResult, setCopyResult] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchScenarioLibrary();
      setData(fresh);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const templates = useMemo(() => data?.templates ?? [], [data]);
  const filtered = useMemo(
    () =>
      templates.filter(
        (tpl) =>
          (category === '' || tpl.category === category) &&
          (tag === '' || tpl.tags.includes(tag)) &&
          (severity === '' || tpl.severity === severity) &&
          (source === '' || tpl.source === source),
      ),
    [templates, category, tag, severity, source],
  );
  const selected: ScenarioTemplateSummary | undefined = templates.find(
    (tpl) => tpl.id === selectedId,
  );

  function select(tpl: ScenarioTemplateSummary): void {
    setSelectedId(tpl.id);
    setEquipmentId(tpl.applicableEquipment[0] ?? '');
    setParamText({});
    setPreview(null);
    setPreviewError(null);
    setCopyResult(null);
    setCopyError(null);
    setCopyId('');
  }

  async function runPreview(): Promise<void> {
    if (selected === undefined) return;
    setBusy('preview');
    setPreviewError(null);
    try {
      const params: Record<string, boolean | number | string> = {};
      for (const p of selected.parameters) {
        const raw = paramText[p.name];
        if (raw === undefined || raw === '') continue;
        if (p.type === 'number' || p.type === 'integer') params[p.name] = Number(raw);
        else if (p.type === 'boolean') params[p.name] = raw === 'true';
        else params[p.name] = raw;
      }
      const result = await previewScenario({
        templateId: selected.id,
        ...(equipmentId !== '' ? { equipmentId } : {}),
        ...(selected.generates === 'perSequence' && (paramText['sequenceId'] ?? '') !== ''
          ? { sequenceId: paramText['sequenceId'] }
          : {}),
        ...(Object.keys(params).length > 0 ? { params } : {}),
      });
      setPreview(result);
    } catch (err) {
      setPreview(null);
      setPreviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function runCopy(): Promise<void> {
    if (selected === undefined) return;
    setBusy('copy');
    setCopyError(null);
    setCopyResult(null);
    try {
      const result = await copyScenario({
        templateId: selected.id,
        ...(copyId.trim() !== '' ? { newId: copyId.trim() } : {}),
      });
      setCopyResult(`${t(lang, 'verify.library.copied')} ${result.path} (${result.id})`);
      await reload();
    } catch (err) {
      setCopyError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const filterSelect = (
    labelKey: Parameters<typeof t>[1],
    value: string,
    setValue: (v: string) => void,
    options: string[],
    testId: string,
  ) => (
    <label className="flex flex-col gap-1 text-sm">
      {t(lang, labelKey)}
      <select
        data-testid={testId}
        className="min-h-11 rounded border border-line bg-transparent px-2"
        value={value}
        onChange={(e) => { setValue(e.target.value); }}
      >
        <option value="">{t(lang, 'verify.library.all')}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-library-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.library.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.library.subtitle')}</p>

      {data === null && error === null && (
        <p role="status" data-testid="verify-library-loading" className="mt-3">
          {t(lang, 'verify.library.loading')}
        </p>
      )}
      {error !== null && (
        <div data-testid="verify-library-error" className="mt-3">
          <p role="alert">
            {t(lang, 'verify.library.error')}: {error}
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded border border-line px-4"
            onClick={() => void reload()}
          >
            {t(lang, 'verify.library.retry')}
          </button>
        </div>
      )}

      {data !== null && (
        <>
          <div className="mt-4 flex flex-wrap gap-3">
            {filterSelect(
              'verify.library.filterCategory',
              category,
              setCategory,
              unique(templates.map((tpl) => tpl.category)),
              'verify-filter-category',
            )}
            {filterSelect(
              'verify.library.filterTag',
              tag,
              setTag,
              unique(templates.flatMap((tpl) => tpl.tags)),
              'verify-filter-tag',
            )}
            {filterSelect(
              'verify.library.filterSeverity',
              severity,
              setSeverity,
              unique(templates.map((tpl) => tpl.severity)),
              'verify-filter-severity',
            )}
            {filterSelect(
              'verify.library.filterSource',
              source,
              setSource,
              unique(templates.map((tpl) => tpl.source)),
              'verify-filter-source',
            )}
          </div>

          {filtered.length === 0 ? (
            <p data-testid="verify-library-empty" className="mt-4">
              {t(lang, 'verify.library.empty')}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="verify-library-table">
                <thead>
                  <tr>
                    <th className="py-2 pr-3">{t(lang, 'verify.library.colName')}</th>
                    <th className="py-2 pr-3">{t(lang, 'verify.library.colCategory')}</th>
                    <th className="py-2 pr-3">{t(lang, 'verify.library.colSeverity')}</th>
                    <th className="py-2 pr-3">{t(lang, 'verify.library.colSource')}</th>
                    <th className="py-2 pr-3">{t(lang, 'verify.library.colVersion')}</th>
                    <th className="py-2">{t(lang, 'verify.library.colApplicable')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((tpl) => (
                    <tr
                      key={tpl.id}
                      className={tpl.id === selectedId ? 'bg-black/5 dark:bg-white/10' : undefined}
                    >
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          data-testid={`verify-template-${tpl.id}`}
                          className="min-h-11 text-left underline-offset-2 hover:underline"
                          onClick={() => { select(tpl); }}
                        >
                          {tpl.title[lang]} <span>({tpl.id})</span>
                        </button>
                        {tpl.unavailable !== undefined && (
                          <span
                            data-testid={`verify-unavailable-${tpl.id}`}
                            className="ml-2 rounded border border-line px-2 py-0.5 text-xs"
                          >
                            {t(lang, 'verify.library.unavailable')} ·{' '}
                            {t(lang, 'verify.library.opensAt')} {tpl.unavailable.phase}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3">{tpl.category}</td>
                      <td className="py-2 pr-3">{tpl.severity}</td>
                      <td className="py-2 pr-3">{tpl.source}</td>
                      <td className="py-2 pr-3">
                        v{tpl.version} #{tpl.hash.slice(0, 8)}
                      </td>
                      <td className="py-2">
                        {tpl.applicableEquipment.length} {t(lang, 'verify.library.devices')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selected !== undefined && (
            <div className="mt-6 rounded border border-line p-4" data-testid="verify-library-detail">
              <h2 className="font-bold">
                {t(lang, 'verify.library.detail')}: {selected.title[lang]} ({selected.id})
              </h2>
              {selected.description !== undefined && (
                <p className="mt-1 text-sm">{selected.description[lang]}</p>
              )}
              {selected.generates === 'perSequence' && (
                <p role="status" className="mt-2 text-sm" data-testid="verify-detail-persequence">
                  {t(lang, 'verify.library.perSequenceNote')}
                </p>
              )}
              {selected.unavailable !== undefined && (
                <p role="status" className="mt-2 text-sm" data-testid="verify-detail-unavailable">
                  {t(lang, 'verify.library.unavailable')} · {t(lang, 'verify.library.opensAt')}{' '}
                  {selected.unavailable.phase} — {selected.unavailable.reason[lang]}
                </p>
              )}
              <p className="mt-2 text-sm">
                {t(lang, 'verify.library.applicability')}: models [
                {selected.applicability.models.join(', ')}]
                {selected.applicability.rolesRequired.length > 0 &&
                  ` · roles [${selected.applicability.rolesRequired.join(', ')}]`}
                {selected.applicability.where !== undefined &&
                  ` · where ${selected.applicability.where}`}
              </p>
              {selected.derivedFrom !== undefined && (
                <p className="mt-1 text-sm">
                  {t(lang, 'verify.library.derivedFrom')} {selected.derivedFrom.id} v
                  {selected.derivedFrom.version} #{selected.derivedFrom.hash.slice(0, 8)}
                </p>
              )}
              <h3 className="mt-3 font-semibold">{t(lang, 'verify.library.parameters')}</h3>
              {selected.parameters.length === 0 ? (
                <p className="text-sm">{t(lang, 'verify.library.noParameters')}</p>
              ) : (
                <div className="mt-1 flex flex-wrap gap-3">
                  {selected.parameters.map((p) => (
                    <label key={p.name} className="flex flex-col gap-1 text-sm">
                      {p.name} ({p.type}
                      {p.required ? `, ${t(lang, 'verify.library.required')}` : ''}
                      {p.default !== undefined ? `, = ${String(p.default)}` : ''})
                      <input
                        data-testid={`verify-param-${p.name}`}
                        className="min-h-11 rounded border border-line bg-transparent px-2"
                        value={paramText[p.name] ?? ''}
                        onChange={(e) => { setParamText((prev) => ({ ...prev, [p.name]: e.target.value })); }
                        }
                      />
                    </label>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  {t(lang, 'verify.library.equipment')}
                  <select
                    data-testid="verify-equipment"
                    className="min-h-11 rounded border border-line bg-transparent px-2"
                    value={equipmentId}
                    onChange={(e) => { setEquipmentId(e.target.value); }}
                    disabled={selected.unavailable !== undefined}
                  >
                    <option value="">—</option>
                    {selected.applicableEquipment.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  data-testid="verify-preview-button"
                  className="min-h-11 rounded border border-line px-4 disabled:opacity-50"
                  disabled={
                    selected.unavailable !== undefined ||
                    busy !== null ||
                    (selected.generates === 'perSequence'
                      ? (paramText['sequenceId'] ?? '') === ''
                      : equipmentId === '')
                  }
                  onClick={() => void runPreview()}
                >
                  {busy === 'preview'
                    ? t(lang, 'verify.library.previewing')
                    : t(lang, 'verify.library.preview')}
                </button>
                <label className="flex flex-col gap-1 text-sm">
                  {t(lang, 'verify.library.copyId')}
                  <input
                    data-testid="verify-copy-id"
                    className="min-h-11 rounded border border-line bg-transparent px-2"
                    value={copyId}
                    onChange={(e) => { setCopyId(e.target.value); }}
                    disabled={selected.unavailable !== undefined || selected.generates === 'perSequence' || !canCopy}
                  />
                </label>
                <button
                  type="button"
                  data-testid="verify-copy-button"
                  className="min-h-11 rounded border border-line px-4 disabled:opacity-50"
                  disabled={selected.unavailable !== undefined || selected.generates === 'perSequence' || !canCopy || busy !== null}
                  onClick={() => void runCopy()}
                >
                  {busy === 'copy'
                    ? t(lang, 'verify.library.copying')
                    : t(lang, 'verify.library.copy')}
                </button>
              </div>
              {!canCopy && (
                <p className="mt-2 text-sm">{t(lang, 'verify.library.copyReadOnly')}</p>
              )}
              <div className="mt-2">
                <button
                  type="button"
                  data-testid="verify-apply-to-generate"
                  className="min-h-11 rounded border border-line px-4 disabled:opacity-50"
                  disabled={selected.unavailable !== undefined}
                  onClick={() => {
                    if (projectId !== null) {
                      const q = new URLSearchParams({ template: selected.id });
                      if (equipmentId !== '') q.set('equipment', equipmentId);
                      window.location.assign(
                        `/p/${projectId}/verify/generate?${q.toString()}`,
                      );
                    }
                  }}
                >
                  {t(lang, 'verify.library.applyTo')}
                </button>
                <button
                  type="button"
                  data-testid="verify-open-builder"
                  className="ml-2 min-h-11 rounded border border-line px-4"
                  onClick={() => {
                    if (projectId !== null) {
                      window.location.assign(`/p/${projectId}/verify/builder`);
                    }
                  }}
                >
                  {t(lang, 'verify.builder.openInBuilder')}
                </button>
              </div>
              {copyResult !== null && (
                <p role="status" data-testid="verify-copy-result" className="mt-2 text-sm">
                  {copyResult}
                </p>
              )}
              {copyError !== null && (
                <p role="alert" data-testid="verify-copy-error" className="mt-2 text-sm">
                  {copyError}
                </p>
              )}
              {previewError !== null && (
                <p role="alert" data-testid="verify-preview-error" className="mt-2 text-sm">
                  {previewError}
                </p>
              )}
              {preview !== null && (
                <div className="mt-4" data-testid="verify-preview-result">
                  <h3 className="font-semibold">
                    {t(lang, 'verify.library.previewTests')} ({preview.tests.length})
                  </h3>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {preview.tests.map((test) => (
                      <li key={test.id}>
                        {test.id} — {test.title}
                      </li>
                    ))}
                  </ul>
                  {preview.unbound.length > 0 && (
                    <>
                      <h3 className="mt-3 font-semibold">{t(lang, 'verify.library.unbound')}</h3>
                      <ul className="mt-1 list-disc pl-5 text-sm">
                        {preview.unbound.map((u) => (
                          <li key={`${u.template}-${u.reason}`}>
                            {u.code}: {u.reason}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {preview.diagnostics.length > 0 && (
                    <ul className="mt-2 list-disc pl-5 text-sm">
                      {preview.diagnostics.map((d) => (
                        <li key={`${d.code}-${d.message}`}>
                          {d.code}: {d.message}
                        </li>
                      ))}
                    </ul>
                  )}
                  {preview.yaml !== '' && (
                    <pre
                      data-testid="verify-preview-yaml"
                      className="mt-3 max-h-96 overflow-auto rounded border border-line p-3 text-xs"
                    >
                      {preview.yaml}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="mt-6" data-testid="verify-library-sets">
            <h2 className="font-bold">
              {t(lang, 'verify.library.sets')} (
              {data.setsFromFile
                ? t(lang, 'verify.library.setsFromFile')
                : t(lang, 'verify.library.setsDefault')}
              )
            </h2>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {data.sets.map((s) => (
                <li key={s.id}>
                  {s.id}: tagsAny [{s.tagsAny.join(', ')}]
                  {s.tagsAll.length > 0 && ` tagsAll [${s.tagsAll.join(', ')}]`} —{' '}
                  {s.matchedTemplateIds.length} {t(lang, 'verify.library.setMatches')}
                </li>
              ))}
            </ul>
          </div>

          {data.diagnostics.length > 0 && (
            <div className="mt-6" data-testid="verify-library-diagnostics">
              <h2 className="font-bold">{t(lang, 'verify.library.diagnostics')}</h2>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {data.diagnostics.map((d) => (
                  <li key={`${d.code}-${d.message}`}>
                    {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
