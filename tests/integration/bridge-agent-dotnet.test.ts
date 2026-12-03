// Test chéo ngôn ngữ: BridgeClient (TS) ↔ Bridge Agent .NET thật (Fake backend).
// Agent .NET được build + chạy thật trong test (spawn `dotnet <dll>`), không phải
// fake TS — kiểm chứng VBP/1 khớp từng byte giữa hai phía (OQ-427).
// Bỏ qua khi không có `dotnet` (VM không SDK / máy không cài .NET):
// CI Windows (job dotnet-test) luôn có dotnet nên test này chạy ở đó.
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BridgeClient, type VbpSymValue } from '@vcs/comms';

function findDotnet(): string | undefined {
  const candidates: string[] = [];
  const pathVar = process.env['PATH'] ?? '';
  for (const dir of pathVar.split(process.platform === 'win32' ? ';' : ':')) {
    if (dir) candidates.push(join(dir, process.platform === 'win32' ? 'dotnet.exe' : 'dotnet'));
  }
  const home = process.env['HOME'] ?? process.env['USERPROFILE'] ?? '';
  if (home) candidates.push(join(home, '.dotnet', 'dotnet'));
  if (process.platform === 'win32') {
    candidates.push('C:\\Program Files\\dotnet\\dotnet.exe');
  }
  for (const c of candidates) {
    try {
      if (existsSync(c)) return c;
    } catch {
      // Bỏ qua entry lỗi.
    }
  }
  return undefined;
}

const dotnet = findDotnet();
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const agentCsproj = join(repoRoot, 'tools', 'bridge-agent', 'VCS.Bridge.Agent', 'VCS.Bridge.Agent.csproj');
const agentDll = join(
  repoRoot,
  'tools',
  'bridge-agent',
  'VCS.Bridge.Agent',
  'bin',
  'Release',
  'net8.0',
  'VCS.Bridge.Agent.dll',
);

