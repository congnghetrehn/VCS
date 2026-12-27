// Behavior twin read-only tất định — @vcs/twin (P6.6.2 Q3 +
// P6.6.3 Q2 translate/visibility/label/hotspot + rotate tích phân).
// Tính thuần từ sim time + giá trị tag/alarm + lịch sử mẫu tốc độ
// rotate: không Date.now/Math.random, cùng input + simTime + lịch sử
// -> cùng transform/màu/nhãn. Đầu vào hỏng (thiếu/NaN/Infinity/sai
// loại/vượt trần) cô lập từng behavior bằng TWN-W004, không áp
// transform NaN, scene vẫn chạy. Rotate theo tag tích phân từng đoạn
// tốc độ không đổi từ lịch sử (docs/plans/P6.6.3.md mục 3.2): trước
// mẫu đầu tốc độ 0 + TWN-W005, giữa mẫu giữ tốc độ mẫu cuối, đoạn
// hỏng tốc độ 0 + TWN-W004, đoạn hiện tại hỏng thì cô lập. Không hàm
// ghi tag/journal/lệnh ở đây — chỉ số/text hiển thị.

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
    case 'translate':
      return `position:${behavior.axis}`;
    case 'tankLevel':
      return 'scaleY';
    case 'alarmBlink':
      return 'color';
    case 'visibility':
      return 'visibility';
    case 'label':
      return 'label';
    case 'hotspot':
      return 'hotspot';
  }
}

export interface TwinBehaviorNodeTransform {
  /** Góc behavior theo trục (độ, cộng vào góc gốc node khi render). */
  rotationDeg?: Partial<Record<TwinBehaviorAxis, number>>;
  /** Offset mét theo trục cộng vào vị trí gốc node (translate). */
  positionOffsetM?: Partial<Record<TwinBehaviorAxis, number>>;
  /** Hệ số nhân scale Y gốc của node. */
  scaleY?: number;
  /** Màu blink khi pha bật; vắng = màu trạng thái thường. */
  blinkColor?: string;
  blinkOn?: boolean;
  /** Visibility behavior: false = ẩn node (thắng isolate). */
  visible?: boolean;
  /** Nhãn label text thuần đã thay {value} (escape ở hiển thị). */
  labelText?: string;
  /** Hotspot đang active: text thuần + màu điểm nóng. */
  hotspotText?: string;
  hotspotColor?: string;
}

export interface TwinBehaviorResult {
  behaviorId: string;
  node: string;
  kind: TwinBehaviorDef['kind'];
  /** Góc (rotate/valve), scaleY (tankLevel) hoặc offset m (translate). */
  value?: number;
  /** Rotate: tổng góc tích lũy chưa modulo (kiểm nhiều vòng). */
  accumulatedDeg?: number;
  blinkOn?: boolean;
  visible?: boolean;
  /** Label/hotspot text thuần khi hiện. */
  text?: string;
  /** Ghi chú không cô lập (vd TWN-W005 thiếu lịch sử rotate). */
  note?: string;
  /** Lý do cô lập khi đầu vào runtime hỏng (kèm TWN-W004). */
  problem?: string;
}

export interface TwinBehaviorEvaluation {
  transforms: Map<string, TwinBehaviorNodeTransform>;
  results: TwinBehaviorResult[];
  diagnostics: Diagnostic[];
}

/** Một mẫu tốc độ rotate trong lịch sử journal/quan sát. */
export interface TwinRotateSpeedSample {
  simTimeMs: number;
  /** °/s; null = đoạn tag hỏng/thiếu/sai loại tại thời điểm này. */
  speedDegPerSec: number | null;
}

