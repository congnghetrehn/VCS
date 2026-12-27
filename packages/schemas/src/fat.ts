// DTO/body FAT — @vcs/schemas (M6 §9.8/§9.10, P6.3.7 Q1–Q3=A
// docs/plans/P6.3.7.md). Web chỉ import schemas nên DTO ở đây; schema
// procedure strict thật ở @vcs/fat (server validate, body procedure là
// unknown ở biên API rồi parse bằng @vcs/fat).

import { z } from 'zod';
import type { Diagnostic } from './common.js';

export interface FatProcedureDto {
  id: string;
  kind: string;
  version: number;
  title: string;
  path: string;
  etag: string;
  hash: string;
  sectionCount: number;
  stepCount: number;
  diagnostics: Diagnostic[];
}

export interface FatProcedureDetailDto extends FatProcedureDto {
  procedure: unknown;
  text: string;
}

export const fatProcedureSaveBodySchema = z.strictObject({
  procedure: z.unknown(),
  etag: z.string().min(1).nullable().optional(),
});
export type FatProcedureSaveBody = z.infer<typeof fatProcedureSaveBodySchema>;

export const fatProcedureValidateBodySchema = z.strictObject({
  procedure: z.unknown(),
});
export type FatProcedureValidateBody = z.infer<typeof fatProcedureValidateBodySchema>;

export const fatImportMappingSchema = z.strictObject({
  sheet: z.string().min(1).max(100).optional(),
  headerRow: z.number().int().min(1).max(100).optional(),
  columns: z.strictObject({
    stepId: z.string().min(1).max(100),
    title: z.string().min(1).max(100),
    section: z.string().min(1).max(100).optional(),
    instruction: z.string().min(1).max(100).optional(),
    acceptance: z.string().min(1).max(100).optional(),
    requirement: z.string().min(1).max(100).optional(),
    kind: z.string().min(1).max(100).optional(),
  }),
});
export type FatImportMapping = z.infer<typeof fatImportMappingSchema>;

export const fatImportPreviewBodySchema = z.strictObject({
  filename: z.string().min(1).max(255),
  contentBase64: z.string().min(1),
  mapping: fatImportMappingSchema,
  procedureId: z.string().min(1).max(128),
  title: z.string().min(1).max(500),
  kind: z.enum(['fat', 'sat', 'loopcheck']).optional(),
  version: z.number().int().min(1).optional(),
});
export type FatImportPreviewBody = z.infer<typeof fatImportPreviewBodySchema>;

export const fatImportCommitBodySchema = z.strictObject({
  token: z.string().min(1),
  etag: z.string().min(1).nullable().optional(),
});
export type FatImportCommitBody = z.infer<typeof fatImportCommitBodySchema>;

export interface FatImportPreviewDto {
  token: string;
  sourceId: string;
  procedure: unknown;
  yaml: string;
  diagnostics: Diagnostic[];
  rowCount: number;
  headers: string[];
}

export interface FatSessionDto {
  id: string;
  procedureId: string;
  procedureVersion?: string;
  kind: string;
  state: string;
  baselineId?: string;
  procedureHash?: string;
  definitionHash?: string;
  parentSessionId?: string;
  createdBy?: string;
  started?: string;
  ended?: string;
  /** Cây lệch baseline phiên (chỉ khi đã gắn baseline). */
  invalidated: boolean;
  progress: {
    /** Bước bắt buộc (loại note/optional) — mẫu số gate, giữ nguyên. */
    total: number;
    done: number;
    /** Mọi bước trong snapshot (P6.7.5 OQ-711; server cũ có thể thiếu). */
    stepsTotal?: number;
    stepsDone?: number;
    pass: number;
    fail: number;
    na: number;
    deferred: number;
    notrun: number;
  };
  gate: { canComplete: boolean; canSign: boolean; diagnostics: Diagnostic[] };
}

export interface FatResultDto {
  id: string;
  sessionId: string;
  stepId: string;
  status: string;
  byName: string;
  byRole: string;
  at: string;
  runId?: string;
  comment?: string;
  evidence: unknown;
  value?: unknown;
  witness?: unknown;
  supersedesId?: string;
  current: boolean;
}

export interface FatDeviationDto {
  id: string;
  sessionId: string;
  stepId: string;
  resultId: string;
  reason: string;
  createdBy: string;
  createdRole: string;
  created: string;
  decision?: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionReason?: string;
}

export interface FatSessionDetailDto extends FatSessionDto {
  snapshot: unknown;
  results: FatResultDto[];
  deviations: FatDeviationDto[];
  // P6.3.8: witness confirmations + chữ ký lite + phủ witness.
  witnessConfirmations: FatWitnessConfirmationDto[];
  signatures: FatSignatureDto[];
  witnessCoveredStepIds: string[];
  witnessMissingStepIds: string[];
  contentHash?: string;
}

