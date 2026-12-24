// Kbd + HelpPopover — @vcs/web (P6.0.4 §5.2/§5.3): hiển thị phím tắt
// và popover trợ giúp (Esc đóng, aria-expanded).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import { IconButton } from './Button.js';

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-xs">
      {children}
    </kbd>
  );
}

export interface HelpPopoverProps {
  lang: Lang;
  title: string;
  children: ReactNode;
}

export function HelpPopover({ lang, title, children }: HelpPopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClick = (e: MouseEvent): void => {
      if (rootRef.current !== null && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-block">
      <IconButton variant="ghost" title={t(lang, 'ui.help.label')}
        data-testid="help-popover-button"
        aria-label={t(lang, 'ui.help.label')}
        aria-expanded={open}

        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <CircleHelp aria-hidden="true" size={18} />
      </IconButton>
      {open && (
        <span
          role="dialog"
          aria-label={title}
          data-testid="help-popover"
          className="absolute right-0 z-40 block w-72 rounded bg-surface p-3 text-ink shadow-xl"
        >
          <span className="flex items-start justify-between gap-2">
            <strong>{title}</strong>
            <IconButton variant="ghost" title={t(lang, 'ui.help.close')}
              aria-label={t(lang, 'ui.help.close')}
              className="underline"
              onClick={() => {
                setOpen(false);
              }}
            >
              ×
            </IconButton>
          </span>
          <span className="mt-2 block text-sm">{children}</span>
        </span>
      )}
    </span>
  );
}
