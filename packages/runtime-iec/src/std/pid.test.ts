// Test lõi PID_SIM — kỳ vọng tính tay từ docs/specs/M6-webapp-spec.md/§8.5
// + thuật toán ISA ở pid.ts (P6.2.2). expectedFrom: 'spec' — KHÔNG có
// tài liệu/mẫu PID_Compact trong docs/facts/, mọi tương đương hãng
// UNVERIFIED (docs/semantics.md/§25).

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { initialPidState, stepPid, type PidInputs, type PidState } from './pid.js';

/** Input mặc định khớp init của def PID_SIM (OUT 0..100, Auto, reverse). */
function inp(partial: Partial<PidInputs> = {}): PidInputs {
  return {
    setpoint: 0,
    pv: 0,
    kp: 1,
    ti: 0,
    td: 0,
    tf: 0,
    spMin: -3.4e38,
    spMax: 3.4e38,
    outMin: 0,
    outMax: 100,
    direction: false,
    mode: 1,
    manualValue: 0,
    trackValue: 0,
    reset: false,
    ...partial,
  };
}

/** Chạy một dãy bước dt cố định, trả Out từng bước + state cuối. */
function run(
  inputs: PidInputs,
  steps: number,
  dtMs = 100,
  state: PidState = initialPidState(),
): { outs: number[]; state: PidState } {
  const outs: number[] = [];
  let s = state;
  for (let i = 0; i < steps; i++) {
    const r = stepPid(s, inputs, i === 0 && !s.initialized ? 0 : dtMs);
    s = r.state;
    outs.push(r.outputs.out);
  }
  return { outs, state: s };
}

describe('pid core — P/PI tính tay', () => {
  it('P thuần reverse: SP=50 PV=40 Kp=2 Ti=0 → e=10, Out=20', () => {
    const r = stepPid(initialPidState(), inp({ setpoint: 50, pv: 40, kp: 2 }), 0);
    expect(r.outputs).toEqual({
      out: 20,
      error: 10,
      saturatedHigh: false,
      saturatedLow: false,
      activeMode: 1,
      paramError: false,
    });
  });

  it('P direct: PV=60 SP=50 Kp=2 → e=10, Out=20; reverse cùng số → e=-10, Out kẹp thấp', () => {
    const direct = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 60, kp: 2, direction: true }),
      0,
    );
    expect(direct.outputs.error).toBe(10);
    expect(direct.outputs.out).toBe(20);
    const reverse = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 60, kp: 2, outMin: -100 }),
      0,
    );
    expect(reverse.outputs.error).toBe(-10);
    expect(reverse.outputs.out).toBe(-20);
  });

  it('PI plan: Kp=2 Ti=2 dt=0,1s e=10 → I tăng 1,0/scan, Out 20 rồi 21,22,23', () => {
    const { outs, state } = run(inp({ setpoint: 50, pv: 40, kp: 2, ti: 2 }), 4);
    expect(outs).toEqual([20, 21, 22, 23]);
    expect(state.integral).toBe(3);
  });

  it('Kp=0: Out=0 từ trạng thái mới (P/I/D đều nhân Kp)', () => {
    const { outs } = run(inp({ setpoint: 50, pv: 0, kp: 0, ti: 1, td: 1 }), 3);
    expect(outs).toEqual([0, 0, 0]);
  });

  it('Ti=0 tắt cộng tích phân: Out giữ nguyên P qua nhiều scan', () => {
    const { outs, state } = run(inp({ setpoint: 50, pv: 40, kp: 2, ti: 0 }), 5);
    expect(outs).toEqual([20, 20, 20, 20, 20]);
    expect(state.integral).toBe(0);
  });

  it('không gọi vài scan: dt khoảng thật 5s → I tăng Kp*dt/Ti*e = 1*0,5*10 = 5', () => {
    const first = stepPid(initialPidState(), inp({ setpoint: 10, pv: 0, ti: 10 }), 0);
    const later = stepPid(first.state, inp({ setpoint: 10, pv: 0, ti: 10 }), 5000);
    expect(later.state.integral).toBe(5);
    expect(later.outputs.out).toBe(15);
  });

  it('dt=0 (gọi lại cùng scan): không tích phân, P vẫn cập nhật theo PV mới', () => {
    const first = stepPid(initialPidState(), inp({ setpoint: 50, pv: 40, kp: 2, ti: 2 }), 0);
    const again = stepPid(first.state, inp({ setpoint: 50, pv: 30, kp: 2, ti: 2 }), 0);
    expect(again.state.integral).toBe(0);
    expect(again.outputs.out).toBe(40);
  });

  it('dt âm (thời gian lùi sau restore): như dt=0, không tích phân ngược', () => {
    const first = stepPid(initialPidState(), inp({ setpoint: 50, pv: 40, ti: 2 }), 0);
    const back = stepPid(first.state, inp({ setpoint: 50, pv: 40, ti: 2 }), -100);
    expect(back.state.integral).toBe(0);
    expect(back.outputs.out).toBe(10);
  });

  it('lần gọi đầu: không tích phân/đạo hàm, _prevPV=PV (PV=100 không gây D khổng lồ)', () => {
    const r = stepPid(
      initialPidState(),
      inp({ setpoint: 0, pv: 100, ti: 1, td: 1, outMin: -1000, outMax: 1000 }),
      100,
    );
    expect(r.outputs.out).toBe(-100);
    expect(r.state.integral).toBe(0);
    expect(r.state.deriv).toBe(0);
    expect(r.state.prevPV).toBe(100);
    expect(r.state.initialized).toBe(true);
  });
});