export const fatSessionCreateBodySchema = z.strictObject({
  procedureId: z.string().min(1).max(128),
  baselineId: z.string().min(1).optional(),
  parentSessionId: z.string().min(1).optional(),
  participants: z.array(z.string().min(1).max(200)).max(100).optional(),
});
export type FatSessionCreateBody = z.infer<typeof fatSessionCreateBodySchema>;

export const fatSessionReadyBodySchema = z.strictObject({
  baselineId: z.string().min(1).optional(),
});
export type FatSessionReadyBody = z.infer<typeof fatSessionReadyBodySchema>;

export const fatEvidenceInputSchema = z.strictObject({
  name: z.string().min(1).max(255),
  mime: z.string().min(1).max(100),
  contentBase64: z.string().min(1),
});
export type FatEvidenceInput = z.infer<typeof fatEvidenceInputSchema>;

export const fatEvidenceRefSchema = z.strictObject({
  artifactId: z.string().regex(/^[0-9a-f]{64}$/),
  name: z.string().min(1).max(255),
  mime: z.string().min(1).max(100),
  size: z.number().int().min(0),
});
export type FatEvidenceRef = z.infer<typeof fatEvidenceRefSchema>;

export const fatResultWriteBodySchema = z.strictObject({
  stepId: z.string().min(1).max(512),
  status: z.enum(['pass', 'fail', 'na', 'deferred']).optional(),
  reason: z.string().max(5000).optional(),
  value: z.number().optional(),
  unit: z.string().min(1).max(32).optional(),
  runId: z.string().min(1).optional(),
  comment: z.string().max(5000).optional(),
  evidence: z.array(fatEvidenceInputSchema).max(20).optional(),
  evidenceRefs: z.array(fatEvidenceRefSchema).max(20).optional(),
  punch: z
    .union([
      z.strictObject({ punchId: z.string().min(1) }),
      z.strictObject({
        title: z.string().min(1).max(500),
        severity: z.enum(['A', 'B', 'C']),
        description: z.string().max(5000).optional(),
        assignee: z.string().max(200).optional(),
        due: z.string().max(32).optional(),
      }),
    ])
    .optional(),
  witness: z.strictObject({ name: z.string().min(1).max(200) }).optional(),
});
export type FatResultWriteBody = z.infer<typeof fatResultWriteBodySchema>;

export const fatDeviationCreateBodySchema = z.strictObject({
  stepId: z.string().min(1).max(512),
  reason: z.string().min(1).max(5000),
});
export type FatDeviationCreateBody = z.infer<typeof fatDeviationCreateBodySchema>;

export const fatDeviationDecideBodySchema = z.strictObject({
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().max(5000).optional(),
});
export type FatDeviationDecideBody = z.infer<typeof fatDeviationDecideBodySchema>;

export interface FatPunchDto {
  id: string;
  title: string;
  description?: string;
  severity: string;
  status: string;
  source?: unknown;
  assignee?: string;
  due?: string;
  created: string;
  closed?: string;
  evidence: unknown;
  waiver?: unknown;
  waiverExpired: boolean;
  history?: Array<{
    id: number;
    at: string;
    actor: string;
    role: string;
    action: string;
    detail?: unknown;
  }>;
}

export const fatPunchCreateBodySchema = z.strictObject({
  title: z.string().min(1).max(500),
  severity: z.enum(['A', 'B', 'C']),
  description: z.string().max(5000).optional(),
  assignee: z.string().max(200).optional(),
  due: z.string().max(32).optional(),
  source: z
    .strictObject({
      sessionId: z.string().min(1).optional(),
      stepId: z.string().min(1).max(512).optional(),
      testId: z.string().min(1).max(256).optional(),
      runId: z.string().min(1).optional(),
    })
    .optional(),
});
export type FatPunchCreateBody = z.infer<typeof fatPunchCreateBodySchema>;

export const fatPunchTransitionBodySchema = z.strictObject({
  to: z.enum(['open', 'in-progress', 'fixed', 'verified', 'closed', 'waived']),
  reason: z.string().max(5000).optional(),
  expires: z.string().max(32).optional(),
  assignee: z.string().max(200).optional(),
  due: z.string().max(32).optional(),
});
export type FatPunchTransitionBody = z.infer<typeof fatPunchTransitionBodySchema>;

export const fatPunchCommentBodySchema = z.strictObject({
  comment: z.string().min(1).max(5000),
});
export type FatPunchCommentBody = z.infer<typeof fatPunchCommentBodySchema>;

