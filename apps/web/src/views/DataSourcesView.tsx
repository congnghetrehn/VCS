// Màn `/p/:p/data/sources` — @vcs/web (M6 §7.1, P6.1.2): sổ nguồn +
// trạng thái stale/error tính lại, thêm nguồn (dialog cảnh báo dữ liệu
// khách, ≤50MB), gợi ý legacy một bấm, wizard mapping/diff/tác động.
// Đủ 4 trạng thái loading/error/empty/data; server ép quyền OQ-487.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addSource,
  deleteSource,
  fetchSources,
  registerLegacySource,
  type SourceKind,
  type SourceListResponse,
  type SourceView,
} from '../api/data.js';
import { SourceImportWizard } from '../components/SourceImportWizard.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';

const KINDS: SourceKind[] = [
  'io-list',
  'ce-matrix',
  'tia-export',
  'motor-list',
  'instrument-list',
  'scada-tags',
];

export default function DataSourcesView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canWrite = role === 'engineer';
  const [data, setData] = useState<SourceListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SourceView | null>(null);
  const [kind, setKind] = useState<SourceKind>('motor-list');
  const [name, setName] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchSources();
      setData(fresh);
      setError(null);
      setSelected((prev) =>
        prev === null ? null : (fresh.sources.find((s) => s.id === prev.id) ?? null),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  async function upload(): Promise<void> {
    const file = fileRef.current?.files?.[0];
    if (file === undefined) return;
    try {
      const view = await addSource(kind, name !== '' ? name : file.name, file);
      setConfirmed(false);
      await reload();
      setSelected(view);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="data-sources-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'sources.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      {projectId !== null && (
        <p className="mt-2">
          <a data-testid="sources-intake-link" href={`/p/${projectId}/data/intake`}>
            {t(lang, 'intake.title')}
          </a>
        </p>
      )}
      {data === null && error === null && (
        <p role="status" data-testid="sources-loading" className="mt-3">
          {t(lang, 'sources.loading')}
        </p>
      )}
      {error !== null && (
        <div data-testid="sources-error" className="mt-3">
          <Alert level="error" lang={lang}>
            {t(lang, 'sources.error')}: {error}
          </Alert>
          <Button
            className="mt-2"
            onClick={() => void reload()}
          >
            {t(lang, 'sources.retry')}
          </Button>
        </div>
      )}
      {data !== null && (
        <>
          {data.suggestions.length > 0 && (
            <div data-testid="sources-suggestions" className="mt-4 rounded border border-line p-4">
              <h2 className="font-bold">{t(lang, 'sources.suggestions')}</h2>
              <ul className="mt-2 space-y-2">
                {data.suggestions.map((s) => (
                  <li key={s.kind} className="flex flex-wrap items-center gap-2">
                    <span>
                      {s.name} — <span className="font-mono text-sm">{s.profilePath}</span>{' '}
                      <span className="text-muted">({s.diagnostic.code})</span>
                    </span>
                    {canWrite && (
                      <Button
                        data-testid={`sources-register-${s.kind}`}
                        
                        onClick={() => {
                          void registerLegacySource(s.kind)
                            .then(async (view) => {
                              await reload();
                              setSelected(view);
                            })
                            .catch((err: unknown) => {
                              setError(err instanceof Error ? err.message : String(err));
                            });
                        }}
                      >
                        {t(lang, 'sources.register')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {canWrite ? (
            <form
              className="mt-4 rounded border border-line p-4"
              data-testid="sources-add"
              onSubmit={(e) => {
                e.preventDefault();
                void upload();
              }}
            >
              <h2 className="font-bold">{t(lang, 'sources.add')}</h2>
              <p role="note" className="mt-1 text-sm">
                {t(lang, 'sources.customerWarning')}
              </p>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1">
                  {t(lang, 'sources.kind')}
                  <select
                    data-testid="sources-kind"
                    className={inputClassName}
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value as SourceKind);
                    }}
                  >
                    {KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  {t(lang, 'sources.name')}
                  <input
                    data-testid="sources-name"
                    className={inputClassName}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                    }}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  {t(lang, 'sources.file')}
                  <input
                    ref={fileRef}
                    type="file"
                    data-testid="sources-file"
                    accept=".csv,.xlsx,.xml"
                    className="min-h-11"
                  />
                </label>
              </div>
              <label className="mt-2 flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  data-testid="sources-confirm"
                  checked={confirmed}
                  onChange={(e) => {
                    setConfirmed(e.target.checked);
                  }}
                />
                {t(lang, 'sources.confirmUpload')}
              </label>
              <Button
                type="submit"
                data-testid="sources-upload"
                
                disabled={!confirmed}
              >
                {t(lang, 'sources.upload')}
              </Button>
            </form>
          ) : (
            <p className="mt-3 text-muted">{t(lang, 'sources.readonly')}</p>
          )}
          {data.sources.length === 0 ? (
            <p data-testid="sources-empty" className="mt-4">
              {t(lang, 'sources.empty')}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table data-testid="sources-table" className="w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th className="border-b border-line px-2 py-2">{t(lang, 'sources.name')}</th>
                    <th className="border-b border-line px-2 py-2">{t(lang, 'sources.kind')}</th>
                    <th className="border-b border-line px-2 py-2">{t(lang, 'sources.status')}</th>
                    <th className="border-b border-line px-2 py-2">{t(lang, 'sources.path')}</th>
                    <th className="border-b border-line px-2 py-2">{t(lang, 'sources.lastImport')}</th>
                    <th className="border-b border-line px-2 py-2">{t(lang, 'sources.targets')}</th>
                    <th className="border-b border-line px-2 py-2" aria-label={t(lang, 'sources.preview')} />
                  </tr>
                </thead>
                <tbody>
                  {data.sources.map((s) => (
                    <tr key={s.id} data-testid={`source-row-${s.id}`}>
                      <td className="border-b border-line px-2 py-2">{s.name}</td>
                      <td className="border-b border-line px-2 py-2">{s.kind}</td>
                      <td className="border-b border-line px-2 py-2" data-testid={`source-status-${s.id}`}>
                        {s.computedStatus}
                        {s.diagnostics.map((d) => (
                          <span key={d.code} className="block text-sm text-muted">
                            {d.code}: {d.message}
                          </span>
                        ))}
                      </td>
                      <td className="border-b border-line px-2 py-2 font-mono text-sm">{s.path}</td>
                      <td className="border-b border-line px-2 py-2">
                        {s.lastImportAt ?? '—'}
                        {s.lastImportBy !== undefined ? ` (${s.lastImportBy})` : ''}
                      </td>
                      <td className="border-b border-line px-2 py-2 font-mono text-sm">
                        {s.targets.join(', ')}
                      </td>
                      <td className="border-b border-line px-2 py-2">
                        {s.kind === 'plc-archive' ? (
                          <a
                            data-testid={`source-intake-${s.id}`}
                            href={`/p/${projectId ?? ''}/data/intake`}
                          >
                            {t(lang, 'intake.title')}
                          </a>
                        ) : (
                          <>
                        <Button
                          data-testid={`source-preview-${s.id}`}
                          onClick={() => {
                            setSelected(s);
                          }}
                        >
                          {t(lang, 'sources.preview')}
                        </Button>
                        {canWrite && (
                          <Button
                            data-testid={`source-delete-${s.id}`}
                            title={t(lang, 'sources.deleteNote')}
                            className="ml-2"
                            onClick={() => {
                              void deleteSource(s.id)
                                .then(async () => {
                                  setSelected(null);
                                  await reload();
                                })
                                .catch((err: unknown) => {
                                  setError(err instanceof Error ? err.message : String(err));
                                });
                            }}
                          >
                            {t(lang, 'sources.delete')}
                          </Button>
                        )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {selected === null ? (
            data.sources.length > 0 && <p className="mt-4 text-muted">{t(lang, 'sources.select')}</p>
          ) : (
            <SourceImportWizard
              lang={lang}
              source={selected}
              canWrite={canWrite}
              onCommitted={() => {
                void reload();
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
