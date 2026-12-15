// M3 qua PlcsimAdapter lockstep thật (fake bridge agent + FB_Motor SCL thật)
// — M5 §6.8: isolation reset + diagnostics info sau chạy; C1 (M5 §2 hàng 1)
// runTestAsync cho controller asyncStep.
// Vòng kín là thật: FB_Motor.scl + OB1.scl biên dịch bằng compileProject,
// plant motor_dol thật, fake chỉ thay PLCSIM/TIA (không có scan tự động).
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { compileProject } from '@vcs/vendor-siemens';
import { createSimulation, type SimulationBundle } from '@vcs/kernel';
import { createTagCatalog, type TagDef } from '@vcs/schemas';
import { plantExtension } from '@vcs/plant';
import { PlcsimAdapter, plcsimAdapterExtension } from '@vcs/comms';
import { FakeBridgeAgent } from '../../packages/comms/test/fixtures/fake-bridge-agent.js';
import {
  createHostResolver,
  loadTestFile,
  OrchestratorTestHost,
  TestExecutor,
  type TestHost,
} from '@vcs/testing';

const SECRET = 'fake-secret';
const SCL_DIR = 'examples/motor-interlock/plc';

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

/** Kiểu observable của motor_dol (như testkit M3 — không export từ package). */
const MOTOR_DOL_OBS_TYPES = {
  'M01.state': 'string',
  'M01.speedPct': 'number',
  'M01.currentA': 'number',
  'M01.running': 'bool',
  'M01.energized': 'bool',
} as const;

interface M3Plcsim {
  bundle: SimulationBundle;
  host: TestHost;
  agent: FakeBridgeAgent;
}

let program: Awaited<ReturnType<typeof compileProject>>['program'];

beforeAll(async () => {
  const sources = [];
  for (const f of ['FB_Motor.scl', 'FB_Motor_DB.scl', 'OB1.scl']) {
    sources.push({ path: f, text: await readFile(`${SCL_DIR}/${f}`, 'utf8') });
  }
  const compiled = compileProject(sources, { tags: [...TAGS] });
  expect(compiled.diagnostics).toEqual([]);
  program = compiled.program;
});

const loops: M3Plcsim[] = [];

async function makeM3Plcsim(): Promise<M3Plcsim> {
  const agent = new FakeBridgeAgent();
  const port = await agent.listen(0);
  agent.setProgram(program, TAGS);
  const bundle = await createSimulation(
    {
      config: {
        schemaVersion: 1,
        name: 'Motor Interlock (PLCSIM)',
        language: 'vi',
        seed: 1,
        simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
        files: {
          tags: 'tags/tags.yaml',
          comms: 'comms/comms.yaml',
          hmi: 'hmi/',
          plant: 'plant/equipment.yaml',
        },
        controllers: [
          {
            id: 'PLC1',
            mode: 'external',
            adapter: 'plcsim-advanced',
            endpoint: `tcp://127.0.0.1:${String(port)}`,
            config: {
              sync: 'lockstep',
              instance: { name: 'PLC1', mode: 'create', powerOn: true, run: true },
              // Fake bắt buộc hello auth (nghiêm hơn §5.3 loopback).
              tokenEnv: 'VCS_PLC_TOKEN',
              timeouts: { connectMs: 5000, commandMs: 2000, stepMs: 2000 },
              pollMs: 10,
              writeMs: 10,
            },
          },
        ],
      },
      tags: [...TAGS],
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
    },
    {
      extensions: [
        plantExtension(),
        plcsimAdapterExtension({
          readEnv: (name) => (name === 'VCS_PLC_TOKEN' ? SECRET : undefined),
        }),
      ],
    },
  );
  const resolver = createHostResolver(bundle, MOTOR_DOL_OBS_TYPES);
  const host = new OrchestratorTestHost(bundle, { resolver });
  const loop = { bundle, host, agent };
  loops.push(loop);
  return loop;
}

afterEach(async () => {
  for (const l of loops.splice(0)) {
    const adapter = l.bundle.controllers.find((c) => c.id === 'PLC1');
    if (adapter instanceof PlcsimAdapter) await adapter.stop();
    await l.agent.close();
  }
});

