// Dò dòng header trong lưới thô (M2 §8.3, P2.5 commit 4).
// Quét 30 dòng đầu; chuẩn hóa tên ô (xem normalizeColumnName trong
// mapping.ts); đếm ô khớp từ điển synonym §8.3; chọn dòng có số khớp cao
// nhất, yêu cầu ≥ 3 khớp, hòa → dòng đầu tiên.
// Content sniffing (OQ-401): dòng chỉ có 2 khớp synonym vẫn được nhận
// làm header nếu ít nhất 1 cột còn lại (header không trống, chưa khớp
// synonym) có > 70% giá trị bên dưới khớp mẫu địa chỉ hoặc tập kind
// {DI,DO,AI,AO,IQ\DI,...} — vd export TIA Portal rút gọn
// Name/Path/Logical Address. Không hạ ngưỡng synonym xuống 2 nói chung:
// 2 khớp + bằng chứng nội dung mới đủ, tránh nhận nhầm dòng dữ liệu.

import type { CellValue, RawGrid } from './read-csv.js';
import {
  FIELD_SYNONYMS,
  looksLikeAddress,
  looksLikeSignalType,
  normalizeColumnName,
} from './mapping.js';

export interface HeaderGuess {
  /** Số dòng header (1-based, theo rowNumbers của lưới). */
  headerRow: number;
  /** Dòng dữ liệu đầu tiên: dòng không trống đầu tiên sau header (OQ-337). */
  firstDataRow: number;
  /** Số ô khớp synonym ở dòng header. */
  matches: number;
}

/** Tất cả synonym §8.3 đã chuẩn hóa — dùng để đếm khớp ở mỗi dòng. */
const ALL_SYNONYMS: ReadonlySet<string> = new Set(
  Object.values(FIELD_SYNONYMS).flat().map(normalizeColumnName),
);

function isEmptyRow(row: CellValue[]): boolean {
  return row.every((c) => c === null || (typeof c === 'string' && c.trim() === ''));
}

/** Bằng chứng nội dung dưới một dòng ứng viên header: số cột (header
 *  không trống, chưa khớp synonym) có > 70% giá trị không trống trong
 *  tối đa 50 dòng dữ liệu đầu tiên khớp mẫu địa chỉ hoặc tập kind. */
function contentEvidence(grid: RawGrid, headerIndex: number, headerRow: CellValue[]): number {
  let evidence = 0;
  for (let c = 0; c < headerRow.length; c += 1) {
    const cell = headerRow[c];
    if (typeof cell !== 'string' || cell.trim() === '') continue;
    if (ALL_SYNONYMS.has(normalizeColumnName(cell))) continue;
    let total = 0;
    let matched = 0;
    for (let i = headerIndex + 1; i < grid.rows.length && total < 50; i += 1) {
      const value = grid.rows[i]?.[c];
      if (typeof value !== 'string' || value.trim() === '') continue;
      total += 1;
      if (looksLikeAddress(value) || looksLikeSignalType(value)) matched += 1;
    }
    if (total > 0 && matched * 10 > total * 7) evidence += 1;
  }
  return evidence;
}

/** Dò header; không dòng nào đạt ≥ 3 khớp synonym (hoặc 2 khớp + bằng
 *  chứng nội dung, OQ-401) → null (người dùng chỉnh tay headerRow qua
 *  profile — không đoán im lặng). */
export function detectHeader(grid: RawGrid): HeaderGuess | null {
  const scan = grid.rows.slice(0, 30);
  let bestRowIndex = -1;
  let bestMatches = 0;
  for (let i = 0; i < scan.length; i += 1) {
    const row = scan[i];
    if (row === undefined) continue;
    let matches = 0;
    for (const cell of row) {
      if (typeof cell === 'string' && cell.trim() !== '' && ALL_SYNONYMS.has(normalizeColumnName(cell))) {
        matches += 1;
      }
    }
    if (matches > bestMatches) {
      bestRowIndex = i;
      bestMatches = matches;
    }
  }
  if (bestRowIndex < 0) return null;
  if (bestMatches < 3) {
    // Fallback content sniffing (OQ-401): chỉ xét dòng khớp synonym
    // nhiều nhất; cần đúng 2 khớp + ≥ 1 cột bằng chứng nội dung.
    const row = scan[bestRowIndex];
    if (bestMatches !== 2 || row === undefined || contentEvidence(grid, bestRowIndex, row) < 1) {
      return null;
    }
  }
  const headerRow = grid.rowNumbers?.[bestRowIndex] ?? bestRowIndex + 1;
  let firstDataRow = headerRow + 1;
  for (let i = bestRowIndex + 1; i < grid.rows.length; i += 1) {
    const row = grid.rows[i];
    if (row !== undefined && !isEmptyRow(row)) {
      firstDataRow = grid.rowNumbers?.[i] ?? i + 1;
      break;
    }
  }
  return { headerRow, firstDataRow, matches: bestMatches };
}
