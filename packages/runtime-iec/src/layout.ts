// Layout DB/Struct/Array — @vcs/runtime-iec (M1 §3.4, sửa ở P5.0 theo
// probe FB_Probe 2026-11-30, docs/open-questions.md/OQ-400).
// Hàm thuần: input là khai báo trung lập (AST map sang ở P1.3).
// `byteOffset`/`bitOffset` trong FieldInfo là TUYỆT ĐỐI trong struct gốc
// (dùng trực tiếp cho `memory.ts`).
//
// Ba hàm, ba ngữ nghĩa tổng kích thước (đừng lẫn):
// - `layoutStruct`: struct/UDT thường — tổng làm tròn chẵn (quy tắc cũ
//   §3.4(6), giữ nguyên — chưa có bằng chứng probe cho UDT, OQ-425).
// - `layoutDb`: DB (global hoặc instance, danh sách field phẳng) — tổng
//   KHÔNG làm tròn chẵn (quy tắc 8: DB_Motor TIA 33, DB_Sub TIA 7).
// - `layoutFbDb`: instance DB của FB — 4 section IN/OUT/IN_OUT/VAR, mỗi
//   section bắt đầu ở byte chẵn, Bool gói bit CHỈ trong section (quy tắc 7);
//   tổng KHÔNG làm tròn (quy tắc 8). Struct FB lồng (multi-instance) cũng
//   có kích thước đúng nội dung (không làm tròn): DB_Motor 33 chứng minh
//   sub = 7 byte, không phải 8.
// Struct lồng có `sectionBreaks` (struct instance FB) được layout theo
// section (kích thước đúng nội dung); struct thường làm tròn chẵn.

import type { DataType } from '@vcs/schemas';
import { sizeOf } from './types.js';

export type FieldType =
  | { kind: 'elem'; type: DataType }
  | { kind: 'array'; elem: FieldType; lo: number; hi: number }
  | {
      kind: 'struct';
      name?: string;
      fields: FieldDecl[];
      /**
       * Tên các field bắt đầu một section mới của FB (section đầu bắt đầu
       * ở field đầu tiên). Chỉ struct instance FB mới có (do
       * `fbInterfaceStruct` đặt): layout section-aware, kích thước đúng
       * nội dung. Struct thường không có → layout phẳng, làm tròn chẵn.
       */
      sectionBreaks?: readonly string[];
    };

export interface FieldDecl {
  name: string;
  type: FieldType;
}

export interface FieldInfo {
  name: string;
  byteOffset: number;
  bitOffset?: number;
  /**
   * Kích thước vùng field chiếm: byte với mọi kiểu, riêng Bool = 1 (bit).
   * Struct thường: làm tròn chẵn; struct instance FB (`sectionBreaks`):
   * đúng nội dung. Với array Bool, `elem.size` = 1 (bit): phần tử i ở bit
   * i của mảng (byte `byteOffset + (i >> 3)`, bit `i & 7`); với array khác,
   * phần tử i ở `byteOffset + i * elem.size` (array struct: `elem.size`
   * đã chẵn nên stride = `elem.size`).
   */
  size: number;
  type: FieldType;
  fields?: FieldInfo[];
  elem?: FieldInfo;
  count?: number;
}

export interface StructLayout {
  /**
   * Tổng kích thước (byte): `layoutStruct` luôn chẵn (trừ struct rỗng,
   * size 0); `layoutDb`/`layoutFbDb` là đúng nội dung (có thể lẻ).
   */
  size: number;
  fields: FieldInfo[];
}

const roundUpEven = (n: number): number => (n % 2 === 1 ? n + 1 : n);

/**
 * Tính layout một struct/UDT thường theo M1 §3.4 (P5.0):
 * (1) Bool gói bit trong byte, chuỗi Bool liên tiếp dùng chung byte, gặp
 * phần tử không-Bool thì đóng byte hiện tại; (2) Byte/SInt/USInt 1 byte,
 * không căn; (3) kiểu ≥ 2 byte bắt đầu chẵn; (4) LReal bắt đầu chẵn
 * (không căn 8 — VERIFY, OQ-084); (5) Struct/UDT/Array bắt đầu chẵn,
 * kết thúc chẵn (tổng struct làm tròn chẵn); (6) Array of Bool gói bit
 * (VERIFY, OQ-083). Tổng làm tròn chẵn.
 * Lỗi → ném `Error` nêu tên field + lý do.
 */
