// Equipment Model DSL mẫu built-in — @vcs/packs (P6.5.2 Q2).
// Data thuần YAML trong pack core-equipment: motor_dol_dsl +
// valve_onoff_dsl đối chiếu model code @vcs/plant bằng test timeline
// ở server (process không import plant). Golden tính tay theo ngữ
// nghĩa model code (motor_dol 6 luật, valve_onoff vị trí %/limit
// switch); hash canonical kiểm bởi validator khi cài/bật pack.
// Giới hạn khai rõ: chưa thay 9 model plant trong sim; fault params
// đặc biệt của code (stuckAtPos pct, slowTravel factor) biểu diễn
// bằng param DSL (slowTravelFactor) hoặc đóng băng tại vị trí hiện
// tại; accel/coast = 0 của code (rate vô hạn) DSL yêu cầu >= 1ms.

export const MOTOR_DOL_DSL_YAML = `# motor_dol_dsl — DSL đối chiếu model code motor_dol (M2 §7.1).
# 6 luật theo thứ tự, một chuyển/bước; speed/current theo state sau chuyển.
kind: equipmentModelDsl
version: 1
id: motor_dol_dsl
title: { vi: "Động cơ DOL (DSL)", en: "DOL motor (DSL)" }
description:
  vi: "Bản DSL data thuần của motor_dol: máy trạng thái 5 trạng thái, tốc độ/dòng/inrush. Chưa thay model plant trong sim; chưa modelApproved."
  en: "Data-only DSL twin of motor_dol: 5-state machine, speed/current/inrush. Does not replace the plant model yet; not modelApproved."
roles:
  - { name: runCmd, kind: DO, dataType: Bool, description: "Lệnh chạy từ PLC" }
  - { name: runFb, kind: DI, dataType: Bool, output: "state == 'RUNNING' || state == 'STOPPING'" }
  - { name: ready, kind: DI, dataType: Bool, optional: true, output: "!fault_notReady && state != 'TRIPPED'" }
  - { name: remote, kind: DI, dataType: Bool, optional: true, output: "!fault_localMode" }
  - { name: overloadOk, kind: DI, dataType: Bool, optional: true, output: "(overloadNC && state != 'TRIPPED') || (!overloadNC && state == 'TRIPPED')" }
  - { name: currentFb, kind: AI, dataType: Int, unit: A, optional: true, output: "currentA" }
  - { name: hmiStart, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiStop, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiAuto, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiMan, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiReset, kind: MEM, dataType: Bool, optional: true }
params:
  - { name: startDelayMs, type: number, default: 500, unit: ms, min: 0 }
  - { name: stopDelayMs, type: number, default: 800, unit: ms, min: 0 }
  - { name: accelTimeMs, type: number, default: 1500, unit: ms, min: 1 }
  - { name: coastTimeMs, type: number, default: 3000, unit: ms, min: 1 }
  - { name: tripDelayMs, type: number, default: 0, unit: ms, min: 0 }
  - { name: overloadResetMs, type: number, default: 1000, unit: ms, min: 0 }
  - { name: resetRequiresCmdOff, type: boolean, default: true }
  - { name: overloadNC, type: boolean, default: true }
  - { name: ratedCurrentA, type: number, default: 0, unit: A, min: 0 }
  - { name: noLoadCurrentFrac, type: number, default: 0.35, min: 0, max: 1 }
  - { name: loadFraction, type: number, default: 0.8, min: 0, max: 1 }
  - { name: inrushMult, type: number, default: 6, min: 1 }
  - { name: inrushMs, type: number, default: 1000, unit: ms, min: 0 }
state:
  - { name: state, type: string, init: STOPPED }
  - { name: t0, type: number, init: 0 }
  - { name: t1, type: number, init: 0 }
  - { name: speedPct, type: number, init: 0 }
  - { name: target, type: number, init: 0 }
  - { name: inrushA, type: number, init: 0 }
  - { name: currentA, type: number, init: 0 }
faults:
  - { id: overload, description: "Quá tải — trip sau tripDelayMs" }
  - { id: failToStart, description: "Không khởi động được" }
  - { id: contactorStuck, description: "Contactor dính — giữ RUNNING dù hết lệnh" }
  - { id: notReady, description: "Không sẵn sàng" }
  - { id: localMode, description: "Chế độ local" }
observables:
  - { key: state, expr: "state" }
  - { key: speedPct, expr: "speedPct", unit: "%" }
  - { key: currentA, expr: "currentA", unit: A }
  - { key: running, expr: "speedPct > 5" }
  - { key: energized, expr: "state == 'STARTING' || state == 'RUNNING'" }
presets:
  overloadTrip: { fault: overload, description: "Quá tải" }
step:
  transitions:
    - when: "fault_overload && (state == 'STARTING' || state == 'RUNNING') && simTimeMs - faultSince_overload >= tripDelayMs"
      set: { state: "'TRIPPED'" }
    - when: "state == 'STOPPED' && runCmd && !fault_localMode && !fault_notReady && !fault_failToStart"
      set: { state: "'STARTING'", t0: "simTimeMs" }
    - when: "state == 'STARTING' && !runCmd"
      set: { state: "'STOPPED'" }
    - when: "state == 'STARTING' && simTimeMs - t0 >= startDelayMs"
      set: { state: "'RUNNING'" }
    - when: "state == 'RUNNING' && !runCmd && !fault_contactorStuck"
      set: { state: "'STOPPING'", t1: "simTimeMs" }
    - when: "state == 'STOPPING' && simTimeMs - t1 >= stopDelayMs"
      set: { state: "'STOPPED'" }
    - when: "state == 'TRIPPED' && !fault_overload && faultClearedAt_overload >= 0 && simTimeMs - faultClearedAt_overload >= overloadResetMs && (!resetRequiresCmdOff || !runCmd)"
      set: { state: "'STOPPED'" }
  equations:
    - { set: target, when: "state == 'STARTING' || state == 'RUNNING'", expr: "100" }
    - { set: target, when: "state != 'STARTING' && state != 'RUNNING'", expr: "0" }
    - { set: speedPct, expr: "speedPct + min(max(target - speedPct, -100 * dtMs / coastTimeMs), 100 * dtMs / accelTimeMs)" }
    - { set: inrushA, when: "simTimeMs - t0 < inrushMs", expr: "ratedCurrentA * (inrushMult - 1) * (1 - (simTimeMs - t0) / inrushMs)" }
    - { set: inrushA, when: "simTimeMs - t0 >= inrushMs", expr: "0" }
    - { set: currentA, when: "(state == 'STARTING' || state == 'RUNNING') && ratedCurrentA > 0", expr: "ratedCurrentA * (noLoadCurrentFrac + (1 - noLoadCurrentFrac) * loadFraction * speedPct / 100) + inrushA" }
    - { set: currentA, when: "state != 'STARTING' && state != 'RUNNING'", expr: "0" }
    - { set: currentA, when: "ratedCurrentA <= 0", expr: "0" }
golden:
  stepMs: 100
  durationMs: 4000
  tolerance: 0.00001
  params: { ratedCurrentA: 100 }
  inputs:
    - { atMs: 0, set: { runCmd: true } }
    - { atMs: 3000, set: { runCmd: false } }
  expect:
    # t=0 STARTING, speed=100*100/1500=6.666667, current=38.466667+500 inrush
    - { atMs: 0, values: { state: STARTING, runFb: false, speedPct: 6.666667, currentA: 538.466667 } }
    # t=500 RUNNING (đủ startDelay), speed=40, current=55.8+250
    - { atMs: 500, values: { state: RUNNING, runFb: true, speedPct: 40, currentA: 305.8 } }
    # t=1000 hết inrush, speed=73.333333, current=73.133333
    - { atMs: 1000, values: { state: RUNNING, speedPct: 73.333333, currentA: 73.133333 } }
    - { atMs: 1500, values: { state: RUNNING, speedPct: 100, currentA: 87 } }
    # t=3000 hết lệnh -> STOPPING, speed=100-100*100/3000=96.666667, runFb còn true
    - { atMs: 3000, values: { state: STOPPING, runFb: true, speedPct: 96.666667, currentA: 0 } }
    # t=3800 đủ stopDelay -> STOPPED, speed=70 (9 bước coast), runFb false
    - { atMs: 3800, values: { state: STOPPED, runFb: false, speedPct: 70 } }
  hash: "6b285b82d84e2a4929408a101e9f8e14bd9783264fcaa2ba181f64baeb22ea17"
`;

