// StatusBadge — @vcs/web (P6.0.4 §5.2/§5.3): trạng thái = màu + icon
// + chữ, không bao giờ chỉ dựa màu (ISA-101-like).

import { CircleCheck, Info, LoaderCircle, OctagonX, TriangleAlert } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';

export type StatusKind = 'ok' | 'warn' | 'error' | 'info' | 'running' | 'idle';

const KIND_STYLE: Record<StatusKind, { className: string; labelKey: string }> = {
  ok: { className: 'bg-ok-bg text-ok', labelKey: 'ui.badge.ok' },
  warn: { className: 'bg-warn-bg text-warn', labelKey: 'ui.badge.warn' },
  error: { className: 'bg-err-bg text-err', labelKey: 'ui.badge.error' },
  info: { className: 'bg-info-bg text-info', labelKey: 'ui.badge.info' },
  running: { className: 'bg-info-bg text-info', labelKey: 'ui.badge.running' },
  idle: { className: 'bg-surface-3 text-ink', labelKey: 'ui.badge.idle' },
};

function KindIcon({ kind }: { kind: StatusKind }) {
  const props = { 'aria-hidden': true, size: 14 } as const;
  switch (kind) {
    case 'ok':
      return <CircleCheck {...props} />;
    case 'warn':
      return <TriangleAlert {...props} />;
    case 'error':
      return <OctagonX {...props} />;
    case 'running':
      return <LoaderCircle {...props} />;
    case 'info':
    case 'idle':
      return <Info {...props} />;
  }
}

export interface StatusBadgeProps {
  kind: StatusKind;
  lang: Lang;
  /** Nhãn tùy biến; mặc định nhãn i18n theo kind. */
  label?: string;
}

export function StatusBadge({ kind, lang, label }: StatusBadgeProps) {
  const style = KIND_STYLE[kind];
  return (
    <span
      data-testid={`badge-${kind}`}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${style.className}`}
    >
      <KindIcon kind={kind} />
      {label ?? t(lang, style.labelKey)}
    </span>
  );
}