export interface FatDashboardDto {
  procedures: number;
  sessions: number;
  runningSessions: number;
  punchOpen: { A: number; B: number; C: number };
  punchWaivedExpired: number;
}

// --- P6.3.8 F2 execute/capture (Q1=A docs/plans/P6.3.8.md) ---

export const fatExecuteBodySchema = z.strictObject({
  comment: z.string().max(5000).optional(),
  /** Punch dự phòng: chỉ tạo khi kết quả auto là fail (Fail bắt buộc punch). */
  punch: z
    .strictObject({
      title: z.string().min(1).max(500),
      severity: z.enum(['A', 'B', 'C']),
      description: z.string().max(5000).optional(),
      assignee: z.string().max(200).optional(),
      due: z.string().max(32).optional(),
    })
    .optional(),
});
export type FatExecuteBody = z.infer<typeof fatExecuteBodySchema>;

export interface FatExecuteDto {
  jobId: string;
  runId: string;
  sessionId: string;
  stepId: string;
  testId: string;
  status: string;
}

export const fatCaptureBodySchema = z.strictObject({
  kind: z.enum(['screenshot', 'trace', 'tags']),
  /** trace/tags: run nguồn; vắng thì lấy run của kết quả hiện hành bước. */
  runId: z.string().min(1).optional(),
  /** screenshot: PNG base64 từ canvas client. */
  contentBase64: z.string().min(1).optional(),
  name: z.string().min(1).max(255).optional(),
});
export type FatCaptureBody = z.infer<typeof fatCaptureBodySchema>;

export interface FatCaptureDto extends FatEvidenceRef {
  kind: 'screenshot' | 'trace' | 'tags';
  sessionId: string;
  stepId: string;
  runId?: string;
}

// --- P6.3.8 F3 witness + ký lite + delta/retest (Q2–Q3=A) ---

export interface FatWitnessConfirmationDto {
  id: string;
  sessionId: string;
  stepId: string;
  resultId: string;
  decision: string;
  reason?: string;
  comment?: string;
  byName: string;
  byRole: string;
  at: string;
  supersedesId?: string;
  current: boolean;
}

export const fatWitnessConfirmBodySchema = z.strictObject({
  stepId: z.string().min(1).max(512),
  comment: z.string().max(5000).optional(),
});
export type FatWitnessConfirmBody = z.infer<typeof fatWitnessConfirmBodySchema>;

export const fatWitnessWithdrawBodySchema = z.strictObject({
  confirmationId: z.string().min(1),
  reason: z.string().min(1).max(5000),
});
export type FatWitnessWithdrawBody = z.infer<typeof fatWitnessWithdrawBodySchema>;

export interface FatGateItemDto {
  id: string;
  ok: boolean;
  diagnostics: Diagnostic[];
}

export interface FatGateDto {
  sessionId: string;
  target: 'complete' | 'sign';
  state: string;
  ok: boolean;
  items: FatGateItemDto[];
  diagnostics: Diagnostic[];
  witnessCoveredStepIds: string[];
  witnessMissingStepIds: string[];
  contentHash?: string;
  statementVersion?: number;
  statement?: string;
}

export interface FatSignatureDto {
  id: string;
  sessionId: string;
  name: string;
  role: string;
  company?: string;
  at: string;
  statement: string;
  hash: string;
  contentHash?: string;
  statementVersion?: number;
  supersedesId?: string;
  current: boolean;
}

export const fatSignBodySchema = z.strictObject({
  name: z.string().min(1).max(200),
  company: z.string().max(200).optional(),
  statementVersion: z.number().int().min(1).optional(),
});
export type FatSignBody = z.infer<typeof fatSignBodySchema>;

export interface FatSignDto {
  signature: FatSignatureDto;
  signatures: FatSignatureDto[];
  signed: boolean;
  contentHash: string;
  statementVersion: number;
  sessionState: string;
}

export const fatDeltaBodySchema = z.strictObject({
  baselineId: z.string().min(1).optional(),
  impactStepIds: z.array(z.string().min(1).max(512)).max(2000).optional(),
});
export type FatDeltaBody = z.infer<typeof fatDeltaBodySchema>;

export interface FatDeltaDto {
  session: FatSessionDetailDto;
  parentSessionId: string;
  selectedStepIds: string[];
  reasons: Record<string, string[]>;
}

export const fatRetestBodySchema = z.strictObject({
  sessionId: z.string().min(1).optional(),
  baselineId: z.string().min(1).optional(),
});
export type FatRetestBody = z.infer<typeof fatRetestBodySchema>;

export interface FatRetestDto {
  punch: FatPunchDto;
  sessionId: string;
  stepId: string;
  verified: boolean;
  resultId?: string;
}

