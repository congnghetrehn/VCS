// Schema sinh test + coverage — @vcs/schemas (M6 §9.2/§9.5, P6.3.3,
// VF-02/VF-05; Q1/Q2/Q3 anh Tiến chốt A 2026-12-21, docs/plans/P6.3.3.md).
// `verify/verify.yaml`: cấu hình sinh + ngưỡng coverage lớp CHỨNG MINH +
// khai báo gate (P6.3.3 chỉ cảnh báo, cổng chặn P6.3.5).
// `tests/generated/manifest.yaml`: recipe từng file sinh để tái sinh
// tất định + `--check`; manifest ghi cuối cùng trong giao dịch apply.
// Khóa lạ bị từ chối VF-E010 (strictObject), không bỏ qua im lặng.

import { z } from 'zod';

import type { Diagnostic } from './common.js';
import { GS_CASES } from './sequence.js';
import type { MutationTrendDto } from './mutation.js';

/** Bảy loại coverage cố định docs/specs/M6-webapp-spec.md/§9.5. */
export const COVERAGE_KINDS = [
  'ioDigital',
  'ioAnalog',
  'ce',
  'equipmentFault',
  'alarm',
  'sequence',
  'requirement',
] as const;
export const coverageKindSchema = z.enum(COVERAGE_KINDS);
export type CoverageKind = z.infer<typeof coverageKindSchema>;

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, 'hash là sha256 hex 64 ký tự');
const setIdSchema = z.string().regex(/^[a-z][a-z0-9_-]*$/, 'id set chữ thường/số/-/_');
const scalarSchema = z.union([z.boolean(), z.number(), z.string()]);

/** Cấu hình `verify/verify.yaml` (strict; vắng file dùng mặc định). */
export const verifyConfigSchema = z.strictObject({
  schemaVersion: z.literal(1),
  generation: z
    .strictObject({
      /** Trùng chữ ký nội dung: bỏ qua bản ứng viên (mặc định) hoặc giữ cả hai. */
      dedupe: z.enum(['skipExact', 'keep']).default('skipExact'),
      /** Set gắn tag vào test sinh (truy vấn verify/sets.yaml). */
      sets: z.array(setIdSchema).default([]),
    })
    .prefault({}),
  coverage: z
    .strictObject({
      /** Ngưỡng % lớp chứng minh theo loại; vắng loại = không ngưỡng. */
      thresholds: z
        .partialRecord(coverageKindSchema, z.number().min(0).max(100))
        .default({}),
      /** Cổng hồi quy (P6.3.5 Q3 chặn thật; P6.3.3 mode block chỉ cảnh báo). */
      gate: z
        .strictObject({
          mode: z.enum(['warn', 'block']).default('warn'),
          requiredSets: z.array(setIdSchema).default([]),
          /** false = test UNBOUND trong required set chặn gate (mặc định cho phép, liệt kê riêng). */
          allowUnbound: z.boolean().default(true),
          /** true = file generated stale/hand-edit chặn gate (--check). */
          requireGeneratedFresh: z.boolean().default(false),
        })
        .prefault({}),
    })
    .prefault({}),
  /** Mutation (P6.3.12 Q2=A): ngưỡng gate tùy chọn. */
  mutation: z
    .strictObject({
      /**
       * Ngưỡng % score đã phân loại của run mutation done gần nhất;
       * vắng = không item gate, không chặn (mặc định).
       */
      minScore: z.number().min(0).max(100).optional(),
    })
    .prefault({}),
});
export type VerifyConfig = z.infer<typeof verifyConfigSchema>;

/** Mặc định khi dự án chưa có verify/verify.yaml. */
export const DEFAULT_VERIFY_CONFIG: VerifyConfig = verifyConfigSchema.parse({
  schemaVersion: 1,
});

/** JSON Schema (draft 2020-12) của verify.yaml — cho editor. */
export const verifyConfigJsonSchema = z.toJSONSchema(verifyConfigSchema, {
  unrepresentable: 'any',
});

// --- Manifest tests/generated/manifest.yaml ---

