// Testkit cho test executor — CHỈ dùng trong file *.test.ts (như
// expr/fixtures.ts: không export từ index.ts).
//
// Fake controller cài đặt đúng phương trình FB_Motor + OB1 của demo
// `examples/motor-interlock` (plc/FB_Motor.scl, plc/OB1.scl), với lưới scan
// như SoftPlc (`scanTime = lastScan + scanPeriodMs`, không scan tại T=0
// ngay sau start). Plant dùng model thật `motor_dol` (M01) qua
// plantExtension — vòng kín plant + controller là thật, chỉ PLC là fake.
//
// Giới hạn có chủ ý của fake (ghi rõ để không ai tưởng là SoftPlc thật):
// - Không có IR/interpreter: phương trình FB_Motor viết lại bằng TypeScript
//   (đã đối chiếu từng dòng với FB_Motor.scl, xem chú thích trong scan()).
// - `write()` qua introspection chỉ hỗ trợ ref M/DB (ghi vào bộ nhớ M giả);
//   tag I/Q ghi qua TagDB (executor không bao giờ gọi write cho I/Q —
//   `set` I/Q đi qua TagDB post, `set` M/DB đi qua controller.write).
// - `stop()` về 0 các output (mặc định outputsOnStop 'zero' của SoftPlc).
// - TON dùng scanTime như SoftPlc (không phải T của bước orchestrator).
// Tích hợp với SoftPlc thật được kiểm ở demo P3.7 (chạy SCL thật qua CLI).

import { createSimulation, type SimulationBundle, type SimulationExtension } from '@vcs/kernel';
import type { ControllerAdapter, ControllerConfig, ControllerDiagnostics, IoBus, IoPort, SimComponent, TagDB } from '@vcs/kernel';
import { createTagCatalog, type ControllerDef, type TagDef, type TagValue } from '@vcs/schemas';
import { plantExtension } from '@vcs/plant';
import type { ExprType } from '@vcs/expr';
import { createHostResolver, OrchestratorTestHost, type TestHost } from './host.js';

