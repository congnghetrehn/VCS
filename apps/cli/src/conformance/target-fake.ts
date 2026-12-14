// Target fake + builtin cho conformance — @vcs/cli (M5 §10.3, P5.9a).
// Fake đi qua đúng đường live: FakeBridgeAgent (SoftPlc thật) trên TCP +
// BridgeClient VBP/1 lockstep — không tắt đường trong tiến trình. Report
// ghi rõ target fake KHÔNG phải bằng chứng PLCSIM (A3). Fake agent là
// fixture test-only của @vcs/comms (không export); CLI import thẳng đường
// dẫn fixture như integration test P5.2 — depcheck không ép test fixtures,
// và `--target fake` chỉ dùng ở T1/dev.

import { BridgeClient, symTypeTagForValue } from '@vcs/comms';
import { SoftPlc, buildTagAddressMap, dbNumbersForProgram, symbolicDbsFromProgram } from '@vcs/runtime-iec';
import { FakeBridgeAgent } from '../../../../packages/comms/test/fixtures/fake-bridge-agent.js';
import { compileExperiment, interfaceTags } from './load.js';
import type { ConformanceTarget } from './runner.js';
import type { ConformanceValue, LoadedExperiment } from './schema.js';

const FAKE_SECRET = 'fake-secret';

/**
 * Target builtin: SoftPlc trong tiến trình — chỉ để `--compare builtin`
 * lấy trace tham chiếu, không phải target đo.
 */
export class BuiltinTarget implements ConformanceTarget {
  readonly kind = 'fake' as const;
  readonly label = 'builtin (SoftPlc)';
  readonly version = 'builtin';
  readonly instance = 'builtin';
  readonly capabilities: readonly string[] = ['OB35'];
  #plc: SoftPlc | undefined;
  #scanMs = 10;
  #scan = 0;
  #prevFaultCounts = new Map<string, number>();

  prepare(exp: LoadedExperiment): Promise<void> {
    const program = compileExperiment(exp);
    const registry = symbolicDbsFromProgram(program, dbNumbersForProgram(program));
    const tagMap = buildTagAddressMap(interfaceTags(exp.def), { symbolicDbs: registry });
    this.#scanMs = exp.def.scenario.scanMs;
    this.#scan = 0;
    this.#prevFaultCounts = new Map();
    this.#plc = new SoftPlc(program, tagMap, { id: 'PLC1', scanPeriodMs: this.#scanMs });
    this.#plc.start();
    return Promise.resolve();
  }

  setTags(values: Readonly<Record<string, ConformanceValue>>): Promise<void> {
    const plc = this.#requirePlc();
    for (const [name, value] of Object.entries(values)) {
      plc.write(`Exp_IO.${name}`, value);
    }
    return Promise.resolve();
  }

  stepScan(observe: readonly string[]): Promise<{ values: Record<string, ConformanceValue>; faults: string[] }> {
    const plc = this.#requirePlc();
    plc.step(this.#scan * this.#scanMs, this.#scanMs);
    this.#scan++;
    const values: Record<string, ConformanceValue> = {};
    for (const name of observe) {
      values[name] = plc.read(`Exp_IO.${name}`);
    }
    // Fault mới trong scan này (delta count so với scan trước).
    const faults: string[] = [];
    for (const f of plc.getDiagnostics().faults) {
      const prev = this.#prevFaultCounts.get(f.code) ?? 0;
      if (f.count > prev) faults.push(f.code);
      this.#prevFaultCounts.set(f.code, f.count);
    }
    return Promise.resolve({ values, faults });
  }

  close(): Promise<void> {
    this.#plc?.stop();
    this.#plc = undefined;
    return Promise.resolve();
  }

  #requirePlc(): SoftPlc {
    if (this.#plc === undefined) throw new Error('builtin target chưa prepare thí nghiệm');
    return this.#plc;
  }
}

/**
 * Target fake: mỗi thí nghiệm một instance mới trên FakeBridgeAgent với
 * chương trình đã compile của thí nghiệm; lái qua BridgeClient.step
 * (lockstep VBP/1) + tagsWrite/tagsRead. Fault trong scan không đi qua
 * VBP/1 — fake lấy từ SoftPlc của instance qua fixture (chỉ T1; live
 * P5.9b fault suy từ trạng thái instance/report, xem target-plcsim).
 */
export class FakeTarget implements ConformanceTarget {
  readonly kind = 'fake' as const;
  readonly label = 'fake (SoftPlc) — KHÔNG phải bằng chứng PLCSIM';
  readonly version = 'fake';
  readonly instance: string;
  readonly capabilities: readonly string[] = ['OB35'];
  readonly #agent = new FakeBridgeAgent({ secret: FAKE_SECRET });
  #client: BridgeClient | undefined;
  #currentId: string | undefined;
  #counter = 0;
  #prevFaultCounts = new Map<string, number>();

