// Behavior twin read-only tất định — @vcs/twin (P6.6.2 Q3).
// Tính thuần từ sim time + giá trị tag/alarm: không Date.now/
// Math.random, cùng input + simTime -> cùng transform/màu. Đầu vào
// hỏng (thiếu/NaN/Infinity/sai loại/tốc độ vượt trần) cô lập từng
// behavior bằng TWN-W004, không áp transform NaN, scene vẫn chạy.
// Không hàm ghi tag/journal/lệnh ở đây — chỉ số hiển thị.

import {
  TWIN_ALARM_BLINK_DEFAULT_COLOR,
  twinDiag,
  type Diagnostic,
  type TagValue,
  type TwinBehaviorDef,
} from '@vcs/schemas';

export type TwinBehaviorAxis = 'x' | 'y' | 'z';

/** Property behavior chiếm trên node — xung đột cùng property bị từ chối. */
export function twinBehaviorProperty(behavior: TwinBehaviorDef): string {
  switch (behavior.kind) {
    case 'rotate':
    case 'valve':
      return `rotation:${behavior.axis}`;
    case 'tankLevel':
      return 'scaleY';
    case 'alarmBlink':
      return 'color';
  }
}

export interface TwinBehaviorNodeTransform {
  /** Góc behavior theo trục (độ, cộng vào góc gốc node khi render). */
  rotationDeg?: Partial<Record<TwinBehaviorAxis, number>>;
  /** Hệ số nhân scale Y gốc của node. */
  scaleY?: number;
  /** Màu blink khi pha bật; vắng = màu trạng thái thường. */
  blinkColor?: string;
  blinkOn?: boolean;
}

export interface TwinBehaviorResult {
  behaviorId: string;
  node: string;
  kind: TwinBehaviorDef['kind'];
  /** Góc (rotate/valve) hoặc scaleY (tankLevel) đã tính; blink vắng. */
  value?: number;
  blinkOn?: boolean;
  /** Lý do cô lập khi đầu vào runtime hỏng (kèm TWN-W004). */
  problem?: string;
}

export interface TwinBehaviorEvaluation {
  transforms: Map<string, TwinBehaviorNodeTransform>;
  results: TwinBehaviorResult[];
  diagnostics: Diagnostic[];
}

export interface TwinBehaviorInput {
  simTimeMs: number;
  tagValues: ReadonlyMap<string, TagValue>;
  /** Alarm id đang active (unack/ack) từ snapshot hiện có. */
  alarmActive: ReadonlySet<string>;
}

export const MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC = 3600;

