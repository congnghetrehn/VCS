// Helper thuần cho Test Center (P3.8) — không React, test được bằng vitest.
// Web không import `@vcs/testing` (đồ thị phụ thuộc cấm) nên dùng kiểu
// wire của `api/v1/test.ts`.

import type { TestExpectationWire, TestResultWire, TestStatus } from './api/test.js';

/** Phần trăm tiến độ (total 0 → 0, chặn 0..100). */
export function progressPercent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

/** Lọc test theo trạng thái + chuỗi tìm (id/title, không phân biệt hoa/thường). */
export function filterTests(
  tests: TestResultWire[],
  status: TestStatus | 'all',
  query: string,
): TestResultWire[] {
  const q = query.trim().toLowerCase();
  return tests.filter((t) => {
    if (status !== 'all' && t.status !== status) return false;
    if (q === '') return true;
    return t.id.toLowerCase().includes(q) || t.title.toLowerCase().includes(q);
  });
}

export function findTest(tests: TestResultWire[], testId: string): TestResultWire | undefined {
  return tests.find((t) => t.id === testId);
}

export function findExpectation(
  test: TestResultWire,
  expId: string,
): TestExpectationWire | undefined {
  return test.expectations.find((e) => e.id === expId);
}

/** Đếm test theo từng trạng thái (khóa nào cũng có, kể cả 0). */
export function countByStatus(tests: TestResultWire[]): Record<TestStatus, number> {
  const counts: Record<TestStatus, number> = {
    PASS: 0,
    FAIL: 0,
    ERROR: 0,
    SKIP: 0,
    UNBOUND: 0,
    NOT_RUN: 0,
  };
  for (const t of tests) counts[t.status] += 1;
  return counts;
}

/**
 * B66 ("Chạy lại có quan sát"): sau khi chạy xong, tự mở chi tiết test
 * FAIL đầu tiên; không có FAIL thì mở test đầu tiên; không có test → undefined.
 */
export function firstFailedTest(tests: TestResultWire[]): TestResultWire | undefined {
  return tests.find((t) => t.status === 'FAIL') ?? tests[0];
}

/** Tone màu theo trạng thái (dùng làm class CSS trong component). */
export function statusTone(status: TestStatus): string {
  switch (status) {
    case 'PASS':
      return 'text-green-700 dark:text-green-400';
    case 'FAIL':
    case 'ERROR':
      return 'text-red-700 dark:text-red-400';
    case 'SKIP':
    case 'NOT_RUN':
      return 'text-gray-500 dark:text-gray-400';
    case 'UNBOUND':
      return 'text-amber-700 dark:text-amber-400';
  }
}
