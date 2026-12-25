// E2E GP8 P6.3.11: equivalence V9 (crusher thật) → recording →
// định nghĩa qua UI form → chạy identical 100% → sửa logic
// fixture trên đĩa → value-diff đúng tag + biểu đồ đồng bộ →
// chấp nhận khác biệt có lý do → báo cáo HTML + gói ZIP verify
// đạt qua API → axe 0 serious/critical.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4198 (4197 loopcheck).
const PORT = 4198;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let projectDir = '';

async function api<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json()) as T;
  if (!res.ok) throw new Error(`${path} ${String(res.status)}: ${JSON.stringify(json)}`);
  return json;
}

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
      const done = new Promise<void>((resolve) => { waiters.set(id, resolve); });
      ws.send(JSON.stringify({ type: 'command', id, cmd, args }));
      await done;
    },
    close: () => { ws.close(); },
  };
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-equivalence-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  const server = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
  servers.push(server);
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e equivalence không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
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

test('GP8 equivalence V9: recording → identical 100% → sửa logic value-diff → chấp nhận → báo cáo + gói verify', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.11');
  await mkdir(shotDir, { recursive: true });

  // Recording thật qua UI + WS thao tác.
  await page.goto(`${BASE}/p/crusher-sequence/run/recordings`);
  await expect(page.getByTestId('run-recordings-view')).toBeVisible();
  await page.getByTestId('recording-label').fill('gp8 equivalence');
  await page.getByTestId('recording-start').click();
  await expect(page.getByTestId('recording-active')).toBeVisible();
  const ws = await openWs();
  await ws.send('tag.write', { name: 'ESTOP_OK', value: true });
  await ws.send('tag.write', { name: 'STOP_FN01', value: true });
  await ws.send('tag.write', { name: 'START_FN01', value: true });
  await ws.send('sim.command', { action: 'step', steps: 30 });
  ws.close();
  await page.getByTestId('recording-stop').click();
  await expect(page.getByTestId('recording-row')).toHaveCount(1);
  const recordings = await api<{ items: Array<{ id: string }> }>(
    '/api/v1/run/recordings?limit=10',
  );
  const recordingId = recordings.items[0]?.id as string;
  expect(recordingId).toBeTruthy();

  // Tạo định nghĩa qua form V9, validate + lưu.
  await page.goto(`${BASE}/p/crusher-sequence/verify/equivalence`);
  await expect(page.getByTestId('eq-view')).toBeVisible();
  await page.getByTestId('eq-form-id').fill('EQ-GP8');
  await page.getByTestId('eq-form-recording').selectOption(recordingId);
  await page.getByTestId('eq-form-tags').fill('FN01_RUN_CMD, FAULT_FN01');
  await page.getByTestId('eq-form-minscore').fill('50');
  await page.getByTestId('eq-validate').click();
  await expect(page.getByTestId('eq-validated')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('eq-save').click();
  await expect(page.getByTestId('eq-definition-select')).toHaveValue('EQ-GP8', {
    timeout: 30_000,
  });

  // Chạy lần 1: logic hiện tại identical 100%.
  await page.getByTestId('eq-run').click();
  await expect(page.getByTestId('eq-score')).toContainText('100', { timeout: 120_000 });
  await expect(page.getByTestId('eq-tag-FN01_RUN_CMD')).toContainText(/identical|Giống/i);
  await page.screenshot({ path: join(shotDir, '01-identical.png'), fullPage: true });

  // Sửa logic fixture trên đĩa (equivalence đọc đĩa tươi mỗi run).
  const ob1 = join(projectDir, 'plc', 'OB1.scl');
  const source = await readFile(ob1, 'utf8');
  await writeFile(
    ob1,
    source.replace('#mFn01 := "ESTOP_OK";', '#mFn01 := NOT "ESTOP_OK";'),
    'utf8',
  );
  await page.getByTestId('eq-run').click();
  await expect(page.getByTestId('eq-tag-FN01_RUN_CMD')).toContainText(/value-diff|Khác/i, {
    timeout: 120_000,
  });
  await page.getByTestId('eq-tag-FN01_RUN_CMD').click();
  await expect(page.getByTestId('eq-chart')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: join(shotDir, '02-value-diff.png'), fullPage: true });

  // Chấp nhận khác biệt có lý do → effective pass (minScore 50).
  await page
    .getByTestId('eq-accept-reason-FN01_RUN_CMD')
    .fill('Logic mới đảo ESTOP có chủ đích GP8');
  await page.getByTestId('eq-accept-FN01_RUN_CMD').click();
  await expect(page.getByTestId('eq-accepted-list')).toContainText('FN01_RUN_CMD', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('eq-result')).toContainText(/pass|Đạt/i, { timeout: 30_000 });
  await page.screenshot({ path: join(shotDir, '03-accepted.png'), fullPage: true });

  // Báo cáo HTML tải thật + gói ZIP verify đạt qua API.
  const [reportDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    page.getByTestId('eq-report-html').click(),
  ]);
  const reportPath = await reportDownload.path();
  expect(reportPath).toBeTruthy();
  const reportHtml = await readFile(reportPath, 'utf8');
  expect(reportHtml).toContain('FN01_RUN_CMD');

  const [packageDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    page.getByTestId('eq-package').click(),
  ]);
  const packagePath = await packageDownload.path();
  expect(packagePath).toBeTruthy();
  const zipBytes = await readFile(packagePath);
  const verifyRes = await fetch(`${BASE}/api/v1/packages/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: 'equivalence.zip',
      contentBase64: zipBytes.toString('base64'),
    }),
  });
  const verified = (await verifyRes.json()) as { ok: boolean; exitCode: number };
  expect(verifyRes.ok).toBe(true);
  expect(verified.ok).toBe(true);
  expect(verified.exitCode).toBe(0);

  const axe = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  expect(
    axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
  ).toEqual([]);
});
