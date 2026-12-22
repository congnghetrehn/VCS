// Tag staging từ snapshot intake — @vcs/server (M6.8, P6.8.2 Q2=A).
// Preview diff với tags.yaml, tick chọn, commit atomic chỉ phần chọn,
// xung đột chờ quyết, không xóa tag vắng mặt. Lõi thuần ở đây; ghi file
// + sổ + audit ở IntakeService (intake-service.ts).

import { lineDiffText } from '@vcs/analysis';
import {
  addressBitRange,
  normalizeAddress,
  rangesOverlap,
  type AddressBitRange,
  type IntakeTag,
  type IntakeViewerSnapshot,
} from '@vcs/importers';
import {
  INTAKE_CATALOG,
  TAG_NAME_RE,
  diag,
  type DataType,
  type Diagnostic,
  type TagDef,
} from '@vcs/schemas';

export type StagingItemState = 'add' | 'unchanged' | 'conflict' | 'skipped';

export interface StagingItem {
  /** Khóa chọn: tên tag (duy nhất trong nhóm add). */
  name: string;
  state: StagingItemState;
  reason: string;
  scope: string;
  owner?: string;
  dataType: string;
  address?: string;
  /** TagDef sẽ ghi khi state=add. */
  tag?: TagDef;
}

export interface StagingPreview {
  items: StagingItem[];
  summary: Record<StagingItemState, number> & { absentKept: number };
  diagnostics: Diagnostic[];
  diff: string;
}

const TYPE_MAP: Record<string, DataType> = {
  Bool: 'Bool',
  Byte: 'Byte',
  Word: 'Word',
  DWord: 'DWord',
  SInt: 'SInt',
  USInt: 'USInt',
  UInt: 'UInt',
  UDInt: 'UDInt',
  Int: 'Int',
  DInt: 'DInt',
  Real: 'Real',
  LReal: 'LReal',
  Time: 'Time',
  String: 'String',
};

export function mapIntakeType(dataType: string): DataType | undefined {
  const direct = TYPE_MAP[dataType];
  if (direct !== undefined) return direct;
  if (/^String\[\d+\]$/.test(dataType)) return 'String';
  return undefined;
}

/** Địa chỉ Siemens %I/%Q/%M/DB → area; null khi không ánh xạ được. */
export function areaOfAddress(address: string): TagDef['area'] | null {
  const parsed = normalizeAddress(address);
  if (!parsed.ok || parsed.address.symbolic || parsed.address.peripheral) return null;
  return parsed.address.area;
}

/** Độ rộng địa chỉ theo kiểu VCS; Bool là bit, String/LReal không cố định. */
const TYPE_WIDTH: Partial<Record<DataType, 'bit' | 'B' | 'W' | 'D'>> = {
  Bool: 'bit',
  Byte: 'B',
  SInt: 'B',
  USInt: 'B',
  Word: 'W',
  Int: 'W',
  UInt: 'W',
  DWord: 'D',
  DInt: 'D',
  UDInt: 'D',
  Real: 'D',
  Time: 'D',
};

function rangeOf(controller: string, address: string): AddressBitRange | null {
  const parsed = normalizeAddress(address);
  if (!parsed.ok || parsed.address.symbolic || parsed.address.peripheral) return null;
  return addressBitRange(parsed.address, controller);
}

function candidateTag(
  tag: IntakeTag,
  controller: string,
  archiveName: string,
): { tag: TagDef } | { reason: string } {
  if (!TAG_NAME_RE.test(tag.name)) {
    return { reason: `tên '${tag.name}' không hợp lệ cho tags.yaml, không tự đổi tên` };
  }
  if (tag.address === undefined) {
    return { reason: 'thiếu địa chỉ PLC, không suy đoán địa chỉ' };
  }
  const parsed = normalizeAddress(tag.address);
  if (!parsed.ok || parsed.address.symbolic || parsed.address.peripheral || parsed.address.area === null) {
    return {
      reason: `địa chỉ '${tag.address}' không ánh xạ được area I/Q/M/DB tuyệt đối (sym/peripheral/bit > 7/thiếu bit bị bỏ qua, không suy đoán)`,
    };
  }
  const area = parsed.address.area;
  const type = mapIntakeType(tag.dataType);
  if (type === undefined) {
    return {
      reason: `kiểu '${tag.dataType}' không ánh xạ sang kiểu VCS (UDT/array/struct), không tự đổi kiểu`,
    };
  }
  const width = TYPE_WIDTH[type];
  // String/LReal (plan mục 6 ánh xạ được): độ dài thật không nằm trong
  // địa chỉ, chỉ chặn địa chỉ bit; khoảng chồng lấn tính theo size khai
  // trong địa chỉ (ước lượng dưới, ghi rõ ở rangeOf).
  if (width === undefined && parsed.address.size === 'bit') {
    return {
      reason: `kiểu '${tag.dataType}' không đi với địa chỉ bit '${tag.address}' — lệch width, không tự sửa`,
    };
  }
  if (width !== undefined && parsed.address.size !== width) {
    return {
      reason: `kiểu '${tag.dataType}' cần địa chỉ độ rộng ${width} nhưng '${tag.address}' là ${String(parsed.address.size)} — lệch width, không tự sửa`,
    };
  }
  const def: TagDef = {
    name: tag.name,
    type,
    area,
    address: parsed.address.canonical,
    controller,
    ...(tag.description !== undefined ? { description: tag.description } : {}),
    ...(type === 'Bool' && area === 'I' ? { signal: { kind: 'DI' as const } } : {}),
    ...(type === 'Bool' && area === 'Q' ? { signal: { kind: 'DO' as const } } : {}),
    origin: { file: archiveName },
    provenance: 'import',
  };
  return { tag: def };
}

