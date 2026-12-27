// InfoChip + Card — @vcs/web (P6.7.4): chip số liệu thông tin và thẻ
// nội dung dùng chung cho màn legacy (Import/Tags/C&E) theo mock:
// card viền + nền surface + bo 12px, tiêu đề kèm icon lucide + một
// dòng hướng dẫn muted; chip nền info nhạt, nhãn + giá trị đậm, số
// tabular-nums. Màu chỉ từ token --vcs-*.

import type { ReactNode } from 'react';

export interface InfoChipProps {
  label: string;
  value: ReactNode;
  testId?: string;
}

export function InfoChip(props: InfoChipProps) {
  return (
    <span
      data-testid={props.testId}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-notice-info-border bg-notice-info-bg px-3 py-1 text-sm text-notice-info-fg"
    >
      <span>{props.label}:</span>
      <strong className="font-bold tabular-nums">{props.value}</strong>
    </span>
  );
}

export interface CardProps {
  title?: ReactNode;
  /** Icon lucide cạnh tiêu đề (aria-hidden do caller đặt). */
  icon?: ReactNode;
  hint?: string;
  testId?: string;
  children: ReactNode;
}

export function Card(props: CardProps) {
  return (
    <section
      data-testid={props.testId}
      className="rounded-xl border border-line bg-surface p-4 shadow-sm"
    >
      {props.title !== undefined && (
        <h3 className="flex items-center gap-2 text-base font-bold text-ink">
          {props.icon}
          {props.title}
        </h3>
      )}
      {props.hint !== undefined && <p className="mt-1 text-sm text-muted">{props.hint}</p>}
      <div className={props.title !== undefined ? 'mt-3' : undefined}>{props.children}</div>
    </section>
  );
}

/** Lớp bảng dùng chung màn legacy: header dính, kẻ hàng, hover, cuộn
 * ngang trong card (bảng rộng không bóp cột dính chữ). */
export const legacyTableWrapClass =
  'overflow-auto rounded-lg border border-line bg-table-bg';
export const legacyTableClass = 'w-full border-collapse text-sm';
export const legacyThClass =
  'sticky top-0 z-10 border-b border-line bg-surface-2 px-3 py-2.5 text-left text-xs font-bold tracking-wide whitespace-nowrap text-muted uppercase';
export const legacyTdClass = 'border-b border-line px-3 py-2.5 align-middle';
export const legacyRowClass = 'hover:bg-row-hover';
