// 8 pack built-in — @vcs/packs (M6 §11.4 LB-03, P6.5.1 Q2=A;
// core-twin synthetic P6.6.3 Q3=A).
// Nội dung data thật rút từ định nghĩa core hiện có (equipment model
// @vcs/plant, scenario template P6.3.1, sequence schema P6.3.2,
// symbol/faceplate @vcs/hmi, mẫu báo cáo core-reports, training
// schema P6.4.6, khối quá trình §11.1). pack.yaml + SHA256SUMS sinh
// tất định lúc dựng; registry validate bằng chính validator pack nên
// built-in hỏng sẽ lộ ồn ào. Consumer miền (scenario library,
// faceplate, report, training) vẫn dùng core code hiện có — nối đọc
// nội dung pack theo từng miền là việc phase sau (OQ-665).

import { stringify as stringifyYaml } from 'yaml';
import type { PackManifest } from '@vcs/schemas';
import { buildSha256Sums, type PackFileInput } from './validate.js';
import {
  MOTOR_DOL_DSL_YAML,
  VALVE_ONOFF_DSL_YAML,
} from './builtin-equipment-dsl.js';
import { coreTwinManifestAndContents } from './builtin-twin.js';

export interface BuiltinPack {
  manifest: PackManifest;
  files: PackFileInput[];
}

function makePack(
  manifest: Omit<PackManifest, 'checksums'>,
  contents: Record<string, string | Buffer>,
): BuiltinPack {
  const full: PackManifest = {
    ...manifest,
    checksums: { algorithm: 'sha256', file: 'SHA256SUMS' },
  };
  const files: PackFileInput[] = Object.entries(contents).map(([path, content]) => ({
    path,
    // Buffer (GLB core-twin) giữ nguyên byte để pin sha256 không lệch;
    // text chuẩn hóa newline cuối như 7 pack cũ.
    data: Buffer.isBuffer(content)
      ? Buffer.from(content)
      : Buffer.from(content.endsWith('\n') ? content : `${content}\n`, 'utf8'),
  }));
  files.push({
    path: 'pack.yaml',
    data: Buffer.from(stringifyYaml(full), 'utf8'),
  });
  files.push({
    path: 'SHA256SUMS',
    data: Buffer.from(buildSha256Sums(files), 'utf8'),
  });
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { manifest: full, files };
}