describe('pid core — đạo hàm trên PV', () => {
  it('PV bước 0→10 trong 0,1s, Kp=1 Td=1 Tf=0 reverse → D=-100, Out=-110', () => {
    const first = stepPid(
      initialPidState(),
      inp({ setpoint: 0, pv: 0, td: 1, outMin: -1000, outMax: 1000 }),
      0,
    );
    const r = stepPid(
      first.state,
      inp({ setpoint: 0, pv: 10, td: 1, outMin: -1000, outMax: 1000 }),
      100,
    );
    expect(r.state.deriv).toBe(-100);
    expect(r.outputs.out).toBe(-110);
  });

  it('SP bước không D-kick: PV=10 hằng, SP 10→20, Td=5 → D=0, Out=P=10', () => {
    const first = stepPid(initialPidState(), inp({ setpoint: 10, pv: 10, td: 5 }), 0);
    const r = stepPid(first.state, inp({ setpoint: 20, pv: 10, td: 5 }), 100);
    expect(r.state.deriv).toBe(0);
    expect(r.outputs.out).toBe(10);
  });

  it('lọc đạo hàm Tf=0,1 dt=0,1 → α=0,5: D=-50 rồi PV hằng D=-25', () => {
    const base = { setpoint: 0, td: 1, tf: 0.1, outMin: -1000, outMax: 1000 };
    const first = stepPid(initialPidState(), inp({ ...base, pv: 0 }), 0);
    const step = stepPid(first.state, inp({ ...base, pv: 10 }), 100);
    expect(step.state.deriv).toBe(-50);
    const settle = stepPid(step.state, inp({ ...base, pv: 10 }), 100);
    expect(settle.state.deriv).toBe(-25);
  });

  it('Td=0 tắt đạo hàm: PV nhảy vẫn D=0', () => {
    const first = stepPid(initialPidState(), inp({ setpoint: 0, pv: 0, td: 0, outMin: -100 }), 0);
    const r = stepPid(first.state, inp({ setpoint: 0, pv: 10, td: 0, outMin: -100 }), 100);
    expect(r.state.deriv).toBe(0);
    expect(r.outputs.out).toBe(-10);
  });

  it('direct: PV tăng → D dương (s=+1)', () => {
    const base = { setpoint: 0, td: 1, direction: true, outMin: -1000, outMax: 1000 };
    const first = stepPid(initialPidState(), inp({ ...base, pv: 0 }), 0);
    const r = stepPid(first.state, inp({ ...base, pv: 10 }), 100);
    expect(r.state.deriv).toBe(100);
    expect(r.outputs.out).toBe(110);
  });
});

