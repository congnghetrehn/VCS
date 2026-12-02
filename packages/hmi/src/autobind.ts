// Autobind: gán input symbol từ role của thiết bị (M4 §11.5).
// - Chỉ bind input nào có role tương ứng trong equipment; input không có
//   role thì để mặc định của symbol (không lỗi).
// - motor.fault: ưu tiên `not $EQ.overloadOk` (role thật trong fixtures),
//   rồi `$EQ.faultTag` (binding M3), rồi `not $EQ.vfdFaultOk`.
// - level của silo/tank thường là observable, không phải tag role → KHÔNG
//   autobind (để trống, designer bind tay) — tier B, OQ-417.
// - `$EQ` trong spec là chỗ đứng cho id thiết bị: expr sinh ra mang id cụ
//   thể (vd `$CR01.runFb`), vì ngôn ngữ expr luôn nêu rõ thiết bị (§11.3).

import type { HmiScreen, HmiWidget } from './schemas.js';

export type EquipmentRoles = Readonly<Record<string, string>>;

function roleExpr(equipId: string, roles: EquipmentRoles, role: string): string | undefined {
  return Object.hasOwn(roles, role) ? `$${equipId}.${role}` : undefined;
}

/** Chuỗi fallback cho input fault của thiết bị quay (§11.5). */
function faultExpr(equipId: string, roles: EquipmentRoles): string | undefined {
  return (
    roleExpr(equipId, roles, 'overloadOk') !== undefined
      ? `not $${equipId}.overloadOk`
      : roleExpr(equipId, roles, 'faultTag') !== undefined
        ? `$${equipId}.faultTag`
        : roleExpr(equipId, roles, 'vfdFaultOk') !== undefined
          ? `not $${equipId}.vfdFaultOk`
          : undefined
  );
}

function bind(entries: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

type AutobindFn = (equipId: string, roles: EquipmentRoles) => Record<string, string>;

const AUTOBIND_TABLE: Readonly<Record<string, AutobindFn>> = {
  motor: (id, roles) =>
    bind({ run: roleExpr(id, roles, 'runFb'), fault: faultExpr(id, roles), ready: roleExpr(id, roles, 'ready') }),
  motor_vfd: (id, roles) =>
    bind({
      run: roleExpr(id, roles, 'runFb'),
      fault: faultExpr(id, roles),
      speed: roleExpr(id, roles, 'speedFb'),
      ready: roleExpr(id, roles, 'ready'),
    }),
  valve_onoff: (id, roles) =>
    bind({ open: roleExpr(id, roles, 'openLs'), closed: roleExpr(id, roles, 'closedLs') }),
  valve_ctrl: (id, roles) => bind({ pos: roleExpr(id, roles, 'posFb') }),
  conveyor: (id, roles) =>
    bind({ run: roleExpr(id, roles, 'runFb'), fault: faultExpr(id, roles), zeroSpeed: roleExpr(id, roles, 'zeroSpeed') }),
  silo: (id, roles) => bind({ high: roleExpr(id, roles, 'highLs'), low: roleExpr(id, roles, 'lowLs') }),
  fan: (id, roles) =>
    bind({ run: roleExpr(id, roles, 'runFb'), fault: faultExpr(id, roles), speed: roleExpr(id, roles, 'speedFb') }),
  pump: (id, roles) => bind({ run: roleExpr(id, roles, 'runFb'), fault: faultExpr(id, roles) }),
  tank: (id, roles) => bind({ high: roleExpr(id, roles, 'highLs'), low: roleExpr(id, roles, 'lowLs') }),
  instrument: (id, roles) =>
    bind({ value: roleExpr(id, roles, 'raw'), alarm: roleExpr(id, roles, 'alarm') }),
  switch: (id, roles) =>
    bind({ active: roleExpr(id, roles, 'di') ?? roleExpr(id, roles, 'active') }),
};

/**
 * Sinh input cho widget symbol từ role của thiết bị. Symbol không có trong
 * bảng → {} (không lỗi; designer bind tay).
 */
export function autobindInputs(symbolId: string, equipId: string, roles: EquipmentRoles): Record<string, string> {
  const fn = AUTOBIND_TABLE[symbolId];
  return fn === undefined ? {} : fn(equipId, roles);
}

/**
 * Input hiệu dụng của một widget symbol: autobind + input tường minh của
 * widget (tường minh thắng). Widget không gắn equipment → chỉ input tường minh.
 */
export function resolveWidgetInputs(
  symbolId: string,
  equipId: string | undefined,
  roles: EquipmentRoles | undefined,
  explicit: Readonly<Record<string, string>>,
): Record<string, string> {
  const auto = equipId === undefined || roles === undefined ? {} : autobindInputs(symbolId, equipId, roles);
  return { ...auto, ...explicit };
}

/**
 * Gộp autobind vào mọi widget symbol của màn hình (widget có `equipment`
 * và equipment tồn tại trong map). Trả màn hình mới (không sửa màn hình gốc);
 * widget có equipment lạ được giữ nguyên (validate báo HMI-E004 riêng).
 */
export function resolveScreenInputs(
  screen: HmiScreen,
  equipment: Readonly<Record<string, EquipmentRoles>>,
): HmiScreen {
  const resolveWidget = (widget: HmiWidget): HmiWidget => {
    if (widget.type === 'group') {
      return { ...widget, children: widget.children.map(resolveWidget) };
    }
    if (widget.type === 'symbol' && widget.equipment !== undefined) {
      const roles = equipment[widget.equipment];
      if (roles !== undefined) {
        return { ...widget, inputs: resolveWidgetInputs(widget.symbol, widget.equipment, roles, widget.inputs) };
      }
    }
    return widget;
  };
  return { ...screen, widgets: screen.widgets.map(resolveWidget) };
}
