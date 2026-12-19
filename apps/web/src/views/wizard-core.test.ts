// Test validate wizard tạo dự án (P6.0.5).
import { describe, expect, it } from 'vitest';
import {
  WIZARD_DEFAULT,
  isSampleTemplate,
  validateWizardBasics,
  wizardNextRoute,
  wizardToCreateBody,
} from './wizard-core.js';

describe('validateWizardBasics', () => {
  it('hợp lệ → không lỗi', () => {
    expect(validateWizardBasics({ ...WIZARD_DEFAULT, id: 'du-an-1', name: 'Dự án 1' })).toEqual([]);
  });
  it('id traversal/rỗng/bắt đầu gạch → wizard.error.id', () => {
    for (const id of ['', '../x', '-x', 'a..b', 'a/b']) {
      expect(validateWizardBasics({ ...WIZARD_DEFAULT, id, name: 'X' })).toContain('wizard.error.id');
    }
  });
  it('tên rỗng + plcScanMs < stepMs → lỗi tương ứng', () => {
    const errors = validateWizardBasics({
      ...WIZARD_DEFAULT,
      id: 'p1',
      name: ' ',
      stepMs: 20,
      plcScanMs: 10,
    });
    expect(errors).toContain('wizard.error.name');
    expect(errors).toContain('wizard.error.step');
  });
});

describe('wizardNextRoute + body', () => {
  it('io-list → data/sources, còn lại dashboard', () => {
    expect(wizardNextRoute({ ...WIZARD_DEFAULT, id: 'p1', template: 'io-list' })).toBe(
      '/p/p1/data/sources',
    );
    expect(wizardNextRoute({ ...WIZARD_DEFAULT, id: 'p1', template: 'hello-tags' })).toBe(
      '/p/p1/dashboard',
    );
  });
  it('mẫu nhận diện đúng; body trim id/name', () => {
    expect(isSampleTemplate('motor-interlock')).toBe(true);
    expect(isSampleTemplate('empty')).toBe(false);
    expect(
      wizardToCreateBody({ ...WIZARD_DEFAULT, id: ' p1 ', name: ' P1 ' }).id,
    ).toBe('p1');
  });
});

describe('wizard bổ sung', () => {
  it('seed không nguyên / stepMs 0 → wizard.error.step', () => {
    expect(
      validateWizardBasics({ ...WIZARD_DEFAULT, id: 'p1', name: 'P', seed: 1.5 }),
    ).toContain('wizard.error.step');
    expect(
      validateWizardBasics({ ...WIZARD_DEFAULT, id: 'p1', name: 'P', stepMs: 0 }),
    ).toContain('wizard.error.step');
  });
  it('id 101 ký tự → lỗi; io-list không phải mẫu', () => {
    expect(
      validateWizardBasics({ ...WIZARD_DEFAULT, id: 'a'.repeat(101), name: 'P' }),
    ).toContain('wizard.error.id');
    expect(isSampleTemplate('io-list')).toBe(false);
    expect(isSampleTemplate('crusher-sequence')).toBe(true);
  });
});