describe('pid core — kẹp và bão hòa', () => {
  it('kẹp cao: OutRaw=200 > OUTmax=100 → Out=100, SaturatedHigh', () => {
    const r = stepPid(initialPidState(), inp({ setpoint: 100, pv: 0, kp: 2 }), 0);
    expect(r.outputs.out).toBe(100);
    expect(r.outputs.saturatedHigh).toBe(true);
    expect(r.outputs.saturatedLow).toBe(false);
  });

  it('kẹp thấp: OutRaw=-50 < OUTmin=0 → Out=0, SaturatedLow', () => {
    const r = stepPid(initialPidState(), inp({ setpoint: 0, pv: 50 }), 0);
    expect(r.outputs.out).toBe(0);
    expect(r.outputs.saturatedLow).toBe(true);
    expect(r.outputs.saturatedHigh).toBe(false);
  });

  it('đúng biên OUTmax không bão hòa', () => {
    const r = stepPid(initialPidState(), inp({ setpoint: 50, pv: 0, kp: 2 }), 0);
    expect(r.outputs.out).toBe(100);
    expect(r.outputs.saturatedHigh).toBe(false);
  });

  it('SP kẹp SPmax: SP=80 SPmax=60 PV=50 → e=10 (không phải 30)', () => {
    const r = stepPid(initialPidState(), inp({ setpoint: 80, pv: 50, spMax: 60 }), 0);
    expect(r.outputs.error).toBe(10);
    expect(r.outputs.out).toBe(10);
  });

  it('SP kẹp SPmin: SP=-80 SPmin=-60 PV=-50 reverse → e=-10', () => {
    const r = stepPid(
      initialPidState(),
      inp({ setpoint: -80, pv: -50, spMin: -60, outMin: -100 }),
      0,
    );
    expect(r.outputs.error).toBe(-10);
    expect(r.outputs.out).toBe(-10);
  });

  it('anti-windup back-calculation: bão hòa dài I không phình (I=0 sau mỗi scan)', () => {
    // Kp=1 Ti=1 e=100 dt=0,1: I_pre tăng 10/scan nhưng back-calc
    // (dt/Tt=0,1)*(Out-OutRaw) kéo I về 0 đúng bằng phần vượt.
    const { outs, state } = run(inp({ setpoint: 100, pv: 0, ti: 1, outMax: 10 }), 20);
    expect(outs.every((o) => o === 10)).toBe(true);
    expect(state.integral).toBeCloseTo(0, 9);
  });

  it('hồi phục windup: PV về SP sau bão hòa dài → Out rời bão hòa ngay scan đó', () => {
    const { state } = run(inp({ setpoint: 100, pv: 0, ti: 1, outMax: 10 }), 50);
    const r = stepPid(state, inp({ setpoint: 100, pv: 100, ti: 1, outMax: 10 }), 100);
    expect(r.outputs.out).toBeCloseTo(0, 9);
    expect(r.outputs.saturatedHigh).toBe(false);
  });

  it('Tt=sqrt(Ti*Td) khi Td>0: Ti=4 Td=1 dt=1s bão hòa → I=-32,5 tính tay', () => {
    // Scan 2: I_pre = 0 + 1*(1/4)*100 = 25; OutRaw = 100+25+0 = 125;
    // back-calc (dt/Tt = 1/2)*(10-125) = -57,5 → I = -32,5.
    const first = stepPid(
      initialPidState(),
      inp({ setpoint: 100, pv: 0, ti: 4, td: 1, outMax: 10 }),
      0,
    );
    const r = stepPid(first.state, inp({ setpoint: 100, pv: 0, ti: 4, td: 1, outMax: 10 }), 1000);
    expect(r.state.integral).toBe(-32.5);
    expect(r.outputs.out).toBe(10);
  });
});

