// EmptyState + ScreenState — @vcs/web (P6.0.4 §5.2): mọi màn hình đủ
// 4 trạng thái trống/tải/lỗi/dữ liệu; empty luôn có hành động tiếp.

import type { ReactNode } from 'react';
import { Inbox, OctagonX } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';

export interface EmptyStateProps {
  title: string;
  body?: string;
  /** Hành động tiếp theo (nút/link) — bắt buộc theo §5.2 khi có thể. */
  action?: ReactNode;
  testId?: string;
}

export function EmptyState({ title, body, action, testId }: EmptyStateProps) {
  return (
    <section
      data-testid={testId ?? 'empty-state'}
      className="mx-auto max-w-2xl px-4 py-10 text-center"
    >
      <Inbox aria-hidden="true" size={32} className="mx-auto text-muted" />
      <h2 className="mt-3 text-lg font-bold">{title}</h2>
      {body !== undefined && <p className="mt-2 text-muted">{body}</p>}
      {action !== undefined && <div className="mt-4">{action}</div>}
    </section>
  );
}

export type ScreenStatus = 'loading' | 'error' | 'empty' | 'data';

export interface ScreenStateProps {
  status: ScreenStatus;
  lang: Lang;
  errorMessage?: string;
  onRetry?: () => void;
  emptyTitle: string;
  emptyBody?: string;
  emptyAction?: ReactNode;
  children: ReactNode;
}

/** Bọc 4 trạng thái màn hình: tải (skeleton) / lỗi+thử lại / trống / dữ liệu. */
export function ScreenState(props: ScreenStateProps) {
  const { status, lang } = props;
  if (status === 'loading') {
    return (
      <section aria-busy="true" data-testid="screen-loading" className="px-4 py-6">
        <div className="vcs-skeleton h-6 w-2/3" aria-hidden="true" />
        <div className="vcs-skeleton mt-2 h-6 w-1/2" aria-hidden="true" />
        <p className="mt-3" role="status">
          {t(lang, 'ui.state.loading')}
        </p>
      </section>
    );
  }
  if (status === 'error') {
    return (
      <section data-testid="screen-error" className="mx-auto max-w-2xl px-4 py-10 text-center">
        <OctagonX aria-hidden="true" size={32} className="mx-auto text-err" />
        <h2 className="mt-3 text-lg font-bold">{t(lang, 'ui.state.error')}</h2>
        {props.errorMessage !== undefined && (
          <p className="mt-2" role="alert">
            {props.errorMessage}
          </p>
        )}
        {props.onRetry !== undefined && (
          <button
            type="button"
            data-testid="screen-retry"
            className="mt-4 min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink"
            onClick={props.onRetry}
          >
            {t(lang, 'shell.retry')}
          </button>
        )}
      </section>
    );
  }
  if (status === 'empty') {
    return (
      <EmptyState
        title={props.emptyTitle}
        {...(props.emptyBody !== undefined ? { body: props.emptyBody } : {})}
        {...(props.emptyAction !== undefined ? { action: props.emptyAction } : {})}
      />
    );
  }
  return <>{props.children}</>;
}
