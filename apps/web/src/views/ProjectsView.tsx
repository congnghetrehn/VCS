// Danh sách dự án `/` — @vcs/web (M6 §6.1, P6.0.5): thẻ/tìm/lọc/ghim/
// archived/invalid, mở/nhân bản/đổi tên/xuất zip/nhập zip/lưu trữ/xóa
// cứng (dialog gõ id + nút xuất dự phòng). Mọi thao tác qua REST
// /api/v1/workspace, lỗi Diagnostic hiện nguyên mã + message.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FolderOpen, Plus, Upload } from 'lucide-react';
import type { PackageJob, ProjectSummary, WorkspaceInfo } from '@vcs/schemas';
import {
  deleteProject,
  downloadPackage,
  duplicateProject,
  fetchPackageJob,
  fetchProjects,
  fetchWorkspaceInfo,
  filterProjects,
  importPackage,
  openProject,
  projectAction,
  renameProject,
  startExport,
  type ProjectFilter,
} from '../api/workspace.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { EmptyState } from '../ui/EmptyState.js';
import { StatusBadge } from '../ui/StatusBadge.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';

type Dialog =
  | { kind: 'rename'; project: ProjectSummary }
  | { kind: 'duplicate'; project: ProjectSummary }
  | { kind: 'export'; project: ProjectSummary }
  | { kind: 'delete'; project: ProjectSummary }
  | { kind: 'import' }
  | null;

const FILTERS: readonly ProjectFilter[] = ['all', 'pinned', 'archived', 'invalid'];

