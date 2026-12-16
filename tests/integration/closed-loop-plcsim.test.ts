// Test vòng kín PLCSIM lockstep — adapter external:plcsim-advanced ↔
// FakeBridgeAgent (FB_Motor SCL thật) ↔ plant motor_dol (M5 §6.4c, P5.2,
// Bảng 1 tính tay trong docs/plans/M5-plan.md).
// Sim thật (createSimulation + plantExtension + plcsimAdapterExtension) +
// FakeBridgeAgent thật qua TCP localhost, cổng do OS cấp. Lái bằng
// stepOnceAsync (lockstep, 1 contact/bước); đếm bước thay vì đo thời gian
// wall; tolerance rộng cho trễ plant (startDelay 500ms / stopDelay 800ms).
// Lưu ý ngữ nghĩa FB_Motor (examples/motor-interlock/plc/FB_Motor.scl):
// seal chốt bằng SƯỜN LÊN của START_PB (R_TRIG); dừng bằng STOP_OK/PERM
// false; fault chốt khi seal đang giữ mà OVL_OK false; reset theo MỨC
// (RESET_PB=1 và OVL_OK=1).
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createTagCatalog, type ProjectConfig, type TagDef } from '@vcs/schemas';
import { createSimulation, type SimulationBundle, type SimulationProject, type TagHandle } from '@vcs/kernel';
import { plantExtension, type PlantEngine } from '@vcs/plant';
import { compileProject } from '@vcs/vendor-siemens';
import { FakeBridgeAgent } from '../../packages/comms/test/fixtures/fake-bridge-agent.js';
import { type PlcsimAdapter, plcsimAdapterExtension } from '@vcs/comms';

// 8 tag motor-interlock (examples/motor-interlock/tags/tags.yaml) — controller PLC1.
const TAGS: TagDef[] = [
  { name: 'START_PB', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'STOP_OK', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'OVL_OK', type: 'Bool', area: 'I', address: '%I0.2', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'PERM', type: 'Bool', area: 'I', address: '%I0.3', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RUN_FB', type: 'Bool', area: 'I', address: '%I0.4', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RESET_PB', type: 'Bool', area: 'I', address: '%I0.5', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RUN_CMD', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
  { name: 'FAULT_LAMP', type: 'Bool', area: 'Q', address: '%Q0.1', controller: 'PLC1', signal: { kind: 'DO' } },
];

const SECRET = 'fake-secret';
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface ClosedLoop {
  bundle: SimulationBundle;
  agent: FakeBridgeAgent;
  adapter: PlcsimAdapter;
}

const loops: ClosedLoop[] = [];

afterEach(async () => {
  for (const l of loops.splice(0)) {
    try {
      await l.adapter.stop();
    } catch {
      // Adapter chưa start — bỏ qua khi dọn.
    }
    try {
      await l.agent.close();
    } catch {
      // Agent đã đóng — bỏ qua khi dọn.
    }
  }
});

async function makeClosedLoop(): Promise<ClosedLoop> {
  const agent = new FakeBridgeAgent({ secret: SECRET });
  const port = await agent.listen(0);
  // Biên dịch FB_Motor SCL thật (3 file như server loadPlcProgram).
  const plcDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'examples', 'motor-interlock', 'plc');
  const sources = [];
  for (const f of ['FB_Motor.scl', 'FB_Motor_DB.scl', 'OB1.scl']) {
    sources.push({ path: f, text: await readFile(join(plcDir, f), 'utf8') });
  }
  const { program, diagnostics } = compileProject(sources, { tags: [...TAGS] });
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`biên dịch SCL lỗi: ${errors.map((d) => d.message).join('; ')}`);
  }
  agent.setProgram(program, TAGS);
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'Closed Loop PLCSIM',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [
      {
        id: 'PLC1',
        mode: 'external',
        adapter: 'plcsim-advanced',
        endpoint: `tcp://127.0.0.1:${String(port)}`,
        config: {
          sync: 'lockstep',
          instance: { name: 'PLC1', mode: 'create', powerOn: true, run: true },
          // Fake bắt buộc hello auth (nghiêm hơn §5.3 loopback) → cấp token
          // qua readEnv của extension (agent thật cho loopback không token).
          tokenEnv: 'VCS_PLC_TOKEN',
          timeouts: { connectMs: 5000, commandMs: 2000, stepMs: 2000 },
          pollMs: 10,
          writeMs: 10,
        },
      },
    ],
  };
  const project: SimulationProject = {
    config,
    tags: TAGS,
    catalog: createTagCatalog(TAGS),
    diagnostics: [],
    plant: [
      {
        id: 'M01',
        model: 'motor_dol',
        controller: 'PLC1',
        signals: { runCmd: 'RUN_CMD', runFb: 'RUN_FB', overloadOk: 'OVL_OK' },
      },
    ],
  };
  const bundle = await createSimulation(project, {
    extensions: [
      plantExtension(),
      plcsimAdapterExtension({
        readEnv: (name) => (name === 'VCS_PLC_TOKEN' ? SECRET : undefined),
      }),
    ],
    errorPolicy: 'isolate',
  });
  expect(bundle.diagnostics).toHaveLength(0);
  const adapter = bundle.controllers.find((c) => c.id === 'PLC1') as PlcsimAdapter | undefined;
  if (adapter === undefined) throw new Error('không dựng được adapter PLC1');
  const loop: ClosedLoop = { bundle, agent, adapter };
  loops.push(loop);
  return loop;
}

