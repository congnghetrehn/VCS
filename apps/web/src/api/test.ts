// Client fetch typed cho API chạy test (P3.8, M3 §11.2).
// Thuần (fetch tiêm vào được) — web không import `@vcs/testing` nên các
// kiểu response khai báo lại theo đúng JSON server trả (chỉ các field UI
// dùng). Lỗi HTTP → TestApiError (status + error); 409 = đang có job
// chạy (B69); 410 = session hết hạn (không dùng ở test API).

export type TestStatus = 'PASS' | 'FAIL' | 'ERROR' | 'SKIP' | 'UNBOUND' | 'NOT_RUN';

export type ExpStatus = 'pass' | 'fail' | 'error' | 'unresolved';

export interface TestExpectationWire {
  id: string;
  kind: string;
  expr: string;
  message?: string;
  status: ExpStatus;
  armedAtMs: number;
  resolvedAtMs?: number;
  deadlineMs?: number;
  timeToMs?: number;
  observed: { ref: string; value: unknown; atMs: number }[];
  window: [number, number];
  ceCell?: { cause: string; effect: string };
}

export interface TestResultWire {
  id: string;
  title: string;
  suite: string;
  status: TestStatus;
  requirement: string[];
  tags: string[];
  seed: number;
  simDurationMs: number;
  wallMs: number;
  expectations: TestExpectationWire[];
  error?: { code: string; message: string };
}

export interface RunSummaryWire {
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

export interface RunResultWire {
  schema: string;
  meta: { project: string; seed: number; sim: { stepMs: number; plcScanMs: number; timeScale: string }; lang: string };
  summary: RunSummaryWire;
  tests: TestResultWire[];
  resultsHash: string;
}

export type TestJobStatus = 'running' | 'done' | 'error';

export interface TestJobWire {
  jobId: string;
  status: TestJobStatus;
  startedAt: string;
  finishedAt?: string;
  error?: string;
  summary?: RunSummaryWire;
}

export interface MacroWire {
  name: string;
  params: string[];
}

export interface RunTestsInput {
  files: string[];
  seed?: number;
  grep?: string;
  tag?: string;
  failFast?: boolean;
}

export class TestApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'TestApiError';
    this.status = status;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

async function fetchJson<T>(fetchFn: FetchFn, url: string, init?: RequestInit): Promise<T> {
  const res = await fetchFn(url, init);
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = isRecord(body) ? body : {};
    const message =
      typeof err['error'] === 'string' ? err['error'] : `HTTP ${String(res.status)}`;
    throw new TestApiError(res.status, message);
  }
  return body as T;
}

function jsonInit(payload: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  };
}

/** URL biểu đồ bằng chứng — encode từng phần (exp.id dạng `CE-001#1`). */
export function chartUrl(jobId: string, testId: string, expId: string): string {
  return `/api/test/chart?jobId=${encodeURIComponent(jobId)}&testId=${encodeURIComponent(testId)}&expId=${encodeURIComponent(expId)}`;
}

/** URL preview báo cáo FAT của job. */
export function reportUrl(jobId: string): string {
  return `/api/test/report/${encodeURIComponent(jobId)}`;
}

export interface TestClient {
  runTests(input: RunTestsInput): Promise<{ jobId: string; status: string }>;
  getJob(jobId: string): Promise<TestJobWire>;
  getResults(jobId: string): Promise<RunResultWire>;
  getMacros(): Promise<{ macros: MacroWire[] }>;
  buildReport(jobId: string): Promise<{ url: string }>;
}

export function createTestClient(fetchFn: FetchFn = fetch): TestClient {
  return {
    runTests: (input) => fetchJson(fetchFn, '/api/test/run', jsonInit(input)),
    getJob: (jobId) => fetchJson(fetchFn, `/api/test/jobs/${encodeURIComponent(jobId)}`),
    getResults: (jobId) => fetchJson(fetchFn, `/api/test/results/${encodeURIComponent(jobId)}`),
    getMacros: () => fetchJson(fetchFn, '/api/test/macros'),
    buildReport: (jobId) => fetchJson(fetchFn, '/api/test/report', jsonInit({ jobId })),
  };
}
