// Đối chiếu timeline Equipment DSL built-in (motor_dol_dsl,
// valve_onoff_dsl trong core-equipment) với model code @vcs/plant
// (motor_dol, valve_onoff) — P6.5.2 Q2=A. Chạy model code thật qua
// step(ctx, slots) với ctx giả lập tối thiểu (cmd/emit/fault/obs),
// cùng đầu vào/fault/dt; mọi bước so state/speed/current/pos/limit.
// DSL chưa thay model plant trong sim — test này là bằng chứng hai
// bản cùng ngữ nghĩa trên timeline đã chọn, không phải FAT.
import { describe, expect, it } from 'vitest';
import { MOTOR_DOL_DSL_YAML, VALVE_ONOFF_DSL_YAML } from '@vcs/packs';
import {
  motorDolModel,
  valveOnoffModel,
  type EquipmentModel,
  type ModelSlots,
  type StepCtx,
} from '@vcs/plant';
import {
  EquipmentInstance,
  compileEquipmentModel,
  parseEquipmentModelYaml,
} from '@vcs/process';

interface CodeRun {
  values: Record<string, number | boolean | string>;
}

/** Chạy một model code theo timeline đầu vào/fault cho trước. */
function runCodeModel<P, S>(
  model: EquipmentModel<P, S>,
  params: P,
  timeline: Array<{
    tMs: number;
    inputs: Record<string, boolean | number>;
    faults: ReadonlySet<string>;
  }>,
  dtMs: number,
): CodeRun[] {
  const roleNames = model.roles.map((r) => r.role);
  const obsNames = model.observables.map((o) => o.key);
  const faultNames = model.faults.map((f) => f.id);
  const slots = {
    role: Object.fromEntries(roleNames.map((n, i) => [n, i])),
    obs: Object.fromEntries(obsNames.map((n, i) => [n, i])),
    fault: Object.fromEntries(faultNames.map((n, i) => [n, i])),
    source: {},
  } as unknown as ModelSlots;
  const state = model.init(params, () => 0.5);
  const faultSince = new Map<string, number>();
  const faultCleared = new Map<string, number>();
  const out: CodeRun[] = [];
  for (const point of timeline) {
    for (const name of faultNames) {
      if (point.faults.has(name) && !faultSince.has(name)) {
        faultSince.set(name, point.tMs);
        faultCleared.delete(name);
      }
      if (!point.faults.has(name) && faultSince.has(name)) {
        faultSince.delete(name);
        faultCleared.set(name, point.tMs);
      }
    }
    const values: Record<string, number | boolean | string> = {};
    const ctx = {
      dtMs,
      simTimeMs: point.tMs,
      params,
      state,
      cmd: (slot: number | undefined) =>
        slot === undefined ? undefined : point.inputs[roleNames[slot] ?? ''],
      has: (slot: number | undefined) =>
        slot !== undefined && roleNames[slot] !== undefined && roleNames[slot] in point.inputs,
      emit: (slot: number | undefined, v: boolean | number) => {
        if (slot !== undefined && roleNames[slot] !== undefined) {
          values[roleNames[slot]] = v;
        }
      },
      fault: (slot: number | undefined) => {
        const name = slot === undefined ? undefined : faultNames[slot];
        const active = name !== undefined && point.faults.has(name);
        return {
          active,
          params: {},
          sinceMs: name !== undefined ? (faultSince.get(name) ?? 0) : 0,
          ...(name !== undefined && faultCleared.has(name)
            ? { clearedAtMs: faultCleared.get(name) }
            : {}),
        };
      },
      source: () => 0,
      rand: () => 0.5,
      setObs: (slot: number | undefined, v: number | boolean | string) => {
        if (slot !== undefined && obsNames[slot] !== undefined) {
          values[obsNames[slot]] = v;
        }
      },
      getObs: () => undefined,
      log: () => undefined,
    } as unknown as StepCtx<P, S>;
    model.step(ctx, slots);
    out.push({ values });
  }
  return out;
}

