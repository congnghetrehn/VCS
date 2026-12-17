// Lệnh `vcs bridge ping|info|instances|run|stop|reset` — @vcs/cli
// (M5 §11.1, OQ-462 B6). Bọc BridgeClient (VBP/1) hiện có: nối agent,
// chạy một lệnh, đóng kết nối. Token HMAC từ --token hoặc env
// VCS_BRIDGE_TOKEN (không log token, §12).
// Exit: 0 ok, 2 lỗi nối/agent, 3 sai tham số.

import { BridgeClient, type BridgeInstanceInfo, type BridgeManagerInfo } from '@vcs/comms';

export interface BridgeCommandOptions {
  endpoint?: string;
  instance?: string;
  token?: string;
  json?: boolean;
}

/** Phần BridgeClient lệnh này dùng — tiêm được cho test. */
export interface BridgeCliClient {
  connect(): Promise<void>;
  close(): void;
  managerInfo(): Promise<BridgeManagerInfo>;
  instanceList(): Promise<BridgeInstanceInfo[]>;
  instanceRun(id: string): Promise<void>;
  instanceStop(id: string): Promise<void>;
  instanceReset(id: string): Promise<void>;
  instanceState(id: string): Promise<BridgeInstanceInfo>;
}

export interface BridgeCommandDeps {
  createClient?: (host: string, port: number, token: string | undefined) => BridgeCliClient;
}

const ACTIONS = ['ping', 'info', 'instances', 'run', 'stop', 'reset'] as const;
export type BridgeAction = (typeof ACTIONS)[number];

function parseEndpoint(raw: string): { host: string; port: number } | undefined {
  const match = /^tcp:\/\/([^:/]+):(\d+)$/.exec(raw.trim());
  if (match === null) return undefined;
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  return { host: match[1] as string, port };
}

export async function bridgeCommand(
  action: string | undefined,
  opts: BridgeCommandOptions = {},
  deps: BridgeCommandDeps = {},
): Promise<number> {
  if (action === undefined || !(ACTIONS as readonly string[]).includes(action)) {
    console.error(`vcs bridge: hành động phải là ${ACTIONS.join('|')} (nhận '${action ?? ''}')`);
    return 3;
  }
  const act = action as BridgeAction;
  const endpoint = parseEndpoint(opts.endpoint ?? 'tcp://127.0.0.1:4850');
  if (endpoint === undefined) {
    console.error(`vcs bridge: --endpoint phải dạng tcp://host:port (nhận '${opts.endpoint ?? ''}')`);
    return 3;
  }
  if ((act === 'run' || act === 'stop' || act === 'reset') && (opts.instance === undefined || opts.instance === '')) {
    console.error(`vcs bridge ${act}: thiếu --instance <id>`);
    return 3;
  }
  const token = opts.token ?? process.env['VCS_BRIDGE_TOKEN'];
  const createClient =
    deps.createClient ??
    ((host: string, port: number, tok: string | undefined) =>
      new BridgeClient({ host, port, ...(tok !== undefined ? { token: tok } : {}) }));
  const client = createClient(endpoint.host, endpoint.port, token);
  try {
    await client.connect();
    if (act === 'ping' || act === 'info') {
      const info = await client.managerInfo();
      if (opts.json === true) console.log(JSON.stringify({ ok: true, endpoint: opts.endpoint ?? 'tcp://127.0.0.1:4850', info }, null, 2));
      else {
        console.log(
          `bridge ${act}: OK — agent ${info.agentVersion}, backend ${info.backend}, API ${info.apiVersion}` +
            (info.plcsimRuntimeVersion !== undefined ? `, PLCSIM runtime ${info.plcsimRuntimeVersion}` : ''),
        );
      }
      return 0;
    }
    if (act === 'instances') {
      const instances = await client.instanceList();
      if (opts.json === true) console.log(JSON.stringify({ instances }, null, 2));
      else if (instances.length === 0) console.log('bridge instances: (không có instance nào)');
      else {
        for (const i of instances) {
          console.log(`${i.id}\t${i.state}\tscan ${String(i.scanCount)}${i.adopted ? '\tadopted' : ''}`);
        }
      }
      return 0;
    }
    const id = opts.instance as string;
    if (act === 'run') await client.instanceRun(id);
    else if (act === 'stop') await client.instanceStop(id);
    else await client.instanceReset(id);
    const state = await client.instanceState(id);
    if (opts.json === true) console.log(JSON.stringify({ ok: true, action: act, instance: state }, null, 2));
    else console.log(`bridge ${act}: instance '${id}' → ${state.state} (scan ${String(state.scanCount)})`);
    return 0;
  } catch (err) {
    console.error(`vcs bridge ${act}: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  } finally {
    client.close();
  }
}
