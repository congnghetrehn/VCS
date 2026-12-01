// Validate ma trận C&E đã parse (M3 §7.5, P3.5) — hàm thuần.
// Parse phát lỗi cú pháp/vùng (CE-E002/E003/E004, CE-W002/W004/W005/W006,
// CE-I001); validate phát lỗi toàn cục: CE-E001 (trùng id cause), CE-W001
// (cause không effect), CE-W003 (effect không cause). Caller gộp +
// sortDiagnostics.

import { diag, sortDiagnostics, type Diagnostic, type SrcRef } from '@vcs/schemas';
import type { CeMatrix } from './model.js';

export interface CeValidateResult {
  diagnostics: Diagnostic[];
}

/** Vị trí nguồn cho diag — chỉ truyền khi có src (exactOptionalPropertyTypes). */
function srcLoc(src: SrcRef | undefined): Partial<SrcRef> | undefined {
  return src === undefined ? undefined : { file: src.file, line: src.line, col: src.col };
}

/** Validate ma trận: trùng id cause (CE-E001), cause/effect mồ côi
 *  (CE-W001/CE-W003). Trùng id effect không xảy ra (parser sinh E-NN
 *  theo vị trí cột); safety net ở commit.ts bắt trùng qua schema. */
export function validateCeMatrix(matrix: CeMatrix): CeValidateResult {
  const diagnostics: Diagnostic[] = [];
  const seenCause = new Map<string, CeMatrix['causes'][number]>();
  for (const cause of matrix.causes) {
    const prev = seenCause.get(cause.id.toLowerCase());
    if (prev !== undefined) {
      diagnostics.push(
        diag(
          'CE-E001',
          'error',
          `Trùng id cause '${cause.id}' (đã có ở dòng ${String(prev.src?.line ?? '?')})`,
          srcLoc(cause.src),
        ),
      );
    } else {
      seenCause.set(cause.id.toLowerCase(), cause);
    }
  }
  const cellCauses = new Set(matrix.cells.map((c) => c.cause.toLowerCase()));
  for (const cause of matrix.causes) {
    if (!cellCauses.has(cause.id.toLowerCase())) {
      diagnostics.push(
        diag('CE-W001', 'warning', `Cause ${cause.id} không có effect nào — sẽ không sinh test`, srcLoc(cause.src)),
      );
    }
  }
  const cellEffects = new Set(matrix.cells.map((c) => c.effect.toLowerCase()));
  for (const effect of matrix.effects) {
    if (!cellEffects.has(effect.id.toLowerCase())) {
      diagnostics.push(
        diag('CE-W003', 'warning', `Effect ${effect.id} không có cause nào tham chiếu`, srcLoc(effect.src)),
      );
    }
  }
  return { diagnostics: sortDiagnostics(diagnostics) };
}