/** Chuẩn hóa góc về [-180, 180): 450 -> 90, 180 -> -180, -270 -> 90. */
export function normalizeTwinAngleDeg(angleDeg: number): number {
  const wrapped = ((angleDeg + 180) % 360 + 360) % 360 - 180;
  // -0 -> 0 để so sánh/hiển thị tất định.
  return wrapped === 0 ? 0 : wrapped;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function evaluateTwinBehaviors(
  behaviors: readonly TwinBehaviorDef[],
  input: TwinBehaviorInput,
  file?: string,
): TwinBehaviorEvaluation {
  const transforms = new Map<string, TwinBehaviorNodeTransform>();
  const results: TwinBehaviorResult[] = [];
  const diagnostics: Diagnostic[] = [];
  const simTimeMs = input.simTimeMs;
  if (!Number.isFinite(simTimeMs) || simTimeMs < 0) {
    if (behaviors.length > 0) {
      diagnostics.push(
        twinDiag(
          'TWN-W004',
          `behavior twin không áp dụng: simTimeMs ${String(simTimeMs)} không hữu hạn/âm — transform giữ nguyên gốc, scene vẫn chạy`,
          file,
        ),
      );
    }
    for (const behavior of behaviors) {
      results.push({
        behaviorId: behavior.id,
        node: behavior.node,
        kind: behavior.kind,
        problem: 'simTime không hợp lệ',
      });
    }
    return { transforms, results, diagnostics };
  }

  const isolate = (behavior: TwinBehaviorDef, problem: string): void => {
    diagnostics.push(
      twinDiag(
        'TWN-W004',
        `behavior '${behavior.id}' trên node '${behavior.node}' bị cô lập: ${problem} — không áp transform/màu của behavior này, scene vẫn chạy`,
        file,
      ),
    );
    results.push({
      behaviorId: behavior.id,
      node: behavior.node,
      kind: behavior.kind,
      problem,
    });
  };
  const target = (node: string): TwinBehaviorNodeTransform => {
    let entry = transforms.get(node);
    if (entry === undefined) {
      entry = {};
      transforms.set(node, entry);
    }
    return entry;
  };
  const numericTag = (
    behavior: TwinBehaviorDef,
    tag: string,
  ): number | undefined => {
    const value = input.tagValues.get(tag);
    if (value === undefined) {
      isolate(behavior, `tag '${tag}' chưa có giá trị`);
      return undefined;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      isolate(
        behavior,
        `tag '${tag}' giá trị ${typeof value === 'number' ? String(value) : typeof value} không phải số hữu hạn`,
      );
      return undefined;
    }
    return value;
  };

  for (const behavior of behaviors) {
    switch (behavior.kind) {
      case 'rotate': {
        let speed = behavior.speedDegPerSec;
        if (behavior.tag !== undefined) {
          speed = numericTag(behavior, behavior.tag);
          if (speed === undefined) continue;
        }
        if (speed === undefined || !Number.isFinite(speed)) {
          isolate(behavior, 'thiếu tốc độ quay hợp lệ (speedDegPerSec/tag)');
          continue;
        }
        if (Math.abs(speed) > MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC) {
          isolate(
            behavior,
            `tốc độ ${String(speed)} °/s vượt trần ±${String(MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC)} °/s`,
          );
          continue;
        }
        const rawAngle = (behavior.phaseDeg ?? 0) + (speed * simTimeMs) / 1000;
        if (!Number.isFinite(rawAngle)) {
          isolate(behavior, 'góc quay tính ra không hữu hạn (simTime/tốc độ quá lớn)');
          continue;
        }
        const angle = normalizeTwinAngleDeg(rawAngle);
        const entry = target(behavior.node);
        entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
        results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, value: angle });
        break;
      }
      case 'valve':
      case 'tankLevel': {
        const value = numericTag(behavior, behavior.tag);
        if (value === undefined) continue;
        if (!(behavior.inputMax > behavior.inputMin)) {
          isolate(behavior, 'khoảng input không hợp lệ (inputMin phải < inputMax)');
          continue;
        }
        const fraction = clamp01(
          (value - behavior.inputMin) / (behavior.inputMax - behavior.inputMin),
        );
        if (behavior.kind === 'valve') {
          const angle = behavior.minDeg + fraction * (behavior.maxDeg - behavior.minDeg);
          if (!Number.isFinite(angle)) {
            isolate(behavior, 'góc van tính ra không hữu hạn');
            continue;
          }
          const entry = target(behavior.node);
          entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
          results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, value: angle });
        } else {
          const scaleY = behavior.minScaleY + fraction * (behavior.maxScaleY - behavior.minScaleY);
          if (!Number.isFinite(scaleY) || scaleY <= 0) {
            isolate(behavior, 'scaleY mức tank tính ra không hợp lệ');
            continue;
          }
          target(behavior.node).scaleY = scaleY;
          results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, value: scaleY });
        }
        break;
      }
      case 'alarmBlink': {
        let active: boolean;
        if (behavior.alarmId !== undefined) {
          active = input.alarmActive.has(behavior.alarmId);
        } else if (behavior.tag !== undefined) {
          const value = input.tagValues.get(behavior.tag);
          if (value === undefined) {
            isolate(behavior, `tag '${behavior.tag}' chưa có giá trị`);
            continue;
          }
          if (typeof value !== 'boolean') {
            isolate(behavior, `tag '${behavior.tag}' kiểu ${typeof value}, alarmBlink cần Bool`);
            continue;
          }
          active = value;
        } else {
          isolate(behavior, 'thiếu alarmId/tag nguồn nhấp nháy');
          continue;
        }
        const duty = (behavior.dutyPercent ?? 50) / 100;
        const phase = (simTimeMs % behavior.periodMs) / behavior.periodMs;
        const blinkOn = active && phase < duty;
        const entry = target(behavior.node);
        entry.blinkOn = blinkOn;
        if (blinkOn) entry.blinkColor = behavior.color ?? TWIN_ALARM_BLINK_DEFAULT_COLOR;
        else delete entry.blinkColor;
        results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, blinkOn });
        break;
      }
    }
  }
  return { transforms, results, diagnostics };
}
