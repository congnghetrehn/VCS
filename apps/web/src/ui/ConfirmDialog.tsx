// ConfirmDialog — @vcs/web (P6.0.4 §5.2): xác nhận lệnh nguy hiểm;
// nút xác nhận bật sau độ trễ ngắn (chống bấm nhầm theo SKILL-ui),
// Esc hủy, focus vào nút hủy trước (an toàn mặc định).

import { useEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';

export interface ConfirmDialogProps {
  open: boolean;
  lang: Lang;
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Độ trễ bật nút xác nhận, ms (mặc định 300 khi danger). */
  confirmDelayMs?: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, lang, danger } = props;
  const delay = props.confirmDelayMs ?? (danger === true ? 300 : 0);
  const [armed, setArmed] = useState(delay === 0);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setArmed(delay === 0);
    cancelRef.current?.focus();
    if (delay === 0) return;
    const timer = setTimeout(() => {
      setArmed(true);
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [open, delay]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/40 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-body"
      data-testid="confirm-dialog"
      onKeyDown={(e) => {
        if (e.key === 'Escape') props.onCancel();
      }}
    >
      <div className="w-full max-w-md rounded bg-surface p-4 text-ink shadow-xl">
        <h2 id="confirm-dialog-title" className="flex items-center gap-2 text-lg font-bold">
          {danger === true && <TriangleAlert aria-hidden="true" size={20} className="text-err" />}
          {props.title}
        </h2>
        <p id="confirm-dialog-body" className="mt-2">
          {props.body}
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            data-testid="confirm-cancel"
            className="min-h-11 rounded border border-line px-4"
            onClick={props.onCancel}
          >
            {t(lang, 'ui.confirm.cancel')}
          </button>
          <button
            type="button"
            data-testid="confirm-ok"
            disabled={!armed}
            className={`min-h-11 rounded px-4 font-semibold disabled:opacity-50 ${
              danger === true ? 'bg-action-danger-bg text-action-danger-text' : 'bg-action-primary-bg text-action-primary-text'
            }`}
            onClick={props.onConfirm}
          >
            {props.confirmLabel ?? t(lang, 'ui.confirm.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
