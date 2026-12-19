// ZodForm tối thiểu — @vcs/web (P6.0.4 §5.2): form từ cấu hình trường
// + schema zod (kiểu cấu trúc safeParse — web không thêm dep zod trực
// tiếp, schema lấy từ @vcs/schemas). Lỗi hiển thị tại ô kèm hướng sửa
// từ message của schema; trường text/number/bool/select.

import { useState } from 'react';
import { t, type Lang } from '../i18n/index.js';

export interface ZodIssueLike {
  path: readonly PropertyKey[];
  message: string;
}

export interface ZodSchemaLike<T> {
  safeParse: (
    data: unknown,
  ) =>
    | { success: true; data: T }
    | { success: false; error: { issues: readonly ZodIssueLike[] } };
}

export type FormFieldType = 'text' | 'number' | 'bool' | 'select';

export interface FormField {
  name: string;
  label: string;
  type: FormFieldType;
  options?: readonly { value: string; label: string }[];
  hint?: string;
}

/** Gom lỗi theo tên trường (issue đầu tiên mỗi trường). */
export function fieldErrors(
  issues: readonly ZodIssueLike[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? '');
    if (key !== '' && out[key] === undefined) out[key] = issue.message;
  }
  return out;
}

/** Chuyển giá trị thô của form theo loại trường trước khi parse schema. */
export function coerceValues(
  fields: readonly FormField[],
  raw: Record<string, string | boolean>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const value = raw[field.name];
    if (field.type === 'number') {
      out[field.name] =
        typeof value === 'string' && value.trim() !== '' ? Number(value) : undefined;
    } else if (field.type === 'bool') {
      out[field.name] = value === true;
    } else {
      out[field.name] = typeof value === 'string' ? value : '';
    }
  }
  return out;
}

export interface ZodFormProps<T> {
  fields: readonly FormField[];
  schema: ZodSchemaLike<T>;
  lang: Lang;
  initial?: Record<string, string | boolean>;
  submitLabel?: string;
  onSubmit: (data: T) => void;
}

export function ZodForm<T>(props: ZodFormProps<T>) {
  const [raw, setRaw] = useState<Record<string, string | boolean>>(props.initial ?? {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const validate = (nextRaw: Record<string, string | boolean>): boolean => {
    const result = props.schema.safeParse(coerceValues(props.fields, nextRaw));
    if (result.success) {
      setErrors({});
      return true;
    }
    setErrors(fieldErrors(result.error.issues));
    return false;
  };

  return (
    <form
      data-testid="zod-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setSubmitted(true);
        const result = props.schema.safeParse(coerceValues(props.fields, raw));
        if (result.success) {
          setErrors({});
          props.onSubmit(result.data);
        } else {
          setErrors(fieldErrors(result.error.issues));
        }
      }}
    >
      {props.fields.map((field) => {
        const error = errors[field.name];
        const errorId = `zodform-${field.name}-error`;
        const value = raw[field.name];
        const update = (v: string | boolean): void => {
          const next = { ...raw, [field.name]: v };
          setRaw(next);
          if (submitted) validate(next);
        };
        return (
          <div key={field.name} className="mt-3">
            <label className="block" htmlFor={`zodform-${field.name}`}>
              {field.label}
            </label>
            {field.type === 'bool' ? (
              <input
                id={`zodform-${field.name}`}
                data-testid={`field-${field.name}`}
                type="checkbox"
                className="min-h-11 min-w-11"
                checked={value === true}
                aria-invalid={error !== undefined}
                aria-describedby={error !== undefined ? errorId : undefined}
                onChange={(e) => {
                  update(e.target.checked);
                }}
              />
            ) : field.type === 'select' ? (
              <select
                id={`zodform-${field.name}`}
                data-testid={`field-${field.name}`}
                className="min-h-11 w-full rounded border border-line bg-surface px-2"
                value={typeof value === 'string' ? value : ''}
                aria-invalid={error !== undefined}
                aria-describedby={error !== undefined ? errorId : undefined}
                onChange={(e) => {
                  update(e.target.value);
                }}
              >
                {(field.options ?? []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`zodform-${field.name}`}
                data-testid={`field-${field.name}`}
                type={field.type === 'number' ? 'number' : 'text'}
                className="min-h-11 w-full rounded border border-line bg-surface px-2"
                value={typeof value === 'string' ? value : ''}
                aria-invalid={error !== undefined}
                aria-describedby={error !== undefined ? errorId : undefined}
                onChange={(e) => {
                  update(e.target.value);
                }}
              />
            )}
            {field.hint !== undefined && <p className="text-sm text-muted">{field.hint}</p>}
            {error !== undefined && (
              <p id={errorId} role="alert" className="text-sm text-err" data-testid={`field-error-${field.name}`}>
                {error}
              </p>
            )}
          </div>
        );
      })}
      <button
        type="submit"
        data-testid="zodform-submit"
        className="mt-4 min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink"
      >
        {props.submitLabel ?? t(props.lang, 'ui.form.submit')}
      </button>
    </form>
  );
}
