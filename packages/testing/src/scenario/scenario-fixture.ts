// Fixture pack core-scenarios — CHỈ dùng trong *.test.ts (như exec/testkit).
// Plant dùng model thật của cả 9 model; PLC là fake generic cài logic mẫu
// tối thiểu (seal motor + fault latch + timeout phản hồi 3s, van latch
// mở/đóng, zero-speed trip sau khi chạy) để template expand chạy PASS thật
// và đối chứng FAIL thật. Giới hạn fake: không phải SoftPlc/logic dự án
// thật — bằng chứng FAT thật vẫn cần logic PLC của dự án (ghi ở STATE §57).

import {
  createSimulation,
  type ControllerAdapter,
  type ControllerConfig,
  type ControllerDiagnostics,
  type IoBus,
  type IoPort,
  type SimComponent,
  type SimulationBundle,
  type SimulationExtension,
  type TagDB,
} from '@vcs/kernel';
import { plantExtension } from '@vcs/plant';
import {
  bindingsSchema,
  createTagCatalog,
  type Bindings,
  type EquipmentInstance,
  type TagDef,
  type TagValue,
} from '@vcs/schemas';
import type { ExprType } from '@vcs/expr';

import { createHostResolver, OrchestratorTestHost, type TestHost } from '../exec/host.js';

function boolTag(
  name: string,
  area: 'I' | 'Q',
  addr: string,
  extra?: Partial<TagDef>,
): TagDef {
  return {
    name,
    type: 'Bool',
    area,
    address: addr,
    controller: 'PLC1',
    signal: { kind: area === 'I' ? 'DI' : 'DO' },
    ...extra,
  };
}

function analogTag(
  name: string,
  area: 'I' | 'Q',
  addr: string,
  engMax: number,
  extra?: Partial<TagDef>,
): TagDef {
  return {
    name,
    type: 'Int',
    area,
    address: addr,
    controller: 'PLC1',
    signal: {
      kind: area === 'I' ? 'AI' : 'AO',
      scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax },
    },
    ...extra,
  };
}

