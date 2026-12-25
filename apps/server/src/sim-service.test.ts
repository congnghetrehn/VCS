// Test SimulationService — @vcs/server (M0 §8.2; S1 §12).
// Đồng hồ wall giả cho Pacer; chạy lát bằng runSlice() đồng bộ.

import { appendFile, cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ExternalAdapterBase } from '@vcs/comms';
import { createSimulation, type SimulationBundle, type SimulationExtension } from '@vcs/kernel';
import { demoExtension } from '@vcs/kernel/demo';
import { plantExtension } from '@vcs/plant';
import { loadProject, nodeFS } from '@vcs/project';
import type { Diagnostic, TagValue } from '@vcs/schemas';
import { SimulationService } from './sim-service.js';

const DIR = join(fileURLToPath(new URL('../../..', import.meta.url)), 'examples', 'hello-tags');
const MOTOR = join(fileURLToPath(new URL('../../..', import.meta.url)), 'examples', 'motor-interlock');

async function makeBundle(extensions?: SimulationExtension[]): Promise<SimulationBundle> {
  const model = await loadProject(nodeFS(DIR));
  return createSimulation(model, {
    extensions: extensions ?? [demoExtension],
    errorPolicy: 'isolate',
  });
}

/** Bundle chỉ với plant (không PLC) từ một thư mục project bất kỳ. */
async function makeBundleFrom(dir: string): Promise<SimulationBundle> {
  const model = await loadProject(nodeFS(dir));
  return createSimulation(model, {
    extensions: [plantExtension()],
    errorPolicy: 'isolate',
  });
}

/** Bundle motor-interlock chỉ với plant (không PLC) cho test plant/hash. */
async function makeMotorBundle(): Promise<SimulationBundle> {
  return makeBundleFrom(MOTOR);
}

/** Controller trả Promise trong step() đồng bộ → SIM-E002 (OQ-052). */
const asyncControllerExt: SimulationExtension = {
  id: 'test-async',
  apply(ctx) {
    ctx.registerController('builtin:demo', () => ({
      kind: 'builtin' as const,
      id: 'PLC1',
      init: () => Promise.resolve(),
      step: () => Promise.resolve(),
      reset: () => undefined,
      snapshot: () => ({}),
      restore: () => undefined,
      getDiagnostics: () => ({ state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] }),
    }));
  },
};