const CORE_EQUIPMENT = makePack(
  {
    id: 'core-equipment',
    version: '1.1.0',
    title: { vi: 'Thiết bị lõi', en: 'Core equipment' },
    description: {
      vi: 'Catalog 9 model thiết bị plant + DSL mẫu motor_dol_dsl/valve_onoff_dsl có golden (P6.5.2), chưa thay model plant.',
      en: 'Catalog of the 9 plant equipment models plus motor_dol_dsl/valve_onoff_dsl DSL samples with golden timelines (P6.5.2); does not replace plant models yet.',
    },
    author: 'VCS',
    requires: { vcs: '>=6.0' },
    provides: { equipmentModels: ['equipment-models/*.yaml'] },
  },
  {
    'README.md': `# core-equipment

Catalog data của 9 model thiết bị đang chạy trong @vcs/plant
(motor_dol, motor_vfd, valve_onoff, valve_ctrl, damper,
analog_sensor, switch_di, silo_bin, conveyor_simple).
Engine plant vẫn dùng model code built-in. Từ P6.5.2 pack kèm hai
DSL data thuần có golden (equipment-models/motor-dol.yaml,
valve-onoff.yaml) đối chiếu model code bằng test timeline;
validator chạy golden khi cài/bật pack, fail là chặn. DSL chưa thay
9 model plant trong sim và chưa modelApproved — không dùng làm bằng
chứng FAT/training official.
`,
    'equipment-models/motor-dol.yaml': MOTOR_DOL_DSL_YAML,
    'equipment-models/valve-onoff.yaml': VALVE_ONOFF_DSL_YAML,
    'equipment-models/catalog.yaml': `kind: equipmentCatalog
version: 1
models:
  - id: motor_dol
    title: { vi: "Động cơ khởi động trực tiếp (DOL)", en: "Direct-on-line motor" }
    roles: [runCmd, runFb, ready, remote, overloadOk, currentFb, hmiStart, hmiStop, hmiAuto, hmiMan, hmiReset]
    observables: [state, speedPct, currentA, running, energized]
    faults: [overload, failToStart, contactorStuck, notReady, localMode]
  - id: motor_vfd
    title: { vi: "Động cơ biến tần (VFD)", en: "VFD motor" }
    roles: [runCmd, speedRef, runFb, speedFb, ready, vfdFaultOk, remote, currentFb, hmiStart, hmiStop, hmiAuto, hmiMan, hmiReset, hmiSetpoint]
    observables: [speedPct, targetPct, currentA, running, state]
    faults: [vfdTrip, rampFail, speedDeviation, commLoss, notReady, localMode]
  - id: valve_onoff
    title: { vi: "Van đóng/mở kèm limit switch", en: "On/off valve with limit switches" }
    roles: [openCmd, closeCmd, openLs, closedLs, fault, hmiStart, hmiStop, hmiAuto, hmiMan, hmiReset]
    observables: [posPct, moving, state]
    faults: [stuckOpen, stuckClosed, stuckAtPos, slowTravel, travelTimeout, lsOpenFail, lsClosedFail]
  - id: valve_ctrl
    title: { vi: "Van điều khiển vị trí theo posRef", en: "Control valve by posRef" }
    roles: [posRef, posFb, fault, closedLs, openLs, hmiAuto, hmiMan, hmiReset, hmiSetpoint]
    observables: [posPct, targetPct]
    faults: [stuck, drift, positionerFail, signalLoss]
  - id: damper
    title: { vi: "Damper điều khiển vị trí (derive valve_ctrl)", en: "Position damper (derived from valve_ctrl)" }
    roles: [posRef, posFb, fault, closedLs, openLs, hmiAuto, hmiMan, hmiReset, hmiSetpoint]
    observables: [posPct, targetPct]
    faults: [stuck, drift, positionerFail, signalLoss]
  - id: analog_sensor
    title: { vi: "Cảm biến tương tự", en: "Analog sensor" }
    roles: [raw]
    observables: [pv, raw]
    faults: [wireBreak, drift, stuck, noise]
  - id: switch_di
    title: { vi: "Công tắc/limit/level/zero-speed/pull-cord", en: "Switch/limit/level/zero-speed/pull-cord" }
    roles: [di]
    observables: [active, di]
    faults: [stuckActive, stuckInactive, chatter]
  - id: silo_bin
    title: { vi: "Silo/bin mức vật liệu", en: "Material silo/bin" }
    roles: [levelRaw, levelHigh, levelLow, levelHighHigh]
    observables: [levelPct, massT, inflowTph, outflowTph]
    faults: []
  - id: conveyor_simple
    title: { vi: "Băng tải đơn giản (motor_dol + trễ vận chuyển)", en: "Simple conveyor (motor_dol + transport delay)" }
    roles: [runCmd, runFb, ready, remote, overloadOk, currentFb, zeroSpeed, pullCord, hmiStart, hmiStop, hmiAuto, hmiMan, hmiReset]
    observables: [state, speedPct, currentA, running, beltSpeedPct, deliveredTph]
    faults: [overload, failToStart, contactorStuck, notReady, localMode, beltSlip, pullCordTrip, beltBlocked]
`,
    'equipment-models/motor_dol.yaml': `kind: equipmentModel
id: motor_dol
version: 1.0.0
title: { vi: "Động cơ khởi động trực tiếp (DOL)", en: "Direct-on-line motor" }
states: [STOPPED, STARTING, RUNNING, STOPPING, TRIPPED]
roles:
  - { role: runCmd, kind: DO, dataType: Bool, description: "Lệnh chạy từ PLC" }
  - { role: runFb, kind: DI, dataType: Bool, description: "Phản hồi đang chạy" }
  - { role: ready, kind: DI, dataType: Bool, optional: true, description: "Sẵn sàng (MCB đóng, không lỗi)" }
  - { role: remote, kind: DI, dataType: Bool, optional: true, description: "Chế độ điều khiển từ xa" }
  - { role: overloadOk, kind: DI, dataType: Bool, optional: true, description: "Không quá tải (đảo theo overloadNC)" }
  - { role: currentFb, kind: AI, dataType: Int, unit: A, optional: true, description: "Dòng điện (A)" }
params:
  startDelayMs: { default: 500, unit: ms }
  stopDelayMs: { default: 800, unit: ms }
  accelTimeMs: { default: 1500, unit: ms }
  coastTimeMs: { default: 3000, unit: ms }
  tripDelayMs: { default: 0, unit: ms }
  overloadResetMs: { default: 1000, unit: ms }
  resetRequiresCmdOff: { default: true }
  overloadNC: { default: true }
  ratedCurrentA: { default: 0, unit: A }
  noLoadCurrentFrac: { default: 0.35 }
  loadFraction: { default: 0.8 }
  inrushMult: { default: 6 }
  inrushMs: { default: 1000, unit: ms }
observables: [state, speedPct, currentA, running, energized]
faults:
  - { id: overload, description: "Quá tải — trip sau tripDelayMs kể từ khi lỗi bật." }
  - { id: failToStart, description: "Không khởi động được — lệnh bị bỏ qua, không dòng." }
  - { id: contactorStuck, description: "Contactor dính — giữ RUNNING dù hết lệnh." }
  - { id: notReady, description: "Không sẵn sàng — không cho chạy." }
  - { id: localMode, description: "Chế độ local — PLC không điều khiển được." }
`,
    'equipment-models/motor_vfd.yaml': `kind: equipmentModel
id: motor_vfd
version: 1.0.0
title: { vi: "Động cơ biến tần (VFD)", en: "VFD motor" }
states: [STOPPED, RAMP_UP, AT_SPEED, RAMP_DOWN, TRIPPED]
roles:
  - { role: runCmd, kind: DO, dataType: Bool, description: "Lệnh chạy từ PLC" }
  - { role: speedRef, kind: AO, dataType: Int, unit: "%", description: "Tốc độ đặt (%)" }
  - { role: runFb, kind: DI, dataType: Bool, description: "Phản hồi đang chạy" }
  - { role: speedFb, kind: AI, dataType: Int, unit: "%", description: "Tốc độ thực (%)" }
  - { role: ready, kind: DI, dataType: Bool, optional: true, description: "Sẵn sàng (không lỗi, không mất truyền thông)" }
  - { role: vfdFaultOk, kind: DI, dataType: Bool, optional: true, description: "Không lỗi biến tần (đảo theo faultNC)" }
  - { role: remote, kind: DI, dataType: Bool, optional: true, description: "Chế độ điều khiển từ xa" }
  - { role: currentFb, kind: AI, dataType: Int, unit: A, optional: true, description: "Dòng điện (A)" }
observables: [speedPct, targetPct, currentA, running, state]
faults:
  - { id: vfdTrip, description: "Biến tần trip — target về 0, giảm tốc theo coastTimeS." }
  - { id: rampFail, description: "Lỗi ramp — tốc độ đứng yên giá trị hiện tại." }
  - { id: speedDeviation, description: "Lệch tốc độ — target lệch ±pct." }
  - { id: commLoss, description: "Mất truyền thông — latch lệnh, speedFb đóng băng, ready=false." }
  - { id: notReady, description: "Không sẵn sàng — không cho chạy." }
  - { id: localMode, description: "Chế độ local — PLC không điều khiển được." }
`,
    'equipment-models/valve_onoff.yaml': `kind: equipmentModel
id: valve_onoff
version: 1.0.0
title: { vi: "Van đóng/mở kèm limit switch", en: "On/off valve with limit switches" }
states: [CLOSED, OPENING, OPEN, CLOSING, INTERMEDIATE]
roles:
  - { role: openCmd, kind: DO, dataType: Bool, description: "Lệnh mở van từ PLC" }
  - { role: closeCmd, kind: DO, dataType: Bool, description: "Lệnh đóng van từ PLC" }
  - { role: openLs, kind: DI, dataType: Bool, description: "Limit switch van mở" }
  - { role: closedLs, kind: DI, dataType: Bool, description: "Limit switch van đóng" }
  - { role: fault, kind: DI, dataType: Bool, optional: true, description: "Lỗi van (đảo theo faultNC)" }
observables: [posPct, moving, state]
faults:
  - { id: stuckOpen, description: "Kẹt mở — ép pos=100." }
  - { id: stuckClosed, description: "Kẹt đóng — ép pos=0." }
  - { id: stuckAtPos, description: "Đóng băng pos tại giá trị lúc fault bật." }
  - { id: slowTravel, description: "Chạy chậm — travelTime hiệu dụng nhân factor." }
  - { id: travelTimeout, description: "Không đạt vị trí cuối — pos đóng băng + fault=true." }
  - { id: lsOpenFail, description: "Limit switch mở luôn false." }
  - { id: lsClosedFail, description: "Limit switch đóng luôn false." }
`,
  },
);

