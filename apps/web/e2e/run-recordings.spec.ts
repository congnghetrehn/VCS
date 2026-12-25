// E2E P6.2.1: record → thao tác (tag.write + manual.set + step qua WS
// thật) → stop → replay hash trùng trên crusher, axe 0 serious/critical,
// ảnh acceptance. Không sửa examples gốc (bản sao tạm).
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4181 (4180 design-review; cổng dùng chung gây flake).
const PORT = 4181;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-recordings-'));
  const projectDir = join(root, 'crusher-sequence');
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
    if (Date.now() > deadline) throw new Error('server e2e run-recordings không lên trong 90s');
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

/** WS test-owned: hello protocol 2, gửi lệnh và chờ ack theo id. */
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
      await Promise.race([
        ack,
        new Promise<void>((resolve) => { setTimeout(resolve, 3000); }),
      ]);
    },
    close: () => { ws.close(); },
  };
}

test('recordings crusher: record → thao tác → stop → replay hash trùng', async ({ page }) => {
  await page.goto(`${BASE}/p/crusher-sequence/run/recordings`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('run-recordings-view')).toBeVisible();
  await expect(page.getByTestId('recordings-empty')).toBeVisible();

  await page.getByTestId('recording-label').fill('ca e2e');
  await page.getByTestId('recording-start').click();
  await expect(page.getByTestId('recording-active')).toBeVisible();

  // Thao tác thật qua WS: ghi tag, manual PS01, chạy 20 bước, preset lỗi.
  const ws = await openWs();
  await ws.send('tag.write', { name: 'ESTOP_OK', value: true });
  await ws.send('plant.manual.set', { equipment: 'PS01', value: true });
  await ws.send('sim.command', { action: 'step', steps: 20 });
  await ws.send('plant.fault.preset', { equipment: 'CR01', preset: 'noRunFeedback' });
  await ws.send('sim.command', { action: 'step', steps: 10 });
  ws.close();

  await page.getByTestId('recording-stop').click();
  await expect(page.getByTestId('recording-row')).toHaveCount(1);
  await expect(page.getByTestId('recording-row')).toContainText('ca e2e');
  await expect(page.getByTestId('recording-replay-status')).toContainText('Chưa phát lại');

  await page.getByTestId('recording-replay').click();
  await expect(page.getByTestId('recording-replay-status')).toContainText('Hash trùng', {
    timeout: 30_000,
  });

  // History tag ESTOP_OK có điểm.
  await page.getByTestId('history-tag').fill('ESTOP_OK');
  await page.getByTestId('history-load').click();
  await expect(page.getByTestId('history-chart')).toBeVisible();

  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.2.1');
  await mkdir(shotDir, { recursive: true });
  await page.evaluate(() => { window.scrollTo(0, 0); });
  await page.screenshot({ path: join(shotDir, 'recordings-replay-matched.png') });

  const auditRes = await fetch(`${BASE}/api/v1/audit?limit=50`);
  expect(auditRes.ok).toBe(true);
  const auditText = await auditRes.text();
  expect(auditText).toContain('recording.started');
  expect(auditText).toContain('recording.stopped');
  expect(auditText).toContain('recording.replayed');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});
