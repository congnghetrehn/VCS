// Smoke bundle dist (OQ-405 / OQ-414 điểm 24): server dist phải khởi
// động + GET /api/v1/env/health 200, CLI dist --help exit 0, CLI dist
// verify preview expand thật (asset std/macros.yaml của @vcs/testing
// phải theo bundle — gate P6.3.1). Chạy sau `pnpm build`:
// `pnpm smoke:dist` (CI job e2e chạy sau build, T-OQ-017).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const serverDist = join(root, 'apps/server/dist/main.js');
const cliDist = join(root, 'apps/cli/dist/index.js');
for (const file of [serverDist, cliDist]) {
  if (!existsSync(file)) {
    console.error(`smoke-dist: thiếu ${file} — chạy pnpm build trước`);
    process.exit(1);
  }
}

function runCliHelp() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliDist, '--help'], { cwd: root });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && out.includes('Usage: vcs')) resolve();
      else reject(new Error(`cli dist --help exit ${code}: ${out.slice(0, 500)}`));
    });
  });
}

async function runServerHealth() {
  const child = spawn(
    process.execPath,
    [serverDist, join(root, 'examples/hello-tags'), '--port', '0'],
    { cwd: root },
  );
  let out = '';
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`server dist không listening sau 30s: ${out.slice(0, 500)}`)),
        30_000,
      );
      child.stdout.on('data', (chunk) => {
        out += chunk;
        const match = out.match(/127\.0\.0\.1:(\d+)/);
        if (match) {
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      });
      child.stderr.on('data', (chunk) => (out += chunk));
      child.on('close', (code) => {
        clearTimeout(timer);
        reject(new Error(`server dist thoát sớm exit ${code}: ${out.slice(0, 1000)}`));
      });
    });
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/env/health`);
    const body = await response.json();
    if (response.status !== 200 || body.ok !== true) {
      throw new Error(`GET /api/v1/env/health → ${response.status} ${JSON.stringify(body)}`);
    }
    console.log(`smoke-dist: server dist /api/v1/env/health 200 (port ${port})`);
  } finally {
    child.kill();
  }
}

function runCliVerifyPreview() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        cliDist,
        'verify',
        'preview',
        join(root, 'examples/crusher-sequence'),
        'core.motor.start_stop',
        '--equipment',
        'CR01',
      ],
      { cwd: root },
    );
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && out.includes('CR01_start_stop')) resolve();
      else
        reject(
          new Error(`cli dist verify preview exit ${code}: ${out.slice(0, 800)}`),
        );
    });
  });
}

await runServerHealth();
await runCliHelp();
console.log('smoke-dist: cli dist --help OK');
await runCliVerifyPreview();
console.log('smoke-dist: cli dist verify preview CR01 OK');
