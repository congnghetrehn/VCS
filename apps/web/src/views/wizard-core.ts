// Logic thuần wizard tạo dự án (P6.0.5 §6.1): validate từng bước,
// không phụ thuộc React — test riêng ở wizard-core.test.ts.

import type { CreateProjectBody } from '@vcs/schemas';

export interface WizardState {
  id: string;
  name: string;
  language: 'vi' | 'en';
  seed: number;
  stepMs: number;
  plcScanMs: number;
  template: CreateProjectBody['template'];
  controller: CreateProjectBody['controller'];
}

export const WIZARD_DEFAULT: WizardState = {
  id: '',
  name: '',
  language: 'vi',
  seed: 1,
  stepMs: 10,
  plcScanMs: 10,
  template: 'empty',
  controller: 'demo-loopback',
};

const PROJECT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function validateWizardBasics(state: WizardState): string[] {
  const errors: string[] = [];
  if (
    state.id.length < 1 ||
    state.id.length > 100 ||
    !PROJECT_ID_RE.test(state.id) ||
    state.id.includes('..')
  ) {
    errors.push('wizard.error.id');
  }
  if (state.name.trim() === '') errors.push('wizard.error.name');
  if (
    !Number.isInteger(state.stepMs) ||
    !Number.isInteger(state.plcScanMs) ||
    state.stepMs < 1 ||
    state.plcScanMs < state.stepMs ||
    !Number.isInteger(state.seed)
  ) {
    errors.push('wizard.error.step');
  }
  return errors;
}

export function isSampleTemplate(template: WizardState['template']): boolean {
  return template === 'hello-tags' || template === 'motor-interlock' || template === 'crusher-sequence';
}

/** Route sau khi tạo+mở: io-list đi thẳng Import, còn lại dashboard. */
export function wizardNextRoute(state: WizardState): string {
  return state.template === 'io-list'
    ? `/p/${state.id}/data/sources`
    : `/p/${state.id}/dashboard`;
}

export function wizardToCreateBody(state: WizardState): CreateProjectBody {
  return {
    id: state.id.trim(),
    name: state.name.trim(),
    language: state.language,
    seed: state.seed,
    stepMs: state.stepMs,
    plcScanMs: state.plcScanMs,
    controller: state.controller,
    template: state.template,
  };
}
