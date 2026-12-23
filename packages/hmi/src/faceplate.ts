// Faceplate bộ lõi thuần — @vcs/hmi (M6 §10.4, P6.4.5 Q1–Q3=A).
// Template lõi theo loại thiết bị + binding equipment signals/role MEM:
// hiển thị đọc role model, lệnh chỉ ghi tag MEM (hmiStart/hmiStop/
// hmiAuto/hmiMan/hmiReset/hmiSetpoint) — thiếu MEM/tag không writable/
// sai kiểu/vai chỉ xem thì khóa từng lệnh kèm lý do, không ghi thay tag
// PLC/plant sở hữu (runCmd/openCmd/posRef…). Không I/O, không thời
// gian thật; việc ghi qua WS tag.write nguồn hmi ở apps/*.

import { can, diag, type Diagnostic, type Role, type TagValue } from '@vcs/schemas';

export const FACEPLATE_KINDS = [
  'motor',
  'motor_vfd',
  'valve_onoff',
  'valve_ctrl',
  'analog',
  'pid',
  'group',
] as const;
export type FaceplateKind = (typeof FACEPLATE_KINDS)[number];

/** Role MEM giao diện lệnh HMI (M6 §10.4): tag bộ nhớ M/DB PLC tự đọc. */
export const MEM_ROLES = [
  'hmiStart',
  'hmiStop',
  'hmiAuto',
  'hmiMan',
  'hmiReset',
  'hmiSetpoint',
] as const;
export type MemRole = (typeof MEM_ROLES)[number];

export type FaceplateLabel = { vi: string; en: string };

export interface FaceplateDisplayDef {
  /** Role hiển thị (model role hoặc role tag equipment/role cho pid). */
  role: string;
  /** Role thay thế khi role chính chưa gán (vd analog pv←raw). */
  altRoles?: readonly string[] | undefined;
  label: FaceplateLabel;
  valueKind: 'bool' | 'number';
  unit?: string | undefined;
  /** Đưa vào pen popup trend khi đã bind tag bool/số. */
  trend?: boolean | undefined;
}

export interface FaceplateCommandDef {
  id: string;
  memRole: MemRole;
  label: FaceplateLabel;
  kind: 'pulse' | 'set' | 'numeric';
  /** Lệnh nguy hiểm: confirm 2 bước UI + server kiểm confirm:true. */
  dangerous: boolean;
  /** Dải setpoint mặc định template (numeric); params thiết bị ghi đè. */
  min?: number | undefined;
  max?: number | undefined;
  unit?: string | undefined;
}

export interface FaceplateTemplate {
  kind: FaceplateKind;
  title: FaceplateLabel;
  displays: readonly FaceplateDisplayDef[];
  commands: readonly FaceplateCommandDef[];
}

const L = (vi: string, en: string): FaceplateLabel => ({ vi, en });

const startCmd = (label: FaceplateLabel): FaceplateCommandDef => ({
  id: 'start', memRole: 'hmiStart', label, kind: 'pulse', dangerous: true,
});
const stopCmd = (label: FaceplateLabel): FaceplateCommandDef => ({
  id: 'stop', memRole: 'hmiStop', label, kind: 'pulse', dangerous: false,
});
const autoCmd: FaceplateCommandDef = {
  id: 'auto', memRole: 'hmiAuto', label: L('Auto', 'Auto'), kind: 'set', dangerous: false,
};
const manCmd: FaceplateCommandDef = {
  id: 'man', memRole: 'hmiMan', label: L('Man', 'Man'), kind: 'set', dangerous: false,
};
const resetCmd: FaceplateCommandDef = {
  id: 'reset', memRole: 'hmiReset', label: L('Reset lỗi', 'Reset fault'), kind: 'pulse', dangerous: false,
};
const setpointPct: FaceplateCommandDef = {
  id: 'setpoint', memRole: 'hmiSetpoint', label: L('Điểm đặt', 'Setpoint'),
  kind: 'numeric', dangerous: true, min: 0, max: 100, unit: '%',
};

