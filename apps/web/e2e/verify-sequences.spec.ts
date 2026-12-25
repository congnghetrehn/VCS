// E2E P6.3.2: sequence nhóm V8 trên crusher (sơ đồ materialPath badge
// start/stop, GS preview UNBOUND thiếu bindings groups, DR-010/011 đạt,
// sửa thứ tự gây DR-011 rồi hoàn tác) + fixture group-line preview
// generated GS + YAML, axe 0 serious/critical, ảnh acceptance.
// Không sửa examples gốc (bản sao tmp).
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4187/4188 (4186 verify-library).
const PORT = 4187;
const FIXTURE_PORT = 4188;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const FIXTURE_BASE = `http://127.0.0.1:${String(FIXTURE_PORT)}`;
const servers: ChildProcess[] = [];

async function serve(example: string, port: number): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), `vcs-e2e-verify-seq-${example}-`));
  const dir = join(root, example);
  await cp(join(process.cwd(), 'examples', example), dir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  const server = spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', dir, '--port', String(port), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
  servers.push(server);
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`http://127.0.0.1:${String(port)}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error(`server e2e ${example} không lên trong 90s`);
    await new Promise((r) => setTimeout(r, 500));
  }
  return dir;
}

test.beforeAll(async () => {
  await serve('crusher-sequence', PORT);
  await serve('group-line', FIXTURE_PORT);
});

test.afterAll(async () => {
  for (const server of servers) {
    if (server.pid !== undefined) {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {
        server.kill('SIGTERM');
      }
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  for (const server of servers) {
    if (server.pid !== undefined) {
      try {
        process.kill(-server.pid, 'SIGKILL');
      } catch {
        // Nhóm tiến trình đã chết.
      }
    }
  }
});

interface DesignReviewBody {
  findings: { rule: string }[];
  rules: { rule: string; status: string }[];
}

async function designReview(): Promise<DesignReviewBody> {
  const res = await fetch(`${BASE}/api/v1/data/design-review`);
  expect(res.ok).toBe(true);
  return (await res.json()) as DesignReviewBody;
}

test('sequence crusher V8 + DR-010/011 + GS UNBOUND P6.3.2', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.2');
  await mkdir(shotDir, { recursive: true });

  await page.goto(`${BASE}/p/crusher-sequence/verify/sequences`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('verify-sequences-view')).toBeVisible();
  await expect(page.getByTestId('seq-item-crusher')).toBeVisible();
  await expect(page.getByTestId('seq-diagram')).toBeVisible();
  await expect(page.getByTestId('seq-node-AF01')).toContainText('AF01');
  await expect(page.getByTestId('seq-badge-start-AF01')).toContainText('7');
  await expect(page.getByTestId('seq-badge-stop-AF01')).toContainText('1');
  await expect(page.getByTestId('seq-node-BIN01')).toBeVisible();
  await page.screenshot({ path: join(shotDir, '01-crusher-sequences.png'), fullPage: true });

  // GS preview UNBOUND đúng lý do thiếu bindings groups.
  await page.getByTestId('seq-preview').click();
  await expect(page.getByTestId('seq-matrix')).toBeVisible();
  await expect(page.getByTestId('seq-case-GS-01')).toContainText('unbound');
  await expect(page.getByTestId('seq-case-GS-01')).toContainText('SEQ-W001');
  await expect(page.getByTestId('seq-case-GS-01')).toContainText('bindings groups.crusher');
  await expect(page.getByTestId('seq-case-GS-07')).toContainText('unbound');
  await page.screenshot({ path: join(shotDir, '02-crusher-gs-unbound.png'), fullPage: true });

  // DR-010/011 đạt trên sequence thật, tổng 7 DR-008.
  const dr = await designReview();
  expect(dr.findings.filter((f) => f.rule === 'DR-010')).toEqual([]);
  expect(dr.findings.filter((f) => f.rule === 'DR-011')).toEqual([]);
  expect(dr.findings).toHaveLength(7);
  expect(dr.findings.every((f) => f.rule === 'DR-008')).toBe(true);

  // Sửa thứ tự start/stop (đổi FN01↔AF01) → DR-011, rồi hoàn tác.
  await page.getByTestId('seq-start-eq-0').fill('AF01');
  await page.getByTestId('seq-start-eq-6').fill('FN01');
  await page.getByTestId('seq-stop-eq-0').fill('FN01');
  await page.getByTestId('seq-stop-eq-6').fill('AF01');
  const putPromise = page.waitForResponse(
    (r) => r.url().includes('/verify/sequences/crusher') && r.request().method() === 'PUT',
    { timeout: 15_000 },
  );
  await page.getByTestId('seq-save').click();
  const put = await putPromise;
  expect(put.status(), await put.text()).toBe(200);
  await expect(page.getByTestId('seq-saved')).toContainText('sequences/crusher.yaml');
  const bad = await designReview();
  expect(bad.findings.some((f) => f.rule === 'DR-011')).toBe(true);
  await page.screenshot({ path: join(shotDir, '03-dr011-bad-order.png'), fullPage: true });

  await page.getByTestId('seq-start-eq-0').fill('FN01');
  await page.getByTestId('seq-start-eq-6').fill('AF01');
  await page.getByTestId('seq-stop-eq-0').fill('AF01');
  await page.getByTestId('seq-stop-eq-6').fill('FN01');
  await page.getByTestId('seq-save').click();
  await expect(page.getByTestId('seq-saved')).toContainText('sequences/crusher.yaml');
  const restored = await designReview();
  expect(restored.findings.filter((f) => f.rule === 'DR-011')).toEqual([]);
  expect(restored.findings).toHaveLength(7);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});

test('fixture group-line preview generated GS + YAML P6.3.2', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.2');
  await mkdir(shotDir, { recursive: true });
  await page.goto(`${FIXTURE_BASE}/p/group-line/verify/sequences`);
  await expect(page.getByTestId('verify-sequences-view')).toBeVisible();
  await expect(page.getByTestId('seq-item-group_line')).toBeVisible();
  await page.getByTestId('seq-preview').click();
  await expect(page.getByTestId('seq-matrix')).toBeVisible();
  await expect(page.getByTestId('seq-case-GS-01')).toContainText('generated');
  await expect(page.getByTestId('seq-case-GS-01')).toContainText('GS_group_line_GS-01');
  await expect(page.getByTestId('seq-case-GS-07')).toContainText('generated');
  await page.screenshot({ path: join(shotDir, '04-group-line-generated.png'), fullPage: true });
});