/** Tag I/Q của demo motor-interlock (examples/motor-interlock/tags/tags.yaml). */
export const MOTOR_INTERLOCK_TAGS: TagDef[] = [
  { name: 'START_PB', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'STOP_OK', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'OVL_OK', type: 'Bool', area: 'I', address: '%I0.2', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'PERM', type: 'Bool', area: 'I', address: '%I0.3', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RUN_FB', type: 'Bool', area: 'I', address: '%I0.4', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RESET_PB', type: 'Bool', area: 'I', address: '%I0.5', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RUN_CMD', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
  { name: 'FAULT_LAMP', type: 'Bool', area: 'Q', address: '%Q0.1', controller: 'PLC1', signal: { kind: 'DO' } },
];

/** Kiểu observable của model motor_dol (packages/plant/src/models/motor_dol.ts). */
export const MOTOR_DOL_OBS_TYPES: Readonly<Record<string, ExprType>> = {
  'M01.state': 'string',
  'M01.speedPct': 'number',
  'M01.currentA': 'number',
  'M01.running': 'bool',
  'M01.energized': 'bool',
};

export interface FakeMotorSnapshot {
  state: 'RUN' | 'STOP';
  sSeal: boolean;
  qFault: boolean;
  prevStart: boolean;
  fbTimerSince: number | null;
  lastScanTimeMs: number | null;
  accMs: number;
  scanCount: number;
  forces: [string, TagValue][];
  memM: [string, TagValue][];
}

/**
 * Fake controller FB_Motor (xem giới hạn ở đầu file). Thứ tự scan bám đúng
 * FB_Motor.scl: R_TRIG → reset qFault → seal+!overloadOk → TON 3s →
 * stop/permissive/qFault → start edge → qRun; OB1: RUN_CMD := qRun,
 * FAULT_LAMP := qFault.
 */
export class FakeMotorController implements ControllerAdapter, SimComponent {
  readonly id = 'PLC1';
  readonly kind = 'builtin' as const;
  readonly asyncStep = false;
  #port: IoPort | undefined;
  #tags: TagDB | undefined;
  #scanPeriodMs = 10;
  #state: 'RUN' | 'STOP' = 'STOP';
  #sSeal = false;
  #qFault = false;
  #prevStart = false;
  #fbTimerSince: number | null = null;
  #lastScanTimeMs: number | null = null;
  #accMs = 0;
  #scanCount = 0;
  #forces = new Map<string, TagValue>();
  #memM = new Map<string, TagValue>();
  /** Tên tag thuộc controller này (mọi area, từ cfg.tags lúc init). */
  #knownTags = new Set<string>();
  #inBuf: TagValue[] = [];
  #outBuf: TagValue[] = [];

  init(cfg: ControllerConfig, io: IoBus): Promise<void> {
    this.#scanPeriodMs = cfg.scanPeriodMs;
    this.#port = io.port(cfg.id);
    this.#knownTags = new Set(cfg.tags.map((t) => t.name));
    this.#inBuf = new Array<TagValue>(this.#port.inputNames.length).fill(false);
    this.#outBuf = new Array<TagValue>(this.#port.outputNames.length).fill(false);
    return Promise.resolve();
  }

  /** Gắn TagDB (để read/write trực tiếp khi test không qua IoBus). */
  bindTags(tags: TagDB): void {
    this.#tags = tags;
  }

  start(): void {
    if (this.#state === 'RUN') return;
    this.#state = 'RUN';
    this.#accMs = 0;
    this.#lastScanTimeMs = null;
  }

  stop(): void {
    if (this.#state === 'STOP') return;
    this.#state = 'STOP';
    // outputsOnStop 'zero': về 0 các output.
    if (this.#port !== undefined && this.#tags !== undefined) {
      for (let i = 0; i < this.#port.outputNames.length; i += 1) {
        this.#outBuf[i] = false;
      }
      this.#port.writeOutputsFrom(this.#outBuf);
    }
  }

  reset(): void {
    this.#state = 'STOP';
    this.#sSeal = false;
    this.#qFault = false;
    this.#prevStart = false;
    this.#fbTimerSince = null;
    this.#lastScanTimeMs = null;
    this.#accMs = 0;
    this.#scanCount = 0;
    this.#forces.clear();
    this.#memM.clear();
  }

  step(simTimeMs: number, dtMs: number): void {
    if (this.#state === 'STOP') return;
    if (dtMs === 0) return;
    let last: number = this.#lastScanTimeMs ?? simTimeMs;
    this.#lastScanTimeMs = last;
    this.#accMs += dtMs;
    const n = Math.floor(this.#accMs / this.#scanPeriodMs);
    for (let k = 0; k < n; k += 1) {
      const scanTime = last + this.#scanPeriodMs;
      this.#scan(scanTime);
      last = scanTime;
    }
    this.#lastScanTimeMs = last;
    this.#accMs -= n * this.#scanPeriodMs;
  }

  #scan(t: number): void {
    const port = this.#port as IoPort;
    port.readInputsInto(this.#inBuf);
    const input = (name: string): boolean => {
      const forced = this.#forces.get(name);
      if (forced !== undefined) return forced === true;
      const idx = port.inputNames.indexOf(name);
      return idx < 0 ? false : this.#inBuf[idx] === true;
    };
    const iStart = input('START_PB');
    const iStopOk = input('STOP_OK');
    const iOverloadOk = input('OVL_OK');
    const iPermissive = input('PERM');
    const iRunFb = input('RUN_FB');
    const iReset = input('RESET_PB');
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
    // OB1: RUN_CMD := qRun; FAULT_LAMP := qFault (force Q thắng).
    const out = (name: string, v: boolean): boolean => {
      const forced = this.#forces.get(name);
      return forced !== undefined ? forced === true : v;
    };
    this.#outBuf[port.outputNames.indexOf('RUN_CMD')] = out('RUN_CMD', qRun);
    this.#outBuf[port.outputNames.indexOf('FAULT_LAMP')] = out('FAULT_LAMP', this.#qFault);
    port.writeOutputsFrom(this.#outBuf);
    this.#scanCount += 1;
  }

  /**
   * Đọc qua introspection (như SoftPlc.read): force thắng; tag I/Q → TagDB;
   * tag M/DB hoặc địa chỉ M/DB → bộ nhớ M giả (mặc định false); tên lạ →
   * RangeError (host đổi thành TS-E001).
   */
  read(ref: string): TagValue {
    const forced = this.#forces.get(ref);
    if (forced !== undefined) return forced;
    if (this.#tags !== undefined) {
      const h = this.#tags.handle(ref);
      if (h !== undefined) return this.#tags.get(h);
    }
    if (this.#knownTags.has(ref) || isPlcAddressRef(ref)) {
      return this.#memM.get(ref) ?? false;
    }
    throw new RangeError(`fake PLC1: ref '${ref}' không tồn tại`);
  }

  write(ref: string, v: TagValue): void {
    if (this.#forces.has(ref)) return; // ghi vào ref đang force → bỏ qua (OQ-141)
    if (this.#tags !== undefined) {
      const h = this.#tags.handle(ref);
      if (h !== undefined) {
        throw new RangeError(`fake PLC1: write tag I/Q '${ref}' không hỗ trợ — ghi qua TagDB`);
      }
    }
    if (this.#knownTags.has(ref) || isPlcAddressRef(ref)) {
      this.#memM.set(ref, v);
      return;
    }
    throw new RangeError(`fake PLC1: ref '${ref}' không tồn tại`);
  }

  force(ref: string, v: TagValue): void {
    if (!this.#knownTags.has(ref) && !isPlcAddressRef(ref)) {
      throw new RangeError(`fake PLC1: ref '${ref}' không tồn tại`);
    }
    this.#forces.set(ref, v);
  }

  unforce(ref: string): void {
    this.#forces.delete(ref);
  }

  listForces(): { ref: string; value: TagValue }[] {
    return [...this.#forces.entries()]
      .map(([ref, value]) => ({ ref, value }))
      .sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
  }

  getDiagnostics(): ControllerDiagnostics {
    return { state: this.#state, scanCount: this.#scanCount, lastScanSimMs: this.#lastScanTimeMs ?? 0, faults: [] };
  }

  snapshot(): FakeMotorSnapshot {
    return {
      state: this.#state,
      sSeal: this.#sSeal,
      qFault: this.#qFault,
      prevStart: this.#prevStart,
      fbTimerSince: this.#fbTimerSince,
      lastScanTimeMs: this.#lastScanTimeMs,
      accMs: this.#accMs,
      scanCount: this.#scanCount,
      forces: [...this.#forces.entries()],
      memM: [...this.#memM.entries()],
    };
  }

  restore(s: unknown): void {
    const snap = s as FakeMotorSnapshot;
    this.#state = snap.state;
    this.#sSeal = snap.sSeal;
    this.#qFault = snap.qFault;
    this.#prevStart = snap.prevStart;
    this.#fbTimerSince = snap.fbTimerSince;
    this.#lastScanTimeMs = snap.lastScanTimeMs;
    this.#accMs = snap.accMs;
    this.#scanCount = snap.scanCount;
    this.#forces = new Map(snap.forces);
    this.#memM = new Map(snap.memM);
  }
}

/** Ref địa chỉ PLC hợp lệ (M/DB/I/Q) — phân biệt ref M/DB thật với tên lạ. */
function isPlcAddressRef(ref: string): boolean {
  return (
    /^%?M\d+\.\d+$/i.test(ref) ||
    /^%?M[BWD]\d+$/i.test(ref) ||
    /^%?DB\d+\.DB[XBWD]\d+(\.\d+)?$/i.test(ref) ||
    /^%?[IQ][BWD]?\d+(\.\d+)?$/i.test(ref)
  );
}

/** Extension đăng ký fake controller qua factory builtin:siemens. */
export function fakeMotorExtension(): SimulationExtension {
  return {
    id: 'fake-motor',
    apply(ctx) {
      ctx.registerController('builtin:siemens', (_def, c) => {
        const ctrl = new FakeMotorController();
        ctrl.bindTags(c.tags);
        return ctrl;
      });
    },
  };
}

export interface MotorInterlockSim {
  bundle: SimulationBundle;
  controller: FakeMotorController;
  host: TestHost;
  resolver: ReturnType<typeof createHostResolver>;
}

/**
 * Dựng sim motor-interlock: stepMs/plcScanMs 10 (theo §6.5), seed 1, 1 thiết
 * bị M01 motor_dol (params mặc định: startDelayMs 500, tripDelayMs 0).
 * Host + resolver đi kèm (resolver từ project + kiểu observable motor_dol).
 */
export async function makeMotorInterlockSim(opts?: {
  stepMs?: number;
  scanPeriodMs?: number;
  seed?: number;
  /** Tag thêm vào project (vd tag M/DB để test đọc chậm). */
  extraTags?: TagDef[];
  /** Controller thêm (vd controller ngoài stub cho test TS-E040). */
  extraControllers?: ControllerDef[];
  /** Extension thêm (đăng ký factory cho extraControllers). */
  extraExtensions?: SimulationExtension[];
}): Promise<MotorInterlockSim> {
  const stepMs = opts?.stepMs ?? 10;
  const scanPeriodMs = opts?.scanPeriodMs ?? 10;
  const seed = opts?.seed ?? 1;
  const tags = [...MOTOR_INTERLOCK_TAGS, ...(opts?.extraTags ?? [])];
  const bundle = await createSimulation(
    {
      config: {
        schemaVersion: 1,
        name: 'Motor Interlock',
        language: 'vi',
        seed,
        simulation: { stepMs, plcScanMs: scanPeriodMs, timeScale: 1, retentiveMBytes: 0 },
        files: {
          tags: 'tags/tags.yaml',
          comms: 'comms/comms.yaml',
          hmi: 'hmi/',
          plant: 'plant/equipment.yaml',
        },
        controllers: [
          { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: { scanPeriodMs } },
          ...(opts?.extraControllers ?? []),
        ],
      },
      tags,
      catalog: createTagCatalog(tags),
      diagnostics: [],
      plant: [
        {
          id: 'M01',
          model: 'motor_dol',
          controller: 'PLC1',
          signals: { runCmd: 'RUN_CMD', runFb: 'RUN_FB', overloadOk: 'OVL_OK' },
        },
      ],
    },
    { extensions: [plantExtension(), fakeMotorExtension(), ...(opts?.extraExtensions ?? [])] },
  );
  const found = bundle.controllers.find((c) => c.id === 'PLC1');
  if (found === undefined) {
    throw new Error('makeMotorInterlockSim: không dựng được controller PLC1');
  }
  const controller = found as FakeMotorController;
  const resolver = createHostResolver(bundle, MOTOR_DOL_OBS_TYPES);
  const host = new OrchestratorTestHost(bundle, { resolver });
  return { bundle, controller, host, resolver };
}