const runFb: FaceplateDisplayDef = {
  role: 'runFb', label: L('Đang chạy', 'Running'), valueKind: 'bool', trend: true,
};
const ready: FaceplateDisplayDef = {
  role: 'ready', label: L('Sẵn sàng', 'Ready'), valueKind: 'bool',
};
const remote: FaceplateDisplayDef = {
  role: 'remote', label: L('Remote/Auto', 'Remote/Auto'), valueKind: 'bool',
};
const currentFb: FaceplateDisplayDef = {
  role: 'currentFb', label: L('Dòng điện', 'Current'), valueKind: 'number', unit: 'A', trend: true,
};
const openLs: FaceplateDisplayDef = {
  role: 'openLs', label: L('Mở hết', 'Fully open'), valueKind: 'bool',
};
const closedLs: FaceplateDisplayDef = {
  role: 'closedLs', label: L('Đóng hết', 'Fully closed'), valueKind: 'bool',
};
const valveFault: FaceplateDisplayDef = {
  role: 'fault', label: L('Lỗi van', 'Valve fault'), valueKind: 'bool',
};

/** Bộ template lõi (pack core-hmi, M6 §10.4) — nguồn sự thật duy nhất. */
export const FACEPLATE_TEMPLATES: Readonly<Record<FaceplateKind, FaceplateTemplate>> = {
  motor: {
    kind: 'motor',
    title: L('Động cơ', 'Motor'),
    displays: [
      runFb, ready, remote,
      { role: 'overloadOk', label: L('Không quá tải', 'Overload OK'), valueKind: 'bool' },
      currentFb,
    ],
    commands: [startCmd(L('Khởi động', 'Start')), stopCmd(L('Dừng', 'Stop')), autoCmd, manCmd, resetCmd],
  },
  motor_vfd: {
    kind: 'motor_vfd',
    title: L('Động cơ VFD', 'VFD motor'),
    displays: [
      runFb, ready, remote,
      { role: 'vfdFaultOk', label: L('VFD không lỗi', 'VFD healthy'), valueKind: 'bool' },
      { role: 'speedFb', label: L('Tốc độ', 'Speed'), valueKind: 'number', unit: '%', trend: true },
      { role: 'speedRef', label: L('Tốc độ đặt (PLC)', 'Speed ref (PLC)'), valueKind: 'number', unit: '%' },
      currentFb,
    ],
    commands: [startCmd(L('Khởi động', 'Start')), stopCmd(L('Dừng', 'Stop')), autoCmd, manCmd, resetCmd, setpointPct],
  },
  valve_onoff: {
    kind: 'valve_onoff',
    title: L('Van đóng/mở', 'On/off valve'),
    displays: [openLs, closedLs, valveFault],
    commands: [startCmd(L('Mở van', 'Open valve')), stopCmd(L('Đóng van', 'Close valve')), autoCmd, manCmd, resetCmd],
  },
  valve_ctrl: {
    kind: 'valve_ctrl',
    title: L('Van điều khiển', 'Control valve'),
    displays: [
      { role: 'posFb', label: L('Độ mở', 'Position'), valueKind: 'number', unit: '%', trend: true },
      openLs, closedLs, valveFault,
    ],
    commands: [autoCmd, manCmd, setpointPct, resetCmd],
  },
  analog: {
    kind: 'analog',
    title: L('Analog', 'Analog'),
    displays: [
      { role: 'pv', altRoles: ['raw', 'levelRaw'], label: L('Giá trị PV', 'PV value'), valueKind: 'number', trend: true },
      { role: 'levelHighHigh', label: L('Mức HH', 'Level HH'), valueKind: 'bool' },
      { role: 'levelHigh', label: L('Mức H', 'Level H'), valueKind: 'bool' },
      { role: 'levelLow', label: L('Mức L', 'Level L'), valueKind: 'bool' },
      { role: 'di', label: L('Trạng thái DI', 'DI state'), valueKind: 'bool' },
    ],
    commands: [resetCmd],
  },
  pid: {
    kind: 'pid',
    title: L('Vòng PID', 'PID loop'),
    displays: [
      { role: 'pv', label: L('PV', 'PV'), valueKind: 'number', trend: true },
      { role: 'sp', label: L('SP', 'SP'), valueKind: 'number', trend: true },
      { role: 'out', altRoles: ['output', 'mv'], label: L('OUT', 'OUT'), valueKind: 'number', unit: '%', trend: true },
      { role: 'auto', label: L('Auto', 'Auto'), valueKind: 'bool' },
      { role: 'man', label: L('Man', 'Man'), valueKind: 'bool' },
    ],
    commands: [
      autoCmd, manCmd,
      { id: 'setpoint', memRole: 'hmiSetpoint', label: L('Điểm đặt SP', 'SP setpoint'), kind: 'numeric', dangerous: false },
      resetCmd,
    ],
  },
  group: {
    kind: 'group',
    title: L('Nhóm/Sequence', 'Group/Sequence'),
    displays: [
      { role: 'running', altRoles: ['runFb'], label: L('Nhóm đang chạy', 'Group running'), valueKind: 'bool', trend: true },
      { role: 'step', altRoles: ['currentStep'], label: L('Bước hiện tại', 'Current step'), valueKind: 'number', trend: true },
      { role: 'fault', label: L('Lỗi nhóm', 'Group fault'), valueKind: 'bool' },
    ],
    commands: [startCmd(L('Khởi động nhóm', 'Start group')), stopCmd(L('Dừng nhóm', 'Stop group')), resetCmd],
  },
};

