// DTO/body mutation — @vcs/schemas (M6 §9.12 V11, P6.3.12
// Q1–Q3=A docs/plans/P6.3.12.md). Lõi thuần ở @vcs/testing
// (verify/mutation-core), chạy/persist ở server, web chỉ dùng DTO.

import { z } from 'zod';
import type { Diagnostic } from './common.js';
import type { Role } from './roles.js';

export const MUTANT_OPERATORS = [
  'M-NEG',
  'M-ANDOR',
  'M-DEL',
  'M-CONST',
  'M-EDGE',
  'M-NC',
  'M-ORD',
] as const;
export const mutantOperatorSchema = z.enum(MUTANT_OPERATORS);
export type MutantOperator = z.infer<typeof mutantOperatorSchema>;

export const mutantStatusSchema = z.enum(['killed', 'alive', 'invalid', 'error']);
export type MutantStatus = z.infer<typeof mutantStatusSchema>;

export const mutationClassificationKindSchema = z.enum([
  'equivalent',
  'missing-test',
  'missing-binding',
  'accepted-risk',
]);
export type MutationClassificationKind = z.infer<
  typeof mutationClassificationKindSchema
>;

/** Cấu hình một lượt chạy mutation (UI/CLI/API dùng chung). */
export const mutationRunBodySchema = z.strictObject({
  /** Cỡ mẫu; vắng = 100 (như script cũ). Trần 1000 mutant/lượt. */
  sample: z.number().int().min(1).max(1000).default(100),
  /** Seed mulberry32; vắng = 1. */
  seed: z.number().int().min(0).default(1),
  /** Toán tử được phép; vắng = cả 7 (pool như CLI cũ). */
  operators: z.array(mutantOperatorSchema).min(1).optional(),
  /** Set test (verify/sets.yaml); vắng = mọi test của dự án. */
  setId: z
    .string()
    .regex(/^[a-z][a-z0-9_-]*$/, 'id set chữ thường/số/-/_')
    .optional(),
  /** Cap worker song song; vắng = min(4, cpu) ở server. */
  workers: z.number().int().min(1).max(16).optional(),
  /** Timeout mỗi mutant (ms); vắng = 120000. */
  timeoutMs: z.number().int().min(1000).max(600_000).default(120_000),
});
export type MutationRunBody = z.input<typeof mutationRunBodySchema>;

export const mutationClassifyBodySchema = z.strictObject({
  mutantId: z.string().min(1).max(256),
  kind: mutationClassificationKindSchema,
  /** Lý do bắt buộc (Q2=A). */
  reason: z.string().trim().min(3).max(2000),
});
export type MutationClassifyBody = z.infer<typeof mutationClassifyBodySchema>;

/** Một mutant liệt kê (splice duy nhất trên một file SCL). */
export interface MutantDto {
  id: string;
  operator: MutantOperator;
  file: string;
  line: number;
  col: number;
  description: string;
  offset: number;
  length: number;
  original: string;
  replacement: string;
}

export interface MutationControllerDto {
  id: string;
  mode: string;
  vendor?: string;
  /** true chỉ builtin siemens (SCL SoftPlc); external hiện rõ false. */
  mutatable: boolean;
  reason?: string;
}

export interface MutationListDto {
  mutants: MutantDto[];
  total: number;
  byOperator: Record<string, number>;
  files: string[];
  controllers: MutationControllerDto[];
  /** Set chọn được (verify/sets.yaml). */
  sets: string[];
  /** Ngưỡng gate mutation.minScore (verify.yaml); vắng = không chặn. */
  minScore?: number;
  diagnostics: Diagnostic[];
}

/** Hai score Q2=A kèm mẫu số; null = mẫu số 0 tường minh. */
export interface MutationScoreDto {
  sample: number;
  killed: number;
  alive: number;
  invalid: number;
  error: number;
  equivalent: number;
  rawScorePercent: number | null;
  rawDenominator: number;
  classifiedScorePercent: number | null;
  classifiedDenominator: number;
}

export interface MutationClassificationDto {
  id: string;
  runId: string;
  mutantId: string;
  kind: MutationClassificationKind;
  reason: string;
  actor: string;
  role: Role;
  at: string;
  supersedesId?: string;
  /** true khi là bản hiện hành (không bị supersede). */
  current: boolean;
}

export interface MutationResultDto extends MutantDto {
  status: MutantStatus;
  exitCode?: number;
  failedTests?: number;
  wallMs?: number;
  reason?: string;
  /** Phân loại hiện hành (chỉ mutant alive). */
  classification?: MutationClassificationDto;
}

export interface MutationRunDto {
  id: string;
  status: string;
  started?: string;
  ended?: string;
  actor?: string;
  baselineId?: string;
  /** attached | dirty | no-baseline (ghi rõ, không gắn giả). */
  baselineState?: string;
  sample?: number;
  seed?: number;
  operators?: string[];
  setId?: string;
  workers?: number;
  timeoutMs?: number;
  totalMutants?: number;
  baseline?: { exitCode: number; passed: number; failed: number; errored: number; total: number };
  score?: MutationScoreDto;
  error?: string;
}

export interface MutationRunDetailDto extends MutationRunDto {
  results: MutationResultDto[];
  classifications: MutationClassificationDto[];
  selection?: unknown;
}

export interface MutationTrendPointDto {
  runId: string;
  started: string;
  sample: number;
  seed?: number;
  killed: number;
  alive: number;
  invalid: number;
  error: number;
  equivalent: number;
  rawScorePercent: number | null;
  rawDenominator: number;
  classifiedScorePercent: number | null;
  classifiedDenominator: number;
  baselineId?: string;
}

export interface MutationTrendDto {
  points: MutationTrendPointDto[];
  latest?: MutationTrendPointDto;
}
