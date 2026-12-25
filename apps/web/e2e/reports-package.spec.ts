// E2E P6.3.9: phiên FAT signed (crusher thật, fixture tổng hợp
// X-009) → F6 xem trước sandbox → tải HTML/XLSX → đóng gói ZIP →
// verify đạt → sửa 1 byte report.html trong zip → verify báo đúng
// tệp → axe 0 serious/critical.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import * as yauzl from 'yauzl';
import * as yazl from 'yazl';

// Cổng riêng 4196 (4195 fat session).
const PORT = 4196;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let witnessToken = '';
let sessionId = '';
let workDir = '';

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

async function api<T>(
  path: string,
  body?: Record<string, unknown>,
  token?: string,
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
    },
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
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-reports-'));
  workDir = root;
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
    if (Date.now() > deadline) throw new Error('server e2e reports không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }

  // Phiên signed qua API thật: procedure → gate → baseline → chạy →
  // manual witness + measure → witness xác nhận → complete → ký 2 vai.
  await api('/api/v1/fat/procedures', {
    procedure: {
      kind: 'fat', id: 'FAT-E2E-39', version: 1, title: 'FAT e2e P6.3.9',
      sections: [{
        id: '1', title: 'Phần cứng',
        steps: [
          { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', witnessRequired: true },
          { id: '1.2', kind: 'measure', title: 'Điện áp nguồn', quantity: 'voltage', unit: 'V', min: 22.8, max: 25.2 },
        ],
      }],
    },
    etag: null,
  });
  const session = await api<{ id: string }>('/api/v1/fat/sessions', {
    procedureId: 'FAT-E2E-39',
  });
  sessionId = session.id;
  const gate = await api<{ jobId: string }>('/api/v1/verify/gate/run', {});
  await pollJob(gate.jobId);
  const baseline = await api<{ id: string }>('/api/v1/baselines', { label: 'B-E2E-39' });
  await api(`/api/v1/fat/sessions/${sessionId}/ready`, { baselineId: baseline.id });
  await api(`/api/v1/fat/sessions/${sessionId}/running`, {});
  await api(`/api/v1/fat/sessions/${sessionId}/results`, { stepId: '1.1', status: 'pass' });
  await api(`/api/v1/fat/sessions/${sessionId}/results`, {
    stepId: '1.2', value: 24.1, unit: 'V',
  });
  await api(
    `/api/v1/fat/sessions/${sessionId}/witness`,
    { stepId: '1.1' },
    witnessToken,
  );
  await api(`/api/v1/fat/sessions/${sessionId}/complete`, {});
  await api(`/api/v1/fat/sessions/${sessionId}/sign`, { name: 'Tiến Engineer' });
  const signed = await api<{ signed: boolean }>(
    `/api/v1/fat/sessions/${sessionId}/sign`,
    { name: 'Lan Witness' },
    witnessToken,
  );
  expect(signed.signed).toBe(true);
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

async function tamperReportHtml(zipPath: string, outPath: string): Promise<void> {
  const bytes = await readFile(zipPath);
  const entries = await new Promise<Map<string, Buffer>>((resolvePromise, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (err, zf) => {
      if (err) { reject(err); return; }
      const out = new Map<string, Buffer>();
      zf.on('entry', (entry: yauzl.Entry) => {
        zf.openReadStream(entry, (e2, stream) => {
          if (e2) { reject(e2); return; }
          const chunks: Buffer[] = [];
          stream.on('data', (c: Buffer) => { chunks.push(c); });
          stream.on('end', () => {
            out.set(entry.fileName, Buffer.concat(chunks));
            zf.readEntry();
          });
        });
      });
      zf.on('end', () => { resolvePromise(out); });
      zf.readEntry();
    });
  });
  const report = Buffer.from(entries.get('report.html') as Buffer);
  report[20] = (report[20] as number) ^ 0xff;
  entries.set('report.html', report);
  const zip = new yazl.ZipFile();
  for (const path of [...entries.keys()].sort()) {
    zip.addBuffer(entries.get(path) as Buffer, path, {
      compress: true,
      compressionLevel: 9,
    });
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
  await writeFile(outPath, Buffer.concat(chunks));
}

test('F6 xem trước → tải HTML/XLSX → đóng gói → verify đạt/lệch 1 byte P6.3.9', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.9');
  await mkdir(shotDir, { recursive: true });

  await page.goto(`${BASE}/p/crusher-sequence/reports`);
  await expect(page.getByTestId('reports-kind')).toBeVisible();
  await expect(page.getByTestId('reports-pdf-status')).toContainText('PDF');
  await page.getByTestId('reports-source').selectOption(sessionId);

  // Xem trước sandbox: nội dung FAT signed hiện trong iframe.
  await page.getByTestId('reports-preview-btn').click();
  const frame = page.frameLocator('[data-testid="reports-preview-frame"]');
  await expect(frame.locator('body')).toContainText('Kiểm tra CPU', { timeout: 30_000 });
  await expect(frame.locator('body')).toContainText('24.1');
  await expect(frame.locator('body')).toContainText('không phải chữ ký PKI pháp lý');
  await page.screenshot({ path: join(shotDir, '01-f6-preview.png'), fullPage: true });

  // Tải HTML.
  const htmlDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('reports-build-btn').click();
  const htmlDownload = await htmlDownloadPromise;
  expect(htmlDownload.suggestedFilename()).toContain('.html');
  const htmlPath = join(workDir, 'report.html');
  await htmlDownload.saveAs(htmlPath);
  expect(await readFile(htmlPath, 'utf8')).toContain('Kiểm tra CPU');

  // Tải XLSX.
  await page.getByTestId('reports-format').selectOption('xlsx');
  const xlsxDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('reports-build-btn').click();
  const xlsxDownload = await xlsxDownloadPromise;
  expect(xlsxDownload.suggestedFilename()).toContain('.xlsx');
  const xlsxPath = join(workDir, 'report.xlsx');
  await xlsxDownload.saveAs(xlsxPath);
  expect((await readFile(xlsxPath)).subarray(0, 2).toString('latin1')).toBe('PK');

  // Đóng gói bản chính (signed, không DRAFT) + tải ZIP.
  await expect(page.getByTestId('reports-package-draft')).not.toBeChecked();
  const pkgDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('reports-package-btn').click();
  const pkgDownload = await pkgDownloadPromise;
  expect(pkgDownload.suggestedFilename()).toContain(sessionId);
  expect(pkgDownload.suggestedFilename()).not.toContain('DRAFT');
  const pkgPath = join(workDir, 'package.zip');
  await pkgDownload.saveAs(pkgPath);
  await expect(page.getByTestId('reports-history')).toContainText('fat.package.built');
  await page.screenshot({ path: join(shotDir, '02-f6-package.png'), fullPage: true });

  // Verify đạt.
  await page.getByTestId('reports-verify-file').setInputFiles(pkgPath);
  await expect(page.getByTestId('reports-verify-result')).toContainText('ĐẠT', {
    timeout: 30_000,
  });

  // Sửa 1 byte report.html → verify báo đúng tệp.
  const tamperedPath = join(workDir, 'package-tampered.zip');
  await tamperReportHtml(pkgPath, tamperedPath);
  await page.getByTestId('reports-verify-file').setInputFiles(tamperedPath);
  await expect(page.getByTestId('reports-verify-result')).toContainText('LỆCH', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('reports-verify-result')).toContainText('report.html');
  await page.screenshot({ path: join(shotDir, '03-f6-verify.png'), fullPage: true });

  const axe = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  expect(
    axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
  ).toEqual([]);
});
