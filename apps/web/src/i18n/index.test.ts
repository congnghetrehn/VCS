// Test i18n t() — vi/en + khóa thiếu trả key (OQ-063).
import { describe, expect, it } from 'vitest';
import { I18N_KEYS, t } from './index.js';
import { en } from './en.js';
import { vi } from './vi.js';

describe('i18n t()', () => {
  it('dịch vi/en', () => {
    expect(t('vi', 'sim.run')).toBe('Chạy');
    expect(t('en', 'sim.run')).toBe('Run');
    expect(t('vi', 'tags.col.name')).toBe('Tên');
    expect(t('en', 'tags.col.name')).toBe('Name');
  });

  it('khóa thiếu → trả chính key', () => {
    expect(t('vi', 'khong.co.key')).toBe('khong.co.key');
    expect(t('en', 'khong.co.key')).toBe('khong.co.key');
  });

  it('mọi key trong I18N_KEYS đều có ở cả vi + en (không thiếu/không thừa)', () => {
    for (const key of I18N_KEYS) {
      expect(vi[key], `vi thiếu ${key}`).toBeTruthy();
      expect(en[key], `en thiếu ${key}`).toBeTruthy();
    }
    expect(Object.keys(vi)).toHaveLength(I18N_KEYS.length);
    expect(Object.keys(en)).toHaveLength(I18N_KEYS.length);
  });
});

describe('chữ hẹn phase đã qua (OQ-693)', () => {
  const stale =
    /M6\.[0-9]|P6\.[0-9]\.[0-9]|đến ở M|chưa bật được ở phase|Tạm dùng|arrive in|in this phase|This phase only|meanwhile|phase này chỉ|cổng chặn ở/;

  it('note wizard controller/pack là mô tả hiện hành, trỏ màn thật (vi/en)', () => {
    for (const dict of [vi, en]) {
      expect(dict['wizard.controller.note']).not.toMatch(stale);
      expect(dict['wizard.controller.note']).toContain('Controller');
      expect(dict['wizard.packs.note']).not.toMatch(stale);
      expect(dict['wizard.packs.coreScenarios']).not.toMatch(stale);
      expect(dict['wizard.packs.coreScenarios']).toContain('core-scenarios');
    }
    expect(vi['wizard.packs.note']).toContain('Thư viện');
    expect(en['wizard.packs.note']).toContain('Libraries');
  });

  it('shell.next.* placeholder không hẹn phase đã qua, trỏ mục menu thật', () => {
    for (const key of I18N_KEYS.filter((k) => k.startsWith('shell.next.'))) {
      expect(vi[key], `vi ${key}`).not.toMatch(stale);
      expect(en[key], `en ${key}`).not.toMatch(stale);
    }
  });

  it('verify.coverage.subtitle không hẹn cổng chặn phase đã qua', () => {
    expect(vi['verify.coverage.subtitle']).not.toMatch(stale);
    expect(en['verify.coverage.subtitle']).not.toMatch(stale);
  });
});
