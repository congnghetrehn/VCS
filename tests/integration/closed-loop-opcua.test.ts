// Test vòng kín Chế độ B: fake PLC OPC UA ↔ adapter external:opcua ↔ plant motor_dol
// (M4 §9, §13.2, P4.5). Sim thật (createSimulation + plantExtension +
// opcuaAdapterExtension) + FakePlcOpcua thật qua OPC UA localhost, cổng
// do OS cấp. waitFor với timeout rộng (15 s); không phụ thuộc thời gian chính xác.
// Trễ xấu nhất Chế độ B ~75 ms (plan dòng 122) — test chỉ assert trạng thái
// cuối, không assert thời gian. Lưu ý ngữ nghĩa FB_Motor: seal chốt — nhả
// START_PB KHÔNG dừng motor; dừng bằng STOP_OK/PERM false (xem kịch bản A).
import { afterEach, describe, expect, it } from 'vitest';
import { createTagCatalog, type ProjectConfig, type TagDef } from '@vcs/schemas';
import { createSimulation, type SimulationBundle, type SimulationProject, type TagHandle } from '@vcs/kernel';
import { plantExtension, type PlantEngine } from '@vcs/plant';
import { FakePlcOpcua, FAKE_PLC_MOTOR_TAGS, opcuaAdapterExtension, type OpcuaAdapter } from '@vcs/comms';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface ClosedLoop {
  bundle: SimulationBundle;
  fake: FakePlcOpcua;
  adapter: OpcuaAdapter;
}

const loops: ClosedLoop[] = [];

afterEach(async () => {
  while (loops.length > 0) {
    const l = loops.pop() as ClosedLoop;
    try {
      await l.adapter.stop();
    } catch {
      // Adapter chưa start — bỏ qua khi dọn.
    }
    try {
      await l.fake.stop();
    } catch {
      // Fake đã stop trong test — bỏ qua.
    }
  }
});

async function makeClosedLoop(): Promise<ClosedLoop> {
  const fake = new FakePlcOpcua();
  const endpoint = await fake.start();
  const tags: TagDef[] = FAKE_PLC_MOTOR_TAGS;
  const config: ProjectConfig = {
    schemaVersion: 1,
    name: 'Closed Loop OPC UA',
    language: 'vi',
    seed: 1,
    simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
    files: { tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/', plant: 'plant/equipment.yaml' },
    controllers: [
      {
        id: 'PLC2',
        mode: 'external',
        adapter: 'opcua',
        endpoint,
        config: { pollMs: 10, writeBatchMs: 10, publishingIntervalMs: 10 },
      },
    ],
  };
  const project: SimulationProject = {
    config,
    tags,
    catalog: createTagCatalog(tags),
    diagnostics: [],
    plant: [
      {
        id: 'M01',
        model: 'motor_dol',
        controller: 'PLC2',
        signals: { runCmd: 'RUN_CMD', runFb: 'RUN_FB', overloadOk: 'OVL_OK' },
      },
    ],
  };
  const bundle = await createSimulation(project, {
    extensions: [plantExtension(), opcuaAdapterExtension()],
    errorPolicy: 'isolate',
  });
  expect(bundle.diagnostics).toHaveLength(0);
  const adapter = bundle.controllers.find((c) => c.id === 'PLC2') as OpcuaAdapter | undefined;
  if (adapter === undefined) throw new Error('không dựng được adapter PLC2');
  const loop: ClosedLoop = { bundle, fake, adapter };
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

/** Lái sim + scan fake PLC tới khi điều kiện đúng (timeout rộng, tolerance rộng). */
async function driveUntil(l: ClosedLoop, cond: () => boolean, timeoutMs = 15000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    l.bundle.sim.stepOnce();
    l.fake.scan(l.bundle.sim.simTimeMs, 10);
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(
        `driveUntil timeout sau ${String(timeoutMs)}ms (simTime=${String(l.bundle.sim.simTimeMs)}ms, RUN_CMD=${String(readBool(l.bundle, 'RUN_CMD'))}, RUN_FB=${String(readBool(l.bundle, 'RUN_FB'))})`,
      );
    }
    await sleep(5);
  }
}

describe('vòng kín OPC UA — Chế độ B (M4 §9)', () => {
  it(
    'A: khởi động → RUN_FB true; STOP_OK false → dừng (RUN_FB false)',
    async () => {
      const l = await makeClosedLoop();
      // OVL_OK do plant giữ (owner 'plant') — đợi plant ghi true rồi mới start.
      await driveUntil(l, () => readBool(l.bundle, 'OVL_OK'));
      setBool(l.bundle, 'STOP_OK', true);
      setBool(l.bundle, 'PERM', true);
      setBool(l.bundle, 'START_PB', true);
      // RUN_CMD từ PLC về sim, plant chạy sau startDelay → RUN_FB true.
      await driveUntil(l, () => readBool(l.bundle, 'RUN_FB'));
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(true);
      // Nhả START_PB không dừng motor (seal chốt) — dừng bằng STOP_OK false.
      setBool(l.bundle, 'START_PB', false);
      await sleep(200);
      expect(readBool(l.bundle, 'RUN_FB')).toBe(true);
      setBool(l.bundle, 'STOP_OK', false);
      await driveUntil(l, () => !readBool(l.bundle, 'RUN_FB'));
      expect(readBool(l.bundle, 'RUN_CMD')).toBe(false);
    },
    20000,
  );

  it(
    'B: đang chạy, inject overload → trip (RUN_FB false, FAULT_LAMP true) dù START_PB vẫn true',
    async () => {
      const l = await makeClosedLoop();
      await driveUntil(l, () => readBool(l.bundle, 'OVL_OK'));
      setBool(l.bundle, 'STOP_OK', true);
      setBool(l.bundle, 'PERM', true);
      setBool(l.bundle, 'START_PB', true);
      await driveUntil(l, () => readBool(l.bundle, 'RUN_FB'));
      // Quá tải qua plant (OVL_OK là tag plant-owned, test không set trực tiếp).
      getPlant(l.bundle).injectFault({
        target: { equipment: 'M01', fault: 'overload' },
        when: { at: 'now' },
      });
      // RUN_FB false trước (plant trip ngay); đợi thêm vòng PLC: OVL_OK false
      // → PLC → qFault → RUN_CMD false + FAULT_LAMP true.
      await driveUntil(
        l,
        () => !readBool(l.bundle, 'RUN_CMD') && readBool(l.bundle, 'FAULT_LAMP'),
      );
      expect(readBool(l.bundle, 'RUN_FB')).toBe(false);
      // START_PB vẫn giữ true nhưng motor đã trip, không tự chạy lại.
      expect(readBool(l.bundle, 'START_PB')).toBe(true);
    },
    20000,
  );
});