export interface TwinBehaviorInput {
  simTimeMs: number;
  /**
   * Giá trị tag KỸ THUẬT (eng) theo unit khai trong behavior/node
   * (vd AF01_SPEED_FB 34,46 %), không phải raw TagDB (9527): host
   * cấp dữ liệu phải raw→eng theo scaling của tag trước khi gọi
   * (web: twinEngTagValues). Cấp raw làm label sai đơn vị và rotate
   * vượt trần 3600°/s cô lập TWN-W004 (hotfix 2026-12-27).
   */
  tagValues: ReadonlyMap<string, TagValue>;
  /** Alarm id đang active (unack/ack) từ snapshot hiện có. */
  alarmActive: ReadonlySet<string>;
  /**
   * Lịch sử mẫu tốc độ theo behavior id cho rotate theo tag (journal
   * server hoặc quan sát web). Vắng/rỗng = fallback tường minh góc =
   * phase + TWN-W005, không còn speed_hiện_tại × simTime gây nhảy góc.
   */
  rotateHistory?: ReadonlyMap<string, readonly TwinRotateSpeedSample[]>;
  /** Ngôn ngữ text hotspot localized (mặc định vi). */
  lang?: 'vi' | 'en';
}

export const MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC = 3600;
/** Trần tổng góc tích lũy rotate: vượt là W004, không mất chính xác lặng. */
export const MAX_TWIN_ROTATE_ACCUMULATED_DEG = 1e12;
export const MAX_TWIN_ROTATE_HISTORY_SAMPLES = 100_000;

/** Chuẩn hóa góc về [-180, 180): 450 -> 90, 180 -> -180, -270 -> 90. */
export function normalizeTwinAngleDeg(angleDeg: number): number {
  const wrapped = ((angleDeg + 180) % 360 + 360) % 360 - 180;
  // -0 -> 0 để so sánh/hiển thị tất định.
  return wrapped === 0 ? 0 : wrapped;
}

export interface TwinRotateIntegration {
  angleDeg: number;
  accumulatedDeg: number;
  /** Mẫu đầu tiên sau simTime 0 (khoảng trước tính tốc độ 0). */
  gapBeforeFirst: boolean;
  /** Số đoạn tốc độ hỏng đã tính 0 trong khoảng tích phân. */
  invalidSegments: number;
  /** Mẫu thời điểm hỏng bị bỏ (âm/không hữu hạn). */
  invalidSamples: number;
  /** Đoạn hiện tại tại simTime là đoạn hỏng. */
  currentInvalid: boolean;
  /** Lỗi chặn tích phân (trần mẫu/tổng góc) — caller cô lập W004. */
  problem?: string;
}

function validSpeed(speed: number | null): speed is number {
  return (
    speed !== null &&
    Number.isFinite(speed) &&
    Math.abs(speed) <= MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC
  );
}

/**
 * Tích phân rotate từng đoạn tốc độ không đổi tới simTimeMs.
 * Tính tay (plan mục 3.2): mẫu (0,90°/s),(2000,−45°/s), phase 10:
 * T=2000 → accumulated 190 → góc −170; T=4000 → 100; scrub T=1000 →
 * 100 (cùng lịch sử, replay trùng). Mẫu trùng thời điểm: mẫu sau
 * thắng; ngoài thứ tự: sắp theo thời điểm tất định.
 */
