// StatusBadge — @vcs/web (P6.0.4 §5.2/§5.3, một nguồn P6.7.0 Q2):
// trạng thái nghiệp vụ = token màu + icon + chữ, không bao giờ chỉ
// dựa màu (ISA-101-like). Ánh xạ ở status-core.ts; bản trùng
// views/verify-runs-shared.tsx bị xóa ở P6.7.0.

import {
  Ban,
  CircleCheck,
  Clock,
  FileText,
  Info,
  LoaderCircle,
  Lock,
  OctagonX,
  PauseCircle,
  PencilLine,
  ShieldCheck,
  TriangleAlert,
  Unlink,
} from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import {
  KIND_TO_STATUS,
  STATUS_META,
  isBusinessStatus,
  mapStatusString,
  type BusinessStatus,
  type StatusKind,
} from './status-core.js';

export type { BusinessStatus, StatusKind } from './status-core.js';
export { mapStatusString } from './status-core.js';

function StatusIcon({ status }: { status: BusinessStatus }) {
  const props = { 'aria-hidden': true, size: 14 } as const;
  switch (STATUS_META[status].icon) {
    case 'loader':
      return <LoaderCircle {...props} className="animate-spin motion-reduce:animate-none" />;
    case 'pause':
      return <PauseCircle {...props} />;
    case 'check':
      return <CircleCheck {...props} />;
    case 'x':
      return <OctagonX {...props} />;
    case 'ban':
      return <Ban {...props} />;
    case 'pencil':
      return <PencilLine {...props} />;
    case 'lock':
      return <Lock {...props} />;
    case 'file':
      return <FileText {...props} />;
    case 'shield':
      return <ShieldCheck {...props} />;
    case 'unlink':
      return <Unlink {...props} />;
    case 'clock':
      return <Clock {...props} />;
    case 'triangle':
      return <TriangleAlert {...props} />;
    case 'info':
      return <Info {...props} />;
  }
}

export interface StatusBadgeProps {
  lang: Lang;
  /** Trạng thái nghiệp vụ hoặc kind cũ; bỏ trống khi dùng status thô. */
  kind?: BusinessStatus | StatusKind;
  /** Chuỗi trạng thái thô từ server (PASS/FAIL/UNBOUND…): ánh xạ token/icon, giữ nguyên chữ. */
  status?: string;
  /** Nhãn tùy biến; mặc định nhãn i18n theo trạng thái (hoặc chuỗi thô). */
  label?: string;
}

export function StatusBadge({ kind, status, lang, label }: StatusBadgeProps) {
  const resolved: BusinessStatus =
    status !== undefined
      ? mapStatusString(status)
      : kind !== undefined && isBusinessStatus(kind)
        ? kind
        : KIND_TO_STATUS[kind ?? 'idle'];
  const meta = STATUS_META[resolved];
  const testIdKind = status !== undefined ? resolved : (kind ?? resolved);
  return (
    <span
      data-testid={`badge-${testIdKind}`}
      data-status={resolved}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${meta.className}`}
    >
      <StatusIcon status={resolved} />
      {label ?? status ?? t(lang, meta.labelKey)}
    </span>
  );
}