/**
 * Như runYaml của @vcs/testing nhưng dùng runTestAsync (adapter lockstep là
 * asyncStep — runTest đồng bộ ném SIM-E002) và sim PLCSIM đã dựng sẵn.
 */
async function runPlcsimYaml(
  yaml: string,
  loop: M3Plcsim,
  executor?: TestExecutor,
): Promise<{ result: Awaited<ReturnType<TestExecutor['runTestAsync']>>; executor: TestExecutor }> {
  const loaded = loadTestFile(yaml, 'test.test.yaml', { stepMs: 10 });
  if (loaded.program === undefined) {
    throw new Error(
      `YAML test không nạp được: ${loaded.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')}`,
    );
  }
  const prog = loaded.program;
  const test = prog.tests[0];
  if (test === undefined) throw new Error('YAML test không có test nào');
  const exec =
    executor ??
    new TestExecutor({
      host: loop.host,
      config: {
        ...prog.config,
        trace: { tags: prog.config.trace.tags, sampleObservablesMs: prog.config.trace.sampleObservablesMs },
        defaults: { ...prog.config.defaults },
      },
    });
  const result = await exec.runTestAsync(test, prog.suite);
  return { result, executor: exec };
}

const SETUP = 'setup:\n  - set: { STOP_OK: true, PERM: true }\n';
const START = '  - pulse: { tag: START_PB, ms: 100 }\n  - wait: { until: "RUN_FB == true", timeout: 2s }\n';

