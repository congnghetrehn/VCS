// Library Manager — @vcs/web (P6.5.1 Q3=A): tab Đã cài / Có sẵn
// (built-in), chi tiết manifest/file/checksum/nguồn/ưu tiên, cài
// zip/thư mục, bật/tắt/gỡ lock theo dự án, tạo pack từ dự án, nâng
// cấp preview diff/impact rồi mới áp. Server ép quyền thật:
// engineer ghi, witness/instructor xem, trainee chỉ pack đã bật rút
// gọn. Chưa PKI + không marketplace ghi rõ ở subtitle/Help.
import { useCallback, useEffect, useState } from 'react';
import type {
  PackDetailDto,
  PackListDto,
  PackProjectFileDto,
  PackSummaryDto,
  PackUpgradePreviewDto,
} from '@vcs/schemas';
import {
  createPack,
  fetchPackContent,
  fetchPackDetail,
  fetchPackProjectFiles,
  fetchPacks,
  fileToBase64,
  installPack,
  packLockAction,
  upgradePackApply,
  upgradePackPreview,
} from '../api/packs.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import {
  canEnable,
  filterPacks,
  formatBytes,
  type LibrariesTab,
} from './libraries-core.js';

export default function LibrariesView(props: RouteViewProps) {
  const lang = props.lang;
  const role = useShellStore((st) => st.role);
  const canManage = role === 'engineer';
  const [list, setList] = useState<PackListDto | null>(null);
  const [tab, setTab] = useState<LibrariesTab>('installed');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<PackDetailDto | null>(null);
  const [content, setContent] = useState<{ path: string; content: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [installTarget, setInstallTarget] = useState<'workspace' | 'project'>('workspace');
  const [installDir, setInstallDir] = useState('');
  const [installFile, setInstallFile] = useState<File | null>(null);
  const [upgradeFile, setUpgradeFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PackUpgradePreviewDto | null>(null);
  const [projectFiles, setProjectFiles] = useState<PackProjectFileDto[] | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [createId, setCreateId] = useState('');
  const [createVersion, setCreateVersion] = useState('1.0.0');
  const [createTitleVi, setCreateTitleVi] = useState('');
  const [createTitleEn, setCreateTitleEn] = useState('');

  const reload = useCallback(async () => {
    setList(await fetchPacks());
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
    // Reset đồng bộ lúc bấm: reset sau fetch sẽ xóa file nâng cấp
    // người dùng vừa chọn trong lúc chờ (race e2e P6.5.1 bắt được).
    setContent(null);
    setPreview(null);
    setUpgradeFile(null);
    void run(async () => {
      setDetail(await fetchPackDetail(id));
    });
  };

  const lockAction = (pack: PackSummaryDto, action: 'enable' | 'disable' | 'remove'): void => {
    void run(async () => {
      const updated = await packLockAction(pack.id, action);
      setDetail(updated);
      setNotice(
        `${t(lang, action === 'enable' ? 'libraries.enabledOk' : action === 'disable' ? 'libraries.disabledOk' : 'libraries.removedOk')}: ${pack.id}@${updated.version}`,
      );
      await reload();
    });
  };

  const submitInstall = (): void => {
    void run(async () => {
      const input =
        installFile !== null
          ? { target: installTarget, zipBase64: await fileToBase64(installFile) }
          : { target: installTarget, dir: installDir.trim() };
      const installed = await installPack(input);
      setNotice(`${t(lang, 'libraries.installedOk')}: ${installed.id}@${installed.version}`);
      setDetail(installed);
      setTab('installed');
      await reload();
    });
  };

  const submitUpgradePreview = (): void => {
    if (detail === null || upgradeFile === null) return;
    const id = detail.id;
    void run(async () => {
      setPreview(
        await upgradePackPreview(id, { zipBase64: await fileToBase64(upgradeFile) }),
      );
    });
  };

  const submitUpgradeApply = (): void => {
    if (detail === null || preview === null) return;
    const id = detail.id;
    const hash = preview.previewHash;
    void run(async () => {
      const updated = await upgradePackApply(id, hash);
      setDetail(updated);
      setPreview(null);
      setUpgradeFile(null);
      setNotice(`${t(lang, 'libraries.upgradedOk')}: ${id}@${updated.version}`);
      await reload();
    });
  };

  const submitCreate = (): void => {
    void run(async () => {
      const created = await createPack({
        id: createId.trim(),
        version: createVersion.trim(),
        title: { vi: createTitleVi.trim(), en: createTitleEn.trim() },
        files: [...selectedFiles].sort(),
      });
      const bytes = Uint8Array.from(atob(created.zipBase64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = created.filename;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(
        `${t(lang, 'libraries.createdOk')}: ${created.filename} (${formatBytes(created.size)})`,
      );
    });
  };

  const packs = list === null ? [] : filterPacks(list.packs, tab, query);
  const restricted = list?.restricted === true;

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="libraries-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'libraries.title')}
      </h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'libraries.subtitle')}</p>
      {error !== null && (
        <div className="mt-3">
          <Alert level="error" lang={lang}>{error}</Alert>
        </div>
      )}
      {notice !== null && (
        <div className="mt-3" data-testid="libraries-notice">
          <Alert level="success" lang={lang}>{notice}</Alert>
        </div>
      )}
      {restricted && (
        <div className="mt-3">
          <Alert level="info" lang={lang}>{t(lang, 'libraries.restrictedNote')}</Alert>
        </div>
      )}
      {!canManage && !restricted && list !== null && (
        <div className="mt-3">
          <Alert level="info" lang={lang}>{t(lang, 'libraries.readonlyNote')}</Alert>
        </div>
      )}
      {list === null ? (
        <p className="mt-4 text-sm">{t(lang, 'libraries.loading')}</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={buttonClassName()}
              data-testid="libraries-tab-installed"
              aria-pressed={tab === 'installed'}
              onClick={() => {
                setTab('installed');
              }}
            >
              {t(lang, 'libraries.tab.installed')}
            </button>
            <button
              type="button"
              className={buttonClassName()}
              data-testid="libraries-tab-builtin"
              aria-pressed={tab === 'builtin'}
              onClick={() => {
                setTab('builtin');
              }}
            >
              {t(lang, 'libraries.tab.builtin')}
            </button>
            <label className="sr-only" htmlFor="libraries-search">
              {t(lang, 'libraries.search')}
            </label>
            <input
              id="libraries-search"
              className={inputClassName}
              data-testid="libraries-search"
              placeholder={t(lang, 'libraries.search')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
            <button
              type="button"
              className={buttonClassName()}
              disabled={busy}
              onClick={() => {
                void run(reload);
              }}
            >
              {t(lang, 'libraries.refresh')}
            </button>
          </div>

          {list.diagnostics.length > 0 && (
            <div className="mt-3" data-testid="libraries-diagnostics">
              <h2 className="text-sm font-bold">{t(lang, 'libraries.diagnostics')}</h2>
              <ul className="mt-1 text-sm">
                {list.diagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th scope="col" className="p-2">{t(lang, 'libraries.col.pack')}</th>
                  <th scope="col" className="p-2">{t(lang, 'libraries.col.version')}</th>
                  <th scope="col" className="p-2">{t(lang, 'libraries.col.source')}</th>
                  <th scope="col" className="p-2">{t(lang, 'libraries.col.status')}</th>
                  <th scope="col" className="p-2">{t(lang, 'libraries.col.provides')}</th>
                  <th scope="col" className="p-2">{t(lang, 'libraries.col.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {packs.map((pack) => (
                  <tr
                    key={`${pack.id}-${pack.source}-${pack.version}`}
                    className="border-t border-line"
                    data-testid={`pack-row-${pack.id}-${pack.source}`}
                  >
                    <td className="p-2">
                      <strong>{pack.id}</strong>
                      <br />
                      <span className="text-muted">{pack.title[lang]}</span>
                      {pack.winner && (
                        <>
                          <br />
                          <span className="text-muted">{t(lang, 'libraries.winner')}</span>
                        </>
                      )}
                    </td>
                    <td className="p-2">{pack.version}</td>
                    <td className="p-2">{t(lang, `libraries.source.${pack.source}`)}</td>
                    <td className="p-2">{t(lang, `libraries.status.${pack.status}`)}</td>
                    <td className="p-2">{Object.keys(pack.provides).join(', ')}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          className={buttonClassName()}
                          data-testid={`pack-detail-${pack.id}`}
                          disabled={busy}
                          onClick={() => {
                            openDetail(pack.id);
                          }}
                        >
                          {t(lang, 'libraries.detail')}
                        </button>
                        {canManage && canEnable(pack) && (
                          <button
                            type="button"
                            className={buttonClassName()}
                            data-testid={`pack-enable-${pack.id}`}
                            disabled={busy}
                            onClick={() => {
                              lockAction(pack, 'enable');
                            }}
                          >
                            {t(lang, 'libraries.enable')}
                          </button>
                        )}
                        {canManage && pack.winner && pack.status === 'enabled' && (
                          <button
                            type="button"
                            className={buttonClassName()}
                            data-testid={`pack-disable-${pack.id}`}
                            disabled={busy}
                            onClick={() => {
                              lockAction(pack, 'disable');
                            }}
                          >
                            {t(lang, 'libraries.disable')}
                          </button>
                        )}
                        {canManage &&
                          pack.winner &&
                          (pack.status === 'enabled' ||
                            pack.status === 'disabled' ||
                            pack.status === 'hash-mismatch' ||
                            pack.status === 'missing') && (
                            <button
                              type="button"
                              className={buttonClassName()}
                              data-testid={`pack-remove-${pack.id}`}
                              disabled={busy}
                              onClick={() => {
                                lockAction(pack, 'remove');
                              }}
                            >
                              {t(lang, 'libraries.remove')}
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {packs.length === 0 && (
              <p className="mt-3 text-sm text-muted">{t(lang, 'libraries.empty')}</p>
            )}
          </div>

          {detail !== null && (
            <article
              className="mt-6 rounded border border-line bg-surface p-4"
              data-testid="libraries-detail"
            >
              <h2 className="font-bold">
                {t(lang, 'libraries.detailTitle')}: {detail.id}@{detail.version} ·{' '}
                {t(lang, `libraries.source.${detail.source}`)} ·{' '}
                {t(lang, `libraries.status.${detail.status}`)}
              </h2>
              <p className="mt-1 text-sm">{detail.manifest.title[lang]}</p>
              {detail.manifest.description !== undefined && (
                <p className="mt-1 text-sm text-muted">{detail.manifest.description[lang]}</p>
              )}
              {!restricted && (
                <dl className="mt-2 text-sm">
                  <div>
                    <dt className="inline font-bold">{t(lang, 'libraries.manifestHash')}: </dt>
                    <dd className="inline break-all">{detail.manifestHash}</dd>
                  </div>
                  <div>
                    <dt className="inline font-bold">{t(lang, 'libraries.sumsHash')}: </dt>
                    <dd className="inline break-all">{detail.sumsHash}</dd>
                  </div>
                  {detail.lock !== undefined && (
                    <div>
                      <dt className="inline font-bold">{t(lang, 'libraries.lockPin')}: </dt>
                      <dd className="inline">
                        {detail.lock.source}@{detail.lock.version} ·{' '}
                        {detail.lock.enabled
                          ? t(lang, 'libraries.status.enabled')
                          : t(lang, 'libraries.status.disabled')}
                      </dd>
                    </div>
                  )}
                  {detail.manifest.requires !== undefined && (
                    <div>
                      <dt className="inline font-bold">{t(lang, 'libraries.requires')}: </dt>
                      <dd className="inline">
                        {detail.manifest.requires.vcs !== undefined
                          ? `vcs ${detail.manifest.requires.vcs} `
                          : ''}
                        {Object.entries(detail.manifest.requires.packs ?? {})
                          .map(([id, range]) => `${id} ${range}`)
                          .join(', ')}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              {detail.diagnostics.length > 0 && (
                <ul className="mt-2 text-sm">
                  {detail.diagnostics.map((d, i) => (
                    <li key={`${d.code}-${String(i)}`}>
                      {d.code}: {d.message}
                    </li>
                  ))}
                </ul>
              )}
              {detail.alternatives.length > 0 && (
                <div className="mt-3">
                  <h3 className="text-sm font-bold">{t(lang, 'libraries.alternatives')}</h3>
                  <ul className="mt-1 text-sm">
                    {detail.alternatives.map((alt) => (
                      <li key={`${alt.source}-${alt.version}`}>
                        {alt.id}@{alt.version} · {t(lang, `libraries.source.${alt.source}`)} ·{' '}
                        {t(lang, `libraries.status.${alt.status}`)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {detail.files.length > 0 && (
                <div className="mt-3">
                  <h3 className="text-sm font-bold">{t(lang, 'libraries.files')}</h3>
                  <ul className="mt-1 text-sm">
                    {detail.files.map((file) => (
                      <li key={file.path} className="flex flex-wrap items-center gap-2 py-0.5">
                        <span>
                          {file.path} · {formatBytes(file.size)} · sha256{' '}
                          {file.sha256.slice(0, 12)}…
                        </span>
                        {!restricted && /\.(yaml|yml|json|svg|md|txt|csv)$/i.test(file.path) && (
                          <button
                            type="button"
                            className={buttonClassName()}
                            data-testid={`pack-content-${file.path}`}
                            disabled={busy}
                            onClick={() => {
                              void run(async () => {
                                setContent(await fetchPackContent(detail.id, file.path));
                              });
                            }}
                          >
                            {t(lang, 'libraries.contentPreview')}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {content !== null && (
                <div className="mt-3">
                  <h3 className="text-sm font-bold">{content.path}</h3>
                  <pre
                    className="mt-1 max-h-96 overflow-auto rounded border border-line p-2 text-xs"
                    data-testid="libraries-content"
                  >
                    {content.content}
                  </pre>
                </div>
              )}

              {canManage && (
                <div className="mt-4 border-t border-line pt-3">
                  <h3 className="text-sm font-bold">{t(lang, 'libraries.upgradeTitle')}</h3>
                  <p className="mt-1 text-sm text-muted">{t(lang, 'libraries.upgradeHint')}</p>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="text-sm">
                      {t(lang, 'libraries.installZip')}
                      <input
                        type="file"
                        accept=".zip,application/zip"
                        className="block"
                        data-testid="libraries-upgrade-file"
                        onChange={(e) => {
                          setUpgradeFile(e.target.files?.[0] ?? null);
                          setPreview(null);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid="libraries-upgrade-preview"
                      disabled={busy || upgradeFile === null}
                      onClick={submitUpgradePreview}
                    >
                      {t(lang, 'libraries.upgradePreview')}
                    </button>
                  </div>
                  {preview !== null && (
                    <div className="mt-3 text-sm" data-testid="libraries-upgrade-diff">
                      <p>
                        <strong>
                          {t(lang, 'libraries.upgradeFromTo')} {preview.id}:{' '}
                          {preview.fromVersion} ({t(lang, `libraries.source.${preview.fromSource}`)})
                          {' → '}
                          {preview.toVersion} ({t(lang, `libraries.source.${preview.toSource}`)})
                        </strong>
                      </p>
                      {preview.diagnostics.map((d, i) => (
                        <p key={`${d.code}-${String(i)}`}>
                          {d.code}: {d.message}
                        </p>
                      ))}
                      {preview.diff.manifestChanges.length > 0 && (
                        <>
                          <h4 className="mt-2 font-bold">{t(lang, 'libraries.diffManifest')}</h4>
                          <ul>
                            {preview.diff.manifestChanges.map((c) => (
                              <li key={c.field}>
                                {c.field}: {c.from} → {c.to}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                      {(
                        [
                          ['libraries.diffAdded', preview.diff.added],
                          ['libraries.diffRemoved', preview.diff.removed],
                          ['libraries.diffChanged', preview.diff.changed],
                        ] as const
                      ).map(([key, files]) =>
                        files.length === 0 ? null : (
                          <div key={key}>
                            <h4 className="mt-2 font-bold">{t(lang, key)}</h4>
                            <ul>
                              {files.map((f) => (
                                <li key={f}>{f}</li>
                              ))}
                            </ul>
                          </div>
                        ),
                      )}
                      <h4 className="mt-2 font-bold">{t(lang, 'libraries.impact')}</h4>
                      {preview.impact.length === 0 ? (
                        <p>{t(lang, 'libraries.impactNone')}</p>
                      ) : (
                        <ul>
                          {preview.impact.map((hit, i) => (
                            <li key={`${hit.file}-${String(hit.line)}-${String(i)}`}>
                              {hit.file}:{String(hit.line)} — {hit.reference}
                            </li>
                          ))}
                        </ul>
                      )}
                      <button
                        type="button"
                        className={`${buttonClassName()} mt-3`}
                        data-testid="libraries-upgrade-apply"
                        disabled={busy}
                        onClick={submitUpgradeApply}
                      >
                        {t(lang, 'libraries.upgradeApply')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </article>
          )}

          {canManage && (
            <>
              <article className="mt-6 rounded border border-line bg-surface p-4">
                <h2 className="font-bold">{t(lang, 'libraries.installTitle')}</h2>
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <label className="text-sm">
                    {t(lang, 'libraries.installZip')}
                    <input
                      type="file"
                      accept=".zip,application/zip"
                      className="block"
                      data-testid="libraries-install-file"
                      onChange={(e) => {
                        setInstallFile(e.target.files?.[0] ?? null);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'libraries.installDir')}
                    <input
                      className={`${inputClassName} block`}
                      data-testid="libraries-install-dir"
                      value={installDir}
                      onChange={(e) => {
                        setInstallDir(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'libraries.installTarget')}
                    <select
                      className={`${inputClassName} block`}
                      data-testid="libraries-install-target"
                      value={installTarget}
                      onChange={(e) => {
                        setInstallTarget(e.target.value as 'workspace' | 'project');
                      }}
                    >
                      <option value="workspace">{t(lang, 'libraries.target.workspace')}</option>
                      <option value="project">{t(lang, 'libraries.target.project')}</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    className={buttonClassName()}
                    data-testid="libraries-install-submit"
                    disabled={busy || (installFile === null && installDir.trim() === '')}
                    onClick={submitInstall}
                  >
                    {t(lang, 'libraries.install')}
                  </button>
                </div>
              </article>

              <article className="mt-6 rounded border border-line bg-surface p-4">
                <h2 className="font-bold">{t(lang, 'libraries.createTitle')}</h2>
                <p className="mt-1 text-sm text-muted">{t(lang, 'libraries.createHint')}</p>
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <label className="text-sm">
                    {t(lang, 'libraries.createId')}
                    <input
                      className={`${inputClassName} block`}
                      data-testid="libraries-create-id"
                      value={createId}
                      onChange={(e) => {
                        setCreateId(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'libraries.createVersion')}
                    <input
                      className={`${inputClassName} block`}
                      data-testid="libraries-create-version"
                      value={createVersion}
                      onChange={(e) => {
                        setCreateVersion(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'libraries.createTitleVi')}
                    <input
                      className={`${inputClassName} block`}
                      data-testid="libraries-create-title-vi"
                      value={createTitleVi}
                      onChange={(e) => {
                        setCreateTitleVi(e.target.value);
                      }}
                    />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'libraries.createTitleEn')}
                    <input
                      className={`${inputClassName} block`}
                      data-testid="libraries-create-title-en"
                      value={createTitleEn}
                      onChange={(e) => {
                        setCreateTitleEn(e.target.value);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className={buttonClassName()}
                    data-testid="libraries-create-load"
                    disabled={busy}
                    onClick={() => {
                      void run(async () => {
                        setProjectFiles((await fetchPackProjectFiles()).files);
                      });
                    }}
                  >
                    {t(lang, 'libraries.createLoadFiles')}
                  </button>
                  <button
                    type="button"
                    className={buttonClassName()}
                    data-testid="libraries-create-submit"
                    disabled={
                      busy ||
                      selectedFiles.size === 0 ||
                      createId.trim() === '' ||
                      createTitleVi.trim() === '' ||
                      createTitleEn.trim() === ''
                    }
                    onClick={submitCreate}
                  >
                    {t(lang, 'libraries.create')}
                  </button>
                </div>
                {projectFiles !== null && (
                  <div className="mt-3 max-h-64 overflow-auto text-sm" data-testid="libraries-create-files">
                    {projectFiles.map((file) => (
                      <label key={file.path} className="flex items-center gap-2 py-0.5">
                        <input
                          type="checkbox"
                          data-testid={`libraries-create-file-${file.path}`}
                          checked={selectedFiles.has(file.path)}
                          onChange={(e) => {
                            setSelectedFiles((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(file.path);
                              else next.delete(file.path);
                              return next;
                            });
                          }}
                        />
                        <span>
                          {file.path} · {formatBytes(file.size)}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </article>
            </>
          )}
        </>
      )}
    </section>
  );
}
