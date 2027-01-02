// Signal contract v1 + role registry r1.0 — @vcs/schemas
// (M7 spec §5 + Phụ lục A, docs/plans/P7.0.md rev3, P7.0-BUILD).
// Nguồn duy nhất cho role semantic / signal contract / converter /
// state vocabulary (quyết định A1 anh Tiến): twin, gợi ý, M8 import
// từ đây, không sao chép. Plant giữ RoleDef M2 (runCmd/runFb…);
// liên kết duy nhất là MODEL_ROLE_MAP, không đổi tên trong
// equipment.yaml. Schema v1 đóng băng cứng (A2): thêm trường phải
// tăng schemaVersion + migration; chỉ extension mustUnderstand:false
// được bỏ qua. Element assembly (A3) chỉ identity/machine class/
// behavior/mapping + part/sub-slot; nameplate/LOTO/checklist ở P7.5.

import { z } from 'zod';
import { diag, type Diagnostic } from './common.js';

/** Quality lõi M0 §6.2. `forced` KHÔNG phải quality — là cờ riêng. */
export const signalQualitySchema = z.enum(['good', 'bad', 'uncertain']);
export type SignalQuality = z.infer<typeof signalQualitySchema>;

export const signalDirectionSchema = z.enum([
  'controllerToPlant',
  'plantToController',
  'operatorToController',
  'observeOnly',
]);
export type SignalDirection = z.infer<typeof signalDirectionSchema>;

/** Chủ sở hữu ghi chuẩn suy từ direction (một writer chuẩn/chiều). */
export const SIGNAL_DIRECTION_OWNER = {
  controllerToPlant: 'controller',
  plantToController: 'plant',
  operatorToController: 'operator',
  observeOnly: 'none',
} as const satisfies Record<SignalDirection, string>;
export type SignalPrimaryOwner = (typeof SIGNAL_DIRECTION_OWNER)[SignalDirection];

export const signalValueKindSchema = z.enum(['boolean', 'analog']);
export type SignalValueKind = z.infer<typeof signalValueKindSchema>;

/** Namespace đã đăng ký; họ đa loại dự án dành sẵn (D10) chưa có ID ở r1.0. */
export const SIGNAL_ROLE_NAMESPACES = [
  'motor',
  'drive',
  'conveyor',
  'valve',
  'bin',
  'sensor',
  'switch',
  'safety',
  'hmi',
  'interface',
  'kiln',
  'cooler',
  'mill',
  'separator',
  'preheater',
  'burner',
  'hydraulic',
  'lube',
] as const;

export const SIGNAL_ROLE_ID_RE = /^[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

const localized = z.strictObject({
  vi: z.string().min(1).max(500),
  en: z.string().min(1).max(500),
});

export const signalCapabilitiesSchema = z.strictObject({
  sceneInitializable: z.boolean(),
  generatable: z.boolean(),
  faultTransformable: z.boolean(),
});
export type SignalCapabilities = z.infer<typeof signalCapabilitiesSchema>;
const NO_CAPABILITIES: SignalCapabilities = {
  sceneInitializable: false,
  generatable: false,
  faultTransformable: false,
};

export const signalRoleDefSchema = z
  .strictObject({
    id: z.string().regex(SIGNAL_ROLE_ID_RE),
    family: z.string().min(1),
    valueKind: signalValueKindSchema,
    direction: signalDirectionSchema,
    semantic: localized,
    trueMeans: localized.optional(),
    quantity: z.string().min(1).optional(),
    acceptedUnits: z.array(z.string().min(1)).min(1).optional(),
    capabilities: signalCapabilitiesSchema,
    status: z.enum(['active', 'deprecated']),
    replacedBy: z.string().regex(SIGNAL_ROLE_ID_RE).optional(),
  })
  .superRefine((role, ctx) => {
    if (role.id.split('.')[0] !== role.family) {
      ctx.addIssue({
        code: 'custom',
        path: ['family'],
        message: 'family phải là namespace của id',
      });
    }
    if (role.valueKind === 'boolean') {
      if (role.trueMeans === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['trueMeans'],
          message: 'role boolean phải khai trueMeans',
        });
      }
      if (role.quantity !== undefined || role.acceptedUnits !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['quantity'],
          message: 'role boolean không khai quantity/acceptedUnits',
        });
      }
    } else {
      if (role.quantity === undefined || role.acceptedUnits === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['quantity'],
          message: 'role analog phải khai quantity + acceptedUnits',
        });
      }
      if (role.trueMeans !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['trueMeans'],
          message: 'role analog không khai trueMeans',
        });
      }
    }
    if (role.status === 'deprecated' && role.replacedBy === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['replacedBy'],
        message: 'role deprecated phải khai replacedBy',
      });
    }
  });
export type SignalRoleDef = z.infer<typeof signalRoleDefSchema>;

export const modelRoleMapEntrySchema = z.strictObject({
  model: z.string().min(1),
  localRole: z.string().min(1),
  /** Semantic role ID, hoặc 'unclassified' cho model tổng quát. */
  semanticRole: z.string().min(1),
});
export type ModelRoleMapEntry = z.infer<typeof modelRoleMapEntrySchema>;

export const roleRegistrySchema = z.strictObject({
  registryVersion: z.string().regex(SEMVER_RE),
  roles: z.array(signalRoleDefSchema).min(1),
  modelRoleMap: z.array(modelRoleMapEntrySchema),
});
export type RoleRegistry = z.infer<typeof roleRegistrySchema>;

function boolRole(
  id: string,
  direction: SignalDirection,
  vi: string,
  en: string,
  trueVi: string,
  trueEn: string,
): SignalRoleDef {
  return {
    id,
    family: id.split('.')[0] as string,
    valueKind: 'boolean',
    direction,
    semantic: { vi, en },
    trueMeans: { vi: trueVi, en: trueEn },
    capabilities: { ...NO_CAPABILITIES },
    status: 'active',
  };
}

function analogRole(
  id: string,
  direction: SignalDirection,
  vi: string,
  en: string,
  quantity: string,
  acceptedUnits: string[],
): SignalRoleDef {
  return {
    id,
    family: id.split('.')[0] as string,
    valueKind: 'analog',
    direction,
    semantic: { vi, en },
    quantity,
    acceptedUnits,
    capabilities: { ...NO_CAPABILITIES },
    status: 'active',
  };
}

/** Role registry r1.0 đóng băng (M7 Phụ lục A, phần P7.0 rev3 §7 +
 * họ cố định nghĩa của model M2). Thêm role = minor (D2). */