export function layoutStruct(fields: readonly FieldDecl[]): StructLayout {
  const { size, infos } = layoutFieldList(fields, 0, { roundTotal: true });
  return { size, fields: infos };
}

/**
 * Tính layout một DB (global `DATA_BLOCK ... STRUCT` hoặc instance DB
 * khi đã có danh sách field phẳng): như `layoutStruct` nhưng tổng KHÔNG
 * làm tròn chẵn (M1 §3.4 quy tắc 8, OQ-400: DB_Motor TIA 33, DB_Sub 7).
 * DB instance FB dùng `layoutFbDb` (có section) thay vì hàm này.
 */
export function layoutDb(fields: readonly FieldDecl[]): StructLayout {
  const { size, infos } = layoutFieldList(fields, 0, { roundTotal: false });
  return { size, fields: infos };
}

/**
 * Tính layout instance DB của một FB (M1 §3.5, P5.0): 4 section
 * VAR_INPUT / VAR_OUTPUT / VAR_IN_OUT / VAR(static) theo thứ tự khai báo;
 * mỗi section (không rỗng) bắt đầu ở byte chẵn; Bool gói bit CHỈ trong
 * section (không gói xuyên ranh giới section — OQ-400: IN hết 17 →
 * OUT bắt đầu 18, qRun @2.0 trong DB_Probe); tổng KHÔNG làm tròn chẵn.
 * Section rỗng không chiếm chỗ, không làm lệch section sau.
 */
export function layoutFbDb(
  sections: readonly (readonly FieldDecl[])[],
): StructLayout {
  const fields: FieldDecl[] = [];
  const breaks = new Set<string>();
  let seenFirst = false;
  for (const section of sections) {
    if (section.length === 0) continue;
    const first = section[0];
    if (first === undefined) continue;
    if (seenFirst) breaks.add(first.name);
    seenFirst = true;
    fields.push(...section);
  }
  const { size, infos } = layoutFieldList(fields, 0, { breaks, roundTotal: false });
  return { size, fields: infos };
}

interface LayoutOpts {
  /** Tên field bắt đầu một nhóm/section mới (nhóm đầu bắt đầu ở `base`). */
  breaks?: ReadonlySet<string>;
  /** `true` = tổng làm tròn chẵn (struct thường); `false` = đúng nội dung (DB / struct FB). */
  roundTotal: boolean;
}

