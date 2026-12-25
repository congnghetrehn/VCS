// Registry model thiết bị — @vcs/plant (M2 §4.5).
// Model là dữ liệu + hai hàm thuần (init/step); registry là map type → model.
// P2.1 chưa có model thật — model giả chỉ tồn tại trong file test (OQ-246).

import type { ZodType } from 'zod';

import type { SignalFaultType, SignalKind } from '@vcs/schemas';

/** Một role của model: kênh I/O mà model đọc (cmd) hoặc ghi (emit). */
export interface RoleDef {
  role: string;
  /** DI/DO/AI/AO = kênh plant; MEM = role giao diện lệnh HMI (P6.4.5,
   *  M6 §10.4) — tag bộ nhớ M/DB do PLC tự đọc, engine không tạo kênh. */
  kind: SignalKind | 'MEM';
  dataType: 'Bool' | 'Int' | 'Real';
  unit?: string;
  optional?: boolean;
  description: string;
  synonyms: string[];
  descKeywords: string[];
}

const MEM_ROLE_DEFS: Readonly<Record<string, { dataType: 'Bool' | 'Real'; description: string }>> = {
  hmiStart: { dataType: 'Bool', description: 'Lệnh khởi động/mở từ faceplate HMI (MEM, PLC tự đọc)' },
  hmiStop: { dataType: 'Bool', description: 'Lệnh dừng/đóng từ faceplate HMI (MEM, PLC tự đọc)' },
  hmiAuto: { dataType: 'Bool', description: 'Chuyển Auto từ faceplate HMI (MEM, PLC tự đọc)' },
  hmiMan: { dataType: 'Bool', description: 'Chuyển Man từ faceplate HMI (MEM, PLC tự đọc)' },
  hmiReset: { dataType: 'Bool', description: 'Reset lỗi từ faceplate HMI (MEM, PLC tự đọc)' },
  hmiSetpoint: { dataType: 'Real', description: 'Điểm đặt từ faceplate HMI (MEM, PLC tự đọc)' },
};

/** Role MEM optional cho model có faceplate (P6.4.5 Q2=A). */
export function memRoles(...names: string[]): RoleDef[] {
  return names.map((role) => {
    const def = MEM_ROLE_DEFS[role];
    if (def === undefined) throw new Error(`memRoles: role MEM '${role}' không thuộc bộ lõi hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/hmiSetpoint`);
    return {
      role, kind: 'MEM' as const, dataType: def.dataType, optional: true,
      description: def.description, synonyms: [], descKeywords: [],
    };
  });
}

/** Một observable: giá trị nội bộ model công bố cho link/source. */
export interface ObsDef {
  key: string;
  unit?: string;
  description: string;
}

/** Một lỗi thiết bị mà model khai báo (kích hoạt qua fault(id)). */
export interface FaultDef {
  id: string;
  description: string;
  paramsSchema?: ZodType;
}

/** Một preset lỗi: chèn nhanh một lỗi tín hiệu hoặc lỗi thiết bị. */
export interface FaultPreset {
  description: string;
  signalFault?: { role: string; type: SignalFaultType; params?: Record<string, unknown> };
  equipmentFault?: { fault: string; params?: Record<string, unknown> };
}

/** Slot số vào bảng kênh/observable/fault/source của thiết bị — brand theo
 *  miền (OQ-322, A21): trộn miền là lỗi typecheck. Slot là chỉ số vào mảng
 *  của engine (channels/obs/faults/namedSources), dựng một lần ở init. */
export type RoleSlot = number & { readonly __roleSlot: unique symbol };
export type ObsSlot = number & { readonly __obsSlot: unique symbol };
export type FaultSlot = number & { readonly __faultSlot: unique symbol };
export type SourceSlot = number & { readonly __sourceSlot: unique symbol };

/**
 * Bảng slot của một thiết bị, dựng một lần ở init (OQ-320) — object đóng
 * băng, model chỉ đọc. `role`/`obs`/`fault` suy từ định nghĩa model
 * (thứ tự = thứ tự mảng trong định nghĩa); `source` suy từ key config
 * `sources` (thứ tự chèn). `RoleSlot` chính là chỉ số kênh của commit 4.
 * Record `source` KHÔNG đóng băng: `setSource`/`setManual` với tên mới
 * thêm slot lúc chạy (xem engine) — model không được sửa bảng này.
 */
export interface ModelSlots {
  readonly role: Readonly<Record<string, RoleSlot>>;
  readonly obs: Readonly<Record<string, ObsSlot>>;
  readonly fault: Readonly<Record<string, FaultSlot>>;
  readonly source: Record<string, SourceSlot>;
}

/** Bối cảnh một bước của model — các hàm do engine cung cấp, gọi bằng slot số (A21).
 *  Slot nhận `| undefined`: tra bảng mà key không có (model dùng role/obs/
 *  fault chưa khai báo trong định nghĩa) cho `undefined` — engine ném lỗi
 *  nêu tên model/thiết bị ở lần dùng đầu (fail-fast), không im lặng.
 *  Brand type vẫn cấm trộn miền (không đưa ObsSlot vào cmd()). */