export const ROLE_REGISTRY_R1: RoleRegistry = {
  registryVersion: '1.0.0',
  roles: [
    boolRole(
      'motor.runCommand',
      'controllerToPlant',
      'Lệnh chạy motor',
      'Motor run command',
      'PLC yêu cầu motor chạy',
      'PLC requests the motor to run',
    ),
    boolRole(
      'motor.runFeedback',
      'plantToController',
      'Phản hồi motor đang chạy',
      'Motor running feedback',
      'Motor đang chạy',
      'Motor is running',
    ),
    boolRole(
      'motor.readyHealthy',
      'plantToController',
      'Motor sẵn sàng',
      'Motor ready',
      'Motor sẵn sàng chạy (healthy)',
      'Motor is ready (healthy)',
    ),
    boolRole(
      'motor.remoteSelected',
      'plantToController',
      'Chế độ remote',
      'Remote mode selected',
      'Đang chọn chế độ remote',
      'Remote mode is selected',
    ),
    boolRole(
      'motor.overloadHealthy',
      'plantToController',
      'Không quá tải',
      'No overload',
      'Không quá tải (healthy)',
      'No overload trip (healthy)',
    ),
    analogRole(
      'motor.currentFeedback',
      'plantToController',
      'Dòng điện motor',
      'Motor current',
      'current',
      ['A'],
    ),
    analogRole(
      'drive.speedReference',
      'controllerToPlant',
      'Tốc độ đặt biến tần',
      'Drive speed reference',
      'speed',
      ['%', 'rpm', 'Hz'],
    ),
    analogRole(
      'drive.speedFeedback',
      'plantToController',
      'Tốc độ phản hồi biến tần',
      'Drive speed feedback',
      'speed',
      ['%', 'rpm', 'Hz'],
    ),
    boolRole(
      'drive.faultHealthy',
      'plantToController',
      'Biến tần không lỗi',
      'Drive fault-free',
      'Biến tần không lỗi (healthy)',
      'Drive has no fault (healthy)',
    ),
    boolRole(
      'conveyor.zeroSpeedActive',
      'plantToController',
      'Băng đứng yên',
      'Belt at zero speed',
      'Băng đang đứng yên',
      'Belt is at zero speed',
    ),
    boolRole(
      'conveyor.pullCordHealthy',
      'plantToController',
      'Pull-cord bình thường',
      'Pull-cord normal',
      'Pull-cord bình thường (healthy)',
      'Pull-cord is normal (healthy)',
    ),
    boolRole(
      'valve.openCommand',
      'controllerToPlant',
      'Lệnh mở van',
      'Valve open command',
      'PLC yêu cầu mở van',
      'PLC requests the valve to open',
    ),
    boolRole(
      'valve.closeCommand',
      'controllerToPlant',
      'Lệnh đóng van',
      'Valve close command',
      'PLC yêu cầu đóng van',
      'PLC requests the valve to close',
    ),
    boolRole(
      'valve.openLimit',
      'plantToController',
      'Limit switch mở',
      'Open limit switch',
      'Van ở vị trí mở (LS tác động)',
      'Valve is open (limit switch actuated)',
    ),
    boolRole(
      'valve.closedLimit',
      'plantToController',
      'Limit switch đóng',
      'Closed limit switch',
      'Van ở vị trí đóng (LS tác động)',
      'Valve is closed (limit switch actuated)',
    ),
    // faultNC mặc định false ở valve_onoff/valve_ctrl (đã VERIFY trên
    // code): true = có lỗi → faultActive, không phải faultHealthy.
    boolRole(
      'valve.faultActive',
      'plantToController',
      'Lỗi van',
      'Valve fault',
      'Van đang có lỗi',
      'Valve fault is active',
    ),
    analogRole(
      'valve.positionReference',
      'controllerToPlant',
      'Vị trí van đặt',
      'Valve position reference',
      'position',
      ['%'],
    ),
    analogRole(
      'valve.positionFeedback',
      'plantToController',
      'Vị trí van phản hồi',
      'Valve position feedback',
      'position',
      ['%'],
    ),
    analogRole('bin.levelPV', 'plantToController', 'Mức bin/silo', 'Bin/silo level', 'level', [
      '%',
      'm',
    ]),
    boolRole(
      'bin.levelHighActive',
      'plantToController',
      'Mức cao',
      'High level',
      'Mức cao tác động',
      'High level switch is actuated',
    ),
    boolRole(
      'bin.levelHighHighActive',
      'plantToController',
      'Mức rất cao',
      'High-high level',
      'Mức rất cao tác động',
      'High-high level switch is actuated',
    ),
    boolRole(
      'bin.levelLowActive',
      'plantToController',
      'Mức thấp',
      'Low level',
      'Mức thấp tác động',
      'Low level switch is actuated',
    ),
    analogRole(
      'sensor.pressurePV',
      'plantToController',
      'Áp suất đo',
      'Measured pressure',
      'pressure',
      ['bar', 'kPa', 'MPa', 'mbar'],
    ),
    analogRole(
      'sensor.temperaturePV',
      'plantToController',
      'Nhiệt độ đo',
      'Measured temperature',
      'temperature',
      ['°C', 'K'],
    ),
    analogRole('sensor.levelPV', 'plantToController', 'Mức đo', 'Measured level', 'level', [
      '%',
      'm',
      'mm',
    ]),
    analogRole('sensor.flowPV', 'plantToController', 'Lưu lượng đo', 'Measured flow', 'flow', [
      't/h',
      'm3/h',
      'kg/h',
    ]),
    analogRole(
      'sensor.currentPV',
      'plantToController',
      'Dòng điện đo',
      'Measured current',
      'current',
      ['A'],
    ),
    analogRole(
      'sensor.vibrationPV',
      'plantToController',
      'Rung đo',
      'Measured vibration',
      'vibration',
      ['mm/s'],
    ),
    boolRole(
      'switch.levelHighActive',
      'plantToController',
      'Công tắc mức cao',
      'High level switch',
      'Công tắc mức cao tác động',
      'High level switch is actuated',
    ),
    boolRole(
      'switch.levelLowActive',
      'plantToController',
      'Công tắc mức thấp',
      'Low level switch',
      'Công tắc mức thấp tác động',
      'Low level switch is actuated',
    ),
    boolRole(
      'switch.zeroSpeedActive',
      'plantToController',
      'Công tắc zero-speed',
      'Zero-speed switch',
      'Zero-speed tác động',
      'Zero-speed switch is actuated',
    ),
    boolRole(
      'switch.limitActive',
      'plantToController',
      'Công tắc giới hạn',
      'Limit switch',
      'Limit switch tác động',
      'Limit switch is actuated',
    ),
    boolRole(
      'safety.estopHealthy',
      'plantToController',
      'Mạch ESTOP bình thường',
      'ESTOP circuit normal',
      'Mạch ESTOP bình thường (healthy)',
      'ESTOP circuit is normal (healthy)',
    ),
    boolRole(
      'hmi.startRequest',
      'operatorToController',
      'Lệnh khởi động HMI',
      'HMI start request',
      'Người vận hành yêu cầu khởi động',
      'Operator requests start',
    ),
    boolRole(
      'hmi.stopRequest',
      'operatorToController',
      'Lệnh dừng HMI',
      'HMI stop request',
      'Người vận hành yêu cầu dừng',
      'Operator requests stop',
    ),
    boolRole(
      'hmi.autoRequest',
      'operatorToController',
      'Lệnh Auto HMI',
      'HMI auto request',
      'Người vận hành yêu cầu Auto',
      'Operator requests auto mode',
    ),
    boolRole(
      'hmi.manualRequest',
      'operatorToController',
      'Lệnh Manual HMI',
      'HMI manual request',
      'Người vận hành yêu cầu Manual',
      'Operator requests manual mode',
    ),
    boolRole(
      'hmi.resetRequest',
      'operatorToController',
      'Lệnh reset HMI',
      'HMI reset request',
      'Người vận hành yêu cầu reset',
      'Operator requests reset',
    ),
    analogRole('hmi.setpoint', 'operatorToController', 'Điểm đặt HMI', 'HMI setpoint', 'setpoint', [
      '%',
      'bar',
      '°C',
      'rpm',
    ]),
  ],
  modelRoleMap: [
    { model: 'motor_dol', localRole: 'runCmd', semanticRole: 'motor.runCommand' },
    { model: 'motor_dol', localRole: 'runFb', semanticRole: 'motor.runFeedback' },
    { model: 'motor_dol', localRole: 'ready', semanticRole: 'motor.readyHealthy' },
    { model: 'motor_dol', localRole: 'remote', semanticRole: 'motor.remoteSelected' },
    { model: 'motor_dol', localRole: 'overloadOk', semanticRole: 'motor.overloadHealthy' },
    { model: 'motor_dol', localRole: 'currentFb', semanticRole: 'motor.currentFeedback' },
    { model: 'motor_vfd', localRole: 'runCmd', semanticRole: 'motor.runCommand' },
    { model: 'motor_vfd', localRole: 'speedRef', semanticRole: 'drive.speedReference' },
    { model: 'motor_vfd', localRole: 'runFb', semanticRole: 'motor.runFeedback' },
    { model: 'motor_vfd', localRole: 'speedFb', semanticRole: 'drive.speedFeedback' },
    { model: 'motor_vfd', localRole: 'ready', semanticRole: 'motor.readyHealthy' },
    { model: 'motor_vfd', localRole: 'vfdFaultOk', semanticRole: 'drive.faultHealthy' },
    { model: 'motor_vfd', localRole: 'remote', semanticRole: 'motor.remoteSelected' },
    { model: 'motor_vfd', localRole: 'currentFb', semanticRole: 'motor.currentFeedback' },
    { model: 'conveyor_simple', localRole: 'runCmd', semanticRole: 'motor.runCommand' },
    { model: 'conveyor_simple', localRole: 'runFb', semanticRole: 'motor.runFeedback' },
    { model: 'conveyor_simple', localRole: 'ready', semanticRole: 'motor.readyHealthy' },
    { model: 'conveyor_simple', localRole: 'remote', semanticRole: 'motor.remoteSelected' },
    { model: 'conveyor_simple', localRole: 'overloadOk', semanticRole: 'motor.overloadHealthy' },
    { model: 'conveyor_simple', localRole: 'currentFb', semanticRole: 'motor.currentFeedback' },
    { model: 'conveyor_simple', localRole: 'zeroSpeed', semanticRole: 'conveyor.zeroSpeedActive' },
    { model: 'conveyor_simple', localRole: 'pullCord', semanticRole: 'conveyor.pullCordHealthy' },
    { model: 'valve_onoff', localRole: 'openCmd', semanticRole: 'valve.openCommand' },
    { model: 'valve_onoff', localRole: 'closeCmd', semanticRole: 'valve.closeCommand' },
    { model: 'valve_onoff', localRole: 'openLs', semanticRole: 'valve.openLimit' },
    { model: 'valve_onoff', localRole: 'closedLs', semanticRole: 'valve.closedLimit' },
    { model: 'valve_onoff', localRole: 'fault', semanticRole: 'valve.faultActive' },
    { model: 'valve_ctrl', localRole: 'posRef', semanticRole: 'valve.positionReference' },
    { model: 'valve_ctrl', localRole: 'posFb', semanticRole: 'valve.positionFeedback' },
    { model: 'valve_ctrl', localRole: 'fault', semanticRole: 'valve.faultActive' },
    { model: 'valve_ctrl', localRole: 'closedLs', semanticRole: 'valve.closedLimit' },
    { model: 'valve_ctrl', localRole: 'openLs', semanticRole: 'valve.openLimit' },
    { model: 'damper', localRole: 'posRef', semanticRole: 'valve.positionReference' },
    { model: 'damper', localRole: 'posFb', semanticRole: 'valve.positionFeedback' },
    { model: 'damper', localRole: 'fault', semanticRole: 'valve.faultActive' },
    { model: 'damper', localRole: 'closedLs', semanticRole: 'valve.closedLimit' },
    { model: 'damper', localRole: 'openLs', semanticRole: 'valve.openLimit' },
    { model: 'silo_bin', localRole: 'levelRaw', semanticRole: 'bin.levelPV' },
    { model: 'silo_bin', localRole: 'levelHigh', semanticRole: 'bin.levelHighActive' },
    { model: 'silo_bin', localRole: 'levelLow', semanticRole: 'bin.levelLowActive' },
    { model: 'silo_bin', localRole: 'levelHighHigh', semanticRole: 'bin.levelHighHighActive' },
    { model: 'analog_sensor', localRole: 'raw', semanticRole: 'unclassified' },
    { model: 'switch_di', localRole: 'di', semanticRole: 'unclassified' },
    { model: '*', localRole: 'hmiStart', semanticRole: 'hmi.startRequest' },
    { model: '*', localRole: 'hmiStop', semanticRole: 'hmi.stopRequest' },
    { model: '*', localRole: 'hmiAuto', semanticRole: 'hmi.autoRequest' },
    { model: '*', localRole: 'hmiMan', semanticRole: 'hmi.manualRequest' },
    { model: '*', localRole: 'hmiReset', semanticRole: 'hmi.resetRequest' },
    { model: '*', localRole: 'hmiSetpoint', semanticRole: 'hmi.setpoint' },
  ],
};

