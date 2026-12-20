// Perf topology 2.000 node/3.000 cạnh (P6.1.4) — CHẠY TAY, không vào
// CI: VCS_RUN_PERF=1 npx playwright test perf-topology. Sinh dự án tạm
// từ hello-tags tối giản (không chương trình SCL), fixture lớn, đo
// thời gian nạp tới editor + FPS khi pan/zoom (rAF counter), in số thật.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const PORT = 4179;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-perf-topology-'));
  const projectDir = join(root, 'perf-topology');
  await cp(join(process.cwd(), 'examples', 'hello-tags'), projectDir, { recursive: true });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(projectDir, 'plant'), { recursive: true });
  const projectYaml = await readFile(join(projectDir, 'vcs.project.yaml'), 'utf8');
  await writeFile(
    join(projectDir, 'vcs.project.yaml'),
    projectYaml
      .replace('name: Hello Tags', 'name: Perf Topology')
      .replace(/ {4}config:\n(?: {6}.*\n)+/, '    config: {}\n'),
  );
  const ids = Array.from({ length: 2000 }, (_, i) => `EQ${String(i).padStart(4, '0')}`);
  // analog_sensor + tag AI riêng từng thiết bị: cấu hình plant hợp lệ
  // để server boot (motor không tag bị PL-E003 chặn khởi động).
  const equipment = ids
    .map(
      (id) =>
        `- id: ${id}\n  model: analog_sensor\n  controller: PLC1\n  params: { engMin: 0, engMax: 100, unit: A }\n  signals: { raw: ${id} }\n`,
    )
    .join('');
  await writeFile(join(projectDir, 'plant', 'equipment.yaml'), equipment);
  const tags = ids
    .map(
      (id, i) =>
        `  - name: ${id}\n    type: Int\n    area: I\n    address: "%IW${String(i * 2)}"\n    controller: PLC1\n    equipment: ${id}\n    role: raw\n    signal: { kind: AI, scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100, unit: A } }\n`,
    )
    .join('');
  await writeFile(join(projectDir, 'tags', 'tags.yaml'), `tags:\n${tags}`);
  const nodes = ids
    .map((id, i) => `  - equipment: ${id}\n    x: ${String((i % 50) * 280)}\n    y: ${String(Math.floor(i / 50) * 140)}\n`)
    .join('');
  const edges: string[] = [];
  ids.forEach((id, i) => {
    const next1 = ids[i + 1];
    if (next1 !== undefined) {
      edges.push(
        `  - id: ${id}__${next1}__material\n    from: ${id}\n    to: ${next1}\n    kind: material\n`,
      );
    }
    const next2 = ids[i + 2];
    if (i < 1001 && next2 !== undefined) {
      edges.push(
        `  - id: ${id}__${next2}__signal\n    from: ${id}\n    to: ${next2}\n    kind: signal\n`,
      );
    }
  });
  await writeFile(
    join(projectDir, 'plant', 'topology.yaml'),
    `schemaVersion: 1\nnodes:\n${nodes}edges:\n${edges.join('')}`,
  );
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
    if (Date.now() > deadline) throw new Error('server perf-topology không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(() => {
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      server.kill('SIGTERM');
    }
  }
});

test('perf topology 2000 node/3000 cạnh: nạp + pan/zoom FPS', async ({ page }) => {
  test.setTimeout(240_000);
  const started = Date.now();
  await page.goto(`${BASE}/p/perf-topology/data/topology`);
  await expect(page.getByTestId('topology-editor')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('topology-view')).toContainText('2000');
  const loadMs = Date.now() - started;

  const fps = await page.evaluate(async () => {
    let frames = 0;
    const t0 = performance.now();
    await new Promise<void>((resolve) => {
      const tick = (): void => {
        frames += 1;
        if (performance.now() - t0 < 2000) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    return frames / ((performance.now() - t0) / 1000);
  });

  const editor = page.getByTestId('topology-editor');
  const box = await editor.boundingBox();
  if (box === null) throw new Error('không lấy được boundingBox editor');
  const panStarted = Date.now();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 300, box.y + box.height / 2 - 150, { steps: 30 });
  await page.mouse.up();
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(500);
  const panMs = Date.now() - panStarted;
  console.log(
    `PERF-TOPOLOGY loadMs=${String(loadMs)} idleFps=${fps.toFixed(1)} panZoomMs=${String(panMs)} nodes=2000 edges=3000`,
  );
  expect(loadMs).toBeLessThan(60_000);
});
