// Schema pack/Library Manager — @vcs/schemas (M6 §11.4/§11.7 LB-01…03,
// P6.5.1 Q1–Q3=A, docs/plans/P6.5.1.md). Chỉ data pack: pack.yaml
// strict (khóa lạ là lỗi PCK-E001 — sai chính tả provides/requires mà
// bị bỏ qua sẽ bật pack thiếu nội dung im lặng) + SHA256SUMS bắt buộc;
// packs.lock.yaml ghim id+version+source+hash. Chưa PKI: hash là mỏ
// neo duy nhất (docs/open-questions.md/OQ-662).

import { z } from 'zod';
import { parseYamlWithSchema } from './yaml.js';
import { PCK_CATALOG } from './diagnostics-catalog.js';
import { diag, type Diagnostic } from './common.js';

/** Id pack: chữ thường, số, gạch ngang (vd core-hmi, acme-valves). */
export const PACK_ID_RE = /^[a-z][a-z0-9-]{1,63}$/;
/** Version pack: semver x.y.z thuần (không prerelease/build ở M6). */
export const PACK_VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
/** Khoảng version requires: `>=x.y[.z]`, `^x.y[.z]`, `=x.y.z`, `x.y.z`. */
export const PACK_RANGE_RE =
  /^(>=|\^|=)?(0|[1-9]\d*)\.(0|[1-9]\d*)(\.(0|[1-9]\d*))?$/;
export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

/** Loại nội dung pack cung cấp (spec §11.4 + docs/assets cho MD/ảnh/GLB). */
export const packProvidesKindSchema = z.enum([
  'scenarioTemplates',
  'sequenceTemplates',
  'equipmentModels',
  'processBlocks',
  'hmiSymbols',
  'faceplates',
  'hmiScreens',
  'alarmTemplates',
  'trainingScenarios',
  'reportTemplates',
  'namingConventions',
  'twinBehaviors',
  'ceTemplates',
  'importProfiles',
  'docs',
  'assets',
]);
export type PackProvidesKind = z.infer<typeof packProvidesKindSchema>;
export const PACK_PROVIDES_KINDS: readonly PackProvidesKind[] =
  packProvidesKindSchema.options;

const localized = z.strictObject({
  vi: z.string().min(1).max(500),
  en: z.string().min(1).max(500),
});
export type PackLocalizedText = z.output<typeof localized>;

/**
 * Glob provides: đường tương đối trong pack, đoạn `*` trong một cấp
 * hoặc `**` trọn đoạn; không `..`, không tuyệt đối, không backslash,
 * không `:` (ADS), không ký tự điều khiển. Kiểm sâu ở @vcs/packs.
 */
const providesGlobSchema = z
  .string()
  .min(1)
  .max(512)
  .refine(
    (s) =>
      !s.startsWith('/') &&
      !s.includes('\\') &&
      !s.includes(':') &&
      !s.split('/').includes('..') &&
      !s.split('/').includes('.') &&
      !s.split('/').includes(''),
    'glob provides phải là đường tương đối trong pack (không ../tuyệt đối/backslash/:/đoạn rỗng)',
  );

const providesSchema = z
  .partialRecord(
    packProvidesKindSchema,
    z.array(providesGlobSchema).min(1).max(64),
  )
  .refine((p) => Object.keys(p).length > 0, {
    message: 'provides phải khai ít nhất một loại nội dung',
  });

export const packManifestSchema = z.strictObject({
  id: z.string().regex(PACK_ID_RE, 'id pack phải dạng a-z0-9- bắt đầu bằng chữ thường'),
  version: z.string().regex(PACK_VERSION_RE, 'version pack phải semver x.y.z'),
  title: localized,
  description: localized.optional(),
  author: z.string().min(1).max(200).optional(),
  license: z.string().min(1).max(200).optional(),
  requires: z
    .strictObject({
      vcs: z.string().regex(PACK_RANGE_RE, 'requires.vcs phải dạng >=x.y, ^x.y hoặc x.y.z').optional(),
      packs: z
        .record(
          z.string().regex(PACK_ID_RE),
          z.string().regex(PACK_RANGE_RE, 'khoảng version pack phụ thuộc không hợp lệ'),
        )
        .optional(),
    })
    .optional(),
  provides: providesSchema,
  checksums: z.strictObject({
    algorithm: z.literal('sha256'),
    file: z.literal('SHA256SUMS'),
  }),
});
export type PackManifest = z.output<typeof packManifestSchema>;

/** Nguồn pack theo ưu tiên tăng dần: built-in < workspace < project. */
export const packSourceSchema = z.enum(['builtin', 'workspace', 'project']);
export type PackSource = z.infer<typeof packSourceSchema>;

export const packLockEntrySchema = z.strictObject({
  id: z.string().regex(PACK_ID_RE),
  version: z.string().regex(PACK_VERSION_RE),
  source: packSourceSchema,
  /** SHA-256 của pack.yaml đúng byte trên đĩa. */
  manifestHash: z.string().regex(SHA256_HEX_RE),
  /** SHA-256 của SHA256SUMS đúng byte trên đĩa. */
  sumsHash: z.string().regex(SHA256_HEX_RE),
  enabled: z.boolean(),
});
export type PackLockEntry = z.output<typeof packLockEntrySchema>;