  constructor(instance = 'VCS_CONF_FAKE') {
    this.instance = instance;
  }

  async prepare(exp: LoadedExperiment): Promise<void> {
    const program = compileExperiment(exp);
    this.#agent.setProgram(program, interfaceTags(exp.def));
    this.#prevFaultCounts = new Map();
    const client = await this.#ensureClient();
    if (this.#currentId !== undefined) {
      await client.instanceDestroy(this.#currentId).catch(() => undefined);
    }
    this.#counter++;
    this.#currentId = `${this.instance}_${String(this.#counter)}`;
    await client.instanceCreate(this.#currentId, exp.def.scenario.scanMs);
    await client.instancePowerOn(this.#currentId);
    await client.instanceRun(this.#currentId);
  }

  async setTags(values: Readonly<Record<string, ConformanceValue>>): Promise<void> {
    const client = await this.#ensureClient();
    const writes: Record<string, ConformanceValue> = {};
    for (const [name, value] of Object.entries(values)) {
      writes[`Exp_IO.${name}`] = value;
    }
    await client.tagsWrite(this.#requireInstance(), writes);
  }

  async stepScan(
    observe: readonly string[],
  ): Promise<{ values: Record<string, ConformanceValue>; faults: string[] }> {
    const client = await this.#ensureClient();
    const id = this.#requireInstance();
    // STEP lockstep 1 cycle; writes rỗng (input đã đặt qua tagsWrite).
    await client.step(id, 1, []);
    const read = await client.tagsRead(id, observe.map((n) => `Exp_IO.${n}`));
    const values: Record<string, ConformanceValue> = {};
    for (const name of observe) {
      const v = read.get(`Exp_IO.${name}`);
      if (v === undefined) throw new Error(`fake agent không trả tag Exp_IO.${name}`);
      values[name] = v;
    }
    return { values, faults: this.#scanFaults(id) };
  }

  async close(): Promise<void> {
    this.#client?.close();
    this.#client = undefined;
    await this.#agent.close();
  }

  /** Fault mới trong scan — delta count từ SoftPlc của fake instance (T1). */
  #scanFaults(id: string): string[] {
    const faults: string[] = [];
    for (const f of this.#agent.getInstanceFaults(id)) {
      const prev = this.#prevFaultCounts.get(f.code) ?? 0;
      if (f.count > prev) faults.push(f.code);
      this.#prevFaultCounts.set(f.code, f.count);
    }
    return faults;
  }

  async #ensureClient(): Promise<BridgeClient> {
    if (this.#client !== undefined) return this.#client;
    const port = await this.#agent.listen(0);
    const client = new BridgeClient({
      host: '127.0.0.1',
      port,
      clientId: 'vcs-conformance',
      token: FAKE_SECRET,
    });
    await client.connect();
    this.#client = client;
    return client;
  }

  #requireInstance(): string {
    if (this.#currentId === undefined) throw new Error('fake target chưa prepare thí nghiệm');
    return this.#currentId;
  }
}

/** VbpSymValue cho một tag giao diện (dùng khi STEP kèm writes). */
export function symWrite(name: string, type: string | undefined, value: ConformanceValue) {
  return { name: `Exp_IO.${name}`, typeTag: symTypeTagForValue(type, value), value };
}