const ROLE_BY_ID = new Map(ROLE_REGISTRY_R1.roles.map((r) => [r.id, r]));

export function getSignalRole(
  id: string,
  registry: RoleRegistry = ROLE_REGISTRY_R1,
): SignalRoleDef | undefined {
  if (registry === ROLE_REGISTRY_R1) return ROLE_BY_ID.get(id);
  return registry.roles.find((r) => r.id === id);
}

/** Semantic role của (model, localRole); model tổng quát/chưa map → 'unclassified'. */
export function semanticRoleFor(
  model: string,
  localRole: string,
  registry: RoleRegistry = ROLE_REGISTRY_R1,
): string {
  const exact = registry.modelRoleMap.find((e) => e.model === model && e.localRole === localRole);
  if (exact !== undefined) return exact.semanticRole;
  const wild = registry.modelRoleMap.find((e) => e.model === '*' && e.localRole === localRole);
  return wild?.semanticRole ?? 'unclassified';
}

function sigDiag(code: string, message: string, hint: string): Diagnostic {
  return diag(code, 'error', message, undefined, hint);
}

/**
 * Validate registry: strict shape, namespace đã đăng ký, ID duy nhất,
 * chỉ pack core khai role, replacedBy tồn tại, modelRoleMap trỏ role
 * thật/'unclassified', và (khi có `previous`) cấm đổi nghĩa ID đã
 * phát hành (D2).
 */