describe('SimulationService — trạng thái và snapshot', () => {
  it('ban đầu IDLE, snapshot 12 defs đúng thứ tự khai báo (OQ-033/034)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.simState()).toEqual({
        state: 'IDLE',
        simTimeMs: 0,
        stepCount: 0,
        timeScale: 1,
        lagging: false,
        achievedScale: 0,
      });
      expect(service.snapshotProject()).toEqual({
        name: 'Hello Tags',
        language: 'vi',
        stepMs: 10,
      });
      const snap = service.snapshot();
      expect(snap.defs.map((d) => d.name)).toEqual([
        'BTN_START',
        'SW_AUTO',
        'PT01',
        'LAMP_RUN',
        'LAMP_AUTO',
        'LAMP_HEARTBEAT',
        'SCAN_CNT',
        'M_FLAG',
        'M_CNT',
        'M_ALARM',
        'DB1_VAL',
        'DB1_FLAG',
      ]);
      expect(snap.values).toEqual([false, false, 0, false, false, false, 0, false, 0, false, 0, false]);
      expect(snap.simTimeMs).toBe(0);
      // M/DB: owner 'controller', không ghi được (OQ-033).
      expect(snap.defs[7]).toMatchObject({ owner: 'controller', writable: false });
      // DI free: ghi được; DO controller: không.
      expect(snap.defs[0]).toMatchObject({ owner: 'free', writable: true });
      expect(snap.defs[3]).toMatchObject({ owner: 'controller', writable: false });
    } finally {
      service.stop();
    }
  });

  it('snapshot M/DB live khi controller introspectable (M4 §4.1)', async () => {
    const bundle = await makeBundle([introspectableStubExt]);
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      const snap = service.snapshot();
      const idx = snap.defs.findIndex((d) => d.name === 'M_CNT');
      expect(idx).toBe(8);
      expect(snap.defs[idx]).toMatchObject({ owner: 'controller', writable: true });
      expect(snap.values[idx]).toBe(42);
      // M_FLAG không có trong mem stub → bad + mặc định false.
      expect(snap.values[7]).toBe(false);
    } finally {
      service.stop();
    }
  });

  it('run/pause + lát theo Pacer (S1 dòng 3–4): 100 ms wall → 10 bước, achievedScale 1', async () => {
    const bundle = await makeBundle();
    let nowMs = 0;
    const service = new SimulationService(bundle, { now: () => nowMs });
    try {
      service.run();
      expect(service.state).toBe('RUNNING');
      nowMs = 100;
      service.runSlice();
      expect(service.simTimeMs).toBe(100);
      expect(service.stepCount).toBe(10);
      expect(service.simState()).toMatchObject({
        state: 'RUNNING',
        simTimeMs: 100,
        stepCount: 10,
        timeScale: 1,
        lagging: false,
        achievedScale: 1,
      });
      // Delta gom LWW: LAMP_AUTO F→T (idx 4), SCAN_CNT 0→10 (idx 6).
      expect(service.drainDelta()).toEqual([
        [4, true],
        [6, 10],
      ]);
      expect(service.drainDelta()).toEqual([]);
      service.pause();
      expect(service.state).toBe('PAUSED');
      nowMs = 500;
      service.runSlice();
      expect(service.stepCount).toBe(10);
    } finally {
      service.stop();
    }
  });

  it('step(n) khi PAUSED chạy ngay; khi RUNNING → WS-E002 (OQ-040)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.step(3)).toEqual({ ok: true });
      expect(service.stepCount).toBe(3);
      expect(service.simTimeMs).toBe(30);
      service.run();
      expect(service.step(1)).toMatchObject({ ok: false, code: 'WS-E002' });
      expect(service.state).toBe('RUNNING');
      service.pause();
      expect(service.step(2).ok).toBe(true);
      expect(service.stepCount).toBe(5);
    } finally {
      service.stop();
    }
  });

  it('pause khi IDLE/PAUSED + run khi RUNNING là no-op (OQ-040, T-OQ-019)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.state).toBe('IDLE');
      service.pause();
      expect(service.state).toBe('IDLE');
      expect(service.stepCount).toBe(0);
      service.run();
      service.run();
      expect(service.state).toBe('RUNNING');
      service.pause();
      expect(service.state).toBe('PAUSED');
      service.pause();
      expect(service.state).toBe('PAUSED');
    } finally {
      service.stop();
    }
  });

  it('reset về IDLE/0 + xóa delta (OQ-035)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      service.step(5);
      expect(service.drainDelta().length).toBeGreaterThan(0);
      service.reset();
      expect(service.simState()).toEqual({
        state: 'IDLE',
        simTimeMs: 0,
        stepCount: 0,
        timeScale: 1,
        lagging: false,
        achievedScale: 0,
      });
      expect(service.snapshot().values).toEqual([
        false, false, 0, false, false, false, 0, false, 0, false, 0, false,
      ]);
      expect(service.drainDelta()).toEqual([]);
    } finally {
      service.stop();
    }
  });

  it('setTimeScale: số hợp lệ / max ok; 0/âm/NaN → WS-E003, giữ giá trị cũ', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.setTimeScale(2)).toEqual({ ok: true });
      expect(service.timeScale).toBe(2);
      expect(service.setTimeScale(0)).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.timeScale).toBe(2);
      expect(service.setTimeScale(-1)).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.setTimeScale(Number.NaN)).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.setTimeScale('max')).toEqual({ ok: true });
      expect(service.timeScale).toBe('max');
    } finally {
      service.stop();
    }
  });

  it("timeScale 'max': lát chạy tới hết ngân sách 8 ms (không lặp vô hạn)", async () => {
    const bundle = await makeBundle();
    // Ngân sách lát đo bằng wallNow tiêm vào: mỗi lần hỏi đồng hồ tiến
    // 0,05 ms (mô phỏng một bước tốn 0,05 ms wall) → lát 8 ms chạy
    // ~159 bước tất định. Trước đây test đo bằng Date.now thật nên số
    // bước trong 8 ms phụ thuộc tải máy (89 bước khi suite song song —
    // flake họ OQ-055); ngưỡng > 100 bước giữ nguyên.
    let wallMs = 0;
    const service = new SimulationService(bundle, {
      now: () => 0,
      wallNow: () => {
        wallMs += 0.05;
        return wallMs;
      },
    });
    try {
      service.run();
      service.setTimeScale('max');
      service.runSlice();
      expect(service.stepCount).toBeGreaterThan(100);
      expect(service.stepCount).toBeLessThan(200);
      expect(service.state).toBe('RUNNING');
    } finally {
      service.stop();
    }
  });

  it('lagging khi Pacer tụt quá maxLagMs (fake clock nhảy 2000 ms)', async () => {
    const bundle = await makeBundle();
    let nowMs = 0;
    const service = new SimulationService(bundle, { now: () => nowMs });
    try {
      service.run();
      nowMs = 2000;
      service.runSlice();
      expect(service.lagging).toBe(true);
      expect(service.stepCount).toBe(0);
      // Lát sau: mốc đã đặt lại, không còn lagging, vẫn chưa chạy (chưa đủ giờ).
      service.runSlice();
      expect(service.lagging).toBe(false);
    } finally {
      service.stop();
    }
  });
});

