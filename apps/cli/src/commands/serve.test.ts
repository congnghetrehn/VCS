// Test lệnh `vcs serve` — apps/cli (M0 §8.2; OQ-043/045).
// serveCommand: mã thoát 3 (thiếu thư mục/tham số sai), 2 (lỗi project).
// startServe: chạy thật trên port 0, kiểm tra /api/v1/env/health rồi dừng.

import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  browserOpenCommand,
  formatServeBanner,
  formatWorkspaceBanner,
  serveCommand,
  startServe,
  type ServeHandle,
} from './serve.js';
import { WorkspaceService } from '@vcs/server';
import { VERSION } from './version.js';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
const HELLO_TAGS = join(ROOT, 'examples', 'hello-tags');

const handles: ServeHandle[] = [];

afterEach(async () => {
  for (const h of handles.splice(0)) await h.stop();
});

describe('serveCommand — mã thoát', () => {
  it('thiếu thư mục → 3', async () => {
    expect(await serveCommand(undefined, {})).toBe(3);
  });

  it('thư mục không tồn tại → 3', async () => {
    expect(await serveCommand(join(tmpdir(), 'vcs-khong-ton-tai'), {})).toBe(3);
  });

  it('tham số sai (port chữ, host rỗng) → 3', async () => {
    expect(await serveCommand(HELLO_TAGS, { port: 'abc' })).toBe(3);
    expect(await serveCommand(HELLO_TAGS, { host: '' })).toBe(3);
  });

  it('project lỗi (vcs.project.yaml sai schema) → 2', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-p05-'));
    await writeFile(join(dir, 'vcs.project.yaml'), 'schemaVersion: 1\nname: [unclosed\n', 'utf8');
    expect(await serveCommand(dir, {})).toBe(2);
  });

  it('thư mục trống → workspace rỗng (P6.0.3, không còn exit 2 như trước)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-p603-empty-'));
    const handle = await startServe(dir, { port: '0', silent: true });
    handles.push(handle);
    expect(handle.kind).toBe('workspace');
    expect(handle.projectCount).toBe(0);
    expect(handle.currentProjectId).toBeNull();
    expect(handle.banner).toContain('workspace rỗng, chưa mở dự án');
    expect(existsSync(join(dir, 'workspace.yaml'))).toBe(true);
    const list = (await (await fetch(`${handle.url}api/v1/workspace/projects`)).json()) as {
      items: unknown[];
    };
    expect(list.items).toEqual([]);
    expect((await fetch(`${handle.url}api/v1/env/health`)).status).toBe(200);
    expect((await fetch(`${handle.url}api/v1/tags`)).status).toBe(409);
  });

  it('project có lỗi validate (tags.yaml sai) → 2', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-p05-'));
    await cp(HELLO_TAGS, dir, { recursive: true });
    await writeFile(
      join(dir, 'tags', 'tags.yaml'),
      'version: 1\ntags:\n  - name: X\n    type: WrongType\n',
    );
    expect(await serveCommand(dir, {})).toBe(2);
  });
});

describe('formatServeBanner', () => {
  it('banner kèm version CLI (OQ-051)', () => {
    expect(formatServeBanner('http://127.0.0.1:1234/', 'demo')).toBe(
      `vcs ${VERSION} server đang chạy tại http://127.0.0.1:1234/ (project: demo)`,
    );
  });
});

describe('browserOpenCommand — lệnh mở trình duyệt theo platform (OQ-043, T-OQ-019)', () => {
  it('win32 → cmd /c start, darwin → open, linux → xdg-open', () => {
    const url = 'http://127.0.0.1:4170/';
    expect(browserOpenCommand('win32', url)).toEqual({
      cmd: 'cmd',
      args: ['/c', 'start', '', url],
    });
    expect(browserOpenCommand('darwin', url)).toEqual({ cmd: 'open', args: [url] });
    expect(browserOpenCommand('linux', url)).toEqual({ cmd: 'xdg-open', args: [url] });
  });
});