/** Model plant → kind faceplate; undefined = không đoán template. */
const MODEL_KIND: Readonly<Record<string, FaceplateKind>> = {
  motor_dol: 'motor',
  conveyor_simple: 'motor',
  motor_vfd: 'motor_vfd',
  valve_onoff: 'valve_onoff',
  valve_ctrl: 'valve_ctrl',
  damper: 'valve_ctrl',
  analog_sensor: 'analog',
  silo_bin: 'analog',
  switch_di: 'analog',
  pid: 'pid',
  pid_loop: 'pid',
  group: 'group',
  sequence: 'group',
};

export function faceplateKindForModel(model: string): FaceplateKind | undefined {
  return MODEL_KIND[model];
}

/** Thiết bị đầu vào resolve: equipment.yaml + nguồn pid/group đã chuẩn hóa. */
export interface FaceplateEquipmentInput {
  id: string;
  model: string;
  /** role → tag (role model + role MEM + role pid/group). */
  signals?: Readonly<Record<string, string>> | undefined;
  params?: Readonly<Record<string, unknown>> | undefined;
  /** Ép kind khi nguồn không phải model plant (pid/group). */
  kind?: FaceplateKind | undefined;
  /** Thành viên nhóm (group): id thiết bị con theo thứ tự sequence. */
  members?: readonly string[] | undefined;
  /** Tag runFb thành viên nhóm cho pen popup trend (group, ≤8 pen). */
  memberTags?: readonly { id: string; tag: string }[] | undefined;
  /** Pulse ms theo role MEM khi binding nhóm khai khác 500 (group). */
  commandPulseMs?: Readonly<Partial<Record<MemRole, number>>> | undefined;
  title?: string | undefined;
}

/** Thông tin tag cho resolve (catalog/broker rút gọn). */
export interface FaceplateTagInfo {
  type: 'bool' | 'number' | 'string';
  writable: boolean;
  area?: string | undefined;
  unit?: string | undefined;
}

export type FaceplateBlockReason =
  | 'missing-mem-role'
  | 'tag-missing'
  | 'tag-not-writable'
  | 'tag-type-mismatch'
  | 'duplicate-mem-tag'
  | 'invalid-setpoint-range'
  | 'role-not-allowed';

export interface FaceplateDisplay {
  role: string;
  label: FaceplateLabel;
  valueKind: 'bool' | 'number';
  unit?: string | undefined;
  /** Tag đã bind; vắng = chưa gán role (hiện rõ, không giá trị giả). */
  tag?: string | undefined;
  trend: boolean;
}

export interface FaceplateCommand {
  id: string;
  memRole: MemRole;
  label: FaceplateLabel;
  kind: 'pulse' | 'set' | 'numeric';
  dangerous: boolean;
  min?: number | undefined;
  max?: number | undefined;
  unit?: string | undefined;
  tag?: string | undefined;
  /** Pulse ms lệnh pulse (mặc định 500; binding nhóm có thể khai khác). */
  pulseMs?: number | undefined;
  enabled: boolean;
  reason?: FaceplateBlockReason | undefined;
  /** Lý do chữ vi/en nêu đúng role/tag/vai (Q2: nêu lý do rõ). */
  reasonText?: FaceplateLabel | undefined;
}