describe('SimulationService — tag.write', () => {
  it('ghi tag free khi dừng: hiệu lực ngay + delta (D4)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.tagWrite('BTN_START', true)).toEqual({ ok: true });
      expect(bundle.tags.read('BTN_START').value).toBe(true);
      expect(service.drainDelta()).toEqual([[0, true]]);
      expect(service.tagWrite('PT01', 5)).toEqual({ ok: true });
      expect(service.drainDelta()).toEqual([[2, 5]]);
    } finally {
      service.stop();
    }
  });

  it('ghi khi RUNNING: post, hiệu lực ở drain bước kế (S1 dòng 5)', async () => {
    const bundle = await makeBundle();
    let nowMs = 0;
    const service = new SimulationService(bundle, { now: () => nowMs });
    try {
      service.run();
      expect(service.tagWrite('BTN_START', true)).toEqual({ ok: true });
      expect(bundle.tags.read('BTN_START').value).toBe(false);
      nowMs = 100;
      service.runSlice();
      expect(bundle.tags.read('BTN_START').value).toBe(true);
      // Loopback cùng bước: LAMP_RUN F→T.
      expect(bundle.tags.read('LAMP_RUN').value).toBe(true);
    } finally {
      service.stop();
    }
  });

  it('ghi tag controller → TAG-E002; tên lạ → TAG-E003; M/DB không introspection → TAG-E002 (M4 §4.2 thay OQ-033)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.tagWrite('LAMP_RUN', false)).toMatchObject({ ok: false, code: 'TAG-E002' });
      expect(service.tagWrite('SCAN_CNT', 1)).toMatchObject({ ok: false, code: 'TAG-E002' });
      expect(service.tagWrite('NOPE', true)).toMatchObject({ ok: false, code: 'TAG-E003' });
      // P4.1 đổi kỳ vọng theo spec mới (KHÔNG phải sửa cho xanh): M4 §4.2 —
      // M/DB không introspection là DENIED (TAG-E002), không còn là
      // "không tồn tại" (TAG-E003, OQ-033 cũ bị §2 hàng 4 thay thế).
      expect(service.tagWrite('M_FLAG', true)).toMatchObject({ ok: false, code: 'TAG-E002' });
      expect(service.tagWrite('DB1_VAL', 1)).toMatchObject({ ok: false, code: 'TAG-E002' });
    } finally {
      service.stop();
    }
  });

  it('ghi sai kiểu/ngoài khoảng → TAG-E001 đồng bộ (P0.8 validateTagValue, không chờ drain)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.tagWrite('BTN_START', 'x')).toMatchObject({ ok: false, code: 'TAG-E001' });
      // Kiểm kiểu TRƯỚC quyền (§4.2): SCAN_CNT là AO (controller-owned)
      // nhưng giá trị ngoài khoảng vẫn báo RANGE, không phải DENIED.
      expect(service.tagWrite('SCAN_CNT', 2 ** 31)).toMatchObject({ ok: false, code: 'TAG-E001' });
      expect(bundle.tags.read('BTN_START').value).toBe(false);
    } finally {
      service.stop();
    }
  });

  it('ghi M/DB khi controller introspectable → ok + snapshot thấy giá trị mới (M4 §4.2)', async () => {
    const bundle = await makeBundle([introspectableStubExt]);
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.tagWrite('M_CNT', 7)).toEqual({ ok: true });
      const snap = service.snapshot();
      expect(snap.defs[8]).toMatchObject({ owner: 'controller', writable: true });
      expect(snap.values[8]).toBe(7);
    } finally {
      service.stop();
    }
  });
});

describe('SimulationService — lỗi trong lát (OQ-052)', () => {
  it('stepOnce ném SIM-E002 → pause + diagnostics, server vẫn chạy', async () => {
    const bundle = await makeBundle([demoExtension, asyncControllerExt]);
    const diagnostics: Diagnostic[] = [];
    const states: string[] = [];
    let nowMs = 0;
    const service = new SimulationService(bundle, {
      now: () => nowMs,
      onDiagnostic: (d) => {
        diagnostics.push(d);
      },
      onState: (s) => {
        states.push(s.state);
      },
    });
    try {
      service.run();
      // Đồng hồ giả phải tiến thì plan() mới cho bước chạy (plan ở 0 → 0 bước).
      nowMs = 100;
      service.runSlice();
      expect(service.state).toBe('PAUSED');
      expect(diagnostics.length).toBe(1);
      expect(diagnostics[0]?.code).toBe('SIM-E002');
      expect(states).toContain('PAUSED');
      // Sau lỗi vẫn reset/run lại được.
      service.reset();
      expect(service.state).toBe('IDLE');
    } finally {
      service.stop();
    }
  });
});