const recipeTemplateItemSchema = z.strictObject({
  id: z.string().min(1),
  version: z.number().int().positive(),
  hash: sha256Schema,
  params: z.record(z.string(), scalarSchema).default({}),
});

/**
 * Recipe tái sinh một file generated. Đủ thông tin để sinh lại
 * byte-identical mà không cần lựa chọn wizard gốc; hash nguồn lệch
 * (template/sequence/matrix đổi) là dấu hiệu stale khi --check.
 */
export const generatedRecipeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('template'),
    /** Thiết bị áp dụng; vắng = template generates=single. */
    equipmentId: z.string().min(1).optional(),
    templates: z.array(recipeTemplateItemSchema).min(1),
    sets: z.array(setIdSchema).default([]),
  }),
  z.strictObject({
    kind: z.literal('sequence'),
    sequenceId: z.string().min(1),
    sequenceHash: sha256Schema,
    cases: z.array(z.enum(GS_CASES)).min(1),
    sets: z.array(setIdSchema).default([]),
  }),
  z.strictObject({
    kind: z.literal('ce'),
    matrixPath: z.string().min(1),
    matrixHash: sha256Schema,
    sets: z.array(setIdSchema).default([]),
  }),
  z.strictObject({
    kind: z.literal('legacy-motor'),
    equipmentId: z.string().min(1),
    sets: z.array(setIdSchema).default([]),
  }),
]);
export type GeneratedRecipe = z.infer<typeof generatedRecipeSchema>;
export type GeneratedRecipeKind = GeneratedRecipe['kind'];

const generatedPathSchema = z
  .string()
  .regex(
    /^tests\/generated\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.test\.yaml$/,
    'đường file sinh phải nằm dưới tests/generated/ và kết thúc .test.yaml',
  )
  .refine((p) => !p.split('/').includes('..'), 'đường file sinh không chứa ..');

export const generatedManifestEntrySchema = z.strictObject({
  path: generatedPathSchema,
  recipe: generatedRecipeSchema,
  /** sha256 byte file lúc ghi/nhận nuôi — lệch đĩa = hand-edit. */
  fileHash: sha256Schema,
  tests: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        /** Chữ ký nội dung setup+steps+teardown (dedupe). */
        signature: sha256Schema,
        /** generated.hash trong test (khớp bằng chứng coverage). */
        hash: sha256Schema.optional(),
      }),
    )
    .default([]),
  /**
   * Test ứng viên bị dedupe skipExact loại khỏi file này (trùng chữ ký
   * với test sẵn có): recipe tái sinh phải loại đúng các test này
   * (khớp id + chữ ký) mới so byte được — thiếu trường này --check
   * báo stale vĩnh viễn dù wizard báo unchanged (gate P6.3.3).
   */
  excludedTests: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        signature: sha256Schema,
      }),
    )
    .optional(),
});
export type GeneratedManifestEntry = z.infer<typeof generatedManifestEntrySchema>;

export const generatedManifestSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    entries: z.array(generatedManifestEntrySchema).default([]),
  })
  .superRefine((m, ctx) => {
    const seen = new Set<string>();
    for (const [i, e] of m.entries.entries()) {
      if (seen.has(e.path)) {
        ctx.addIssue({
          code: 'custom',
          message: `manifest trùng đường file '${e.path}'`,
          path: ['entries', i, 'path'],
        });
      }
      seen.add(e.path);
    }
  });
export type GeneratedManifest = z.infer<typeof generatedManifestSchema>;

/** JSON Schema của manifest — cho editor. */
export const generatedManifestJsonSchema = z.toJSONSchema(generatedManifestSchema, {
  unrepresentable: 'any',
});

// --- Kiểu API sinh test (server + web dùng chung) ---