export function integrateTwinRotate(
  samples: readonly TwinRotateSpeedSample[],
  simTimeMs: number,
  phaseDeg: number,
): TwinRotateIntegration {
  const base: TwinRotateIntegration = {
    angleDeg: normalizeTwinAngleDeg(phaseDeg),
    accumulatedDeg: phaseDeg,
    gapBeforeFirst: false,
    invalidSegments: 0,
    invalidSamples: 0,
    currentInvalid: false,
  };
  if (!Number.isFinite(simTimeMs) || simTimeMs < 0 || !Number.isFinite(phaseDeg)) {
    return { ...base, problem: 'simTime/phase rotate không hữu hạn' };
  }
  if (samples.length > MAX_TWIN_ROTATE_HISTORY_SAMPLES) {
    return {
      ...base,
      problem: `lịch sử rotate ${String(samples.length)} mẫu vượt trần ${String(MAX_TWIN_ROTATE_HISTORY_SAMPLES)} mẫu`,
    };
  }
  let invalidSamples = 0;
  const usable: TwinRotateSpeedSample[] = [];
  for (const sample of samples) {
    if (!Number.isFinite(sample.simTimeMs) || sample.simTimeMs < 0) {
      invalidSamples += 1;
      continue;
    }
    usable.push(sample);
  }
  usable.sort((a, b) => a.simTimeMs - b.simTimeMs);
  const deduped: TwinRotateSpeedSample[] = [];
  for (const sample of usable) {
    const last = deduped[deduped.length - 1];
    if (last !== undefined && last.simTimeMs === sample.simTimeMs) {
      deduped[deduped.length - 1] = sample;
    } else {
      deduped.push(sample);
    }
  }
  const relevant = deduped.filter((s) => s.simTimeMs <= simTimeMs);
  if (relevant.length === 0) {
    return { ...base, gapBeforeFirst: true, invalidSamples };
  }
  let accumulated = phaseDeg;
  let invalidSegments = 0;
  for (let i = 0; i < relevant.length; i += 1) {
    const sample = relevant[i] as TwinRotateSpeedSample;
    const next = relevant[i + 1];
    const end = Math.min(next?.simTimeMs ?? simTimeMs, simTimeMs);
    const durationMs = end - sample.simTimeMs;
    if (durationMs <= 0) continue;
    if (!validSpeed(sample.speedDegPerSec)) {
      invalidSegments += 1;
      continue;
    }
    accumulated += (sample.speedDegPerSec * durationMs) / 1000;
    if (
      !Number.isFinite(accumulated) ||
      Math.abs(accumulated) > MAX_TWIN_ROTATE_ACCUMULATED_DEG
    ) {
      return {
        ...base,
        gapBeforeFirst: (relevant[0]?.simTimeMs ?? 0) > 0,
        invalidSegments,
        invalidSamples,
        problem: `tổng góc tích lũy vượt trần ±${String(MAX_TWIN_ROTATE_ACCUMULATED_DEG)} độ — không modulo mất chính xác lặng`,
      };
    }
  }
  const lastSample = relevant[relevant.length - 1] as TwinRotateSpeedSample;
  return {
    angleDeg: normalizeTwinAngleDeg(accumulated),
    accumulatedDeg: accumulated === 0 ? 0 : accumulated,
    gapBeforeFirst: (relevant[0]?.simTimeMs ?? 0) > 0,
    invalidSegments,
    invalidSamples,
    currentInvalid: !validSpeed(lastSample.speedDegPerSec),
  };
}

/** Behavior rotate (một thành viên union) cho helper tốc độ hiệu dụng. */
export type TwinRotateBehaviorDef = Extract<TwinBehaviorDef, { kind: 'rotate' }>;

/**
 * Tốc độ hiệu dụng °/s của rotate tại một thời điểm (P6.6.4 Q1):
 * hằng số hoặc tag × scaleDegPerSecPerUnit (mặc định 1), cổng bởi
 * enableTag Bool (tắt = 0, không đọc tag tốc độ). Trần ±3600 áp SAU
 * scale. Đầu vào hỏng (enableTag thiếu/sai kiểu, tag tốc độ thiếu/
 * không hữu hạn, scale 0/vượt trần/không có tag, tốc độ hiệu dụng
 * vượt trần) -> problem để caller cô lập TWN-W004 / ghi mẫu lịch sử
 * null — không quay đoán. Lịch sử mẫu ghi tốc độ hiệu dụng này.
 */
