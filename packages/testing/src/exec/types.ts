// Kiểu kết quả M3 §3.4 (dùng chung monitors + executor, P3.3).
// Mọi thời điểm trong kết quả là thời gian TƯƠNG ĐỐI t = T − T0 (M3 §6.2),
// trừ startSimMs/endSimMs (sim time tuyệt đối).

import type { SrcRef } from '@vcs/schemas';
import type { TestDef } from '../dsl/schema.js';
import type { TraceData } from './trace.js';

export type TestStatus = 'PASS' | 'FAIL' | 'ERROR' | 'SKIP' | 'UNBOUND' | 'NOT_RUN';
export type ExpStatus = 'pass' | 'fail' | 'error' | 'unresolved';
export type ExpectKind = 'assert' | 'within' | 'never' | 'stableFor' | 'ordered';

export type GeneratedInfo = NonNullable<TestDef['generated']>;

/** Một hành động đã thực thi (M3 §3.4): {t, kind, summary, ok}. */
export interface StepLog {
  /** Thời gian tương đối t (ms). */
  t: number;
  /** Loại bước (set/pulse/inject/wait/expect/checkpoint/...). */
  kind: string;
  summary: string;
  ok: boolean;
}

export interface ExpectationResult {
  id: string;
  kind: ExpectKind;
  expr: string;
  message?: string;
  status: ExpStatus;
  /** Thời gian tương đối lúc arm (ms). */
  armedAtMs: number;
  resolvedAtMs?: number;
  deadlineMs?: number;
  timeToMs?: number;
  /** Giá trị các tag trong biểu thức tại lúc quyết định. */
  observed: { ref: string; value: unknown; atMs: number }[];
  /** Khoảng thời gian dùng làm bằng chứng [fromMs, toMs] (tương đối). */
  window: [number, number];
  requirement?: string[];
  ceCell?: { cause: string; effect: string };
}

export interface TestResult {
  id: string;
  title: string;
  suite: string;
  status: TestStatus;
  requirement: string[];
  tags: string[];
  generated?: GeneratedInfo;
  seed: number;
  startSimMs: number;
  endSimMs: number;
  simDurationMs: number;
  /** Wall time do runner điền (P3.4) — executor để 0 (không chạm wall clock). */
  wallMs: number;
  steps: StepLog[];
  expectations: ExpectationResult[];
  error?: { code: string; message: string; step?: number; src?: SrcRef };
  /** Lý do skip (từ `skip:` của test) — báo cáo §10.3 mục 7 cần lý do. */
  skipReason?: string;
  trace: TraceData;
  /** sha256 trên {id, status, expectations, steps} (không gồm wall time). */
  hash: string;
}
