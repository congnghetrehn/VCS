// Danh sách ngữ nghĩa còn UNVERIFIED trong báo cáo (M3 §10.3 mục 2, B6).
// Đọc từ `docs/semantics.md` lúc build báo cáo; file vắng → [] (báo cáo
// ghi "không có danh sách", không phải lỗi).

import { readFileSync } from 'node:fs';

/** Trích các dòng chứa UNVERIFIED (bỏ marker list/bold, giữ nguyên nội dung). */
export function parseUnverifiedList(text: string): string[] {
  const out: string[] = [];
  for (const rawLine of text.split('\n')) {
    if (!rawLine.includes('UNVERIFIED')) continue;
    const line = rawLine
      .replace(/\*\*/g, '')
      .replace(/^\s*[-*]\s*/, '')
      .replace(/^\s*\d+[.)]\s*/, '')
      .trim();
    if (line !== '') out.push(line);
  }
  return out.slice(0, 500);
}

/** Đọc file semantics; vắng/không đọc được → [] (B6). */
export function readUnverifiedList(filePath: string): string[] {
  try {
    return parseUnverifiedList(readFileSync(filePath, 'utf8'));
  } catch {
    return [];
  }
}