export const SCENARIO_FIXTURE_TAGS: TagDef[] = [
  boolTag('ESTOP_OK', 'I', '%I0.0'),
  // M01 motor_dol
  boolTag('START_M01', 'I', '%I0.1'),
  boolTag('STOP_M01', 'I', '%I0.2'),
  boolTag('RESET_M01', 'I', '%I0.3'),
  boolTag('M01_RUN_FB', 'I', '%I0.4', { equipment: 'M01', role: 'runFb' }),
  boolTag('M01_OVL_OK', 'I', '%I0.5', { equipment: 'M01', role: 'overloadOk' }),
  boolTag('M01_RUN_CMD', 'Q', '%Q0.0', { equipment: 'M01', role: 'runCmd' }),
  boolTag('FAULT_M01', 'Q', '%Q0.1'),
  // AF01 motor_vfd
  boolTag('START_AF01', 'I', '%I0.6'),
  boolTag('STOP_AF01', 'I', '%I0.7'),
  boolTag('RESET_AF01', 'I', '%I1.0'),
  boolTag('AF01_RUN_FB', 'I', '%I1.1', { equipment: 'AF01', role: 'runFb' }),
  boolTag('AF01_FAULT_OK', 'I', '%I1.2', { equipment: 'AF01', role: 'vfdFaultOk' }),
  boolTag('AF01_RUN_CMD', 'Q', '%Q0.2', { equipment: 'AF01', role: 'runCmd' }),
  boolTag('FAULT_AF01', 'Q', '%Q0.3'),
  analogTag('AF01_SPEED_REF', 'Q', '%QW10', 100, { equipment: 'AF01', role: 'speedRef' }),
  analogTag('AF01_SPEED_FB', 'I', '%IW20', 100, { equipment: 'AF01', role: 'speedFb' }),
  // BC01 conveyor_simple (loadTph > 0 cho belt_blocked)
  boolTag('START_BC01', 'I', '%I1.3'),
  boolTag('STOP_BC01', 'I', '%I1.4'),
  boolTag('RESET_BC01', 'I', '%I1.5'),
  boolTag('BC01_RUN_FB', 'I', '%I1.6', { equipment: 'BC01', role: 'runFb' }),
  boolTag('BC01_OVL_OK', 'I', '%I1.7', { equipment: 'BC01', role: 'overloadOk' }),
  boolTag('BC01_ZS', 'I', '%I2.0', { equipment: 'BC01', role: 'zeroSpeed' }),
  boolTag('BC01_PC', 'I', '%I2.1', { equipment: 'BC01', role: 'pullCord' }),
  boolTag('BC01_RUN_CMD', 'Q', '%Q0.4', { equipment: 'BC01', role: 'runCmd' }),
  boolTag('FAULT_BC01', 'Q', '%Q0.5'),
  // V01 valve_onoff
  boolTag('OPEN_V01', 'I', '%I2.2'),
  boolTag('CLOSE_V01', 'I', '%I2.3'),
  boolTag('V01_OPEN_LS', 'I', '%I2.4', { equipment: 'V01', role: 'openLs' }),
  boolTag('V01_CLOSED_LS', 'I', '%I2.5', { equipment: 'V01', role: 'closedLs' }),
  boolTag('V01_FAULT', 'I', '%I2.6', { equipment: 'V01', role: 'fault' }),
  boolTag('V01_OPEN_CMD', 'Q', '%Q0.6', { equipment: 'V01', role: 'openCmd' }),
  boolTag('V01_CLOSE_CMD', 'Q', '%Q0.7', { equipment: 'V01', role: 'closeCmd' }),
  // VC01 valve_ctrl + DM01 damper
  analogTag('VC01_POS_REF', 'Q', '%QW12', 100, { equipment: 'VC01', role: 'posRef' }),
  analogTag('VC01_POS_FB', 'I', '%IW22', 100, { equipment: 'VC01', role: 'posFb' }),
  boolTag('VC01_FAULT', 'I', '%I2.7', { equipment: 'VC01', role: 'fault' }),
  analogTag('DM01_POS_REF', 'Q', '%QW14', 100, { equipment: 'DM01', role: 'posRef' }),
  analogTag('DM01_POS_FB', 'I', '%IW24', 100, { equipment: 'DM01', role: 'posFb' }),
  boolTag('DM01_FAULT', 'I', '%I3.0', { equipment: 'DM01', role: 'fault' }),
  // TT01 analog_sensor 0..100
  analogTag('TT01_RAW', 'I', '%IW26', 100, { equipment: 'TT01', role: 'raw' }),
  // LS01 switch_di
  boolTag('LS01_DI', 'I', '%I3.1', { equipment: 'LS01', role: 'di' }),
  // BIN01 silo_bin
  analogTag('BIN01_LEVEL', 'I', '%IW28', 100, { equipment: 'BIN01', role: 'levelRaw' }),
  boolTag('BIN01_LSH', 'I', '%I3.2', { equipment: 'BIN01', role: 'levelHigh' }),
  boolTag('BIN01_LSL', 'I', '%I3.3', { equipment: 'BIN01', role: 'levelLow' }),
  boolTag('BIN01_LSHH', 'I', '%I3.4', { equipment: 'BIN01', role: 'levelHighHigh' }),
];

export const SCENARIO_FIXTURE_EQUIPMENT: EquipmentInstance[] = [
  {
    id: 'M01',
    model: 'motor_dol',
    controller: 'PLC1',
    signals: { runCmd: 'M01_RUN_CMD', runFb: 'M01_RUN_FB', overloadOk: 'M01_OVL_OK' },
  },
  {
    id: 'AF01',
    model: 'motor_vfd',
    controller: 'PLC1',
    params: { accelTimeS: 2, decelTimeS: 2, coastTimeS: 2 },
    signals: {
      runCmd: 'AF01_RUN_CMD',
      speedRef: 'AF01_SPEED_REF',
      runFb: 'AF01_RUN_FB',
      speedFb: 'AF01_SPEED_FB',
      vfdFaultOk: 'AF01_FAULT_OK',
    },
  },
  {
    id: 'BC01',
    model: 'conveyor_simple',
    controller: 'PLC1',
    params: { loadTph: 100, transportDelayMs: 0 },
    signals: {
      runCmd: 'BC01_RUN_CMD',
      runFb: 'BC01_RUN_FB',
      overloadOk: 'BC01_OVL_OK',
      zeroSpeed: 'BC01_ZS',
      pullCord: 'BC01_PC',
    },
  },
  {
    id: 'V01',
    model: 'valve_onoff',
    controller: 'PLC1',
    params: { travelTimeMs: 1000 },
    signals: {
      openCmd: 'V01_OPEN_CMD',
      closeCmd: 'V01_CLOSE_CMD',
      openLs: 'V01_OPEN_LS',
      closedLs: 'V01_CLOSED_LS',
      fault: 'V01_FAULT',
    },
  },
  {
    id: 'VC01',
    model: 'valve_ctrl',
    controller: 'PLC1',
    params: { strokeTimeS: 2 },
    signals: { posRef: 'VC01_POS_REF', posFb: 'VC01_POS_FB', fault: 'VC01_FAULT' },
  },
  {
    id: 'DM01',
    model: 'damper',
    controller: 'PLC1',
    params: { strokeTimeS: 3 },
    signals: { posRef: 'DM01_POS_REF', posFb: 'DM01_POS_FB', fault: 'DM01_FAULT' },
  },
  {
    id: 'TT01',
    model: 'analog_sensor',
    controller: 'PLC1',
    params: { engMin: 0, engMax: 100, unit: '°C', tauMs: 0, noiseStd: 0 },
    signals: { raw: 'TT01_RAW' },
  },
  {
    id: 'LS01',
    model: 'switch_di',
    controller: 'PLC1',
    params: { kind: 'level_high' },
    source: { kind: 'const', value: false },
    signals: { di: 'LS01_DI' },
  },
  {
    id: 'BIN01',
    model: 'silo_bin',
    controller: 'PLC1',
    params: {
      capacityT: 100,
      initialLevelPct: 50,
      highPct: 90,
      highHighPct: 97,
      lowPct: 10,
      levelLagMs: 0,
    },
    signals: {
      levelRaw: 'BIN01_LEVEL',
      levelHigh: 'BIN01_LSH',
      levelLow: 'BIN01_LSL',
      levelHighHigh: 'BIN01_LSHH',
    },
  },
];

