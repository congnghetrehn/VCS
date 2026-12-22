// Alert — @vcs/web (P6.7.0 Q2): thông báo đúng mức
// info/success/warning/error/neutral, tiêu đề/nội dung/hành động
// khắc phục/mã chẩn đoán. Màu kèm icon + nhãn mức (không chỉ dựa
// màu); mã chẩn đoán link sang Help theo mã khi caller cấp onHelpCode.

import type { ReactNode } from 'react';
import { CircleCheck, Info, OctagonX, TriangleAlert } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';

export type AlertLevel = 'info' | 'success' | 'warning' | 'error' | 'neutral';

const LEVEL_CLASS: Record<AlertLevel, string> = {
  info: 'border-notice-info-border bg-notice-info-bg text-notice-info-fg',
  success: 'border-notice-success-border bg-notice-success-bg text-notice-success-fg',
  warning: 'border-notice-warning-border bg-notice-warning-bg text-notice-warning-fg',
  error: 'border-notice-error-border bg-notice-error-bg text-notice-error-fg',
  neutral: 'border-notice-neutral-border bg-notice-neutral-bg text-notice-neutral-fg',
};

function LevelIcon({ level }: { level: AlertLevel }) {
  const props = { 'aria-hidden': true, size: 18, className: 'mt-0.5 shrink-0' } as const;
  switch (level) {
    case 'success':
      return <CircleCheck {...props} />;
    case 'warning':
      return <TriangleAlert {...props} />;
    case 'error':
      return <OctagonX {...props} />;
    case 'info':
    case 'neutral':
      return <Info {...props} />;
  }
}

export interface AlertProps {
  level: AlertLevel;
  lang: Lang;
  /** Tiêu đề; mặc định nhãn mức i18n. */
  title?: string;
  children?: ReactNode;
  /** Mã chẩn đoán (vd VF-E008) hiện kèm + link Help khi có onHelpCode. */
  code?: string;
  onHelpCode?: (code: string) => void;
  /** Hành động khắc phục (nút/link) — thông báo phải có bước tiếp. */
  action?: ReactNode;
  testId?: string;
}

export function Alert(props: AlertProps) {
  const { level, lang } = props;
  return (
    <div
      role={level === 'error' || level === 'warning' ? 'alert' : 'status'}
      data-testid={props.testId ?? `alert-${level}`}
      data-level={level}
      className={`flex items-start gap-2 rounded border p-3 ${LEVEL_CLASS[level]}`}
    >
      <LevelIcon level={level} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {props.title ?? t(lang, `ui.alert.${level}`)}
          {props.code !== undefined && (
            <>
              {' '}
              <code className="font-mono text-sm">{props.code}</code>
              {props.onHelpCode !== undefined && (
                <button
                  type="button"
                  data-testid="alert-help-code"
                  className="ml-2 min-h-11 underline"
                  onClick={() => {
                    props.onHelpCode?.(props.code as string);
                  }}
                >
                  {t(lang, 'ui.alert.helpForCode')}
                </button>
              )}
            </>
          )}
        </p>
        {props.children !== undefined && <div className="mt-1">{props.children}</div>}
        {props.action !== undefined && <div className="mt-2 flex flex-wrap gap-2">{props.action}</div>}
      </div>
    </div>
  );
}
