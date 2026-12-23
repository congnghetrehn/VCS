// Resolver cho ngôn ngữ biểu thức M3 (docs/specs/M3-test-automation-spec.md/§5.2).
// Resolver được tiêm vào lúc compile: nó ánh xạ tên tag / $EQ.role / @EQ.obs
// thành thông tin kiểu + định tuyến. Compile không biết gì về TagDB hay
// controller — đó là việc của TestHost (P3.3).
//
// Định tuyến B1 (docs/AMENDMENTS.md/E1, docs/open-questions.md/OQ-406):
// - 'fast'  = area I/Q — đọc từ TagDB (nhanh, có sẵn trong process image).
// - 'slow'  = area M/DB — đọc qua ControllerIntrospection, MỘT lần/bước cho
//   mỗi tag được tham chiếu, cache theo bước (TestHost, P3.3).
// - 'plant' = @EQ.obs — observable của plant (đơn vị kỹ thuật, tức thời).

import { levenshtein, type MemArea, type Scaling } from '@vcs/schemas';
import type { ExprType } from './ast.js';

export type RefRoute = 'fast' | 'slow' | 'plant' | 'alarm';

/** Trường `@ALM:<id>.<field>` đọc được trong biểu thức (P6.4.2). */
export const ALARM_EXPR_FIELDS: Readonly<Record<string, ExprType>> = {
  state: 'string',
  active: 'bool',
  unack: 'bool',
  condition: 'bool',
  suppressed: 'bool',
  shelved: 'bool',
};

/** Thông tin kiểu + định tuyến của một tag đã resolve. */
export interface ResolvedTagInfo {
  type: ExprType;
  area: MemArea;
  scaling?: Scaling;
}

/** Thông tin kiểu của một observable plant đã resolve. */
export interface ResolvedObsInfo {
  type: ExprType;
}

export interface ExprResolver {
  /** Tag theo tên (phân biệt hoa/thường). */
  resolveTag(name: string): ResolvedTagInfo | undefined;
  /**
   * Tag đang gán cho role của thiết bị. Trả undefined khi role chưa gán
   * (→ TS-E002) hoặc thiết bị không tồn tại (→ TS-E001, kiểm tra bằng
   * hasEquipment trước).
   */
  resolveRole(equip: string, role: string): ResolvedTagInfo | undefined;
  /**
   * Tên tag đang gán cho role (để host đọc giá trị lúc chạy — ref
   * `$EQ.role` chỉ mang tên hiển thị, không tra được trong TagDB).
   * Trả undefined khi role chưa gán hoặc thiết bị không tồn tại.
   */
  resolveRoleTag(equip: string, role: string): string | undefined;
  /** Observable của plant. Trả undefined khi thiết bị/observable không tồn tại. */
  resolveObs(equip: string, obs: string): ResolvedObsInfo | undefined;
  /**
   * Alarm `@ALM:<id>.<field>` (P6.4.2). Tùy chọn để host cũ không
   * đổi: vắng mặt = biểu thức @ALM lỗi biên dịch rõ ràng. Trả
   * undefined khi id/trường không tồn tại.
   */
  resolveAlarm?(id: string, field: string): ResolvedObsInfo | undefined;
  alarmNames?(): string[];
  hasEquipment(equip: string): boolean;
  tagNames(): string[];
  equipmentNames(): string[];
  roleNames(equip: string): string[];
  obsNames(equip: string): string[];
}

/** Định tuyến của một tag theo area (B1): I/Q nhanh, M/DB chậm. */
export function routeOfArea(area: MemArea): RefRoute {
  return area === 'I' || area === 'Q' ? 'fast' : 'slow';
}

/**
 * Gợi ý gần nhất theo Levenshtein ≤ 3 (spec §5.2). Trả undefined khi không
 * có ứng viên đủ gần. Khi nhiều ứng viên cùng khoảng cách, lấy tên đầu tiên
 * theo thứ tự đã cho (tất định).
 */
export function suggestClosest(name: string, candidates: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDist = 4; // chỉ nhận khoảng cách ≤ 3 (spec §5.2)
  for (const c of candidates) {
    const d = levenshtein(name, c);
    if (d < bestDist || (d === bestDist && best !== undefined && c < best)) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

export interface MapResolverData {
  /** name → thông tin tag. */
  tags: Readonly<Record<string, ResolvedTagInfo>>;
  /** "EQ.role" → tên tag được gán. */
  roles: Readonly<Record<string, string>>;
  /** "EQ.obs" → kiểu observable. */
  obs: Readonly<Record<string, ExprType>>;
  /** Id alarm khai trong alarms.yaml cho `@ALM:<id>.<field>` (P6.4.2). */
  alarms?: readonly string[];
}

/**
 * Resolver từ dữ liệu thuần (dùng trong test và khi caller đã có sẵn
 * TagCatalog + equipment.yaml trong bộ nhớ). Không I/O.
 */
export function createMapResolver(data: MapResolverData): ExprResolver {
  const equipment = new Set<string>();
  for (const key of Object.keys(data.roles)) {
    const dot = key.indexOf('.');
    if (dot > 0) equipment.add(key.slice(0, dot));
  }
  for (const key of Object.keys(data.obs)) {
    const dot = key.indexOf('.');
    if (dot > 0) equipment.add(key.slice(0, dot));
  }
  return {
    resolveTag: (name) => data.tags[name],
    resolveRole: (equip, role) => {
      const tagName = data.roles[`${equip}.${role}`];
      if (tagName === undefined) return undefined;
      return data.tags[tagName];
    },
    resolveRoleTag: (equip, role) => data.roles[`${equip}.${role}`],
    resolveObs: (equip, obs) => {
      const type = data.obs[`${equip}.${obs}`];
      return type === undefined ? undefined : { type };
    },
    hasEquipment: (equip) => equipment.has(equip),
    tagNames: () => Object.keys(data.tags),
    equipmentNames: () => [...equipment].sort(),
    roleNames: (equip) => {
      const prefix = `${equip}.`;
      return Object.keys(data.roles)
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length))
        .sort();
    },
    obsNames: (equip) => {
      const prefix = `${equip}.`;
      return Object.keys(data.obs)
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length))
        .sort();
    },
    ...(data.alarms !== undefined
      ? {
          resolveAlarm: (id: string, field: string) => {
            if (!data.alarms?.includes(id)) return undefined;
            const type = ALARM_EXPR_FIELDS[field];
            return type === undefined ? undefined : { type };
          },
          alarmNames: () => [...(data.alarms ?? [])].sort(),
        }
      : {}),
  };
}
