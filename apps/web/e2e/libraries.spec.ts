// E2E P6.5.1: Library Manager trên bản sao tạm motor-interlock +
// libraries tạm (VCS_LIBRARIES_DIR): tab Có sẵn 7 built-in → chi tiết
// core-hmi checksum → bật/tắt/bật → cài zip plant-pack workspace →
// bật → nâng cấp preview diff/impact → áp 2.0.0 → tạo pack tải zip →
// axe 0 serious/critical → ảnh thật Help → trainee chỉ thấy pack đã
// bật, không form ghi. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4208 (4207 training-instructor).
const PORT = 4208;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let traineeToken = '';

function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

// Zip stored tối thiểu tất định cho fixture e2e (reader server kiểm
// central/local/CRC thật nên fixture phải đúng chuẩn).
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function storedZip(files: Array<{ path: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.path, 'utf8');
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, file.data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + file.data.length;
  }
  const centralSize = centrals.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

function plantPackZip(version: string, extra: Array<{ path: string; data: Buffer }> = []): Buffer {
  const files = [
    {
      path: 'pack.yaml',
      data: Buffer.from(
        [
          'id: plant-pack',
          `version: ${version}`,
          'title: { vi: "Pack nhà máy", en: "Plant pack" }',
          'provides:',
          '  scenarioTemplates: ["scenarios/*.yaml"]',
          'checksums: { algorithm: sha256, file: SHA256SUMS }',
          '',
        ].join('\n'),
      ),
    },
    { path: 'scenarios/plant.yaml', data: Buffer.from(`id: plant_motor_start\nversion: ${version}\n`) },
    ...extra,
  ];
  const sums = [...files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => `${createHash('sha256').update(f.data).digest('hex')}  ${f.path}`)
    .join('\n');
  return storedZip([...files, { path: 'SHA256SUMS', data: Buffer.from(`${sums}\n`) }]);
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-libraries-'));
  const projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(projectDir, 'scenarios'), { recursive: true });
  await writeFile(
    join(projectDir, 'scenarios', 'local.yaml'),
    'id: local_scenario\nuses: plant-pack\ntemplate: plant_motor_start\n',
    'utf8',
  );
  traineeToken = `vcs_trainee_${randomBytes(32).toString('hex')}`;
  await writeFile(
    join(root, 'workspace.yaml'),
    `schemaVersion: 1\nprojects: {}\nauth:\n  tokens:\n    trainee: "${hashToken(traineeToken)}"\n`,
    'utf8',
  );
  server = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    {
      cwd: process.cwd(),
      stdio: 'pipe',
      detached: true,
      env: { ...process.env, VCS_LIBRARIES_DIR: join(root, 'libraries') },
    },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e libraries không lên trong 90s');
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

async function expectAxeClean(page: Page): Promise<void> {
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious).toEqual([]);
}

