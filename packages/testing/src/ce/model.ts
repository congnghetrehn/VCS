// Mô hình C&E matrix — @vcs/testing (M3 §7.6, P3.5).
// `CeMatrix` là kết quả parse (parse.ts); `CeResultMatrix` là kết quả sau
// khi chạy/bind (P3.6 điền `status`/`tests`).

import type { SrcRef } from '@vcs/schemas';
import type { CeAction } from '@vcs/schemas';
import type { TestStatus } from '../exec/types.js';

export type { CeAction } from '@vcs/schemas';

/** Toán tử so sánh số trong condition (M3 §7.4). */
export type CeAnalogOp = '<' | '<=' | '>' | '>=' | '==' | '!=';

/** Condition đã cấu trúc (M3 §7.4): so sánh số hoặc trạng thái. */
export interface CeCondition {
  kind: 'analog' | 'state';
  op?: CeAnalogOp;
  value?: number;
  unit?: string;
  state?: string;
}

/** Một cause (hàng) — M3 §7.4. `confidence`/`reasons` do parser điền
 *  (B19); `provenance: 'manual'` = người dùng sửa tay trong file
 *  normalized, re-import không ghi đè (M3 §7.5). */
export interface Cause {
  id: string;
  tag?: string;
  equipmentId?: string;
  role?: string;
  description: string;
  condition: CeCondition;
  confidence: number;
  reasons: string[];
  src?: SrcRef;
  provenance?: 'import' | 'manual';
}

/** Một effect (cột) — M3 §7.3. `observeExpr` do resolver bindings điền
 *  ở P3.6. */
export interface Effect {
  id: string;
  verb: CeAction;
  equipmentId?: string;
  description: string;
  observeExpr?: string;
  confidence: number;
  reasons: string[];
  src?: SrcRef;
  provenance?: 'import' | 'manual';
}

/** Một cell giao cause–effect — M3 §7.6. `symbol` là nội dung ô gốc
 *  ("●5", "T", "I"); `delayMs` là delay đã đổi ra ms (không có = không trễ). */
export interface Cell {
  cause: string;
  effect: string;
  action: CeAction;
  delayMs?: number;
  symbol: string;
  src: SrcRef;
  provenance?: 'import' | 'manual';
}

/** Ma trận C&E đã parse (M3 §7.6). */
export interface CeMatrix {
  causes: Cause[];
  effects: Effect[];
  cells: Cell[];
}

/** Một ô trong ma trận kết quả (M3 §7.6) — P3.6 điền `status`/`tests`. */
export interface CeResultCell {
  cause: string;
  effect: string;
  action: string;
  delayMs?: number;
  status: TestStatus;
  tests: string[];
}

/** Ma trận kết quả (M3 §7.6). */
export interface CeResultMatrix {
  cells: CeResultCell[];
}
