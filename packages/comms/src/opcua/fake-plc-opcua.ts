// Fake PLC OPC UA — fixture cho test vòng kín (@vcs/comms, M4 §8.3, P4.5).
// KHÔNG dùng trong runtime. PLC giả chạy logic FB_Motor (như FakePlcModbus
// nhưng trao đổi qua OPC UA thật): TagBroker + OpcUaServer trên bundle riêng
// (controller PLC2, không plant, không controller adapter — scan do test điều
// khiển qua `scan()`). Sơ đồ nodeId s7-1500, ns=3.
// Logic FB_Motor sao từ FakePlcModbus (đã đối chiếu từng dòng với
// FB_Motor.scl); TON dùng thời gian scan truyền vào (sim time của test,
// không phải wall time).

import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTagCatalog, type ProjectConfig, type TagValue } from '@vcs/schemas';
import {
  ManualClock,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
  type SimulationBundle,
  type SimulationProject,
  type TagHandle,
} from '@vcs/kernel';
import { FAKE_PLC_MOTOR_TAGS } from '../modbus/fake-plc-modbus.js';
import { defaultOpcUaServerConfig, type OpcUaServerConfig } from './config.js';
import { OpcUaServer } from './server.js';

export { FAKE_PLC_MOTOR_TAGS };

export class FakePlcOpcua {
  readonly #scanPeriodMs: number;
  #tags: TagDB | undefined;
  #handles = new Map<string, TagHandle>();
  #broker: TagBroker | undefined;
  #server: OpcUaServer | undefined;
  #projectDir: string | undefined;
  #sSeal = false;
  #qFault = false;
  #prevStart = false;
  #fbTimerSince: number | null = null;
  #lastScanTimeMs: number | null = null;
  #accMs = 0;
  #scanCount = 0;

  constructor(opts?: { scanPeriodMs?: number }) {
    if (opts?.scanPeriodMs !== undefined && (!Number.isInteger(opts.scanPeriodMs) || opts.scanPeriodMs < 1)) {
      throw new RangeError(`FakePlcOpcua: scanPeriodMs phải là số nguyên ≥ 1, nhận ${String(opts.scanPeriodMs)}`);
    }
    this.#scanPeriodMs = opts?.scanPeriodMs ?? 10;
  }

  /** URL endpoint để adapter nối tới (opc.tcp://127.0.0.1:<port>). */
  get endpointUrl(): string {
    return this.#server?.endpointUrl ?? '';
  }

  get port(): number {
    return this.#server?.port ?? 0;
  }

  get scanCount(): number {
    return this.#scanCount;
  }

