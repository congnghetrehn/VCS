// Wizard import nguồn dùng chung — @vcs/web (M6 §7.1, P6.1.2): mapping
// cột → preview diff/tác động ref graph → commit một giao dịch.
// Engineer mới commit; witness/instructor chỉ xem preview (server ép).
import { useCallback, useEffect, useState } from 'react';
import {
  SOURCE_TABLE_FIELDS,
  commitSource,
  previewSource,
  type SourcePreviewResponse,
  type SourceView,
} from '../api/data.js';
import { t } from '../i18n/index.js';

export interface SourceImportWizardProps {
  lang: 'vi' | 'en';
  source: SourceView;
  canWrite: boolean;
  onCommitted: () => void;
}

export function SourceImportWizard({ lang, source, canWrite, onCommitted }: SourceImportWizardProps) {
  const [preview, setPreview] = useState<SourcePreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [overwrite, setOverwrite] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = useCallback(
    async (nextMapping?: Record<string, string>, nextOverwrite?: Set<string>) => {
      setBusy(true);
      try {
        const fresh = await previewSource(source.id, {
          ...(nextMapping !== undefined ? { mapping: nextMapping } : {}),
          ...(nextOverwrite !== undefined && nextOverwrite.size > 0
            ? { overwriteManual: [...nextOverwrite] }
            : {}),
        });
        setPreview(fresh);
        setMapping(fresh.mapping);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [source.id],
  );

  useEffect(() => {
    setDone(false);
    setOverwrite(new Set());
    void load();
  }, [load]);

  const fields = SOURCE_TABLE_FIELDS[source.kind] ?? [];
  const keptManual = (preview?.changes ?? []).filter((c) => c['action'] === 'kept-manual');

  async function commit(): Promise<void> {
    if (preview === null) return;
    setBusy(true);
    try {
      await commitSource(source.id, {
        mapping,
        ...(overwrite.size > 0 ? { overwriteManual: [...overwrite] } : {}),
        expectedHash: preview.hash,
      });
      setDone(true);
      setError(null);
      onCommitted();
      await load(mapping, overwrite);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="source-wizard" className="mt-4 rounded border border-line p-4">
      <h2 className="font-bold">
        {source.name} <span className="text-muted">({source.kind} · {source.computedStatus})</span>
      </h2>
      <p className="font-mono text-sm text-muted">{source.path}</p>
      {source.kind === 'scada-tags' && (
        <p role="note" data-testid="source-scada-unverified" className="mt-2">
          {t(lang, 'sources.scadaUnverified')}
        </p>
      )}
      {preview === null && error === null && <p role="status">{t(lang, 'sources.loading')}</p>}
      {error !== null && (
        <p role="alert" data-testid="source-wizard-error">
          {error}
        </p>
      )}
      {done && (
        <p role="status" data-testid="source-wizard-done">
          {t(lang, 'sources.done')}
        </p>
      )}
      {preview !== null && (
        <>
          {fields.length > 0 && preview.headers.length > 0 && (
            <fieldset className="mt-3">
              <legend className="font-semibold">{t(lang, 'sources.mapping')}</legend>
              <p className="text-sm text-muted">{t(lang, 'sources.mappingHint')}</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {fields.map((field) => (
                  <label key={field} className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm">{field}</span>
                    <select
                      data-testid={`source-mapping-${field}`}
                      aria-label={`${t(lang, 'sources.mapping')} ${field}`}
                      className="min-h-11 rounded border border-line bg-surface px-2"
                      value={mapping[field] ?? ''}
                      disabled={!canWrite}
                      onChange={(e) => {
                        const next = Object.fromEntries(
                          Object.entries(mapping).filter(([k]) => k !== field),
                        );
                        if (e.target.value !== '') next[field] = e.target.value;
                        setMapping(next);
                        void load(next, overwrite);
                      }}
                    >
                      <option value="">{t(lang, 'sources.noColumn')}</option>
                      {preview.headers.filter(Boolean).map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <h3 className="mt-4 font-semibold">{t(lang, 'sources.summary')}</h3>
          <p data-testid="source-summary" className="font-mono text-sm">
            {Object.entries(preview.summary)
              .map(([k, v]) => `${k}=${String(v)}`)
              .join(' · ')}
          </p>
          {keptManual.length > 0 && (
            <fieldset className="mt-3">
              <legend className="font-semibold">{t(lang, 'sources.keptManual')}</legend>
              {keptManual.map((c, i) => {
                const eqId = typeof c['equipmentId'] === 'string' ? c['equipmentId'] : '';
                const param = typeof c['param'] === 'string' ? c['param'] : '';
                const key = `${eqId}:${param}`;
                return (
                  <label key={`${key}-${String(i)}`} className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      data-testid={`source-overwrite-${key}`}
                      disabled={!canWrite}
                      checked={overwrite.has(key)}
                      onChange={(e) => {
                        const next = new Set(overwrite);
                        if (e.target.checked) next.add(key);
                        else next.delete(key);
                        setOverwrite(next);
                        void load(mapping, next);
                      }}
                    />
                    <span className="font-mono text-sm">
                      {key}: {JSON.stringify(c['from'])} → {JSON.stringify(c['to'])}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}
          <h3 className="mt-4 font-semibold">{t(lang, 'sources.diff')}</h3>
          <div data-testid="source-diff">
            {preview.files.map((f) => (
              <details key={f.file} open>
                <summary className="font-mono text-sm">
                  {f.file} (+{String(f.addedLines)}/-{String(f.removedLines)})
                </summary>
                <pre tabIndex={0} className="mt-1 max-h-96 overflow-auto rounded bg-surface-2 p-2 text-xs">{f.diff}</pre>
              </details>
            ))}
          </div>
          <h3 className="mt-4 font-semibold">{t(lang, 'sources.impact')}</h3>
          <ul data-testid="source-impact" className="font-mono text-sm">
            {preview.impact.entities.map((e) => (
              <li key={`${e.kind}:${e.id}`}>
                {e.kind} {e.id} — {String(e.usedBy)} ({e.files.join(', ')})
              </li>
            ))}
            <li>{preview.impact.affectedFiles.join(', ')}</li>
          </ul>
          {preview.diagnostics.length > 0 && (
            <>
              <h3 className="mt-4 font-semibold">{t(lang, 'sources.diagnostics')}</h3>
              <ul data-testid="source-diagnostics">
                {preview.diagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    <strong>{d.code}</strong> {d.message}
                  </li>
                ))}
              </ul>
            </>
          )}
          {canWrite ? (
            <button
              type="button"
              data-testid="source-commit"
              className="mt-4 min-h-11 rounded border border-line px-4 font-semibold disabled:opacity-50"
              disabled={busy || preview.blocked}
              onClick={() => void commit()}
            >
              {source.lastImportAt !== undefined ? t(lang, 'sources.reimport') : t(lang, 'sources.commit')}
            </button>
          ) : (
            <p className="mt-4 text-muted">{t(lang, 'sources.readonly')}</p>
          )}
        </>
      )}
    </div>
  );
}
