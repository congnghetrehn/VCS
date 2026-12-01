// Lưu/đọc ce-profile.yaml (M3 §7.2, P3.5) — wrapper mỏng như io-list
// profile.ts. Profile parse bằng zod ở biên; lỗi → Error thường có thông
// điệp rõ (không mã Diagnostic mới — lỗi profile được CLI ánh xạ thành
// CE-E002 ở tầng import).

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { ceProfileSchema, type CeProfile } from '@vcs/schemas';

/** Lưu profile thành YAML (để ghi io/ce-profile.yaml). */
export function saveCeProfile(profile: CeProfile): string {
  return stringifyYaml(profile);
}

/** Đọc profile từ YAML; lỗi parse YAML hoặc zod → Error thường. */
export function loadCeProfile(text: string): CeProfile {
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Profile C&E YAML không parse được: ${detail}`);
  }
  const result = ceProfileSchema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Profile C&E không hợp lệ: ${details}`);
  }
  return result.data;
}
