// G3 e2e (M3 §12.4 #6): báo cáo HTML demo in được ra PDF A4 bằng page.pdf.
// Chạy CLI thật (`vcs test --seed 1`) trên bản sao demo crusher-sequence,
// mở report.html trong Chromium, in ra PDF A4 (preferCSSPageSize dùng đúng
// @page{size:A4} của báo cáo) và kiểm tra cấu trúc PDF — KHÔNG snapshot byte
// (PDF chứa thời gian/metadata, byte thay đổi theo lần chạy).
// Vùng notBefore chưa tô trên biểu đồ là giới hạn đã ghi nhận (G3), không
// sửa ở test này.

import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DEMO = join(ROOT, 'examples', 'crusher-sequence');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'apps', 'cli', 'src', 'index.ts');

test('báo cáo demo in ra PDF A4 bằng page.pdf (M3 §12.4 #6)', async ({ page }) => {
  test.setTimeout(120_000);
  const dir = await mkdtemp(join(tmpdir(), 'vcs-g3-pdf-'));
  const demoCopy = join(dir, 'demo');
  const reportDir = join(dir, 'report');
  try {
    await cp(DEMO, demoCopy, { recursive: true });
    await execFileAsync(`"${TSX}" "${CLI}" test --seed 1 --report "${reportDir}" --format html,json`, {
      cwd: demoCopy,
      shell: true,
    });
    const reportHtml = join(reportDir, 'report.html');
    const html = await readFile(reportHtml, 'utf8');
    expect(html).toContain('@page{size:A4;margin:14mm}');
    expect(html).toContain('C&amp;E matrix');

    await page.goto(`file://${reportHtml}`);
    await expect(page.locator('#vcs-test-table')).toBeVisible();
    await expect(page.locator('body')).toContainText('C&E matrix');

    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(10_000);
    // Số trang theo cây /Pages của PDF (cấu trúc, không phải byte).
    const countMatch = /\/Type\s*\/Pages[\s\S]{0,200}?\/Count\s+(\d+)/.exec(pdf.toString('latin1'));
    expect(countMatch, 'không đọc được /Count trong cây /Pages của PDF').not.toBeNull();
    expect(Number(countMatch?.[1])).toBeGreaterThanOrEqual(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