export interface ResolvedFaceplate {
  equipmentId: string;
  model: string;
  kind: FaceplateKind;
  title: string;
  templateTitle: FaceplateLabel;
  displays: FaceplateDisplay[];
  commands: FaceplateCommand[];
  /** true khi mọi lệnh khóa (kể cả template không lệnh khả dụng). */
  readOnly: boolean;
  /** Vai được ra lệnh (engineer/trainee; null = localhost engineer ngầm). */
  canOperate: boolean;
  members: string[];
  /** Giới hạn alarm analog/pid từ params nếu khai (không bịa khi vắng). */
  alarmLimits: { hiHi?: number; hi?: number; lo?: number; loLo?: number };
  unit?: string | undefined;
}

export type FaceplateResolveResult =
  | { ok: true; faceplate: ResolvedFaceplate }
  | { ok: false; diagnostics: Diagnostic[] };

function numParam(params: Readonly<Record<string, unknown>> | undefined, key: string): number | undefined {
  const v = params?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function strParam(params: Readonly<Record<string, unknown>> | undefined, key: string): string | undefined {
  const v = params?.[key];
  return typeof v === 'string' && v !== '' ? v : undefined;
}

/**
 * Resolve faceplate cho một thiết bị (thuần, tất định).
 * `role` null = không token (localhost engineer ngầm như WS/AuthLite).
 */
export function resolveFaceplate(
  equipment: FaceplateEquipmentInput,
  tags: Readonly<Record<string, FaceplateTagInfo>>,
  role: Role | null,
): FaceplateResolveResult {
  const kind = equipment.kind ?? faceplateKindForModel(equipment.model);
  if (kind === undefined) {
    return {
      ok: false,
      diagnostics: [
        diag(
          'HMI-E009', 'error',
          `thiết bị '${equipment.id}' model '${equipment.model}' không có template faceplate lõi (motor/motor_vfd/valve_onoff/valve_ctrl/analog/pid/group)`,
          undefined,
          'Kiểm tra model trong plant/equipment.yaml; template hãng/tùy biến chưa hỗ trợ (P6.4.5 Q2=A).',
        ),
      ],
    };
  }
  const template = FACEPLATE_TEMPLATES[kind];
  const signals = equipment.signals ?? {};
  const canOperate = role === null || (can(role, 'writeTag') && can(role, 'operateHmi'));
  const unit = strParam(equipment.params, 'unit');

  const displays: FaceplateDisplay[] = template.displays.map((def) => {
    const roles = [def.role, ...(def.altRoles ?? [])];
    const boundRole = roles.find((r) => signals[r] !== undefined);
    const tag = boundRole === undefined ? undefined : signals[boundRole];
    return {
      role: boundRole ?? def.role,
      label: def.label,
      valueKind: def.valueKind,
      ...(def.unit !== undefined ? { unit: def.unit } : unit !== undefined && def.valueKind === 'number' ? { unit } : {}),
      ...(tag !== undefined ? { tag } : {}),
      trend: def.trend === true,
    };
  });

  // Group: pen trend runFb từng thành viên (plan §4, tối đa 8 pen ở
  // faceplateTrendPens) — hiện cả trong bảng hiển thị, không ẩn.
  for (const member of equipment.memberTags ?? []) {
    displays.push({
      role: `member:${member.id}`,
      label: L(`Chạy ${member.id}`, `${member.id} running`),
      valueKind: 'bool',
      tag: member.tag,
      trend: true,
    });
  }

  // Tag dùng cho >1 role (MEM trùng MEM hoặc trùng role hiển thị) là
  // binding mơ hồ: start=stop cùng tag thì không phân biệt được lệnh.
  const tagUseCount = new Map<string, number>();
  for (const tag of Object.values(signals)) {
    tagUseCount.set(tag, (tagUseCount.get(tag) ?? 0) + 1);
  }

  const commands: FaceplateCommand[] = template.commands.map((def) => {
    const tag = signals[def.memRole];
    // Chỉ pid dùng spMin/spMax params; VFD/valve_ctrl dải template
    // 0–100 % cố định — params thiết bị không nới được (gate P6.4.5).
    const min = def.kind === 'numeric' && kind === 'pid'
      ? (numParam(equipment.params, 'spMin') ?? def.min) : def.min;
    const max = def.kind === 'numeric' && kind === 'pid'
      ? (numParam(equipment.params, 'spMax') ?? def.max) : def.max;
    const pulseMs = def.kind === 'pulse'
      ? (equipment.commandPulseMs?.[def.memRole] ?? FACEPLATE_PULSE_MS) : undefined;
    const base: FaceplateCommand = {
      id: def.id,
      memRole: def.memRole,
      label: def.label,
      kind: def.kind,
      dangerous: def.dangerous,
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
      ...(def.unit !== undefined ? { unit: def.unit } : {}),
      ...(tag !== undefined ? { tag } : {}),
      ...(pulseMs !== undefined ? { pulseMs } : {}),
      enabled: false,
    };
    const block = (reason: FaceplateBlockReason, reasonText: FaceplateLabel): FaceplateCommand => ({
      ...base, enabled: false, reason, reasonText,
    });
    if (!canOperate) {
      return block('role-not-allowed', L(
        `vai ${role} chỉ xem faceplate — engineer/trainee mới ra lệnh`,
        `role ${role} is view-only — only engineer/trainee can operate`,
      ));
    }
    if (tag === undefined) {
      return block('missing-mem-role', L(
        `thiếu role MEM ${def.memRole} trong signals của ${equipment.id} — faceplate chỉ đọc lệnh này`,
        `missing MEM role ${def.memRole} in signals of ${equipment.id} — this command is read-only`,
      ));
    }
    const info = tags[tag];
    if (info === undefined) {
      return block('tag-missing', L(
        `tag MEM '${tag}' (role ${def.memRole}) không tồn tại trong catalog`,
        `MEM tag '${tag}' (role ${def.memRole}) does not exist in the catalog`,
      ));
    }
    if ((tagUseCount.get(tag) ?? 0) > 1) {
      return block('duplicate-mem-tag', L(
        `tag MEM '${tag}' (role ${def.memRole}) đang gán cho nhiều role của ${equipment.id} — mỗi lệnh MEM cần tag riêng`,
        `MEM tag '${tag}' (role ${def.memRole}) is bound to multiple roles of ${equipment.id} — each MEM command needs its own tag`,
      ));
    }
    const wantType = def.kind === 'numeric' ? 'number' : 'bool';
    if (info.type !== wantType) {
      return block('tag-type-mismatch', L(
        `tag MEM '${tag}' kiểu ${info.type}, lệnh ${def.id} cần ${wantType}`,
        `MEM tag '${tag}' is ${info.type}, command ${def.id} needs ${wantType}`,
      ));
    }
    // Area I/Q do plant/PLC sở hữu kể cả khi broker báo writable
    // (tag I free ghi được từ Watch) — MEM phải là tag M/DB.
    if (!info.writable || info.area === 'I' || info.area === 'Q') {
      return block('tag-not-writable', L(
        `tag MEM '${tag}' không ghi được từ HMI (area ${info.area ?? '?'} do PLC/plant sở hữu) — dùng tag M/DB free`,
        `MEM tag '${tag}' is not HMI-writable (area ${info.area ?? '?'} owned by PLC/plant) — use a free M/DB tag`,
      ));
    }
    if (min !== undefined && max !== undefined && min > max) {
      return block('invalid-setpoint-range', L(
        `dải setpoint của ${equipment.id} không hợp lệ: spMin ${String(min)} > spMax ${String(max)}`,
        `setpoint range of ${equipment.id} is invalid: spMin ${String(min)} > spMax ${String(max)}`,
      ));
    }
    return { ...base, enabled: true };
  });

  const alarmLimits: ResolvedFaceplate['alarmLimits'] = {};
  const hiHi = numParam(equipment.params, 'hiHi');
  const hi = numParam(equipment.params, 'hi');
  const lo = numParam(equipment.params, 'lo');
  const loLo = numParam(equipment.params, 'loLo');
  if (hiHi !== undefined) alarmLimits.hiHi = hiHi;
  if (hi !== undefined) alarmLimits.hi = hi;
  if (lo !== undefined) alarmLimits.lo = lo;
  if (loLo !== undefined) alarmLimits.loLo = loLo;

  return {
    ok: true,
    faceplate: {
      equipmentId: equipment.id,
      model: equipment.model,
      kind,
      title: equipment.title ?? equipment.id,
      templateTitle: template.title,
      displays,
      commands,
      readOnly: commands.every((c) => !c.enabled),
      canOperate,
      members: [...(equipment.members ?? [])],
      alarmLimits,
      ...(unit !== undefined ? { unit } : {}),
    },
  };
}

/** Một lệnh ghi tag suy từ faceplate command đã validate. */
export interface FaceplateWrite {
  tag: string;
  value: TagValue;
  pulseMs?: number | undefined;
}

export type FaceplateCommandResult =
  | { ok: true; command: FaceplateCommand; writes: FaceplateWrite[] }
  | { ok: false; diagnostics: Diagnostic[] };

/** Pulse lệnh MEM bool (ms) — cùng mặc định nút pulse HMI. */
export const FACEPLATE_PULSE_MS = 500;

/**
 * Validate một lệnh faceplate trước khi ghi (thuần): command thuộc
 * template + đang enabled + giá trị đúng kiểu/dải + confirm khi nguy
 * hiểm. Dùng chung client (trước gửi) và server (đối chiếu tag.write).
 */
export function validateFaceplateCommand(
  faceplate: ResolvedFaceplate,
  commandId: string,
  value: TagValue | undefined,
  confirm: boolean,
): FaceplateCommandResult {
  const fail = (message: string): FaceplateCommandResult => ({
    ok: false,
    diagnostics: [diag('HMI-E009', 'error', message, undefined,
      'Mở lại faceplate để xem lệnh khả dụng + lý do khóa; lệnh nguy hiểm cần confirm.')],
  });
  const command = faceplate.commands.find((c) => c.id === commandId);
  if (command === undefined) {
    return fail(`faceplate ${faceplate.equipmentId} (${faceplate.kind}) không có lệnh '${commandId}'`);
  }
  if (!command.enabled || command.tag === undefined) {
    return fail(
      `lệnh '${commandId}' của ${faceplate.equipmentId} đang khóa: ${command.reasonText?.vi ?? command.reason ?? 'chỉ đọc'}`,
    );
  }
  if (command.dangerous && !confirm) {
    return fail(`lệnh nguy hiểm '${commandId}' của ${faceplate.equipmentId} cần confirm:true`);
  }
  if (command.kind === 'numeric') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return fail(`lệnh '${commandId}' của ${faceplate.equipmentId} cần giá trị số hữu hạn`);
    }
    if (command.min !== undefined && value < command.min) {
      return fail(`setpoint ${String(value)} nhỏ hơn min ${String(command.min)} của ${faceplate.equipmentId}`);
    }
    if (command.max !== undefined && value > command.max) {
      return fail(`setpoint ${String(value)} lớn hơn max ${String(command.max)} của ${faceplate.equipmentId}`);
    }
    return { ok: true, command, writes: [{ tag: command.tag, value }] };
  }
  if (value !== undefined && value !== true) {
    return fail(`lệnh '${commandId}' của ${faceplate.equipmentId} chỉ ghi true (pulse/set), nhận ${JSON.stringify(value)}`);
  }
  return {
    ok: true,
    command,
    writes: [{
      tag: command.tag,
      value: true,
      ...(command.kind === 'pulse' ? { pulseMs: command.pulseMs ?? FACEPLATE_PULSE_MS } : {}),
    }],
  };
}