export function validateRoleRegistry(
  input: unknown,
  opts: { sourcePack?: 'core' | 'other'; previous?: RoleRegistry } = {},
): Diagnostic[] {
  const parsed = roleRegistrySchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) =>
      sigDiag(
        'SIG-E003',
        `role registry không hợp lệ tại ${i.path.join('.') || '(root)'}: ${i.message}`,
        'Sửa theo schema strict signal-contract v1; trường lạ phải tăng schemaVersion + migration.',
      ),
    );
  }
  const registry = parsed.data;
  const out: Diagnostic[] = [];
  if (opts.sourcePack === 'other') {
    out.push(
      sigDiag(
        'SIG-E004',
        'pack không phải core không được khai role mới',
        'Đưa role mới vào registry core bằng PR, tăng registryVersion minor (D2).',
      ),
    );
  }
  const seen = new Set<string>();
  for (const role of registry.roles) {
    const ns = role.id.split('.')[0] as string;
    if (!(SIGNAL_ROLE_NAMESPACES as readonly string[]).includes(ns)) {
      out.push(
        sigDiag(
          'SIG-E001',
          `role '${role.id}' dùng namespace chưa đăng ký '${ns}'`,
          'Dùng namespace đã đăng ký hoặc đăng ký namespace mới trong registry core.',
        ),
      );
    }
    if (seen.has(role.id)) {
      out.push(
        sigDiag(
          'SIG-E002',
          `role '${role.id}' bị khai trùng`,
          'Mỗi role ID chỉ khai một lần trong registry.',
        ),
      );
    }
    seen.add(role.id);
    if (role.replacedBy !== undefined && !registry.roles.some((r) => r.id === role.replacedBy)) {
      out.push(
        sigDiag(
          'SIG-E001',
          `role '${role.id}' replacedBy '${role.replacedBy}' không tồn tại`,
          'replacedBy phải trỏ tới role ID có trong registry.',
        ),
      );
    }
  }
  const mapSeen = new Set<string>();
  for (const entry of registry.modelRoleMap) {
    const key = `${entry.model}.${entry.localRole}`;
    if (mapSeen.has(key)) {
      out.push(
        sigDiag(
          'SIG-E002',
          `modelRoleMap '${key}' bị khai trùng`,
          'Mỗi (model, localRole) chỉ ánh xạ một semantic role.',
        ),
      );
    }
    mapSeen.add(key);
    if (entry.semanticRole !== 'unclassified' && !seen.has(entry.semanticRole)) {
      out.push(
        sigDiag(
          'SIG-E001',
          `modelRoleMap '${key}' trỏ semantic role chưa đăng ký '${entry.semanticRole}'`,
          'Đăng ký role trong registry core hoặc dùng unclassified cho model tổng quát.',
        ),
      );
    }
  }
  if (opts.previous !== undefined) {
    for (const prev of opts.previous.roles) {
      const next = registry.roles.find((r) => r.id === prev.id);
      if (next === undefined) continue;
      const changed =
        next.direction !== prev.direction ||
        next.valueKind !== prev.valueKind ||
        next.quantity !== prev.quantity ||
        JSON.stringify(next.semantic) !== JSON.stringify(prev.semantic) ||
        JSON.stringify(next.trueMeans) !== JSON.stringify(prev.trueMeans);
      if (changed) {
        out.push(
          sigDiag(
            'SIG-E015',
            `role '${prev.id}' đã đổi nghĩa so với bản phát hành trước`,
            'Cấm đổi nghĩa ID đã phát hành: tạo ID mới, ID cũ deprecated + replacedBy (D2).',
          ),
        );
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Signal contract v1 (đóng băng cứng — quyết định A2)
// ---------------------------------------------------------------------------

export const signalProvenanceKindSchema = z.enum([
  'datasheet',
  'projectList',
  'measured',
  'default',
  'estimated',
  'derived',
  'synthetic',
]);
export type SignalProvenanceKind = z.infer<typeof signalProvenanceKindSchema>;

export const signalExtensionSchema = z.strictObject({
  id: z.string().min(1),
  mustUnderstand: z.boolean(),
  data: z.unknown().optional(),
});
export type SignalExtension = z.infer<typeof signalExtensionSchema>;

const rangeSchema = z.strictObject({
  min: z.number(),
  max: z.number(),
});

export const signalContractSchema = z.strictObject({
  schemaVersion: z.literal(1),
  roleId: z.string().regex(SIGNAL_ROLE_ID_RE),
  valueKind: signalValueKindSchema,
  direction: signalDirectionSchema,
  primaryOwner: z.enum(['controller', 'plant', 'operator', 'none']).optional(),
  engineering: z
    .strictObject({
      type: z.enum(['Real', 'LReal', 'Int', 'DInt']),
      unit: z.string().min(1),
      range: rangeSchema,
    })
    .optional(),
  raw: z
    .strictObject({
      type: z.enum(['Int', 'DInt', 'Real', 'LReal']),
      range: rangeSchema,
    })
    .optional(),
  conversion: z
    .strictObject({
      kind: z.enum(['identity', 'linear']),
      /** Cùng phép làm tròn adapter M2 (Math.round), không thuật toán mới. */
      rounding: z.literal('adapterM2'),
    })
    .optional(),
  limits: z
    .strictObject({
      alarmLow: z.number().optional(),
      alarmHigh: z.number().optional(),
      tripLow: z.number().optional(),
      tripHigh: z.number().optional(),
    })
    .optional(),
  provenance: z.strictObject({
    kind: signalProvenanceKindSchema,
    reference: z.string().min(1),
  }),
  defaultValue: z.union([z.boolean(), z.number()]).optional(),
  capabilities: signalCapabilitiesSchema.optional(),
  extensions: z.array(signalExtensionSchema).optional(),
});
export type SignalContract = z.infer<typeof signalContractSchema>;

export type SignalParseResult =
  | { ok: true; contract: SignalContract; ignoredExtensions: string[] }
  | { ok: false; diagnostics: Diagnostic[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Validate ngữ nghĩa contract đối chiếu registry (ngoài strict shape). */
export function validateSignalContract(
  input: unknown,
  registry: RoleRegistry = ROLE_REGISTRY_R1,
): Diagnostic[] {
  if (!isRecord(input)) {
    return [
      sigDiag('SIG-E003', 'signal contract phải là object', 'Khai contract theo schema v1 strict.'),
    ];
  }
  if (input['schemaVersion'] !== 1) {
    return [
      sigDiag(
        'SIG-E013',
        `schemaVersion '${String(input['schemaVersion'])}' không hỗ trợ (chỉ v1)`,
        'Chạy migration tường minh lên v1 hoặc sửa schemaVersion; thêm trường phải tăng version + migration (A2).',
      ),
    ];
  }
  const parsed = signalContractSchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => {
      const path = i.path.join('.');
      const code =
        path.startsWith('engineering') || path.startsWith('provenance') ? 'SIG-E006' : 'SIG-E003';
      return sigDiag(
        code,
        `signal contract không hợp lệ tại ${path || '(root)'}: ${i.message}`,
        'Sửa theo schema v1 strict; không invert ở contract/binding, polarity giữ tham số model M2.',
      );
    });
  }
  const c = parsed.data;
  const out: Diagnostic[] = [];
  const role = getSignalRole(c.roleId, registry);
  if (role === undefined) {
    out.push(
      sigDiag(
        'SIG-E001',
        `roleId '${c.roleId}' chưa đăng ký trong registry`,
        'Đăng ký role trong registry core (tăng minor) trước khi dùng.',
      ),
    );
    return out;
  }
  if (role.status === 'deprecated') {
    out.push(
      sigDiag(
        'SIG-E001',
        `roleId '${c.roleId}' đã deprecated`,
        `Dùng role thay thế '${role.replacedBy ?? ''}'.`,
      ),
    );
  }
  if (c.valueKind !== role.valueKind || c.direction !== role.direction) {
    out.push(
      sigDiag(
        'SIG-E005',
        `contract '${c.roleId}' valueKind/direction (${c.valueKind}/${c.direction}) lệch registry (${role.valueKind}/${role.direction})`,
        'Khai đúng valueKind/direction của role trong registry.',
      ),
    );
  }
  if (c.primaryOwner !== undefined && c.primaryOwner !== SIGNAL_DIRECTION_OWNER[c.direction]) {
    out.push(
      sigDiag(
        'SIG-E005',
        `primaryOwner '${c.primaryOwner}' lệch direction '${c.direction}'`,
        `Chủ ghi chuẩn của ${c.direction} là '${SIGNAL_DIRECTION_OWNER[c.direction]}'.`,
      ),
    );
  }
  for (const ext of c.extensions ?? []) {
    if (ext.mustUnderstand) {
      out.push(
        sigDiag(
          'SIG-E013',
          `extension '${ext.id}' mustUnderstand:true chưa được hỗ trợ ở schema v1`,
          'Tăng schemaVersion + migration, hoặc khai mustUnderstand:false nếu bỏ qua được (A2).',
        ),
      );
    }
  }
  if (c.valueKind === 'boolean') {
    if (
      c.engineering !== undefined ||
      c.raw !== undefined ||
      c.conversion !== undefined ||
      c.limits !== undefined
    ) {
      out.push(
        sigDiag(
          'SIG-E005',
          `contract boolean '${c.roleId}' không khai engineering/raw/conversion/limits`,
          'Boolean giữ semantics trueMeans của role; polarity xử lý bằng tham số model M2.',
        ),
      );
    }
    if (c.defaultValue !== undefined && typeof c.defaultValue !== 'boolean') {
      out.push(
        sigDiag(
          'SIG-E009',
          `defaultValue của '${c.roleId}' phải là boolean`,
          'Khai defaultValue đúng kiểu role, kèm provenance.',
        ),
      );
    }
    return out;
  }
  // Analog: engineering + conversion tường minh bắt buộc, không scale ngầm.
  if (c.engineering === undefined || c.conversion === undefined) {
    out.push(
      sigDiag(
        'SIG-E006',
        `contract analog '${c.roleId}' thiếu engineering/conversion tường minh`,
        'Khai engineering {type,unit,range} và conversion identity|linear; không suy đoán scale từ tên tag.',
      ),
    );
    return out;
  }
  const eng = c.engineering;
  if (!(eng.range.min < eng.range.max)) {
    out.push(
      sigDiag(
        'SIG-E007',
        `engineering.range của '${c.roleId}' phải finite và min < max`,
        'Sửa range engineering thành min < max.',
      ),
    );
  }
  if (role.acceptedUnits !== undefined && !role.acceptedUnits.includes(eng.unit)) {
    out.push(
      sigDiag(
        'SIG-E006',
        `unit '${eng.unit}' không thuộc acceptedUnits của role '${c.roleId}' (${role.acceptedUnits.join(', ')})`,
        'Giữ nguyên unit gốc thuộc danh sách role; v1 không tự convert unit.',
      ),
    );
  }
  if (c.raw !== undefined && !(c.raw.range.min < c.raw.range.max)) {
    out.push(
      sigDiag(
        'SIG-E007',
        `raw.range của '${c.roleId}' phải finite và min < max`,
        'Sửa range raw thành min < max.',
      ),
    );
  }
  if (c.conversion.kind === 'linear' && c.raw === undefined) {
    out.push(
      sigDiag(
        'SIG-E008',
        `conversion linear của '${c.roleId}' thiếu raw {type,range}`,
        'Khai raw representation hoặc dùng identity tường minh.',
      ),
    );
  }
  if (
    c.conversion.kind === 'identity' &&
    c.raw !== undefined &&
    (c.raw.range.min !== eng.range.min || c.raw.range.max !== eng.range.max)
  ) {
    // AF01-like: raw 0..27648 khai % identity → 9527% — từ chối.
    out.push(
      sigDiag(
        'SIG-E008',
        `conversion identity của '${c.roleId}' nhưng raw range ${String(c.raw.range.min)}..${String(c.raw.range.max)} khác engineering range ${String(eng.range.min)}..${String(eng.range.max)} ${eng.unit}`,
        'Khai conversion linear với raw/engineering range đúng, không đọc raw như engineering (AF01).',
      ),
    );
  }
  if (c.defaultValue !== undefined) {
    if (
      typeof c.defaultValue !== 'number' ||
      c.defaultValue < eng.range.min ||
      c.defaultValue > eng.range.max
    ) {
      out.push(
        sigDiag(
          'SIG-E009',
          `defaultValue của '${c.roleId}' ngoài engineering range`,
          'Default chỉ khi khai rõ, trong range, có provenance; không mặc định 0.',
        ),
      );
    }
  }
  for (const [key, value] of Object.entries(c.limits ?? {})) {
    if (value !== undefined && (value < eng.range.min || value > eng.range.max)) {
      out.push(
        sigDiag(
          'SIG-E007',
          `limits.${key} của '${c.roleId}' ngoài engineering range`,
          'Limits dùng cùng engineering unit và nằm trong range.',
        ),
      );
    }
  }
  if (
    c.limits?.alarmLow !== undefined &&
    c.limits.alarmHigh !== undefined &&
    !(c.limits.alarmLow < c.limits.alarmHigh)
  ) {
    out.push(
      sigDiag(
        'SIG-E007',
        `limits alarmLow/alarmHigh của '${c.roleId}' phải low < high`,
        'Sửa limits thành low < high.',
      ),
    );
  }
  return out;
}

/** Parse contract v1; extension mustUnderstand:false được bỏ qua có ghi nhận. */
export function parseSignalContract(
  input: unknown,
  registry: RoleRegistry = ROLE_REGISTRY_R1,
): SignalParseResult {
  const diagnostics = validateSignalContract(input, registry);
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  const contract = signalContractSchema.parse(input);
  const ignoredExtensions = (contract.extensions ?? [])
    .filter((e) => !e.mustUnderstand)
    .map((e) => e.id);
  return { ok: true, contract, ignoredExtensions };
}

/**
 * Migration guard v1: bản v1 qua nguyên trạng (idempotent); version
 * khác fail loudly. Thêm trường trong tương lai = version mới +
 * migration tại đây, không vá lặng (A2).
 */
export function migrateSignalContract(input: unknown): SignalParseResult {
  if (!isRecord(input) || input['schemaVersion'] !== 1) {
    return {
      ok: false,
      diagnostics: [
        sigDiag(
          'SIG-E013',
          'không có migration lên signal-contract v1 cho đầu vào này',
          'Chỉ v1 được hỗ trợ; version khác cần migration tường minh đã đăng ký.',
        ),
      ],
    };
  }
  return parseSignalContract(input);
}

// ---------------------------------------------------------------------------
// Project binding + source/capability vocabulary tĩnh
// ---------------------------------------------------------------------------

export const signalBindingSchema = z.strictObject({
  equipmentId: z.string().min(1),
  roleId: z.string().regex(SIGNAL_ROLE_ID_RE),
  tagName: z.string().min(1),
  provenance: z
    .strictObject({ kind: signalProvenanceKindSchema, reference: z.string().min(1) })
    .optional(),
  /** Quan hệ khai rõ với role khác (vd cặp fault/healthy cùng nghĩa). */
  relatedRoleIds: z.array(z.string().regex(SIGNAL_ROLE_ID_RE)).optional(),
});
export type SignalBinding = z.infer<typeof signalBindingSchema>;

function faultHealthyStem(roleId: string): string | undefined {
  const m = /^([a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*?)(Healthy|Active)$/.exec(roleId);
  return m === null ? undefined : m[1];
}

/** Validate binding: strict (invert bị từ chối), duy nhất (equipment, role),
 * role/tag/equipment tồn tại khi có catalog, cặp fault/healthy cùng nghĩa. */
export function validateSignalBindings(
  input: unknown,
  opts: {
    registry?: RoleRegistry;
    equipmentIds?: readonly string[];
    tagNames?: readonly string[];
  } = {},
): Diagnostic[] {
  const registry = opts.registry ?? ROLE_REGISTRY_R1;
  const parsed = z.array(signalBindingSchema).safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) =>
      sigDiag(
        'SIG-E010',
        `binding không hợp lệ tại ${i.path.join('.')}: ${i.message}`,
        'Binding strict {equipmentId, roleId, tagName}; không invert — polarity giữ tham số model M2.',
      ),
    );
  }
  const out: Diagnostic[] = [];
  const seen = new Set<string>();
  for (const b of parsed.data) {
    const key = `${b.equipmentId}\u0000${b.roleId}`;
    if (seen.has(key)) {
      out.push(
        sigDiag(
          'SIG-E002',
          `binding trùng (equipment '${b.equipmentId}', role '${b.roleId}')`,
          'Mỗi (equipment, role) chỉ một binding; không chọn tag đầu tiên im lặng.',
        ),
      );
    }
    seen.add(key);
    if (getSignalRole(b.roleId, registry) === undefined) {
      out.push(
        sigDiag(
          'SIG-E001',
          `binding roleId '${b.roleId}' chưa đăng ký`,
          'Đăng ký role trong registry core trước khi bind.',
        ),
      );
    }
    if (opts.equipmentIds !== undefined && !opts.equipmentIds.includes(b.equipmentId)) {
      out.push(
        sigDiag(
          'SIG-E010',
          `binding equipment '${b.equipmentId}' không tồn tại`,
          'Sửa equipmentId theo catalog dự án.',
        ),
      );
    }
    if (opts.tagNames !== undefined && !opts.tagNames.includes(b.tagName)) {
      out.push(
        sigDiag(
          'SIG-E010',
          `binding tag '${b.tagName}' không tồn tại`,
          'Sửa tagName theo catalog dự án; không đoán tag từ tên role.',
        ),
      );
    }
  }
  // Cặp fault/healthy cùng nghĩa trên một equipment phải khai quan hệ (D3).
  const byEquipment = new Map<string, SignalBinding[]>();
  for (const b of parsed.data) {
    const list = byEquipment.get(b.equipmentId) ?? [];
    list.push(b);
    byEquipment.set(b.equipmentId, list);
  }
  for (const [equipmentId, list] of byEquipment) {
    for (const b of list) {
      const stem = faultHealthyStem(b.roleId);
      if (stem === undefined || !b.roleId.endsWith('Healthy')) continue;
      const pair = list.find((x) => x.roleId === `${stem}Active`);
      if (pair === undefined) continue;
      const declared =
        (b.relatedRoleIds ?? []).includes(pair.roleId) ||
        (pair.relatedRoleIds ?? []).includes(b.roleId);
      if (!declared) {
        out.push(
          sigDiag(
            'SIG-E010',
            `equipment '${equipmentId}' bind đồng thời cặp fault/healthy '${b.roleId}' + '${pair.roleId}' chưa khai quan hệ`,
            'Chọn một role đúng nghĩa, hoặc khai relatedRoleIds để ghi quan hệ tường minh (D3).',
          ),
        );
      }
    }
  }
  return out;
}

export const signalSourceKindSchema = z.enum([
  'controller',
  'plant',
  'operator',
  'externalAdapter',
  'sceneSeed',
  'generator',
  'injector',
  'force',
  'system',
]);
export type SignalSourceKind = z.infer<typeof signalSourceKindSchema>;

export interface SignalSourceAssignment {
  kind: SignalSourceKind;
  /** primary = writer chuẩn duy nhất; seed/transform/override không thay primary. */
  role: 'primary' | 'seed' | 'transform' | 'override';
  continuous?: boolean;
}

/** Validator tĩnh nguồn ghi: một primary, scene chỉ seed, capability khớp.
 * Không dựng arbiter runtime (P8.0/P8.1). */
export function validateSignalSources(
  contract: SignalContract,
  sources: readonly SignalSourceAssignment[],
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const primaries = sources.filter((s) => s.role === 'primary');
  if (primaries.length !== 1) {
    out.push(
      sigDiag(
        'SIG-E011',
        `role '${contract.roleId}' có ${String(primaries.length)} primary writer (phải đúng 1)`,
        'Mỗi tín hiệu một chủ ghi chuẩn theo chiều; cấm last-write-wins im lặng.',
      ),
    );
  }
  const owner = SIGNAL_DIRECTION_OWNER[contract.direction];
  const primary = primaries[0];
  if (
    primary !== undefined &&
    owner !== 'none' &&
    primary.kind !== owner &&
    primary.kind !== 'externalAdapter'
  ) {
    out.push(
      sigDiag(
        'SIG-E011',
        `primary writer '${primary.kind}' lệch direction '${contract.direction}' (owner '${owner}')`,
        'Primary writer phải là chủ chuẩn theo chiều tín hiệu.',
      ),
    );
  }
  if (owner === 'none' && primaries.length > 0) {
    out.push(
      sigDiag(
        'SIG-E011',
        `role observeOnly '${contract.roleId}' không có writer`,
        'Observe-only là projection read-only.',
      ),
    );
  }
  const caps = contract.capabilities ?? NO_CAPABILITIES;
  for (const s of sources) {
    if (s.kind === 'sceneSeed' && (s.role !== 'seed' || s.continuous === true)) {
      out.push(
        sigDiag(
          'SIG-E011',
          `scene khai như writer liên tục cho '${contract.roleId}'`,
          'Scene chỉ khởi tạo một lần (seed), không giữ quyền ghi liên tục.',
        ),
      );
    }
    if (s.kind === 'sceneSeed' && !caps.sceneInitializable) {
      out.push(
        sigDiag(
          'SIG-E011',
          `role '${contract.roleId}' không cho phép sceneInitializable`,
          'Khai capability sceneInitializable tường minh trong contract.',
        ),
      );
    }
    if (s.kind === 'generator' && !caps.generatable) {
      out.push(
        sigDiag(
          'SIG-E011',
          `role '${contract.roleId}' không cho phép generatable`,
          'Khai capability generatable tường minh; mặc định bảo thủ false.',
        ),
      );
    }
    if (s.kind === 'injector' && !caps.faultTransformable) {
      out.push(
        sigDiag(
          'SIG-E011',
          `role '${contract.roleId}' không cho phép faultTransformable`,
          'Injector chỉ qua lớp biến đổi đã khai; khai capability faultTransformable.',
        ),
      );
    }
    if (s.kind === 'force' && s.role !== 'override') {
      out.push(
        sigDiag(
          'SIG-E011',
          `force cho '${contract.roleId}' phải là override tường minh`,
          'Force là override có badge + audit, không giả làm writer thường.',
        ),
      );
    }
  }
  return out;
}

/** Runtime envelope vocabulary (không persist vào contract tĩnh). */
export interface SignalObservation {
  roleId: string;
  value: boolean | number;
  rawValue?: number;
  quality: SignalQuality;
  /** Cờ force độc lập quality; injector không đặt cờ này. */
  forced: boolean;
  simTimeMs: number;
  source: { kind: SignalSourceKind; id: string };
}

// ---------------------------------------------------------------------------
// Converter thuần raw ↔ engineering (phía tiêu thụ: không clamp im lặng)
// ---------------------------------------------------------------------------

export type SignalConvertResult =
  { ok: true; value: boolean | number } | { ok: false; diagnostic: Diagnostic };

function convertFail(roleId: string, message: string, hint: string): SignalConvertResult {
  return { ok: false, diagnostic: sigDiag('SIG-E009', `role '${roleId}': ${message}`, hint) };
}

/**
 * Decode raw → engineering. Ngoài dải khai báo (kể cả vùng over-range
 * adapter plant có thể sinh) → failure + diagnostic, không clamp,
 * không extrapolate, không hiển thị như số đo hợp lệ.
 */
export function decodeSignal(contract: SignalContract, raw: unknown): SignalConvertResult {
  if (contract.valueKind === 'boolean') {
    if (typeof raw !== 'boolean') {
      return convertFail(
        contract.roleId,
        `giá trị boolean phải là boolean, nhận ${typeof raw}`,
        'Kiểm kiểu tag/binding theo role boolean.',
      );
    }
    return { ok: true, value: raw };
  }
  const eng = contract.engineering;
  if (eng === undefined || contract.conversion === undefined) {
    return convertFail(
      contract.roleId,
      'contract analog thiếu engineering/conversion',
      'Khai engineering + conversion tường minh trước khi decode.',
    );
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return convertFail(
      contract.roleId,
      'raw phải là số hữu hạn',
      'NaN/Infinity/sai kiểu bị từ chối, không clamp.',
    );
  }
  if (contract.raw === undefined || contract.conversion.kind === 'identity') {
    if (raw < eng.range.min || raw > eng.range.max) {
      return convertFail(
        contract.roleId,
        `giá trị ${String(raw)} ngoài engineering range ${String(eng.range.min)}..${String(eng.range.max)} ${eng.unit}`,
        'Kiểm scaling/unit khai báo; không clamp im lặng.',
      );
    }
    return { ok: true, value: eng.type === 'Real' ? Math.fround(raw) : raw };
  }
  const r = contract.raw.range;
  if ((contract.raw.type === 'Int' || contract.raw.type === 'DInt') && !Number.isInteger(raw)) {
    return convertFail(
      contract.roleId,
      `raw ${String(raw)} phải nguyên theo kiểu ${contract.raw.type}`,
      'Raw PLC nguyên; kiểm encoding khai báo.',
    );
  }
  if (raw < r.min || raw > r.max) {
    return convertFail(
      contract.roleId,
      `raw ${String(raw)} ngoài dải khai báo ${String(r.min)}..${String(r.max)}`,
      'Raw ngoài dải (kể cả over-range) không phải số đo hợp lệ; kiểm scaling/sensor.',
    );
  }
  const value = eng.range.min + ((raw - r.min) / (r.max - r.min)) * (eng.range.max - eng.range.min);
  return { ok: true, value: eng.type === 'Real' ? Math.fround(value) : value };
}

/**
 * Encode engineering → raw. Rounding Math.round trùng adapter M2
 * (engToRaw) trên dải khai báo; ngoài dải → failure, không clamp về
 * [−4864, 32511] như hành vi module phía plant.
 */
export function encodeSignal(contract: SignalContract, engValue: unknown): SignalConvertResult {
  if (contract.valueKind === 'boolean') {
    if (typeof engValue !== 'boolean') {
      return convertFail(
        contract.roleId,
        `giá trị boolean phải là boolean, nhận ${typeof engValue}`,
        'Kiểm kiểu giá trị theo role boolean.',
      );
    }
    return { ok: true, value: engValue };
  }
  const eng = contract.engineering;
  if (eng === undefined || contract.conversion === undefined) {
    return convertFail(
      contract.roleId,
      'contract analog thiếu engineering/conversion',
      'Khai engineering + conversion tường minh trước khi encode.',
    );
  }
  if (typeof engValue !== 'number' || !Number.isFinite(engValue)) {
    return convertFail(
      contract.roleId,
      'engineering phải là số hữu hạn',
      'NaN/Infinity/sai kiểu bị từ chối.',
    );
  }
  if (engValue < eng.range.min || engValue > eng.range.max) {
    return convertFail(
      contract.roleId,
      `engineering ${String(engValue)} ${eng.unit} ngoài range ${String(eng.range.min)}..${String(eng.range.max)}`,
      'Không extrapolate/clamp; kiểm giá trị đặt và range khai báo.',
    );
  }
  if (contract.raw === undefined || contract.conversion.kind === 'identity') {
    return { ok: true, value: engValue };
  }
  const r = contract.raw.range;
  const rawFloat =
    r.min + ((engValue - eng.range.min) / (eng.range.max - eng.range.min)) * (r.max - r.min);
  const raw =
    contract.raw.type === 'Int' || contract.raw.type === 'DInt' ? Math.round(rawFloat) : rawFloat;
  if (raw < r.min || raw > r.max) {
    return convertFail(
      contract.roleId,
      `raw sau rounding ${String(raw)} ngoài dải ${String(r.min)}..${String(r.max)}`,
      'Kiểm range/rounding khai báo.',
    );
  }
  return { ok: true, value: raw };
}

// ---------------------------------------------------------------------------
// State vocabulary + profile thuần (unknown semantics)
// ---------------------------------------------------------------------------

export const canonicalStateSchema = z.enum([
  'unknown',
  'stopped',
  'starting',
  'running',
  'stopping',
  'fault',
]);
export type CanonicalState = z.infer<typeof canonicalStateSchema>;

export const stateProfileSchema = z.strictObject({
  id: z.string().min(1),
  requiredRoles: z.array(z.string().regex(SIGNAL_ROLE_ID_RE)).min(1),
  faultRoleIds: z.array(z.string().regex(SIGNAL_ROLE_ID_RE)),
  /** Giá trị forced chỉ được dùng suy state khi profile cho phép. */
  allowForced: z.boolean(),
  qualityPolicy: z.enum(['goodOnly', 'goodOrUncertain']),
  rules: z.array(
    z.strictObject({
      state: z.enum(['stopped', 'starting', 'running', 'stopping']),
      priority: z.number().int(),
      when: z
        .array(
          z.strictObject({
            roleId: z.string().regex(SIGNAL_ROLE_ID_RE),
            equals: z.union([z.boolean(), z.number()]),
          }),
        )
        .min(1),
    }),
  ),
});
export type StateProfile = z.infer<typeof stateProfileSchema>;

export function validateStateProfile(
  input: unknown,
  registry: RoleRegistry = ROLE_REGISTRY_R1,
): Diagnostic[] {
  const parsed = stateProfileSchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) =>
      sigDiag(
        'SIG-E012',
        `state profile không hợp lệ tại ${i.path.join('.')}: ${i.message}`,
        'Profile strict; không fallback stopped, không expression tự do.',
      ),
    );
  }
  const p = parsed.data;
  const out: Diagnostic[] = [];
  for (const roleId of [...p.requiredRoles, ...p.faultRoleIds]) {
    const role = getSignalRole(roleId, registry);
    if (role === undefined) {
      out.push(
        sigDiag(
          'SIG-E012',
          `state profile '${p.id}' tham chiếu role chưa đăng ký '${roleId}'`,
          'Đăng ký role hoặc sửa profile.',
        ),
      );
    }
  }
  for (const roleId of p.faultRoleIds) {
    const role = getSignalRole(roleId, registry);
    if (role !== undefined && role.valueKind !== 'boolean') {
      out.push(
        sigDiag(
          'SIG-E012',
          `fault role '${roleId}' phải là boolean`,
          'Fault xác nhận bằng role boolean (faultActive/healthy đã quy về điều kiện lỗi).',
        ),
      );
    }
  }
  const priorities = new Set<number>();
  const conditionKeys = new Map<string, string>();
  for (const rule of p.rules) {
    if (priorities.has(rule.priority)) {
      out.push(
        sigDiag(
          'SIG-E012',
          `state profile '${p.id}' trùng priority ${String(rule.priority)}`,
          'Priority phải duy nhất để thứ tự tất định.',
        ),
      );
    }
    priorities.add(rule.priority);
    for (const cond of rule.when) {
      if (!p.requiredRoles.includes(cond.roleId)) {
        out.push(
          sigDiag(
            'SIG-E012',
            `rule '${rule.state}' dùng role '${cond.roleId}' ngoài requiredRoles`,
            'Khai role vào requiredRoles để thiếu input cho unknown.',
          ),
        );
      }
    }
    const key = rule.when
      .map((c) => `${c.roleId}=${String(c.equals)}`)
      .sort()
      .join('&');
    const prev = conditionKeys.get(key);
    if (prev !== undefined && prev !== rule.state) {
      out.push(
        sigDiag(
          'SIG-E012',
          `state profile '${p.id}' có rule mâu thuẫn cùng điều kiện (${prev} vs ${rule.state})`,
          'Sửa điều kiện/priority; không chọn theo thứ tự object.',
        ),
      );
    }
    conditionKeys.set(key, rule.state);
  }
  return out;
}

