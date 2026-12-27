// Button + IconButton — @vcs/web (P6.7.0 Q2 + P6.7.1): một nguồn nút
// bấm primary/secondary/danger/danger-outline/success/ghost (ghost
// nền/viền trong suốt lùi hẳn; danger-outline cho nút mở vùng nguy
// hiểm, danger đặc chỉ ở xác nhận cuối dialog), cỡ compact (ô bảng
// dày)/desktop/tablet (chạm ≥44px), loading/disabled/focus theo token
// hành động. Không tự chế
// lớp màu nút ở màn hình nữa (docs/specs/M6-webapp-spec.md/§5.3).

import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { LoaderCircle } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'danger'
  | 'danger-outline'
  | 'success'
  | 'ghost';
export type ButtonSize = 'compact' | 'desktop' | 'tablet';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:
    'border-action-primary-border bg-action-primary-bg text-action-primary-text hover:bg-action-primary-hover active:bg-action-primary-active',
  secondary:
    'border-action-secondary-border bg-action-secondary-bg text-action-secondary-text hover:bg-action-secondary-hover active:bg-action-secondary-active',
  danger:
    'border-action-danger-border bg-action-danger-bg text-action-danger-text hover:bg-action-danger-hover active:bg-action-danger-active',
  success:
    'border-action-success-border bg-action-success-bg text-action-success-text hover:bg-action-success-hover active:bg-action-success-active',
  'danger-outline':
    'border-action-danger-border bg-transparent text-err hover:bg-danger-zone active:bg-action-danger-bg active:text-action-danger-text',
  ghost:
    'border-transparent bg-transparent text-action-ghost-text hover:bg-action-ghost-hover active:bg-action-ghost-active',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  // compact: nút trong ô bảng dày (hàng gọn 36px) — min-h-8 vừa hàng,
  // không dùng cho hành động chính cần vùng chạm ≥44px.
  compact: 'min-h-8 px-2 text-sm',
  desktop: 'min-h-10 px-3',
  tablet: 'min-h-11 px-4',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Đang xử lý: khóa bấm, aria-busy, spinner (reduced-motion tắt quay). */
  loading?: boolean;
  lang?: Lang;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function Button(props: ButtonProps) {
  const {
    variant = 'secondary',
    size = 'tablet',
    loading = false,
    lang = 'vi',
    disabled,
    className,
    ref,
    children,
    type = 'button',
    ...rest
  } = props;
  const isDisabled = disabled === true || loading;
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-variant={variant}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border font-semibold disabled:cursor-not-allowed disabled:border-action-disabled-border disabled:bg-action-disabled-bg disabled:text-action-disabled-text ${SIZE_CLASS[size]} ${VARIANT_CLASS[variant]} ${className ?? ''}`}
    >
      {loading && (
        <LoaderCircle
          aria-hidden="true"
          size={16}
          className="animate-spin motion-reduce:animate-none"
        />
      )}
      {loading ? <span className="sr-only">{t(lang, 'ui.button.loading')}</span> : null}
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'children'> {
  /** Bắt buộc: nút chỉ icon phải có nhãn cho trình đọc màn hình. */
  'aria-label': string;
  children: ReactNode;
}

export function IconButton(props: IconButtonProps) {
  const { size = 'tablet', className, ...rest } = props;
  return (
    <Button
      {...rest}
      size={size}
      className={`${size === 'tablet' ? 'min-w-11' : size === 'compact' ? 'min-w-8' : 'min-w-10'} px-0 ${className ?? ''}`}
    />
  );
}

/** Lớp nút cho link trông như nút (giữ ngữ nghĩa <a>). */
export function buttonClassName(
  variant: ButtonVariant = 'secondary',
  size: ButtonSize = 'tablet',
): string {
  return `inline-flex items-center justify-center gap-2 rounded-lg border font-semibold ${SIZE_CLASS[size]} ${VARIANT_CLASS[variant]}`;
}