export const packsLockSchema = z
  .strictObject({
    version: z.literal(1),
    packs: z.array(packLockEntrySchema).max(512),
  })
  .superRefine((lock, ctx) => {
    const seen = new Set<string>();
    lock.packs.forEach((entry, i) => {
      if (seen.has(entry.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['packs', i, 'id'],
          message: `packs.lock.yaml trùng id '${entry.id}'`,
        });
      }
      seen.add(entry.id);
    });
  });
export type PacksLock = z.output<typeof packsLockSchema>;

export interface ParsePackResult<T> {
  value?: T;
  diagnostics: Diagnostic[];
}

function remap<T>(r: { value?: T; diagnostics: Diagnostic[] }): ParsePackResult<T> {
  const diagnostics = r.diagnostics.map((d) => {
    const code =
      d.code === 'PRJ-E003' || d.code === 'PRJ-E002' ? 'PCK-E001' : d.code;
    if (!code.startsWith('PCK-')) return d;
    const hint = PCK_CATALOG.get(code)?.hint;
    const out: Diagnostic = { ...d, code };
    if (hint !== undefined) out.hint = hint;
    else delete out.hint;
    return out;
  });
  const out: ParsePackResult<T> = { diagnostics };
  if (r.value !== undefined) out.value = r.value;
  return out;
}

/** Parse pack.yaml strict; sai cú pháp/schema = PCK-E001 có vị trí. */
export function parsePackManifestYaml(
  text: string,
  file = 'pack.yaml',
): ParsePackResult<PackManifest> {
  return remap(parseYamlWithSchema(file, text, packManifestSchema));
}

/** Parse packs.lock.yaml strict; sai = PCK-E001 (lock hỏng không đoán). */
export function parsePacksLockYaml(
  text: string,
  file = 'packs.lock.yaml',
): ParsePackResult<PacksLock> {
  return remap(parseYamlWithSchema(file, text, packsLockSchema));
}

/** Diagnostic pack từ catalog (severity/hint một nguồn). */
export function packDiag(code: string, message: string, file?: string): Diagnostic {
  const info = PCK_CATALOG.get(code);
  return diag(
    code,
    info?.severity ?? 'error',
    message,
    file !== undefined ? { file } : undefined,
    info?.hint,
  );
}

// ---- DTO API /api/v1/packs (P6.5.1 Q3) ----

/**
 * Trạng thái một bản pack trong registry dự án:
 * - available: bản thắng ưu tiên, chưa ghim trong lock;
 * - enabled/disabled: đã ghim lock + hash khớp;
 * - shadowed: thua ưu tiên cho bản cùng id nguồn cao hơn (PCK-W002);
 * - missing: lock ghim nhưng pack không còn ở nguồn đã ghim (PCK-W003);
 * - hash-mismatch: lock ghim nhưng hash thật lệch (PCK-E007);
 * - invalid: pack trên đĩa không validate được (diagnostics kèm theo).
 */
export type PackStatus =
  | 'available'
  | 'enabled'
  | 'disabled'
  | 'shadowed'
  | 'missing'
  | 'hash-mismatch'
  | 'invalid';

export interface PackFileDto {
  path: string;
  size: number;
  sha256: string;
}

export interface PackSummaryDto {
  id: string;
  version: string;
  title: PackLocalizedText;
  description?: PackLocalizedText;
  source: PackSource;
  status: PackStatus;
  /** true nếu đây là bản thắng ưu tiên cho id (dùng được khi bật). */
  winner: boolean;
  provides: Partial<Record<PackProvidesKind, string[]>>;
  requires?: PackManifest['requires'];
  manifestHash: string;
  sumsHash: string;
  fileCount: number;
  totalBytes: number;
  diagnostics: Diagnostic[];
}

export interface PackDetailDto extends PackSummaryDto {
  manifest: PackManifest;
  files: PackFileDto[];
  /** Mọi bản cùng id ở nguồn khác (shadowed/thắng) để hiện ưu tiên. */
  alternatives: PackSummaryDto[];
  lock?: PackLockEntry;
}

export interface PackListDto {
  packs: PackSummaryDto[];
  diagnostics: Diagnostic[];
  /** Trainee: true = danh sách đã rút gọn chỉ pack đã bật. */
  restricted: boolean;
}

export interface PackDiffDto {
  manifestChanges: Array<{ field: string; from: string; to: string }>;
  added: string[];
  removed: string[];
  changed: string[];
}

export interface PackImpactHitDto {
  /** File định nghĩa dự án tham chiếu pack/template của pack. */
  file: string;
  line: number;
  /** Chuỗi khớp: id pack hoặc id nội dung pack cung cấp. */
  reference: string;
}

export interface PackUpgradePreviewDto {
  id: string;
  fromVersion: string;
  toVersion: string;
  fromSource: PackSource;
  toSource: PackSource;
  diff: PackDiffDto;
  impact: PackImpactHitDto[];
  /** Hash bản mới đã preview; áp phải khớp hash này (chống tráo bản). */
  previewHash: string;
  diagnostics: Diagnostic[];
}

export interface PackProjectFileDto {
  path: string;
  size: number;
  /** Nhóm thư mục gốc (alarms/training/hmi/…) để UI gom chọn. */
  group: string;
}