// --- P6.3.10 loop-check/SAT F5 (Q1–Q3=A docs/plans/P6.3.10.md) ---

export const loopGenerateBodySchema = z.strictObject({
  procedureId: z.string().min(1).max(128),
  title: z.string().min(1).max(500),
  kind: z.enum(['loopcheck', 'sat']).optional(),
  version: z.number().int().min(1).optional(),
  witnessRequired: z.boolean().optional(),
  evidenceRequired: z.boolean().optional(),
});
export type LoopGenerateBody = z.infer<typeof loopGenerateBodySchema>;

export interface LoopGeneratePreviewDto {
  token: string;
  procedure: unknown;
  yaml: string;
  diagnostics: Diagnostic[];
  generated: number;
  unbound: number;
  skipped: Array<{ tag: string; reason: string }>;
}

export const loopStagingCommitBodySchema = z.strictObject({
  token: z.string().min(1),
  etag: z.string().min(1).nullable().optional(),
});
export type LoopStagingCommitBody = z.infer<typeof loopStagingCommitBodySchema>;

export const loopImportMappingSchema = z.strictObject({
  sheet: z.string().min(1).max(100).optional(),
  headerRow: z.number().int().min(1).max(100).optional(),
  columns: z.strictObject({
    tag: z.string().min(1).max(100),
    cabinet: z.string().min(1).max(100).optional(),
    module: z.string().min(1).max(100).optional(),
    channel: z.string().min(1).max(100).optional(),
    terminal: z.string().min(1).max(100).optional(),
    polarity: z.string().min(1).max(100).optional(),
    equipment: z.string().min(1).max(100).optional(),
    description: z.string().min(1).max(100).optional(),
    rawMin: z.string().min(1).max(100).optional(),
    rawMax: z.string().min(1).max(100).optional(),
    engMin: z.string().min(1).max(100).optional(),
    engMax: z.string().min(1).max(100).optional(),
    unit: z.string().min(1).max(100).optional(),
  }),
});
export type LoopImportMapping = z.infer<typeof loopImportMappingSchema>;

export const loopImportPreviewBodySchema = z.strictObject({
  filename: z.string().min(1).max(255),
  contentBase64: z.string().min(1),
  mapping: loopImportMappingSchema,
  procedureId: z.string().min(1).max(128),
});
export type LoopImportPreviewBody = z.infer<typeof loopImportPreviewBodySchema>;

export interface LoopImportPreviewDto {
  token: string;
  sourceId: string;
  procedure: unknown;
  yaml: string;
  diagnostics: Diagnostic[];
  rowCount: number;
  headers: string[];
  updatedTags: string[];
}

export const loopPointInputSchema = z.strictObject({
  pointId: z.string().min(1).max(32),
  measured: z.union([z.boolean(), z.number()]).optional(),
  unit: z.string().min(1).max(32).optional(),
  provenance: z.enum(['manual-entry', 'live-tag', 'imported']),
  sourceRef: z.string().min(1).max(500).optional(),
  capturedAt: z.string().min(1).max(64).optional(),
  runId: z.string().min(1).optional(),
});
export type LoopPointInputDto = z.infer<typeof loopPointInputSchema>;

export const loopResultWriteBodySchema = z.strictObject({
  points: z.array(loopPointInputSchema).max(3).optional(),
  status: z.enum(['na', 'deferred']).optional(),
  reason: z.string().max(5000).optional(),
  comment: z.string().max(5000).optional(),
  evidence: z.array(fatEvidenceInputSchema).max(20).optional(),
  evidenceRefs: z.array(fatEvidenceRefSchema).max(20).optional(),
  punch: z
    .union([
      z.strictObject({ punchId: z.string().min(1) }),
      z.strictObject({
        title: z.string().min(1).max(500),
        severity: z.enum(['A', 'B', 'C']),
        description: z.string().max(5000).optional(),
        assignee: z.string().max(200).optional(),
        due: z.string().max(32).optional(),
      }),
    ])
    .optional(),
});
export type LoopResultWriteBody = z.infer<typeof loopResultWriteBodySchema>;

export const loopBulkWriteBodySchema = z.strictObject({
  /** Xác nhận tường minh bắt buộc; chỉ dòng tick (entries) bị áp dụng. */
  confirm: z.literal(true),
  entries: z
    .array(
      z.strictObject({
        stepId: z.string().min(1).max(512),
        result: loopResultWriteBodySchema,
      }),
    )
    .min(1)
    .max(500),
});
export type LoopBulkWriteBody = z.infer<typeof loopBulkWriteBodySchema>;

export interface LoopBulkWriteDto {
  results: FatResultDto[];
}
