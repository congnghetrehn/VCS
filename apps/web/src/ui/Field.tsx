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

/** Lớp ô nhập chuẩn token (text/select/textarea). */
export const inputClassName =
  'min-h-11 rounded border border-line bg-surface px-2 text-ink disabled:bg-readonly disabled:text-muted aria-[invalid=true]:border-notice-error-border';
