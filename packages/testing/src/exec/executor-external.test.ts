// Test TS-E040: M3 không chạy baseline/checkpoint với controller ngoài — @vcs/testing (M4 §9, P4.3).
// Sim motor-interlock + controller ngoài stub (kind 'external', không làm gì)
// đăng ký qua extension test-only — đủ để OrchestratorTestHost.hasExternalController() true.
import { describe, expect, it } from 'vitest';
import type { ControllerDef } from '@vcs/schemas';
import type {
  AdapterCapabilities,
  ControllerAdapter,
  ControllerDiagnostics,
  SimulationExtension,
  StepResult,
} from '@vcs/kernel';
import { loadTestFile } from '../dsl/load.js';
import { TestExecutor } from './executor.js';
import { runYaml } from './executor-helpers.js';
import { makeMotorInterlockSim } from './testkit.js';

/**
 * Controller ngoài tối thiểu: kind 'external', không làm gì (chỉ để host
 * thấy). `capabilities`/`asyncStep` tùy chọn để kiểm C4 (M5 §6.8) và C1:
 * vắng capabilities = hành vi M4 (không tất định, không snapshot).
 */
class StubExternalAdapter implements ControllerAdapter {
  readonly kind = 'external' as const;
  readonly id: string;
  // Optional theo interface (exactOptionalPropertyTypes: `| undefined` ở
  // đây sẽ lỗi TS2420) — chỉ gán khi opts có giá trị, vắng = hành vi M4.
  readonly capabilities?: AdapterCapabilities;
  readonly asyncStep: boolean;
  constructor(id: string, opts: { capabilities?: AdapterCapabilities; asyncStep?: boolean } = {}) {
    this.id = id;
    if (opts.capabilities !== undefined) this.capabilities = opts.capabilities;
    this.asyncStep = opts.asyncStep ?? false;
  }
  init(): Promise<void> {
    return Promise.resolve();
  }
  step(): StepResult {
    return this.asyncStep ? Promise.resolve() : undefined;
  }
  reset(): void {}
  snapshot(): unknown {
    return { kind: 'external' };
  }
  restore(): void {}
  getDiagnostics(): ControllerDiagnostics {
    return { state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] };
  }
}

function makeStubExternalExtension(
  opts: { capabilities?: AdapterCapabilities; asyncStep?: boolean } = {},
  tag = 'stub-external',
): SimulationExtension {
  return {
    id: tag,
    apply(ctx) {
      ctx.registerController('external:modbus', (def) => new StubExternalAdapter(def.id, opts));
    },
  };
}

const stubExternalExtension: SimulationExtension = makeStubExternalExtension();

const PLC2_DEF: ControllerDef = {
  id: 'PLC2',
  mode: 'external',
  adapter: 'modbus',
  endpoint: 'tcp://127.0.0.1:1502',
  config: {},
};

const SETUP = `setup:\n  - set: { STOP_OK: true, PERM: true }\n`;

describe('TS-E040 — controller ngoài + baseline/checkpoint', () => {
  it('isolation baseline (mặc định) + controller ngoài → ERROR TS-E040, không chạy bước nào', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [stubExternalExtension],
    });
    expect(sim.host.hasExternalController()).toBe(true);
    const { result } = await runYaml(
      `${SETUP}id: T_ext_baseline\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      { sim },
    );
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E040');
    expect(result.steps).toHaveLength(0);
  });

  it("isolation reset + không checkpoint → chạy bình thường (không bị TS-E040)", async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [stubExternalExtension],
    });
    const { result } = await runYaml(
      `${SETUP}id: T_ext_reset\nisolation: reset\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - wait: { until: "RUN_FB == true", timeout: 2s }\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      { sim },
    );
    expect(result.status).toBe('PASS');
  });

  it('isolation none + checkpoint trong steps → ERROR TS-E040', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [stubExternalExtension],
    });
    const { result } = await runYaml(
      `${SETUP}id: T_ext_cp\nisolation: none\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - checkpoint: cp\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      { sim },
    );
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E040');
  });

  it('isolation reset + checkpoint/restore chỉ trong teardown → ERROR TS-E040 (nhánh teardown)', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [stubExternalExtension],
    });
    const { result } = await runYaml(
      `${SETUP}id: T_ext_td\nisolation: reset\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\nteardown:\n  - checkpoint: cp\n  - restore: cp\n`,
      { sim },
    );
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E040');
  });

  it('đối chứng: không có controller ngoài + baseline → chạy bình thường', async () => {
    const sim = await makeMotorInterlockSim();
    expect(sim.host.hasExternalController()).toBe(false);
    const { result } = await runYaml(
      `${SETUP}id: T_ext_ctrl\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - wait: { until: "RUN_FB == true", timeout: 2s }\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      { sim },
    );
    expect(result.status).toBe('PASS');
  });
});