describe('pid core — Manual/Tracking/Reset/bumpless', () => {
  it('Manual: Out=ManualValue kẹp, I=Out-P-D', () => {
    const r = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 40, kp: 2, mode: 0, manualValue: 130 }),
      0,
    );
    expect(r.outputs.out).toBe(100);
    expect(r.outputs.saturatedHigh).toBe(true);
    expect(r.outputs.activeMode).toBe(0);
    expect(r.state.integral).toBe(80); // 100 - P(20) - D(0)
  });

  it('Manual→Auto bumpless (Ti=0): |ΔOut| < 1e-6 khi PV/SP không đổi', () => {
    const man = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 40, kp: 2, mode: 0, manualValue: 35 }),
      0,
    );
    const auto = stepPid(man.state, inp({ setpoint: 50, pv: 40, kp: 2, mode: 1 }), 100);
    expect(Math.abs(auto.outputs.out - man.outputs.out)).toBeLessThan(1e-6);
    expect(auto.outputs.out).toBe(35);
  });

  it('Auto→Manual: lấy ManualValue người đặt ngay scan đó', () => {
    const { state } = run(inp({ setpoint: 50, pv: 40, kp: 2, ti: 2 }), 3);
    const man = stepPid(
      state,
      inp({ setpoint: 50, pv: 40, kp: 2, ti: 2, mode: 0, manualValue: 7 }),
      100,
    );
    expect(man.outputs.out).toBe(7);
    expect(man.outputs.activeMode).toBe(0);
  });

  it('Tracking: Out=TrackValue kẹp thấp, ActiveMode=2, I bám bumpless', () => {
    const r = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 40, kp: 2, mode: 2, trackValue: -5 }),
      0,
    );
    expect(r.outputs.out).toBe(0);
    expect(r.outputs.saturatedLow).toBe(true);
    expect(r.outputs.activeMode).toBe(2);
    expect(r.state.integral).toBe(-20); // 0 - 20 - 0
  });

  it('Tracking→Auto bumpless (Ti=0): Out giữ nguyên TrackValue', () => {
    const trk = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 40, kp: 2, mode: 2, trackValue: 42 }),
      0,
    );
    const auto = stepPid(trk.state, inp({ setpoint: 50, pv: 40, kp: 2, mode: 1 }), 100);
    expect(auto.outputs.out).toBe(42);
  });

  it('Manual nhiều scan PV đổi: I cập nhật mỗi scan để Auto không giật', () => {
    let s = initialPidState();
    for (const pv of [40, 45, 30]) {
      s = stepPid(s, inp({ setpoint: 50, pv, kp: 2, mode: 0, manualValue: 35 }), 100).state;
    }
    // PV=30: P=40, I=35-40=-5.
    expect(s.integral).toBe(-5);
    const auto = stepPid(s, inp({ setpoint: 50, pv: 30, kp: 2, mode: 1 }), 100);
    expect(auto.outputs.out).toBe(35);
  });

  it('Reset: I=D=0, _prevPV=PV, Out=kẹp(P) thuần', () => {
    const { state } = run(inp({ setpoint: 50, pv: 40, kp: 2, ti: 2, td: 1 }), 4);
    expect(state.integral).not.toBe(0);
    const r = stepPid(
      state,
      inp({ setpoint: 50, pv: 45, kp: 2, ti: 2, td: 1, reset: true }),
      100,
    );
    expect(r.state.integral).toBe(0);
    expect(r.state.deriv).toBe(0);
    expect(r.state.prevPV).toBe(45);
    expect(r.outputs.out).toBe(10);
  });

  it('Reset thắng Manual: Out từ P, không phải ManualValue', () => {
    const r = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 40, kp: 2, mode: 0, manualValue: 99, reset: true }),
      0,
    );
    expect(r.outputs.out).toBe(20);
    expect(r.outputs.activeMode).toBe(0);
  });

  it('sau Reset bỏ cờ: tích phân chạy lại từ 0', () => {
    const reset = stepPid(
      initialPidState(),
      inp({ setpoint: 50, pv: 40, kp: 2, ti: 2, reset: true }),
      0,
    );
    const next = stepPid(reset.state, inp({ setpoint: 50, pv: 40, kp: 2, ti: 2 }), 100);
    expect(next.outputs.out).toBe(21);
  });
});