test('Library Manager P6.5.1: built-in/bật/cài/nâng cấp/tạo/trainee', async ({ page }) => {
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await page.goto(`${BASE}/p/motor-interlock/libraries`);
  await expect(page.getByTestId('libraries-view')).toBeVisible();
  await page.getByTestId('libraries-tab-builtin').click();
  for (const id of [
    'core-equipment',
    'core-scenarios',
    'core-sequences',
    'core-hmi',
    'core-reports',
    'core-training',
    'process-kit',
  ]) {
    await expect(page.getByTestId(`pack-row-${id}-builtin`)).toBeVisible({ timeout: 10_000 });
  }
  await page.screenshot({ path: join(helpDir, 'libraries-light.png') });

  // Chi tiết core-hmi: file + checksum + hash manifest.
  await page.getByTestId('pack-detail-core-hmi').click();
  await expect(page.getByTestId('libraries-detail')).toContainText('symbols/motor.svg');
  await expect(page.getByTestId('libraries-detail')).toContainText('SHA-256 pack.yaml');

  // Bật → tắt → bật lại (trainee thấy ở cuối test).
  await page.getByTestId('pack-enable-core-hmi').click();
  await expect(page.getByTestId('libraries-notice')).toContainText('core-hmi', {
    timeout: 10_000,
  });
  await page.getByTestId('libraries-tab-installed').click();
  await expect(page.getByTestId('pack-row-core-hmi-builtin')).toContainText('đã bật');
  await page.getByTestId('pack-disable-core-hmi').click();
  await expect(page.getByTestId('pack-row-core-hmi-builtin')).toContainText('đã tắt', {
    timeout: 10_000,
  });
  await page.getByTestId('pack-enable-core-hmi').click();
  await expect(page.getByTestId('pack-row-core-hmi-builtin')).toContainText('đã bật', {
    timeout: 10_000,
  });

  // Cài zip plant-pack vào workspace + bật.
  await page.getByTestId('libraries-install-file').setInputFiles({
    name: 'plant-pack-1.0.0.zip',
    mimeType: 'application/zip',
    buffer: plantPackZip('1.0.0'),
  });
  await page.getByTestId('libraries-install-submit').click();
  await expect(page.getByTestId('pack-row-plant-pack-workspace')).toBeVisible({
    timeout: 10_000,
  });
  await page.getByTestId('pack-enable-plant-pack').click();
  await expect(page.getByTestId('pack-row-plant-pack-workspace')).toContainText('đã bật', {
    timeout: 10_000,
  });

  // Nâng cấp 2.0.0: preview diff + impact rồi áp.
  await page.getByTestId('pack-detail-plant-pack').click();
  await expect(page.getByTestId('libraries-detail')).toContainText('plant-pack@1.0.0');
  await page.getByTestId('libraries-upgrade-file').setInputFiles({
    name: 'plant-pack-2.0.0.zip',
    mimeType: 'application/zip',
    buffer: plantPackZip('2.0.0', [
      { path: 'scenarios/new.yaml', data: Buffer.from('id: plant_new\n') },
    ]),
  });
  await page.getByTestId('libraries-upgrade-preview').click();
  await expect(page.getByTestId('libraries-upgrade-diff')).toContainText('scenarios/new.yaml', {
    timeout: 10_000,
  });
  await expect(page.getByTestId('libraries-upgrade-diff')).toContainText('scenarios/local.yaml');
  await page.getByTestId('libraries-upgrade-diff').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(helpDir, 'libraries-detail-light.png') });
  await page.getByTestId('libraries-upgrade-apply').click();
  await expect(page.getByTestId('libraries-notice')).toContainText('plant-pack@2.0.0', {
    timeout: 10_000,
  });
  // Workspace giữ cả bản cũ 1.0.0 (dự án khác có thể đang ghim) + bản
  // hiệu lực 2.0.0 đã bật.
  await expect(
    page.getByTestId('pack-row-plant-pack-workspace').filter({ hasText: '2.0.0' }),
  ).toContainText('đã bật');
  await expect(page.getByTestId('pack-row-plant-pack-workspace')).toHaveCount(2);

  // Tạo pack từ dự án + tải zip.
  await page.getByTestId('libraries-create-id').fill('from-project');
  await page.getByTestId('libraries-create-title-vi').fill('Từ dự án');
  await page.getByTestId('libraries-create-title-en').fill('From project');
  await page.getByTestId('libraries-create-load').click();
  await page.getByTestId('libraries-create-file-scenarios/local.yaml').check({
    timeout: 10_000,
  });
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('libraries-create-submit').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('from-project-1.0.0.zip');
  await expect(page.getByTestId('libraries-notice')).toContainText('from-project-1.0.0.zip');

  await expectAxeClean(page);

  // Trainee: chỉ pack đã bật (core-hmi + plant-pack), không form ghi,
  // tab built-in không lộ pack chưa bật.
  await page.evaluate((token) => {
    window.sessionStorage.setItem('vcs.roleToken', token);
    window.sessionStorage.setItem('vcs.actor', 'hv1');
  }, traineeToken);
  await page.goto(`${BASE}/p/motor-interlock/libraries`);
  await expect(page.getByTestId('libraries-view')).toBeVisible();
  await expect(page.getByTestId('pack-row-core-hmi-builtin')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('pack-row-plant-pack-workspace')).toBeVisible();
  await expect(page.getByTestId('libraries-install-submit')).toHaveCount(0);
  await expect(page.getByTestId('pack-enable-core-hmi')).toHaveCount(0);
  await page.getByTestId('libraries-tab-builtin').click();
  await expect(page.getByTestId('pack-row-core-reports-builtin')).toHaveCount(0);
  await expectAxeClean(page);
});
