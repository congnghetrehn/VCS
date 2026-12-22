// Test helper thuần cho Test Center (P3.8, M3 §11.2).

import { describe, expect, it } from 'vitest';

import type { TestResultWire } from './api/test.js';
import {
  countByStatus,
  filterTests,
  findExpectation,
  findTest,
  firstFailedTest,
  progressPercent,
  statusTone,
} from './test-center.js';

function makeTest(id: string, status: TestResultWire['status'], title = ''): TestResultWire {
  return {
    id,
    title: title === '' ? id : title,
    suite: 's',
    status,
    requirement: [],
    tags: [],
    seed: 1,
    simDurationMs: 0,
    wallMs: 0,
    expectations: [
      {
        id: `${id}#1`,
        kind: 'assert',
        expr: 'true',
        status: 'pass',
        armedAtMs: 0,
        observed: [],
        window: [0, 0],
      },
    ],
  };
}

describe('progressPercent', () => {
  it('0/0 → 0; 1/2 → 50; vượt total → chặn 100', () => {
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(1, 2)).toBe(50);
    expect(progressPercent(3, 3)).toBe(100);
    expect(progressPercent(5, 3)).toBe(100);
  });
});

describe('filterTests', () => {
  const tests = [
    makeTest('CE-001', 'PASS', 'Dừng khẩn'),
    makeTest('CE-002', 'FAIL', 'Quá tải'),
    makeTest('M-01', 'PASS', 'Khởi động'),
  ];

  it('lọc theo trạng thái', () => {
    expect(filterTests(tests, 'PASS', '').map((t) => t.id)).toEqual(['CE-001', 'M-01']);
    expect(filterTests(tests, 'FAIL', '').map((t) => t.id)).toEqual(['CE-002']);
    expect(filterTests(tests, 'all', '')).toHaveLength(3);
  });

  it('lọc theo chuỗi id/title, không phân biệt hoa/thường', () => {
    expect(filterTests(tests, 'all', 'ce-00').map((t) => t.id)).toEqual(['CE-001', 'CE-002']);
    expect(filterTests(tests, 'all', 'quá tải').map((t) => t.id)).toEqual(['CE-002']);
    expect(filterTests(tests, 'PASS', 'khởi').map((t) => t.id)).toEqual(['M-01']);
  });
});

describe('findTest / findExpectation', () => {
  it('tìm đúng; không có → undefined', () => {
    const tests = [makeTest('CE-001', 'PASS')];
    expect(findTest(tests, 'CE-001')?.id).toBe('CE-001');
    expect(findTest(tests, 'CE-999')).toBeUndefined();
    expect(findExpectation(tests[0] as TestResultWire, 'CE-001#1')?.expr).toBe('true');
    expect(findExpectation(tests[0] as TestResultWire, 'CE-001#9')).toBeUndefined();
  });
});

describe('countByStatus + firstFailedTest (B66)', () => {
  it('đếm đủ 6 trạng thái kể cả 0', () => {
    const tests = [makeTest('A', 'PASS'), makeTest('B', 'FAIL'), makeTest('C', 'FAIL')];
    expect(countByStatus(tests)).toEqual({
      PASS: 1,
      FAIL: 2,
      ERROR: 0,
      SKIP: 0,
      UNBOUND: 0,
      NOT_RUN: 0,
    });
  });

  it('FAIL đầu tiên; không FAIL → test đầu; rỗng → undefined', () => {
    const tests = [makeTest('A', 'PASS'), makeTest('B', 'FAIL'), makeTest('C', 'FAIL')];
    expect(firstFailedTest(tests)?.id).toBe('B');
    expect(firstFailedTest([makeTest('A', 'PASS')])?.id).toBe('A');
    expect(firstFailedTest([])).toBeUndefined();
  });
});

describe('statusTone', () => {
  it('PASS xanh, FAIL/ERROR đỏ, UNBOUND vàng', () => {
    expect(statusTone('PASS')).toBe('text-status-passed-fg');
    expect(statusTone('FAIL')).toBe('text-status-failed-fg');
    expect(statusTone('ERROR')).toBe('text-status-failed-fg');
    expect(statusTone('UNBOUND')).toBe('text-status-unbound-fg');
    expect(statusTone('SKIP')).toBe('text-muted');
  });
});
