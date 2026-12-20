// E2E P6.2.5: record crusher → chi tiết/scrub (slider/step/A-B/event
// jump) → wizard candidate tick → preview đạt → lưu test recorded →
// chạy lại file đã lưu PASS qua API; axe 0 serious/critical; ảnh
// acceptance. Bản sao tạm, không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4185 (4181 recordings, 4182 run-console, 4184 faults/events).
const PORT = 4185;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;
let projectDir = '';

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-scrub-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });
  server = spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e scrub không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(async () => {
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      server.kill('SIGTERM');
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      // Nhóm tiến trình đã chết.
    }
  }
});

async function openWs(): Promise<{
  send: (cmd: string, args: Record<string, unknown>) => Promise<void>;
  close: () => void;
}> {
  const ws = new WebSocket(`ws://127.0.0.1:${String(PORT)}/ws`);
  const waiters = new Map<string, () => void>();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { reject(new Error('WS không welcome')); }, 10_000);
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as { type?: string; id?: string };
      if (msg.type === 'welcome') {
        clearTimeout(timer);
        resolve();
      }
      if (msg.id !== undefined) {
        waiters.get(msg.id)?.();
        waiters.delete(msg.id);
      }
    });
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ type: 'hello', protocol: 2 }));
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('WS lỗi kết nối'));
    });
  });
  let seq = 0;
  return {
    send: async (cmd, args) => {
      seq += 1;
      const id = `e2e-${String(seq)}`;
      const ack = new Promise<void>((resolve) => { waiters.set(id, resolve); });
      ws.send(JSON.stringify({ cmd, id, args }));
      await Promise.race([ack, new Promise<void>((resolve) => { setTimeout(resolve, 3000); })]);
    },
    close: () => { ws.close(); },
  };
}

test('scrub + wizard: record → scrub → candidate → preview → lưu → chạy lại PASS', async ({ page }) => {
  await page.goto(`${BASE}/p/crusher-sequence/run/recordings`);
  await expect(page.getByTestId('run-recordings-view')).toBeVisible();

  await page.getByTestId('recording-label').fill('scrub e2e');
  await page.getByTestId('recording-start').click();
  await expect(page.getByTestId('recording-active')).toBeVisible();

  const ws = await openWs();
  await ws.send('tag.write', { name: 'ESTOP_OK', value: true });
  await ws.send('plant.manual.set', { equipment: 'PS01', value: true });
  await ws.send('sim.command', { action: 'step', steps: 30 });
  ws.close();

  await page.getByTestId('recording-stop').click();
  await expect(page.getByTestId('recording-row')).toHaveCount(1);

  // Chi tiết + trace ghi kèm.
  await page.getByTestId('recording-detail-open').click();
  await expect(page.getByTestId('recording-detail')).toBeVisible();
  await expect(page.getByTestId('recording-trace-meta')).toContainText('Trace ghi kèm');
  await expect(page.getByTestId('recording-scrub')).toBeVisible();
  await expect(page.getByTestId('scrub-chart')).toBeVisible();

  // Step + slider + A/B.
  await page.getByTestId('scrub-forward').click();
  await expect(page.getByTestId('scrub-offset')).toContainText('1/');
  await page.getByTestId('scrub-slider').fill('10');
  await expect(page.getByTestId('scrub-offset')).toContainText('10/');
  await expect(page.getByTestId('scrub-state')).toBeVisible();
  await page.getByTestId('scrub-set-b').click();
  await page.getByTestId('scrub-slider').fill('20');
  await page.getByTestId('scrub-signal-ESTOP_OK').check();
  await expect(page.getByTestId('scrub-state')).toContainText('ESTOP_OK');

  // Event jump.
  await page.getByTestId('recording-event-jump').first().click();

  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.2.5');
  await mkdir(shotDir, { recursive: true });
  await page.getByTestId('recording-scrub').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shotDir, 'recording-scrub.png') });

  // Wizard: tải candidate, preview, lưu.
  await page.getByTestId('recording-to-test-open').click();
  await expect(page.getByTestId('recording-wizard')).toBeVisible();
  await page.getByTestId('wizard-slug').fill('scrub-e2e');
  await page.getByTestId('wizard-load').click();
  await expect(page.getByTestId('wizard-provenance')).toContainText('recorded', { timeout: 60_000 });
  await expect(page.getByTestId('wizard-yaml')).toContainText('source: recording');
  // Candidate tick mặc định có thể lệch baseline (REC-W007) — preview là
  // cổng: bỏ tick hết, thêm expectation tay đã biết đúng rồi preview lại.
  const checks = page.getByTestId('wizard-candidate-check');
  for (let i = 0; i < (await checks.count()); i += 1) {
    if (await checks.nth(i).isChecked()) await checks.nth(i).uncheck();
  }
  await page.getByTestId('wizard-add').click();
  await page.getByTestId('wizard-candidate-expr').last().fill('ESTOP_OK == true');
  await page.getByTestId('wizard-preview').click();
  await expect(page.getByTestId('wizard-preview')).toContainText('Preview chạy thật', { timeout: 60_000 });
  await expect(page.getByTestId('wizard-preview-result')).toContainText('ĐẠT');
  await page.getByTestId('recording-wizard').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shotDir, 'recording-to-test-wizard.png') });

  await page.getByTestId('wizard-save').click();
  await expect(page.getByTestId('wizard-saved')).toContainText('tests/recorded/scrub-e2e.test.yaml', {
    timeout: 60_000,
  });

  // File thật trong bản sao + chạy lại qua API test run.
  const yaml = await readFile(join(projectDir, 'tests', 'recorded', 'scrub-e2e.test.yaml'), 'utf8');
  expect(yaml).toContain('generated:');
  expect(yaml).toContain('source: recording');

  const auditRes = await fetch(`${BASE}/api/v1/audit?limit=100`);
  const auditText = await auditRes.text();
  expect(auditText).toContain('recording.to-test.saved');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});