/**
 * Preview staging: candidate chỉ controller-scope; program/interface/
 * add-on skipped kèm lý do. So tên (không phân biệt hoa/thường) + địa
 * chỉ với tags hiện tại. Tag cũ vắng mặt chỉ đếm absentKept.
 */
export function previewTagStaging(input: {
  snapshot: IntakeViewerSnapshot;
  existing: TagDef[];
  controller: string;
  archiveName: string;
  tagsFile: string;
  oldText: string;
  /** Render tags.yaml sau commit (giữ comment/format cũ, chỉ thêm addTags). */
  serialize: (existing: TagDef[], addTags: TagDef[], oldText: string) => string;
}): StagingPreview {
  const items: StagingItem[] = [];
  const existingByName = new Map(input.existing.map((t) => [t.name.toLowerCase(), t]));
  const seenCandidate = new Map<string, number>();
  for (const tag of input.snapshot.controllerTags) {
    const key = tag.name.toLowerCase();
    seenCandidate.set(key, (seenCandidate.get(key) ?? 0) + 1);
  }
  // Chồng lấn địa chỉ (alias): candidate↔tag cũ và candidate↔candidate.
  // Quét theo khoảng bit đã sắp xếp, không O(n·m) với project lớn.
  const candidateDefs = new Map<string, TagDef>();
  for (const tag of input.snapshot.controllerTags) {
    const c = candidateTag(tag, input.controller, input.archiveName);
    if ('tag' in c && !candidateDefs.has(tag.name.toLowerCase())) {
      candidateDefs.set(tag.name.toLowerCase(), c.tag);
    }
  }
  const overlapWithExisting = new Map<string, string>();
  const existingRanges = input.existing
    .map((t) => ({ name: t.name, range: rangeOf(t.controller, t.address) }))
    .filter((r): r is { name: string; range: AddressBitRange } => r.range !== null)
    .sort((a, b) => (a.range.key === b.range.key ? a.range.start - b.range.start : a.range.key < b.range.key ? -1 : 1));
  const candidateRanges = [...candidateDefs.values()]
    .map((t) => ({ name: t.name, range: rangeOf(t.controller, t.address) }))
    .filter((r): r is { name: string; range: AddressBitRange } => r.range !== null)
    .sort((a, b) => (a.range.key === b.range.key ? a.range.start - b.range.start : a.range.key < b.range.key ? -1 : 1));
  {
    let j = 0;
    const active: Array<{ name: string; range: AddressBitRange }> = [];
    for (const cand of candidateRanges) {
      while (
        j < existingRanges.length &&
        ((existingRanges[j] as { range: AddressBitRange }).range.key < cand.range.key ||
          ((existingRanges[j] as { range: AddressBitRange }).range.key === cand.range.key &&
            (existingRanges[j] as { range: AddressBitRange }).range.start < cand.range.end))
      ) {
        active.push(existingRanges[j] as { name: string; range: AddressBitRange });
        j += 1;
      }
      for (let i = active.length - 1; i >= 0; i -= 1) {
        const ex = active[i] as { name: string; range: AddressBitRange };
        if (ex.range.key < cand.range.key || (ex.range.key === cand.range.key && ex.range.end <= cand.range.start)) {
          active.splice(i, 1);
          continue;
        }
        if (ex.name.toLowerCase() !== cand.name.toLowerCase() && rangesOverlap(ex.range, cand.range)) {
          overlapWithExisting.set(cand.name.toLowerCase(), ex.name);
          break;
        }
      }
    }
  }
  const overlapWithCandidate = new Map<string, string>();
  {
    const active: Array<{ name: string; range: AddressBitRange }> = [];
    for (const cand of candidateRanges) {
      for (let i = active.length - 1; i >= 0; i -= 1) {
        const other = active[i] as { name: string; range: AddressBitRange };
        if (other.range.key < cand.range.key || (other.range.key === cand.range.key && other.range.end <= cand.range.start)) {
          active.splice(i, 1);
          continue;
        }
        if (rangesOverlap(other.range, cand.range)) {
          overlapWithCandidate.set(cand.name.toLowerCase(), other.name);
          overlapWithCandidate.set(other.name.toLowerCase(), cand.name);
          // Mọi range active đều chứa cand.start nên đã chồng lấn nhau
          // và đã được đánh dấu từ trước; break tránh O(n²) khi snapshot
          // độc khai 100k tag cùng địa chỉ.
          break;
        }
      }
      active.push(cand);
    }
  }
  const skippedReasons: string[] = [];
  const pushSkipped = (tag: IntakeTag, reason: string): void => {
    items.push({
      name: tag.name,
      state: 'skipped',
      reason,
      scope: tag.scope,
      ...(tag.owner !== undefined ? { owner: tag.owner } : {}),
      dataType: tag.dataType,
      ...(tag.address !== undefined ? { address: tag.address } : {}),
    });
    skippedReasons.push(`${tag.name}: ${reason}`);
  };

  for (const tag of input.snapshot.controllerTags) {
    const candidate = candidateTag(tag, input.controller, input.archiveName);
    if (!('tag' in candidate)) {
      pushSkipped(tag, candidate.reason);
      continue;
    }
    const def = candidate.tag;
    const base = {
      name: tag.name,
      scope: tag.scope,
      dataType: tag.dataType,
      ...(tag.address !== undefined ? { address: tag.address } : {}),
    };
    if ((seenCandidate.get(tag.name.toLowerCase()) ?? 0) > 1) {
      items.push({
        ...base,
        state: 'conflict',
        reason: 'trùng tên (không phân biệt hoa/thường) ngay trong archive — chờ quyết thủ công',
      });
      continue;
    }
    const sameName = existingByName.get(tag.name.toLowerCase());
    if (sameName !== undefined) {
      const same =
        sameName.name === def.name &&
        sameName.type === def.type &&
        sameName.area === def.area &&
        sameName.address.toUpperCase() === def.address.toUpperCase() &&
        sameName.controller === def.controller;
      items.push({
        ...base,
        state: same ? 'unchanged' : 'conflict',
        reason: same
          ? 'đã có trong tags.yaml, cùng kiểu/địa chỉ/controller'
          : `trùng tên với tag hiện tại (${sameName.type} ${sameName.address} @${sameName.controller}) khác kiểu/địa chỉ/controller — chờ quyết thủ công`,
      });
      continue;
    }
    const overlapExisting = overlapWithExisting.get(tag.name.toLowerCase());
    if (overlapExisting !== undefined) {
      items.push({
        ...base,
        state: 'conflict',
        reason: `địa chỉ ${def.address} chồng lấn vùng nhớ của tag hiện tại '${overlapExisting}' — chờ quyết thủ công`,
      });
      continue;
    }
    const overlapCandidate = overlapWithCandidate.get(tag.name.toLowerCase());
    if (overlapCandidate !== undefined) {
      items.push({
        ...base,
        state: 'conflict',
        reason: `địa chỉ ${def.address} chồng lấn vùng nhớ của tag '${overlapCandidate}' ngay trong archive — chờ quyết thủ công`,
      });
      continue;
    }
    items.push({ ...base, state: 'add', reason: 'tag mới, tick để thêm vào tags.yaml', tag: def });
  }

  for (const program of input.snapshot.programs) {
    for (const tag of program.tags) {
      pushSkipped(tag, `tag scope program/interface của '${program.name}', không vào tags.yaml`);
    }
  }
  for (const addOn of input.snapshot.addOns) {
    for (const tag of [...addOn.parameters, ...addOn.localTags]) {
      pushSkipped(tag, `tag của add-on '${addOn.name}', không vào tags.yaml`);
    }
  }

  const summary: StagingPreview['summary'] = {
    add: 0,
    unchanged: 0,
    conflict: 0,
    skipped: 0,
    absentKept: 0,
  };
  for (const item of items) summary[item.state] += 1;
  const candidateNames = new Set(input.snapshot.controllerTags.map((t) => t.name.toLowerCase()));
  summary.absentKept = input.existing.filter(
    (t) => !candidateNames.has(t.name.toLowerCase()),
  ).length;

  const diagnostics: Diagnostic[] = [];
  if (skippedReasons.length > 0) {
    diagnostics.push(
      diag(
        'INTAKE-W005',
        'warning',
        `${String(skippedReasons.length)} tag intake bị staging bỏ qua: ${skippedReasons.slice(0, 10).join('; ')}${skippedReasons.length > 10 ? '; …' : ''}`,
        { file: input.tagsFile },
        INTAKE_CATALOG.get('INTAKE-W005')?.hint,
      ),
    );
  }
  const addTags = items
    .filter((i) => i.state === 'add' && i.tag !== undefined)
    .map((i) => i.tag as TagDef);
  const diff = lineDiffText(
    input.tagsFile,
    input.oldText,
    input.serialize(input.existing, addTags, input.oldText),
  );
  return { items, summary, diagnostics, diff };
}