describe('serveCommand — SIGTERM dừng sạch exit 0 (OQ-050, T-OQ-019)', () => {
  it.skipIf(process.platform === 'win32')(
    'spawn CLI serve thật, SIGTERM sau banner → exit 0',
    async () => {
      const tsx = join(ROOT, 'node_modules', '.bin', 'tsx');
      const child = spawn(
        tsx,
        [join(ROOT, 'apps', 'cli', 'src', 'index.ts'), 'serve', HELLO_TAGS, '--port', '0'],
        { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      let out = '';
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error(`timeout chờ banner; out=${out}`));
          }, 30000);
          child.stdout.on('data', (d: Buffer) => {
            out += d.toString('utf8');
            if (out.includes('server đang chạy tại')) {
              clearTimeout(timer);
              resolve();
            }
          });
          child.once('error', reject);
          child.once('exit', (code) => {
            clearTimeout(timer);
            reject(new Error(`CLI thoát sớm code=${String(code)}; out=${out}`));
          });
        });
        const exited = new Promise<number | null>((resolve) => {
          child.once('exit', (code) => {
            resolve(code);
          });
        });
        child.kill('SIGTERM');
        expect(await exited).toBe(0);
      } finally {
        if (child.exitCode === null) child.kill('SIGKILL');
      }
    },
    40000,
  );
});