// Scenario template thật từ packages/testing/src/scenario/core (P6.3.1);
// \${...} là placeholder template, không phải nội suy TS.
const CORE_SCENARIOS = makePack(
  {
    id: 'core-scenarios',
    version: '1.0.0',
    title: { vi: 'Kịch bản lõi', en: 'Core scenarios' },
    description: {
      vi: 'Template test lõi motor/valve/analog/conveyor/sequence (tập con của 28 template P6.3.1).',
      en: 'Core test templates for motor/valve/analog/conveyor/sequence (subset of the 28 P6.3.1 templates).',
    },
    author: 'VCS',
    requires: { vcs: '>=6.0', packs: { 'core-equipment': '^1.0' } },
    provides: { scenarioTemplates: ['scenarios/*.yaml'] },
  },
  {
    'README.md': `# core-scenarios

Template kịch bản test lõi theo schema P6.3.1 (kind: template).
Thư viện kịch bản trong app hiện nạp đủ 28 template từ
packages/testing; pack này đóng gói tập con tiêu biểu để chia sẻ/
ghim version theo dự án. Nối consumer đọc pack: OQ-665.
`,
    'scenarios/core.motor.start_stop.yaml': `kind: template
id: core.motor.start_stop
version: 1
title: { vi: "Motor khởi động/dừng", en: "Motor start/stop" }
description: { vi: "Khởi động đủ chuỗi tiền điều kiện, có phản hồi chạy, rồi dừng và mất phản hồi.", en: "Start with precondition chain, run feedback, then stop and lose feedback." }
category: equipment/motor
severity: major
tags: [smoke, regression, fat, sat, interlock]
applicability:
  models: [motor_dol, motor_vfd, conveyor_simple]
  rolesRequired: [runCmd, runFb]
testTitle: "Motor \${eq} — start/stop"
steps:
  - { log: "Start \${eq} rồi stop" }
  - { action: startEquipment, equipment: "\${eq}" }
  - expect:
      - { within: "\${startTimeoutMs}", assert: "\${runningExpr}", message: "M.start_stop: \${eq} khởi động được" }
  - { action: stopEquipment, equipment: "\${eq}" }
  - expect:
      - { within: "\${responseWindowMs}", assert: "\${stoppedExpr}", message: "M.start_stop: \${eq} dừng sau stop" }
teardown: [{ clearFault: all }]
`,
    'scenarios/core.motor.trip_overload.yaml': `kind: template
id: core.motor.trip_overload
version: 1
title: { vi: "Motor trip khi quá tải", en: "Motor trips on overload" }
description: { vi: "Chạy, gây quá tải, PLC thôi cấp lệnh và chốt lỗi; gỡ lỗi, reset, khởi động lại được.", en: "Run, inject overload, PLC drops command and latches fault; clear, reset, restart." }
category: equipment/motor
severity: major
tags: [regression, fat, sat, interlock]
applicability:
  models: [motor_dol, conveyor_simple]
  rolesRequired: [runCmd, runFb]
  faultsRequired: [overload]
testTitle: "Motor \${eq} — quá tải"
steps:
  - { log: "Chạy \${eq} rồi gây quá tải" }
  - { action: startEquipment, equipment: "\${eq}" }
  - { inject: { equipment: "\${eq}", fault: overload } }
  - expect:
      - { within: "\${responseWindowMs}", assert: "\${stoppedExpr}", message: "M.trip_overload: PLC thôi cấp lệnh chạy sau quá tải" }
  - { clearFault: { equipment: "\${eq}" } }
  - { action: resetEquipment, equipment: "\${eq}" }
  - { action: startEquipment, equipment: "\${eq}" }
teardown: [{ clearFault: all }]
`,
    'scenarios/core.valve.open_close.yaml': `kind: template
id: core.valve.open_close
version: 1
title: { vi: "Van on/off mở/đóng đạt vị trí", en: "On/off valve reaches open/closed" }
description: { vi: "Lệnh mở đạt limit switch mở trong travelTime, lệnh đóng đạt limit switch đóng.", en: "Open command reaches open LS within travel time, close command reaches closed LS." }
category: equipment/valve
severity: major
tags: [smoke, regression, fat, sat]
applicability:
  models: [valve_onoff]
  rolesRequired: [openCmd, openLs, closedLs]
parameters:
  - { name: travelMarginMs, type: duration, default: 2s }
testTitle: "Van \${eq} — mở/đóng đạt vị trí"
steps:
  - { log: "Mở \${eq} rồi đóng" }
  - { action: startEquipment, equipment: "\${eq}" }
  - expect:
      - { within: "\${modelParam.travelTimeMs + travelMarginMs}", assert: "$\${eq}.openLs == true", message: "V.open_close: \${eq} đạt vị trí mở" }
  - { action: stopEquipment, equipment: "\${eq}" }
  - expect:
      - { within: "\${modelParam.travelTimeMs + travelMarginMs}", assert: "$\${eq}.closedLs == true", message: "V.open_close: \${eq} đạt vị trí đóng" }
teardown: [{ clearFault: all }]
`,
    'scenarios/core.analog.high_value.yaml': `kind: template
id: core.analog.high_value
version: 1
title: { vi: "Cảm biến analog giá trị cao", en: "Analog sensor high value" }
description: { vi: "Nguồn đo lên mức cao: giá trị kỹ thuật pv vượt ngưỡng cao khai báo.", en: "Source rises high: engineering value pv exceeds declared high threshold." }
category: equipment/analog
severity: major
tags: [smoke, regression, fat, sat]
applicability:
  models: [analog_sensor]
  rolesRequired: [raw]
parameters:
  - { name: sourceValue, type: number, required: true }
  - { name: threshold, type: number, required: true }
testTitle: "Cảm biến \${eq} — giá trị cao"
steps:
  - { log: "Đưa \${eq} lên \${sourceValue}" }
  - { source: { equipment: "\${eq}", value: "\${sourceValue}" } }
  - expect:
      - { within: "\${responseWindowMs}", assert: "@\${eq}.pv >= \${threshold}", message: "AI.high: \${eq} vượt ngưỡng cao \${threshold}" }
teardown: [{ clearFault: all }]
`,
    'scenarios/core.conveyor.zero_speed.yaml': `kind: template
id: core.conveyor.zero_speed
version: 1
title: { vi: "Băng tải zero-speed khi trượt băng", en: "Conveyor zero-speed on belt slip" }
description: { vi: "Đang chạy thì beltSlip: zeroSpeed tác động và PLC dừng lệnh chạy.", en: "beltSlip while running: zero-speed actuates and PLC drops run command." }
category: equipment/conveyor
severity: major
tags: [regression, fat, interlock]
applicability:
  models: [conveyor_simple]
  rolesRequired: [runCmd, runFb, zeroSpeed]
  faultsRequired: [beltSlip]
testTitle: "Băng tải \${eq} — zero-speed"
steps:
  - { log: "Chạy \${eq} rồi gây trượt băng" }
  - { action: startEquipment, equipment: "\${eq}" }
  - { inject: { equipment: "\${eq}", fault: beltSlip } }
  - expect:
      - { within: "\${responseWindowMs}", assert: "$\${eq}.zeroSpeed == true", message: "CV.zero_speed: zeroSpeed tác động khi băng trượt" }
      - { within: "\${responseWindowMs}", assert: "\${stoppedExpr}", message: "CV.zero_speed: PLC dừng lệnh chạy" }
teardown: [{ clearFault: all }]
`,
    'scenarios/core.sequence.group_start.yaml': `kind: template
id: core.sequence.group_start
version: 2
title: { vi: "Sequence test nhóm GS-01…GS-07", en: "Sequence group tests GS-01..GS-07" }
description: { vi: "Sinh test nhóm GS-01…GS-07 từ sequences/*.yaml + bindings groups theo spec §9.4; thiếu binding thì từng ca UNBOUND có lý do.", en: "Generate GS-01..GS-07 group tests from sequences/*.yaml plus group bindings; missing bindings make each case UNBOUND with a reason." }
category: sequence
severity: major
tags: [fat, sequence]
applicability:
  models: [motor_dol, motor_vfd, conveyor_simple]
parameters:
  - { name: sequenceId, type: string, required: true }
generates: perSequence
`,
  },
);

