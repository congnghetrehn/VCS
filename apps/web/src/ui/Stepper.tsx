// Stepper — @vcs/web (P6.7.4): chỉ báo bước wizard dùng chung theo
// mock Import: xong = vòng ✓ xanh, hiện tại = vòng primary có quầng,
// sắp tới = vòng rỗng mờ, thanh nối đổi màu theo tiến độ. Chỉ trình
// bày: điều hướng bước do caller (nút Tiếp tục/Quay lại), bước không
// bấm được để không nhảy cóc qua validate của wizard.

import { Check } from 'lucide-react';

export type StepState = 'done' | 'current' | 'todo';

/** Trạng thái bước theo vị trí so với bước hiện tại (thuần, test được). */
export function stepState(index: number, currentIndex: number): StepState {
  if (index < currentIndex) return 'done';
  if (index === currentIndex) return 'current';
  return 'todo';
}

export interface StepperItem {
  id: string;
  label: string;
}

export interface StepperProps {
  items: readonly StepperItem[];
  /** Chỉ số bước hiện tại (0-based). */
  currentIndex: number;
  ariaLabel: string;
  /** Tiền tố data-testid từng bước: `${prefix}-${id}`. */
  testIdPrefix?: string;
  /** data-testid của cả stepper. */
  testId?: string;
}

export function Stepper(props: StepperProps) {
  return (
    <ol
      aria-label={props.ariaLabel}
      data-testid={props.testId}
      className="flex flex-wrap items-center gap-y-2"
    >
      {props.items.map((item, index) => {
        const state = stepState(index, props.currentIndex);
        return (
          <li
            key={item.id}
            data-testid={
              props.testIdPrefix !== undefined ? `${props.testIdPrefix}-${item.id}` : undefined
            }
            data-step-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
            className="flex items-center"
          >
            <span
              aria-hidden="true"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${
                state === 'done'
                  ? 'border-ok bg-ok-bg text-ok'
                  : state === 'current'
                    ? 'border-action-primary-border bg-action-primary-bg text-action-primary-text ring-4 ring-row-selected'
                    : 'border-line bg-surface text-muted'
              }`}
            >
              {state === 'done' ? <Check size={16} strokeWidth={3} /> : String(index + 1)}
            </span>
            <span
              className={`px-2 text-sm whitespace-nowrap ${
                state === 'current'
                  ? 'font-bold text-ink'
                  : state === 'done'
                    ? 'font-semibold text-ink'
                    : 'text-muted'
              }`}
            >
              {item.label}
            </span>
            {index < props.items.length - 1 && (
              <span
                aria-hidden="true"
                className={`mx-1 h-0.5 w-8 shrink-0 rounded ${
                  index < props.currentIndex ? 'bg-ok' : 'bg-line'
                }`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
