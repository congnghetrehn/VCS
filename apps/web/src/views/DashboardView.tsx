// Dashboard dự án `/p/:p/dashboard` — @vcs/web (M6 §6.2, P6.0.5):
// pipeline đếm thật (không % giả; thẻ FAT/punch P6.3.7),
// việc cần làm, audit lọc/phân trang, jobs, git (commit UI hoãn PJ-05).

import { useCallback, useEffect, useState } from 'react';
import type { DashboardSummary } from '@vcs/schemas';
import {
  fetchAudit,
  fetchDashboard,
  fetchJobs,
  openProject,
  type AuditPage,
  type JobsPage,
} from '../api/workspace.js';
import { fetchFatDashboard, type FatDashboardDto } from '../api/fat.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { StatusBadge } from '../ui/StatusBadge.js';

const PAGE_SIZE = 10;
/** Cache dashboard theo dự án: chuyển route hiện ngay, nạp lại nền. */
const dashboardCache = new Map<string, DashboardSummary>();

export default function DashboardView({ lang, navigate, projectId }: RouteViewProps) {
  const id = projectId ?? '';
  const [dash, setDash] = useState<DashboardSummary | null>(() => dashboardCache.get(id) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditPage | null>(null);
  const [auditAction, setAuditAction] = useState('');
  const [auditOffset, setAuditOffset] = useState(0);
  const [jobs, setJobs] = useState<JobsPage | null>(null);
  const [jobsOffset, setJobsOffset] = useState(0);
  const [fat, setFat] = useState<FatDashboardDto | null>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchDashboard(id);
      dashboardCache.set(id, fresh);
      setDash(fresh);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const isOpen = dash?.open === true;
  useEffect(() => {
    if (!isOpen) return;
    void fetchAudit({ limit: PAGE_SIZE, offset: auditOffset, action: auditAction })
      .then(setAudit)
      .catch(() => {
        setAudit(null);
      });
  }, [isOpen, auditOffset, auditAction]);

  useEffect(() => {
    if (!isOpen) return;
    // Thẻ FAT/punch (P6.3.7): vai không xem được → ẩn thẻ, không lỗi.
    void fetchFatDashboard()
      .then(setFat)
      .catch(() => {
        setFat(null);
      });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    void fetchJobs({ limit: PAGE_SIZE, offset: jobsOffset })
      .then(setJobs)
      .catch(() => {
        setJobs(null);
      });
  }, [isOpen, jobsOffset]);

  if (dash === null) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-6" data-testid="dashboard-view">
        <h1 data-route-focus className="text-xl font-bold">
          {t(lang, 'dashboard.title')} — {id}
        </h1>
        {error !== null ? (
          <div data-testid="dashboard-error">
            <p className="mt-3" role="alert">
              {t(lang, 'dashboard.error')}: {error}
            </p>
            <button
              type="button"
              className="mt-2 min-h-11 rounded border border-line px-4"
              onClick={() => {
                void reload();
              }}
            >
              {t(lang, 'projects.retry')}
            </button>
          </div>
        ) : (
          <p className="mt-3" role="status">
            {t(lang, 'dashboard.loading')}
          </p>
        )}
      </section>
    );
  }

  const auditItems = audit?.items ?? dash.recentAudit;
  const jobItems = jobs?.items ?? dash.recentJobs;

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="dashboard-view">
      <div className="flex flex-wrap items-center gap-3">
        <h1 data-route-focus className="text-xl font-bold">
          {t(lang, 'dashboard.title')} — {dash.project.name}
        </h1>
        <span className="text-muted">{dash.project.id}</span>
        {!dash.open && (
          <button
            type="button"
            data-testid="dashboard-open"
            className="ml-auto min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink"
            onClick={() => {
              void openProject(id)
                .then(reload)
                .catch((err: unknown) => {
                  setError(err instanceof Error ? err.message : String(err));
                });
            }}
          >
            {t(lang, 'dashboard.openProject')}
          </button>
        )}
      </div>
      {!dash.open && (
        <p className="mt-2 text-muted" role="note">
          {t(lang, 'dashboard.notOpen')}
        </p>
      )}

      <h2 className="mt-6 font-bold">{t(lang, 'dashboard.pipeline')}</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {dash.stages.map((stage) => (
          <li
            key={stage.id}
            data-testid={`dashboard-stage-${stage.id}`}
            className="rounded border border-line bg-surface p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{t(lang, `dashboard.stage.${stage.id}`)}</h3>
              <StatusBadge
                kind={
                  stage.status === 'done'
                    ? 'ok'
                    : stage.status === 'partial'
                      ? 'warn'
                      : stage.status === 'placeholder'
                        ? 'info'
                        : 'idle'
                }
                lang={lang}
                label={`${t(lang, `dashboard.status.${stage.status}`)}${stage.phase !== undefined ? ` (${stage.phase})` : ''}`}
              />
              {stage.percent !== undefined && (
                <span data-testid={`dashboard-stage-${stage.id}-percent`}>
                  {String(stage.percent)}%
                </span>
              )}
            </div>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 text-sm">
              {Object.entries(stage.counts).map(([key, value]) => (
                <div key={key} className="contents">
                  <dt className="text-muted">{key}</dt>
                  <dd className="font-semibold">{String(value)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      {fat !== null && (
        <section data-testid="dashboard-fat" className="mt-6 rounded border border-line bg-surface p-4">
          <h2 className="font-bold">{t(lang, 'fat.dashboard.title')}</h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 text-sm">
            <div className="contents">
              <dt className="text-muted">{t(lang, 'fat.dashboard.procedures')}</dt>
              <dd className="font-semibold">{String(fat.procedures)}</dd>
            </div>
            <div className="contents">
              <dt className="text-muted">{t(lang, 'fat.dashboard.sessions')}</dt>
              <dd className="font-semibold">{String(fat.sessions)}</dd>
            </div>
            <div className="contents">
              <dt className="text-muted">{t(lang, 'fat.dashboard.running')}</dt>
              <dd className="font-semibold">{String(fat.runningSessions)}</dd>
            </div>
            <div className="contents">
              <dt className="text-muted">{t(lang, 'fat.dashboard.punchOpen')}</dt>
              <dd className="font-semibold">
                {String(fat.punchOpen.A)}/{String(fat.punchOpen.B)}/{String(fat.punchOpen.C)}
              </dd>
            </div>
            <div className="contents">
              <dt className="text-muted">{t(lang, 'fat.punch.waiverExpired')}</dt>
              <dd className="font-semibold">{String(fat.punchWaivedExpired)}</dd>
            </div>
          </dl>
          <div className="mt-2 flex flex-wrap gap-3">
            <button type="button" className="min-h-11 text-accent underline"
              onClick={() => { navigate(`/p/${id}/fat/procedures`); }}>
              {t(lang, 'fat.procedures.title')}
            </button>
            <button type="button" className="min-h-11 text-accent underline"
              onClick={() => { navigate(`/p/${id}/fat/sessions`); }}>
              {t(lang, 'fat.sessions.title')}
            </button>
            <button type="button" className="min-h-11 text-accent underline"
              onClick={() => { navigate(`/p/${id}/fat/punch`); }}>
              {t(lang, 'fat.punch.title')}
            </button>
          </div>
        </section>
      )}

      <h2 className="mt-6 font-bold">{t(lang, 'dashboard.todos')}</h2>
      {dash.todos.length === 0 ? (
        <p className="mt-2 text-muted">{t(lang, 'dashboard.todos.empty')}</p>
      ) : (
        <ul className="mt-2 grid gap-2" data-testid="dashboard-todos">
          {dash.todos.map((todo) => (
            <li key={todo.code}>
              {todo.route !== undefined ? (
                <button
                  type="button"
                  className="min-h-11 text-accent underline"
                  onClick={() => {
                    navigate(todo.route as string);
                  }}
                >
                  {t(lang, `dashboard.todo.${todo.code}`)}
                  {todo.count !== undefined ? ` (${String(todo.count)})` : ''}
                </button>
              ) : (
                <span>
                  {t(lang, `dashboard.todo.${todo.code}`)}
                  {todo.count !== undefined ? ` (${String(todo.count)})` : ''}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section data-testid="dashboard-audit">
          <h2 className="font-bold">{t(lang, 'dashboard.audit')}</h2>
          {dash.open && (
            <label className="mt-2 block">
              <span className="sr-only">{t(lang, 'dashboard.audit.filterAction')}</span>
              <input
                data-testid="audit-filter"
                className="min-h-11 rounded border border-line bg-surface px-3"
                placeholder={t(lang, 'dashboard.audit.filterAction')}
                value={auditAction}
                onChange={(e) => {
                  setAuditAction(e.target.value);
                  setAuditOffset(0);
                }}
              />
            </label>
          )}
          {auditItems.length === 0 ? (
            <p className="mt-2 text-muted">{t(lang, 'dashboard.audit.empty')}</p>
          ) : (
            <ul className="mt-2 grid gap-1 text-sm">
              {auditItems.map((entry) => (
                <li key={entry.id} className="rounded border border-line px-3 py-2">
                  <span className="font-semibold">{entry.action}</span> · {entry.actor} (
                  {entry.role}) · {entry.at}
                </li>
              ))}
            </ul>
          )}
          {dash.open && audit !== null && (
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                data-testid="audit-prev"
                disabled={auditOffset === 0}
                className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
                onClick={() => {
                  setAuditOffset(Math.max(0, auditOffset - PAGE_SIZE));
                }}
              >
                {t(lang, 'dashboard.prev')}
              </button>
              <span>
                {String(auditOffset + 1)}–{String(Math.min(audit.total, auditOffset + PAGE_SIZE))} /{' '}
                {String(audit.total)}
              </span>
              <button
                type="button"
                data-testid="audit-next"
                disabled={auditOffset + PAGE_SIZE >= audit.total}
                className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
                onClick={() => {
                  setAuditOffset(auditOffset + PAGE_SIZE);
                }}
              >
                {t(lang, 'dashboard.next')}
              </button>
            </div>
          )}
        </section>

        <section data-testid="dashboard-jobs">
          <h2 className="font-bold">{t(lang, 'dashboard.jobs')}</h2>
          {jobItems.length === 0 ? (
            <p className="mt-2 text-muted">{t(lang, 'dashboard.jobs.empty')}</p>
          ) : (
            <ul className="mt-2 grid gap-1 text-sm">
              {jobItems.map((job) => (
                <li
                  key={String(job['id'])}
                  className="rounded border border-line px-3 py-2"
                >
                  <span className="font-semibold">{String(job['kind'])}</span> ·{' '}
                  {String(job['state'])} · {String(job['progress'])}%
                </li>
              ))}
            </ul>
          )}
          {dash.open && jobs !== null && (
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                data-testid="jobs-prev"
                disabled={jobsOffset === 0}
                className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
                onClick={() => {
                  setJobsOffset(Math.max(0, jobsOffset - PAGE_SIZE));
                }}
              >
                {t(lang, 'dashboard.prev')}
              </button>
              <span>
                {String(jobsOffset + 1)}–{String(Math.min(jobs.total, jobsOffset + PAGE_SIZE))} /{' '}
                {String(jobs.total)}
              </span>
              <button
                type="button"
                data-testid="jobs-next"
                disabled={jobsOffset + PAGE_SIZE >= jobs.total}
                className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
                onClick={() => {
                  setJobsOffset(jobsOffset + PAGE_SIZE);
                }}
              >
                {t(lang, 'dashboard.next')}
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="mt-6" data-testid="dashboard-git">
        <h2 className="font-bold">{t(lang, 'dashboard.git')}</h2>
        {dash.git === null ? (
          <p className="mt-2 text-muted">{t(lang, 'dashboard.git.none')}</p>
        ) : (
          <p className="mt-2">
            {dash.git.branch ?? '—'} ·{' '}
            {t(lang, dash.git.dirty ? 'dashboard.git.dirty' : 'dashboard.git.clean')} ·{' '}
            {dash.git.lastCommit ?? '—'} · {t(lang, 'dashboard.git.commitDeferred')}
          </p>
        )}
      </section>
    </section>
  );
}
