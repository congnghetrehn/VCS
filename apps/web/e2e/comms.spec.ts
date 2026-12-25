// E2E Communications (§13.3 #1, P4.6).
// Spawn server riêng trên project tạm (bản sao hello-tags + comms.yaml:
// 1 OPC UA server 4841 + 1 Modbus server 1503, security None) ở cổng 4171.
// Luồng: mở trang Communications → 2 gateway running + endpoint đúng →
// tab Mapping có hàng BTN_START → Export CSV đúng nội dung → bật verbose,
// stop/start gateway, log ghi lại.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const PORT = 4171;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const MODBUS_PORT = 1503;
const OPCUA_PORT = 4841;

let server: ChildProcess | undefined;
let tmpDir: string | undefined;

async function waitForHealth(timeoutMs = 30_000): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) return;
    } catch {
      // Chưa lên — thử lại.
    }
    if (Date.now() - start > timeoutMs) throw new Error('server comms không lên');
    await new Promise((r) => setTimeout(r, 200));
  }
}

test.beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), 'p46-e2e-'));
  await cp('examples/hello-tags', tmpDir, { recursive: true });
  await mkdir(join(tmpDir, 'comms'), { recursive: true });
  await writeFile(
    join(tmpDir, 'comms', 'comms.yaml'),
    [
      'modbusServers:',
      '  - id: mb1',
      '    controller: PLC1',
      `    port: ${String(MODBUS_PORT)}`,
      'opcuaServers:',
      '  - id: ua1',
      '    controller: PLC1',
      `    port: ${String(OPCUA_PORT)}`,
      '    security:',
      '      modes: [None]',
      '      policies: [None]',
      '',
    ].join('\n'),
    'utf8',
  );
  server = spawn('pnpm', ['vcs', 'serve', tmpDir, '--port', String(PORT)], {
    cwd: process.cwd(),
    stdio: 'ignore',
    detached: true,
  });
  await waitForHealth();
});

test.afterAll(async () => {
  if (server !== undefined && server.pid !== undefined) {
    // Kill cả cây process (như E6 — kill pnpm không đủ).
    process.kill(-server.pid, 'SIGTERM');
    server = undefined;
  }
  if (tmpDir !== undefined) {
    await rm(tmpDir, { recursive: true, force: true });
    tmpDir = undefined;
  }
});

test('E2E comms: gateway running + endpoint, mapping, export CSV, verbose + stop/start', async ({
  page,
}) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');

  // Đồng bộ theo response mapping của đúng mb1: gateway mặc định được
  // chọn là phần tử đầu danh sách, không nên để test phụ thuộc thứ tự
  // API/mặc định chọn khi assert hàng mapping + export của mb1
  // (flake CI PR #203 attempt 2: row BTN_START chưa hiện sau 10s).
  const mappingMb1 = page.waitForResponse(
    (resp) => resp.url().includes('/api/v1/comms/mapping/mb1') && resp.ok(),
    { timeout: 20_000 },
  );
  await page.getByTestId('nav-comms').click();
  await expect(page.getByTestId('comms-gateway-mb1')).toBeVisible();
  await expect(page.getByTestId('comms-gateway-ua1')).toBeVisible();
  await expect(page.getByTestId('comms-gateway-mb1')).toContainText(
    `tcp://127.0.0.1:${String(MODBUS_PORT)}`,
  );
  await expect(page.getByTestId('comms-gateway-ua1')).toContainText(
    `opc.tcp://127.0.0.1:${String(OPCUA_PORT)}`,
  );
  // ● = running (chờ OPC UA xong khởi động + chứng chỉ).
  await expect(page.getByTestId('comms-state-mb1')).toContainText('●');
  await expect(page.getByTestId('comms-state-ua1')).toContainText('●');

  // Chọn tường minh mb1 rồi chờ mapping của nó về mới assert hàng.
  await page.getByTestId('comms-state-mb1').click();
  await mappingMb1;
  // Tab Mapping (mặc định): hàng BTN_START hiện, đếm đúng.
  await expect(page.getByTestId('comms-mapping-row-BTN_START')).toBeVisible();
  await expect(page.getByTestId('comms-mapping-count')).toContainText('/');

  // Export CSV: tải về đúng tên file + nội dung.
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('comms-export-csv').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('modbus-mb1.generated.csv');
  const csvPath = await download.path();
  expect(csvPath).not.toBeNull();
  const csv = await readFile(csvPath, 'utf8');
  expect(csv.split('\n')[0]).toContain('table,address0');
  expect(csv).toContain('BTN_START');

  // Tab Log: bật verbose mb1, stop gateway → log ghi 'đã dừng', start lại.
  await page.getByTestId('comms-tab-log').click();
  await page.getByTestId('comms-verbose-mb1').check();
  await expect(page.getByTestId('comms-verbose-mb1')).toBeChecked();
  await page.getByTestId('comms-toggle-mb1').click();
  await expect(page.getByTestId('comms-toggle-mb1')).toHaveText('Chạy');
  await expect(page.getByTestId('comms-log')).toContainText('đã dừng');
  await page.getByTestId('comms-toggle-mb1').click();
  await expect(page.getByTestId('comms-toggle-mb1')).toHaveText('Dừng');
  await expect(page.getByTestId('comms-state-mb1')).toContainText('●');

  // Tab Security: OPC UA có applicationUri; chính sách chỉ xem.
  await page.getByTestId('comms-tab-security').click();
  await expect(page.getByTestId('comms-gateway-ua1')).toBeVisible();
});