export const generateOptionsSchema = z.strictObject({
  sources: z
    .strictObject({
      templates: z.boolean().default(true),
      sequences: z.boolean().default(true),
      ce: z.boolean().default(true),
    })
    .prefault({}),
  /** Vắng = mọi template khả dụng; có = đúng danh sách (kể cả chưa khả dụng → hiện rõ). */
  templateIds: z.array(z.string().min(1)).optional(),
  /** Vắng = mọi thiết bị; có = đúng danh sách. */
  equipmentIds: z.array(z.string().min(1)).optional(),
  /** Vắng = mọi sequence; có = đúng danh sách. */
  sequenceIds: z.array(z.string().min(1)).optional(),
  /** Tham số ghi đè theo template id. */
  paramsByTemplate: z
    .record(z.string(), z.record(z.string(), scalarSchema))
    .default({}),
  /** Set gắn tag; vắng = verify.yaml generation.sets. */
  sets: z.array(setIdSchema).optional(),
  /** Vắng = verify.yaml generation.dedupe. */
  dedupe: z.enum(['skipExact', 'keep']).optional(),
  destination: z.enum(['generated', 'manual']).default('generated'),
  /** File orphan/superseded dự kiến tick xóa — loại khỏi pool dedupe khi preview. */
  deletePaths: z.array(z.string().min(1)).default([]),
});
export type GenerateOptions = z.infer<typeof generateOptionsSchema>;

/** Trạng thái một file trong kế hoạch sinh (Q1: tick mới ghi đè/xóa). */
export type GenerateFileStatus =
  | 'new'
  | 'unchanged'
  | 'stale'
  | 'hand-edit'
  | 'missing'
  | 'orphan'
  | 'superseded'
  | 'adoptable'
  | 'conflict';

export interface GenerateFilePlan {
  path: string;
  status: GenerateFileStatus;
  recipeKind?: GeneratedRecipeKind;
  testIds: string[];
  addedTestIds: string[];
  removedTestIds: string[];
  /** YAML ứng viên (cắt ngắn khi quá dài; xem yamlTruncated). */
  yaml?: string;
  existingYaml?: string;
  yamlTruncated?: boolean;
  reason?: string;
}

export interface GenerateTestPlan {
  id: string;
  title: string;
  path: string;
  equipmentId?: string;
  requirement: string[];
  signature: string;
  status: 'new' | 'unchanged' | 'duplicate-skipped';
  /** Test sẵn có trùng chữ ký (khi duplicate-skipped). */
  duplicateOf?: string;
}

export interface GenerateUnbound {
  source: 'template' | 'sequence' | 'ce';
  subject: string;
  code: string;
  reason: string;
}

export interface CoverageDelta {
  kind: CoverageKind;
  total: number;
  beforeProjected: number;
  afterProjected: number;
}

export interface GeneratePreviewResponse {
  /** Token gắn options + etag manifest/file hiện tại; apply phải khớp. */
  token: string;
  files: GenerateFilePlan[];
  tests: GenerateTestPlan[];
  unbound: GenerateUnbound[];
  coverageDelta: CoverageDelta[];
  diagnostics: Diagnostic[];
}

export const generateApplyBodySchema = z.strictObject({
  options: generateOptionsSchema,
  token: z.string().min(1),
  /** Đường file stale/hand-edit/conflict được tick ghi đè (mặc định rỗng). */
  overwrite: z.array(z.string().min(1)).default([]),
  /** Đường file orphan/superseded được tick xóa (mặc định rỗng). */
  delete: z.array(z.string().min(1)).default([]),
});
export type GenerateApplyBody = z.infer<typeof generateApplyBodySchema>;

export interface GenerateApplyResponse {
  ok: true;
  written: string[];
  deleted: string[];
  skipped: string[];
  manifestPath: string | null;
  manifestEtag: string | null;
  diagnostics: Diagnostic[];
}

export interface GenerateSourceOption {
  id: 'template' | 'sequence' | 'ce' | 'alarm' | 'pid' | 'comms';
  available: boolean;
  /** Phase mở tính năng khi chưa khả dụng. */
  phase?: string;
  reason?: string;
}

