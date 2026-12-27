// Tabs — @vcs/web (P6.7.0 Q2; P6.7.4 thêm variant segmented cho nav
// legacy): tab chuẩn ARIA, bàn phím mũi tên/Home/End, tab đang chọn
// kèm gạch chân + chữ đậm (underline) hoặc nền surface + chữ accent +
// bóng nhẹ trong khung segmented (không chỉ màu), chạm ≥44px. Nội
// dung panel do caller render theo value.

import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem {
  id: string;
  label: ReactNode;
  badge?: number;
  disabled?: boolean;
}

export interface TabsProps {
  items: readonly TabItem[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel: string;
  testIdPrefix?: string;
  /** segmented = khung nền xám + tab chọn nền surface (nav legacy P6.7.4). */
  variant?: 'underline' | 'segmented';
}

/** Chỉ số tab kế tiếp khi bấm phím điều hướng (thuần, test được). */
export function nextTabIndex(
  items: readonly { disabled?: boolean }[],
  current: number,
  key: string,
): number | null {
  const enabled = items.map((item, i) => (item.disabled === true ? -1 : i)).filter((i) => i >= 0);
  if (enabled.length === 0) return null;
  if (key === 'Home') return enabled[0] as number;
  if (key === 'End') return enabled[enabled.length - 1] as number;
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return null;
  const pos = enabled.indexOf(current);
  const delta = key === 'ArrowRight' ? 1 : -1;
  const next = enabled[(pos + delta + enabled.length) % enabled.length];
  return next ?? null;
}

export function Tabs(props: TabsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = props.items.findIndex((item) => item.id === props.value);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const next = nextTabIndex(props.items, index, e.key);
    if (next === null) return;
    e.preventDefault();
    const item = props.items[next];
    if (item === undefined) return;
    props.onChange(item.id);
    refs.current[next]?.focus();
  };

  const segmented = props.variant === 'segmented';
  return (
    <div
      role="tablist"
      aria-label={props.ariaLabel}
      data-variant={segmented ? 'segmented' : 'underline'}
      className={
        segmented
          ? 'flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-2 p-1'
          : 'flex flex-wrap items-center gap-1 border-b border-line'
      }
    >
      {props.items.map((item, index) => {
        const selected = item.id === props.value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={selected}
            aria-controls={`tabpanel-${item.id}`}
            tabIndex={selected || (current < 0 && index === 0) ? 0 : -1}
            disabled={item.disabled === true}
            data-testid={`${props.testIdPrefix ?? 'tab'}-${item.id}`}
            className={
              segmented
                ? `min-h-11 rounded-lg px-4 font-semibold disabled:cursor-not-allowed disabled:text-muted ${
                    selected
                      ? 'bg-surface font-bold text-accent shadow-sm ring-1 ring-line'
                      : 'text-muted hover:bg-row-hover hover:text-ink'
                  }`
                : `min-h-11 rounded-t px-3 disabled:cursor-not-allowed disabled:text-muted ${
                    selected
                      ? 'bg-row-selected font-bold text-ink underline decoration-2 underline-offset-4'
                      : 'text-muted hover:bg-row-hover hover:text-ink'
                  }`
            }
            onClick={() => {
              props.onChange(item.id);
            }}
            onKeyDown={(e) => {
              onKeyDown(e, index);
            }}
          >
            {item.label}
            {item.badge !== undefined && item.badge > 0 ? ` (${String(item.badge)})` : ''}
          </button>
        );
      })}
    </div>
  );
}