export function twinRotateEffectiveSpeed(
  behavior: TwinRotateBehaviorDef,
  tagValues: ReadonlyMap<string, TagValue>,
): { speedDegPerSec?: number; problem?: string } {
  const scale = behavior.scaleDegPerSecPerUnit;
  if (scale !== undefined) {
    if (behavior.tag === undefined) {
      return { problem: 'scaleDegPerSecPerUnit chỉ dùng với tag tốc độ' };
    }
    if (!Number.isFinite(scale) || scale === 0 || Math.abs(scale) > MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC) {
      return {
        problem: `scaleDegPerSecPerUnit ${String(scale)} phải khác 0 và |scale| ≤ ${String(MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC)}`,
      };
    }
  }
  if (behavior.enableTag !== undefined) {
    const enabled = tagValues.get(behavior.enableTag);
    if (enabled === undefined) {
      return { problem: `enableTag '${behavior.enableTag}' chưa có giá trị` };
    }
    if (typeof enabled !== 'boolean') {
      return {
        problem: `enableTag '${behavior.enableTag}' kiểu ${typeof enabled}, rotate cần Bool`,
      };
    }
    if (!enabled) return { speedDegPerSec: 0 };
  }
  if (behavior.tag !== undefined) {
    const value = tagValues.get(behavior.tag);
    if (value === undefined) {
      return { problem: `tag '${behavior.tag}' chưa có giá trị` };
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return {
        problem: `tag '${behavior.tag}' giá trị ${typeof value === 'number' ? String(value) : typeof value} không phải số hữu hạn`,
      };
    }
    const effective = value * (scale ?? 1);
    if (!validSpeed(effective)) {
      return {
        problem: `tốc độ hiệu dụng ${String(effective)} °/s (tag ${String(value)} × scale ${String(scale ?? 1)}) vượt trần ±${String(MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC)} °/s`,
      };
    }
    return { speedDegPerSec: effective === 0 ? 0 : effective };
  }
  const speed = behavior.speedDegPerSec;
  if (speed === undefined || !validSpeed(speed)) {
    return { problem: 'thiếu tốc độ quay hằng hợp lệ (speedDegPerSec)' };
  }
  return { speedDegPerSec: speed };
}

/**
 * Định dạng giá trị tag cho label tất định: Bool TRUE/FALSE, số
 * nguyên nguyên văn, thập phân tối đa 3 chữ số bỏ 0 thừa, chuỗi cắt
 * 200 ký tự + ký tự điều khiển thành khoảng trắng. NaN/Infinity ->
 * undefined (caller cô lập W004, không nhãn giả). Text thuần: markup
 * trong chuỗi giữ nguyên văn, escape là việc của hiển thị.
 */
