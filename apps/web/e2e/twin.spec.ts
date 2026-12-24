// E2E P6.6.1+P6.6.2: 3D twin read-only + mapping editor + scene
// nhiều model + behaviors trên bản sao tạm motor-interlock (fixture
// twin/ synthetic 2 instance x 96 tam giác đi kèm example; bản sao
// tạm thêm tag số OPEN_PCT/LEVEL + behavior valve/tank vì example
// chỉ có tag Bool — repo example không đổi tag/baseline): canvas
// WebGL render thật (headless swiftshader — không phải FPS GPU
// thật), mapping gợi ý không tự gán/validate/lưu etag/conflict 409,
// behavior quay đổi theo simTime + van/tank/alarm panel, click node
// danh sách -> thông tin -> faceplate hiện có, fallback list
// ?twinFallback=1 vẫn mapping/behaviors, trainee API không nhận
// node internal/yaml/catalog và PUT bị 403, route ghi bịa 404, axe
// 0 serious/critical, ảnh thật Help twin-light.png.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4210 (4209 process).
const PORT = 4210;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let traineeToken = '';

function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-twin-'));
  const projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  // Bản sao tạm e2e: tag số + valve/tank (example repo chỉ tag Bool,
  // không sửa example/baseline hash). Giá trị mặc định 0 -> van 0°,
  // tank scaleY 0.100 theo công thức tính tay.
  await appendFile(
    join(projectDir, 'tags', 'tags.yaml'),
    [
      '  - name: OPEN_PCT',
      '    type: Real',
      '    area: M',
      '    address: "%MD64"',
      '    controller: PLC1',
      '  - name: LEVEL',
      '    type: Real',
      '    area: M',
      '    address: "%MD68"',
      '    controller: PLC1',
      '',
    ].join('\n'),
    'utf8',
  );
  const twinYamlPath = join(projectDir, 'twin', 'twin.yaml');
  const twinYaml = await readFile(twinYamlPath, 'utf8');
  await writeFile(
    twinYamlPath,
    twinYaml +
      [
        '  - id: valve_m02',
        '    kind: valve',
        '    node: M02',
        '    axis: z',
        '    tag: OPEN_PCT',
        '    inputMin: 0',
        '    inputMax: 100',
        '    minDeg: 0',
        '    maxDeg: 90',
        '  - id: tank_m02',
        '    kind: tankLevel',
        '    node: M02',
        '    tag: LEVEL',
        '    inputMin: 0',
        '    inputMax: 10',
        '    minScaleY: 0.1',
        '    maxScaleY: 1',
        '',
      ].join('\n'),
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
    if (Date.now() > deadline) throw new Error('server e2e twin không lên trong 90s');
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

test('Twin P6.6.2: scene 2 model/mapping lưu etag/behaviors/canvas/faceplate/fallback/trainee lọc', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await page.goto(`${BASE}/p/motor-interlock/twin/viewer`);
  await expect(page.getByTestId('twin-view')).toBeVisible();
  await expect(page.getByTestId('twin-readonly-banner')).toContainText('TWN-W001');
  await expect(page.getByTestId('twin-readonly-banner')).toContainText('synthetic');
  await expect(page.getByTestId('twin-stats')).toContainText('192');
  await expect(page.getByTestId('twin-stats')).toContainText('lineA');
  await expect(page.getByTestId('twin-stats')).toContainText('lineB');
  // Engineer thấy node internal demo; danh sách đủ node binding.
  await expect(page.getByTestId('twin-node-M01')).toBeVisible();
  await expect(page.getByTestId('twin-node-INTERNAL_DEMO')).toBeVisible();
  await expect(page.getByTestId('twin-node-M02')).toBeVisible();
  await expect(page.getByTestId('twin-behavior-spin_shaft')).toBeVisible();
  await expect(page.getByTestId('twin-behavior-blink_fault')).toBeVisible();
  await expect(page.getByTestId('twin-behavior-valve_m02')).toBeVisible();
  await expect(page.getByTestId('twin-behavior-tank_m02')).toBeVisible();
  await expect(page.getByTestId('twin-node-list')).toContainText('RUN_FB');

  // Canvas WebGL thật: phần tử canvas + FPS đo hiện sau ~1s +
  // ảnh chụp phần tử không trống (model render, swiftshader).
  const canvas = page.getByTestId('twin-canvas');
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('twin-stats')).toContainText('FPS', {
    timeout: 20_000,
  });
  await page.waitForTimeout(500);
  const canvasShot = await canvas.screenshot();
  expect(canvasShot.length).toBeGreaterThan(8_000);
  await page.evaluate(() => {
    const wrap = document.querySelector('[data-testid="twin-canvas-wrap"]');
    wrap?.scrollIntoView({ block: 'start' });
    // Lùi lên để khung ảnh gồm cả banner/stats phía trên canvas.
    let el: Element | null = wrap;
    while (el !== null) {
      if (el.scrollHeight > el.clientHeight) {
        el.scrollTop = Math.max(0, el.scrollTop - 110);
        break;
      }
      el = el.parentElement;
    }
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(helpDir, 'twin-light.png') });

  // Behaviors: chạy sim ngắn -> góc quay đổi theo simTime; van/tank
  // tại giá trị tag mặc định 0 -> 0.0°/scaleY 0.100 (tính tay).
  await page.getByTestId('btn-run').click();
  await expect
    .poll(async () => page.getByTestId('twin-behavior-spin_shaft').textContent(), {
      timeout: 15_000,
    })
    .not.toContain('0.0°');
  await page.getByTestId('btn-pause').click();
  await expect(page.getByTestId('twin-behavior-valve_m02')).toContainText('0.0°');
  await expect(page.getByTestId('twin-behavior-tank_m02')).toContainText('scaleY 0.100');
  await expect(page.getByTestId('twin-behavior-blink_fault')).toContainText('alarmBlink');

  // Mapping editor: gợi ý chỉ điền nháp (chưa lưu), tìm/chọn tag số,
  // preview, validate, chưa confirm thì Save disabled, confirm+save
  // thành công; etag cũ dùng lại qua API -> 409 không ghi đè.
  const dtoBefore = (await (
    await fetch(`${BASE}/api/v1/twin`)
  ).json()) as { etag: string };
  await page.getByTestId('twin-node-M01').click();
  await expect(page.getByTestId('twin-mapping')).toBeVisible();
  await page.getByTestId('twin-suggestion-equipment-M01').click();
  await expect(page.getByTestId('twin-mapping-notice')).toContainText('chưa lưu');
  await page.getByTestId('twin-node-M02').click();
  await expect(page.getByTestId('twin-mapping')).toContainText('lineB');
  await page.getByTestId('twin-mapping-search').fill('OPEN');
  await page.getByTestId('twin-mapping-tag').selectOption('OPEN_PCT');
  await expect(page.getByTestId('twin-mapping-preview')).toContainText('OPEN_PCT');
  await page.getByTestId('twin-mapping-validate').click();
  await expect(page.getByTestId('twin-mapping-notice')).toContainText('hợp lệ');
  await expect(page.getByTestId('twin-mapping-save')).toBeDisabled();
  await page.getByTestId('twin-mapping-confirm').check();
  await page.getByTestId('twin-mapping-save').click();
  await expect(page.getByTestId('twin-mapping-notice')).toContainText('Đã lưu mapping');
  // Notice phải sống qua DTO reload sau lưu (gate P6.6.2: effect
  // theo object identity từng xóa notice ngay) — chờ effect chạy
  // xong rồi khẳng định lại, không chỉ bắt khoảnh khắc đầu.
  await page.waitForTimeout(300);
  await expect(page.getByTestId('twin-mapping-notice')).toContainText('Đã lưu mapping');
  await expect(page.getByTestId('twin-node-list')).toContainText('OPEN_PCT');
  await expect(page.getByTestId('twin-detail')).toContainText('OPEN_PCT');
  const conflict = await fetch(`${BASE}/api/v1/twin/mapping`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      etag: dtoBefore.etag,
      nodeId: 'M02',
      assignment: { tag: 'LEVEL' },
      confirmed: true,
    }),
  });
  expect(conflict.status).toBe(409);

  // Click node danh sách -> thông tin; M01 -> faceplate hiện có.
  await page.getByTestId('twin-node-FAULT_LAMP_NODE').click();
  await expect(page.getByTestId('twin-detail')).toContainText('FAULT_LAMP');
  await page.getByTestId('twin-node-M01').click();
  await expect(page.getByTestId('twin-detail')).toContainText('RUN_FB');
  await page.getByTestId('twin-open-faceplate').click();
  await expect(page.getByTestId('faceplate-popup')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId('faceplate-title')).toContainText('M01');
  await page.getByTestId('faceplate-close').click();
  await expect(page.getByTestId('faceplate-popup')).toBeHidden();

  await expectAxeClean(page);

  // Fallback list ép qua query: không canvas, danh sách vẫn click được.
  await page.goto(`${BASE}/p/motor-interlock/twin/viewer?twinFallback=1`);
  await expect(page.getByTestId('twin-fallback')).toContainText('TWN-W003');
  await expect(page.getByTestId('twin-canvas')).toHaveCount(0);
  await page.getByTestId('twin-node-M01_SHAFT').click();
  await expect(page.getByTestId('twin-detail')).toContainText('RUN_CMD');
  await expect(page.getByTestId('twin-mapping')).toBeVisible();
  await expect(page.getByTestId('twin-behaviors')).toBeVisible();
  await expectAxeClean(page);

  // Trainee: DTO không node internal/ghi chú/yaml; PUT/validate 403;
  // route ghi tag/lệnh bịa 404 (twin không đường ghi).
  const traineeDtoRes = await fetch(`${BASE}/api/v1/twin`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(traineeDtoRes.status).toBe(200);
  const traineeDto = (await traineeDtoRes.json()) as {
    nodes: Array<{ id: string; internalNote?: string }>;
    yaml?: string;
    readOnly: boolean;
  };
  expect(traineeDto.readOnly).toBe(true);
  expect(traineeDto.nodes.map((n) => n.id)).not.toContain('INTERNAL_DEMO');
  expect(JSON.stringify(traineeDto)).not.toContain('internalNote');
  expect(traineeDto.yaml).toBeUndefined();

  const traineeCatalog = await fetch(`${BASE}/api/v1/twin/mapping-catalog`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(traineeCatalog.status).toBe(403);
  const lineBModel = await fetch(`${BASE}/api/v1/twin/model?instance=lineB`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(lineBModel.status).toBe(200);
  expect((await lineBModel.arrayBuffer()).byteLength).toBeGreaterThan(1_000);
  const ghostModel = await fetch(`${BASE}/api/v1/twin/model?instance=ghost`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(ghostModel.status).toBe(404);

  const traineePut = await fetch(`${BASE}/api/v1/twin`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${traineeToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ yaml: 'kind: twinScene\nversion: 1\n' }),
  });
  expect(traineePut.status).toBe(403);

  for (const path of ['/api/v1/twin/write', '/api/v1/twin/command', '/api/v1/twin/tags/RUN_CMD', '/api/v1/twin/behaviors/write']) {
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status, path).toBe(404);
  }
});
