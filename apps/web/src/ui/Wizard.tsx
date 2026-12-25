// Wizard khung bước — @vcs/web (P6.0.4 §5.2): bước có validate riêng,
// quay lại/tới/hoàn tất; nội dung từng bước do caller cấp (P6.0.5
// wizard tạo dự án dùng khung này).

import { useState, type ReactNode } from 'react';
import { t, type Lang } from '../i18n/index.js';
import { Button } from './Button.js';

export interface WizardStep {
  id: string;
  title: string;
  content: ReactNode;
  /** false → chặn sang bước sau (caller hiện lỗi trong content). */
  validate?: () => boolean;
}

export interface WizardProps {
  steps: readonly WizardStep[];
  lang: Lang;
  onFinish: () => void;
  onCancel?: () => void;
}

export function Wizard(props: WizardProps) {
  const [index, setIndex] = useState(0);
  const step = props.steps[index];
  if (step === undefined) return null;
  const last = index === props.steps.length - 1;
  return (
    <section data-testid="wizard">
      <ol className="flex flex-wrap gap-2" aria-label={t(props.lang, 'ui.wizard.step')}>
        {props.steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? 'step' : undefined}
            className={`rounded px-3 py-2 ${i === index ? 'bg-surface-3 font-bold' : 'text-muted'}`}
          >
            {t(props.lang, 'ui.wizard.step')} {i + 1}: {s.title}
          </li>
        ))}
      </ol>
      <div className="mt-4" data-testid={`wizard-step-${step.id}`}>
        {step.content}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {props.onCancel !== undefined && (
          <Button variant="ghost"
            data-testid="wizard-cancel"

            onClick={props.onCancel}
          >
            {t(props.lang, 'ui.confirm.cancel')}
          </Button>
        )}
        <Button variant="ghost"
          data-testid="wizard-back"
          disabled={index === 0}

          onClick={() => {
            setIndex((i) => Math.max(0, i - 1));
          }}
        >
          {t(props.lang, 'ui.wizard.back')}
        </Button>
        {last ? (
          <Button variant="primary"
            data-testid="wizard-finish"

            onClick={() => {
              if (step.validate === undefined || step.validate()) props.onFinish();
            }}
          >
            {t(props.lang, 'ui.wizard.finish')}
          </Button>
        ) : (
          <Button variant="primary"
            data-testid="wizard-next"

            onClick={() => {
              if (step.validate === undefined || step.validate()) {
                setIndex((i) => Math.min(props.steps.length - 1, i + 1));
              }
            }}
          >
            {t(props.lang, 'ui.wizard.next')}
          </Button>
        )}
      </div>
    </section>
  );
}
