// Lõi PID mô phỏng — @vcs/runtime-iec (docs/specs/M6-webapp-spec.md/§8.5,
// P6.2.2). Hàm thuần: `stepPid(state, inputs, dtMs) -> { state, outputs }`,
// không I/O, không đồng hồ thật — `dtMs` là khoảng sim ms giữa hai lần gọi
// do handler tính từ `nowMs` và field ẩn `_lastCallMs` trong instance DB.
// Handler (handlers.ts) là adapter mỏng đọc/ghi byte instance DB; toàn bộ
// trạng thái nằm trong DB nên snapshot/restore/retain/journal-replay bao
// trùm như timer/counter.
//
// Thuật toán PID dạng ISA rời rạc:
// - `s = +1` direct-acting (Direction=true: PV tăng → Out tăng),
//   `s = -1` reverse-acting (mặc định: PV tăng → Out giảm).
// - SP kẹp `SPmin..SPmax` trước khi tính; `e = s * (PV - SPc)` nên
//   reverse cho `e = SPc - PV`, direct cho `e = PV - SPc`.
// - `P = Kp * e`; đạo hàm TRÊN PV (không D-kick khi SP bước):
//   `D = α*Dprev + (1-α)*(s*Kp*Td*(PV-PVprev)/dt_s)`, `α = Tf/(Tf+dt_s)`.
// - Tích phân chỉ ở Auto khi `Ti > 0`: `I += Kp*(dt_s/Ti)*e` rồi
//   back-calculation chống windup `I += (dt_s/Tt)*(Out - OutRaw)` với
//   `Tt = Ti` (khi `Td > 0`: `Tt = sqrt(Ti*Td)`).
// - Manual/Tracking: Out = giá trị người đặt (kẹp OUTmin..OUTmax) và mỗi
//   lần gọi `I = Out - P - D` để chuyển về Auto không giật (bumpless).
// - Reset thắng Manual/Tracking/Auto: `I = D = 0`, `_prevPV = PV`,
//   Out = kẹp(P). Tham số sai thắng cả Reset (không tính được P tin cậy):
//   ParamError, giữ nguyên Out/trạng thái, mã PID-E001, không throw.
//
// Đây là mô phỏng đơn giản hóa của VCS, KHÔNG phải PID_Compact của Siemens:
// docs/facts/ không có tài liệu PID_Compact nên mọi tương đương hãng là
// UNVERIFIED (xem docs/semantics.md/§25). Không autotune, không lọc PV/SP,
// không ramp SP, không giới hạn tốc độ OUT, không deadband.

/** Chế độ PID_SIM: 0 Manual, 1 Auto, 2 Tracking. */
export type PidMode = 0 | 1 | 2;

export interface PidInputs {
  setpoint: number;
  pv: number;
  /** Hệ số tỉ lệ (≥ 0; 0 = tắt P/I/D theo công thức ISA). */
  kp: number;
  /** Thời gian tích phân, giây; ≤ 0 tắt cộng tích phân (I giữ làm bias). */
  ti: number;
  /** Thời gian đạo hàm, giây; ≤ 0 tắt đạo hàm (D = 0). */
  td: number;
  /** Hằng số lọc đạo hàm, giây; 0 = không lọc. */
  tf: number;
  spMin: number;
  spMax: number;
  outMin: number;
  outMax: number;
  /** false = reverse-acting (mặc định), true = direct-acting. */
  direction: boolean;
  mode: number;
  manualValue: number;
  trackValue: number;
  reset: boolean;
}

/**
 * Trạng thái PID. Bảy field đầu nằm ở field ẩn instance DB
 * (`_integral`…`_initialized`); `prevError`, `prevSaturatedHigh/Low`,
 * `prevActiveMode` handler đọc lại từ output DB (Error, SaturatedHigh/Low,
 * ActiveMode) để giữ nguyên output khi ParamError mà không cần field ẩn
 * thêm ngoài plan.
 */
export interface PidState {
  integral: number;
  deriv: number;
  prevPV: number;
  prevOut: number;
  lastCallMs: number;
  prevMode: number;
  initialized: boolean;
  prevError: number;
  prevSaturatedHigh: boolean;
  prevSaturatedLow: boolean;
  prevActiveMode: number;
}