export interface GenerateOptionsResponse {
  sources: GenerateSourceOption[];
  templates: {
    id: string;
    title: { vi: string; en: string };
    category: string;
    generates: string;
    unavailable?: { phase: string; reason: { vi: string; en: string } };
    applicableEquipment: string[];
    parameters: {
      name: string;
      type: string;
      required: boolean;
      default?: boolean | number | string;
    }[];
  }[];
  equipment: { id: string; model: string }[];
  sequences: { id: string; group: string[]; bound: boolean }[];
  ce: { available: boolean; path?: string; causes: number; cells: number };
  config: VerifyConfig;
  configEtag: string | null;
  manifest: {
    exists: boolean;
    entries: number;
    drift: { path: string; status: GenerateFileStatus; reason?: string }[];
  };
  diagnostics: Diagnostic[];
}

export interface VerifyConfigResponse {
  config: VerifyConfig;
  etag: string | null;
  exists: boolean;
  diagnostics: Diagnostic[];
}

export const verifyConfigSaveBodySchema = z.strictObject({
  config: verifyConfigSchema,
  etag: z.string().min(1).nullable(),
});
export type VerifyConfigSaveBody = z.infer<typeof verifyConfigSaveBodySchema>;

// --- Kiểu API coverage hai lớp ---

export interface CoverageGenerateHint {
  source: 'template' | 'sequence' | 'ce';
  templateId?: string;
  equipmentId?: string;
  sequenceId?: string;
}

export interface CoverageItem {
  id: string;
  label: string;
  projected: boolean;
  proven: boolean;
  detail?: string;
  generate?: CoverageGenerateHint;
}

export interface CoverageKindResult {
  kind: CoverageKind;
  total: number;
  projected: number;
  proven: number;
  /** null khi noData (không hiển thị 0% gây hiểu nhầm). */
  projectedPct: number | null;
  provenPct: number | null;
  threshold?: number;
  belowThreshold: boolean;
  noData: boolean;
  unavailablePhase?: string;
  /** Ô C&E UNBOUND tính riêng, không vào mẫu số. */
  unbound?: number;
  items: CoverageItem[];
}

export interface CoverageResponse {
  kinds: CoverageKindResult[];
  gate: VerifyConfig['coverage']['gate'];
  evidence: {
    files: number;
    runs: number;
    passTests: number;
    /** Bằng chứng PASS nhưng generated.hash lệch định nghĩa hiện tại. */
    staleTests: number;
  };
  diagnostics: Diagnostic[];
}

// --- Kiểu API runs/gate (P6.3.5, server + web dùng chung) ---

export type GateVerdict = 'pass' | 'warn' | 'fail' | 'waived';
export type RunTestStatus = 'PASS' | 'FAIL' | 'ERROR' | 'SKIP' | 'UNBOUND' | 'NOT_RUN';

export interface VerifyRunDto {
  id: string;
  kind: string;
  status: string;
  started?: string;
  ended?: string;
  seed?: number;
  controllerMode?: string;
  projectHash?: string;
  gitCommit?: string;
  gitDirty?: boolean;
  setIds?: string[];
  actor?: string;
  role?: string;
  source?: string;
  baselineId?: string;
  /** Nhãn baseline gắn (P6.3.6) khi baselineId có. */
  baselineLabel?: string;
  gateVerdict?: GateVerdict;
  gateDetail?: unknown;
  resultsHash?: string;
  resultsArtifact?: string;
  summary?: {
    total: number; pass: number; fail: number; error: number;
    skip: number; unbound: number; notRun: number; simMs: number; wallMs: number;
    coverage?: Partial<Record<CoverageKind, number | null>>;
    rerunOf?: string;
  };
  selection?: unknown;
}

export interface VerifyRunTestDto {
  runId: string;
  testId: string;
  suite?: string;
  file?: string;
  status: RunTestStatus;
  simMs?: number;
  wallMs?: number;
  hash?: string;
  generated?: unknown;
  requirement?: unknown;
  detail?: unknown;
}

export interface VerifyRunExpectationDto {
  runId: string;
  testId: string;
  idx: number;
  status: string;
  kind?: string;
  expr?: string;
  message?: string;
  armedMs?: number;
  deadlineMs?: number;
  resolvedMs?: number;
  timeToMs?: number;
  ceCell?: unknown;
  requirement?: unknown;
  observed?: unknown;
}

