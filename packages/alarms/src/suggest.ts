// Gợi ý alarm từ tag/C&E — @vcs/alarms (P6.4.1 Q3=A).
// Chỉ sinh PREVIEW có bằng chứng tính tay; không ghi file, không tự
// commit. Host hiện preview, người dùng tick chọn + etag mới ghi.

import type { AlarmClass, AlarmDef, AlarmsFile, TagDef } from '@vcs/schemas';

/** Hình dạng C&E tối thiểu (structural — tránh dep @vcs/testing). */
export interface CeSuggestInput {
  causes: readonly {
    id: string;
    tag?: string;
    equipmentId?: string;
    description: string;
    condition: { kind: 'analog' | 'state'; op?: string; value?: number; unit?: string; state?: string };
  }[];
  effects: readonly { id: string; verb: string; equipmentId?: string; description: string }[];
  cells: readonly { cause: string; effect: string; action: string; delayMs?: number }[];
}

export interface AlarmSuggestion {
  def: AlarmDef;
  evidence: string;
  sourceKind: 'tag' | 'ce';
  /** Trùng id hiện có/gợi ý khác — không commit được (ALM-W001). */
  conflict?: string;
}

export interface AlarmSuggestPreview {
  suggestions: AlarmSuggestion[];
  /** Lớp cần thêm khi commit nếu file hiện tại chưa có. */
  classesToAdd: Record<string, AlarmClass>;
}

export const SUGGEST_CLASSES: Record<string, AlarmClass> = {
  critical: { priority: 1, color: 'token:fault', description: 'Alarm nghiêm trọng (gợi ý P6.4.1)' },
  warning: { priority: 3, color: 'token:warn', description: 'Alarm cảnh báo (gợi ý P6.4.1)' },
};