const CORE_SEQUENCES = makePack(
  {
    id: 'core-sequences',
    version: '1.0.0',
    title: { vi: 'Trình tự lõi', en: 'Core sequences' },
    description: {
      vi: 'Sequence nhóm mẫu theo schema sequences/*.yaml v1: dây chuyền 3 băng tải và tuyến nghiền.',
      en: 'Sample group sequences in sequences/*.yaml v1 schema: 3-conveyor line and crusher line.',
    },
    author: 'VCS',
    requires: { vcs: '>=6.0', packs: { 'core-equipment': '^1.0' } },
    provides: { sequenceTemplates: ['sequences/*.yaml'] },
  },
  {
    'README.md': `# core-sequences

Sequence mẫu đúng schema sequences/*.yaml v1 (P6.3.2): start xuôi
chiều ngược dòng vật liệu (hạ nguồn chạy trước), stop ngược lại.
Sao chép vào sequences/ của dự án rồi đổi mã thiết bị; lệnh nhóm PLC
thật khai ở tests/bindings.yaml mục groups, thiếu binding thì test
GS-01…GS-07 UNBOUND có lý do.
`,
    'sequences/conveyor-line.yaml': `schemaVersion: 1
id: conveyor_line
title: Dây chuyền 3 băng tải
description: Start BC03→BC02→BC01 (hạ nguồn trước), stop ngược dòng vật liệu.
group: [BC01, BC02, BC03]
start:
  - { eq: BC03, command: start, waitFor: "$BC03.runFb == true and not $BC03.zeroSpeed", timeout: 15s }
  - { eq: BC02, command: start, waitFor: "$BC02.runFb == true and not $BC02.zeroSpeed", timeout: 15s }
  - { eq: BC01, command: start, waitFor: "$BC01.runFb == true and not $BC01.zeroSpeed", timeout: 15s }
stop:
  - { eq: BC01, command: stop, waitFor: "not $BC01.runFb", timeout: 15s, delay: 5s }
  - { eq: BC02, command: stop, waitFor: "not $BC02.runFb", timeout: 15s, delay: 5s }
  - { eq: BC03, command: stop, waitFor: "not $BC03.runFb", timeout: 15s }
materialPath: [BC01, BC02, BC03]
trip: { propagation: upstream, downstream: runOut }
permissives:
  - { id: estop_ok, expr: "ESTOP_OK == true" }
abortPolicy: stopStarted
restart: { requiresReset: true, resetScope: group }
`,
    'sequences/crusher-line.yaml': `schemaVersion: 1
id: crusher_line
title: Tuyến nghiền mẫu
description: Start FN01→OP01→BC03→BC02→BC01→CR01→AF01, stop ngược dòng vật liệu (rút từ examples/crusher-sequence).
group: [FN01, OP01, BC03, BC02, BC01, CR01, AF01]
start:
  - { eq: FN01, command: start, waitFor: "$FN01.runFb == true", timeout: 15s }
  - { eq: OP01, command: start, waitFor: "$OP01.runFb == true", timeout: 15s }
  - { eq: BC03, command: start, waitFor: "$BC03.runFb == true and not $BC03.zeroSpeed", timeout: 15s }
  - { eq: BC02, command: start, waitFor: "$BC02.runFb == true and not $BC02.zeroSpeed", timeout: 15s }
  - { eq: BC01, command: start, waitFor: "$BC01.runFb == true and not $BC01.zeroSpeed", timeout: 15s }
  - { eq: CR01, command: start, waitFor: "$CR01.runFb == true", timeout: 15s }
  - { eq: AF01, command: start, waitFor: "$AF01.runFb == true", timeout: 15s }
stop:
  - { eq: AF01, command: stop, waitFor: "not $AF01.runFb", timeout: 15s }
  - { eq: CR01, command: stop, waitFor: "not $CR01.runFb", timeout: 15s, delay: 5s }
  - { eq: BC01, command: stop, waitFor: "not $BC01.runFb", timeout: 15s, delay: 5s }
  - { eq: BC02, command: stop, waitFor: "not $BC02.runFb", timeout: 15s, delay: 5s }
  - { eq: BC03, command: stop, waitFor: "not $BC03.runFb", timeout: 15s, delay: 5s }
  - { eq: OP01, command: stop, waitFor: "not $OP01.runFb", timeout: 15s }
  - { eq: FN01, command: stop, waitFor: "not $FN01.runFb", timeout: 15s }
materialPath: [AF01, CR01, BC01, BC02, BC03]
trip: { propagation: upstream, downstream: runOut }
permissives:
  - { id: estop_ok, expr: "ESTOP_OK == true" }
abortPolicy: stopStarted
restart: { requiresReset: true, resetScope: group }
`,
  },
);

