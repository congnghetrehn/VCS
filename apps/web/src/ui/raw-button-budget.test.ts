// Khóa kỷ luật nút P6.7.1 (docs/skills/SKILL-ux-ui-webapp.md/§4+§13):
// raw <button> ngoài ui/Button chỉ còn ngoại lệ đã khai dưới đây
// (phần tử tương tác không-phải-nút-hành-động). P6.7.4 đợt 1 gỡ
// đóng băng LegacyApp: nav 9 tab về Tabs segmented, nút header/banner
// về Button — LegacyApp raw button 16 → 0. Thêm raw button mới ngoài danh sách, hoặc tăng số trong file
// ngoại lệ, là đỏ — muốn thêm ngoại lệ phải sửa cả test này + skill
// mục 13 kèm lý do. Đồng thời khóa IconButton luôn có aria-label +
// title (tooltip) trong mã nguồn.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Trần raw <button> theo file + lý do ngoại lệ (tổng 23, base 276). */
const RAW_BUDGET: Record<string, { max: number; reason: string }> = {
  'ui/Button.tsx': { max: 1, reason: 'chính component Button' },
  'ui/Tabs.tsx': { max: 1, reason: 'tab role=tab/aria-selected' },
  'ui/DataTable.tsx': { max: 1, reason: 'tiêu đề cột sắp xếp' },
  'ui/Alert.tsx': { max: 1, reason: 'link mã chẩn đoán underline mở Help' },
  'shell/Shell.tsx': { max: 1, reason: 'scrim phủ đóng drawer tablet' },
  'components/HmiRuntime.tsx': {
    max: 3,
    reason: 'widget/symbol/numeric HMI runtime ISA-101 trên canvas',
  },
  'components/TagValueCell.tsx': { max: 1, reason: 'ô giá trị Bool TRUE/FALSE chọn ghi' },
  'components/Communications.tsx': {
    max: 2,
    reason: 'hàng chọn gateway + tab role=tab',
  },
  'components/CeView.tsx': { max: 1, reason: 'ô ma trận C&E chọn cause/effect' },
  'components/PlantDesigner.tsx': {
    max: 2,
    reason: 'hàng chọn gợi ý + hàng chọn thiết bị',
  },
  'components/PlcWorkspace.tsx': { max: 1, reason: 'hàng chọn file PLC' },
  'components/HmiDesigner.tsx': {
    max: 3,
    reason: 'mục palette widget/symbol (2) + hàng chọn problem',
  },
  'views/ProcessStudio.tsx': {
    max: 3,
    reason: 'mục palette kéo-thả + cổng in/out node canvas',
  },
  'views/TwinView.tsx': { max: 1, reason: 'hàng chọn node twin' },
  'views/RunWatchView.tsx': { max: 1, reason: 'hàng chọn tag watch (aria-pressed)' },
};

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsxFiles(path));
    else if (entry.name.endsWith('.tsx') && !entry.name.includes('.test.')) out.push(path);
  }
  return out;
}

describe('raw button budget (P6.7.1)', () => {
  it('raw <button> chỉ còn ngoại lệ đã khai, không file nào vượt trần', () => {
    const violations: string[] = [];
    let total = 0;
    for (const file of tsxFiles(SRC)) {
      const rel = relative(SRC, file).split('\\').join('/');
      const count = (readFileSync(file, 'utf8').match(/<button[\s>]/g) ?? []).length;
      total += count;
      const budget = RAW_BUDGET[rel];
      if (budget === undefined && count > 0) {
        violations.push(`${rel}: ${String(count)} raw <button> ngoài danh sách ngoại lệ`);
      } else if (budget !== undefined && count > budget.max) {
        violations.push(
          `${rel}: ${String(count)} > trần ${String(budget.max)} (${budget.reason})`,
        );
      }
    }
    expect(violations).toEqual([]);
    // 276 trên base ad11b39 → 39 ngoại lệ P6.7.1 → 23 sau P6.7.4 đợt 1
    // (LegacyApp 16 → 0). Giảm tiếp thì hạ số này cùng trần file
    // tương ứng; tăng là lỗi kỷ luật nút.
    expect(total).toBe(23);
  });

  it('mọi IconButton có aria-label + title tooltip', () => {
    const violations: string[] = [];
    for (const file of tsxFiles(SRC)) {
      const rel = relative(SRC, file).split('\\').join('/');
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/<IconButton\b/g)) {
        const tag = text.slice(match.index, match.index + 800);
        const end = tag.indexOf('>');
        const head = end >= 0 ? tag.slice(0, end) : tag;
        const line = text.slice(0, match.index).split('\n').length;
        if (!head.includes('aria-label')) {
          violations.push(`${rel}:${String(line)} IconButton thiếu aria-label`);
        }
        if (!head.includes('title=')) {
          violations.push(`${rel}:${String(line)} IconButton thiếu title tooltip`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