export const VALVE_ONOFF_DSL_YAML = `# valve_onoff_dsl — DSL đối chiếu model code valve_onoff (M2 §7.3).
# Vị trí % theo travelTime, limit switch theo lsThresholdPct, cả hai
# lệnh (double solenoid) -> hold. slowTravel dùng param
# slowTravelFactor (code nhận factor lúc tiêm fault — giới hạn DSL).
kind: equipmentModelDsl
version: 1
id: valve_onoff_dsl
title: { vi: "Van đóng/mở (DSL)", en: "On/off valve (DSL)" }
description:
  vi: "Bản DSL data thuần của valve_onoff: vị trí %, limit switch, fault kẹt/chậm/timeout. Chưa thay model plant trong sim; chưa modelApproved."
  en: "Data-only DSL twin of valve_onoff: position %, limit switches, stuck/slow/timeout faults. Does not replace the plant model yet; not modelApproved."
roles:
  - { name: openCmd, kind: DO, dataType: Bool, description: "Lệnh mở van" }
  - { name: closeCmd, kind: DO, dataType: Bool, optional: true, description: "Lệnh đóng van" }
  - { name: openLs, kind: DI, dataType: Bool, output: "!fault_lsOpenFail && posPct >= 100 - lsThresholdPct" }
  - { name: closedLs, kind: DI, dataType: Bool, output: "!fault_lsClosedFail && posPct <= lsThresholdPct" }
  - name: fault
    kind: DI
    dataType: Bool
    optional: true
    output: "(faultNC && !(fault_stuckOpen || fault_stuckClosed || fault_stuckAtPos || fault_slowTravel || fault_travelTimeout || fault_lsOpenFail || fault_lsClosedFail)) || (!faultNC && (fault_stuckOpen || fault_stuckClosed || fault_stuckAtPos || fault_slowTravel || fault_travelTimeout || fault_lsOpenFail || fault_lsClosedFail))"
  - { name: hmiStart, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiStop, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiAuto, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiMan, kind: MEM, dataType: Bool, optional: true }
  - { name: hmiReset, kind: MEM, dataType: Bool, optional: true }
params:
  - { name: travelTimeMs, type: number, default: 5000, unit: ms, min: 1 }
  - { name: singleSolenoid, type: boolean, default: false }
  - { name: lsThresholdPct, type: number, default: 1, unit: "%", min: 0, max: 50 }
  - { name: initialPosPct, type: number, default: 0, unit: "%", min: 0, max: 100 }
  - { name: bothCmdPolicy, type: string, default: hold }
  - { name: faultNC, type: boolean, default: false }
  - { name: slowTravelFactor, type: number, default: 2, min: 1 }
state:
  - { name: posPct, type: number, init: 0 }
  - { name: dir, type: number, init: 0 }
  - { name: frozenPos, type: number, init: -1 }
  - { name: effectiveTravelMs, type: number, init: 5000 }
  - { name: stateName, type: string, init: CLOSED }
  - { name: initialized, type: boolean, init: false }
faults:
  - { id: stuckOpen, description: "Kẹt mở — ép pos=100" }
  - { id: stuckClosed, description: "Kẹt đóng — ép pos=0" }
  - { id: stuckAtPos, description: "Đóng băng pos tại giá trị lúc fault bật" }
  - { id: slowTravel, description: "Chạy chậm theo slowTravelFactor" }
  - { id: travelTimeout, description: "Không đạt vị trí cuối — pos đóng băng + fault" }
  - { id: lsOpenFail, description: "Limit switch mở luôn false" }
  - { id: lsClosedFail, description: "Limit switch đóng luôn false" }
observables:
  - { key: posPct, expr: "posPct", unit: "%" }
  - { key: moving, expr: "dir != 0" }
  - { key: state, expr: "stateName" }
step:
  equations:
    - { set: dir, when: "singleSolenoid && openCmd", expr: "1" }
    - { set: dir, when: "singleSolenoid && !openCmd", expr: "-1" }
    - { set: dir, when: "!singleSolenoid && openCmd && closeCmd", expr: "0" }
    - { set: dir, when: "!singleSolenoid && openCmd && !closeCmd", expr: "1" }
    - { set: dir, when: "!singleSolenoid && !openCmd && closeCmd", expr: "-1" }
    - { set: dir, when: "!singleSolenoid && !openCmd && !closeCmd", expr: "0" }
    - { set: effectiveTravelMs, when: "fault_slowTravel", expr: "travelTimeMs * slowTravelFactor" }
    - { set: effectiveTravelMs, when: "!fault_slowTravel", expr: "travelTimeMs" }
    - { set: frozenPos, when: "fault_stuckAtPos && frozenPos < 0", expr: "posPct" }
    - { set: frozenPos, when: "!fault_stuckAtPos", expr: "-1" }
    - { set: posPct, when: "!initialized", expr: "initialPosPct" }
    - { set: posPct, when: "fault_stuckOpen", expr: "100" }
    - { set: posPct, when: "!fault_stuckOpen && fault_stuckClosed", expr: "0" }
    - { set: posPct, when: "!fault_stuckOpen && !fault_stuckClosed && fault_stuckAtPos", expr: "frozenPos" }
    - { set: posPct, when: "!fault_stuckOpen && !fault_stuckClosed && !fault_stuckAtPos && !fault_travelTimeout && dir != 0", expr: "min(100, max(0, posPct + dir * 100 * dtMs / effectiveTravelMs))" }
    - { set: stateName, when: "posPct <= 0.000000001", expr: "'CLOSED'" }
    - { set: stateName, when: "posPct >= 99.999999999", expr: "'OPEN'" }
    - { set: stateName, when: "posPct > 0.000000001 && posPct < 99.999999999 && dir > 0", expr: "'OPENING'" }
    - { set: stateName, when: "posPct > 0.000000001 && posPct < 99.999999999 && dir < 0", expr: "'CLOSING'" }
    - { set: stateName, when: "posPct > 0.000000001 && posPct < 99.999999999 && dir == 0", expr: "'INTERMEDIATE'" }
    - { set: initialized, when: "!initialized", expr: "true" }
golden:
  stepMs: 100
  durationMs: 9900
  tolerance: 0.00001
  inputs:
    - { atMs: 0, set: { openCmd: true } }
    - { atMs: 5000, set: { openCmd: false, closeCmd: true } }
  expect:
    # travel 5000ms, dt 100ms -> +2%/bước mở, -2%/bước đóng
    - { atMs: 0, values: { posPct: 2, closedLs: false, state: OPENING, moving: true } }
    - { atMs: 2400, values: { posPct: 50, state: OPENING } }
    - { atMs: 4900, values: { posPct: 100, openLs: true, state: OPEN } }
    - { atMs: 5000, values: { posPct: 98, state: CLOSING } }
    - { atMs: 9900, values: { posPct: 0, closedLs: true, state: CLOSED } }
  hash: "ae32dc76dec1472e5577a5763a379ca14e465999f9760154a7ffdc2406f3716b"
`;