function motorBinding(eq: string, extra?: Record<string, unknown>): Record<string, unknown> {
  return {
    start: { pulse: { tag: `START_${eq}`, ms: 200 } },
    stop: { pulse: { tag: `STOP_${eq}`, ms: 200 } },
    reset: { pulse: { tag: `RESET_${eq}`, ms: 200 } },
    faultTag: `FAULT_${eq}`,
    feedbackTimeoutMs: 3000,
    permissives: [{ tag: 'ESTOP_OK', blockedValue: false }],
    ...extra,
  };
}

export const SCENARIO_FIXTURE_BINDINGS: Bindings = bindingsSchema.parse({
  global: {
    setup: [
      { set: { ESTOP_OK: true, STOP_M01: true, STOP_AF01: true, STOP_BC01: true } },
    ],
    startOrder: ['M01', 'AF01', 'BC01'],
    defaults: { responseWindowMs: 2000, toleranceMs: 500, startTimeout: '15s' },
  },
  equipment: {
    M01: motorBinding('M01'),
    AF01: motorBinding('AF01'),
    BC01: motorBinding('BC01', {
      permissives: [
        { tag: 'ESTOP_OK', blockedValue: false },
        { tag: 'BC01_PC', blockedValue: false },
      ],
    }),
    V01: {
      start: { pulse: { tag: 'OPEN_V01', ms: 200 } },
      stop: { pulse: { tag: 'CLOSE_V01', ms: 200 } },
    },
  },
});

interface MotorState {
  seal: boolean;
  fault: boolean;
  prevStart: boolean;
  fbSince: number | null;
  zsSince: number | null;
  stuckSince: number | null;
}

interface FixtureSnapshot {
  state: 'RUN' | 'STOP';
  motors: Record<string, MotorState>;
  valveOpen: boolean;
  valveClose: boolean;
  forces: [string, TagValue][];
  lastScanTimeMs: number | null;
  accMs: number;
  scanCount: number;
}

/** Fake PLC generic cho fixture pack (xem giới hạn ở đầu file). */
export class ScenarioFixtureController implements ControllerAdapter, SimComponent {
  readonly id = 'PLC1';
  readonly kind = 'builtin' as const;
  readonly asyncStep = false;
  #port: IoPort | undefined;
  #tags: TagDB | undefined;
  #scanPeriodMs = 10;
  #state: 'RUN' | 'STOP' = 'STOP';
  #motors: Record<string, MotorState> = {};
  #valveOpen = false;
  #valveClose = false;
  #forces = new Map<string, TagValue>();
  #knownTags = new Set<string>();
  #inBuf: TagValue[] = [];
  #outBuf: TagValue[] = [];
  #lastScanTimeMs: number | null = null;
  #accMs = 0;
  #scanCount = 0;