/** Controller ngoài stub (kind 'external') cho test locked (M4 §9, B3). */
const externalStubExt: SimulationExtension = {
  id: 'test-external',
  apply(ctx) {
    ctx.registerController('external:opcua', () => ({
      kind: 'external' as const,
      id: 'EXT1',
      init: () => Promise.resolve(),
      step: () => undefined,
      reset: () => undefined,
      snapshot: () => ({}),
      restore: () => undefined,
      getDiagnostics: () => ({ state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] }),
    }));
  },
};

/** Bundle hello-tags + 1 controller ngoài EXT1 (opcua stub). */
async function makeExternalBundle(): Promise<SimulationBundle> {
  const model = await loadProject(nodeFS(DIR));
  model.config.controllers.push({
    id: 'EXT1',
    mode: 'external',
    adapter: 'opcua',
    endpoint: 'opc.tcp://127.0.0.1:4840',
    config: {},
  });
  return createSimulation(model, {
    extensions: [demoExtension, externalStubExt],
    errorPolicy: 'isolate',
  });
}

/** Adapter ngoài thật (ExternalAdapterBase) cho test nối sink diagnostic (P4.3). */
class SinkTestAdapter extends ExternalAdapterBase {
  /** Phát một diagnostic qua sink để test kiểm tra service đã nối. */
  emitTestDiag(): void {
    this.emitWarning('COM-W011', 'test sink');
  }
  protected async connectTransport(): Promise<void> {}
  protected async disconnectTransport(): Promise<void> {}
  protected async pollOnce(): Promise<void> {}
  protected async flushOnce(): Promise<void> {}
}

const sinkAdapterExt: SimulationExtension = {
  id: 'test-sink-adapter',
  apply(ctx) {
    ctx.registerController(
      'external:modbus',
      (def) =>
        new SinkTestAdapter(def.id, {
          pollMs: 50,
          writeMs: 20,
          mappedInputs: new Set(),
          mappedOutputs: new Set(),
        }),
    );
  },
};

/** Bundle hello-tags + 1 adapter ngoài thật PLC2 (modbus stub). */
async function makeSinkAdapterBundle(): Promise<SimulationBundle> {
  const model = await loadProject(nodeFS(DIR));
  model.config.controllers.push({
    id: 'PLC2',
    mode: 'external',
    adapter: 'modbus',
    endpoint: 'tcp://127.0.0.1:1502',
    config: {},
  });
  return createSimulation(model, {
    extensions: [demoExtension, sinkAdapterExt],
    errorPolicy: 'isolate',
  });
}

/** Controller introspectable stub thay demo (M/DB sống trong map) — cho test snapshot M/DB live. */
const introspectableStubExt: SimulationExtension = {
  id: 'test-introspectable',
  apply(ctx) {
    const mem = new Map<string, TagValue>([['M_CNT', 42]]);
    ctx.registerController('builtin:demo', () => ({
      kind: 'builtin' as const,
      id: 'PLC1',
      init: () => Promise.resolve(),
      step: () => undefined,
      reset: () => undefined,
      snapshot: () => ({}),
      restore: () => undefined,
      getDiagnostics: () => ({ state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] }),
      read: (ref: string) => {
        if (!mem.has(ref)) throw new Error(`stub: không biết ref '${ref}'`);
        return mem.get(ref) as TagValue;
      },
      write: (ref: string, v: TagValue) => {
        mem.set(ref, v);
      },
      force: (ref: string, v: TagValue) => {
        mem.set(ref, v);
      },
      unforce: () => undefined,
      listForces: () => [],
      start: () => undefined,
      stop: () => undefined,
    }));
  },
};

