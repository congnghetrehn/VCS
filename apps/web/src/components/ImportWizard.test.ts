// Test thuần ánh xạ confidence → badge (P6.7.4).
import { describe, expect, it } from 'vitest';
import { confidenceKind } from './ImportWizard.js';

describe('confidenceKind (P6.7.4)', () => {
  it('high = ok, medium = warn, low/khác = error', () => {
    expect(confidenceKind('high')).toBe('ok');
    expect(confidenceKind('medium')).toBe('warn');
    expect(confidenceKind('low')).toBe('error');
    expect(confidenceKind('')).toBe('error');
  });
});