describe('TS-E040 thu hẹp + TS-W031 (P5.1a, C4, M5 §6.8)', () => {
  const DET_SNAPLESS = { snapshot: false, deterministic: true } as const;
  const DET_SNAP = { snapshot: true, deterministic: true } as const;
  const NONDET = { snapshot: false, deterministic: false } as const;

  it('không tất định khai báo tường minh + baseline → ERROR TS-E040 (như mặc định M4)', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [makeStubExternalExtension({ capabilities: { ...NONDET } }, 'stub-nondet')],
    });
    expect(sim.host.hasNonDeterministicExternal()).toBe(true);
    expect(sim.host.hasSnapshotlessExternal()).toBe(true);
    const { result } = await runYaml(
      `${SETUP}id: T_ext_nondet\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n`,
      { sim },
    );
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E040');
  });

  it('tất định + không snapshot + baseline → PASS, hạ về reset + TS-W031 qua takeWarnings()', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [makeStubExternalExtension({ capabilities: { ...DET_SNAPLESS } }, 'stub-det-snapless')],
    });
    expect(sim.host.hasNonDeterministicExternal()).toBe(false);
    expect(sim.host.hasSnapshotlessExternal()).toBe(true);
    const { result, executor } = await runYaml(
      `${SETUP}id: T_ext_det_snapless\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - wait: { until: "RUN_FB == true", timeout: 2s }\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      { sim },
    );
    expect(result.status).toBe('PASS');
    const warnings = executor.takeWarnings();
    expect(warnings.map((w) => w.code)).toEqual(['TS-W031']);
    expect(warnings[0]?.message).toContain('T_ext_det_snapless');
    // takeWarnings() xóa sau khi lấy.
    expect(executor.takeWarnings()).toEqual([]);
  });

  it('tất định + có snapshot + baseline → PASS, không TS-W031, baseline dùng được', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [makeStubExternalExtension({ capabilities: { ...DET_SNAP } }, 'stub-det-snap')],
    });
    expect(sim.host.hasNonDeterministicExternal()).toBe(false);
    expect(sim.host.hasSnapshotlessExternal()).toBe(false);
    const { result, executor } = await runYaml(
      `${SETUP}id: T_ext_det_snap\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - wait: { until: "RUN_FB == true", timeout: 2s }\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      { sim },
    );
    expect(result.status).toBe('PASS');
    expect(executor.takeWarnings()).toEqual([]);
  });

  it('tất định + không snapshot + checkpoint trong steps → không bị TS-E040 (cho chạy)', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [makeStubExternalExtension({ capabilities: { ...DET_SNAPLESS } }, 'stub-det-cp')],
    });
    const { result } = await runYaml(
      `${SETUP}id: T_ext_det_cp\nisolation: none\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - checkpoint: cp\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      { sim },
    );
    expect(result.status).not.toBe('ERROR');
    expect(result.error?.code).not.toBe('TS-E040');
  });
});

describe('runTestAsync (P5.1a, C1)', () => {
  async function runYamlAsync(yaml: string, sim: Awaited<ReturnType<typeof makeMotorInterlockSim>>) {
    const loaded = loadTestFile(yaml, 'test.test.yaml', { stepMs: 10 });
    if (loaded.program === undefined) throw new Error('YAML test không nạp được');
    const program = loaded.program;
    const test = program.tests[0];
    if (test === undefined) throw new Error('YAML test không có test nào');
    const executor = new TestExecutor({ host: sim.host, config: program.config });
    const result = await executor.runTestAsync(test, program.suite);
    return { result, executor };
  }

  it('adapter asyncStep → requiresAsync true; runTestAsync PASS; runTest đồng bộ ném SIM-E002', async () => {
    const sim = await makeMotorInterlockSim({
      extraControllers: [PLC2_DEF],
      extraExtensions: [makeStubExternalExtension({ asyncStep: true }, 'stub-async')],
    });
    expect(sim.host.requiresAsync()).toBe(true);
    const { result } = await runYamlAsync(
      `${SETUP}id: T_async\nisolation: reset\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - wait: { until: "RUN_FB == true", timeout: 2s }\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      sim,
    );
    expect(result.status).toBe('PASS');
    // Đường đồng bộ với controller async → SIM-E002 (phải dùng runTestAsync).
    const loaded = loadTestFile(
      `${SETUP}id: T_async_sync\nisolation: reset\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n`,
      'test.test.yaml',
      { stepMs: 10 },
    );
    const program = loaded.program;
    if (program === undefined) throw new Error('YAML test không nạp được');
    const test = program.tests[0];
    if (test === undefined) throw new Error('YAML test không có test nào');
    const executor = new TestExecutor({ host: sim.host, config: program.config });
    expect(() => executor.runTest(test, program.suite)).toThrow(/SIM-E002/);
  });

  it('sim không có adapter async → requiresAsync false; runTestAsync vẫn PASS (đường chung)', async () => {
    const sim = await makeMotorInterlockSim();
    expect(sim.host.requiresAsync()).toBe(false);
    const { result } = await runYamlAsync(
      `${SETUP}id: T_async_plain\nisolation: reset\nsteps:\n  - pulse: { tag: START_PB, ms: 100 }\n  - wait: { until: "RUN_FB == true", timeout: 2s }\n  - expect: [{ assert: "RUN_CMD == true" }]\n`,
      sim,
    );
    expect(result.status).toBe('PASS');
  });
});
