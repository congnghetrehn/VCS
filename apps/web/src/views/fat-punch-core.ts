// Lõi thuần màn punch FAT — @vcs/web (hotfix P6.7.5, OQ-711).
// Hợp đồng transition là PHẲNG {to, reason?, expires?} theo
// fatPunchTransitionBodySchema (strictObject); bản cũ gửi lồng
// {waiver:{reason, expiresAt}} nên server chặn FAT-E019
// Unrecognized key "waiver" dù điền đủ lý do + hạn.
import type { FatPunchTransitionBody } from '@vcs/schemas';

export type PunchTransitionTarget = FatPunchTransitionBody['to'];

/**
 * Dựng body transition. Waive: reason + expires phẳng; hạn trống thì
 * bỏ trường để server chặn đúng mã PUN-E003 (không gửi chuỗi rỗng
 * thành hạn không hợp lệ khó đọc). `expiresLocal` là giá trị
 * input datetime-local; chuyển ISO như hành vi cũ.
 */
export function buildPunchTransitionBody(
  to: PunchTransitionTarget,
  waiverReason: string,
  waiverExpiresLocal: string,
): FatPunchTransitionBody {
  if (to !== 'waived') return { to };
  return {
    to,
    reason: waiverReason,
    ...(waiverExpiresLocal !== ''
      ? { expires: new Date(waiverExpiresLocal).toISOString() }
      : {}),
  };
}

/** Hạn waiver đã lưu là `expires`; fallback `expiresAt` dữ liệu cũ. */
export function waiverExpiresOf(waiver: Record<string, unknown> | null): string {
  if (waiver === null) return '';
  if (typeof waiver['expires'] === 'string') return waiver['expires'];
  if (typeof waiver['expiresAt'] === 'string') return waiver['expiresAt'];
  return '';
}