export type FaceplateStatusTone = 'run' | 'stop' | 'fault' | 'warn' | 'unknown';
export interface FaceplateStatus {
  code: string;
  label: FaceplateLabel;
  tone: FaceplateStatusTone;
}

/**
 * Trạng thái suy từ giá trị theo role hiển thị (thuần). Thiếu giá trị
 * role quyết định → unknown rõ ràng, không đoán stopped/closed.
 */
export function deriveFaceplateStatus(
  faceplate: ResolvedFaceplate,
  valuesByRole: Readonly<Partial<Record<string, TagValue>>>,
): FaceplateStatus {
  const v = (role: string): TagValue | undefined => valuesByRole[role];
  const unknown: FaceplateStatus = { code: 'unknown', label: L('Chưa có dữ liệu', 'No data'), tone: 'unknown' };
  switch (faceplate.kind) {
    case 'motor':
    case 'motor_vfd': {
      if (v('overloadOk') === false || v('vfdFaultOk') === false) {
        return { code: 'fault', label: L('Lỗi/trip', 'Fault/tripped'), tone: 'fault' };
      }
      const run = v('runFb');
      if (run === undefined) return unknown;
      return run === true
        ? { code: 'running', label: L('Đang chạy', 'Running'), tone: 'run' }
        : { code: 'stopped', label: L('Đang dừng', 'Stopped'), tone: 'stop' };
    }
    case 'valve_onoff': {
      if (v('fault') === true) return { code: 'fault', label: L('Lỗi van', 'Valve fault'), tone: 'fault' };
      const open = v('openLs');
      const closed = v('closedLs');
      if (open === undefined && closed === undefined) return unknown;
      if (open === true && closed === true) {
        return { code: 'fault', label: L('Cả hai limit switch', 'Both limit switches'), tone: 'fault' };
      }
      if (open === true) return { code: 'open', label: L('Đã mở', 'Open'), tone: 'run' };
      if (closed === true) return { code: 'closed', label: L('Đã đóng', 'Closed'), tone: 'stop' };
      return { code: 'moving', label: L('Đang di chuyển', 'Moving'), tone: 'warn' };
    }
    case 'valve_ctrl': {
      if (v('fault') === true) return { code: 'fault', label: L('Lỗi van', 'Valve fault'), tone: 'fault' };
      const pos = v('posFb');
      if (typeof pos !== 'number') return unknown;
      if (pos <= 0) return { code: 'closed', label: L('Đã đóng', 'Closed'), tone: 'stop' };
      if (pos >= 100) return { code: 'open', label: L('Mở hết', 'Fully open'), tone: 'run' };
      return { code: 'modulating', label: L('Đang điều tiết', 'Modulating'), tone: 'warn' };
    }
    case 'analog': {
      const pvRole = faceplate.displays.find((d) => d.trend && d.valueKind === 'number')?.role ?? 'pv';
      const pv = v(pvRole);
      if (typeof pv !== 'number') {
        return v('di') === undefined ? unknown
          : v('di') === true
            ? { code: 'on', label: L('Bật', 'On'), tone: 'run' }
            : { code: 'off', label: L('Tắt', 'Off'), tone: 'stop' };
      }
      const lim = faceplate.alarmLimits;
      if ((lim.hiHi !== undefined && pv >= lim.hiHi) || (lim.loLo !== undefined && pv <= lim.loLo)) {
        return { code: 'alarm-hh-ll', label: L('Vượt giới hạn HH/LL', 'Beyond HH/LL limit'), tone: 'fault' };
      }
      if ((lim.hi !== undefined && pv >= lim.hi) || (lim.lo !== undefined && pv <= lim.lo)) {
        return { code: 'alarm-h-l', label: L('Vượt giới hạn H/L', 'Beyond H/L limit'), tone: 'warn' };
      }
      return { code: 'normal', label: L('Bình thường', 'Normal'), tone: 'run' };
    }
    case 'pid': {
      const pv = v('pv');
      if (typeof pv !== 'number') return unknown;
      if (v('auto') === true) return { code: 'auto', label: L('Auto', 'Auto'), tone: 'run' };
      if (v('man') === true) return { code: 'man', label: L('Man', 'Man'), tone: 'warn' };
      return { code: 'normal', label: L('Có PV, chưa rõ chế độ', 'PV present, mode unknown'), tone: 'unknown' };
    }
    case 'group': {
      if (v('fault') === true) return { code: 'fault', label: L('Lỗi nhóm', 'Group fault'), tone: 'fault' };
      const running = v('running') ?? v('runFb');
      if (running === undefined) return unknown;
      return running === true
        ? { code: 'running', label: L('Nhóm đang chạy', 'Group running'), tone: 'run' }
        : { code: 'stopped', label: L('Nhóm đang dừng', 'Group stopped'), tone: 'stop' };
    }
  }
}

/** Pen popup trend: role hiển thị trend đã bind tag, tối đa 8, khử trùng tag. */
export function faceplateTrendPens(
  faceplate: ResolvedFaceplate,
): Array<{ id: string; tag: string; label: FaceplateLabel; valueKind: 'bool' | 'number'; unit?: string }> {
  const seen = new Set<string>();
  const out: ReturnType<typeof faceplateTrendPens> = [];
  for (const display of faceplate.displays) {
    if (!display.trend || display.tag === undefined || seen.has(display.tag)) continue;
    seen.add(display.tag);
    out.push({
      id: display.role,
      tag: display.tag,
      label: display.label,
      valueKind: display.valueKind,
      ...(display.unit !== undefined ? { unit: display.unit } : {}),
    });
    if (out.length >= 8) break;
  }
  return out;
}
