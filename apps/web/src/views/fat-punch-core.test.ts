// Regression OQ-711: waive punch điền đủ lý do + hạn 2027-06-30 vẫn
// FAT-E019 Unrecognized key "waiver" vì web gửi payload lồng.
import { describe, expect, it } from 'vitest';
import { fatPunchTransitionBodySchema } from '@vcs/schemas';
import { buildPunchTransitionBody, waiverExpiresOf } from './fat-punch-core.js';

describe('buildPunchTransitionBody (P6.7.5)', () => {
  it('waive đủ lý do + hạn: body phẳng qua schema strict, không khóa waiver', () => {
    const body = buildPunchTransitionBody('waived', 'chấp nhận rủi ro', '2027-06-30T00:00');
    expect(body).not.toHaveProperty('waiver');
    expect(body.reason).toBe('chấp nhận rủi ro');
    expect(body.expires).toBe(new Date('2027-06-30T00:00').toISOString());
    expect(fatPunchTransitionBodySchema.safeParse(body).success).toBe(true);
  });

  it('waive thiếu hạn: bỏ expires để server chặn PUN-E003, vẫn qua schema hình', () => {
    const body = buildPunchTransitionBody('waived', 'lý do', '');
    expect(body).toEqual({ to: 'waived', reason: 'lý do' });
    expect(fatPunchTransitionBodySchema.safeParse(body).success).toBe(true);
  });

  it('payload lồng cũ bị schema chặn (chứng minh nguyên nhân gốc)', () => {
    const legacy = { to: 'waived', waiver: { reason: 'x', expiresAt: '2027-06-30' } };
    expect(fatPunchTransitionBodySchema.safeParse(legacy).success).toBe(false);
  });

  it('transition thường chỉ {to}; hiển thị hạn đọc expires, fallback expiresAt', () => {
    expect(buildPunchTransitionBody('in-progress', 'bỏ qua', '2027-06-30T00:00')).toEqual({
      to: 'in-progress',
    });
    expect(waiverExpiresOf({ expires: '2027-06-30' })).toBe('2027-06-30');
    expect(waiverExpiresOf({ expiresAt: '2027-06-30' })).toBe('2027-06-30');
    expect(waiverExpiresOf(null)).toBe('');
  });
});