describe('M3 qua PlcsimAdapter lockstep — FB_Motor thật ↔ motor_dol (M5 §6.8)', () => {
  it('T_m3_start: START → RUN_CMD=1, RUN_FB=1 sau startDelay (isolation reset)', async () => {
    const loop = await makeM3Plcsim();
    const { result } = await runPlcsimYaml(
      `${SETUP}id: T_m3_start\nisolation: reset\nsteps:\n${START}  - expect: [{ assert: "RUN_CMD == true" }, { assert: "RUN_FB == true" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
  });

  it('T_m3_seal: nhả START_PB rồi chờ 500ms — seal vẫn giữ RUN_CMD=1', async () => {
    const loop = await makeM3Plcsim();
    const { result } = await runPlcsimYaml(
      `${SETUP}id: T_m3_seal\nisolation: reset\nsteps:\n${START}  - wait: 500ms\n  - expect: [{ assert: "RUN_CMD == true" }, { assert: "RUN_FB == true" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
  });

  it('T_m3_stop: STOP_OK=false → RUN_CMD=0 sau 1 scan, RUN_FB=0 sau stopDelay', async () => {
    const loop = await makeM3Plcsim();
    const { result } = await runPlcsimYaml(
      `${SETUP}id: T_m3_stop\nisolation: reset\nsteps:\n${START}  - set: { STOP_OK: false }\n  - wait: { until: "RUN_CMD == false", timeout: 1s }\n  - wait: { until: "RUN_FB == false", timeout: 2s }\n  - expect: [{ assert: "RUN_CMD == false" }, { assert: "RUN_FB == false" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
  });

  it('T_m3_trip: overload → FAULT_LAMP=1, RUN_CMD=0', async () => {
    const loop = await makeM3Plcsim();
    const { result } = await runPlcsimYaml(
      `${SETUP}id: T_m3_trip\nisolation: reset\nsteps:\n${START}  - inject: { equipment: M01, fault: overload }\n  - wait: { until: "FAULT_LAMP == true", timeout: 5s }\n  - expect: [{ assert: "RUN_CMD == false" }, { assert: "FAULT_LAMP == true" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
  });

  it('T_m3_trip_reset: clearFault + RESET_PB → hết fault, không tự chạy lại', async () => {
    const loop = await makeM3Plcsim();
    const { result } = await runPlcsimYaml(
      `${SETUP}id: T_m3_trip_reset\nisolation: reset\nsteps:\n${START}  - inject: { equipment: M01, fault: overload }\n  - wait: { until: "FAULT_LAMP == true", timeout: 5s }\n  - clearFault: all\n  - wait: { until: "OVL_OK == true", timeout: 2s }\n  - pulse: { tag: RESET_PB, ms: 100 }\n  - wait: { until: "FAULT_LAMP == false", timeout: 2s }\n  - expect: [{ assert: "FAULT_LAMP == false" }, { assert: "RUN_CMD == false" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
  });

  it('T_m3_b11 (OQ-431): set START_PB rồi nhả ngay trong cùng beforeExternals → không khởi động', async () => {
    const loop = await makeM3Plcsim();
    const { result } = await runPlcsimYaml(
      `${SETUP}id: T_m3_b11\nisolation: reset\nsteps:\n  - set: { START_PB: true }\n  - set: { START_PB: false }\n  - wait: 500ms\n  - expect: [{ assert: "RUN_CMD == false" }, { assert: "RUN_FB == false" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
  });

  it('T_m3_reset_twice: cùng executor chạy 2 test liên tiếp (isolation reset gọi adapter.reset() async)', async () => {
    const loop = await makeM3Plcsim();
    const yaml =
      `${SETUP}id: T_m3_reset_twice\nisolation: reset\nsteps:\n${START}  - expect: [{ assert: "RUN_CMD == true" }]\n`;
    const first = await runPlcsimYaml(yaml, loop);
    expect(first.result.status).toBe('PASS');
    const second = await runPlcsimYaml(yaml, loop, first.executor);
    expect(second.result.status).toBe('PASS');
  });

  it('T_m3_diagnostics: sau chạy, getDiagnostics().info có đủ meta FAT (§6.6/§6.8)', async () => {
    const loop = await makeM3Plcsim();
    const { result } = await runPlcsimYaml(
      `${SETUP}id: T_m3_diagnostics\nisolation: reset\nsteps:\n${START}  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
    const adapter = loop.bundle.controllers.find((c) => c.id === 'PLC1');
    expect(adapter).toBeDefined();
    const d = adapter?.getDiagnostics();
    expect(d?.state).toBe('RUN');
    expect(d?.info?.['plcsimVersion']).toBe('fake');
    expect(d?.info?.['apiVersion']).toBe('vbp/1');
    expect(d?.info?.['operatingMode']).toBe('singleStepCT');
    expect(d?.info?.['sync']).toBe('lockstep');
    expect(d?.info?.['cycleCount'] as number).toBeGreaterThan(0);
    expect(d?.info?.['driftMs']).toBe(0);
    expect(d?.info?.['virtualTimeMs'] as number).toBeGreaterThan(0);
  });

  it('T_m3_stop_start: adapter.stop() (await) → DISCONNECTED + RUN=0; start() → chạy lại được', async () => {
    const loop = await makeM3Plcsim();
    const yaml =
      `${SETUP}id: T_m3_stop_start\nisolation: reset\nsteps:\n${START}  - expect: [{ assert: "RUN_CMD == true" }]\n`;
    const first = await runPlcsimYaml(yaml, loop);
    expect(first.result.status).toBe('PASS');
    const adapter = loop.bundle.controllers.find((c) => c.id === 'PLC1');
    expect(adapter).toBeDefined();
    if (!(adapter instanceof PlcsimAdapter)) throw new Error('PLC1 không phải PlcsimAdapter');
    await adapter.stop();
    expect(adapter.getDiagnostics().state).toBe('DISCONNECTED');
    expect(loop.bundle.tags.read('RUN_CMD').value).toBe(false);
    adapter.start();
    const second = await runPlcsimYaml(yaml, loop, first.executor);
    expect(second.result.status).toBe('PASS');
  });

  it('T_m3_baseline: isolation mặc định (baseline) + adapter tất định/không snapshot → PASS, hạ về reset + TS-W031 (C4)', async () => {
    const loop = await makeM3Plcsim();
    const { result, executor } = await runPlcsimYaml(
      `${SETUP}id: T_m3_baseline\nsteps:\n${START}  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      loop,
    );
    expect(result.status).toBe('PASS');
    expect(executor.takeWarnings().map((w) => w.code)).toContain('TS-W031');
  });
});
