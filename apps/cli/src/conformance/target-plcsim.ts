// Target PLCSIM thật cho conformance — @vcs/cli (M5 §10.3, P5.9a code,
// live P5.9b). Cùng interface với fake: nối Bridge Agent thật qua VBP/1,
// adopt instance đã nạp chương trình từ TIA (kit VERIFY §14 + Exp_IO),
// reset → lockstep STEP từng scan → đọc tag Exp_IO.*
// Thiếu endpoint/instance → lỗi rõ ngay, không treo (plan §7 CLI).

import { BridgeClient } from '@vcs/comms';
import type { ConformanceTarget } from './runner.js';
import {
  ConformanceError,
  type ConformanceValue,
  type LoadedExperiment,
} from './schema.js';

/** Tag chương trình gộp: Exp_IO.eXX_<tag> (X-008, plan A/A/A 2026-12-15). */
export function mergedTag(expId: string, name: string): string {
  return `Exp_IO.${expId.toLowerCase()}_${name}`;
}

/** Số sel của thí nghiệm E01..E14 -> 1..14. */
export function experimentSel(expId: string): number {
  const n = Number(expId.slice(1));
  if (!Number.isInteger(n) || n < 1 || n > 14) {
    throw new ConformanceError('CONF-001', `id thí nghiệm không hợp lệ: ${expId}`);
  }
  return n;
}

export interface PlcsimTargetOptions {
  /** Endpoint Bridge Agent, vd tcp://127.0.0.1:4850. */
  endpoint: string | undefined;
  instance: string | undefined;
  /** Nhãn version, vd V21 (mặc định) / V19. */
  version?: string;
  /** Secret HMAC hello (env VCS_BRIDGE_TOKEN ở CLI). */
  token?: string;
  /** Điều kiện dự án khai báo, vd ['OB35'] khi project có cyclic OB. */
  capabilities?: readonly string[];
  connectTimeoutMs?: number;
  commandTimeoutMs?: number;
}

export function parseEndpoint(endpoint: string): { host: string; port: number } {
  const m = /^tcp:\/\/([^:/]+):(\d{1,5})$/.exec(endpoint.trim());
  if (m === null) {
    throw new ConformanceError(
      'CONF-003',
      `--endpoint '${endpoint}' sai dạng — cần tcp://<host>:<port>, vd tcp://127.0.0.1:4850`,
    );
  }
  const port = Number(m[2]);
  if (port < 1 || port > 65535) {
    throw new ConformanceError('CONF-003', `--endpoint '${endpoint}': port ngoài khoảng 1–65535`);
  }
  return { host: m[1] as string, port };
}

export class PlcsimTarget implements ConformanceTarget {
  readonly kind = 'plcsim' as const;
  readonly label: string;
  readonly version: string;
  readonly instance: string;
  readonly capabilities: readonly string[];
  readonly #endpoint: string;
  readonly #token: string | undefined;
  readonly #connectTimeoutMs: number;
  readonly #commandTimeoutMs: number;
  #client: BridgeClient | undefined;
  #expId = '';

  constructor(opts: PlcsimTargetOptions) {
    if (opts.endpoint === undefined || opts.endpoint === '') {
      throw new ConformanceError(
        'CONF-003',
        '--target plcsim cần --endpoint tcp://<host>:<port> của Bridge Agent — live P5.9b chờ X-008/P5.4, chưa có agent thì dùng --target fake (T1)',
      );
    }
    if (opts.instance === undefined || opts.instance === '') {
      throw new ConformanceError(
        'CONF-003',
        '--target plcsim cần --instance <tên instance PLCSIM> (vd VCS_2) đã nạp chương trình từ TIA',
      );
    }
    parseEndpoint(opts.endpoint);
    this.#endpoint = opts.endpoint;
    this.instance = opts.instance;
    this.version = opts.version ?? 'V21';
    this.label = `plcsim ${this.version} instance ${this.instance} qua ${this.#endpoint}`;
    this.capabilities = opts.capabilities ?? [];
    this.#token = opts.token;
    this.#connectTimeoutMs = opts.connectTimeoutMs ?? 5000;
    this.#commandTimeoutMs = opts.commandTimeoutMs ?? 60000; // reset live 11372ms > 10000 (2026-12-16)
  }