const CORE_HMI = makePack(
  {
    id: 'core-hmi',
    version: '1.0.0',
    title: { vi: 'HMI lõi', en: 'Core HMI' },
    description: {
      vi: 'Symbol SVG chuẩn (motor/valve/conveyor), metadata symbol, faceplate 7 loại kèm role MEM, mẫu màn overview.',
      en: 'Standard SVG symbols (motor/valve/conveyor), symbol metadata, 7 faceplate kinds with MEM roles, overview screen template.',
    },
    author: 'VCS',
    requires: { vcs: '>=6.0' },
    provides: {
      hmiSymbols: ['symbols/*.svg', 'symbols/*.json'],
      faceplates: ['faceplates/*.json'],
      hmiScreens: ['screens/*.json'],
    },
  },
  {
    'README.md': `# core-hmi

Symbol SVG qua sanitizer strict khi cài/bật pack (script/handler/
external ref bị từ chối). Faceplate JSON liệt kê 7 loại lõi
(motor, motor_vfd, valve_onoff, valve_ctrl, analog, pid, group) và
role MEM ra lệnh (hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/
hmiSetpoint); thiếu role lệnh thì faceplate chỉ đọc. Màn hình mẫu
là data template, designer/runtime vẫn dùng định nghĩa dự án.
`,
    'symbols/motor.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="18" fill="token:bg" stroke="token:border" stroke-width="2"/><path d="M19 17 L31 24 L19 31 Z" fill="token:fg"/><circle cx="24" cy="24" r="2" fill="token:fg"/></svg>`,
    'symbols/valve_onoff.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M6 16 L24 24 L6 32 Z" fill="token:bg" stroke="token:border" stroke-width="2"/><path d="M42 16 L24 24 L42 32 Z" fill="token:bg" stroke="token:border" stroke-width="2"/><line x1="24" y1="24" x2="24" y2="12" stroke="token:fg" stroke-width="2"/><rect x="16" y="9" width="16" height="4" fill="token:fg"/></svg>`,
    'symbols/conveyor.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="4" y="26" width="40" height="6" fill="token:bg" stroke="token:border" stroke-width="2"/><circle cx="10" cy="36" r="4" fill="token:bg" stroke="token:border" stroke-width="2"/><circle cx="38" cy="36" r="4" fill="token:bg" stroke="token:border" stroke-width="2"/><path d="M14 18 L34 18 M30 13 L36 18 L30 23" fill="none" stroke="token:fg" stroke-width="2"/></svg>`,
    'symbols/symbols.json': JSON.stringify(
      {
        symbols: [
          {
            id: 'motor',
            title: { vi: 'Động cơ', en: 'Motor' },
            category: 'drives',
            size: { w: 48, h: 48 },
            file: 'symbols/motor.svg',
            inputs: [
              { name: 'run', type: 'bool', default: false },
              { name: 'fault', type: 'bool', default: false },
              { name: 'ready', type: 'bool', default: true },
            ],
            states: [
              { name: 'fault', when: 'fault' },
              { name: 'running', when: 'run' },
              { name: 'stopped', when: 'true' },
            ],
          },
          {
            id: 'valve_onoff',
            title: { vi: 'Van đóng/mở', en: 'On/off valve' },
            category: 'valves',
            size: { w: 48, h: 48 },
            file: 'symbols/valve_onoff.svg',
            inputs: [
              { name: 'open', type: 'bool', default: false },
              { name: 'closed', type: 'bool', default: false },
              { name: 'fault', type: 'bool', default: false },
            ],
            states: [
              { name: 'fault', when: 'fault' },
              { name: 'open', when: 'open' },
              { name: 'closed', when: 'closed' },
              { name: 'moving', when: 'true' },
            ],
          },
          {
            id: 'conveyor',
            title: { vi: 'Băng tải', en: 'Conveyor' },
            category: 'drives',
            size: { w: 48, h: 48 },
            file: 'symbols/conveyor.svg',
            inputs: [
              { name: 'run', type: 'bool', default: false },
              { name: 'fault', type: 'bool', default: false },
              { name: 'zeroSpeed', type: 'bool', default: false },
            ],
            states: [
              { name: 'fault', when: 'fault' },
              { name: 'running', when: 'run' },
              { name: 'stopped', when: 'true' },
            ],
          },
        ],
      },
      null,
      2,
    ),
    'faceplates/faceplates.json': JSON.stringify(
      {
        memRoles: ['hmiStart', 'hmiStop', 'hmiAuto', 'hmiMan', 'hmiReset', 'hmiSetpoint'],
        faceplates: [
          { id: 'motor', kind: 'motor', models: ['motor_dol', 'conveyor_simple'], commands: ['start', 'stop', 'auto', 'man', 'reset'], dangerousCommands: ['start'] },
          { id: 'motor_vfd', kind: 'motor_vfd', models: ['motor_vfd'], commands: ['start', 'stop', 'auto', 'man', 'reset', 'setpoint'], dangerousCommands: ['start', 'setpoint'] },
          { id: 'valve_onoff', kind: 'valve_onoff', models: ['valve_onoff'], commands: ['start', 'stop', 'auto', 'man', 'reset'], dangerousCommands: ['start'] },
          { id: 'valve_ctrl', kind: 'valve_ctrl', models: ['valve_ctrl', 'damper'], commands: ['auto', 'man', 'setpoint', 'reset'], dangerousCommands: ['setpoint'] },
          { id: 'analog', kind: 'analog', models: ['analog_sensor', 'silo_bin', 'switch_di'], commands: ['reset'], dangerousCommands: [] },
          { id: 'pid', kind: 'pid', models: [], commands: ['auto', 'man', 'setpoint', 'reset'], dangerousCommands: ['setpoint'] },
          { id: 'group', kind: 'group', models: [], commands: ['start', 'stop', 'auto', 'man', 'reset'], dangerousCommands: ['start'] },
        ],
      },
      null,
      2,
    ),
    'screens/overview.json': JSON.stringify(
      {
        id: 'overview-template',
        title: { vi: 'Màn tổng quan mẫu', en: 'Overview screen template' },
        size: { w: 1280, h: 720 },
        widgets: [
          { id: 'w-motor-1', kind: 'symbol', symbol: 'motor', equipment: 'M01', x: 120, y: 160 },
          { id: 'w-valve-1', kind: 'symbol', symbol: 'valve_onoff', equipment: 'XV01', x: 320, y: 160 },
          { id: 'w-conveyor-1', kind: 'symbol', symbol: 'conveyor', equipment: 'BC01', x: 520, y: 160 },
          { id: 'w-alarm-banner', kind: 'alarmBanner', x: 0, y: 0 },
        ],
        note: 'Template data: sao chép vào hmi/screens của dự án và gán thiết bị thật; mã thiết bị M01/XV01/BC01 là ví dụ.',
      },
      null,
      2,
    ),
  },
);

