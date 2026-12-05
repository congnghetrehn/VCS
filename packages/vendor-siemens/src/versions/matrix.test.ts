// Test đối chiếu registry ↔ docs/compat-matrix.md (VF-§10, P5.1b):
// hai file lệch nhau → fail. Chạy ở CI.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseRegistryYaml } from './registry.js';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/** Trích các hàng của bảng matrix trong docs/compat-matrix.md (bỏ header +
 * dòng phân cách), mỗi hàng là mảng 7 ô đã trim. */
function parseMatrixTable(md: string): string[][] {
  const rows: string[][] = [];
  for (const line of md.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length !== 7) continue;
    if (cells[0] === '#') continue; // header
    const firstCell = cells[0];
    if (firstCell !== undefined && /^-+$/.test(firstCell)) continue; // dòng phân cách
    rows.push(cells);
  }
  return rows;
}

describe('registry ↔ docs/compat-matrix.md khớp nhau (VF-§10)', () => {
  it('docs/compat-matrix.yaml và docs/compat-matrix.md có cùng 5 hàng, cùng nội dung từng ô', () => {
    const yamlText = readFileSync(`${ROOT}docs/compat-matrix.yaml`, 'utf8');
    const { value, diagnostics } = parseRegistryYaml('docs/compat-matrix.yaml', yamlText);
    expect(diagnostics, 'registry YAML phải parse sạch').toEqual([]);
    expect(value, 'registry YAML phải parse được').toBeDefined();
    if (value === undefined) return;

    const md = readFileSync(`${ROOT}docs/compat-matrix.md`, 'utf8');
    const rows = parseMatrixTable(md);
    expect(rows, 'số hàng trong bảng md').toHaveLength(value.entries.length);

    value.entries.forEach((entry, i) => {
      const cells = rows[i];
      const rowNo = String(i + 1);
      expect(cells, `hàng ${rowNo} phải có trong bảng md`).toBeDefined();
      if (cells === undefined) return;
      expect(cells[0], `hàng ${rowNo}: số thứ tự`).toBe(String(i + 1));
      expect(cells[1], `hàng ${rowNo}: TIA Portal`).toBe(entry.tiaDetail);
      expect(cells[2], `hàng ${rowNo}: PLCSIM Advanced`).toBe(entry.plcsimDetail);
      expect(cells[3], `hàng ${rowNo}: Firmware`).toBe(entry.firmware);
      expect(cells[4], `hàng ${rowNo}: TIA Openness`).toBe(entry.opennessDetail);
      expect(cells[5], `hàng ${rowNo}: SimaticML`).toBe(entry.simaticml);
      expect(cells[6], `hàng ${rowNo}: Mức hỗ trợ`).toBe(entry.supportLevel);
    });
  });
});
