// Helpers e2e golden GP1–GP10 (P6.7.2, docs/plans/P6.7.2-gp-audit.md):
// server riêng trên bản sao tạm dự án mẫu thật, token vai thật trong
// workspace.yaml tạm, ảnh bằng chứng docs/acceptance/M6/P6.7.2/,
// axe 0 serious/critical. Chỉ gieo fixture (bản sao dự án/CSV/token);
// các bước định nghĩa GP đi qua UI thật trong từng spec.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const SHOT_DIR = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.7.2');

export interface GoldenServer {
  base: string;
  root: string;
  projectDir: string;
  stop: () => Promise<void>;
}

export function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function roleToken(role: string): string {
  return `vcs_${role}_${randomBytes(32).toString('hex')}`;
}

/**
 * Bản sao tạm `examples/<example>` (không .vcs) + server riêng cổng
 * cho trước. `tokens`: vai → token thô (ghi hash vào workspace.yaml
 * ở thư mục cha, đúng đường segment spec P6.3.8/P6.4.7 đã dùng).
 * `mutate` gieo fixture vào bản sao trước khi server lên.
 */
export async function startGoldenServer(options: {
  port: number;
  example: string;
  tokens?: Record<string, string>;
  env?: Record<string, string> | ((root: string) => Record<string, string>);
  mutate?: (projectDir: string, root: string) => Promise<void>;
}): Promise<GoldenServer> {
  const root = await mkdtemp(join(tmpdir(), `vcs-golden-${String(options.port)}-`));
  const projectDir = join(root, options.example);
  await cp(join(process.cwd(), 'examples', options.example), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  if (options.tokens !== undefined) {
    const lines = Object.entries(options.tokens).map(
      ([role, token]) => `    ${role}: "${hashToken(token)}"`,
    );
    await writeFile(
      join(root, 'workspace.yaml'),
      `schemaVersion: 1\nprojects: {}\nauth:\n  tokens:\n${lines.join('\n')}\n`,
      'utf8',
    );
  }
  if (options.mutate !== undefined) await options.mutate(projectDir, root);
  const env =
    typeof options.env === 'function' ? options.env(root) : options.env;
  return launchGolden(root, projectDir, options.port, env);
}

/**
 * Workspace trống (chưa mở dự án nào) — trạng thái menu module theo
 * dự án disabled kèm lý do (OQ-689), không đạt được từ server đã mở
 * dự án mẫu.
 */
export async function startGoldenWorkspaceServer(
  port: number,
): Promise<GoldenServer> {
  const root = await mkdtemp(join(tmpdir(), `vcs-golden-ws-${String(port)}-`));
  return launchGolden(root, root, port, undefined);
}

async function launchGolden(
  root: string,
  serveDir: string,
  port: number,
  env: Record<string, string> | undefined,
): Promise<GoldenServer> {
  const base = `http://127.0.0.1:${String(port)}`;
  const server: ChildProcess = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', serveDir, '--port', String(port), '--no-comms'],
    {
      cwd: process.cwd(),
      stdio: 'pipe',
      detached: true,
      env: { ...process.env, ...env },
    },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${base}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên — thử lại.
    }
    if (Date.now() > deadline)
      throw new Error(`server golden cổng ${String(port)} không lên trong 90s`);
    await new Promise((r) => setTimeout(r, 500));
  }
  return {
    base,
    root,
    projectDir: serveDir,
    stop: async () => {
      if (server.pid !== undefined) {
        try {
          process.kill(-server.pid, 'SIGTERM');
        } catch {
          server.kill('SIGTERM');
        }
      }
      await new Promise((r) => setTimeout(r, 500));
      if (server.pid !== undefined) {
        try {
          process.kill(-server.pid, 'SIGKILL');
        } catch {
          // Nhóm tiến trình đã chết.
        }
      }
      await rm(root, { recursive: true, force: true });
    },
  };
}

/** Ảnh bằng chứng viewport (không fullPage — giữ dung lượng commit). */
export async function shot(page: Page, name: string): Promise<void> {
  await mkdir(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

/** Axe: 0 serious/critical (ngưỡng docs/specs/M6-webapp-spec.md/§16). */
export async function axeClean(page: Page, label: string): Promise<void> {
  const axe = await new AxeBuilder({ page }).analyze();
  const bad = axe.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${String(v.nodes.length)} node)`);
  expect(bad, `axe serious/critical ở ${label}`).toEqual([]);
}

export async function setRole(page: Page, token: string | null, actor?: string): Promise<void> {
  await page.evaluate(
    (arg: { token: string | null; actor: string | undefined }) => {
      if (arg.token === null) {
        window.sessionStorage.removeItem('vcs.roleToken');
        window.sessionStorage.removeItem('vcs.actor');
      } else {
        window.sessionStorage.setItem('vcs.roleToken', arg.token);
        if (arg.actor !== undefined) window.sessionStorage.setItem('vcs.actor', arg.actor);
      }
    },
    { token, actor },
  );
}

export const SMOKE_TEST = `suite: smoke-manual
tests:
  - id: SMOKE-1
    title: "Smoke AF01 không tự chạy"
    tags: [smoke, fat]
    requirement: []
    isolation: baseline
    setup:
      - set: { ESTOP_OK: true }
    steps:
      - expect:
        - never: $AF01.runFb == true
          for: 3000
          message: "AF01 không tự khởi động"
`;

/**
 * Fixture gate crusher (tiền lệ verify-runs-gate P6.3.5): test smoke
 * SMOKE-1 + set `smoke`/`fat` + gate block requiredSets [smoke].
 * Đây là dữ liệu dự án mẫu của hành trình, không phải kết quả gieo.
 */
export async function seedSmokeGate(projectDir: string): Promise<void> {
  await mkdir(join(projectDir, 'tests', 'manual'), { recursive: true });
  await mkdir(join(projectDir, 'verify'), { recursive: true });
  await writeFile(join(projectDir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_TEST, 'utf8');
  await writeFile(
    join(projectDir, 'verify', 'sets.yaml'),
    'schemaVersion: 1\nsets:\n  - id: smoke\n    tagsAny: [smoke]\n  - id: fat\n    tagsAny: [fat]\n',
    'utf8',
  );
  await writeFile(
    join(projectDir, 'verify', 'verify.yaml'),
    'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: block\n    requiredSets: [smoke]\n',
    'utf8',
  );
}