export function formatTwinLabelValue(value: TagValue): string | undefined {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    if (Number.isInteger(value)) return String(value);
    return value
      .toFixed(3)
      .replace(/0+$/, '')
      .replace(/\.$/, '');
  }
  let out = '';
  const sliced = value.slice(0, 200);
  for (let i = 0; i < sliced.length; i += 1) {
    const code = sliced.charCodeAt(i);
    out += code < 0x20 || code === 0x7f ? ' ' : sliced.charAt(i);
  }
  return out;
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
        `behavior '${behavior.id}' trên node '${behavior.node}' bị cô lập: ${problem} — không áp transform/màu/nhãn của behavior này, scene vẫn chạy`,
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
  /** Nguồn Bool alarm/tag cho alarmBlink/visibility/hotspot. */
  const boolSource = (
    behavior: TwinBehaviorDef & { alarmId?: string | undefined; tag?: string | undefined },
  ): boolean | undefined => {
    if (behavior.alarmId !== undefined) {
      return input.alarmActive.has(behavior.alarmId);
    }
    if (behavior.tag !== undefined) {
      const value = input.tagValues.get(behavior.tag);
      if (value === undefined) {
        isolate(behavior, `tag '${behavior.tag}' chưa có giá trị`);
        return undefined;
      }
      if (typeof value !== 'boolean') {
        isolate(behavior, `tag '${behavior.tag}' kiểu ${typeof value}, behavior ${behavior.kind} cần Bool`);
        return undefined;
      }
      return value;
    }
    isolate(behavior, `thiếu alarmId/tag nguồn ${behavior.kind}`);
    return undefined;
  };

  for (const behavior of behaviors) {
    switch (behavior.kind) {
      case 'rotate': {
        const phase = behavior.phaseDeg ?? 0;
        // Tốc độ hiệu dụng hiện tại hỏng (tag/enableTag/scale/trần)
        // -> cô lập hẳn; lịch sử đoạn hỏng trước đó chỉ tính 0 đoạn đó.
        const effective = twinRotateEffectiveSpeed(behavior, input.tagValues);
        if (effective.problem !== undefined || effective.speedDegPerSec === undefined) {
          isolate(behavior, effective.problem ?? 'tốc độ hiệu dụng rotate không hợp lệ');
          continue;
        }
        if (behavior.tag === undefined && behavior.enableTag === undefined) {
          // Hằng số không cổng: ngữ nghĩa cũ phase + speed × simTime.
          const accumulated = phase + (effective.speedDegPerSec * simTimeMs) / 1000;
          if (
            !Number.isFinite(accumulated) ||
            Math.abs(accumulated) > MAX_TWIN_ROTATE_ACCUMULATED_DEG
          ) {
            isolate(behavior, 'tổng góc quay vượt trần tích lũy — không modulo mất chính xác lặng');
            continue;
          }
          const angle = normalizeTwinAngleDeg(accumulated);
          const entry = target(behavior.node);
          entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
          results.push({
            behaviorId: behavior.id,
            node: behavior.node,
            kind: behavior.kind,
            value: angle,
            accumulatedDeg: accumulated === 0 ? 0 : accumulated,
          });
          break;
        }
        // Theo tag và/hoặc có enableTag: tích phân lịch sử mẫu tốc độ
        // hiệu dụng (đã scale + cổng enable, P6.6.4 Q1).
        const history = input.rotateHistory?.get(behavior.id);
        if (history === undefined || history.length === 0) {
          const angle = normalizeTwinAngleDeg(phase);
          const entry = target(behavior.node);
          entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
          diagnostics.push(
            twinDiag(
              'TWN-W005',
              `behavior '${behavior.id}' trên node '${behavior.node}' rotate ${behavior.tag !== undefined ? `theo tag '${behavior.tag}'` : 'hằng số có enableTag'} chưa có lịch sử tốc độ hiệu dụng — góc giữ phase, tích phân bắt đầu từ mẫu quan sát đầu tiên (twin không đoán quá khứ)`,
              file,
            ),
          );
          results.push({
            behaviorId: behavior.id,
            node: behavior.node,
            kind: behavior.kind,
            value: angle,
            accumulatedDeg: phase,
            note: 'TWN-W005 chưa có lịch sử tốc độ — góc = phase',
          });
          break;
        }
        const integrated = integrateTwinRotate(history, simTimeMs, phase);
        if (integrated.problem !== undefined) {
          isolate(behavior, integrated.problem);
          continue;
        }
        const notes: string[] = [];
        if (integrated.gapBeforeFirst) {
          diagnostics.push(
            twinDiag(
              'TWN-W005',
              `behavior '${behavior.id}' trên node '${behavior.node}' lịch sử tốc độ bắt đầu sau simTime 0 — khoảng trước mẫu đầu tính tốc độ 0, góc chỉ tích phân từ mẫu đầu`,
              file,
            ),
          );
          notes.push('TWN-W005 khoảng trước mẫu đầu tốc độ 0');
        }
        if (integrated.invalidSegments > 0 || integrated.invalidSamples > 0) {
          diagnostics.push(
            twinDiag(
              'TWN-W004',
              `behavior '${behavior.id}' trên node '${behavior.node}' có ${String(integrated.invalidSegments)} đoạn lịch sử tốc độ hỏng (tính tốc độ 0 đoạn đó) và ${String(integrated.invalidSamples)} mẫu thời điểm hỏng bị bỏ — không tích phân rác`,
              file,
            ),
          );
          notes.push(
            `TWN-W004 ${String(integrated.invalidSegments)} đoạn tốc độ hỏng tính 0`,
          );
        }
        const entry = target(behavior.node);
        entry.rotationDeg = {
          ...entry.rotationDeg,
          [behavior.axis]: integrated.angleDeg,
        };
        results.push({
          behaviorId: behavior.id,
          node: behavior.node,
          kind: behavior.kind,
          value: integrated.angleDeg,
          accumulatedDeg: integrated.accumulatedDeg,
          ...(notes.length > 0 ? { note: notes.join('; ') } : {}),
        });
        break;
      }
      case 'valve':
      case 'tankLevel':
      case 'translate': {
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
        } else if (behavior.kind === 'translate') {
          const offsetM =
            behavior.minOffsetM + fraction * (behavior.maxOffsetM - behavior.minOffsetM);
          if (!Number.isFinite(offsetM) || Math.abs(offsetM) > 1000) {
            isolate(behavior, 'offset translate tính ra không hữu hạn/vượt trần 1000 m');
            continue;
          }
          const entry = target(behavior.node);
          entry.positionOffsetM = {
            ...entry.positionOffsetM,
            [behavior.axis]: offsetM === 0 ? 0 : offsetM,
          };
          results.push({
            behaviorId: behavior.id,
            node: behavior.node,
            kind: behavior.kind,
            value: offsetM === 0 ? 0 : offsetM,
          });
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
        const active = boolSource(behavior);
        if (active === undefined) continue;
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
      case 'visibility': {
        const active = boolSource(behavior);
        if (active === undefined) continue;
        const visible = (behavior.visibleWhen ?? 'active') === 'active' ? active : !active;
        target(behavior.node).visible = visible;
        results.push({
          behaviorId: behavior.id,
          node: behavior.node,
          kind: behavior.kind,
          visible,
        });
        break;
      }
      case 'label': {
        const value = input.tagValues.get(behavior.tag);
        if (value === undefined) {
          isolate(behavior, `tag '${behavior.tag}' chưa có giá trị`);
          continue;
        }
        const formatted = formatTwinLabelValue(value);
        if (formatted === undefined) {
          isolate(behavior, `tag '${behavior.tag}' giá trị không hữu hạn — không nhãn giả`);
          continue;
        }
        const withUnit =
          behavior.unit !== undefined && behavior.unit !== '-'
            ? `${formatted} ${behavior.unit}`
            : formatted;
        const text = behavior.template.replace('{value}', withUnit).slice(0, 500);
        target(behavior.node).labelText = text;
        results.push({
          behaviorId: behavior.id,
          node: behavior.node,
          kind: behavior.kind,
          text,
        });
        break;
      }
      case 'hotspot': {
        const active = boolSource(behavior);
        if (active === undefined) continue;
        const entry = target(behavior.node);
        if (!active) {
          delete entry.hotspotText;
          delete entry.hotspotColor;
          results.push({
            behaviorId: behavior.id,
            node: behavior.node,
            kind: behavior.kind,
            visible: false,
          });
          break;
        }
        const rawText =
          typeof behavior.text === 'string'
            ? behavior.text
            : behavior.text[input.lang ?? 'vi'];
        const text = formatTwinLabelValue(rawText) ?? '';
        entry.hotspotText = text.slice(0, 500);
        entry.hotspotColor = behavior.color ?? TWIN_ALARM_BLINK_DEFAULT_COLOR;
        results.push({
          behaviorId: behavior.id,
          node: behavior.node,
          kind: behavior.kind,
          visible: true,
          text: entry.hotspotText,
        });
        break;
      }
    }
  }
  return { transforms, results, diagnostics };
}
