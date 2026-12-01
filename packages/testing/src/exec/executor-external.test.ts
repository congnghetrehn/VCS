// Test TS-E040: M3 không chạy baseline/checkpoint với controller ngoài — @vcs/testing (M4 §9, P4.3).
// Sim motor-interlock + controller ngoài stub (kind 'external', không làm gì)
// đăng ký qua extension test-only — đủ để OrchestratorTestHost.hasExternalController() true.
import { describe, expect, it } from 'vitest';
import type { ControllerDef } from '@vcs/schemas';
import type {
  ControllerAdapter,
  ControllerDiagnostics,
  SimulationExtension,
} from '@vcs/kernel';
import { runYaml } from './executor-helpers.js';
import { makeMotorInterlockSim } from './testkit.js';

/** Controller ngoài tối thiểu: kind 'external', không làm gì (chỉ để host thấy). */
class StubExternalAdapter implements ControllerAdapter {
  readonly kind = 'external' as const;
  readonly id: string;
  constructor(id: string) {
    this.id = id;
  }
  init(): Promise<void> {
    return Promise.resolve();
  }
  step(): void {}
  reset(): void {}
  snapshot(): unknown {
    return { kind: 'external' };
  }
  restore(): void {}
  getDiagnostics(): ControllerDiagnostics {
    return { state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] };
  }
}

const stubExternalExtension: SimulationExtension = {
  id: 'stub-external',
  apply(ctx) {
    ctx.registerController('external:modbus', (def) => new StubExternalAdapter(def.id));
  },
};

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
