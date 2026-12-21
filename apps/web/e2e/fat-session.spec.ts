// E2E P6.3.8: F2 chạy bước auto thật → manual pass → complete →
// ký engineer; đổi token witness → F3 xác nhận chứng kiến → ký
// witness → SIGNED → axe 0 serious/critical. Bản sao crusher tmp,
// procedure tổng hợp (X-009 chưa mẫu thật), ký lite không phải PKI.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4195 (4194 fat procedures).
const PORT = 4195;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let witnessToken = '';
let sessionId = '';

const SMOKE_PASS = `suite: smoke-manual
tests:
  - id: SMOKE-1
    title: "Smoke AF01 không tự chạy"
    tags: [smoke]
    requirement: []
    isolation: baseline
    setup:
      - set: { ESTOP_OK: true }
    steps:
      - expect:
        - never: $AF01.runFb == true
          for: 500
          message: "AF01 không tự khởi động"
`;

function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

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

async function pollJob(jobId: string): Promise<void> {
  const deadline = Date.now() + 120_000;
  for (;;) {
    const body = await api<{ job: { state: string } }>(`/api/v1/jobs/${jobId}/result`);
    if (body.job.state === 'done') return;
    if (['error', 'cancelled'].includes(body.job.state)) {
      throw new Error(`job ${jobId} ${body.job.state}`);
    }
    if (Date.now() > deadline) throw new Error(`job ${jobId} không xong`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-fat-session-'));
  const projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(projectDir, 'tests', 'manual'), { recursive: true });
  await mkdir(join(projectDir, 'verify'), { recursive: true });
  await writeFile(join(projectDir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_PASS, 'utf8');
  await writeFile(
    join(projectDir, 'verify', 'sets.yaml'),
    'schemaVersion: 1\nsets:\n  - id: smoke\n    tagsAny: [smoke]\n',
    'utf8',
  );
  await writeFile(
    join(projectDir, 'verify', 'verify.yaml'),
    'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: block\n    requiredSets: [smoke]\n',
    'utf8',
  );
  witnessToken = `vcs_witness_${randomBytes(32).toString('hex')}`;
  await writeFile(
    join(root, 'workspace.yaml'),
    `schemaVersion: 1\nprojects: {}\nauth:\n  tokens:\n    witness: "${hashToken(witnessToken)}"\n`,
    'utf8',
  );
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
    if (Date.now() > deadline) throw new Error('server e2e fat-session không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }

  // Dựng procedure + baseline + phiên running qua API thật.
  await api('/api/v1/fat/procedures', {
    procedure: {
      kind: 'fat', id: 'FAT-E2E-38', version: 1, title: 'FAT e2e P6.3.8',
      sections: [{
        id: '1', title: 'Phần cứng',
        steps: [
          { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', witnessRequired: true },
          { id: '1.3', kind: 'auto', title: 'Smoke AF01', test: 'SMOKE-1', evidenceRequired: true },
        ],
      }],
    },
    etag: null,
  });
  const session = await api<{ id: string }>('/api/v1/fat/sessions', {
    procedureId: 'FAT-E2E-38',
  });
  sessionId = session.id;
  const gate = await api<{ jobId: string }>('/api/v1/verify/gate/run', {});
  await pollJob(gate.jobId);
  const baseline = await api<{ id: string }>('/api/v1/baselines', { label: 'B-E2E-38' });
  await api(`/api/v1/fat/sessions/${sessionId}/ready`, { baselineId: baseline.id });
  await api(`/api/v1/fat/sessions/${sessionId}/running`, {});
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

test('F2 execute → complete → ký engineer; F3 witness xác nhận → ký witness → signed P6.3.8', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.8');
  await mkdir(shotDir, { recursive: true });

  // F2: chọn bước auto, Chạy thật, timeline + kết quả pass.
  await page.goto(`${BASE}/p/crusher-sequence/fat/sessions/${sessionId}`);
  await expect(page.getByTestId('fat-session-detail')).toContainText('running');
  await page.getByTestId('fat-step-1.3').click();
  await expect(page.getByTestId('fat-step-panel')).toContainText('SMOKE-1');
  await page.getByTestId('fat-execute-run').click();
  await expect(page.getByTestId('fat-session-notice')).toContainText('pass', {
    timeout: 120_000,
  });
  await expect(page.getByTestId('fat-timeline')).toBeVisible();
  await page.screenshot({ path: join(shotDir, '01-f2-execute.png'), fullPage: true });

  // Manual pass → complete qua checklist cổng.
  await page.getByTestId('fat-step-1.1').click();
  await page.getByTestId('fat-result-record').click();
  await expect(page.getByTestId('fat-session-notice')).toContainText('1.1: pass');
  await page.getByTestId('fat-session-complete').click();
  await expect(page.getByTestId('fat-session-detail')).toContainText('completed');
  await expect(page.getByTestId('fat-gate-complete')).toContainText('ĐẠT');

  // Ký engineer (witness chưa xác nhận → cổng sign chưa đạt, ký bị chặn
  // bởi server; xác nhận ở F3 trước rồi mới ký được cả hai).
  await expect(page.getByTestId('fat-gate-sign')).toContainText('CHƯA ĐẠT');

  // Đổi sang witness: F3 xác nhận chứng kiến.
  await page.evaluate((token) => {
    window.sessionStorage.setItem('vcs.roleToken', token);
    window.sessionStorage.setItem('vcs.actor', 'witness-e2e');
  }, witnessToken);
  await page.goto(`${BASE}/p/crusher-sequence/fat/witness/${sessionId}`);
  await expect(page.getByTestId('fat-witness')).toBeVisible();
  await expect(page.getByTestId('fat-witness-coverage-1.1')).toContainText('Chưa');
  await page.getByTestId('fat-witness-confirm-1.1').click();
  await expect(page.getByTestId('fat-witness-coverage-1.1')).toContainText('Đã chứng kiến');
  await page.screenshot({ path: join(shotDir, '02-f3-witness.png'), fullPage: true });

  // Axe F3.
  const axeF3 = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  expect(
    axeF3.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
  ).toEqual([]);

  // Witness ký lite ở F3.
  await expect(page.getByTestId('fat-gate-sign')).toContainText('ĐẠT');
  await page.getByTestId('fat-sign-name').fill('Lan Witness');
  await page.getByTestId('fat-sign-submit').click();
  await expect(page.getByTestId('fat-sign-notice')).toContainText('chờ');

  // Về engineer: ký đủ hai vai → SIGNED.
  await page.evaluate(() => {
    window.sessionStorage.removeItem('vcs.roleToken');
    window.sessionStorage.removeItem('vcs.actor');
  });
  await page.goto(`${BASE}/p/crusher-sequence/fat/sessions/${sessionId}`);
  await expect(page.getByTestId('fat-gate-sign')).toContainText('ĐẠT');
  await page.getByTestId('fat-sign-name').fill('Tiến Engineer');
  await page.getByTestId('fat-sign-submit').click();
  await expect(page.getByTestId('fat-signed')).toBeVisible();
  await expect(page.getByTestId('fat-session-detail')).toContainText('signed');
  await page.screenshot({ path: join(shotDir, '03-signed.png'), fullPage: true });

  // Axe F2.
  const axeF2 = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  expect(
    axeF2.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
  ).toEqual([]);
});