export interface StateObservation {
  value: boolean | number;
  quality: SignalQuality;
  forced: boolean;
}

function usable(profile: StateProfile, obs: StateObservation | undefined): obs is StateObservation {
  if (obs === undefined) return false;
  if (obs.forced && !profile.allowForced) return false;
  if (obs.quality === 'bad') return false;
  if (obs.quality === 'uncertain' && profile.qualityPolicy === 'goodOnly') return false;
  return true;
}

/**
 * Suy state thuần: fault usable đã xác nhận → fault; required thiếu/
 * bad/uncertain (theo policy)/forced không cho phép → unknown; rule
 * priority cao nhất khớp; không rule khớp → unknown (không stopped).
 */
export function resolveSignalState(
  profile: StateProfile,
  observations: Readonly<Record<string, StateObservation | undefined>>,
): { state: CanonicalState; diagnostics: Diagnostic[] } {
  for (const roleId of profile.faultRoleIds) {
    const obs = observations[roleId];
    if (usable(profile, obs) && obs.value === true) {
      return { state: 'fault', diagnostics: [] };
    }
  }
  for (const roleId of profile.requiredRoles) {
    if (!usable(profile, observations[roleId])) {
      return {
        state: 'unknown',
        diagnostics: [
          diag(
            'SIG-W002',
            'warning',
            `state profile '${profile.id}': input bắt buộc '${roleId}' thiếu/không usable → unknown`,
            undefined,
            'Kiểm binding/quality/forced của input; không giả định stopped.',
          ),
        ],
      };
    }
  }
  const matched = profile.rules
    .filter((rule) => rule.when.every((c) => observations[c.roleId]?.value === c.equals))
    .sort((a, b) => b.priority - a.priority);
  const top = matched[0];
  if (top === undefined) {
    return {
      state: 'unknown',
      diagnostics: [
        diag(
          'SIG-W002',
          'warning',
          `state profile '${profile.id}': không rule nào khớp → unknown`,
          undefined,
          'Bổ sung rule tường minh nếu tổ hợp tín hiệu này hợp lệ.',
        ),
      ],
    };
  }
  return { state: top.state, diagnostics: [] };
}