function dslInstance(yaml: string, overrides: Record<string, number> = {}): EquipmentInstance {
  const parsed = parseEquipmentModelYaml(yaml, 'dsl.yaml');
  expect(parsed.diagnostics).toEqual([]);
  if (parsed.def === undefined) throw new Error('DSL parse fail');
  const compiled = compileEquipmentModel(parsed.def, 'dsl.yaml');
  expect(compiled.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  if (compiled.model === undefined) throw new Error('DSL compile fail');
  return new EquipmentInstance(compiled.model, overrides);
}

describe('P6.5.2 DSL đối chiếu model code', () => {
  it('motor_dol_dsl ≡ motor_dol: khởi động, overload trip, reset cần cmd off, dừng coast', () => {
    const dtMs = 100;
    const timeline = Array.from({ length: 61 }, (_, i) => {
      const tMs = i * dtMs;
      return {
        tMs,
        inputs: { runCmd: tMs < 3000 },
        faults: new Set<string>(tMs >= 2000 && tMs < 2600 ? ['overload'] : []),
      };
    });
    const code = runCodeModel(
      motorDolModel,
      { ...motorDolModel.defaultParams, ratedCurrentA: 100 },
      timeline,
      dtMs,
    );
    const dsl = dslInstance(MOTOR_DOL_DSL_YAML, { ratedCurrentA: 100 });
    timeline.forEach((point, i) => {
      const r = dsl.step(point.inputs, point.faults, dtMs, point.tMs);
      expect(r.ok, `t=${String(point.tMs)}`).toBe(true);
      const expected = code[i]?.values ?? {};
      expect(r.values.state, `state t=${String(point.tMs)}`).toBe(expected.state);
      expect(r.values.runFb, `runFb t=${String(point.tMs)}`).toBe(expected.runFb);
      expect(
        Math.abs(Number(r.values.speedPct) - Number(expected.speedPct)),
        `speed t=${String(point.tMs)}`,
      ).toBeLessThan(1e-9);
      expect(
        Math.abs(Number(r.values.currentA) - Number(expected.currentA)),
        `current t=${String(point.tMs)}`,
      ).toBeLessThan(1e-9);
    });
    // Mốc ngữ nghĩa: trip tại 2000, reset tại 3600 (clear 2600 + 1000,
    // cmd đã off từ 3000), sau đó STOPPED.
    expect(code[20]?.values.state).toBe('TRIPPED');
    expect(code[36]?.values.state).toBe('STOPPED');
  });

  it('valve_onoff_dsl ≡ valve_onoff: mở, cả hai lệnh hold, đóng, stuckAtPos đóng băng', () => {
    const dtMs = 100;
    const timeline = Array.from({ length: 141 }, (_, i) => {
      const tMs = i * dtMs;
      const openCmd = tMs < 6000;
      const closeCmd = tMs >= 5000;
      return {
        tMs,
        inputs: { openCmd, closeCmd },
        faults: new Set<string>(tMs >= 2000 && tMs < 3000 ? ['stuckAtPos'] : []),
      };
    });
    const code = runCodeModel(valveOnoffModel, valveOnoffModel.defaultParams, timeline, dtMs);
    const dsl = dslInstance(VALVE_ONOFF_DSL_YAML);
    timeline.forEach((point, i) => {
      const r = dsl.step(point.inputs, point.faults, dtMs, point.tMs);
      expect(r.ok, `t=${String(point.tMs)}`).toBe(true);
      const expected = code[i]?.values ?? {};
      expect(
        Math.abs(Number(r.values.posPct) - Number(expected.posPct)),
        `pos t=${String(point.tMs)}`,
      ).toBeLessThan(1e-9);
      expect(r.values.state, `state t=${String(point.tMs)}`).toBe(expected.state);
      expect(r.values.openLs, `openLs t=${String(point.tMs)}`).toBe(expected.openLs);
      expect(r.values.closedLs, `closedLs t=${String(point.tMs)}`).toBe(expected.closedLs);
    });
    // stuckAtPos 2000..2900 đóng băng tại 40% (20 bước * 2%), mở tiếp
    // 3000..4900 tới 80%, cả hai lệnh 5000..5900 hold, đóng từ 6000.
    expect(code[25]?.values.posPct).toBe(40);
    expect(code[55]?.values.posPct).toBe(80);
    expect(code[140]?.values.posPct).toBe(0);
  });
});