export interface VerifyRunDetailDto {
  run: VerifyRunDto;
  tests: VerifyRunTestDto[];
  expectations: VerifyRunExpectationDto[];
  traces: { testId: string; artifactId: string; kind: string; created: string }[];
}

export interface GateItemDto {
  kind: 'set' | 'coverage' | 'generated' | 'mutation';
  key: string;
  status: 'pass' | 'fail' | 'waived';
  reasons: string[];
  missing: string[];
  failed: string[];
  unbound: string[];
  skipped: string[];
  waiverId?: string;
  runId?: string;
}

export interface GateEvaluationDto {
  verdict: GateVerdict;
  mode: 'warn' | 'block';
  items: GateItemDto[];
  appliedWaiverIds: string[];
  evaluatedAt: string;
  runId?: string;
  diagnostics: Diagnostic[];
}

export interface GateWaiverDto {
  id: string;
  scopeKind: 'coverage' | 'set' | 'test';
  scopeKey: string;
  reason: string;
  actor: string;
  role: string;
  created: string;
  expires: string;
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
  active: boolean;
}

export interface FlakyItemDto {
  testId: string;
  hash?: string;
  /** Khóa nhóm Q2 P6.3.6: baselineId khi có, else projectHash. */
  baselineId?: string;
  projectHash?: string;
  seed?: number;
  controllerMode?: string;
  statuses: RunTestStatus[];
  runIds: string[];
  passCount: number;
  failCount: number;
}

export interface TrendPointDto {
  runId: string;
  started: string;
  passRate: number | null;
  pass: number;
  fail: number;
  error: number;
  simMs: number;
  wallMs: number;
  coverage: Partial<Record<CoverageKind, number | null>>;
  gateVerdict?: GateVerdict;
  baselineId?: string;
}

export interface VerifyDashboardDto {
  gate: GateEvaluationDto;
  config: VerifyConfig;
  latestRun: VerifyRunDto | null;
  passRate: number | null;
  coverage: CoverageKindResult[];
  flaky: FlakyItemDto[];
  trend: TrendPointDto[];
  /** Trend mutation thật (P6.3.12); points rỗng khi chưa có run. */
  mutation: MutationTrendDto;
  waivers: GateWaiverDto[];
  /** Thẻ baseline/dirty (P6.3.6). */
  baseline: { current: BaselineDto | null; dirty: BaselineDirtyDto };
  diagnostics: Diagnostic[];
}

export const verifyRunCreateBodySchema = z.strictObject({
  /** File test tương đối gốc dự án; vắng = mọi file test trong tests/. */
  files: z.array(z.string().min(1)).max(200).optional(),
  setIds: z.array(setIdSchema).optional(),
  testIds: z.array(z.string().min(1)).max(5000).optional(),
  seed: z.number().int().min(0).optional(),
  grep: z.string().min(1).max(200).optional(),
  tag: z.string().min(1).max(100).optional(),
});
export type VerifyRunCreateBody = z.infer<typeof verifyRunCreateBodySchema>;

export const verifyCompareBodySchema = z.strictObject({
  a: z.string().min(1),
  b: z.string().min(1),
});
export type VerifyCompareBody = z.infer<typeof verifyCompareBodySchema>;

export const gateEvaluateBodySchema = z.strictObject({
  /** Đánh giá theo run này (không chạy sim); vắng = run đóng gần nhất từng set. */
  runId: z.string().min(1).optional(),
});
export type GateEvaluateBody = z.infer<typeof gateEvaluateBodySchema>;

export const gateWaiverCreateBodySchema = z.strictObject({
  scopeKind: z.enum(['coverage', 'set', 'test']),
  scopeKey: z.string().min(1).max(200),
  reason: z.string().min(3).max(1000),
  /** Hạn ISO; vắng = +7 ngày. */
  expires: z.string().min(1).optional(),
});
export type GateWaiverCreateBody = z.infer<typeof gateWaiverCreateBodySchema>;

export const gateWaiverRevokeBodySchema = z.strictObject({
  reason: z.string().min(3).max(1000),
});
export type GateWaiverRevokeBody = z.infer<typeof gateWaiverRevokeBodySchema>;

