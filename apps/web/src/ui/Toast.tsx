// Toast chung — @vcs/web (P6.7.0 Q2): một kênh thông báo ngắn cho
// job + thao tác. Chính sách đóng: info/success tự đóng 6s, warning
// 12s, error KHÔNG tự biến mất (người dùng cần đọc + đóng tay) —
// lỗi job cũ tự mất sau 6s là mất bằng chứng thao tác. Màu kèm
// icon + nhãn mức; hành động tiếp theo gắn kèm khi có.

import { useEffect } from 'react';
import { create } from 'zustand';
import { CircleCheck, Info, OctagonX, TriangleAlert, X } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import type { AlertLevel } from './Alert.js';

export type ToastLevel = AlertLevel;

export interface ToastItem {
  id: number;
  level: ToastLevel;
  title: string;
  body?: string;
  code?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ToastInput {
  level: ToastLevel;
  title: string;
  body?: string;
  code?: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Thời gian tự đóng theo mức; null = không tự đóng (error). */
export function toastAutoDismissMs(level: ToastLevel): number | null {
  switch (level) {
    case 'error':
      return null;
    case 'warning':
      return 12_000;
    case 'info':
    case 'success':
    case 'neutral':
      return 6_000;
  }
}

export const TOAST_CAP = 5;

interface ToastState {
  toasts: ToastItem[];
  push: (item: ToastItem) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>()((set) => ({
  toasts: [],
  push: (item) => {
    set((s) => {
      // Quá cap: bỏ toast tự đóng cũ nhất trước, giữ error chưa đọc.
      const next = [...s.toasts, item];
      while (next.length > TOAST_CAP) {
        const idx = next.findIndex((x) => toastAutoDismissMs(x.level) !== null);
        next.splice(idx >= 0 ? idx : 0, 1);
      }
      return { toasts: next };
    });
  },
  dismiss: (id) => {
    set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
  },
}));

/** Đẩy toast từ bất cứ đâu (job/thao tác); trả id để đóng tay. */
export function pushToast(input: ToastInput): number {
  const id = nextId;
  nextId += 1;
  useToastStore.getState().push({ ...input, id });
  return id;
}

export function dismissToast(id: number): void {
  useToastStore.getState().dismiss(id);
}

const LEVEL_CLASS: Record<ToastLevel, string> = {
  info: 'border-notice-info-border bg-notice-info-bg text-notice-info-fg',
  success: 'border-notice-success-border bg-notice-success-bg text-notice-success-fg',
  warning: 'border-notice-warning-border bg-notice-warning-bg text-notice-warning-fg',
  error: 'border-notice-error-border bg-notice-error-bg text-notice-error-fg',
  neutral: 'border-notice-neutral-border bg-notice-neutral-bg text-notice-neutral-fg',
};

function LevelIcon({ level }: { level: ToastLevel }) {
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

function ToastCard({ item, lang }: { item: ToastItem; lang: Lang }) {
  const dismiss = useToastStore((s) => s.dismiss);
  useEffect(() => {
    const ms = toastAutoDismissMs(item.level);
    if (ms === null) return undefined;
    const timer = setTimeout(() => {
      dismiss(item.id);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [item.id, item.level, dismiss]);
  return (
    <div
      role={item.level === 'error' || item.level === 'warning' ? 'alert' : 'status'}
      data-testid="toast"
      data-level={item.level}
      className={`pointer-events-auto flex items-start gap-2 rounded border p-3 shadow-xl ${LEVEL_CLASS[item.level]}`}
    >
      <LevelIcon level={item.level} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          <span className="sr-only">{t(lang, `ui.alert.${item.level}`)}: </span>
          {item.title}
          {item.code !== undefined && <code className="ml-2 font-mono text-sm">{item.code}</code>}
        </p>
        {item.body !== undefined && <p className="mt-1 text-sm">{item.body}</p>}
        {item.actionLabel !== undefined && item.onAction !== undefined && (
          <button
            type="button"
            data-testid="toast-action"
            className="mt-1 min-h-11 font-semibold underline"
            onClick={() => {
              item.onAction?.();
              dismiss(item.id);
            }}
          >
            {item.actionLabel}
          </button>
        )}
      </div>
      <button
        type="button"
        data-testid="toast-dismiss"
        aria-label={t(lang, 'ui.toast.dismiss')}
        className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded"
        onClick={() => {
          dismiss(item.id);
        }}
      >
        <X aria-hidden="true" size={18} />
      </button>
    </div>
  );
}

/** Vùng toast cố định góc phải dưới; gắn một lần ở shell. */
export function ToastViewport({ lang }: { lang: Lang }) {
  const toasts = useToastStore((s) => s.toasts);
  if (toasts.length === 0) return null;
  return (
    <div
      data-testid="toast-viewport"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} lang={lang} />
      ))}
    </div>
  );
}