export interface PidOutputs {
  out: number;
  error: number;
  saturatedHigh: boolean;
  saturatedLow: boolean;
  activeMode: number;
  paramError: boolean;
}

export interface PidStepResult {
  state: PidState;
  outputs: PidOutputs;
  /** Lý do ParamError (đối tượng + nguyên nhân + hướng sửa); vắng = hợp lệ. */
  paramErrorReason?: string;
}

/** Trạng thái ban đầu (instance DB mới: mọi field 0/false, ActiveMode=1). */
export function initialPidState(): PidState {
  return {
    integral: 0,
    deriv: 0,
    prevPV: 0,
    prevOut: 0,
    lastCallMs: 0,
    prevMode: 1,
    initialized: false,
    prevError: 0,
    prevSaturatedHigh: false,
    prevSaturatedLow: false,
    prevActiveMode: 1,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

/** Chuẩn hóa -0 thành +0 (e = -1*0 ở reverse; DB Real/watch không hiện -0). */
function nz(v: number): number {
  return v === 0 ? 0 : v;
}

/**
 * Kiểm tra tham số; trả lý do lỗi đầu tiên gặp (thứ tự cố định để tất
 * định) hoặc `undefined` khi hợp lệ. Mọi Real phải hữu hạn — NaN/Inf ở
 * bất kỳ input số nào cũng là ParamError, không để NaN lan vào trạng thái.
 */
function validateInputs(inp: PidInputs): string | undefined {
  const reals: [string, number][] = [
    ['Setpoint', inp.setpoint],
    ['PV', inp.pv],
    ['Kp', inp.kp],
    ['Ti', inp.ti],
    ['Td', inp.td],
    ['Tf', inp.tf],
    ['SPmin', inp.spMin],
    ['SPmax', inp.spMax],
    ['OUTmin', inp.outMin],
    ['OUTmax', inp.outMax],
    ['ManualValue', inp.manualValue],
    ['TrackValue', inp.trackValue],
  ];
  for (const [name, v] of reals) {
    if (!Number.isFinite(v)) {
      return `tham số '${name}' không hữu hạn (${String(v)}) — đặt giá trị Real hữu hạn`;
    }
  }
  if (inp.kp < 0) return `Kp âm (${String(inp.kp)}) — Kp phải ≥ 0, đổi Direction nếu cần đổi chiều tác động`;
  if (inp.ti < 0) return `Ti âm (${String(inp.ti)} s) — Ti phải ≥ 0 (0 = tắt tích phân)`;
  if (inp.td < 0) return `Td âm (${String(inp.td)} s) — Td phải ≥ 0 (0 = tắt đạo hàm)`;
  if (inp.tf < 0) return `Tf âm (${String(inp.tf)} s) — Tf phải ≥ 0 (0 = không lọc đạo hàm)`;
  if (inp.spMin > inp.spMax) {
    return `SPmin (${String(inp.spMin)}) > SPmax (${String(inp.spMax)}) — đặt SPmin ≤ SPmax`;
  }
  if (inp.outMin > inp.outMax) {
    return `OUTmin (${String(inp.outMin)}) > OUTmax (${String(inp.outMax)}) — đặt OUTmin ≤ OUTmax`;
  }
  if (inp.mode !== 0 && inp.mode !== 1 && inp.mode !== 2) {
    return `Mode lạ (${String(inp.mode)}) — Mode chỉ nhận 0 (Manual), 1 (Auto), 2 (Tracking)`;
  }
  return undefined;
}


/** ParamError: giữ nguyên trạng thái + Out cũ, không cập nhật gì — kể cả
 * _lastCallMs, nên dt lần gọi hợp lệ kế tiếp tính cả khoảng lỗi
 * (back-calculation kéo I về Out nên không bùng windup; người dùng Reset
 * nếu muốn xóa hẳn lịch sử). */
function paramErrorResult(state: PidState, reason: string): PidStepResult {
  return {
    state: { ...state },
    outputs: {
      out: state.prevOut,
      error: state.prevError,
      saturatedHigh: state.prevSaturatedHigh,
      saturatedLow: state.prevSaturatedLow,
      activeMode: state.prevActiveMode,
      paramError: true,
    },
    paramErrorReason: reason,
  };
}

/**
 * Một bước PID. `dtMs` = sim ms từ lần gọi trước (handler tính); lần gọi
 * đầu handler truyền 0. `dtMs ≤ 0` (gọi lại cùng scan, thời gian lùi sau
 * restore) = không tích phân/đạo hàm bước này nhưng vẫn tính P/Out và
 * cập nhật `_prevPV`. Không gọi vài scan thì dt là khoảng thật — PID
 * không tự chạy khi không gọi (khác timer OQ-457).
 */
export function stepPid(state: PidState, inp: PidInputs, dtMs: number): PidStepResult {
  const reason = validateInputs(inp);
  if (reason !== undefined) {
    return paramErrorResult(state, reason);
  }

  const mode = inp.mode as PidMode;
  const s = inp.direction ? 1 : -1;
  const spc = clamp(inp.setpoint, inp.spMin, inp.spMax);
  const e = nz(s * (inp.pv - spc));
  const p = inp.kp * e;
  if (!Number.isFinite(e) || !Number.isFinite(p)) {
    return paramErrorResult(
      state,
      'tràn số học khi tính sai lệch/P (PV/SP/Kp quá cực đoan) — thu hẹp khoảng PV/SP hoặc Kp',
    );
  }
  const dtS = dtMs > 0 ? dtMs / 1000 : 0;
  const first = !state.initialized;

  // Đạo hàm trên PV, cập nhật ở mọi mode (trừ Reset/first/dt=0) để
  // I = Out - P - D ở Manual/Tracking và bước Auto đầu tiên cùng một D.
  let deriv = state.deriv;
  if (inp.td <= 0) {
    deriv = 0;
  } else if (!first && dtS > 0) {
    const alpha = inp.tf / (inp.tf + dtS);
    const raw = (s * inp.kp * inp.td * (inp.pv - state.prevPV)) / dtS;
    deriv = alpha * state.deriv + (1 - alpha) * raw;
  }

  let integral = state.integral;
  let outRaw: number;
  if (inp.reset) {
    integral = 0;
    deriv = 0;
    outRaw = p;
  } else if (mode === 0 || mode === 2) {
    outRaw = mode === 0 ? inp.manualValue : inp.trackValue;
    // Bumpless: I bám theo Out đã kẹp trừ P/D hiện tại.
    integral = clamp(outRaw, inp.outMin, inp.outMax) - p - deriv;
  } else {
    if (!first && dtS > 0 && inp.ti > 0) {
      integral = state.integral + inp.kp * (dtS / inp.ti) * e;
      outRaw = p + integral + deriv;
      const outClamped = clamp(outRaw, inp.outMin, inp.outMax);
      if (outClamped !== outRaw) {
        const tt = inp.td > 0 ? Math.sqrt(inp.ti * inp.td) : inp.ti;
        integral += (dtS / tt) * (outClamped - outRaw);
      }
    } else {
      outRaw = p + integral + deriv;
    }
  }

  if (!Number.isFinite(integral) || !Number.isFinite(deriv) || !Number.isFinite(outRaw)) {
    // Ti/Td denormal hoặc Kp*e cực đoan: dt/Ti tràn Inf, 0*Inf = NaN —
    // chặn ở ParamError thay vì để NaN vào trạng thái instance DB.
    return paramErrorResult(
      state,
      'tràn số học khi tính I/D (Ti/Td quá nhỏ hoặc Kp quá lớn) — tăng Ti/Td hoặc giảm Kp',
    );
  }

  const out = nz(clamp(outRaw, inp.outMin, inp.outMax));
  const saturatedHigh = outRaw > inp.outMax;
  const saturatedLow = outRaw < inp.outMin;
  return {
    state: {
      integral: nz(integral),
      deriv: nz(deriv),
      prevPV: inp.pv,
      prevOut: out,
      lastCallMs: state.lastCallMs + dtMs,
      prevMode: mode,
      initialized: true,
      prevError: e,
      prevSaturatedHigh: saturatedHigh,
      prevSaturatedLow: saturatedLow,
      prevActiveMode: mode,
    },
    outputs: {
      out,
      error: e,
      saturatedHigh,
      saturatedLow,
      activeMode: mode,
      paramError: false,
    },
  };
}