// --- Kiểu API baseline/audit (P6.3.6, server + web dùng chung) ---

export type BaselineGateVerdict = 'pass' | 'waived' | 'warn';
export type DirtyState = 'clean' | 'dirty' | 'noBaseline';

export interface BaselineFileDto {
  path: string;
  sha256: string;
  size: number;
}

export interface BaselineDto {
  id: string;
  label: string;
  created: string;
  actor?: string;
  role?: string;
  projectHash: string;
  definitionHash?: string;
  gateRunId?: string;
  gateVerdict?: BaselineGateVerdict;
  gitCommit?: string;
  gitDirty?: boolean;
  notes?: string;
  locked: boolean;
  supersedesId?: string;
  /** true khi baseline hiện hành (không bị supersede). */
  current: boolean;
  /** Baseline cũ trước v4: thiếu definition hash/liên kết gate. */
  legacyMissingGateLink: boolean;
  fileCount: number;
  programId?: unknown;
  toolVersions?: unknown;
}

export interface BaselineDetailDto extends BaselineDto {
  files: BaselineFileDto[];
  /** Runs mang baseline_id này (id/started/status/actor). */
  runs: Array<{ id: string; started?: string; status: string; actor?: string; gateVerdict?: string }>;
  /** Diff cây hiện tại so baseline này. */
  dirtyVsCurrent: BaselineDirtyDto;
}

export interface BaselineDirtyDto {
  state: DirtyState;
  definitionHash: string;
  baselineId?: string;
  baselineLabel?: string;
  baselineHash?: string;
  added: string[];
  removed: string[];
  changed: string[];
}

export interface BaselinePreviewDto {
  definitionHash: string;
  fileCount: number;
  files: BaselineFileDto[];
  /** Tệp ngoài whitelist — hiện tường minh "không thuộc baseline". */
  excludedFiles: string[];
  dirty: BaselineDirtyDto;
  gate: {
    runId?: string;
    verdict?: GateVerdict;
    /** Definition hash ghi lúc gate run chạy. */
    definitionHash?: string;
    /** true khi đủ điều kiện tạo (Q1). */
    eligible: boolean;
    reasons: string[];
  };
  git: { commit: string | null; dirty: boolean | null };
  programId: unknown;
  toolVersions: unknown;
}

export interface BaselineCompareDto {
  a: { id: string; label: string; definitionHash?: string };
  b: { id: string; label: string; definitionHash?: string };
  files: {
    added: BaselineFileDto[];
    removed: BaselineFileDto[];
    changed: Array<{ path: string; before: BaselineFileDto; after: BaselineFileDto; diff?: string }>;
  };
  entities: { added: string[]; removed: string[]; changed: string[] };
  affectedTests: string[];
  gate: { a?: string; b?: string; changed: boolean };
  coverage: Array<{ kind: string; a: number | null; b: number | null; delta: number | null }>;
  programChanged: boolean;
  toolChanged: boolean;
}

export interface AuditEntryDto {
  id: number;
  at: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  detail?: Record<string, unknown>;
}

export const baselineCreateBodySchema = z.strictObject({
  label: z.string().trim().min(1).max(120),
  notes: z.string().max(2000).optional(),
  /** Mã chương trình controller ngoài do kỹ sư khai (declared). */
  programCode: z.string().trim().min(1).max(200).optional(),
  cpu: z.string().trim().min(1).max(200).optional(),
  firmware: z.string().trim().min(1).max(100).optional(),
  manifestHash: z.string().trim().min(1).max(128).optional(),
  /** Mặc định true: supersede baseline hiện hành. */
  supersede: z.boolean().optional(),
});
export type BaselineCreateBody = z.infer<typeof baselineCreateBodySchema>;

export const baselinePreviewBodySchema = z.strictObject({
  programCode: z.string().trim().min(1).max(200).optional(),
  cpu: z.string().trim().min(1).max(200).optional(),
  firmware: z.string().trim().min(1).max(100).optional(),
  manifestHash: z.string().trim().min(1).max(128).optional(),
});
export type BaselinePreviewBody = z.infer<typeof baselinePreviewBodySchema>;