export interface StepCtx<P = unknown, S = unknown> {
  dtMs: number;
  simTimeMs: number;
  params: P;
  state: S;
  /** Đọc role input (DO/AO); undefined khi role chưa gán. */
  cmd(slot: RoleSlot | undefined): boolean | number | undefined;
  /** true khi role đã gán tag. */
  has(slot: RoleSlot | undefined): boolean;
  /** Ghi role output (DI/AI); không làm gì khi role chưa gán. */
  emit(slot: RoleSlot | undefined, v: boolean | number): void;
  /** Trạng thái lỗi thiết bị (không active → active=false, sinceMs=0). */
  fault(slot: FaultSlot | undefined): {
    active: boolean;
    params: Record<string, unknown>;
    sinceMs: number;
    clearedAtMs?: number;
  };
  /**
   * Giá trị nguồn đã resolve. Không đối số → source chính; có slot →
   * named source. Tên chưa cấu hình → `slots.source.<tên> === undefined`
   * (kiểm trước khi gọi — thay cho `hasSource` đã bỏ, xem OQ-320).
   */
  source(slot?: SourceSlot): number | boolean;
  /** Số giả ngẫu nhiên [0,1) từ PRNG riêng của thiết bị. */
  rand(): number;
  setObs(slot: ObsSlot | undefined, v: number | boolean | string): void;
  getObs(equipmentId: string, key: string): number | boolean | string | undefined;
  log(level: 'info' | 'warn', msg: string, data?: Record<string, unknown>): void;
}

/** Tài liệu mô hình cho docgen (OQ-260, P2.2): trạng thái/chuyển đổi/ghi chú. */
export interface ModelDocs {
  states?: Array<{ state: string; description: string }>;
  transitions?: string[];
  notes?: string[];
}

/** Model thiết bị. `init`/`step` khai báo dạng method để variance hai chiều
 *  (một model P/S cụ thể gán được cho EquipmentModel<unknown, unknown>). */
export interface EquipmentModel<P = unknown, S = unknown> {
  type: string;
  version: string;
  description: string;
  roles: RoleDef[];
  paramsSchema: ZodType<P>;
  defaultParams: P;
  observables: ObsDef[];
  faults: FaultDef[];
  presets?: Record<string, FaultPreset>;
  hasSource?: boolean;
  /** Tài liệu cho docgen — additive, không breaking (OQ-260). */
  docs?: ModelDocs;
  init(params: P, rng: () => number): S;
  /**
   * Một bước mô phỏng. `slots` là bảng slot của thiết bị (đóng băng, dựng
   * ở init) — model destructure slot cần dùng thành local số ở đầu step
   * rồi gọi ctx bằng slot, không tra tên role trong vòng nóng (A21).
   */
  step(ctx: StepCtx<P, S>, slots: ModelSlots): void;
}

/** Registry model: map type → model, fail-fast khi đăng ký sai. */
export class ModelRegistry {
  #models = new Map<string, EquipmentModel>();

  register<P, S>(model: EquipmentModel<P, S>): void {
    if (model.type === '') {
      throw new Error('ModelRegistry: type của model không được rỗng.');
    }
    if (model.roles.length === 0) {
      throw new Error(`ModelRegistry: model ${model.type} phải khai báo ít nhất một role.`);
    }
    if (this.#models.has(model.type)) {
      throw new Error(`ModelRegistry: model ${model.type} đã đăng ký.`);
    }
    this.#models.set(model.type, model);
  }

  get(type: string): EquipmentModel | undefined {
    return this.#models.get(type);
  }

  has(type: string): boolean {
    return this.#models.has(type);
  }

  list(): string[] {
    return [...this.#models.keys()].sort();
  }
}

/** Registry mặc định của tiến trình — model thật (P2.2+) đăng ký vào đây. */
export const defaultRegistry = new ModelRegistry();

export function createModelRegistry(): ModelRegistry {
  return new ModelRegistry();
}

/**
 * Tạo model mới từ model gốc (spread base + patch; roles thay nếu cho).
 * paramsSchema được kế thừa từ base, trừ khi patch cho schema mới
 * (conveyor_simple mở rộng params của motor_dol — OQ-292, tier B:
 * deriveModel ở P2.1/P2.2 không hỗ trợ patch schema, zod strip unknown
 * key nên 4 param thêm sẽ mất nếu không có patch này).
 */
export function deriveModel<P extends object, S>(
  base: EquipmentModel<P, S>,
  patch: {
    type: string;
    version?: string;
    description?: string;
    roles?: RoleDef[];
    /** Schema params mới (mở rộng schema của base). */
    paramsSchema?: ZodType<P>;
    defaultParams?: Partial<P>;
    observables?: ObsDef[];
    faults?: FaultDef[];
    presets?: Record<string, FaultPreset>;
    hasSource?: boolean;
    docs?: ModelDocs;
    init?: EquipmentModel<P, S>['init'];
    step?: EquipmentModel<P, S>['step'];
  },
): EquipmentModel<P, S> {
  return {
    ...base,
    type: patch.type,
    ...(patch.version !== undefined ? { version: patch.version } : {}),
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    ...(patch.roles !== undefined ? { roles: patch.roles } : {}),
    ...(patch.paramsSchema !== undefined ? { paramsSchema: patch.paramsSchema } : {}),
    ...(patch.defaultParams !== undefined
      ? { defaultParams: { ...base.defaultParams, ...patch.defaultParams } }
      : {}),
    ...(patch.observables !== undefined ? { observables: patch.observables } : {}),
    ...(patch.faults !== undefined ? { faults: patch.faults } : {}),
    ...(patch.presets !== undefined ? { presets: patch.presets } : {}),
    ...(patch.hasSource !== undefined ? { hasSource: patch.hasSource } : {}),
    ...(patch.docs !== undefined ? { docs: patch.docs } : {}),
    ...(patch.init !== undefined ? { init: patch.init } : {}),
    ...(patch.step !== undefined ? { step: patch.step } : {}),
  };
}
