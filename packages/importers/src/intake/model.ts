// Model intake trung lập hãng — @vcs/importers (M6.8, P6.8.1
// docs/plans/P6.8.1.md). Khái niệm chung program/data type/tag/routine/
// diagnostic/fingerprint; tên riêng hãng chỉ nằm ở facts/diagnostic chi
// tiết. Rung chỉ intake/tư vấn, exporter Openness vẫn nguồn chuẩn FAT.

import { INTAKE_CATALOG, type Diagnostic } from '@vcs/schemas';

/** Giới hạn mặc định archive + sidecar (cấu hình được, plan mục 5). */
export interface IntakeLimits {
  /** Kích thước file archive tối đa, byte (mặc định 1 GiB). */
  maxFileBytes: number;
  /** Số entry zip tối đa (mặc định 100.000). */
  maxEntries: number;
  /** Tổng kích thước giải nén khai báo tối đa, byte (mặc định 4 GiB). */
  maxUncompressedBytes: number;
  /** Tỉ lệ nén tối đa giải nén/nén (mặc định 100:1). */
  maxCompressionRatio: number;
  /** Timeout một lệnh sidecar, ms (mặc định 120 s). */
  timeoutMs: number;
  /** Trần stdout sidecar, byte (mặc định 64 MiB). */
  maxStdoutBytes: number;
  /** Trần stderr sidecar, byte (mặc định 1 MiB). */
  maxStderrBytes: number;
}

export const DEFAULT_INTAKE_LIMITS: IntakeLimits = {
  maxFileBytes: 1024 * 1024 * 1024,
  maxEntries: 100_000,
  maxUncompressedBytes: 4 * 1024 * 1024 * 1024,
  maxCompressionRatio: 100,
  timeoutMs: 120_000,
  maxStdoutBytes: 64 * 1024 * 1024,
  maxStderrBytes: 1024 * 1024,
};

/** Kiểm giới hạn cấu hình: mọi trần phải hữu hạn và > 0. */
export function resolveIntakeLimits(partial?: Partial<IntakeLimits>): IntakeLimits {
  const limits: IntakeLimits = { ...DEFAULT_INTAKE_LIMITS, ...(partial ?? {}) };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`giới hạn intake ${key} phải là số hữu hạn > 0, nhận ${String(value)}`);
    }
  }
  return limits;
}

/** Tạo Diagnostic intake từ catalog (severity/hint một nguồn). */
export function intakeDiag(code: string, message: string, file?: string): Diagnostic {
  const info = INTAKE_CATALOG.get(code);
  const d: Diagnostic = {
    code,
    severity: info?.severity ?? 'error',
    message,
  };
  if (file !== undefined) d.file = file;
  if (info?.hint !== undefined) d.hint = info.hint;
  return d;
}

/** Nguồn binary sidecar theo thứ tự resolver (plan mục 4). */
export type RungBinarySource = 'configured' | 'packaged' | 'env-override';

export interface RungHealth {
  /** true khi binary khớp manifest + doctor đạt version/model/canonical. */
  available: boolean;
  /** Version rung kỳ vọng theo manifest (ghim), vd "0.1.0". */
  expectedVersion: string;
  expectedModelVersion: number;
  expectedCanonicalVersion: number;
  platform: string;
  arch: string;
  /** Nguồn binary đã chọn; vắng khi không tìm thấy binary nào. */
  source?: RungBinarySource;
  /** Đường dẫn binary đã chọn (hiện override tường minh khi env). */
  binaryPath?: string;
  /** SHA-256 đo thật của binary; vắng khi chưa/không đo được. */
  binarySha256?: string;
  /** Version rung doctor báo; vắng khi doctor chưa chạy/đạt. */
  doctorVersion?: string;
  doctorModelVersion?: number;
  doctorCanonicalVersion?: number;
  /** Định dạng doctor báo đọc được (id), khi doctor đạt. */
  formats?: string[];
  diagnostics: Diagnostic[];
}

export interface IntakeCounts {
  programs: number;
  dataTypes: number;
  tags: number;
  routines: number;
  rungs: number;
  textLines: number;
  modules: number;
  tasks: number;
  addOns: number;
  diagnostics: { error: number; warning: number; info: number };
}

export interface IntakeFact {
  label: string;
  value: string;
}

/** Kết quả inspect một archive qua sidecar (chỉ đếm/facts/fingerprint/
 * diagnostics — không chứa logic chương trình, protected là opaque). */
export interface IntakeInspectResult {
  /** true khi sidecar đọc được archive (exit 0 + JSON đúng schema). */
  ok: boolean;
  /** Phân loại kết quả để CLI map exit code 0/2/3. */
  outcome: 'readable' | 'rejected' | 'sidecar-unavailable';
  fileName: string;
  fileSizeBytes: number;
  /** SHA-256 file gốc (đo trước và sau, phải khớp). */
  fileSha256: string;
  /** Số entry zip qua archive guard; vắng khi guard chặn trước khi đếm xong. */
  archiveEntries?: number;
  counts?: IntakeCounts;
  facts?: IntakeFact[];
  /** Fingerprint logic của rung (chỉ so trong cùng đường đọc). */
  fingerprint?: string;
  /** Số block protected opaque đếm từ model rung. */
  protectedBlocks?: number;
  /** Version rung/model đã đọc (từ health + JSON). */
  rungVersion?: string;
  modelVersion?: number;
  diagnostics: Diagnostic[];
}
