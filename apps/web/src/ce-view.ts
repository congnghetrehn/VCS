// Helper thuần cho C&E view (P3.8, M3 §11.2, B71).
// Trạng thái ô = trạng thái xấu nhất của các kỳ vọng thuộc ô đó trong
// kết quả chạy gần nhất (thứ hạng y hệt EXP_RANK ở
// packages/testing/src/ce/generate.ts: PASS < SKIP < UNBOUND < NOT_RUN <
// FAIL < ERROR). Chưa chạy lần nào → mọi ô NOT_RUN (B71: không giả PASS).
// Ô UNBOUND (không sinh được test — ce.unbound.yaml) hiển thị riêng.

import type { CeCellWire, CeMatrixWire, CeUnboundWire } from './api/ce.js';
import type { ExpStatus, TestResultWire, TestStatus } from './api/test.js';

const CELL_RANK: Record<TestStatus, number> = {
  PASS: 0,
  SKIP: 1,
  UNBOUND: 2,
  NOT_RUN: 3,
  FAIL: 4,
  ERROR: 5,
};

/** Y hệt `expStatusToTestStatus` trong packages/testing/src/ce/generate.ts. */
function expStatusToTestStatus(s: ExpStatus): TestStatus {
  if (s === 'pass') return 'PASS';
  if (s === 'fail') return 'FAIL';
  if (s === 'error') return 'ERROR';
  return 'NOT_RUN';
}

export function cellKey(cause: string, effect: string): string {
  return `${cause}⊕${effect}`;
}

export function findCell(matrix: CeMatrixWire, cause: string, effect: string): CeCellWire | undefined {
  return matrix.cells.find((c) => c.cause === cause && c.effect === effect);
}

export function unboundFor(unbound: CeUnboundWire[], cause: string, effect: string): CeUnboundWire | undefined {
  return unbound.find((u) => u.cause === cause && (u.effect === undefined || u.effect === effect));
}

/**
 * Map ô → trạng thái xấu nhất từ kết quả chạy. Một expectation thuộc về
 * ô nào nhờ `ceCell` — wire `TestResultWire.expectations[].ceCell` (xem
 * packages/testing/src/report/types.ts); test không có expectation gắn ô
 * thì không đóng góp. Ô nào không có expectation nào → NOT_RUN.
 */
export function buildCellStatus(
  tests: TestResultWire[],
): Map<string, { status: TestStatus; testIds: string[] }> {
  const map = new Map<string, { status: TestStatus; testIds: string[] }>();
  for (const test of tests) {
    for (const exp of test.expectations) {
      const ceCell = exp.ceCell;
      if (ceCell === undefined) continue;
      const key = cellKey(ceCell.cause, ceCell.effect);
      const status = expStatusToTestStatus(exp.status);
      const cur = map.get(key);
      if (cur === undefined) {
        map.set(key, { status, testIds: [test.id] });
      } else {
        if (CELL_RANK[status] > CELL_RANK[cur.status]) cur.status = status;
        if (!cur.testIds.includes(test.id)) cur.testIds.push(test.id);
      }
    }
  }
  return map;
}

export function cellStatus(
  statusMap: Map<string, { status: TestStatus; testIds: string[] }>,
  unbound: CeUnboundWire[],
  cause: string,
  effect: string,
): { status: TestStatus; testIds: string[]; unboundReason?: string } {
  const ub = unboundFor(unbound, cause, effect);
  if (ub !== undefined) return { status: 'UNBOUND', testIds: [], unboundReason: ub.reason };
  const found = statusMap.get(cellKey(cause, effect));
  if (found === undefined) return { status: 'NOT_RUN', testIds: [] };
  return found;
}

export function countCellsByStatus(
  matrix: CeMatrixWire,
  statusMap: Map<string, { status: TestStatus; testIds: string[] }>,
  unbound: CeUnboundWire[],
): Record<TestStatus, number> {
  const counts: Record<TestStatus, number> = {
    PASS: 0,
    SKIP: 0,
    UNBOUND: 0,
    NOT_RUN: 0,
    FAIL: 0,
    ERROR: 0,
  };
  for (const cell of matrix.cells) {
    counts[cellStatus(statusMap, unbound, cell.cause, cell.effect).status] += 1;
  }
  return counts;
}
