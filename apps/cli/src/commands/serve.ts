// Lệnh `vcs serve <dir>` — @vcs/cli (M0 §8.1, §8.2).
// Khởi động server (REST + WS) cho project; chạy tới khi nhận SIGINT/SIGTERM
// rồi dừng sạch, exit 0 (OQ-050). Exit: 0 ok (dừng bằng signal), 2 project
// không hợp lệ (in diagnostics), 3 sai tham số/thiếu thư mục (OQ-045).
// `--host 0.0.0.0` in cảnh báo (M0 §8.2). `--open` mở trình duyệt; mở lỗi
// → cảnh báo, server vẫn chạy (OQ-043).

import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { ProjectInvalidError } from '@vcs/kernel';
import { formatDiagnostic, type Diagnostic } from '@vcs/schemas';
import { createServer, resolveServerConfig, type RunningServer } from '@vcs/server';
import { VERSION } from './version.js';

export interface ServeOptions {
  port?: string;
  host?: string;
  open?: boolean;
  /** Tắt logger (test dùng; CLI luôn log). */
  silent?: boolean;
  /** P4.6: chạy server không khởi động comms (gateway). */
  noComms?: boolean;
  /** P4.8: server chỉ đọc HMI (PUT/DELETE /api/hmi/* → 403). */
  hmiReadonly?: boolean;
}

export interface ServeHandle {
  url: string;
  /** Diagnostic warning lúc khởi động (OQ-045) — serveCommand in ra console. */
  startupWarnings: Diagnostic[];
  stop(): Promise<void>;
}

async function startServer(dir: string, opts?: ServeOptions): Promise<RunningServer> {
  const config = parseServeOptions(opts);
  const server = await createServer(dir, {
    config,
    silent: opts?.silent ?? false,
    noComms: opts?.noComms ?? false,
  });
  await server.start();
  return server;
}

/** Banner khởi động serve — kèm version CLI (OQ-051, T-OQ-004). */
export function formatServeBanner(url: string, projectName: string): string {
  return `vcs ${VERSION} server đang chạy tại ${url} (project: ${projectName})`;
}

/** Khởi động server (không chờ signal) — dùng cho test và `serveCommand`. */
export async function startServe(dir: string, opts?: ServeOptions): Promise<ServeHandle> {
  const server = await startServer(dir, opts);
  return {
    url: server.url,
    startupWarnings: server.startupWarnings,
    async stop() {
      await server.stop();
    },
  };
}

export async function serveCommand(dir: string | undefined, opts?: ServeOptions): Promise<number> {
  if (dir === undefined || dir === '') {
    console.error('vcs serve: thiếu <dir> — dùng: vcs serve <dir> [--port N] [--host H] [--open]');
    return 3;
  }
  if (!(await isDirectory(dir))) {
    console.error(`vcs serve: không tìm thấy thư mục '${dir}'`);
    return 3;
  }
  let server: RunningServer;
  try {
    server = await startServer(dir, opts);
  } catch (err) {
    if (err instanceof ProjectInvalidError) {
      for (const d of err.diagnostics) console.log(formatDiagnostic(d));
      return 2;
    }
    if (err instanceof Error && err.message.startsWith('vcs serve:')) {
      console.error(err.message);
      return 3;
    }
    throw err;
  }
  if (server.config.host === '0.0.0.0') {
    console.warn(
      'vcs serve: cảnh báo — bind 0.0.0.0 mở server ra toàn mạng; M0 không có xác thực, chỉ dùng trên máy cục bộ/mạng tin cậy.',
    );
  }
  // OQ-045 (T-OQ-005): warning vẫn chạy nhưng phải lộ ra ở CLI.
  if (opts?.silent !== true) {
    for (const d of server.startupWarnings) console.warn(formatDiagnostic(d));
  }
  console.log(formatServeBanner(server.url, server.service.snapshotProject().name));
  if (opts?.open === true) {
    openBrowser(server.url);
  }
  await new Promise<void>((resolve) => {
    process.once('SIGINT', () => {
      resolve();
    });
    process.once('SIGTERM', () => {
      resolve();
    });
  });
  await server.stop();
  return 0;
}

function parseServeOptions(opts?: ServeOptions): ReturnType<typeof resolveServerConfig> {
  const o: ServeOptions = opts ?? {};
  const input: Parameters<typeof resolveServerConfig>[0] = {};
  if (o.port !== undefined) {
    if (!/^\d+$/.test(o.port)) {
      throw new Error(`vcs serve: --port phải là số nguyên 0..65535, nhận '${o.port}'`);
    }
    input.port = Number.parseInt(o.port, 10);
  }
  if (o.host !== undefined) {
    if (o.host.trim() === '') {
      throw new Error(`vcs serve: --host không được rỗng`);
    }
    input.host = o.host;
  }
  if (o.hmiReadonly === true) input.hmiReadonly = true;
  try {
    return resolveServerConfig(input);
  } catch (err) {
    if (err instanceof Error) throw new Error(`vcs serve: ${err.message}`);
    throw err;
  }
}

/** Lệnh mở trình duyệt theo platform (OQ-043, T-OQ-019) — thuần để test. */
export function browserOpenCommand(
  platform: NodeJS.Platform,
  url: string,
): { cmd: string; args: string[] } {
  if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '', url] };
  if (platform === 'darwin') return { cmd: 'open', args: [url] };
  return { cmd: 'xdg-open', args: [url] };
}

/** Mở trình duyệt hệ thống (OQ-043); lỗi → cảnh báo, server vẫn chạy. */
function openBrowser(url: string): void {
  const { cmd, args } = browserOpenCommand(process.platform, url);
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.unref();
    child.on('error', () => {
      console.warn(`vcs serve: không mở được trình duyệt cho ${url}`);
    });
  } catch {
    console.warn(`vcs serve: không mở được trình duyệt cho ${url}`);
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}
