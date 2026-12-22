// JobPanel + JobToast — @vcs/web (P6.0.4 §5.2): danh sách job
// (JobService qua topic jobs), tiến độ %, hủy job, toast khi job xong.

import { useEffect, useRef } from 'react';
import type { JobSummary } from '@vcs/schemas';
import { t, type Lang } from '../i18n/index.js';
import { Button } from './Button.js';
import { StatusBadge, type StatusKind } from './StatusBadge.js';
import { ToastViewport, pushToast } from './Toast.js';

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
              className="block h-full bg-action-primary-bg"
              style={{ width: `${String(Math.min(100, Math.max(0, job.progress)))}%` }}
            />
          </span>
          <span>{Math.round(job.progress)}%</span>
          {job.error !== undefined && (
            <span className="text-notice-error-fg">
              {job.error.code}: {job.error.message}
            </span>
          )}
          {onCancel !== undefined &&
            (job.state === 'running' || job.state === 'queued') && (
              <Button
                data-testid={`job-cancel-${job.id}`}
                onClick={() => {
                  onCancel(job.id);
                }}
              >
                {t(lang, 'ui.job.cancel')}
              </Button>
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

/**
 * Toast khi job chuyển sang trạng thái cuối (done/error/cancelled),
 * qua Toast chung P6.7.0: done tự đóng, error ở lại tới khi đóng tay
 * kèm mã lỗi. Viewport gắn kèm ở đây (shell gắn một lần từ P6.7.0
 * commit 4; giữ testid job-toasts cho e2e cũ qua wrapper).
 */
export function JobToast({ jobs, lang }: JobToastProps) {
  const seen = useRef(new Map<string, JobSummary['state']>());
  useEffect(() => {
    for (const job of jobs) {
      const prev = seen.current.get(job.id);
      seen.current.set(job.id, job.state);
      if (
        prev !== undefined &&
        prev !== job.state &&
        (job.state === 'done' || job.state === 'error' || job.state === 'cancelled')
      ) {
        pushToast({
          level: job.state === 'done' ? 'success' : job.state === 'error' ? 'error' : 'warning',
          title: `${job.kind} · ${job.id} — ${job.state}`,
          ...(job.error !== undefined
            ? { body: job.error.message, code: job.error.code }
            : {}),
        });
      }
    }
  }, [jobs]);
  return (
    <div data-testid="job-toasts">
      <ToastViewport lang={lang} />
    </div>
  );
}