/** Bảng ánh xạ state nội bộ model M2 → vocabulary chung (hai góc nhìn
 * khác nhau, không thay nhau). Valve không ánh xạ vào vocabulary motor. */
export const MODEL_STATE_MAP: Readonly<Record<string, Readonly<Record<string, CanonicalState>>>> = {
  motor_dol: {
    STOPPED: 'stopped',
    STARTING: 'starting',
    RUNNING: 'running',
    STOPPING: 'stopping',
    TRIPPED: 'fault',
  },
  conveyor_simple: {
    STOPPED: 'stopped',
    STARTING: 'starting',
    RUNNING: 'running',
    STOPPING: 'stopping',
    TRIPPED: 'fault',
  },
  motor_vfd: {
    STOPPED: 'stopped',
    RAMP_UP: 'starting',
    AT_SPEED: 'running',
    RAMP_DOWN: 'stopping',
    TRIPPED: 'fault',
  },
  valve_onoff: {},
  valve_ctrl: {},
  damper: {},
};

export function mapModelState(model: string, modelState: string): CanonicalState | undefined {
  return MODEL_STATE_MAP[model]?.[modelState];
}

// ---------------------------------------------------------------------------
// Element assembly reference contract (quyết định A3; element v1 đầy
// đủ đóng băng cuối P7.1 — D1). Chỉ identity/machine class/behavior/
// mapping + part/sub-slot; nameplate/LOTO/checklist (P7.5) bị strict
// từ chối ở đây.
// ---------------------------------------------------------------------------