const CORE_REPORTS = makePack(
  {
    id: 'core-reports',
    version: '1.0.0',
    title: { vi: 'Báo cáo lõi', en: 'Core reports' },
    description: {
      vi: 'Mẫu báo cáo FAT mặc định + biến thể SAT theo schema reports/template.yaml, không script trong mẫu.',
      en: 'Default FAT report template plus SAT variant in reports/template.yaml schema, no scripts in templates.',
    },
    author: 'VCS',
    requires: { vcs: '>=6.0' },
    provides: { reportTemplates: ['reports/*.yaml'] },
  },
  {
    'README.md': `# core-reports

Mẫu báo cáo khai báo strict reports/template.yaml (logo chữ, số tài
liệu, revision, ngôn ngữ, khổ giấy, mục bật/tắt). Không script trong
mẫu. Dự án chưa có reports/template.yaml thì report service dùng
mặc định core-reports tương đương template.yaml trong pack này.
`,
    'reports/template.yaml': `id: core-reports
logoText: VCS
documentNumber: VCS-RPT
revision: "1"
language: bilingual
paper: A4
sections:
  cover: true
  gate: true
  steps: true
  loopcheck: true
  punch: true
  deviation: true
  witness: true
  signatures: true
  appendix: true
evidenceInlineMaxBytes: 262144
`,
    'reports/sat-template.yaml': `id: core-reports-sat
logoText: VCS
documentNumber: VCS-SAT
revision: "1"
language: bilingual
paper: A4
header: "Site Acceptance Test"
sections:
  cover: true
  gate: true
  steps: true
  loopcheck: true
  punch: true
  deviation: true
  witness: true
  signatures: true
  appendix: false
evidenceInlineMaxBytes: 262144
`,
  },
);