describe('SimulationService — locked khi có controller ngoài (M4 §9, B3, OQ-080)', () => {
  it('không controller ngoài → simState() không có key locked; setTimeScale(2) ok', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect('locked' in service.simState()).toBe(false);
      expect(service.setTimeScale(2)).toEqual({ ok: true });
      expect(service.timeScale).toBe(2);
    } finally {
      service.stop();
    }
  });

  it('có controller ngoài → simState().locked = true; setTimeScale(2)/max → WS-E003 + COM-W020, giữ 1', async () => {
    const bundle = await makeExternalBundle();
    const diagnostics: Diagnostic[] = [];
    const service = new SimulationService(bundle, {
      now: () => 0,
      onDiagnostic: (d) => {
        diagnostics.push(d);
      },
    });
    try {
      expect(service.simState()).toMatchObject({ locked: true, timeScale: 1 });
      expect(service.setTimeScale(2)).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.timeScale).toBe(1);
      expect(service.setTimeScale('max')).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.timeScale).toBe(1);
      expect(diagnostics.map((d) => d.code)).toEqual(['COM-W020', 'COM-W020']);
      expect(diagnostics[0]?.severity).toBe('warning');
    } finally {
      service.stop();
    }
  });

  it('có controller ngoài → setTimeScale(1) vẫn ok (không phát COM-W020)', async () => {
    const bundle = await makeExternalBundle();
    const diagnostics: Diagnostic[] = [];
    const service = new SimulationService(bundle, {
      now: () => 0,
      onDiagnostic: (d) => {
        diagnostics.push(d);
      },
    });
    try {
      expect(service.setTimeScale(1)).toEqual({ ok: true });
      expect(diagnostics).toHaveLength(0);
    } finally {
      service.stop();
    }
  });

  it('reset() với controller ngoài → COM-W021; không có → không phát (P4.3)', async () => {
    const bundle = await makeExternalBundle();
    const diagnostics: Diagnostic[] = [];
    const service = new SimulationService(bundle, {
      now: () => 0,
      onDiagnostic: (d) => {
        diagnostics.push(d);
      },
    });
    try {
      service.reset();
      expect(diagnostics.map((d) => d.code)).toEqual(['COM-W021']);
      expect(diagnostics[0]?.severity).toBe('warning');
    } finally {
      service.stop();
    }
    const bundle2 = await makeBundle();
    const diagnostics2: Diagnostic[] = [];
    const service2 = new SimulationService(bundle2, {
      now: () => 0,
      onDiagnostic: (d) => {
        diagnostics2.push(d);
      },
    });
    try {
      service2.reset();
      expect(diagnostics2).toHaveLength(0);
    } finally {
      service2.stop();
    }
  });

  it('diagnostic từ adapter ngoài (ExternalAdapterBase) tới được onDiagnostic — sink đã nối (P4.3)', async () => {
    const bundle = await makeSinkAdapterBundle();
    const diagnostics: Diagnostic[] = [];
    const service = new SimulationService(bundle, {
      now: () => 0,
      onDiagnostic: (d) => {
        diagnostics.push(d);
      },
    });
    const adapter = bundle.controllers.find((c) => c.id === 'PLC2') as SinkTestAdapter | undefined;
    expect(adapter).toBeInstanceOf(ExternalAdapterBase);
    try {
      adapter?.emitTestDiag();
      expect(diagnostics.map((d) => d.code)).toEqual(['COM-W011']);
    } finally {
      service.stop();
      await adapter?.stop();
    }
  });
});

/** sha256 hex của chuỗi rỗng — hash khi chưa có thay đổi tag nào. */
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