describe('pid core — ParamError (PID-E001)', () => {
  const good = inp({ setpoint: 50, pv: 40, kp: 2, ti: 2 });

  it.each([
    ['OUTmin>OUTmax', { outMin: 60, outMax: 50 }],
    ['SPmin>SPmax', { spMin: 10, spMax: -10 }],
    ['Kp âm', { kp: -1 }],
    ['Ti âm', { ti: -1 }],
    ['Td âm', { td: -0.5 }],
    ['Tf âm', { tf: -0.5 }],
    ['Mode lạ 3', { mode: 3 }],
    ['Mode không nguyên 1,5', { mode: 1.5 }],
    ['PV NaN', { pv: Number.NaN }],
    ['SP Inf', { setpoint: Number.POSITIVE_INFINITY }],
    ['Kp NaN', { kp: Number.NaN }],
    ['ManualValue NaN ở Manual', { mode: 0, manualValue: Number.NaN }],
    ['OUTmax Inf', { outMax: Number.POSITIVE_INFINITY }],
  ] as [string, Partial<PidInputs>][])('%s → ParamError, giữ Out/trạng thái', (_name, bad) => {
    const { state } = run(good, 3); // Out=22, I=2
    const r = stepPid(state, inp({ ...good, ...bad }), 100);
    expect(r.outputs.paramError).toBe(true);
    expect(r.outputs.out).toBe(22);
    expect(r.outputs.error).toBe(10);
    expect(r.outputs.activeMode).toBe(1);
    expect(r.state).toEqual(state);
    expect(r.paramErrorReason).toBeTruthy();
  });

  it('ParamError thắng Reset (không tính P với tham số sai)', () => {
    const r = stepPid(initialPidState(), inp({ kp: -1, reset: true, setpoint: 50 }), 0);
    expect(r.outputs.paramError).toBe(true);
    expect(r.outputs.out).toBe(0);
  });

  it('hồi phục sau ParamError: dt tính cả khoảng lỗi, back-calc chặn bùng I', () => {
    const { state } = run(good, 3); // I=2, Out=22
    const err = stepPid(state, inp({ ...good, kp: -1 }), 100);
    // 10 scan lỗi nữa (mỗi scan handler vẫn gọi, dt cộng dồn ở _lastCallMs
    // không cập nhật) rồi sửa: dt tổng 1,1 s → I += 2*(1,1/2)*10 = 11.
    const fixed = stepPid(err.state, good, 1100);
    expect(fixed.outputs.paramError).toBe(false);
    expect(fixed.state.integral).toBe(13);
    expect(fixed.outputs.out).toBe(33);
  });

  it('Ti denormal (dt/Ti tràn Inf, Kp=0): ParamError, không NaN vào trạng thái', () => {
    const first = stepPid(initialPidState(), inp({ mode: 0, manualValue: 5 }), 0);
    const r = stepPid(first.state, inp({ kp: 0, ti: 5e-324 }), 1);
    expect(r.outputs.paramError).toBe(true);
    expect(r.outputs.out).toBe(5);
    expect(r.state).toEqual(first.state);
    expect(Number.isFinite(r.state.integral)).toBe(true);
  });

  it('lý do lỗi nêu đối tượng + hướng sửa', () => {
    const r = stepPid(initialPidState(), inp({ mode: 7 }), 0);
    expect(r.paramErrorReason).toContain('Mode');
    expect(r.paramErrorReason).toContain('0 (Manual)');
  });
});