describe('startServe — chạy thật', () => {
  it('khởi động trên port 0, /api/v1/env/health ok, dừng sạch', async () => {
    const handle = await startServe(HELLO_TAGS, { port: '0', silent: true });
    handles.push(handle);
    expect(handle.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    const res = await fetch(`${handle.url}api/v1/env/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, version: '0.1.0' });
    await handle.stop();
    handles.splice(handles.indexOf(handle), 1);
    await expect(fetch(`${handle.url}api/v1/env/health`)).rejects.toThrow();
  });
});

describe('startServe — warning khởi động (OQ-045, T-OQ-005)', () => {
  it('project có PRJ-W001 (khóa lạ) vẫn chạy + startupWarnings chứa mã', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-warn-'));
    await cp(HELLO_TAGS, dir, { recursive: true });
    const projectPath = join(dir, 'vcs.project.yaml');
    const text = await readFile(projectPath, 'utf8');
    await writeFile(projectPath, text.replace('name: Hello Tags', 'nmae: Hello Tags\nname: Hello Tags'));
    const handle = await startServe(dir, { port: '0', silent: true });
    handles.push(handle);
    expect(handle.startupWarnings.map((d) => d.code)).toContain('PRJ-W001');
    const res = await fetch(`${handle.url}api/v1/env/health`);
    expect(res.status).toBe(200);
  });
});

describe('startServe --no-comms (P4.6)', () => {
  it('comms/comms.yaml có gateway: --no-comms → gateways rỗng; không cờ → gateway running', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'p46-cli-'));
    await cp(HELLO_TAGS, dir, { recursive: true });
    await mkdir(join(dir, 'comms'), { recursive: true });
    await writeFile(
      join(dir, 'comms', 'comms.yaml'),
      'modbusServers:\n  - id: mb1\n    controller: PLC1\n    port: 0\n',
      'utf8',
    );
    const handle = await startServe(dir, { port: '0', silent: true, noComms: true });
    handles.push(handle);
    const res = await fetch(`${handle.url}api/v1/comms/gateways`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { gateways: unknown[] }).gateways).toEqual([]);
    await handle.stop();
    handles.splice(handles.indexOf(handle), 1);

    const handle2 = await startServe(dir, { port: '0', silent: true });
    handles.push(handle2);
    const res2 = await fetch(`${handle2.url}api/v1/comms/gateways`);
    expect(res2.status).toBe(200);
    const body = (await res2.json()) as { gateways: Array<{ id: string; state: string }> };
    expect(body.gateways).toHaveLength(1);
    expect(body.gateways[0]?.id).toBe('mb1');
    expect(body.gateways[0]?.state).toBe('running');
    await handle2.stop();
    handles.splice(handles.indexOf(handle2), 1);
  });
});

describe('serve workspace (P6.0.3)', () => {
  async function makeWorkspace(ids: string[]): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-p603-ws-'));
    const ws = new WorkspaceService(dir);
    for (const id of ids) {
      ws.create({ id, name: `Project ${id}`, language: 'vi', seed: 1, stepMs: 10, controller: 'demo-loopback', template: 'empty' });
    }
    return dir;
  }

  it('formatWorkspaceBanner nêu số dự án + dự án đang mở/chưa mở/rỗng', () => {
    expect(formatWorkspaceBanner('http://127.0.0.1:1/', 'ws', 2, 'A')).toContain(
      '(workspace: ws, 2 dự án, project: A)',
    );
    expect(formatWorkspaceBanner('http://127.0.0.1:1/', 'ws', 2, null)).toContain('chưa mở dự án');
    expect(formatWorkspaceBanner('http://127.0.0.1:1/', 'ws', 0, null)).toContain(
      'workspace rỗng, chưa mở dự án',
    );
  });

  it('serve workspace chưa lastOpened → chưa mở dự án, API list đủ', async () => {
    const dir = await makeWorkspace(['a', 'b']);
    const handle = await startServe(dir, { port: '0', silent: true });
    handles.push(handle);
    expect(handle.kind).toBe('workspace');
    expect(handle.projectCount).toBe(2);
    expect(handle.currentProjectId).toBeNull();
    expect(handle.banner).toContain('2 dự án, chưa mở dự án');
    const list = (await (await fetch(`${handle.url}api/v1/workspace/projects`)).json()) as {
      items: Array<{ id: string }>;
    };
    expect(list.items.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('--project mở đích danh; banner nêu project', async () => {
    const dir = await makeWorkspace(['a', 'b']);
    const handle = await startServe(dir, { port: '0', silent: true, project: 'b' });
    handles.push(handle);
    expect(handle.currentProjectId).toBe('b');
    expect(handle.currentProjectName).toBe('Project b');
    expect(handle.banner).toContain('project: Project b');
    const info = (await (await fetch(`${handle.url}api/v1/workspace`)).json()) as {
      currentProject: { name: string } | null;
    };
    expect(info.currentProject?.name).toBe('Project b');
  });

  it('--project id không tồn tại → exit 3', async () => {
    const dir = await makeWorkspace(['a']);
    expect(await serveCommand(dir, { project: 'khong-co', silent: true })).toBe(3);
  });

  it('--project dự án archived → exit 3', async () => {
    const dir = await makeWorkspace(['a']);
    new WorkspaceService(dir).archive('a');
    expect(await serveCommand(dir, { project: 'a', silent: true })).toBe(3);
  });

  it('serve workspace mở lastOpenedProjectId', async () => {
    const dir = await makeWorkspace(['a', 'b']);
    new WorkspaceService(dir).touchOpened('b');
    const handle = await startServe(dir, { port: '0', silent: true });
    handles.push(handle);
    expect(handle.currentProjectId).toBe('b');
  });

  it('dự án khởi động (--project) lỗi validate → exit 2', async () => {
    const dir = await makeWorkspace(['a']);
    await mkdir(join(dir, 'bad', 'tags'), { recursive: true });
    await writeFile(
      join(dir, 'bad', 'vcs.project.yaml'),
      'schemaVersion: 1\nname: Bad\ncontrollers: []\n',
      'utf8',
    );
    await writeFile(
      join(dir, 'bad', 'tags', 'tags.yaml'),
      'tags:\n  - name: X\n    type: WrongType\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n',
      'utf8',
    );
    expect(await serveCommand(dir, { project: 'bad', silent: true })).toBe(2);
  });

  it('lastOpened lỗi validate → exit 2 (không im lặng chạy không dự án)', async () => {
    const dir = await makeWorkspace(['a']);
    await mkdir(join(dir, 'bad', 'tags'), { recursive: true });
    await writeFile(
      join(dir, 'bad', 'vcs.project.yaml'),
      'schemaVersion: 1\nname: Bad\ncontrollers: []\n',
      'utf8',
    );
    await writeFile(
      join(dir, 'bad', 'tags', 'tags.yaml'),
      'tags:\n  - name: X\n    type: WrongType\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n',
      'utf8',
    );
    new WorkspaceService(dir).touchOpened('bad');
    expect(await serveCommand(dir, { silent: true })).toBe(2);
  });

  it('serve project trực tiếp giữ nguyên: kind project, banner project', async () => {
    const handle = await startServe(HELLO_TAGS, { port: '0', silent: true });
    handles.push(handle);
    expect(handle.kind).toBe('project');
    expect(handle.currentProjectId).toBe('hello-tags');
    expect(handle.banner).toContain('(project: Hello Tags)');
  });
});