describe('SimulationService — plant + hash (P2.4, OQ-318)', () => {
  it('hello-tags: plant() undefined, plantSnapshot() undefined, hash rỗng', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.plant()).toBeUndefined();
      expect(service.plantSnapshot()).toBeUndefined();
      expect(service.simHash()).toBe(EMPTY_SHA256);
    } finally {
      service.stop();
    }
  });

  it('motor-interlock: plantSnapshot() M01 motor_dol + faultDefs/presets/observables', async () => {
    const bundle = await makeMotorBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.plant()).toBeDefined();
      const snap = service.plantSnapshot();
      expect(snap?.equipment).toHaveLength(1);
      const m01 = snap?.equipment[0];
      expect(m01?.id).toBe('M01');
      expect(m01?.model).toBe('motor_dol');
      expect(m01?.controller).toBe('PLC1');
      expect(m01?.faultDefs.map((f) => f.id)).toEqual([
        'overload',
        'failToStart',
        'contactorStuck',
        'notReady',
        'localMode',
      ]);
      expect(m01?.presets.map((p) => p.name)).toEqual([
        'noRunFeedback',
        'feedbackStuckOn',
        'overloadTrip',
        'commandLost',
      ]);
      // Obs chỉ có giá trị sau bước đầu (engine khởi tạo undefined).
      expect(m01?.observables).toEqual({});
      expect(m01?.faults).toEqual([]);
      // P2.8 (OQ-387): signals + roleValues raw (Bool → không eng).
      expect(m01?.signals).toEqual({ runCmd: 'RUN_CMD', runFb: 'RUN_FB', overloadOk: 'OVL_OK' });
      expect(m01?.roleValues['runCmd']).toEqual({ tag: 'RUN_CMD', raw: false });
      expect(m01?.roleValues['runFb']).toEqual({ tag: 'RUN_FB', raw: false });
      expect(m01?.roleValues['overloadOk']).toEqual({ tag: 'OVL_OK', raw: false });
      // P2.8 (OQ-389): events là mảng, ≤ 100 (chưa step → có thể rỗng).
      expect(Array.isArray(snap?.events)).toBe(true);
      expect((snap?.events ?? []).length).toBeLessThanOrEqual(100);
      expect(service.step(1).ok).toBe(true);
      expect(service.plantSnapshot()?.equipment[0]?.observables['state']).toBe('STOPPED');
    } finally {
      service.stop();
    }
  });

  it('plantSnapshot() roleValues eng (P2.8, OQ-387, Bảng 1): raw 13824 → eng 50.0; over-range 32511 → 117.6', async () => {
    // Project tạm: motor-interlock + 2 analog_sensor (AI có scaling, initial
    // 13824 và 32511). Chưa step — TagDB giữ initial từ tags.yaml.
    // (Trường hợp "không scaling → chỉ raw" không dựng được thành config
    // hợp lệ: engine validate PL-E012 và từ chối load khi role analog
    // không resolve được range — hành vi "chỉ raw" chỉ áp cho role Bool,
    // đã ghim ở test snapshot motor-interlock trên.)
    const dir = await mkdtemp(join(tmpdir(), 'vcs-p28-rolevalues-'));
    await cp(MOTOR, dir, { recursive: true });
    await appendFile(
      join(dir, 'tags', 'tags.yaml'),
      [
        '  - name: AI1',
        '    type: Int',
        '    area: I',
        '    address: "%IW10"',
        '    controller: PLC1',
        '    initial: 13824',
        '    signal:',
        '      kind: AI',
        '      scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100, unit: "%" }',
        '  - name: AI2',
        '    type: Int',
        '    area: I',
        '    address: "%IW12"',
        '    controller: PLC1',
        '    initial: 32511',
        '    signal:',
        '      kind: AI',
        '      scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100, unit: "%" }',
        '',
      ].join('\n'),
    );
    await appendFile(
      join(dir, 'plant', 'equipment.yaml'),
      [
        '- id: AI1_EQ',
        '  model: analog_sensor',
        '  signals:',
        '    raw: AI1',
        '  params:',
        '    engMin: 0',
        '    engMax: 100',
        "    unit: '%'",
        '- id: AI2_EQ',
        '  model: analog_sensor',
        '  signals:',
        '    raw: AI2',
        '  params:',
        '    engMin: 0',
        '    engMax: 100',
        "    unit: '%'",
        '',
      ].join('\n'),
    );
    const bundle = await makeBundleFrom(dir);
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      const snap = service.plantSnapshot();
      expect(snap?.equipment).toHaveLength(3);
      const byId = new Map((snap?.equipment ?? []).map((e) => [e.id, e]));
      // Bảng 1: raw 13824 (0..27648 → 0..100%) → eng 50.0.
      expect(byId.get('AI1_EQ')?.roleValues['raw']).toEqual({
        tag: 'AI1',
        raw: 13824,
        eng: 50,
        unit: '%',
      });
      // Over-range: raw 32511 → eng = 32511/27648×100 ≈ 117.589 (Bảng 1
      // ghi 117.6 là làm tròn 1 chữ số), không kẹp, kèm overRange.
      const ai2 = byId.get('AI2_EQ')?.roleValues['raw'];
      expect(ai2?.tag).toBe('AI2');
      expect(ai2?.raw).toBe(32511);
      expect(ai2?.eng).toBeCloseTo((32511 / 27648) * 100, 9);
      expect(ai2?.unit).toBe('%');
      expect(ai2?.overRange).toBe(true);
    } finally {
      service.stop();
    }
  });

  it('plantFaultInject overload → active; lỗi lạ → PL-E001', async () => {
    const bundle = await makeMotorBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      const ok = service.plantFaultInject({
        target: { equipment: 'M01', fault: 'overload' },
        when: { at: 'now' },
      });
      expect(ok).toEqual({ ok: true, id: 'F-0001' });
      // Inject xong chưa step → pending; step 1 lần → advance(0) kích hoạt.
      expect(service.plantSnapshot()?.equipment[0]?.faults[0]).toMatchObject({
        target: { equipment: 'M01', fault: 'overload' },
        state: 'pending',
        sinceMs: 0,
      });
      expect(service.step(1).ok).toBe(true);
      const faults = service.plantSnapshot()?.equipment[0]?.faults ?? [];
      expect(faults).toHaveLength(1);
      expect(faults[0]).toMatchObject({
        target: { equipment: 'M01', fault: 'overload' },
        state: 'active',
        sinceMs: 0,
      });
      expect(
        service.plantFaultInject({
          target: { equipment: 'M01', fault: 'khongCo' },
          when: { at: 'now' },
        }),
      ).toMatchObject({ ok: false, code: 'PL-E001' });
      expect(
        service.plantFaultInject({
          target: { equipment: 'M99', fault: 'overload' },
          when: { at: 'now' },
        }),
      ).toMatchObject({ ok: false, code: 'PL-E001' });
    } finally {
      service.stop();
    }
  });

  it('plantFaultClear: clear được → cleared; clear lại/id lạ → PL-E001', async () => {
    const bundle = await makeMotorBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      service.plantFaultInject({
        target: { equipment: 'M01', fault: 'overload' },
        when: { at: 'now' },
      });
      const id = service.plantSnapshot()?.equipment[0]?.faults[0]?.id as string;
      // Clear sau 1 bước (simTime 100): clearedAtMs phải là 100 (simTime
      // orchestrator) — clearFault không atMs lấy #simTimeMs engine (= 0 sau
      // bước đầu) → lệch 1 bước so với runner (e2e A, OVL_OK T=2990).
      expect(service.step(1).ok).toBe(true);
      expect(service.plantFaultClear(id)).toEqual({ ok: true });
      expect(service.plantSnapshot()?.equipment[0]?.faults[0]).toMatchObject({
        state: 'cleared',
        clearedAtMs: 100,
      });
      expect(service.plantFaultClear(id)).toMatchObject({ ok: false, code: 'PL-E001' });
      expect(service.plantFaultClear('khong-co')).toMatchObject({ ok: false, code: 'PL-E001' });
    } finally {
      service.stop();
    }
  });

  it('plantFaultPreset noRunFeedback → lỗi tín hiệu runFb stuck', async () => {
    const bundle = await makeMotorBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.plantFaultPreset('M01', 'noRunFeedback')).toEqual({ ok: true, id: 'F-0001' });
      expect(service.plantSnapshot()?.equipment[0]?.faults[0]).toMatchObject({
        target: { equipment: 'M01', signal: 'runFb', type: 'stuck' },
        state: 'pending',
      });
      expect(service.step(1).ok).toBe(true);
      const faults = service.plantSnapshot()?.equipment[0]?.faults ?? [];
      expect(faults).toHaveLength(1);
      expect(faults[0]).toMatchObject({
        target: { equipment: 'M01', signal: 'runFb', type: 'stuck' },
        state: 'active',
        sinceMs: 0,
      });
      expect(service.plantFaultPreset('M01', 'khongCo')).toMatchObject({
        ok: false,
        code: 'PL-E001',
      });
    } finally {
      service.stop();
    }
  });

  it('simHash tất định: reset + chạy lại giống hệt → cùng hash (OQ-318)', async () => {
    const bundle = await makeMotorBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.tagWrite('START_PB', true).ok).toBe(true);
      expect(service.step(5).ok).toBe(true);
      const h1 = service.simHash();
      expect(h1).not.toBe(EMPTY_SHA256);
      expect(h1).toMatch(/^[0-9a-f]{64}$/);
      service.reset();
      expect(service.simHash()).toBe(EMPTY_SHA256);
      expect(service.tagWrite('START_PB', true).ok).toBe(true);
      expect(service.step(5).ok).toBe(true);
      expect(service.simHash()).toBe(h1);
    } finally {
      service.stop();
    }
  });
});