function setBool(bundle: SimulationBundle, name: string, v: boolean): void {
  bundle.tags.set(bundle.tags.handle(name) as TagHandle, v, 'test');
}

function readBool(bundle: SimulationBundle, name: string): boolean {
  return bundle.tags.read(name).value === true;
}

function getPlant(bundle: SimulationBundle): PlantEngine {
  const plant = bundle.sim.components('plant').find((c) => c.id === 'plant') as PlantEngine | undefined;
  if (plant === undefined) throw new Error('không tìm thấy plant engine');
  return plant;
}

/** Lái sim (lockstep, 1 contact/bước) tới khi điều kiện đúng. */
async function driveUntil(l: ClosedLoop, cond: () => boolean, timeoutMs = 15000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    await l.bundle.sim.stepOnceAsync();
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(
        `driveUntil timeout sau ${String(timeoutMs)}ms (simTime=${String(l.bundle.sim.simTimeMs)}ms, RUN_CMD=${String(readBool(l.bundle, 'RUN_CMD'))}, RUN_FB=${String(readBool(l.bundle, 'RUN_FB'))}, FAULT_LAMP=${String(readBool(l.bundle, 'FAULT_LAMP'))})`,
      );
    }
    await sleep(5);
  }
}

/** Khởi động motor tới RUN_FB (dùng chung cho B/C). */
async function startMotor(l: ClosedLoop): Promise<void> {
  await driveUntil(l, () => readBool(l.bundle, 'OVL_OK'));
  setBool(l.bundle, 'STOP_OK', true);
  setBool(l.bundle, 'PERM', true);
  setBool(l.bundle, 'START_PB', true);
  await driveUntil(l, () => readBool(l.bundle, 'RUN_FB'));
}

