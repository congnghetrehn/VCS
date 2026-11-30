// Chuẩn hóa tên tag (§8.6) — module lá, không import gì, để
// mapping.ts dùng được mà không tạo chu trình với normalize.ts
// (normalize.ts import headerRowIndex từ mapping.ts).

/** Loại làm sạch tên tag (F6, OQ-402): `leading-digit` = thêm `_` ở đầu
 *  vì tag bắt đầu bằng số; `illegal-chars` = thay ký tự không chuẩn
 *  bằng `_`. Tag vừa có ký tự lạ vừa bắt đầu bằng số xếp vào
 *  `illegal-chars`. null = không làm sạch. */
export type TagCleanKind = 'leading-digit' | 'illegal-chars';

/** Tên tag đã chuẩn hóa (§8.6). `cleaned` = true chỉ khi có ký tự lạ
// bị thay hoặc ký tự đầu bị thêm '_' (IO-W002); trim và space → '_'
// KHÔNG tính là làm sạch (bảng 3). `cleanKind` nêu lý do làm sạch
// (để validate gom IO-W002 theo loại). */
export function normalizeTagName(raw: string): { tag: string; cleaned: boolean; cleanKind: TagCleanKind | null } {
  const trimmed = raw.trim();
  const spaced = trimmed.replace(/\s+/g, '_');
  const legal = spaced.replace(/[^A-Za-z0-9_.-]/g, '_');
  const illegalReplaced = legal !== spaced;
  let out = legal;
  let leadingFixed = false;
  if (out !== '' && !/^[A-Za-z_]/.test(out)) {
    out = `_${out}`;
    leadingFixed = true;
  }
  return {
    tag: out,
    cleaned: illegalReplaced || leadingFixed,
    cleanKind: illegalReplaced ? 'illegal-chars' : leadingFixed ? 'leading-digit' : null,
  };
}