  /** Dựng bundle + broker + server, bind cổng do OS cấp (hoặc cổng cho trước); trả về endpoint URL. */
  async start(opts?: { secure?: boolean; port?: number }): Promise<string> {
    const projectDir = await fs.mkdtemp(join(tmpdir(), 'vcs-fake-plc-opcua-'));
    const clock = new ManualClock();
    const tags = new TagDB(FAKE_PLC_MOTOR_TAGS, clock);
    const io = new TagDbIoBus(tags);
    const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
    const config: ProjectConfig = {
      schemaVersion: 1,
      name: 'Fake PLC OPC UA',
      language: 'vi',
      seed: 1,
      simulation: { stepMs: 10, plcScanMs: this.#scanPeriodMs, timeScale: 1, retentiveMBytes: 0 },
      files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
      controllers: [],
    };
    const project: SimulationProject = {
      config,
      tags: FAKE_PLC_MOTOR_TAGS,
      catalog: createTagCatalog(FAKE_PLC_MOTOR_TAGS),
      diagnostics: [],
    };
    const bundle: SimulationBundle = { sim, tags, clock, io, project, controllers: [], diagnostics: [] };
    const broker = new TagBroker(bundle, { now: () => Date.now() });
    // Ghi qua broker chạy ngay (không qua vòng sim — fake PLC không có sim chạy).
    broker.attach({
      post: (cmd) => {
        cmd.run({ T: clock.nowMs(), tags });
      },
      applyIfIdle: () => {},
      isRunning: () => false,
    });
    const cfg: OpcUaServerConfig = {
      ...defaultOpcUaServerConfig('fake-plc-opcua', 'PLC2'),
      port: opts?.port ?? 0,
      nodeIdScheme: 's7-1500',
      namespaceIndex: 3,
      ...(opts?.secure === true
        ? {
            security: {
              policies: ['Basic256Sha256'],
              modes: ['SignAndEncrypt'],
              allowAnonymous: false,
              users: [{ name: 'scada', passwordEnv: 'VCS_FAKE_PLC_PWD' }],
              autoTrustClients: true,
            },
          }
        : {}),
    };
    const server = new OpcUaServer({ broker, config: cfg, projectDir, tagDefs: FAKE_PLC_MOTOR_TAGS });
    await server.start();
    this.#tags = tags;
    for (const t of FAKE_PLC_MOTOR_TAGS) {
      this.#handles.set(t.name, tags.handle(t.name) as TagHandle);
    }
    this.#broker = broker;
    this.#server = server;
    this.#projectDir = projectDir;
    return server.endpointUrl as string;
  }

  async stop(): Promise<void> {
    if (this.#server !== undefined) await this.#server.stop().catch(() => undefined);
    this.#broker?.stop();
    this.#server = undefined;
    this.#broker = undefined;
    this.#tags = undefined;
    if (this.#projectDir !== undefined) {
      await fs.rm(this.#projectDir, { recursive: true, force: true }).catch(() => undefined);
      this.#projectDir = undefined;
    }
  }

  /**
   * Ghi input image của PLC (như người vận hành bấm nút): qua broker nguồn
   * 'gateway' — cùng đường ghi như adapter. Chưa start → lỗi.
   */
  setInput(name: string, value: TagValue): void {
    const broker = this.#broker;
    if (broker === undefined) throw new Error('FakePlcOpcua chưa start');
    const r = broker.write(name, value, 'gateway');
    if (!r.ok) throw new Error(`FakePlcOpcua.setInput('${name}'): ${r.message}`);
  }

  /** Đọc output image của PLC (RUN_CMD/FAULT_LAMP). */
  readOutput(name: string): TagValue {
    const tags = this.#tags;
    if (tags === undefined) throw new Error('FakePlcOpcua chưa start');
    const h = this.#handles.get(name);
    if (h === undefined) throw new Error(`FakePlcOpcua: không có tag '${name}'`);
    return tags.get(h);
  }

  /** Đọc input image (để test kiểm tra adapter đã ghi sang PLC chưa). */
  readInput(name: string): TagValue {
    return this.readOutput(name);
  }

  /**
   * Một bước scan FB_Motor (lưới như FakePlcModbus: scanTime = lastScan +
   * scanPeriodMs, không scan tại T=0 ngay sau start). Đọc input từ TagDB,
   * ghi output bằng source 'plc' (PLC tự ghi output của nó).
   */
  scan(simTimeMs: number, dtMs: number): void {
    if (this.#tags === undefined) throw new Error('FakePlcOpcua chưa start');
    if (dtMs === 0) return;
    let last: number = this.#lastScanTimeMs ?? simTimeMs;
    this.#lastScanTimeMs = last;
    this.#accMs += dtMs;
    const n = Math.floor(this.#accMs / this.#scanPeriodMs);
    for (let k = 0; k < n; k += 1) {
      const scanTime = last + this.#scanPeriodMs;
      this.#scanOnce(scanTime);
      last = scanTime;
    }
    this.#lastScanTimeMs = last;
    this.#accMs -= n * this.#scanPeriodMs;
  }

  #scanOnce(t: number): void {
    const tags = this.#tags as TagDB;
    const get = (name: string): boolean => tags.get(this.#handles.get(name) as TagHandle) === true;
    const set = (name: string, v: boolean): void => {
      tags.set(this.#handles.get(name) as TagHandle, v, 'plc');
    };
    const iStart = get('START_PB');
    const iStopOk = get('STOP_OK');
    const iOverloadOk = get('OVL_OK');
    const iPermissive = get('PERM');
    const iRunFb = get('RUN_FB');
    const iReset = get('RESET_PB');
    // #sStartEdge(CLK := #iStart) — R_TRIG.
    const startEdge = iStart && !this.#prevStart;
    this.#prevStart = iStart;
    // IF #iReset AND #iOverloadOk THEN #qFault := FALSE.
    if (iReset && iOverloadOk) this.#qFault = false;
    // IF #sSeal AND (NOT #iOverloadOk) THEN #qFault := TRUE.
    if (this.#sSeal && !iOverloadOk) this.#qFault = true;
    // #sFbTimer(IN := #sSeal AND (NOT #iRunFb), PT := T#3s).
    const fbIn = this.#sSeal && !iRunFb;
    if (fbIn) {
      if (this.#fbTimerSince === null) this.#fbTimerSince = t;
    } else {
      this.#fbTimerSince = null;
    }
    const fbQ = fbIn && this.#fbTimerSince !== null && t - this.#fbTimerSince >= 3000;
    if (fbQ) this.#qFault = true;
    // IF (NOT #iStopOk) OR (NOT #iPermissive) OR #qFault THEN #sSeal := FALSE.
    if (!iStopOk || !iPermissive || this.#qFault) this.#sSeal = false;
    // IF #sStartEdge.Q AND ... THEN #sSeal := TRUE.
    if (startEdge && iStopOk && iOverloadOk && iPermissive && !this.#qFault) {
      this.#sSeal = true;
    }
    const qRun = this.#sSeal;
    // OB1: RUN_CMD := qRun; FAULT_LAMP := qFault.
    set('RUN_CMD', qRun);
    set('FAULT_LAMP', this.#qFault);
    this.#scanCount += 1;
  }
}
