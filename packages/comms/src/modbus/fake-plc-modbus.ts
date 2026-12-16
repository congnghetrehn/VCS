// Fake PLC Modbus — fixture cho test vòng kín (@vcs/comms, M4 §9, P4.3).
// KHÔNG dùng trong runtime. PLC giả chạy logic FB_Motor (như
// FakeMotorController trong testkit) nhưng trao đổi qua Modbus TCP thật:
// TagBroker + ModbusTcpServer trên bundle riêng (controller PLC2, không plant,
// không controller adapter — scan do test điều khiển qua `scan()`).
// Mapping dùng `adapterTableForTag` nên địa chỉ khớp adapter.
// Giới hạn (như testkit): phương trình FB_Motor viết lại bằng TypeScript
// (đã đối chiếu từng dòng với FB_Motor.scl); TON dùng thời gian scan truyền
// vào (sim time của test, không phải wall time).

import { createTagCatalog, type ProjectConfig, type TagDef, type TagValue } from '@vcs/schemas';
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
import { ModbusTcpServer } from './server.js';
import { defaultModbusServerConfig } from './config.js';
import {
  adapterTableForTag,
  buildModbusMapping,
  type ModbusMapping,
} from './mapping.js';

/**
 * Tag I/Q của demo motor-interlock (examples/motor-interlock/tags/tags.yaml),
 * controller đổi thành PLC2 (phía fake PLC). Không đặt `initial` — test đặt
 * tường minh qua phía sim (đi qua adapter) hoặc `setInput`.
 */
export const FAKE_PLC_MOTOR_TAGS: TagDef[] = [
  { name: 'START_PB', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC2', signal: { kind: 'DI' } },
  { name: 'STOP_OK', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC2', signal: { kind: 'DI' } },
  { name: 'OVL_OK', type: 'Bool', area: 'I', address: '%I0.2', controller: 'PLC2', signal: { kind: 'DI' } },
  { name: 'PERM', type: 'Bool', area: 'I', address: '%I0.3', controller: 'PLC2', signal: { kind: 'DI' } },
  { name: 'RUN_FB', type: 'Bool', area: 'I', address: '%I0.4', controller: 'PLC2', signal: { kind: 'DI' } },
  { name: 'RESET_PB', type: 'Bool', area: 'I', address: '%I0.5', controller: 'PLC2', signal: { kind: 'DI' } },
  { name: 'RUN_CMD', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC2', signal: { kind: 'DO' } },
  { name: 'FAULT_LAMP', type: 'Bool', area: 'Q', address: '%Q0.1', controller: 'PLC2', signal: { kind: 'DO' } },
];

export class FakePlcModbus {
  readonly #scanPeriodMs: number;
  #tags: TagDB | undefined;
  #handles = new Map<string, TagHandle>();
  #broker: TagBroker | undefined;
  #server: ModbusTcpServer | undefined;
  #mapping: ModbusMapping | undefined;
  #sSeal = false;
  #qFault = false;
  #prevStart = false;
  #fbTimerSince: number | null = null;
  #lastScanTimeMs: number | null = null;
  #accMs = 0;
  #scanCount = 0;

  constructor(opts?: { scanPeriodMs?: number }) {
    if (opts?.scanPeriodMs !== undefined && (!Number.isInteger(opts.scanPeriodMs) || opts.scanPeriodMs < 1)) {
      throw new RangeError(`FakePlcModbus: scanPeriodMs phải là số nguyên ≥ 1, nhận ${String(opts.scanPeriodMs)}`);
    }
    this.#scanPeriodMs = opts?.scanPeriodMs ?? 10;
  }

  get port(): number {
    return this.#server?.port ?? 0;
  }

  get mapping(): ModbusMapping | undefined {
    return this.#mapping;
  }

  get scanCount(): number {
    return this.#scanCount;
  }

  /** Dựng bundle + broker + server, bind cổng do OS cấp; trả về cổng. */
  async start(): Promise<number> {
    const clock = new ManualClock();
    const tags = new TagDB(FAKE_PLC_MOTOR_TAGS, clock);
    const io = new TagDbIoBus(tags);
    const sim = new SimulationOrchestrator(tags, clock, io, { stepMs: 10, seed: 1 });
    const config: ProjectConfig = {
      schemaVersion: 1,
      name: 'Fake PLC Modbus',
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
    const serverCfg = {
      ...defaultModbusServerConfig('fake-plc', 'PLC2'),
      port: 0,
      autoMap: { include: '*', memory: false },
    };
    const built = buildModbusMapping(broker.list(), serverCfg, undefined, { tableFor: adapterTableForTag });
    if (!built.ok) {
      throw new Error(`FakePlcModbus: mapping lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`);
    }
    const server = new ModbusTcpServer({ broker, mapping: built.mapping, config: serverCfg });
    await server.start();
    this.#tags = tags;
    for (const t of FAKE_PLC_MOTOR_TAGS) {
      this.#handles.set(t.name, tags.handle(t.name) as TagHandle);
    }
    this.#broker = broker;
    this.#server = server;
    this.#mapping = built.mapping;
    return server.port;
  }

  async stop(): Promise<void> {
    if (this.#server !== undefined) await this.#server.stop();
    this.#broker?.stop();
    this.#server = undefined;
    this.#broker = undefined;
    this.#tags = undefined;
    this.#mapping = undefined;
  }

  /**
   * Ghi input image của PLC (như người vận hành bấm nút): qua broker nguồn
   * 'gateway' — cùng đường ghi như adapter. Chưa start → lỗi.
   */
  setInput(name: string, value: TagValue): void {
    const broker = this.#broker;
    if (broker === undefined) throw new Error('FakePlcModbus chưa start');
    const r = broker.write(name, value, 'gateway');
    if (!r.ok) throw new Error(`FakePlcModbus.setInput('${name}'): ${r.message}`);
  }

  /** Đọc output image của PLC (RUN_CMD/FAULT_LAMP). */
  readOutput(name: string): TagValue {
    const tags = this.#tags;
    if (tags === undefined) throw new Error('FakePlcModbus chưa start');
    const h = this.#handles.get(name);
    if (h === undefined) throw new Error(`FakePlcModbus: không có tag '${name}'`);
    return tags.get(h);
  }

  /** Đọc input image (để test kiểm tra adapter đã ghi sang PLC chưa). */
  readInput(name: string): TagValue {
    return this.readOutput(name);
  }

  /**
   * Một bước scan FB_Motor (lưới như testkit: scanTime = lastScan +
   * scanPeriodMs, không scan tại T=0 ngay sau start). Đọc input từ TagDB,
   * ghi output bằng source 'plc' (PLC tự ghi output của nó).
   */
  scan(simTimeMs: number, dtMs: number): void {
    if (this.#tags === undefined) throw new Error('FakePlcModbus chưa start');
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
