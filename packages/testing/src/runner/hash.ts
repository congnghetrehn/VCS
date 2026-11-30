// Hash kết quả M3 §10.2 + §3.4 (P3.4).
// - `computeTestHash`: cùng công thức với executor (`TestExecutor.#hash` /
//   `#emptyResult`): sha256 trên JSON {id, status, expectations, steps}.
//   Runner dùng cho kết quả tổng hợp (trùng id, file không nạp được,
//   NOT_RUN) — expectations/steps rỗng.
// - `computeResultsHash`: sha256 trên danh sách `test.hash` đã sắp theo id
//   (§10.2) — hai lần chạy cùng dự án + seed cho cùng resultsHash.
// - `computeProjectHash`: sha256 trên nội dung (đã chuẩn hóa) các file
//   nguồn, sắp theo đường dẫn.

import { createHash } from 'node:crypto';
import type { ExpectationResult, StepLog, TestResult, TestStatus } from '../exec/types.js';

/** Chuẩn hóa nội dung text trước khi hash: bỏ BOM, CRLF → LF (§12 AGENTS.md). */
export function normalizeTextForHash(content: string): string {
  const noBom = content.startsWith('\uFEFF') ? content.slice(1) : content;
  return noBom.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function computeTestHash(
  id: string,
  status: TestStatus,
  expectations: ExpectationResult[],
  steps: StepLog[],
): string {
  return createHash('sha256')
    .update(JSON.stringify({ id, status, expectations, steps }))
    .digest('hex');
}

export function computeResultsHash(tests: readonly Pick<TestResult, 'id' | 'hash'>[]): string {
  const hashes = [...tests].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((t) => t.hash);
  return createHash('sha256').update(JSON.stringify(hashes)).digest('hex');
}

export function computeProjectHash(files: readonly { path: string; content: string }[]): string {
  const hash = createHash('sha256');
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of sorted) {
    hash.update(f.path, 'utf8');
    hash.update('\0', 'utf8');
    hash.update(normalizeTextForHash(f.content), 'utf8');
    hash.update('\0', 'utf8');
  }
  return hash.digest('hex');
}
