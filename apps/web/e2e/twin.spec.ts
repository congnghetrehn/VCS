// E2E P6.6.1+P6.6.2+P6.6.3: 3D twin read-only + mapping editor +
// scene nhiều model + behaviors + tương tác selection/isolate/
// bookmark/đo + pack core-twin trên bản sao tạm motor-interlock
// (fixture twin/ synthetic 2 instance x 96 tam giác đi kèm example;
// bản sao tạm thêm tag số OPEN_PCT/LEVEL/SPEED_DEG_S + behavior
// valve/tank/translate/rotate-tag vì example chỉ có tag Bool — repo
// example không đổi tag/baseline): canvas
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
      '  - name: SPEED_DEG_S',
      '    type: Real',
      '    area: M',
      '    address: "%MD72"',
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
        '  - id: translate_m02',
        '    kind: translate',
        '    node: M02',
        '    axis: x',
        '    tag: OPEN_PCT',
        '    inputMin: 0',
        '    inputMax: 100',
        '    minOffsetM: -0.5',
        '    maxOffsetM: 1.5',
        '  - id: rotate_speed_fins',
        '    kind: rotate',
        '    node: M01_FINS',
        '    axis: y',
        '    tag: SPEED_DEG_S',
        '    phaseDeg: 10',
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

test('Twin P6.6.3: scene 2 model/mapping/behaviors/tương tác/bookmark/đo/pack/canvas/faceplate/Watch/fallback/trainee lọc', async ({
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
  await expect(page.getByTestId('twin-behavior-translate_m02')).toContainText('-0.500 m');
  await expect(page.getByTestId('twin-behavior-rotate_speed_fins')).toContainText('10.0°');
  await expect(page.getByTestId('twin-behavior-rotate_speed_fins')).toContainText('tổng tích lũy 10.0°');
  await expect(page.getByTestId('twin-behavior-pole_visibility')).toContainText('visibility');
  await expect(page.getByTestId('twin-behavior-m01_label')).toContainText('M01 FALSE');
  await expect(page.getByTestId('twin-node-label-M01')).toContainText('M01 FALSE');
  await expect(page.getByTestId('twin-behavior-fault_hotspot')).toContainText('hotspot');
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
    // Lùi lên để khung ảnh gồm cả banner/stats phía trên canvas
    // (P6.7.1: 170 thay 110 vì eyebrow/h1 + banner cao hơn).
    let el: Element | null = wrap;
    while (el !== null) {
      if (el.scrollHeight > el.clientHeight) {
        el.scrollTop = Math.max(0, el.scrollTop - 170);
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
  await expect(page.getByTestId('twin-selection-sync')).toContainText('faceplate');
  await expect(page.getByTestId('twin-selection-sync')).toContainText('M01');
  await page.getByTestId('faceplate-close').click();
  await expect(page.getByTestId('faceplate-popup')).toBeHidden();

  // P6.6.3 Q1: selection twin, isolate/hide/show-all, đo, bookmark.
  await page.getByTestId('twin-node-M01').click();
  await expect(page.getByTestId('twin-selection-sync')).toContainText('twin');
  await expect(page.getByTestId('twin-selection-sync')).toContainText('node M01');
  await expect(page.getByTestId('twin-selection-sync')).toContainText('tag RUN_FB');
  await expect(page.getByTestId('twin-view-tools')).toBeVisible();
  await expect(page.getByTestId('twin-measure-result')).toContainText('5.000 m');
  await page.getByTestId('twin-measure-b').fill('NaN, 0, 0');
  await expect(page.getByTestId('twin-measure-error')).toContainText('TWN-E009');
  await page.getByTestId('twin-measure-b').fill('3, 4, 0');
  await expect(page.getByTestId('twin-measure-result')).toContainText('5.000 m');
  await page.getByTestId('twin-isolate-selected').click();
  await expect(page.getByTestId('twin-node-isolated-M01')).toBeVisible();
  await page.getByTestId('twin-show-all').click();
  await page.getByTestId('twin-hide-selected').click();
  await expect(page.getByTestId('twin-node-hidden-M01')).toBeVisible();
  await page.getByTestId('twin-show-all').click();
  await expect(page.getByTestId('twin-node-hidden-M01')).toHaveCount(0);
  await page.getByTestId('twin-isolate-instance').selectOption('lineB');
  await page.getByTestId('twin-show-all').click();
  await expect(page.getByTestId('twin-isolate-instance')).toHaveValue('');

  await page.getByTestId('twin-bookmark-name').fill('Tong quan e2e');
  await page.getByTestId('twin-bookmark-save').click();
  await expect(page.getByTestId('twin-bookmark-tong-quan-e2e')).toBeVisible();
  await expect(page.getByTestId('twin-bookmark-notice')).toContainText('Đã lưu bookmark');
  await page.getByTestId('twin-node-FAULT_LAMP_NODE').click();
  await expect(page.getByTestId('twin-detail')).toContainText('FAULT_LAMP');
  await page.getByTestId('twin-bookmark-apply-tong-quan-e2e').click();
  await expect(page.getByTestId('twin-detail')).toContainText('RUN_FB');
  await expect(page.getByTestId('twin-selection-sync')).toContainText('node M01');

  // Bookmark internal qua API: trainee lọc hẳn, etag cũ 409.
  const bookmarksBefore = (await (await fetch(`${BASE}/api/v1/twin/bookmarks`)).json()) as {
    etag: string;
    bookmarks: Array<Record<string, unknown>>;
  };
  const putInternal = await fetch(`${BASE}/api/v1/twin/bookmarks`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      etag: bookmarksBefore.etag,
      bookmarks: [
        ...bookmarksBefore.bookmarks,
        {
          id: 'internal-e2e',
          name: 'Internal e2e secret',
          camera: { position: [1, 2, 3], target: [0, 0, 0], fov: 45 },
          selectedNodeId: 'INTERNAL_DEMO',
          internal: true,
        },
      ],
    }),
  });
  expect(putInternal.status).toBe(200);
  const staleBookmark = await fetch(`${BASE}/api/v1/twin/bookmarks`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ etag: bookmarksBefore.etag, bookmarks: bookmarksBefore.bookmarks }),
  });
  expect(staleBookmark.status).toBe(409);
  const traineeBookmarks = await fetch(`${BASE}/api/v1/twin/bookmarks`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  const traineeBookmarksText = await traineeBookmarks.text();
  expect(traineeBookmarksText).toContain('tong-quan-e2e');
  expect(traineeBookmarksText).not.toContain('internal-e2e');
  expect(traineeBookmarksText).not.toContain('Internal e2e secret');
  expect(traineeBookmarksText).not.toContain('INTERNAL_DEMO');

  await expectAxeClean(page);

  // Fallback list ép qua query: không canvas, danh sách vẫn click được.
  await page.goto(`${BASE}/p/motor-interlock/twin/viewer?twinFallback=1`);
  await expect(page.getByTestId('twin-fallback')).toContainText('TWN-W003');
  await expect(page.getByTestId('twin-canvas')).toHaveCount(0);
  await page.getByTestId('twin-node-M01_SHAFT').click();
  await expect(page.getByTestId('twin-detail')).toContainText('RUN_CMD');
  await expect(page.getByTestId('twin-mapping')).toBeVisible();
  await expect(page.getByTestId('twin-behaviors')).toBeVisible();
  await expect(page.getByTestId('twin-view-tools')).toBeVisible();
  await expect(page.getByTestId('twin-measure-result')).toContainText('5.000 m');
  await expect(page.getByTestId('twin-bookmark-tong-quan-e2e')).toBeVisible();
  await expect(page.getByTestId('twin-bookmark-internal-e2e')).toBeVisible();
  await page.getByTestId('twin-isolate-selected').click();
  await expect(page.getByTestId('twin-node-isolated-M01_SHAFT')).toBeVisible();
  await page.getByTestId('twin-show-all').click();
  await expectAxeClean(page);

  // Watch -> twin qua SPA navigation (selection store không reload):
  // chọn FAULT_LAMP ở Watch, quay twin phải chọn FAULT_LAMP_NODE.
  await page.getByTestId('menu-run').click();
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await page.getByTestId('run-tab-watch').click();
  await expect(page.getByTestId('run-watch-view')).toBeVisible();
  await page.getByTestId('watch-filter').fill('FAULT_LAMP');
  await page.getByTestId('watch-select-FAULT_LAMP').first().click();
  await expect(page.getByTestId('watch-select-FAULT_LAMP').first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByTestId('menu-twin').click();
  await expect(page.getByTestId('twin-view')).toBeVisible();
  await expect(page.getByTestId('twin-selection-sync')).toContainText('watch');
  await expect(page.getByTestId('twin-selection-sync')).toContainText('tag FAULT_LAMP');
  await expect(page.getByTestId('twin-detail')).toContainText('FAULT_LAMP');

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

  // Pack core-twin: engineer thấy available, trainee chưa bật không
  // thấy; bật -> trainee thấy rút gọn; tắt -> lại không thấy.
  const engineerPacks = (await (await fetch(`${BASE}/api/v1/packs`)).json()) as {
    packs: Array<{ id: string; status: string }>;
  };
  expect(engineerPacks.packs).toHaveLength(8);
  expect(engineerPacks.packs.find((p) => p.id === 'core-twin')?.status).toBe('available');
  const traineePacksBefore = await fetch(`${BASE}/api/v1/packs`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(await traineePacksBefore.text()).not.toContain('core-twin');
  const enableCoreTwin = await fetch(`${BASE}/api/v1/packs/core-twin/enable`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  expect(enableCoreTwin.status).toBe(200);
  const traineePacksEnabled = await fetch(`${BASE}/api/v1/packs`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(await traineePacksEnabled.text()).toContain('core-twin');
  const disableCoreTwin = await fetch(`${BASE}/api/v1/packs/core-twin/disable`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  expect(disableCoreTwin.status).toBe(200);
  const traineePacksAfter = await fetch(`${BASE}/api/v1/packs`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(await traineePacksAfter.text()).not.toContain('core-twin');

  for (const path of ['/api/v1/twin/write', '/api/v1/twin/command', '/api/v1/twin/tags/RUN_CMD', '/api/v1/twin/behaviors/write', '/api/v1/twin/selection', '/api/v1/twin/isolate', '/api/v1/twin/bookmarks/write-tag', '/api/v1/twin/measure/write']) {
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status, path).toBe(404);
  }
});

test('Twin P6.6.4 crusher: model Blender + enableTag/scale + gợi ý draft + Ctrl+K + screenshot Help', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-twin-crusher-'));
  const projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  const crusherPort = 4211;
  const crusherBase = `http://127.0.0.1:${String(crusherPort)}`;
  const crusherServer = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(crusherPort), '--no-comms'],
    {
      cwd: process.cwd(),
      stdio: 'pipe',
      detached: true,
      env: { ...process.env, VCS_LIBRARIES_DIR: join(root, 'libraries') },
    },
  );
  try {
    const deadline = Date.now() + 90_000;
    for (;;) {
      try {
        const res = await fetch(`${crusherBase}/api/v1/env/health`);
        if (res.ok) break;
      } catch {
        // Server chưa lên.
      }
      if (Date.now() > deadline) throw new Error('server e2e twin crusher không lên trong 90s');
      await new Promise((r) => setTimeout(r, 500));
    }
    // DTO qua API: behavior enable/scale đúng khai báo crusher.
    const dto = (await (await fetch(`${crusherBase}/api/v1/twin`)).json()) as {
      exists: boolean;
      diagnostics: Array<{ code: string; severity: string }>;
      behaviors: Array<Record<string, unknown>>;
    };
    expect(dto.exists).toBe(true);
    expect(dto.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(dto.behaviors).toContainEqual(
      expect.objectContaining({
        id: 'cr01_rotor_rotate', speedDegPerSec: 540, enableTag: 'CR01_RUN_FB',
      }),
    );
    expect(dto.behaviors).toContainEqual(
      expect.objectContaining({
        id: 'af01_head_rotate', tag: 'AF01_SPEED_FB', scaleDegPerSecPerUnit: 3.6,
      }),
    );
    // Gợi ý draft: node đã có rotate z thì không gợi ý trùng; catalog
    // vẫn trả behaviorSuggestions (rỗng cho node đã khai) không lỗi.
    const catalog = (await (
      await fetch(`${crusherBase}/api/v1/twin/mapping-catalog`)
    ).json()) as { behaviorSuggestions: Record<string, unknown> };
    expect(catalog.behaviorSuggestions['CR01_ROTOR']).toBeUndefined();

    await page.goto(`${crusherBase}/p/crusher-sequence/twin/viewer`);
    await expect(page.getByTestId('twin-view')).toBeVisible();
    await expect(page.getByTestId('twin-node-CR01_ROTOR')).toBeVisible();
    await expect(page.getByTestId('twin-behavior-cr01_rotor_rotate')).toBeVisible();
    await expect(page.getByTestId('twin-behavior-af01_head_rotate')).toBeVisible();
    await expect(page.getByTestId('twin-behavior-fn01_impeller_rotate')).toBeVisible();
    const canvas = page.getByTestId('twin-canvas');
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('twin-stats')).toContainText('FPS', {
      timeout: 20_000,
    });
    await page.waitForTimeout(500);
    const canvasShot = await canvas.screenshot();
    expect(canvasShot.length).toBeGreaterThan(8_000);
    // Ảnh Help twin-crusher.png (headless swiftshader, không GPU thật).
    await page.evaluate(() => {
      document
        .querySelector('[data-testid="twin-canvas-wrap"]')
        ?.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: join(process.cwd(), 'apps', 'web', 'public', 'help', 'twin-crusher.png'),
    });
    // Panel gợi ý draft hiện cho node đang chọn (đã có rotate -> none).
    await page.getByTestId('twin-node-CR01_ROTOR').click();
    await expect(page.getByTestId('twin-behavior-draft')).toBeVisible();
    // Ctrl+K index route twin (OQ-704 là C&E; twin đã có command).
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.getByTestId('palette-input').fill('3d twin');
    await expect(page.getByTestId('palette-item').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expectAxeClean(page);
  } finally {
    if (crusherServer.pid !== undefined) {
      try {
        process.kill(-crusherServer.pid, 'SIGTERM');
      } catch {
        crusherServer.kill('SIGTERM');
      }
    }
  }
});

// Journey hồi quy hotfix AF01 scale (2026-12-27): lái chuỗi crusher
// đầy đủ qua WS đúng thứ tự tutorial chương 8, mở twin UI assert
// label AF01 trong 0..100% (trước sửa hiện raw 9527%), rotate không
// cô lập TWN-W004 và góc tích lũy đổi theo sim time; dừng
// STOP_AF01=FALSE + bước qua decel VFD 10 s → label về 0%, góc đứng
// yên. Server/bản sao riêng cổng 4212.
test('Twin crusher journey AF01 scale: chạy chuỗi label 0..100% góc quay, dừng decel xong đứng yên', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-twin-af01-'));
  const projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  const port = 4212;
  const base = `http://127.0.0.1:${String(port)}`;
  const srv = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(port), '--no-comms'],
    {
      cwd: process.cwd(),
      stdio: 'pipe',
      detached: true,
      env: { ...process.env, VCS_LIBRARIES_DIR: join(root, 'libraries') },
    },
  );
  try {
    const deadline = Date.now() + 90_000;
    for (;;) {
      try {
        const res = await fetch(`${base}/api/v1/env/health`);
        if (res.ok) break;
      } catch {
        // Server chưa lên.
      }
      if (Date.now() > deadline) throw new Error('server e2e twin AF01 không lên trong 90s');
      await new Promise((r) => setTimeout(r, 500));
    }
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws`);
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
    const send = async (cmd: string, args: Record<string, unknown>): Promise<void> => {
      seq += 1;
      const id = `af01-${String(seq)}`;
      const done = new Promise<void>((resolve) => { waiters.set(id, resolve); });
      ws.send(JSON.stringify({ type: 'command', id, cmd, args }));
      await done;
    };
    const write = async (name: string, value: boolean): Promise<void> => {
      await send('tag.write', { name, value });
    };
    const step = async (steps: number): Promise<void> => {
      await send('sim.command', { action: 'step', steps });
    };

    const chain = ['FN01', 'OP01', 'BC03', 'BC02', 'BC01', 'CR01', 'AF01'];
    await write('ESTOP_OK', true);
    for (const eq of chain) await write(`STOP_${eq}`, true);
    for (const eq of chain) {
      await write(`START_${eq}`, true);
      await step(10);
    }
    // AF01 accel VFD 10 s: bước thêm tới gần 100% trước khi mở twin
    // (lịch sử rotate quan sát từ lúc mở màn — OQ-685).
    await step(120);

    await page.goto(`${base}/p/crusher-sequence/twin/viewer`);
    await expect(page.getByTestId('twin-view')).toBeVisible();
    const label = page.getByTestId('twin-behavior-af01_speed_label');
    await expect(label).toBeVisible();
    await expect(label).toContainText(/AF01 (9\d|100)(\.\d+)? %/, { timeout: 20_000 });
    const rotate = page.getByTestId('twin-behavior-af01_head_rotate');
    await expect(rotate).not.toContainText('TWN-W004');
    const accumulated = async (): Promise<number> => {
      const text = (await rotate.textContent()) ?? '';
      const m = /tích lũy (-?[0-9.]+)°|accumulated total (-?[0-9.]+)°/.exec(text);
      return Number(m?.[1] ?? m?.[2] ?? Number.NaN);
    };
    await step(10);
    await page.waitForTimeout(600);
    const acc1 = await accumulated();
    expect(Number.isFinite(acc1)).toBe(true);
    await step(10);
    await page.waitForTimeout(600);
    const acc2 = await accumulated();
    expect(acc2).toBeGreaterThan(acc1);
    await expect(label).toContainText(/AF01 (9\d|100)(\.\d+)? %/);

    // Dừng đúng quy trình + bước qua decel 10 s (130 bước = 13 s):
    // label về 0%, góc tích lũy đứng yên khi bước thêm.
    await write('STOP_AF01', false);
    await step(130);
    await expect(label).toContainText('AF01 0 %', { timeout: 20_000 });
    await expect(rotate).not.toContainText('TWN-W004');
    await page.waitForTimeout(600);
    const accStopped1 = await accumulated();
    await step(20);
    await page.waitForTimeout(600);
    const accStopped2 = await accumulated();
    expect(accStopped2).toBe(accStopped1);
    ws.close();
  } finally {
    if (srv.pid !== undefined) {
      try {
        process.kill(-srv.pid, 'SIGTERM');
      } catch {
        srv.kill('SIGTERM');
      }
    }
  }
});