export default function ProjectsView({ lang, navigate }: RouteViewProps) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [info, setInfo] = useState<WorkspaceInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const role = useShellStore((s) => s.role);
  const canManage = role === 'engineer';

  const reload = useCallback(async () => {
    try {
      const [items, ws] = await Promise.all([fetchProjects(true), fetchWorkspaceInfo()]);
      setProjects(items);
      setInfo(ws);
      setError(null);
      useShellStore.getState().set({
        projects: items.filter((p) => !p.archived),
        projectsError: null,
        workspaceName: ws.name,
        projectId: ws.currentProject?.id ?? null,
        projectName: ws.currentProject?.name ?? '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const visible = useMemo(
    () => (projects === null ? [] : filterProjects(projects, query, filter)),
    [projects, query, filter],
  );

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      await reload();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const open = (project: ProjectSummary): void => {
    void run(async () => {
      if (!project.open) await openProject(project.id);
      navigate(`/p/${project.id}/dashboard`);
    });
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="projects-view">
      <p className="text-[11px] font-bold tracking-wider text-group-overview uppercase">
        {t(lang, 'menu.group.overview')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 data-route-focus className="text-xl font-bold">
          {t(lang, 'projects.title')}
          {info !== null && <span className="text-muted"> — {info.name}</span>}
        </h1>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            data-testid="projects-import-open"
            disabled={!canManage || info?.kind === 'project'}
            
            onClick={() => {
              setDialog({ kind: 'import' });
            }}
          >
            <Upload aria-hidden="true" size={16} />
            {t(lang, 'projects.import')}
          </Button>
          <Button variant="primary"
            data-testid="projects-create"
            disabled={!canManage || info?.kind === 'project'}
            
            onClick={() => {
              navigate('/projects/new');
            }}
          >
            <Plus aria-hidden="true" size={16} />
            {t(lang, 'projects.create')}
          </Button>
        </div>
      </div>

      {info?.kind === 'project' && (
        <p className="mt-3 rounded border border-line bg-panel px-3 py-2" role="note">
          {t(lang, 'projects.directNote')}
        </p>
      )}
      {notice !== null && (
        <Alert level="warning" lang={lang} testId="projects-notice">
          {notice}
        </Alert>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="projects-search">
          {t(lang, 'projects.search')}
        </label>
        <input
          id="projects-search"
          data-testid="projects-search"
          className={inputClassName}
          placeholder={t(lang, 'projects.search')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
        {FILTERS.map((f) => (
          <Button
            key={f}
            variant={filter === f ? 'secondary' : 'ghost'}
            data-testid={`projects-filter-${f}`}
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
            }}
          >
            {filter === f && <Check aria-hidden="true" size={16} />}
            {t(lang, `projects.filter.${f}`)}
          </Button>
        ))}
      </div>

      {projects === null && error === null && (
        <p className="mt-6" role="status" data-testid="projects-loading">
          {t(lang, 'projects.loading')}
        </p>
      )}
      {error !== null && (
        <div className="mt-6" data-testid="projects-error">
          <Alert level="error" lang={lang}>
            {t(lang, 'projects.error')}: {error}
          </Alert>
          <Button
            className="mt-2"
            onClick={() => {
              void reload();
            }}
          >
            {t(lang, 'projects.retry')}
          </Button>
        </div>
      )}
      {projects !== null && projects.length === 0 && (
        <EmptyState
          title={t(lang, 'projects.title')}
          body={t(lang, 'projects.empty')}
          testId="projects-empty"
          action={
            <Button variant="primary"
              
              onClick={() => {
                navigate('/projects/new');
              }}
            >
              {t(lang, 'projects.create')}
            </Button>
          }
        />
      )}
      {projects !== null && projects.length > 0 && visible.length === 0 && (
        <p className="mt-6" data-testid="projects-no-match">
          {t(lang, 'projects.noMatch')}
        </p>
      )}

      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((project) => (
          <li
            key={project.id}
            data-testid={`project-card-${project.id}`}
            className="rounded-xl border border-line bg-panel p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold">{project.name}</h2>
              {project.open && (
                <StatusBadge kind="ok" lang={lang} label={t(lang, 'projects.current')} />
              )}
              {project.pinned && (
                <StatusBadge kind="info" lang={lang} label={t(lang, 'projects.pinned')} />
              )}
              {project.archived && (
                <StatusBadge kind="warn" lang={lang} label={t(lang, 'projects.archived')} />
              )}
              {project.status === 'invalid' && (
                <StatusBadge kind="error" lang={lang} label={t(lang, 'projects.invalid')} />
              )}
            </div>
            <p className="mt-1 text-sm text-muted">{project.id}</p>
            {project.lastOpenedAt !== undefined && (
              <p className="text-sm text-muted">
                {t(lang, 'projects.lastOpened')}: {project.lastOpenedAt}
              </p>
            )}
            {project.modifiedAt !== undefined && (
              <p className="text-sm text-muted">
                {t(lang, 'projects.modified')}: {project.modifiedAt}
              </p>
            )}
            {project.diagnostics?.map((d) => (
              <p key={`${d.code}-${d.message}`} className="mt-1 text-sm text-notice-error-fg">
                {d.code}: {d.message}
              </p>
            ))}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                data-testid={`project-open-${project.id}`}
                disabled={busy || project.archived || project.status === 'invalid' || !canManage}
                
                onClick={() => {
                  open(project);
                }}
              >
                <FolderOpen aria-hidden="true" size={16} />
                {t(lang, 'projects.open')}
              </Button>
              <Button variant="ghost"
                data-testid={`project-pin-${project.id}`}
                disabled={busy || !canManage || info?.kind === 'project'}
                
                onClick={() => {
                  void run(async () => {
                    await projectAction(project.id, project.pinned ? 'unpin' : 'pin');
                  });
                }}
              >
                {t(lang, project.pinned ? 'projects.unpin' : 'projects.pin')}
              </Button>
              <Button variant="ghost"
                data-testid={`project-rename-${project.id}`}
                disabled={busy || !canManage}
                
                onClick={() => {
                  setDialog({ kind: 'rename', project });
                }}
              >
                {t(lang, 'projects.rename')}
              </Button>
              <Button variant="ghost"
                data-testid={`project-duplicate-${project.id}`}
                disabled={busy || !canManage || info?.kind === 'project'}
                
                onClick={() => {
                  setDialog({ kind: 'duplicate', project });
                }}
              >
                {t(lang, 'projects.duplicate')}
              </Button>
              <Button variant="ghost"
                data-testid={`project-export-${project.id}`}
                disabled={busy || !canManage}
                
                onClick={() => {
                  setDialog({ kind: 'export', project });
                }}
              >
                {t(lang, 'projects.export')}
              </Button>
              <Button variant="ghost"
                data-testid={`project-archive-${project.id}`}
                disabled={busy || !canManage || info?.kind === 'project' || project.open}
                
                onClick={() => {
                  void run(async () => {
                    await projectAction(project.id, project.archived ? 'unarchive' : 'archive');
                  });
                }}
              >
                {t(lang, project.archived ? 'projects.unarchive' : 'projects.archive')}
              </Button>
              {project.archived && (
                <Button variant="danger-outline"
                  data-testid={`project-delete-${project.id}`}
                  disabled={busy || !canManage || info?.kind === 'project'}
                  onClick={() => {
                    setDialog({ kind: 'delete', project });
                  }}
                >
                  {t(lang, 'projects.delete')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {dialog !== null && (
        <ProjectDialog
          dialog={dialog}
          lang={lang}
          onClose={() => {
            setDialog(null);
          }}
          onDone={async () => {
            setDialog(null);
            await reload();
          }}
          onError={setNotice}
        />
      )}
    </section>
  );
}

function ProjectDialog(props: {
  dialog: Exclude<Dialog, null>;
  lang: RouteViewProps['lang'];
  onClose: () => void;
  onDone: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const { dialog, lang } = props;
  const [value, setValue] = useState(
    dialog.kind === 'rename'
      ? dialog.project.name
      : dialog.kind === 'duplicate'
        ? `${dialog.project.id}-copy`
        : '',
  );
  const [includeResults, setIncludeResults] = useState(false);
  const [job, setJob] = useState<PackageJob | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onErrorRef = useRef(props.onError);
  onErrorRef.current = props.onError;
  const jobId = job?.id;
  const jobState = job?.state;
  useEffect(() => {
    if (jobId === undefined || jobState === 'done' || jobState === 'error') return;
    const timer = setInterval(() => {
      void fetchPackageJob(jobId)
        .then(setJob)
        .catch((err: unknown) => {
          onErrorRef.current(err instanceof Error ? err.message : String(err));
        });
    }, 300);
    return () => {
      clearInterval(timer);
    };
  }, [jobId, jobState]);

  const submit = async (): Promise<void> => {
    setBusy(true);
    try {
      if (dialog.kind === 'rename') {
        await renameProject(dialog.project.id, value);
        await props.onDone();
      } else if (dialog.kind === 'duplicate') {
        await duplicateProject(dialog.project.id, value);
        await props.onDone();
      } else if (dialog.kind === 'export') {
        setJob(await startExport(dialog.project.id, includeResults));
      } else if (dialog.kind === 'delete') {
        await deleteProject(dialog.project.id, value);
        await props.onDone();
      } else {
        const file = fileRef.current?.files?.[0];
        if (file === undefined) throw new Error(t(lang, 'projects.import.file'));
        await importPackage(value, file);
        await props.onDone();
      }
    } catch (err) {
      props.onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const title =
    dialog.kind === 'import'
      ? t(lang, 'projects.import')
      : `${t(lang, `projects.${dialog.kind}`)} — ${dialog.project.name}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={`project-dialog-${dialog.kind}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') props.onClose();
      }}
    >
      <div className="w-full max-w-md rounded bg-surface p-4 text-ink shadow-xl">
        <h2 className="text-lg font-bold">{title}</h2>
        {dialog.kind === 'delete' && (
          <>
            <p className="mt-2 font-semibold text-notice-error-fg">{t(lang, 'projects.delete.warning')}</p>
            <Button
              data-testid="project-delete-backup"
              className="mt-3"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void startExport(dialog.project.id, true)
                  .then(setJob)
                  .catch((err: unknown) => {
                    props.onError(err instanceof Error ? err.message : String(err));
                  })
                  .finally(() => {
                    setBusy(false);
                  });
              }}
            >
              {t(lang, 'projects.delete.backup')}
            </Button>
          </>
        )}
        {dialog.kind === 'export' && (
          <>
            <p className="mt-2 text-muted">{t(lang, 'projects.export.note')}</p>
            <label className="mt-3 flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                data-testid="project-export-include-results"
                checked={includeResults}
                onChange={(e) => {
                  setIncludeResults(e.target.checked);
                }}
              />
              {t(lang, 'projects.export.includeResults')}
            </label>
          </>
        )}
        {(dialog.kind === 'rename' ||
          dialog.kind === 'duplicate' ||
          dialog.kind === 'delete' ||
          dialog.kind === 'import') && (
          <label className="mt-3 block">
            {dialog.kind === 'rename'
              ? t(lang, 'projects.rename.label')
              : dialog.kind === 'duplicate'
                ? t(lang, 'projects.duplicate.id')
                : dialog.kind === 'delete'
                  ? t(lang, 'projects.delete.confirm')
                  : t(lang, 'projects.import.id')}
            <input
              data-testid="project-dialog-input"
              className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-3"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
              }}
            />
          </label>
        )}
        {dialog.kind === 'import' && (
          <label className="mt-3 block">
            {t(lang, 'projects.import.file')}
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              data-testid="project-import-file"
              className="mt-1 block min-h-11"
            />
          </label>
        )}
        {job !== null && (
          <div className="mt-3" data-testid="project-export-job">
            <p role="status">
              {job.state} — {String(job.progress)}%
              {job.excludedCount !== undefined && job.excludedCount > 0
                ? ` · PJ-W002: ${String(job.excludedCount)} ${t(lang, 'projects.export.excluded')}`
                : ''}
            </p>
            {job.error !== undefined && (
              <Alert level="error" lang={lang}>
                {job.error.code}: {job.error.message}
              </Alert>
            )}
            {job.state === 'done' && (
              <div className="mt-2 flex flex-col gap-1 text-sm" data-testid="project-export-result">
                <p>
                  {t(lang, 'projects.export.filename')}:{' '}
                  <span className="font-mono" data-testid="project-export-filename">
                    {job.filename ?? `${job.projectId}.zip`}
                  </span>
                  {job.size !== undefined ? ` · ${String(job.size)} B` : ''}
                  {job.fileCount !== undefined
                    ? ` · ${t(lang, 'projects.export.fileCount')}: ${String(job.fileCount)}`
                    : ''}
                </p>
                {job.sha256 !== undefined && (
                  <p className="break-all">
                    {t(lang, 'projects.export.sha256')}:{' '}
                    <span className="font-mono" data-testid="project-export-sha256">{job.sha256}</span>
                  </p>
                )}
                {job.manifestSha256 !== undefined && (
                  <p className="break-all">
                    {t(lang, 'projects.export.manifestSha256')}:{' '}
                    <span className="font-mono" data-testid="project-export-manifest-sha256">
                      {job.manifestSha256}
                    </span>
                  </p>
                )}
              </div>
            )}
            {job.state === 'done' && (
              <Button variant="primary"
                data-testid="project-export-download"
                className="mt-2"
                onClick={() => {
                  void downloadPackage(job.id, job.filename ?? `${job.projectId}.zip`).catch(
                    (err: unknown) => {
                      props.onError(err instanceof Error ? err.message : String(err));
                    },
                  );
                }}
              >
                {t(lang, 'projects.export.download')}
              </Button>
            )}
          </div>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button
            data-testid="project-dialog-cancel"
            
            onClick={props.onClose}
          >
            {t(lang, 'common.cancel')}
          </Button>
          <Button
            variant={dialog.kind === 'delete' ? 'danger' : 'primary'}
            data-testid="project-dialog-submit"
            loading={busy}
            disabled={
              busy ||
              (dialog.kind === 'delete' && value !== dialog.project.id) ||
              (dialog.kind !== 'export' && value.trim() === '')
            }
            onClick={() => {
              void submit();
            }}
          >
            {dialog.kind === 'export'
              ? t(lang, 'projects.export.start')
              : dialog.kind === 'import'
                ? t(lang, 'projects.import.submit')
                : dialog.kind === 'delete'
                  ? t(lang, 'projects.delete')
                  : t(lang, 'common.save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