/** Controller ngoài stub khai báo timeScale/asyncStep (P5.1a, C1/C5). */
function externalExtWith(
  adapter: string,
  opts: { timeScale?: { min: number; max: number; locked: boolean }; asyncStep?: boolean },
  tag: string,
): SimulationExtension {
  return {
    id: tag,
    apply(ctx) {
      ctx.registerController(`external:${adapter}`, (def) => ({
        kind: 'external' as const,
        id: def.id,
        ...(opts.timeScale !== undefined ? { timeScale: opts.timeScale } : {}),
        ...(opts.asyncStep !== undefined ? { asyncStep: opts.asyncStep } : {}),
        init: () => Promise.resolve(),
        step: () => (opts.asyncStep === true ? Promise.resolve() : undefined),
        reset: () => undefined,
        snapshot: () => ({}),
        restore: () => undefined,
        getDiagnostics: () => ({ state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] }),
      }));
    },
  };
}

/** Bundle hello-tags + N controller ngoài (mỗi cái một adapter + khai báo riêng). */
async function makeMultiExternalBundle(
  specs: {
    id: string;
    adapter: 'opcua' | 'modbus' | 's7' | 'plcsim-advanced';
    ext: SimulationExtension;
  }[],
): Promise<SimulationBundle> {
  const model = await loadProject(nodeFS(DIR));
  for (const s of specs) {
    model.config.controllers.push({
      id: s.id,
      mode: 'external',
      adapter: s.adapter,
      endpoint: 'opc.tcp://127.0.0.1:4840',
      config: {},
    });
  }
  return createSimulation(model, {
    extensions: [demoExtension, ...specs.map((s) => s.ext)],
    errorPolicy: 'isolate',
  });
}

