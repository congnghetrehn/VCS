// Kiểu kết quả chạy suite M3 §3.4 + factory mô phỏng (P3.4).
// `TestRunner` chạy nhiều file test trên MỘT host (factory tạo 1 lần / lần
// chạy); mỗi file có một TestExecutor riêng (baseline theo file, §6.2).

import type { TestHost } from '../exec/host.js';
import type { ExpectationResult, StepLog, TestResult, TestStatus } from '../exec/types.js';
import type { CeResultCell, CeResultMatrix } from '../ce/model.js';
import type { TestConfig } from '../dsl/schema.js';

/** Phiên bản schema của `results.json` (M3 §3.4/§10.6). */
export const RESULTS_SCHEMA_VERSION = 'vcs-test-results/1' as const;

/** Metadata lần chạy (M3 §10.2 — trang bìa báo cáo). */
export interface RunMeta {
  project: string;
  controller?: {
    id: string;
    vendor?: string;
    model?: string;
    mode?: string;
  };
  vcsVersion: string;
  schemaVersion: typeof RESULTS_SCHEMA_VERSION;
  /** sha256 trên nội dung (đã chuẩn hóa) các file nguồn của dự án. */
  projectHash?: string;
  /** Commit git của dự án lúc chạy (kèm cờ dirty). */
  gitCommit?: string;
  gitDirty?: boolean;
  /** Thời điểm chạy, ISO UTC (nằm NGOÀI resultsHash — §10.5). */
  runAtUtc: string;
  timezone: string;
  operator?: string;
  machine: { os: string; node: string; cpu: string };
  seed: number;
  sim: { stepMs: number; plcScanMs: number; timeScale: 'max' };
  /** Tham số negative checks (§16: mặc định `scoped`; P3.6 điền chi tiết). */
  negativeChecks: 'scoped';
  lang: 'vi' | 'en';
}

/** Thông tin meta do caller cung cấp (runner tự điền runAt/machine/schema). */
export interface TestRunnerMetaInput {
  project: string;
  controller?: RunMeta['controller'];
  vcsVersion: string;
  projectHash?: string;
  gitCommit?: string;
  gitDirty?: boolean;
  operator?: string;
  seed: number;
  sim: { stepMs: number; plcScanMs: number; timeScale: 'max' };
  lang: 'vi' | 'en';
}

export interface RunSummary {
  total: number;
  pass: number;
  fail: number;
  error: number;
  skip: number;
  unbound: number;
  notRun: number;
  simMs: number;
  wallMs: number;
}

/** Một requirement trong `tests/requirements.yaml` (§10.3 mục 6). */
export interface RequirementDef {
  id: string;
  title?: string;
  source?: string;
}

/** Truy vết requirement → test → kết quả (§10.3 mục 6). */
export interface RequirementTrace {
  id: string;
  title?: string;
  source?: string;
  tests: { id: string; status: TestStatus }[];
  covered: boolean;
}

/** Một test/cell không bind được + lý do (§10.3 mục 7; AGENTS.md §4). */
export interface UnboundItem {
  id: string;
  title?: string;
  reason: string;
  test?: string;
}

/** Cảnh báo mức lần chạy (vd TS-W020 — requirement lạ trong test). */
export interface RunWarning {
  code: string;
  message: string;
}

/** Ma trận C&E (§3.4, §7.6) — mô hình đầy đủ ở P3.5 (`ce/model.ts`). */
export type { CeResultCell, CeResultMatrix };

/** Kết quả một lần chạy suite (M3 §3.4). */
export interface RunResult {
  schema: typeof RESULTS_SCHEMA_VERSION;
  meta: RunMeta;
  summary: RunSummary;
  tests: TestResult[];
  ce?: CeResultMatrix;
  requirements?: RequirementTrace[];
  unbound: UnboundItem[];
  warnings: RunWarning[];
  resultsHash: string;
}

/** Tùy chọn tạo host mô phỏng cho một lần chạy. */
export interface CreateHostOptions {
  /** Seed của lần chạy (project seed, có thể bị `--seed` ghi đè). */
  seed: number;
}

/**
 * Factory mô phỏng (M3 §16: "thiết kế `SimulationFactory`").
 * Tạo host cho runner; cài đặt thật (loadProject + createSimulation +
 * OrchestratorTestHost) nằm ở lớp CLI — `@vcs/testing` không được phụ thuộc
 * `@vcs/project`/`@vcs/server` (chiều phụ thuộc §3 AGENTS.md).
 */
export interface SimulationFactory {
  readonly name: string;
  createHost(opts: CreateHostOptions): Promise<TestHost>;
  /**
   * Dọn tài nguyên sau lần chạy (OQ-413 điểm 14): runner gọi trong
   * `finally` sau `runSuiteAsync` — factory thật dừng adapter ngoài
   * (vòng nền timer thật) để process CLI thoát, như `vcs run`.
   */
  dispose?: (() => Promise<void>) | undefined;
}

/** Lựa chọn test khi chạy (CLI `vcs test`, §11.1). */
export interface RunSelection {
  /** Chỉ đúng các test id này (P6.3.5 set/rerun-failed). */
  testIds?: string[];
  tag?: string;
  grep?: string;
  requirement?: string;
  onlyGenerated?: boolean;
  onlyManual?: boolean;
  failFast?: boolean;
  /** Ghi đè seed của project. */
  seed?: number;
}

export interface TestRunnerOptions {
  factory: SimulationFactory;
  meta: TestRunnerMetaInput;
  /** Đồng hồ wall (ms epoch) — mặc định Date.now (cho phép ở runner, AGENTS.md §4). */
  wallNow?: (() => number) | undefined;
  /** Requirement đã nạp từ `tests/requirements.yaml` (vắng → không truy vết). */
  requirements?: RequirementDef[] | undefined;
  /**
   * Hook tiến độ (P3.8, B67): gọi sau mỗi test đã chạy xong (kể cả
   * NOT_RUN sau fail-fast). CHỈ quan sát — không được đổi kết quả/hash
   * (TC-P38-3); runner `await` hook để caller kịp xả WS giữa các test.
   */
  onProgress?: ((p: TestProgress) => void | Promise<void>) | undefined;
  /**
   * Hủy chạy (P6.0.2 JobService): runner kiểm signal GIỮA các test —
   * test chưa chạy → NOT_RUN, kết quả vẫn trả về đầy đủ (caller kiểm
   * signal.aborted để đánh dấu job cancelled). Giới hạn: một test đơn
   * dài không bị ngắt giữa chừng, có thể vượt 2s nếu test đó dài hơn.
   * Không truyền signal → hành vi/hash y nguyên như trước.
   */
  signal?: AbortSignal | undefined;
}

/** Một nhịp tiến độ chạy suite (P3.8, B67) — mirror ở `test.progress`. */
export interface TestProgress {
  done: number;
  total: number;
  lastId: string;
  lastStatus: TestStatus;
}

export type { ExpectationResult, StepLog, TestConfig, TestResult, TestStatus };