describe('vòng kín PLCSIM lockstep — FB_Motor thật ↔ motor_dol (M5 §6.4c, Bảng 1)', () => {
  it(
    'A: START giữa 2 bước → RUN_CMD lên sau đúng 1 bước nữa (trễ tác động→PLC = 1 scan); plant phản ứng sau startDelay',
    async () => {
      const l = await makeClosedLoop();
      await driveUntil(l, () => readBool(l.bundle, 'OVL_OK'));
      // Bước 1: PLC scan với START_PB=0 → RUN_CMD=0.
      await l.bundle.sim.stepOnceAsync();
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(false);
      setBool(l.bundle, 'STOP_OK', true);
      setBool(l.bundle, 'PERM', true);
      setBool(l.bundle, 'START_PB', true);
      // Bước 2: PLC thấy sườn lên START_PB → seal → RUN_CMD=1.
      await l.bundle.sim.stepOnceAsync();
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(true);
      // Bước 3: plant thấy RUN_CMD=1, bắt đầu startDelay 500ms → RUN_FB chưa lên.
      await l.bundle.sim.stepOnceAsync();
      expect(readBool(l.bundle, 'RUN_FB')).toBe(false);
      // RUN_FB lên sau startDelay (500ms từ khi plant thấy lệnh, T≈30ms → T≈530ms).
      const t0 = l.bundle.sim.simTimeMs;
      await driveUntil(l, () => readBool(l.bundle, 'RUN_FB'));
      const dt = l.bundle.sim.simTimeMs - t0;
      expect(dt).toBeGreaterThanOrEqual(400);
      expect(dt).toBeLessThanOrEqual(700);
    },
    20000,
  );

  it(
    'B: nhả START_PB không dừng (seal chốt); STOP_OK=false → RUN_CMD=0 sau 1 scan, RUN_FB=0 sau stopDelay',
    async () => {
      const l = await makeClosedLoop();
      await startMotor(l);
      setBool(l.bundle, 'START_PB', false);
      await sleep(200);
      expect(readBool(l.bundle, 'RUN_FB')).toBe(true);
      setBool(l.bundle, 'STOP_OK', false);
      await l.bundle.sim.stepOnceAsync();
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(false);
      const t0 = l.bundle.sim.simTimeMs;
      await driveUntil(l, () => !readBool(l.bundle, 'RUN_FB'));
      const dt = l.bundle.sim.simTimeMs - t0;
      expect(dt).toBeGreaterThanOrEqual(700);
      expect(dt).toBeLessThanOrEqual(1000);
    },
    20000,
  );

  it(
    'C: overload khi đang chạy → trip (RUN_CMD=0, FAULT_LAMP=1); clear + RESET_PB → hết fault, không tự chạy lại',
    async () => {
      const l = await makeClosedLoop();
      await startMotor(l);
      const faultId = getPlant(l.bundle).injectFault({
        target: { equipment: 'M01', fault: 'overload' },
        when: { at: 'now' },
      });
      await driveUntil(
        l,
        () => !readBool(l.bundle, 'RUN_CMD') && readBool(l.bundle, 'FAULT_LAMP'),
      );
      expect(readBool(l.bundle, 'RUN_FB')).toBe(false);
      // START_PB vẫn giữ true nhưng motor đã trip, không tự chạy lại.
      expect(readBool(l.bundle, 'START_PB')).toBe(true);
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(false);
      getPlant(l.bundle).clearFault(faultId);
      // Plant cần overloadResetMs (1000ms) mới trả OVL_OK=true.
      await driveUntil(l, () => readBool(l.bundle, 'OVL_OK'));
      setBool(l.bundle, 'RESET_PB', true);
      await l.bundle.sim.stepOnceAsync();
      expect(readBool(l.bundle, 'FAULT_LAMP')).toBe(false);
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(false);
      setBool(l.bundle, 'RESET_PB', false);
    },
    30000,
  );

  it(
    'D (B11): xung START_PB < 1 bước (đặt rồi nhả trước bước kế) → không khởi động',
    async () => {
      const l = await makeClosedLoop();
      await driveUntil(l, () => readBool(l.bundle, 'OVL_OK'));
      setBool(l.bundle, 'STOP_OK', true);
      setBool(l.bundle, 'PERM', true);
      setBool(l.bundle, 'START_PB', true);
      setBool(l.bundle, 'START_PB', false);
      await l.bundle.sim.stepOnceAsync();
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(false);
      await l.bundle.sim.stepOnceAsync();
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(false);
      expect(readBool(l.bundle, 'RUN_FB')).toBe(false);
    },
    20000,
  );

  it(
    'E (drift): lockstep virtualTime bám sim 1:1 — cycleCount tăng đúng số bước, driftMs = 0',
    async () => {
      const l = await makeClosedLoop();
      await driveUntil(l, () => readBool(l.bundle, 'OVL_OK'));
      const before = l.adapter.getDiagnostics();
      const simBefore = l.bundle.sim.simTimeMs;
      if (before.info === undefined) throw new Error('diagnostics thiếu info');
      const cyclesBefore = before.info.cycleCount as number;
      for (let i = 0; i < 10; i++) {
        await l.bundle.sim.stepOnceAsync();
      }
      const after = l.adapter.getDiagnostics();
      if (after.info === undefined) throw new Error('diagnostics thiếu info');
      expect(after.info.cycleCount as number).toBe(cyclesBefore + 10);
      expect(after.info.virtualTimeMs as number).toBe(l.bundle.sim.simTimeMs);
      expect(after.info.driftMs as number).toBe(0);
      expect(l.bundle.sim.simTimeMs - simBefore).toBe(100);
      expect(after.state).toBe('RUN');
    },
    20000,
  );
});