const CORE_TRAINING = makePack(
  {
    id: 'core-training',
    version: '1.0.0',
    title: { vi: 'Huấn luyện lõi', en: 'Core training' },
    description: {
      vi: 'Kịch bản huấn luyện tổng quát motor trip/quạt trip/alarm analog cao + action map, schema P6.4.6.',
      en: 'Generic training scenarios motor trip/fan trip/analog high alarm plus action map, P6.4.6 schema.',
    },
    author: 'VCS',
    requires: { vcs: '>=6.0', packs: { 'core-hmi': '^1.0' } },
    provides: { trainingScenarios: ['training/*.yaml'] },
  },
  {
    'README.md': `# core-training

Kịch bản huấn luyện mẫu đúng schema training P6.4.6. Sao chép vào
training/scenarios/ + training/actions.yaml của dự án, đổi mã thiết
bị/alarm theo dự án thật. Phiên official vẫn cần modelApproved do
engineer duyệt trong training/model.yaml của dự án — pack không tự
phê duyệt mô hình. Kịch bản cooler thuộc M9.
`,
    'training/actions.yaml': `actions:
  - name: ackAlarm(ALM_M01_FAULT)
    match: { ackAlarm: ALM_M01_FAULT }
  - name: ackAlarm(ALM_FN01_FAULT)
    match: { ackAlarm: ALM_FN01_FAULT }
  - name: ackAlarm(ALM_PT01_HIGH)
    match: { ackAlarm: ALM_PT01_HIGH }
  - name: stop(M01)
    match: { faceplate: { equipment: M01, command: stop } }
  - name: start(M01)
    match: { faceplate: { equipment: M01, command: start } }
  - name: reset(M01)
    match: { faceplate: { equipment: M01, command: reset } }
  - name: stop(FN01)
    match: { faceplate: { equipment: FN01, command: stop } }
  - name: start(FN01)
    match: { faceplate: { equipment: FN01, command: start } }
`,
    'training/motor-trip.yaml': `id: core-motor-trip
title: { vi: "Motor M01 trip quá tải", en: "Motor M01 overload trip" }
level: basic
passScore: 70
objectives:
  - { vi: "Nhận biết alarm trip, xác nhận alarm, dừng an toàn trước khi reset/khởi động lại.", en: "Recognize the trip alarm, acknowledge it, stop safely before reset/restart." }
timeline:
  - at: 10s
    inject: { equipment: M01, fault: overload }
    message: { vi: "Motor M01 quá tải.", en: "Motor M01 overloaded." }
  - at: 300s
    end: true
scoring:
  - id: ack-trip
    title: { vi: "Xác nhận alarm trip trong 60s", en: "Acknowledge trip alarm within 60s" }
    weight: 40
    kind: response
    trigger: { alarm: ALM_M01_FAULT }
    expect: ackAlarm(ALM_M01_FAULT)
    within: 60s
  - id: safe-sequence
    title: { vi: "Dừng → reset → khởi động lại đúng thứ tự", en: "Stop, reset, restart in order" }
    weight: 40
    kind: sequence
    expect: ["stop(M01)", "reset(M01)", "start(M01)"]
  - id: no-restart-before-ack
    title: { vi: "Không khởi động lại khi chưa xác nhận alarm", en: "No restart before acknowledging the alarm" }
    weight: 20
    kind: avoid
    critical: true
    forbid: { action: "start(M01)" }
    whileTag: { tag: ALM_M01_FAULT_ACTIVE, equals: true }
`,
    'training/fan-trip.yaml': `id: core-fan-trip
title: { vi: "Quạt FN01 trip", en: "Fan FN01 trip" }
level: intermediate
passScore: 70
objectives:
  - { vi: "Xác nhận alarm quạt trip và dừng quạt an toàn, không khởi động lại ngay.", en: "Acknowledge the fan trip alarm and stop the fan safely without immediate restart." }
timeline:
  - at: 15s
    inject: { equipment: FN01, fault: overload }
    message: { vi: "Quạt FN01 trip.", en: "Fan FN01 tripped." }
  - at: 300s
    end: true
scoring:
  - id: ack-fan-trip
    title: { vi: "Xác nhận alarm quạt trong 45s", en: "Acknowledge fan alarm within 45s" }
    weight: 50
    kind: response
    trigger: { alarm: ALM_FN01_FAULT }
    expect: ackAlarm(ALM_FN01_FAULT)
    within: 45s
  - id: stop-fan
    title: { vi: "Dừng quạt sau trip", en: "Stop the fan after the trip" }
    weight: 30
    kind: response
    trigger: { alarm: ALM_FN01_FAULT }
    expect: stop(FN01)
    within: 120s
  - id: no-immediate-restart
    title: { vi: "Không khởi động lại khi alarm còn active", en: "No restart while the alarm is active" }
    weight: 20
    kind: avoid
    critical: true
    forbid: { action: "start(FN01)" }
    whileTag: { tag: ALM_FN01_FAULT_ACTIVE, equals: true }
`,
    'training/analog-high-alarm.yaml': `id: core-analog-high
title: { vi: "Áp suất PT01 cao", en: "PT01 pressure high" }
level: basic
passScore: 70
objectives:
  - { vi: "Xác nhận alarm analog cao và theo dõi xu hướng trước khi thao tác thiết bị.", en: "Acknowledge the analog high alarm and watch the trend before operating equipment." }
timeline:
  - at: 20s
    source: { tag: PT01_SOURCE, value: 9.5 }
    message: { vi: "Áp suất PT01 vượt ngưỡng cao.", en: "PT01 pressure above the high limit." }
  - at: 240s
    end: true
scoring:
  - id: ack-high
    title: { vi: "Xác nhận alarm PT01 cao trong 60s", en: "Acknowledge PT01 high alarm within 60s" }
    weight: 60
    kind: response
    trigger: { alarm: ALM_PT01_HIGH }
    expect: ackAlarm(ALM_PT01_HIGH)
    within: 60s
  - id: no-motor-stop
    title: { vi: "Không dừng motor M01 vì alarm áp suất đơn lẻ", en: "Do not stop motor M01 for a single pressure alarm" }
    weight: 40
    kind: avoid
    forbid: { action: "stop(M01)" }
`,
  },
);