describe('SimulationService — timeScale giao nhau (P5.1a, C5)', () => {
  it('một adapter khai [0.5, 4] → không locked; 0.5/4 ok; 0.2/8 → WS-E003 + COM-W020; max → 4', async () => {
    const bundle = await makeMultiExternalBundle([
      {
        id: 'EXT1',
        adapter: 'opcua',
        ext: externalExtWith('opcua', { timeScale: { min: 0.5, max: 4, locked: false } }, 'test-ts-wide'),
      },
    ]);
    const diagnostics: Diagnostic[] = [];
    const service = new SimulationService(bundle, {
      now: () => 0,
      onDiagnostic: (d) => {
        diagnostics.push(d);
      },
    });
    try {
      expect('locked' in service.simState()).toBe(false);
      expect(service.setTimeScale(0.5)).toEqual({ ok: true });
      expect(service.setTimeScale(4)).toEqual({ ok: true });
      expect(service.setTimeScale(0.2)).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.setTimeScale(8)).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.timeScale).toBe(4);
      expect(service.setTimeScale('max')).toEqual({ ok: true });
      expect(service.timeScale).toBe(4);
      expect(diagnostics.map((d) => d.code)).toEqual(['COM-W020', 'COM-W020']);
    } finally {
      service.stop();
    }
  });

  it('giao [1, 1] ∩ [0.5, 4] = [1, 1] → locked; setTimeScale(2) bị từ chối', async () => {
    const bundle = await makeMultiExternalBundle([
      { id: 'EXT1', adapter: 'opcua', ext: externalExtWith('opcua', {}, 'test-ts-a') },
      {
        id: 'EXT2',
        adapter: 's7',
        ext: externalExtWith('s7', { timeScale: { min: 0.5, max: 4, locked: false } }, 'test-ts-b'),
      },
    ]);
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.simState()).toMatchObject({ locked: true, timeScale: 1 });
      expect(service.setTimeScale(2)).toMatchObject({ ok: false, code: 'WS-E003' });
      expect(service.setTimeScale(1)).toEqual({ ok: true });
    } finally {
      service.stop();
    }
  });

  it('khai báo mâu thuẫn [1, 1] ∩ [2, 2] → constructor ném RangeError (fail-loud)', async () => {
    const bundle = await makeMultiExternalBundle([
      {
        id: 'EXT1',
        adapter: 'opcua',
        ext: externalExtWith('opcua', { timeScale: { min: 1, max: 1, locked: true } }, 'test-ts-c1'),
      },
      {
        id: 'EXT2',
        adapter: 's7',
        ext: externalExtWith('s7', { timeScale: { min: 2, max: 2, locked: true } }, 'test-ts-c2'),
      },
    ]);
    expect(() => new SimulationService(bundle, { now: () => 0 })).toThrow(RangeError);
  });
});

describe('SimulationService — đường async (P5.1a, C1)', () => {
  it('adapter asyncStep → requiresAsync true; stepAsync chạy, step đồng bộ ném SIM-E002', async () => {
    const bundle = await makeMultiExternalBundle([
      {
        id: 'EXT1',
        adapter: 'opcua',
        ext: externalExtWith('opcua', { asyncStep: true }, 'test-async-ext'),
      },
    ]);
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.requiresAsync).toBe(true);
      expect(await service.stepAsync(3)).toEqual({ ok: true });
      expect(bundle.sim.simTimeMs).toBe(30);
      // step() đồng bộ bắt lỗi trong try/catch → trả {ok:false} (không ném).
      expect(service.step(1)).toMatchObject({ ok: false, code: 'SIM-E002' });
      expect(await service.stepAsync(0)).toMatchObject({ ok: false, code: 'WS-E003' });
    } finally {
      service.stop();
    }
  });

  it('sim đồng bộ → requiresAsync false; stepAsync vẫn chạy (đường chung)', async () => {
    const bundle = await makeBundle();
    const service = new SimulationService(bundle, { now: () => 0 });
    try {
      expect(service.requiresAsync).toBe(false);
      expect(await service.stepAsync(2)).toEqual({ ok: true });
      expect(bundle.sim.simTimeMs).toBe(20);
    } finally {
      service.stop();
    }
  });

  it("vòng tự động với adapter async + timeScale max → simTime tăng (qua #loopAsync)", async () => {
    const bundle = await makeMultiExternalBundle([
      {
        id: 'EXT1',
        adapter: 'opcua',
        // Dải rộng để 'max' được chấp nhận (quy về 10); không khai báo
        // thì mặc định khóa 1× và 'max' bị từ chối (đúng luật C5).
        ext: externalExtWith(
          'opcua',
          { asyncStep: true, timeScale: { min: 1, max: 10, locked: false } },
          'test-async-loop',
        ),
      },
    ]);
    const service = new SimulationService(bundle);
    // Đồng hồ thật (mặc định Date.now): Pacer chỉ "đến hạn" khi wall chạy —
    // now đóng băng () => 0 thì lát nào cũng plan 0 bước.
    try {
      expect(service.setTimeScale('max')).toEqual({ ok: true });
      service.run();
      await new Promise((r) => setTimeout(r, 60));
      expect(bundle.sim.simTimeMs).toBeGreaterThan(0);
      service.pause();
    } finally {
      service.stop();
    }
  });
});
