// Registry version (docs/specs/version-framework-spec.md/§3, P5.1b).
// Registry là DỮ LIỆU (file YAML), không phải code rẽ nhánh theo version
// (VF-3.1): thêm version = thêm mục dữ liệu + adapter tương ứng.
// Nguồn sự thật máy đọc được: docs/compat-matrix.yaml; bản con người đọc:
// docs/compat-matrix.md — hai file phải khớp (test đối chiếu ở
// packages/vendor-siemens/src/versions/matrix.test.ts, VF-§10).

import { parseYamlWithSchema, type ParseYamlResult } from '@vcs/schemas';
import { z } from 'zod';

/** Mức hỗ trợ của một tổ hợp version trong matrix (VF-§2). */
export const supportLevelSchema = z.enum(['primary', 'supported', 'planned', 'unsupported']);
export type SupportLevel = z.infer<typeof supportLevelSchema>;

/** Một hàng của compatibility matrix (VF-3.2): một tổ hợp
 * TIA Portal + PLCSIM Advanced + firmware + Openness + SimaticML. */
export const registryEntrySchema = z.strictObject({
  /** ID ổn định để tham chiếu hàng, vd "siemens-tia-21.0-plcsim-8.0". */
  id: z.string().min(1),
  /** Vendor, vd "siemens". Chuỗi tự do có kiểm dạng — vendor mới không
   * phải sửa schema (VF-§2, VF-§9.2). */
  vendor: z.string().min(1),
  /** TIA Portal, vd "V21.0", "V19" (dạng ngắn của golden, VF-7.2). */
  tia: z.string().regex(/^V\d+(\.\d+)?$/),
  /** Mô tả đầy đủ cho bảng đọc, vd "V21.0 (bản gốc, 21.0.0.0)". */
  tiaDetail: z.string().min(1),
  /** PLCSIM Advanced, vd "8.0", "6.0". */
  plcsim: z.string().regex(/^\d+\.\d+$/),
  /** Mô tả đầy đủ, vd "V8.0 Update 1". */
  plcsimDetail: z.string().min(1),
  /** Firmware S7-1500, vd "V4.1", "V3.1". */
  firmware: z.string().regex(/^V\d+\.\d+(\.\d+)?$/),
  /** TIA Openness, vd "V21", "V19". */
  openness: z.string().regex(/^V\d+$/),
  /** Mô tả đầy đủ, vd "V21 (16 assembly, token mới)". */
  opennessDetail: z.string().min(1),
  /** SimaticML, vd "Engineering V21". */
  simaticml: z.string().regex(/^Engineering V\d+$/),
  supportLevel: supportLevelSchema,
  /** Khả năng của tổ hợp version này theo matrix (VF-§2): export,
   * import-symbols, import-logic, lockstep, ... — đây là khả năng của
   * tổ hợp vendor, KHÔNG phải trạng thái implement của VCS (xem
   * docs/STATE.md). Tổ hợp unsupported/planned có capabilities rỗng. */
  capabilities: z.array(z.string()).default([]),
  /** Điều kiện để dùng tổ hợp này, vd nhóm Windows, bản API (VF-3.2). */
  requires: z.array(z.string()).default([]),
  /** Hạn chế đã biết của tổ hợp này (VF-3.2). */
  knownLimitations: z.array(z.string()).default([]),
  /** Bằng chứng đo cho tổ hợp này (VF-3.2/3.3): liên kết tới T-002/T-003
   * hoặc ghi rõ "chưa đo — cần ...". Registry KHÔNG được nói dối: chỉ
   * ghi primary/supported khi đã có bằng chứng đo; chưa đo thì planned
   * + mục OQ (VF-3.3). */
  measuredBy: z.string().min(1),
});
export type RegistryEntry = z.infer<typeof registryEntrySchema>;

/** Registry: toàn bộ compatibility matrix (hiện chỉ có Siemens; vendor mới
 * là bảng matrix riêng của vendor đó — VF-3.6). */
export const registrySchema = z.strictObject({
  version: z.literal(1),
  entries: z.array(registryEntrySchema).min(1),
});
export type VersionRegistry = z.infer<typeof registrySchema>;

/** Phân tích file registry YAML (docs/compat-matrix.yaml). Lỗi schema
 * (khóa lạ, mức hỗ trợ sai, chuỗi version sai dạng) → diagnostics
 * PRJ-E003; lỗi cú pháp YAML → PRJ-E002 (theo @vcs/schemas/yaml). */
export function parseRegistryYaml(file: string, text: string): ParseYamlResult<VersionRegistry> {
  return parseYamlWithSchema(file, text, registrySchema);
}

/** Version TIA đã chuẩn hóa: "21", "V21", "V21.0" → { major: 21, ... }.
 * Chỉ nhận dạng major[.minor] (đúng regex golden VF-7.2); "21.0.0.0"
 * hay "abc" → undefined (VersionSelector báo VER-E001). */
export interface ParsedTiaVersion {
  major: number;
  minor?: number;
}

export function parseTiaVersion(raw: string): ParsedTiaVersion | undefined {
  const m = /^V?(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (m === null) return undefined;
  const major = Number(m[1]);
  const minor = m[2] === undefined ? undefined : Number(m[2]);
  return minor === undefined ? { major } : { major, minor };
}

/** Hai version TIA có khớp nhau không: major phải bằng; minor của yêu cầu
 * (nếu có) phải bằng minor của hàng matrix. Vd "21" khớp "V21.0";
 * "V21.1" không khớp "V21.0". */
export function tiaVersionsMatch(requested: ParsedTiaVersion, row: ParsedTiaVersion): boolean {
  if (requested.major !== row.major) return false;
  return requested.minor === undefined || requested.minor === row.minor;
}

/** Major của PLCSIM API: "8.0" → 8, "6.0" → 6. */
export function plcsimApiMajor(plcsim: string): number {
  return Number(plcsim.split('.')[0]);
}
