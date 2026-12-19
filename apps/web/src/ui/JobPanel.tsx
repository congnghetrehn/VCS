// JobPanel + JobToast — @vcs/web (P6.0.4 §5.2): danh sách job
// (JobService qua topic jobs), tiến độ %, hủy job, toast khi job xong.

import { useEffect, useRef, useState } from 'react';
import type { JobSummary } from '@vcs/schemas';
import { t, type Lang } from '../i18n/index.js';
import { StatusBadge, type StatusKind } from './StatusBadge.js';

export function jobStatusKind(state: JobSummary['state']): StatusKind {
  switch (state) {
    case 'done':
      return 'ok';
    case 'error':
      return 'error';
    case 'cancelled':
      return 'warn';
    case 'running':
    case 'cancelling':
      return 'running';
    case 'queued':
      return 'idle';
  }
}

export interface JobPanelProps {
  jobs: readonly JobSummary[];
  lang: Lang;
  onCancel?: (id: string) => void;
}

export function JobPanel({ jobs, lang, onCancel }: JobPanelProps) {
  if (jobs.length === 0) {
    return (
      <p data-testid="job-empty" className="px-2 py-2">
        {t(lang, 'ui.job.empty')}
      </p>
    );
  }
  return (
    <ul data-testid="job-panel" className="space-y-2 px-2 py-2">
      {jobs.map((job) => (
        <li key={job.id} data-testid="job-item" className="flex flex-wrap items-center gap-2">
          <StatusBadge kind={jobStatusKind(job.state)} lang={lang} label={job.state} />
          <span className="font-semibold">{job.kind}</span>
          <span className="text-muted">{job.id}</span>
          <span
            role="progressbar"
            aria-label={t(lang, 'ui.job.progress')}
            aria-valuenow={Math.round(job.progress)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-32 overflow-hidden rounded bg-surface-3"
          >
            <span
              className="block h-full bg-accent"
              style={{ width: `${String(Math.min(100, Math.max(0, job.progress)))}%` }}
            />
          </span>
          <span>{Math.round(job.progress)}%</span>
          {job.error !== undefined && (
            <span className="text-err">
              {job.error.code}: {job.error.message}
            </span>
          )}
          {onCancel !== undefined &&
            (job.state === 'running' || job.state === 'queued') && (
              <button
                type="button"
                data-testid={`job-cancel-${job.id}`}
                className="min-h-11 rounded border border-line px-3"
                onClick={() => {
                  onCancel(job.id);
                }}
              >
                {t(lang, 'ui.job.cancel')}
              </button>
            )}
        </li>
      ))}
    </ul>
  );
}

export interface JobToastProps {
  jobs: readonly JobSummary[];
  lang: Lang;
}

/** Toast khi job chuyển sang trạng thái cuối (done/error/cancelled). */
export function JobToast({ jobs, lang }: JobToastProps) {
  const [toasts, setToasts] = useState<JobSummary[]>([]);
  const seen = useRef(new Map<string, JobSummary['state']>());
  useEffect(() => {
    const fresh: JobSummary[] = [];
    for (const job of jobs) {
      const prev = seen.current.get(job.id);
      seen.current.set(job.id, job.state);
      if (
        prev !== undefined &&
        prev !== job.state &&
        (job.state === 'done' || job.state === 'error' || job.state === 'cancelled')
      ) {
        fresh.push(job);
      }
    }
    if (fresh.length > 0) {
      setToasts((old) => [...old, ...fresh].slice(-3));
      const timer = setTimeout(() => {
        setToasts((old) => old.filter((j) => !fresh.includes(j)));
      }, 6000);
      return () => {
        clearTimeout(timer);
      };
    }
    return undefined;
  }, [jobs]);
  if (toasts.length === 0) return null;
  return (
    <div className="fixed right-4 bottom-4 z-50 space-y-2" data-testid="job-toasts">
      {toasts.map((job) => (
        <div
          key={job.id}
          role="status"
          className="flex items-center gap-2 rounded bg-surface px-3 py-2 text-ink shadow-xl"
        >
          <StatusBadge kind={jobStatusKind(job.state)} lang={lang} label={job.state} />
          <span>
            {job.kind} · {job.id}
          </span>
        </div>
      ))}
    </div>
  );
}
