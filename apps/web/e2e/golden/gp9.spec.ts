// GP9 — Thư viện (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2): cài
// pack mẫu plant-pack 1.0.0 (zip fixture đúng chuẩn checksum) qua UI
// → bật áp vào dự án (scenarios/local.yaml dùng template của pack) →
// chi tiết checksum → nâng cấp 2.0.0: preview diff + phân tích tác
// động tới scenarios/local.yaml trước khi áp → áp, bản 2.0.0 đã bật,
// bản cũ còn giữ. Helper zip stored chép từ libraries P6.5.1 (reader
// server kiểm CRC/central thật). Ảnh gp9-*.png.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { axeClean, shot, startGoldenServer, type GoldenServer } from './helpers.js';

const PORT = 4219;
let srv: GoldenServer;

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
  test.setTimeout(180_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'motor-interlock',
    env: (root) => ({ VCS_LIBRARIES_DIR: join(root, 'libraries') }),
    mutate: async (projectDir) => {
      await mkdir(join(projectDir, 'scenarios'), { recursive: true });
      await writeFile(
        join(projectDir, 'scenarios', 'local.yaml'),
        'id: local_scenario\nuses: plant-pack\ntemplate: plant_motor_start\n',
        'utf8',
      );
    },
  });
});

test.afterAll(async () => {
  await srv.stop();
});

test('GP9: cài pack mẫu → bật áp template → nâng cấp preview tác động → áp 2.0.0', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const P = `${srv.base}/p/motor-interlock`;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${P}/libraries`);
  await expect(page.getByTestId('libraries-view')).toBeVisible({ timeout: 30_000 });

  // Cài pack mẫu 1.0.0 từ zip qua UI.
  await page.getByTestId('libraries-install-file').setInputFiles({
    name: 'plant-pack-1.0.0.zip',
    mimeType: 'application/zip',
    buffer: plantPackZip('1.0.0'),
  });
  await page.getByTestId('libraries-install-submit').click();
  await expect(page.getByTestId('pack-row-plant-pack-workspace')).toBeVisible({
    timeout: 30_000,
  });

  // Bật pack = áp template vào dự án (local.yaml uses plant-pack).
  await page.getByTestId('pack-enable-plant-pack').click();
  await expect(page.getByTestId('pack-row-plant-pack-workspace')).toContainText('đã bật', {
    timeout: 30_000,
  });
  await page.getByTestId('pack-detail-plant-pack').click();
  await expect(page.getByTestId('libraries-detail')).toContainText('plant-pack@1.0.0');
  await shot(page, 'gp9-01-pack-installed.png');

  // Nâng cấp 2.0.0: preview diff + tác động trước khi áp.
  await page.getByTestId('libraries-upgrade-file').setInputFiles({
    name: 'plant-pack-2.0.0.zip',
    mimeType: 'application/zip',
    buffer: plantPackZip('2.0.0', [
      { path: 'scenarios/new.yaml', data: Buffer.from('id: plant_new\n') },
    ]),
  });
  await page.getByTestId('libraries-upgrade-preview').click();
  await expect(page.getByTestId('libraries-upgrade-diff')).toContainText('scenarios/new.yaml', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('libraries-upgrade-diff')).toContainText('scenarios/local.yaml');
  await page.getByTestId('libraries-upgrade-diff').scrollIntoViewIfNeeded();
  await shot(page, 'gp9-02-upgrade-impact.png');
  await page.getByTestId('libraries-upgrade-apply').click();
  await expect(page.getByTestId('libraries-notice')).toContainText('plant-pack@2.0.0', {
    timeout: 30_000,
  });
  await expect(
    page.getByTestId('pack-row-plant-pack-workspace').filter({ hasText: '2.0.0' }),
  ).toContainText('đã bật');
  await expect(page.getByTestId('pack-row-plant-pack-workspace')).toHaveCount(2);
  await shot(page, 'gp9-03-upgraded.png');
  await axeClean(page, 'GP9 libraries');
});