function layoutFieldList(
  fields: readonly FieldDecl[],
  base: number,
  opts: LayoutOpts,
): { size: number; infos: FieldInfo[] } {
  // Tách thành nhóm tại các break (nhóm đầu = từ đầu tới break đầu tiên).
  const groups: FieldDecl[][] = [[]];
  for (const field of fields) {
    if (opts.breaks?.has(field.name) === true) {
      groups.push([]);
    }
    const group = groups[groups.length - 1];
    if (group === undefined) throw new Error('layoutStruct: lỗi nội bộ (nhóm rỗng)');
    group.push(field);
  }
  if (opts.breaks !== undefined) {
    for (const name of opts.breaks) {
      if (!fields.some((f) => f.name === name)) {
        throw new Error(`layoutStruct: section break '${name}' không có trong danh sách field`);
      }
    }
  }

  let cursor = base;
  const infos: FieldInfo[] = [];
  // Byte đang gói bit (undefined = không có byte Bool đang mở).
  let bitByte: number | undefined;
  let bitPos = 0;
  const names = new Set<string>();

  const closeBits = (): void => {
    if (bitByte !== undefined) {
      cursor = bitByte + 1;
      bitByte = undefined;
      bitPos = 0;
    }
  };
  const alignEven = (): void => {
    if (cursor % 2 === 1) cursor += 1;
  };

  for (let gi = 0; gi < groups.length; gi++) {
    const group = groups[gi];
    if (group === undefined) continue;
    if (gi > 0) {
      // Ranh giới section: đóng byte Bool đang mở rồi căn chẵn — Bool
      // không gói xuyên section (OQ-400 quy tắc 7).
      closeBits();
      alignEven();
    }
    for (const field of group) {
      if (names.has(field.name)) {
        throw new Error(`layoutStruct: trùng tên field '${field.name}' trong cùng struct`);
      }
      names.add(field.name);
      const t = field.type;
      if (t.kind === 'elem') {
        if (t.type === 'String') {
          throw new Error(`layoutStruct: field '${field.name}' kiểu String chưa hỗ trợ ở M1`);
        }
        if (t.type === 'Bool') {
          if (bitByte === undefined) {
            bitByte = cursor;
            bitPos = 0;
          }
          infos.push({
            name: field.name,
            byteOffset: bitByte,
            bitOffset: bitPos,
            size: 1,
            type: t,
          });
          bitPos += 1;
          if (bitPos === 8) {
            cursor = bitByte + 1;
            bitByte = undefined;
            bitPos = 0;
          }
        } else {
          closeBits();
          const size = sizeOf(t.type) as number;
          if (size >= 2) alignEven();
          infos.push({ name: field.name, byteOffset: cursor, size, type: t });
          cursor += size;
        }
      } else if (t.kind === 'array') {
        closeBits();
        alignEven();
        const start = cursor;
        const { size, elemInfo, count } = layoutArrayElem(field.name, t);
        infos.push({
          name: field.name,
          byteOffset: start,
          size,
          type: t,
          elem: elemInfo,
          count,
        });
        cursor = start + size;
      } else {
        // struct lồng
        closeBits();
        alignEven();
        const start = cursor;
        // Struct instance FB (có sectionBreaks): layout theo section,
        // kích thước đúng nội dung. Struct thường: phẳng, làm tròn chẵn.
        const nested = layoutFieldList(t.fields, start, {
          ...(t.sectionBreaks !== undefined
            ? { breaks: new Set(t.sectionBreaks), roundTotal: false }
            : { roundTotal: true }),
        });
        infos.push({
          name: field.name,
          byteOffset: start,
          size: nested.size,
          type: t,
          fields: nested.infos,
        });
        cursor = start + nested.size;
      }
    }
  }
  closeBits();
  const size = opts.roundTotal ? roundUpEven(cursor - base) : cursor - base;
  return { size, infos };
}

/** Layout của mảng: trả về tổng size (đã làm tròn chẵn), layout 1 phần tử
 * (`byteOffset` = 0, tương đối với đầu mảng) và số phần tử. */
function layoutArrayElem(
  fieldName: string,
  t: Extract<FieldType, { kind: 'array' }>,
): { size: number; elemInfo: FieldInfo; count: number } {
  const { elem, lo, hi } = t;
  if (lo > hi) {
    throw new Error(
      `layoutStruct: array '${fieldName}' có lo (${String(lo)}) > hi (${String(hi)})`,
    );
  }
  if (elem.kind === 'array') {
    throw new Error(`layoutStruct: array '${fieldName}' lồng array (M1 chỉ hỗ trợ 1 chiều)`);
  }
  const count = hi - lo + 1;
  if (elem.kind === 'struct') {
    const nested = layoutFieldList(elem.fields, 0, {
      ...(elem.sectionBreaks !== undefined
        ? { breaks: new Set(elem.sectionBreaks), roundTotal: false }
        : { roundTotal: true }),
    });
    return {
      // nested.size đã chẵn với struct thường nên count * nested.size
      // cũng chẵn; struct FB không làm phần tử mảng (TIA không cho
      // array of FB) nên trường hợp lẻ không xảy ra.
      size: count * nested.size,
      elemInfo: {
        name: '',
        byteOffset: 0,
        size: nested.size,
        type: elem,
        fields: nested.infos,
      },
      count,
    };
  }
  if (elem.type === 'String') {
    throw new Error(`layoutStruct: array '${fieldName}' chứa String chưa hỗ trợ ở M1`);
  }
  if (elem.type === 'Bool') {
    // Gói bit (VERIFY, OQ-083): 10 Bool = 2 byte; kết thúc chẵn (pad).
    const contentBytes = Math.ceil(count / 8);
    return {
      size: roundUpEven(contentBytes),
      elemInfo: { name: '', byteOffset: 0, bitOffset: 0, size: 1, type: elem },
      count,
    };
  }
  const elemSize = sizeOf(elem.type) as number;
  return {
    size: roundUpEven(count * elemSize),
    elemInfo: { name: '', byteOffset: 0, size: elemSize, type: elem },
    count,
  };
}