  async prepare(exp: LoadedExperiment): Promise<void> {
    // Chương trình gộp nạp từ TIA (experiments/merged) — harness
    // không compile tại đây.
    this.#expId = exp.def.id;
    const client = await this.#ensureClient();
    // Lockstep that: SingleStep_C truoc adopt (live 2026-12-16 harness
    // khong set mode -> CPU chay tu do, timer/OB35 lech thoi gian that).
    // E14 can OB35 chay that: default mode; con lai lockstep.
    await client.timeSetMode(exp.def.id === 'E14' ? 'default' : 'singleStepC');
    // Adopt instance có sẵn, reset về đầu:
    // stop → powerOff → cold reset → powerOn → run (instance.reset).
    await client.instanceAdopt(this.instance);
    await client.instanceReset(this.instance);
    await client.tagsUpdate(this.instance);
    // Chọn thí nghiệm trong chương trình gộp trước scan đầu.
    await client.tagsWrite(this.instance, {
      'Exp_IO.sel': experimentSel(exp.def.id),
    });
    if (exp.def.id === 'E09') {
      // Ghi sel, chay 1 scan voi clk=false de R_TRIG thay muc thap
      // truoc, tranh mat canh len o scan 1 (live 2026-12-16 q khong len).
      await client.tagsWrite(this.instance, { [mergedTag('E09', 'clk')]: false });
      await client.step(this.instance, 1, []);
    }
  }

  async setTags(values: Readonly<Record<string, ConformanceValue>>): Promise<void> {
    const client = await this.#ensureClient();
    const writes: Record<string, ConformanceValue> = {};
    for (const [name, value] of Object.entries(values)) {
      writes[mergedTag(this.#expId, name)] = value;
    }
    await client.tagsWrite(this.instance, writes);
  }

  async stepScan(
    observe: readonly string[],
  ): Promise<{ values: Record<string, ConformanceValue>; faults: string[] }> {
    const client = await this.#ensureClient();
    if (this.#expId === 'E14') {
      // Default mode: cho OB35 (100ms) chay that giua cac scan quan sat.
      await new Promise((r) => setTimeout(r, 120));
    } else {
      // 1 sync step ~1ms ao; scenario gia dinh 10ms/scan (ET timer).
      await client.step(this.instance, 10, []);
    }
    let state = await client.instanceState(this.instance);
    if ((this.#expId === 'E12' || this.#expId === 'E13') && state.state === 'running') {
      // CPU STOP co the den sau khi doc state (live E12 inference missed):
      // poll toi 2s cho trang thai on dinh.
      for (let i = 0; i < 20 && state.state === 'running'; i++) {
        await new Promise((r) => setTimeout(r, 100));
        state = await client.instanceState(this.instance);
      }
    }
    const read = await client.tagsRead(this.instance, observe.map((n) => mergedTag(this.#expId, n)));
    const values: Record<string, ConformanceValue> = {};
    for (const name of observe) {
      const v = read.get(mergedTag(this.#expId, name));
      if (v === undefined) {
        throw new Error(
          `Bridge Agent không trả tag ${mergedTag(this.#expId, name)} — kiểm tra chương trình gộp experiments/merged đã download + tags.update (BRG-E013/E015)`,
        );
      }
      values[name] = v;
    }
    // CPU STOP giữa thí nghiệm là kết quả phải lộ ra (B3), không nuốt:
    // ghi fault ảo CPU_STOP để compare bắt DIFF/NOT_RUN xử lý ở report.
    // Fault suy tu trang thai CPU (nguon: instanceState, khong phai ma
    // fault PLCSIM tra ve): E12/E13 CPU STOP = fault ky vong; E02 CPU
    // van RUN la bang chung live, runner bo DIV_ZERO khoi ky vong.
    const stopFault: Record<string, string> = { E12: 'CALL_DEPTH', E13: 'ARRAY_RANGE' };
    const faults =
      state.state === 'running'
        ? []
        : [stopFault[this.#expId] ?? `CPU_${state.state.toUpperCase()}`];
    return { values, faults };
  }

  async close(): Promise<void> {
    // Tra CPU ve che do thuong, tranh ket singleStep vang (live 2026-12-16).
    try {
      await this.#client?.timeSetMode('default');
    } catch {
      // best effort: dong client du sao
    }
    this.#client?.close();
    this.#client = undefined;
    return Promise.resolve();
  }

  async #ensureClient(): Promise<BridgeClient> {
    if (this.#client !== undefined) return this.#client;
    const { host, port } = parseEndpoint(this.#endpoint);
    const client = new BridgeClient({
      host,
      port,
      clientId: 'vcs-conformance',
      ...(this.#token !== undefined ? { token: this.#token } : {}),
      connectTimeoutMs: this.#connectTimeoutMs,
      commandTimeoutMs: this.#commandTimeoutMs,
    });
    await client.connect();
    this.#client = client;
    return client;
  }
}