function sanitizeId(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const id = `ALM_${cleaned === '' ? 'X' : cleaned}`;
  // ALARM_ID_RE tối đa 128 ký tự, gợi ý còn gắn _H/_L: tag tên dài
  // phải cắt + hash tất định của tên gốc (tránh trùng sau cắt), nếu
  // không commit sẽ ghi file không parse lại được (gate P6.4.1).
  if (id.length <= 120) return id;
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${id.slice(0, 111)}_${hash.toString(16).padStart(8, '0')}`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function baseDef(partial: Partial<AlarmDef> & Pick<AlarmDef, 'id' | 'source' | 'type' | 'class' | 'message'>): AlarmDef {
  return {
    deadband: 0,
    ack: 'required',
    shelvable: false,
    onDelayMs: 0,
    offDelayMs: 0,
    ...partial,
  };
}

/**
 * Gợi ý tất định theo thứ tự tag/C&E đầu vào:
 * - Tag AI có scaling: high ở 90% dải eng + low ở 10% (nêu phép tính).
 * - Tag Bool tên chứa FAULT/TRIP/ALARM/ERR: discrete.
 * - Ô C&E action alarm: cause analog >/< → high/low đúng limit C&E,
 *   cause còn lại → discrete từ cause tag; delay ô → onDelay.
 */
export function suggestAlarms(input: {
  tags: readonly TagDef[];
  existing: AlarmsFile;
  ce?: CeSuggestInput;
}): AlarmSuggestPreview {
  const suggestions: AlarmSuggestion[] = [];
  const existingIds = new Map(input.existing.alarms.map((a) => [a.id.toLowerCase(), a.id]));
  const suggestedIds = new Map<string, string>();

  const push = (s: AlarmSuggestion): void => {
    const key = s.def.id.toLowerCase();
    const exist = existingIds.get(key);
    if (exist !== undefined) {
      s.conflict = `trùng id alarm hiện có '${exist}'`;
    } else if (suggestedIds.has(key)) {
      s.conflict = `trùng id với gợi ý trước '${suggestedIds.get(key) as string}'`;
    } else {
      suggestedIds.set(key, s.def.id);
    }
    suggestions.push(s);
  };

  for (const tag of input.tags) {
    const scaling = tag.signal?.scaling;
    if (tag.signal?.kind === 'AI' && scaling !== undefined) {
      const span = scaling.engMax - scaling.engMin;
      if (span !== 0) {
        const hi = round2(scaling.engMin + span * 0.9);
        const lo = round2(scaling.engMin + span * 0.1);
        const unit = scaling.unit;
        push({
          sourceKind: 'tag',
          evidence: `tag AI ${tag.name} dải eng ${String(scaling.engMin)}…${String(scaling.engMax)}${unit !== undefined ? ` ${unit}` : ''}: high = min + 90% dải = ${String(hi)} (mặc định gợi ý, kỹ sư rà lại theo vận hành)`,
          def: baseDef({
            id: `${sanitizeId(tag.name)}_H`,
            source: `eng(${tag.name})`,
            type: 'high',
            limit: hi,
            deadband: round2(Math.abs(span) * 0.02),
            class: 'warning',
            message: {
              vi: `${tag.description ?? tag.name} cao`,
              en: `${tag.description ?? tag.name} high`,
            },
            ...(tag.equipment !== undefined ? { equipment: tag.equipment } : {}),
            ...(unit !== undefined ? { unit } : {}),
          }),
        });
        push({
          sourceKind: 'tag',
          evidence: `tag AI ${tag.name} dải eng ${String(scaling.engMin)}…${String(scaling.engMax)}${unit !== undefined ? ` ${unit}` : ''}: low = min + 10% dải = ${String(lo)} (mặc định gợi ý, kỹ sư rà lại theo vận hành)`,
          def: baseDef({
            id: `${sanitizeId(tag.name)}_L`,
            source: `eng(${tag.name})`,
            type: 'low',
            limit: lo,
            deadband: round2(Math.abs(span) * 0.02),
            class: 'warning',
            message: {
              vi: `${tag.description ?? tag.name} thấp`,
              en: `${tag.description ?? tag.name} low`,
            },
            ...(tag.equipment !== undefined ? { equipment: tag.equipment } : {}),
            ...(unit !== undefined ? { unit } : {}),
          }),
        });
        continue;
      }
    }
    if (tag.type === 'Bool' && /(FAULT|TRIP|ALARM|_ERR|ERROR)/i.test(tag.name)) {
      const critical = /(FAULT|TRIP)/i.test(tag.name);
      push({
        sourceKind: 'tag',
        evidence: `tag Bool ${tag.name} tên chứa dấu hiệu lỗi → discrete, lớp ${critical ? 'critical' : 'warning'}`,
        def: baseDef({
          id: sanitizeId(tag.name),
          source: tag.name,
          type: 'discrete',
          class: critical ? 'critical' : 'warning',
          message: {
            vi: tag.description ?? `${tag.name} lỗi`,
            en: tag.description ?? `${tag.name} fault`,
          },
          ...(tag.equipment !== undefined ? { equipment: tag.equipment } : {}),
        }),
      });
    }
  }

  if (input.ce !== undefined) {
    const causes = new Map(input.ce.causes.map((c) => [c.id, c]));
    const effects = new Map(input.ce.effects.map((e) => [e.id, e]));
    for (const cell of input.ce.cells) {
      if (cell.action !== 'alarm') continue;
      const cause = causes.get(cell.cause);
      const effect = effects.get(cell.effect);
      if (cause === undefined || cause.tag === undefined) continue;
      const cond = cause.condition;
      const equipment = effect?.equipmentId ?? cause.equipmentId;
      const common = {
        class: 'warning',
        message: {
          vi: cause.description !== '' ? cause.description : `${cause.tag} alarm (C&E ${cause.id})`,
          en: cause.description !== '' ? cause.description : `${cause.tag} alarm (C&E ${cause.id})`,
        },
        onDelayMs: cell.delayMs ?? 0,
        ...(equipment !== undefined ? { equipment } : {}),
        ...(cond.unit !== undefined ? { unit: cond.unit } : {}),
      };
      if (cond.kind === 'analog' && cond.value !== undefined && (cond.op === '>' || cond.op === '>=')) {
        push({
          sourceKind: 'ce',
          evidence: `C&E cause ${cause.id} (${cause.tag} ${cond.op} ${String(cond.value)}) → effect ${cell.effect} alarm; limit lấy nguyên từ C&E, onDelay ${String(cell.delayMs ?? 0)}ms từ ô`,
          def: baseDef({
            id: `${sanitizeId(cause.tag)}_H`,
            source: `eng(${cause.tag})`,
            type: 'high',
            limit: cond.value,
            ...common,
          }),
        });
      } else if (cond.kind === 'analog' && cond.value !== undefined && (cond.op === '<' || cond.op === '<=')) {
        push({
          sourceKind: 'ce',
          evidence: `C&E cause ${cause.id} (${cause.tag} ${cond.op} ${String(cond.value)}) → effect ${cell.effect} alarm; limit lấy nguyên từ C&E, onDelay ${String(cell.delayMs ?? 0)}ms từ ô`,
          def: baseDef({
            id: `${sanitizeId(cause.tag)}_L`,
            source: `eng(${cause.tag})`,
            type: 'low',
            limit: cond.value,
            ...common,
          }),
        });
      } else {
        push({
          sourceKind: 'ce',
          evidence: `C&E cause ${cause.id} (${cause.tag}) → effect ${cell.effect} alarm; discrete từ cause tag, onDelay ${String(cell.delayMs ?? 0)}ms từ ô`,
          def: baseDef({
            id: sanitizeId(cause.tag),
            source: cause.tag,
            type: 'discrete',
            ...common,
          }),
        });
      }
    }
  }

  const classesToAdd: Record<string, AlarmClass> = {};
  for (const s of suggestions) {
    if (s.conflict !== undefined) continue;
    const cls = SUGGEST_CLASSES[s.def.class];
    if (cls !== undefined && input.existing.classes[s.def.class] === undefined) {
      classesToAdd[s.def.class] = cls;
    }
  }
  return { suggestions, classesToAdd };
}