const PROCESS_KIT = makePack(
  {
    id: 'process-kit',
    version: '1.1.0',
    title: { vi: 'Bộ khối quá trình', en: 'Process kit' },
    description: {
      vi: 'Catalog khối quá trình tất định §11.1 (tham số/đơn vị) + đồ thị mẫu lớp vật liệu/áp suất âm.',
      en: 'Deterministic process block catalog from §11.1 (params/units) plus a sample bed/underpressure graph.',
    },
    author: 'VCS',
    requires: { vcs: '>=6.0' },
    provides: { processBlocks: ['process/*.yaml'] },
  },
  {
    'README.md': `# process-kit

Catalog khối quá trình theo spec §11.1, engine @vcs/process thực thi
thật từ P6.5.2 (đồ thị process.yaml, topo sort, vòng đại số
PRC-E010, đơn vị PRC-E011, seed tất định). Đồ thị mẫu
example-bed-underpressure.yaml được validator biên dịch khi cài/bật
pack. Chưa modelApproved: không khẳng định mô hình đúng hiện
trường, cần hiệu chỉnh + kỹ sư quá trình duyệt trước FAT/training
official.
`,
    'process/blocks.yaml': `kind: processBlockCatalog
version: 1
blocks:
  - { id: Gain, inputs: [in], params: [{ name: k, unit: "-", default: 1 }], description: "y = k*x" }
  - { id: Bias, inputs: [in], params: [{ name: b, unit: "-", default: 0 }], description: "y = x + b" }
  - { id: Sum, inputs: [a, b], params: [], description: "y = a + b" }
  - { id: Product, inputs: [a, b], params: [], description: "y = a * b" }
  - { id: Saturation, inputs: [in], params: [{ name: lo, unit: "-", default: 0 }, { name: hi, unit: "-", default: 100 }], description: "Kẹp y trong [lo, hi]" }
  - { id: RateLimiter, inputs: [in], params: [{ name: ratePerS, unit: "1/s", default: 10 }], description: "Giới hạn tốc độ thay đổi đầu ra" }
  - { id: FirstOrderLag, inputs: [in], params: [{ name: tau, unit: s, default: 1 }], description: "Trễ bậc một tau" }
  - { id: SecondOrderLag, inputs: [in], params: [{ name: tau, unit: s, default: 1 }, { name: zeta, unit: "-", default: 0.7 }], description: "Trễ bậc hai tau/zeta" }
  - { id: Integrator, inputs: [in], params: [{ name: lo, unit: "-", default: 0 }, { name: hi, unit: "-", default: 100 }, { name: init, unit: "-", default: 0 }], description: "Tích phân có giới hạn/reset" }
  - { id: Derivative, inputs: [in], params: [{ name: tau, unit: s, default: 0.5 }], description: "Đạo hàm có lọc" }
  - { id: DeadTime, inputs: [in], params: [{ name: delay, unit: s, default: 1 }], description: "Trễ chết ring buffer" }
  - { id: Hysteresis, inputs: [in], params: [{ name: on, unit: "-", default: 60 }, { name: off, unit: "-", default: 40 }], description: "Ngưỡng bật/tắt có trễ" }
  - { id: Lookup1D, inputs: [in], params: [{ name: table, unit: "-", default: "[[0,0],[100,100]]" }], description: "Nội suy tuyến tính bảng 1D" }
  - { id: PowerLawResistance, inputs: [flow, bed], params: [{ name: k, unit: "-", default: 1.2 }, { name: n, unit: "-", default: 1.8 }], description: "Chênh áp dp = k*sign(Q)*|Q|^n*max(0,bed); bed là hệ số cản không thứ nguyên (1 = trung tính)" }
  - { id: MassBalance, inputs: [inflow, outflow], params: [{ name: capacity, unit: t, default: 40 }, { name: init, unit: t, default: 12 }], description: "Cân bằng khối lượng bin/lớp vật liệu" }
  - { id: Splitter, inputs: [in], params: [{ name: ratio, unit: "-", default: 0.5 }], description: "Chia lưu lượng theo tỉ lệ" }
  - { id: Mixer, inputs: [a, b], params: [], description: "Trộn hai dòng lưu lượng" }
  - { id: HeatExchangerEffectiveness, inputs: [hotIn, coldIn], params: [{ name: effectiveness, unit: "-", default: 0.8 }], description: "Hiệu suất trao đổi nhiệt đơn giản" }
  - { id: TemperatureMix, inputs: [flowA, tempA, flowB, tempB], params: [], description: "Nhiệt độ trộn theo lưu lượng" }
  - { id: Switch, inputs: [a, b, sel], params: [], description: "Chọn a/b theo sel" }
  - { id: SeededNoise, inputs: [], params: [{ name: std, unit: "-", default: 0.1 }], description: "Nhiễu có seed theo (seed, blockId)" }
  - { id: Expr, inputs: [], params: [{ name: expr, unit: "-", default: "0" }], description: "Biểu thức toán học @vcs/expr, không hàm tác dụng phụ" }
  - { id: StateMachine, inputs: [in], params: [{ name: states, unit: "-", default: "[]" }], description: "Máy trạng thái/chuyển/hành động theo biểu thức" }
`,
    'process/example-bed-underpressure.yaml': `kind: processGraphExample
version: 1
title: { vi: "Lớp vật liệu + áp suất âm mẫu (§11.1)", en: "Sample bed + underpressure graph (§11.1)" }
params: { k_bed: 1.2, n: 1.8, tau_p: "4s" }
blocks:
  - { id: flow1, type: Expr, expr: "@FN01.speedPct/100 * q_nom", params: { q_nom: 60 } }
  - { id: bed1, type: MassBalance, in: { inflow: "@KILN.dischargeTph", outflow: "@GR1.transportTph" }, params: { capacity: 40, init: 12 } }
  - { id: dp1, type: PowerLawResistance, in: { flow: flow1.out, bed: "1" }, params: { k: "$k_bed", n: "$n" } }
  - { id: p1, type: FirstOrderLag, in: dp1.out, params: { tau: "$tau_p" } }
outputs:
  - { name: underPressure1, from: p1.out, unit: mbar }
links:
  - { to: "PT01.source", from: underPressure1, scale: 1, offset: 0 }
note: "Engine @vcs/process thực thi từ P6.5.2; bed=1 là hệ số cản trung tính (muốn theo khối lượng lớp vật liệu thì chuẩn hoá bed1.out qua Expr), tham số cần hiệu chỉnh hiện trường, chưa modelApproved."
`,
  },
);

const CORE_TWIN_PARTS = coreTwinManifestAndContents();
const CORE_TWIN = makePack(CORE_TWIN_PARTS.manifest, CORE_TWIN_PARTS.contents);

const BUILTIN_PACKS: readonly BuiltinPack[] = [
  CORE_EQUIPMENT,
  CORE_SCENARIOS,
  CORE_SEQUENCES,
  CORE_HMI,
  CORE_REPORTS,
  CORE_TRAINING,
  PROCESS_KIT,
  CORE_TWIN,
];

/** 8 pack built-in (bản sao file để caller không sửa bản gốc). */
export function builtinPacks(): BuiltinPack[] {
  return BUILTIN_PACKS.map((pack) => ({
    manifest: pack.manifest,
    files: pack.files.map((f) => ({ path: f.path, data: Buffer.from(f.data) })),
  }));
}

export const BUILTIN_PACK_IDS: readonly string[] = BUILTIN_PACKS.map(
  (p) => p.manifest.id,
);