describe('pid core — vòng kín bậc nhất + property', () => {
  it('đáp ứng bước: plant bậc nhất tau=10s, SP=50, Kp=2 Ti=5 → PV hội tụ 50', () => {
    let s = initialPidState();
    let pv = 0;
    const dtS = 0.1;
    for (let i = 0; i < 2000; i++) {
      const r = stepPid(s, inp({ setpoint: 50, pv, kp: 2, ti: 5 }), i === 0 ? 0 : 100);
      s = r.state;
      // Plant: dPV/dt = (Out - PV)/tau (gain 1, Out 0..100 ↔ PV 0..100).
      pv += (dtS / 10) * (r.outputs.out - pv);
    }
    expect(Math.abs(pv - 50)).toBeLessThan(0.5);
    expect(Math.abs(s.prevOut - 50)).toBeLessThan(1);
  });

  it('property: Out luôn trong giới hạn, hữu hạn, tất định bit', () => {
    const stepArb = fc.record({
      setpoint: fc.double({ min: -100, max: 100, noNaN: true }),
      pv: fc.double({ min: -100, max: 100, noNaN: true }),
      kp: fc.double({ min: 0, max: 10, noNaN: true }),
      ti: fc.oneof(fc.constant(0), fc.double({ min: 0.01, max: 20, noNaN: true })),
      td: fc.oneof(fc.constant(0), fc.double({ min: 0.01, max: 5, noNaN: true })),
      tf: fc.double({ min: 0, max: 2, noNaN: true }),
      mode: fc.constantFrom(0, 1, 2),
      manualValue: fc.double({ min: -50, max: 150, noNaN: true }),
      trackValue: fc.double({ min: -50, max: 150, noNaN: true }),
      direction: fc.boolean(),
      reset: fc.boolean(),
      dtMs: fc.integer({ min: 0, max: 5000 }),
    });
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1, maxLength: 40 }), (steps) => {
        const runOnce = (): PidState[] => {
          let s = initialPidState();
          const states: PidState[] = [];
          for (const st of steps) {
            const r = stepPid(s, inp({ ...st, outMin: 0, outMax: 100 }), st.dtMs);
            expect(r.outputs.paramError).toBe(false);
            expect(Number.isFinite(r.outputs.out)).toBe(true);
            expect(r.outputs.out).toBeGreaterThanOrEqual(0);
            expect(r.outputs.out).toBeLessThanOrEqual(100);
            expect(Number.isFinite(r.state.integral)).toBe(true);
            expect(Number.isFinite(r.state.deriv)).toBe(true);
            s = r.state;
            states.push(s);
          }
          return states;
        };
        expect(runOnce()).toEqual(runOnce());
      }),
      { seed: 20261220, numRuns: 200 },
    );
  });

  it('property: bão hòa dài không làm I phình vô hạn (back-calculation)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        fc.integer({ min: 10, max: 200 }),
        (kp, ti, scans) => {
          // e=100 hằng, OUTmax=10: P=100*Kp ≥ 10 luôn bão hòa cao.
          const { state } = run(
            inp({ setpoint: 100, pv: 0, kp, ti, outMax: 10 }),
            scans,
          );
          // I bị kéo về quanh Out-P ≤ 0, không tăng theo số scan.
          expect(state.integral).toBeLessThanOrEqual(10);
          expect(Number.isFinite(state.integral)).toBe(true);
        },
      ),
      { seed: 20261220, numRuns: 100 },
    );
  });
});