export const artifactRefSchema = z.strictObject({
  id: z.string().min(1),
  version: z.string().regex(SEMVER_RE),
});
export type ArtifactRef = z.infer<typeof artifactRefSchema>;

export const elementAssemblyContractSchema = z.strictObject({
  schemaVersion: z.literal(1),
  identity: artifactRefSchema,
  machineClass: z.string().min(1),
  behavior: z.strictObject({
    stateProfileId: z.string().min(1).optional(),
  }),
  mapping: z.strictObject({
    signals: z.array(signalContractSchema),
    bindings: z.array(signalBindingSchema),
  }),
  assembly: z.strictObject({
    parts: z.array(
      z.strictObject({
        partId: z.string().min(1),
        element: artifactRefSchema,
        subSlots: z.array(
          z.strictObject({
            slotId: z.string().min(1),
            roleId: z.string().regex(SIGNAL_ROLE_ID_RE).optional(),
          }),
        ),
      }),
    ),
  }),
  extensions: z.array(signalExtensionSchema).optional(),
});
export type ElementAssemblyContract = z.infer<typeof elementAssemblyContractSchema>;

export function validateElementAssembly(
  input: unknown,
  registry: RoleRegistry = ROLE_REGISTRY_R1,
): Diagnostic[] {
  if (!isRecord(input) || input['schemaVersion'] !== 1) {
    return [
      sigDiag(
        'SIG-E013',
        'element assembly schemaVersion phải là 1',
        'Thêm trường phải tăng version + migration (A2).',
      ),
    ];
  }
  const parsed = elementAssemblyContractSchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) =>
      sigDiag(
        'SIG-E014',
        `element assembly không hợp lệ tại ${i.path.join('.')}: ${i.message}`,
        'Chỉ identity/machineClass/behavior/mapping/assembly; nameplate/LOTO/checklist thuộc P7.5.',
      ),
    );
  }
  const el = parsed.data;
  const out: Diagnostic[] = [];
  for (const ext of el.extensions ?? []) {
    if (ext.mustUnderstand) {
      out.push(
        sigDiag(
          'SIG-E013',
          `extension '${ext.id}' mustUnderstand:true chưa hỗ trợ ở v1`,
          'Tăng version + migration hoặc khai mustUnderstand:false (A2).',
        ),
      );
    }
  }
  const partIds = new Set<string>();
  for (const part of el.assembly.parts) {
    if (partIds.has(part.partId)) {
      out.push(
        sigDiag(
          'SIG-E014',
          `part '${part.partId}' bị khai trùng trong element '${el.identity.id}'`,
          'partId duy nhất trong assembly.',
        ),
      );
    }
    partIds.add(part.partId);
    const slotIds = new Set<string>();
    for (const slot of part.subSlots) {
      if (slotIds.has(slot.slotId)) {
        out.push(
          sigDiag(
            'SIG-E014',
            `sub-slot '${slot.slotId}' trùng trong part '${part.partId}'`,
            'slotId duy nhất trong part.',
          ),
        );
      }
      slotIds.add(slot.slotId);
      if (slot.roleId !== undefined && getSignalRole(slot.roleId, registry) === undefined) {
        out.push(
          sigDiag(
            'SIG-E001',
            `sub-slot '${part.partId}/${slot.slotId}' roleId '${slot.roleId}' chưa đăng ký`,
            'Đăng ký role trong registry core.',
          ),
        );
      }
    }
  }
  for (const contract of el.mapping.signals) {
    out.push(...validateSignalContract(contract, registry));
  }
  out.push(...validateSignalBindings(el.mapping.bindings, { registry }));
  const signalRoles = new Set(el.mapping.signals.map((s) => s.roleId));
  for (const b of el.mapping.bindings) {
    if (!signalRoles.has(b.roleId)) {
      out.push(
        sigDiag(
          'SIG-E014',
          `binding role '${b.roleId}' không có signal contract trong mapping của '${el.identity.id}'`,
          'Khai signal contract cho mọi role được bind.',
        ),
      );
    }
  }
  return out;
}
