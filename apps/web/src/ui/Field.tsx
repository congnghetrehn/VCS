// Field — @vcs/web (P6.7.0 Q2): nhãn + help text + error text cho
// form, gắn aria-describedby/aria-invalid đúng chuẩn. Caller đặt
// id cho ô nhập và dùng fieldDescribedBy(id, help, error) +
// aria-invalid={error !== undefined} trên chính ô nhập.

import type { ReactNode } from 'react';
import { OctagonX } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';

export function fieldHelpId(id: string): string {
  return `${id}-help`;
}

export function fieldErrorId(id: string): string {
  return `${id}-error`;
}

/** Giá trị aria-describedby cho ô nhập theo help/error hiện có. */
export function fieldDescribedBy(
  id: string,
  help: string | undefined,
  error: string | undefined,
): string | undefined {
  const ids: string[] = [];
  if (help !== undefined) ids.push(fieldHelpId(id));
  if (error !== undefined) ids.push(fieldErrorId(id));
  return ids.length > 0 ? ids.join(' ') : undefined;
}

export interface FieldProps {
  id: string;
  label: string;
  lang: Lang;
  help?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}

export function Field(props: FieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={props.id} className="font-semibold">
        {props.label}
        {props.required === true && (
          <span className="text-notice-error-fg">
            {' '}
            *<span className="sr-only"> ({t(props.lang, 'ui.form.required')})</span>
          </span>
        )}
      </label>
      {props.children}
      {props.help !== undefined && (
        <p id={fieldHelpId(props.id)} className="text-sm text-muted">
          {props.help}
        </p>
      )}
      {props.error !== undefined && (
        <p
          id={fieldErrorId(props.id)}
          role="alert"
          className="flex items-center gap-1 text-sm font-semibold text-notice-error-fg"
        >
          <OctagonX aria-hidden="true" size={14} />
          {props.error}
        </p>
      )}
    </div>
  );
}

/** Lớp ô nhập chuẩn token (text/select/textarea): viền + nền surface,
 * vùng bấm min-h-11, focus ring toàn cục `--vcs-focus` (index.css). */
export const inputClassName =
  'min-h-11 rounded-lg border border-line bg-surface px-3 text-ink disabled:bg-readonly disabled:text-muted aria-[invalid=true]:border-notice-error-border';

/** Lớp select chuẩn (P6.7.4 đợt 2): cùng hệ ô nhập. */
export const selectClassName = inputClassName;

/** Lớp textarea chuẩn (P6.7.4 đợt 2): cùng hệ ô nhập + đệm dọc. */
export const textareaClassName = `${inputClassName} py-2`;

/** Lớp nhãn trường inline (nhãn bọc ô nhập hoặc gắn htmlFor). */
export const labelClassName = 'inline-flex flex-wrap items-center gap-2 font-semibold';

/** Tiêu đề màn legacy (h2) + tiêu đề mục/card (h3) phân cấp rõ. */
export const pageTitleClassName = 'text-xl font-bold text-ink';
export const sectionTitleClassName = 'text-base font-bold text-ink';

/** Thanh công cụ gom nhóm hành động một vùng. */
export const toolbarClassName = 'flex flex-wrap items-center gap-2';

/** Hàng chọn trong danh sách (raw button ngoại lệ đã khai): vùng bấm
 * ≥44px, hover rõ, trạng thái chọn nền + chữ đậm (không chỉ màu). */
export const rowButtonClassName =
  'flex min-h-11 w-full items-center gap-2 rounded-lg border border-line bg-surface px-3 text-left shadow-sm hover:bg-row-hover';
export const rowButtonSelectedClassName =
  'bg-row-selected font-bold text-accent ring-1 ring-line';