  init(cfg: ControllerConfig, io: IoBus): Promise<void> {
    this.#scanPeriodMs = cfg.scanPeriodMs;
    this.#port = io.port(cfg.id);
    this.#knownTags = new Set(cfg.tags.map((t) => t.name));
    this.#inBuf = new Array<TagValue>(this.#port.inputNames.length).fill(false);
    this.#outBuf = new Array<TagValue>(this.#port.outputNames.length).fill(false);
    return Promise.resolve();
  }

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
    this.#state = 'STOP';
    if (this.#port !== undefined) {
      this.#outBuf = this.#outBuf.map(() => false);
      this.#port.writeOutputsFrom(this.#outBuf);
    }
  }

  reset(): void {
    this.#state = 'STOP';
    this.#motors = {};
    this.#valveOpen = false;
    this.#valveClose = false;
    this.#forces.clear();
    this.#lastScanTimeMs = null;
    this.#accMs = 0;
    this.#scanCount = 0;
  }

  step(simTimeMs: number, dtMs: number): void {
    if (this.#state === 'STOP' || dtMs === 0) return;
    let last = this.#lastScanTimeMs ?? simTimeMs;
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

  #input(name: string): boolean {
    const forced = this.#forces.get(name);
    if (forced !== undefined) return forced === true;
    const port = this.#port as IoPort;
    const idx = port.inputNames.indexOf(name);
    return idx < 0 ? false : this.#inBuf[idx] === true;
  }

  #motor(eq: string): MotorState {
    let m = this.#motors[eq];
    if (m === undefined) {
      m = { seal: false, fault: false, prevStart: false, fbSince: null, zsSince: null, stuckSince: null };
      this.#motors[eq] = m;
    }
    return m;
  }

  #scanMotor(eq: string, t: number, permissive: boolean, healthy: boolean): void {
    const m = this.#motor(eq);
    const iStart = this.#input(`START_${eq}`);
    const iStopOk = this.#input(`STOP_${eq}`);
    const iReset = this.#input(`RESET_${eq}`);
    const iRunFb = this.#input(`${eq}_RUN_FB`);
    const startEdge = iStart && !m.prevStart;
    m.prevStart = iStart;
    if (iReset && healthy) m.fault = false;
    if (m.seal && !healthy) m.fault = true;
    const fbIn = m.seal && !iRunFb;
    if (fbIn) {
      if (m.fbSince === null) m.fbSince = t;
    } else {
      m.fbSince = null;
    }
    if (fbIn && m.fbSince !== null && t - m.fbSince >= 3000) m.fault = true;
    // Contactor kẹt: đã thôi lệnh mà runFb còn giữ > 1s → fault latch.
    if (!m.seal && iRunFb) {
      if (m.stuckSince === null) m.stuckSince = t;
    } else {
      m.stuckSince = null;
    }
    if (m.stuckSince !== null && t - m.stuckSince >= 1000) m.fault = true;
    if (!iStopOk || !permissive || m.fault) m.seal = false;
    if (startEdge && iStopOk && permissive && healthy && !m.fault) m.seal = true;
  }

  #scan(t: number): void {
    const port = this.#port as IoPort;
    port.readInputsInto(this.#inBuf);
    const estop = this.#input('ESTOP_OK');
    this.#scanMotor('M01', t, estop, this.#input('M01_OVL_OK'));
    this.#scanMotor('AF01', t, estop && this.#input('AF01_FAULT_OK'), this.#input('AF01_FAULT_OK'));
    // BC01: pull-cord là permissive; zero-speed chỉ trip khi đã chạy
    // (runFb) và zeroSpeed giữ > 500 ms (tránh trip lúc khởi động).
    const bc = this.#motor('BC01');
    const bcRunning = bc.seal && this.#input('BC01_RUN_FB');
    if (bcRunning && this.#input('BC01_ZS')) {
      if (bc.zsSince === null) bc.zsSince = t;
    } else {
      bc.zsSince = null;
    }
    const zsTrip = bc.zsSince !== null && t - bc.zsSince >= 500;
    this.#scanMotor('BC01', t, estop && this.#input('BC01_PC') && !zsTrip, this.#input('BC01_OVL_OK'));
    if (zsTrip) bc.fault = true;
    // Van V01 latch mở/đóng.
    if (this.#input('OPEN_V01')) {
      this.#valveOpen = true;
      this.#valveClose = false;
    }
    if (this.#input('CLOSE_V01')) {
      this.#valveClose = true;
      this.#valveOpen = false;
    }
    const out = (name: string, v: TagValue): void => {
      const idx = port.outputNames.indexOf(name);
      if (idx >= 0) this.#outBuf[idx] = this.#forces.get(name) ?? v;
    };
    for (const eq of ['M01', 'AF01', 'BC01']) {
      const m = this.#motor(eq);
      out(`${eq}_RUN_CMD`, m.seal);
      out(`FAULT_${eq}`, m.fault);
    }
    out('V01_OPEN_CMD', this.#valveOpen);
    out('V01_CLOSE_CMD', this.#valveClose);
    // AO mặc định 0 — force của test thắng (posRef/speedRef).
    out('AF01_SPEED_REF', 0);
    out('VC01_POS_REF', 0);
    out('DM01_POS_REF', 0);
    port.writeOutputsFrom(this.#outBuf);
    this.#scanCount += 1;
  }

  read(ref: string): TagValue {
    const forced = this.#forces.get(ref);
    if (forced !== undefined) return forced;
    if (this.#tags !== undefined) {
      const h = this.#tags.handle(ref);
      if (h !== undefined) return this.#tags.get(h);
    }
    if (this.#knownTags.has(ref)) return false;
    throw new RangeError(`fixture PLC1: ref '${ref}' không tồn tại`);
  }

  write(ref: string): void {
    if (!this.#knownTags.has(ref)) {
      throw new RangeError(`fixture PLC1: ref '${ref}' không tồn tại`);
    }
    if (this.#tags !== undefined) {
      const h = this.#tags.handle(ref);
      if (h !== undefined) throw new RangeError(`fixture PLC1: write tag I/Q '${ref}' không hỗ trợ`);
    }
  }

  force(ref: string, v: TagValue): void {
    if (!this.#knownTags.has(ref)) {
      throw new RangeError(`fixture PLC1: ref '${ref}' không tồn tại`);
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

  snapshot(): FixtureSnapshot {
    return {
      state: this.#state,
      motors: structuredClone(this.#motors),
      valveOpen: this.#valveOpen,
      valveClose: this.#valveClose,
      forces: [...this.#forces.entries()],
      lastScanTimeMs: this.#lastScanTimeMs,
      accMs: this.#accMs,
      scanCount: this.#scanCount,
    };
  }

  restore(s: unknown): void {
    const snap = s as FixtureSnapshot;
    this.#state = snap.state;
    this.#motors = structuredClone(snap.motors);
    this.#valveOpen = snap.valveOpen;
    this.#valveClose = snap.valveClose;
    this.#forces = new Map(snap.forces);
    this.#lastScanTimeMs = snap.lastScanTimeMs;
    this.#accMs = snap.accMs;
    this.#scanCount = snap.scanCount;
  }
}

function fixtureExtension(): SimulationExtension {
  return {
    id: 'scenario-fixture',
    apply(ctx) {
      ctx.registerController('builtin:siemens', (_def, c) => {
        const ctrl = new ScenarioFixtureController();
        ctrl.bindTags(c.tags);
        return ctrl;
      });
    },
  };
}

const OBS_TYPES: Record<string, ExprType> = {};
for (const eq of SCENARIO_FIXTURE_EQUIPMENT) {
  for (const obs of ['posPct', 'pv', 'raw', 'levelPct', 'deliveredTph', 'speedPct', 'beltSpeedPct']) {
    OBS_TYPES[`${eq.id}.${obs}`] = 'number';
  }
  for (const obs of ['active', 'di', 'running', 'energized', 'moving']) {
    OBS_TYPES[`${eq.id}.${obs}`] = 'bool';
  }
  OBS_TYPES[`${eq.id}.state`] = 'string';
}

export interface ScenarioFixtureSim {
  bundle: SimulationBundle;
  host: TestHost;
}

/** Dựng sim fixture 9 model (stepMs/scan 10, seed 1). */
export async function makeScenarioFixtureSim(): Promise<ScenarioFixtureSim> {
  const tags = SCENARIO_FIXTURE_TAGS;
  const bundle = await createSimulation(
    {
      config: {
        schemaVersion: 1,
        name: 'Scenario Fixture',
        language: 'vi',
        seed: 1,
        simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
        files: {
          tags: 'tags/tags.yaml',
          comms: 'comms/comms.yaml',
          hmi: 'hmi/',
          plant: 'plant/equipment.yaml',
        },
        controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: { scanPeriodMs: 10 } }],
      },
      tags,
      catalog: createTagCatalog(tags),
      diagnostics: [],
      plant: SCENARIO_FIXTURE_EQUIPMENT,
    },
    { extensions: [plantExtension(), fixtureExtension()] },
  );
  const resolver = createHostResolver(bundle, OBS_TYPES);
  const host = new OrchestratorTestHost(bundle, { resolver });
  return { bundle, host };
}