describe.skipIf(!dotnet)('bridge-agent-dotnet (.NET agent ↔ TS client)', () => {
  let agent: ChildProcessWithoutNullStreams | undefined;
  let tmpDir = '';
  let port = 0;
  let client: BridgeClient | undefined;

  function mustClient(): BridgeClient {
    if (client === undefined) throw new Error('BridgeClient chưa nối (beforeAll chưa chạy xong)');
    return client;
  }

  beforeAll(async () => {
    if (!dotnet) return;
    const env = {
      ...process.env,
      DOTNET_CLI_TELEMETRY_OPTOUT: '1',
      DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1',
      // VM Linux: socket dual-mode IPv6 của .NET nối ::ffff:127.0.0.1 bị
      // sandbox chuyển ra egress proxy — ép IPv4 để loopback hoạt động.
      DOTNET_SYSTEM_NET_DISABLEIPV6: 'true',
    };
    execFileSync(dotnet, ['build', agentCsproj, '-f', 'net8.0', '-c', 'Release', '--nologo', '-v', 'q'], {
      env,
      timeout: 240_000,
      stdio: 'pipe',
    });
    tmpDir = mkdtempSync(join(tmpdir(), 'vcs-bridge-agent-'));
    const configPath = join(tmpDir, 'bridge-agent.json');
    writeFileSync(
      configPath,
      JSON.stringify({
        listenHost: '127.0.0.1',
        listenPort: 0,
        backend: 'fake',
        commandTimeoutMs: 5000,
        tokenEnv: 'VCS_BRIDGE_TEST_TOKEN_DOES_NOT_EXIST',
      }),
    );
    agent = spawn(dotnet, [agentDll, '--config', configPath], { env });
    let stdout = '';
    let stderr = '';
    agent.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
    });
    agent.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
    });
    port = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`agent .NET không lên trong 30 s. stdout: ${stdout} stderr: ${stderr}`));
      }, 30_000);
      const onData = (): void => {
        const m = /listening on 127\.0\.0\.1:(\d+)/.exec(stdout);
        if (m) {
          clearTimeout(timer);
          resolve(Number(m[1]));
        }
      };
      agent?.stdout.on('data', onData);
      agent?.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`agent .NET thoát sớm (mã ${String(code)}). stdout: ${stdout} stderr: ${stderr}`));
      });
    });
    client = new BridgeClient({ host: '127.0.0.1', port, clientId: 'vcs-integration' });
    await client.connect();
  }, 300_000);

  afterAll(async () => {
    try {
      client?.close();
    } catch {
      // Bỏ qua lỗi đóng client.
    }
    if (agent && !agent.killed) {
      agent.kill();
      await new Promise<void>((resolve) => {
        agent?.once('exit', () => {
          resolve();
        });
        setTimeout(resolve, 5000);
      });
    }
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  });

  it('manager.info trả fake/vbp/1', async () => {
    const c = mustClient();
    const info = await c.managerInfo();
    expect(info.backend).toBe('fake');
    expect(info.apiVersion).toBe('vbp/1');
    expect(info.agentVersion.length).toBeGreaterThan(0);
  });

  it('vòng đời instance qua wire', async () => {
    const c = mustClient();
    const id = await c.instanceCreate('plc-dotnet-1', 10);
    expect(id).toBe('plc-dotnet-1');
    const created = await c.instanceState('plc-dotnet-1');
    expect(created.state).toBe('created');
    expect(created.virtualTimeNs).toBe('0');
    expect(created.scanCount).toBe(0);

    await c.instancePowerOn('plc-dotnet-1');
    expect((await c.instanceState('plc-dotnet-1')).state).toBe('stopped');
    await c.instanceRun('plc-dotnet-1');
    expect((await c.instanceState('plc-dotnet-1')).state).toBe('running');

    const list = await c.instanceList();
    expect(list.some((i) => i.id === 'plc-dotnet-1')).toBe(true);

    await c.instanceDestroy('plc-dotnet-1');
    await expect(c.instanceState('plc-dotnet-1')).rejects.toMatchObject({ code: 'BRG-E012' });
  });

  it('io.exchange + step chạy latch + counter', async () => {
    const c = mustClient();
    await c.instanceCreate('plc-dotnet-2', 10);
    await c.instancePowerOn('plc-dotnet-2');
    await c.instanceRun('plc-dotnet-2');

    const layout = await c.ioLayout('plc-dotnet-2');
    expect(layout.inputBytes).toBe(1);
    expect(layout.outputBytes).toBe(1);

    const exchanged = await c.exchangeIo('plc-dotnet-2', new Uint8Array([0x01]));
    expect(Array.from(exchanged.input)).toEqual([0x01]);
    expect(Array.from(exchanged.output)).toEqual([0x00]);

    // IN_START đã bật qua ảnh → 1 scan: RUN=true, CNT=1, virtualTime 10 ms.
    const stepped = await c.step('plc-dotnet-2', 1, []);
    expect(stepped.virtualTimeNs).toBe(10_000_000n);
    expect(stepped.reads).toEqual([]);
    const values = await c.tagsRead('plc-dotnet-2', ['RUN', 'CNT']);
    expect(values.get('RUN')).toBe(true);
    expect(values.get('CNT')).toBe(1);
    expect(await c.timeGetSystemTime()).toBe(10_000_000n);
    await c.instanceDestroy('plc-dotnet-2');
  });

  it('step với writes symbolic + đọc lại sau scan', async () => {
    const c = mustClient();
    await c.instanceCreate('plc-dotnet-3', 10);
    await c.instancePowerOn('plc-dotnet-3');
    await c.instanceRun('plc-dotnet-3');
    const writes: VbpSymValue[] = [{ name: 'IN_START', typeTag: 0, value: true }];
    const stepped = await c.step('plc-dotnet-3', 2, writes);
    expect(stepped.virtualTimeNs).toBe(20_000_000n);
    expect(stepped.reads).toHaveLength(1);
    expect(stepped.reads[0]?.name).toBe('IN_START');
    expect(stepped.reads[0]?.value).toBe(true);
    const values = await c.tagsRead('plc-dotnet-3', ['RUN', 'CNT']);
    expect(values.get('RUN')).toBe(true);
    expect(values.get('CNT')).toBe(2);
    await c.instanceDestroy('plc-dotnet-3');
  });

  it('tags + mem read/write vòng tròn', async () => {
    const c = mustClient();
    await c.instanceCreate('plc-dotnet-4', 10);
    await c.instancePowerOn('plc-dotnet-4');
    await c.instanceRun('plc-dotnet-4');
    await c.tagsWrite('plc-dotnet-4', { CNT: 42 });
    expect(await c.memRead('plc-dotnet-4', 'CNT')).toBe(42);
    await c.memWrite('plc-dotnet-4', 'CNT', 7);
    expect((await c.tagsRead('plc-dotnet-4', ['CNT'])).get('CNT')).toBe(7);
    await c.instanceDestroy('plc-dotnet-4');
  });

  it('lỗi: instance lạ E012, tag lạ E013, sai kiểu E014', async () => {
    const c = mustClient();
    await c.instanceCreate('plc-dotnet-5', 10);
    await expect(c.instanceState('khong-co')).rejects.toMatchObject({ code: 'BRG-E012' });
    await expect(c.tagsRead('plc-dotnet-5', ['KHONG_CO'])).rejects.toMatchObject({ code: 'BRG-E013' });
    await expect(c.tagsWrite('plc-dotnet-5', { CNT: 1.5 })).rejects.toMatchObject({ code: 'BRG-E014' });
    await expect(c.tagsWrite('plc-dotnet-5', { IN_START: 'khong phai bool' })).rejects.toMatchObject({
      code: 'BRG-E014',
    });
    await c.instanceDestroy('plc-dotnet-5');
  });

  it('run khi chưa power-on → BRG-E011', async () => {
    const c = mustClient();
    await c.instanceCreate('plc-dotnet-6', 10);
    await expect(c.instanceRun('plc-dotnet-6')).rejects.toMatchObject({ code: 'BRG-E011' });
    await c.instanceDestroy('plc-dotnet-6');
  });
});
