// Test mapping chương trình gộp (X-008): tag tiền tố + sel.

import { describe, expect, it } from 'vitest';

import { experimentSel, mergedTag, parseEndpoint } from './target-plcsim.js';

describe('target-plcsim merged mapping', () => {
  it('mergedTag tiền tố phẳng eXX_', () => {
    expect(mergedTag('E01', 'q')).toBe('Exp_IO.e01_q');
    expect(mergedTag('E14', 'cyclic')).toBe('Exp_IO.e14_cyclic');
  });

  it('experimentSel E01..E14 -> 1..14, id lạ lỗi rõ', () => {
    expect(experimentSel('E01')).toBe(1);
    expect(experimentSel('E14')).toBe(14);
    expect(() => experimentSel('E15')).toThrow();
    expect(() => experimentSel('XX')).toThrow();
  });

  it('parseEndpoint giữ nguyên', () => {
    expect(parseEndpoint('tcp://127.0.0.1:4850')).toEqual({ host: '127.0.0.1', port: 4850 });
  });
});
