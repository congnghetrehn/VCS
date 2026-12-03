// Test layout — @vcs/runtime-iec (M1 §3.4; bảng tính tay B/C trong STATE §16).
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import type { FieldDecl, FieldInfo, FieldType } from './layout.js';
import { layoutStruct, layoutDb, layoutFbDb } from './layout.js';
import { getStdBlockDef } from './std/defs.js';
import type { PrimitiveType } from './ir.js';

const elem = (
  type:
    | 'Bool'
    | 'Byte'
    | 'Word'
    | 'DWord'
    | 'Int'
    | 'DInt'
    | 'Real'
    | 'LReal'
    | 'Time'
    | 'USInt'
    | 'SInt'
    | 'UInt'
    | 'UDInt'
    | 'String',
) => ({ kind: 'elem', type }) as const;

describe('layout — bảng tính tay B: struct Motor_Data (M1 §3.4)', () => {
  const motorData: FieldDecl[] = [
    { name: 'running', type: elem('Bool') },
    { name: 'fault', type: elem('Bool') },
    { name: 'ready', type: elem('Bool') },
    { name: 'mode', type: elem('Byte') },
    { name: 'speed', type: elem('Int') },
    { name: 'current', type: elem('Real') },
    { name: 'temp', type: elem('LReal') },
    { name: 'count', type: elem('DInt') },
    { name: 'enabled', type: elem('Bool') },
    { name: 'alarm', type: elem('Bool') },
    { name: 'name_len', type: elem('USInt') },
    { name: 'pressure', type: elem('Word') },
    {
      name: 'nested',
      type: {
        kind: 'struct',
        fields: [
          { name: 'a', type: elem('Bool') },
          { name: 'b', type: elem('Bool') },
          { name: 'c', type: elem('Word') },
        ],
      },
    },
    {
      name: 'values',
      type: { kind: 'array', elem: elem('Int'), lo: 1, hi: 3 },
    },
  ];

  it('toàn bộ FieldInfo + size 34 khớp bảng tính tay', () => {
    const expected: FieldInfo[] = [
      { name: 'running', byteOffset: 0, bitOffset: 0, size: 1, type: elem('Bool') },
      { name: 'fault', byteOffset: 0, bitOffset: 1, size: 1, type: elem('Bool') },
      { name: 'ready', byteOffset: 0, bitOffset: 2, size: 1, type: elem('Bool') },
      { name: 'mode', byteOffset: 1, size: 1, type: elem('Byte') },
      { name: 'speed', byteOffset: 2, size: 2, type: elem('Int') },
      { name: 'current', byteOffset: 4, size: 4, type: elem('Real') },
      { name: 'temp', byteOffset: 8, size: 8, type: elem('LReal') },
      { name: 'count', byteOffset: 16, size: 4, type: elem('DInt') },
      { name: 'enabled', byteOffset: 20, bitOffset: 0, size: 1, type: elem('Bool') },
      { name: 'alarm', byteOffset: 20, bitOffset: 1, size: 1, type: elem('Bool') },
      { name: 'name_len', byteOffset: 21, size: 1, type: elem('USInt') },
      { name: 'pressure', byteOffset: 22, size: 2, type: elem('Word') },
      {
        name: 'nested',
        byteOffset: 24,
        size: 4,
        type: {
          kind: 'struct',
          fields: [
            { name: 'a', type: elem('Bool') },
            { name: 'b', type: elem('Bool') },
            { name: 'c', type: elem('Word') },
          ],
        },
        fields: [
          { name: 'a', byteOffset: 24, bitOffset: 0, size: 1, type: elem('Bool') },
          { name: 'b', byteOffset: 24, bitOffset: 1, size: 1, type: elem('Bool') },
          { name: 'c', byteOffset: 26, size: 2, type: elem('Word') },
        ],
      },
      {
        name: 'values',
        byteOffset: 28,
        size: 6,
        type: { kind: 'array', elem: elem('Int'), lo: 1, hi: 3 },
        elem: { name: '', byteOffset: 0, size: 2, type: elem('Int') },
        count: 3,
      },
    ];
    const layout = layoutStruct(motorData);
    expect(layout.size).toBe(34);
    expect(layout.fields).toEqual(expected);
  });

  it('mọi field ≥ 2 byte ở offset chẵn, không field nào chồng lấn', () => {
    const layout = layoutStruct(motorData);
    for (const f of layout.fields) {
      if (f.type.kind === 'elem' && f.type.type !== 'Bool' && f.size >= 2) {
        expect(f.byteOffset % 2).toBe(0);
      }
    }
    // Byte 24–27 thuộc nested, 28–33 thuộc values.
    const nested = layout.fields[12] as FieldInfo;
    expect(nested.byteOffset).toBe(24);
    expect(nested.size).toBe(4);
    const values = layout.fields[13] as FieldInfo;
    expect(values.byteOffset).toBe(28);
    expect(values.size).toBe(6);
  });
});

describe('layout — bảng tính tay C: trường hợp biên (M1 §3.4)', () => {
  const bool = (name: string): FieldDecl => ({ name, type: elem('Bool') });

  it('{x: Word, b1..b9: Bool×9, y: Byte} → size 6', () => {
    const fields: FieldDecl[] = [
      { name: 'x', type: elem('Word') },
      ...Array.from({ length: 9 }, (_, i) => bool(`b${String(i + 1)}`)),
      { name: 'y', type: elem('Byte') },
    ];
    const l = layoutStruct(fields);
    expect(l.size).toBe(6);
    expect(l.fields[0]?.byteOffset).toBe(0);
    expect(l.fields[1]?.byteOffset).toBe(2);
    expect(l.fields[1]?.bitOffset).toBe(0);
    expect(l.fields[8]?.byteOffset).toBe(2);
    expect(l.fields[8]?.bitOffset).toBe(7);
    expect(l.fields[9]?.byteOffset).toBe(3);
    expect(l.fields[9]?.bitOffset).toBe(0);
    expect(l.fields[10]?.byteOffset).toBe(4);
  });

  it('{a: Word, b1, b2: Bool} → size 4', () => {
    const l = layoutStruct([{ name: 'a', type: elem('Word') }, bool('b1'), bool('b2')]);
    expect(l.size).toBe(4);
    expect(l.fields[1]?.byteOffset).toBe(2);
    expect(l.fields[1]?.bitOffset).toBe(0);
    expect(l.fields[2]?.byteOffset).toBe(2);
    expect(l.fields[2]?.bitOffset).toBe(1);
  });

  it('{m: Byte, s: Struct{a: Word}} → s ở byte 2, size 4', () => {
    const l = layoutStruct([
      { name: 'm', type: elem('Byte') },
      { name: 's', type: { kind: 'struct', fields: [{ name: 'a', type: elem('Word') }] } },
    ]);
    expect(l.size).toBe(4);
    expect(l.fields[1]?.byteOffset).toBe(2);
    expect(l.fields[1]?.size).toBe(2);
    expect(l.fields[1]?.fields?.[0]?.byteOffset).toBe(2);
  });

  it('{m: Byte, arr: Array[0..1] of Word} → arr ở byte 2..5, size 6', () => {
    const l = layoutStruct([
      { name: 'm', type: elem('Byte') },
      { name: 'arr', type: { kind: 'array', elem: elem('Word'), lo: 0, hi: 1 } },
    ]);
    expect(l.size).toBe(6);
    expect(l.fields[1]?.byteOffset).toBe(2);
    expect(l.fields[1]?.size).toBe(4);
    expect(l.fields[1]?.elem?.size).toBe(2);
    expect(l.fields[1]?.count).toBe(2);
  });

  it('{w: Word, flags: Array[0..9] of Bool} → flags byte 2..3, size 4', () => {
    const l = layoutStruct([
      { name: 'w', type: elem('Word') },
      { name: 'flags', type: { kind: 'array', elem: elem('Bool'), lo: 0, hi: 9 } },
    ]);
    expect(l.size).toBe(4);
    expect(l.fields[1]?.byteOffset).toBe(2);
    expect(l.fields[1]?.size).toBe(2);
    expect(l.fields[1]?.elem?.size).toBe(1); // 1 bit/phần tử
    expect(l.fields[1]?.count).toBe(10);
  });

  it('{flags: Array[0..6] of Bool} → 7 bit = 1 byte, kết thúc chẵn → size 2 (OQ-083)', () => {
    const l = layoutStruct([
      { name: 'flags', type: { kind: 'array', elem: elem('Bool'), lo: 0, hi: 6 } },
    ]);
    expect(l.size).toBe(2);
    expect(l.fields[0]?.byteOffset).toBe(0);
    expect(l.fields[0]?.count).toBe(7);
  });

  it('{b: Bool} → size 2 (1 byte nội dung, làm tròn chẵn)', () => {
    const l = layoutStruct([bool('b')]);
    expect(l.size).toBe(2);
    expect(l.fields[0]?.byteOffset).toBe(0);
    expect(l.fields[0]?.bitOffset).toBe(0);
  });

  it('{} (struct rỗng) → size 0', () => {
    expect(layoutStruct([])).toEqual({ size: 0, fields: [] });
  });

  it('{v: Array[1..3] of LReal} → 3×8 = 24', () => {
    const l = layoutStruct([
      { name: 'v', type: { kind: 'array', elem: elem('LReal'), lo: 1, hi: 3 } },
    ]);
    expect(l.size).toBe(24);
    expect(l.fields[0]?.byteOffset).toBe(0);
    expect(l.fields[0]?.elem?.size).toBe(8);
    expect(l.fields[0]?.count).toBe(3);
  });

  it('{a: Array[0..2] of Struct{x: Byte, y: Word}} → elem 4 byte, tổng 12', () => {
    const l = layoutStruct([
      {
        name: 'a',
        type: {
          kind: 'array',
          elem: {
            kind: 'struct',
            fields: [
              { name: 'x', type: elem('Byte') },
              { name: 'y', type: elem('Word') },
            ],
          },
          lo: 0,
          hi: 2,
        },
      },
    ]);
    expect(l.size).toBe(12);
    expect(l.fields[0]?.byteOffset).toBe(0);
    expect(l.fields[0]?.elem?.size).toBe(4);
    expect(l.fields[0]?.elem?.fields?.[0]?.byteOffset).toBe(0);
    expect(l.fields[0]?.elem?.fields?.[1]?.byteOffset).toBe(2);
    expect(l.fields[0]?.count).toBe(3);
  });
});

describe('layout — lỗi', () => {
  it('trùng tên field trong cùng struct → throw', () => {
    expect(() =>
      layoutStruct([
        { name: 'a', type: elem('Byte') },
        { name: 'a', type: elem('Word') },
      ]),
    ).toThrow(/trùng tên field 'a'/);
  });

  it('array lo > hi → throw', () => {
    expect(() =>
      layoutStruct([{ name: 'a', type: { kind: 'array', elem: elem('Int'), lo: 3, hi: 1 } }]),
    ).toThrow(/lo \(3\) > hi \(1\)/);
  });

  it('array lồng array → throw', () => {
    expect(() =>
      layoutStruct([
        {
          name: 'a',
          type: {
            kind: 'array',
            elem: { kind: 'array', elem: elem('Int'), lo: 0, hi: 1 },
            lo: 0,
            hi: 1,
          },
        },
      ]),
    ).toThrow(/lồng array/);
  });

  it('struct chứa String → throw (OQ-087)', () => {
    expect(() => layoutStruct([{ name: 's', type: elem('String') }])).toThrow(/String chưa hỗ trợ/);
  });

  it('array chứa String → throw (OQ-087)', () => {
    expect(() =>
      layoutStruct([{ name: 'a', type: { kind: 'array', elem: elem('String'), lo: 0, hi: 1 } }]),
    ).toThrow(/String chưa hỗ trợ/);
  });

  it('trùng tên ở struct con khác tên ở struct cha thì hợp lệ', () => {
    const l = layoutStruct([
      { name: 'a', type: elem('Byte') },
      {
        name: 's',
        type: {
          kind: 'struct',
          fields: [{ name: 'a', type: elem('Word') }],
        },
      },
    ]);
    expect(l.size).toBe(4);
    expect(l.fields[1]?.fields?.[0]?.byteOffset).toBe(2);
  });
});

describe('layout — property (fast-check, seed cố định)', () => {
  const arrayInt: FieldType = { kind: 'array', elem: elem('Int'), lo: 0, hi: 2 };
  const arrayBool: FieldType = { kind: 'array', elem: elem('Bool'), lo: 0, hi: 5 };
  const nestedStruct: FieldType = {
    kind: 'struct',
    fields: [
      { name: 'a', type: elem('Bool') },
      { name: 'b', type: elem('Word') },
    ],
  };
  const fieldTypeArb = fc.oneof(
    fc.constant(elem('Bool')),
    fc.constant(elem('Byte')),
    fc.constant(elem('Word')),
    fc.constant(elem('Int')),
    fc.constant(elem('DWord')),
    fc.constant(elem('Real')),
    fc.constant(elem('LReal')),
    fc.constant(elem('Time')),
    fc.constant(arrayInt),
    fc.constant(arrayBool),
    fc.constant(nestedStruct),
  );
  const structArb = fc
    .array(fieldTypeArb, { maxLength: 6 })
    .map((types) => types.map((type, i) => ({ name: `f${String(i)}`, type })));

  it('layout tất định, size chẵn, field không-Bool không chồng lấn', () => {
    fc.assert(
      fc.property(structArb, (fields) => {
        const a = layoutStruct(fields);
        const b = layoutStruct(fields);
        expect(a).toEqual(b);
        expect(a.size % 2).toBe(0);
        // Mọi field nằm trong [0, size); field ≥ 2 byte/struct/array ở offset chẵn.
        for (const f of a.fields) {
          expect(f.byteOffset).toBeGreaterThanOrEqual(0);
          expect(f.byteOffset).toBeLessThanOrEqual(Math.max(a.size, 0));
          if (f.size >= 2 && f.type.kind !== 'elem') {
            expect(f.byteOffset % 2).toBe(0);
          }
          if (f.type.kind === 'elem' && f.type.type !== 'Bool' && f.size >= 2) {
            expect(f.byteOffset % 2).toBe(0);
          }
        }
        // Field không-Bool không chồng lấn (theo byte).
        const ranges = a.fields
          .filter((f) => !(f.type.kind === 'elem' && f.type.type === 'Bool'))
          .map((f) => [f.byteOffset, f.byteOffset + f.size] as const);
        for (let i = 0; i < ranges.length; i++) {
          for (let j = i + 1; j < ranges.length; j++) {
            const [a0, a1] = ranges[i] as readonly [number, number];
            const [b0, b1] = ranges[j] as readonly [number, number];
            expect(a1 <= b0 || b1 <= a0).toBe(true);
          }
        }
      }),
      { seed: 20261124, numRuns: 100 },
    );
  });
});

describe('layoutFbDb — section FB (M1 §3.5, P5.0/OQ-400)', () => {
  it('FB_T: a@0.0, q@2.0, io@4, st@6, size 8 (section bắt đầu chẵn)', () => {
    const l = layoutFbDb([
      [{ name: 'a', type: elem('Bool') }],
      [{ name: 'q', type: elem('Bool') }],
      [{ name: 'io', type: elem('Int') }],
      [{ name: 'st', type: elem('Int') }],
    ]);
    expect(l.size).toBe(8);
    expect(l.fields.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null])).toEqual([
      ['a', 0, 0],
      ['q', 2, 0],
      ['io', 4, null],
      ['st', 6, null],
    ]);
  });

  it('FB_Sub: a@0, q@2.0, io@4, s@6.0, size 7 = TIA (không làm tròn)', () => {
    const l = layoutFbDb([
      [{ name: 'a', type: elem('Int') }],
      [{ name: 'q', type: elem('Bool') }],
      [{ name: 'io', type: elem('Int') }],
      [{ name: 's', type: elem('Bool') }],
    ]);
    expect(l.size).toBe(7);
    expect(l.fields.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null])).toEqual([
      ['a', 0, null],
      ['q', 2, 0],
      ['io', 4, null],
      ['s', 6, 0],
    ]);
  });

  it('FB_Inc: chỉ IN_OUT [cnt Int] → cnt@0, size 2 (section rỗng không chiếm chỗ)', () => {
    const l = layoutFbDb([[], [], [{ name: 'cnt', type: elem('Int') }], []]);
    expect(l.size).toBe(2);
    expect(l.fields).toHaveLength(1);
    expect(l.fields[0]?.byteOffset).toBe(0);
  });

  it('Bool không gói xuyên section: IN 9 Bool + OUT 1 Bool → c1@2.0, size 3', () => {
    const bools = (prefix: string, n: number): FieldDecl[] =>
      Array.from({ length: n }, (_, i) => ({ name: `${prefix}${String(i + 1)}`, type: elem('Bool') }));
    const l = layoutFbDb([bools('b', 9), bools('c', 1), [], []]);
    expect(l.size).toBe(3);
    expect(l.fields[8]?.byteOffset).toBe(1);
    expect(l.fields[8]?.bitOffset).toBe(0);
    expect(l.fields[9]?.byteOffset).toBe(2);
    expect(l.fields[9]?.bitOffset).toBe(0);
  });

  it('section rỗng giữa: IN [iStart] + OUT [] + IN_OUT [io] → io@2 (không lệch)', () => {
    const l = layoutFbDb([
      [{ name: 'iStart', type: elem('Bool') }],
      [],
      [{ name: 'io', type: elem('Int') }],
      [],
    ]);
    expect(l.size).toBe(4);
    expect(l.fields.map((f) => [f.name, f.byteOffset])).toEqual([
      ['iStart', 0],
      ['io', 2],
    ]);
  });
});

describe('layoutDb — tổng DB không làm tròn chẵn (M1 §3.4 quy tắc 8, P5.0)', () => {
  it('{speed: Int, run: Bool} → size 3 (UDT tương đương vẫn 4 — chỉ DB mới exact)', () => {
    const l = layoutDb([
      { name: 'speed', type: elem('Int') },
      { name: 'run', type: elem('Bool') },
    ]);
    expect(l.size).toBe(3);
    expect(layoutStruct([
      { name: 'speed', type: elem('Int') },
      { name: 'run', type: elem('Bool') },
    ]).size).toBe(4);
  });

  it('{b: Bool} → size 1 (layoutStruct vẫn 2)', () => {
    expect(layoutDb([{ name: 'b', type: elem('Bool') }]).size).toBe(1);
    expect(layoutStruct([{ name: 'b', type: elem('Bool') }]).size).toBe(2);
  });

  it('{x: Word, b1..b9: Bool, y: Byte} → size 5 (layoutStruct 6)', () => {
    const bool = (name: string): FieldDecl => ({ name, type: elem('Bool') });
    const fields: FieldDecl[] = [
      { name: 'x', type: elem('Word') },
      ...Array.from({ length: 9 }, (_, i) => bool(`b${String(i + 1)}`)),
      { name: 'y', type: elem('Byte') },
    ];
    expect(layoutDb(fields).size).toBe(5);
    expect(layoutStruct(fields).size).toBe(6);
  });
});

/** Struct kiểu std block (TON/CTU/…) từ def — thứ tự field = thứ tự layout TIA. */
function stdStruct(name: string): FieldType {
  const def = getStdBlockDef(name);
  if (def === undefined) throw new Error(`không có std block ${name}`);
  return {
    kind: 'struct',
    name: def.name,
    fields: def.layout.map((f) => ({
      name: f.name,
      type: { kind: 'elem', type: f.type as PrimitiveType },
    })),
  };
}

describe('layout — golden DB_Probe 84 byte (probe FB_Probe 2026-11-30, OQ-400)', () => {
  const udtProbe: FieldType = {
    kind: 'struct',
    name: 'UDT_Probe',
    fields: [
      { name: 'x', type: elem('Int') },
      { name: 'y', type: elem('Bool') },
      { name: 'z', type: elem('DInt') },
    ],
  };
  // FB_SubD: IN a:Int; OUT q:Bool; IN_OUT ioD:DInt; VAR s:Bool.
  const fbSubD: FieldType = {
    kind: 'struct',
    name: 'FB_SubD',
    fields: [
      { name: 'a', type: elem('Int') },
      { name: 'q', type: elem('Bool') },
      { name: 'ioD', type: elem('DInt') },
      { name: 's', type: elem('Bool') },
    ],
    sectionBreaks: ['q', 'ioD', 's'],
  };
  const probe = layoutFbDb([
    [
      { name: 'di', type: elem('DInt') },
      { name: 'r', type: elem('Real') },
      { name: 'lr', type: elem('LReal') },
      { name: 'bIn', type: elem('Bool') },
    ],
    [
      { name: 'qo', type: elem('Bool') },
      { name: 'ro', type: elem('Real') },
    ],
    [
      { name: 'ioD', type: elem('DInt') },
      { name: 'ioR', type: elem('Real') },
    ],
    [
      { name: 'b1', type: elem('Bool') },
      { name: 'b2', type: elem('Bool') },
      { name: 'i1', type: elem('Int') },
      { name: 'arr', type: { kind: 'array', elem: elem('Int'), lo: 0, hi: 3 } },
      { name: 'u', type: udtProbe },
      { name: 'subD', type: fbSubD },
      { name: 't1', type: stdStruct('TON') },
      { name: 'c1', type: stdStruct('CTU') },
    ],
  ]);

  it('tổng 84 byte, mọi field khớp offset probe', () => {
    expect(probe.size).toBe(84);
    expect(probe.fields.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null, f.size])).toEqual([
      ['di', 0, null, 4],
      ['r', 4, null, 4],
      ['lr', 8, null, 8],
      ['bIn', 16, 0, 1],
      ['qo', 18, 0, 1],
      ['ro', 20, null, 4],
      ['ioD', 24, null, 4],
      ['ioR', 28, null, 4],
      ['b1', 32, 0, 1],
      ['b2', 32, 1, 1],
      ['i1', 34, null, 2],
      ['arr', 36, null, 8],
      ['u', 44, null, 8],
      ['subD', 52, null, 9],
      ['t1', 62, null, 16],
      ['c1', 78, null, 6],
    ]);
  });

  it('UDT_Probe lồng: x@44, y@46.0, z@48, size 8', () => {
    const u = probe.fields.find((f) => f.name === 'u');
    expect(u?.fields?.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null])).toEqual([
      ['x', 44, null],
      ['y', 46, 0],
      ['z', 48, null],
    ]);
  });

  it('subD lồng: a@52, q@54.0, ioD@56, s@60.0, size 9 (probe ghi "10 byte" là span 52..61 tới t1@62)', () => {
    const subD = probe.fields.find((f) => f.name === 'subD');
    expect(subD?.size).toBe(9);
    expect(subD?.fields?.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null])).toEqual([
      ['a', 52, null],
      ['q', 54, 0],
      ['ioD', 56, null],
      ['s', 60, 0],
    ]);
  });

  it('t1 TON_TIME lồng: PT@66, ET@70, IN@74.1, Q@74.2, size 16', () => {
    const t1 = probe.fields.find((f) => f.name === 't1');
    expect(t1?.size).toBe(16);
    const byName = new Map((t1?.fields ?? []).map((f) => [f.name, f]));
    expect([byName.get('PT')?.byteOffset, byName.get('ET')?.byteOffset]).toEqual([66, 70]);
    expect([byName.get('IN')?.byteOffset, byName.get('IN')?.bitOffset]).toEqual([74, 1]);
    expect([byName.get('Q')?.byteOffset, byName.get('Q')?.bitOffset]).toEqual([74, 2]);
    expect(byName.get('_start')?.byteOffset).toBe(62);
  });

  it('c1 CTU_INT lồng: CU@78.0, CD@78.1, R@78.2, LD@78.3, QU@78.4, QD@78.5, PV@80, CV@82, size 6', () => {
    const c1 = probe.fields.find((f) => f.name === 'c1');
    expect(c1?.size).toBe(6);
    expect(c1?.fields?.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null])).toEqual([
      ['CU', 78, 0],
      ['CD', 78, 1],
      ['R', 78, 2],
      ['LD', 78, 3],
      ['QU', 78, 4],
      ['QD', 78, 5],
      ['_prevCU', 78, 6],
      ['PV', 80, null],
      ['CV', 82, null],
    ]);
  });
});

describe('layout — golden DB_Motor 33 byte (bảng P, TIA — OQ-161/OQ-400)', () => {
  it('iStart@0.0, qRun@2.0, tOn@4 (16B), cCount@20 (6B), sub@26 (7B), tổng 33', () => {
    const fbSub: FieldType = {
      kind: 'struct',
      name: 'FB_Sub',
      fields: [
        { name: 'a', type: elem('Int') },
        { name: 'q', type: elem('Bool') },
        { name: 'io', type: elem('Int') },
        { name: 's', type: elem('Bool') },
      ],
      sectionBreaks: ['q', 'io', 's'],
    };
    const l = layoutFbDb([
      [{ name: 'iStart', type: elem('Bool') }],
      [{ name: 'qRun', type: elem('Bool') }],
      [],
      [
        { name: 'tOn', type: stdStruct('TON') },
        { name: 'cCount', type: stdStruct('CTU') },
        { name: 'sub', type: fbSub },
      ],
    ]);
    expect(l.size).toBe(33);
    expect(l.fields.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null, f.size])).toEqual([
      ['iStart', 0, 0, 1],
      ['qRun', 2, 0, 1],
      ['tOn', 4, null, 16],
      ['cCount', 20, null, 6],
      ['sub', 26, null, 7],
    ]);
    // Đối chiếu OQ-161: sub.io @30.0, s @32.0 (tuyệt đối).
    const sub = l.fields.find((f) => f.name === 'sub');
    const byName = new Map((sub?.fields ?? []).map((f) => [f.name, f]));
    expect(byName.get('io')?.byteOffset).toBe(30);
    expect(byName.get('s')?.byteOffset).toBe(32);
    expect(byName.get('s')?.bitOffset).toBe(0);
  });
});

/**
 * Mô hình tham chiếu độc lập cho layout phẳng: viết lại từ chữ §3.4
 * (hai lượt — lượt 1 tính (căn, cỡ) từng field, lượt 2 đặt field theo
 * con trỏ (byte, bit) tường minh), không dùng chung code với layout.ts.
 * Chỉ dùng để đối chiếu trong property test; sự thật gốc là golden TIA.
 */
interface RefPlacement {
  name: string;
  byteOffset: number;
  bitOffset?: number;
  size: number;
}
function refSizeOf(t: FieldType): number {
  if (t.kind === 'elem') {
    if (t.type === 'Bool') return 1;
    const sizes: Record<string, number> = {
      Byte: 1, SInt: 1, USInt: 1, Word: 2, Int: 2, UInt: 2,
      DWord: 4, DInt: 4, UDInt: 4, Real: 4, Time: 4, LReal: 8,
    };
    const s = sizes[t.type];
    if (s === undefined) throw new Error(`ref: kiểu lạ ${t.type}`);
    return s;
  }
  if (t.kind === 'array') {
    const n = t.hi - t.lo + 1;
    if (t.elem.kind === 'struct') return n * refStructSize(t.elem);
    if (t.elem.kind === 'elem' && t.elem.type === 'Bool') {
      const b = Math.ceil(n / 8);
      return b % 2 === 1 ? b + 1 : b;
    }
    const e = refSizeOf(t.elem);
    const total = n * e;
    return total % 2 === 1 ? total + 1 : total;
  }
  return refStructSize(t);
}
function refStructSize(t: Extract<FieldType, { kind: 'struct' }>): number {
  const placed = refPlace(t.fields, 0);
  const end = placed.end;
  if (t.sectionBreaks !== undefined) return end;
  return end % 2 === 1 ? end + 1 : end;
}
function refPlace(
  fields: readonly FieldDecl[],
  base: number,
): { end: number; placements: RefPlacement[] } {
  let byte = base;
  let bit = -1; // -1 = không có byte Bool đang mở; 0..7 = bit kế tiếp
  const placements: RefPlacement[] = [];
  const closeBits = (): void => {
    if (bit >= 0) {
      byte += 1;
      bit = -1;
    }
  };
  const alignEven = (): void => {
    if (byte % 2 === 1) byte += 1;
  };
  // Nhóm section: tính từ field đầu của mỗi section (chỉ dùng cho struct
  // có sectionBreaks — truyền qua tham số riêng ở refPlaceSections).
  for (const field of fields) {
    const t = field.type;
    if (t.kind === 'elem' && t.type === 'Bool') {
      if (bit < 0) {
        bit = 0;
      }
      placements.push({ name: field.name, byteOffset: byte, bitOffset: bit, size: 1 });
      bit += 1;
      if (bit === 8) {
        byte += 1;
        bit = -1;
      }
    } else {
      closeBits();
      const size = refSizeOf(t);
      // Struct/array luôn bắt đầu chẵn (như layout.ts); kiểu ≥ 2 byte cũng vậy.
      if (t.kind !== 'elem' || size >= 2) alignEven();
      placements.push({ name: field.name, byteOffset: byte, size });
      byte += size;
    }
  }
  closeBits();
  return { end: byte, placements };
}

describe('layout — property vs mô hình tham chiếu (M5 §13.1, 1 nhóm)', () => {
  const arrayInt: FieldType = { kind: 'array', elem: elem('Int'), lo: 0, hi: 2 };
  const arrayBool: FieldType = { kind: 'array', elem: elem('Bool'), lo: 0, hi: 5 };
  const nestedStruct: FieldType = {
    kind: 'struct',
    fields: [
      { name: 'a', type: elem('Bool') },
      { name: 'b', type: elem('Word') },
    ],
  };
  const fieldTypeArb = fc.oneof(
    fc.constant(elem('Bool')),
    fc.constant(elem('Byte')),
    fc.constant(elem('Word')),
    fc.constant(elem('Int')),
    fc.constant(elem('DWord')),
    fc.constant(elem('Real')),
    fc.constant(elem('LReal')),
    fc.constant(elem('Time')),
    fc.constant(arrayInt),
    fc.constant(arrayBool),
    fc.constant(nestedStruct),
  );
  const structArb = fc
    .array(fieldTypeArb, { maxLength: 6 })
    .map((types) => types.map((type, i) => ({ name: `f${String(i)}`, type })));

  it('layoutStruct khớp mô hình tham chiếu (offset/bit/size + tổng chẵn)', () => {
    fc.assert(
      fc.property(structArb, (fields) => {
        const got = layoutStruct(fields);
        const ref = refPlace(fields, 0);
        const refSize = ref.end % 2 === 1 ? ref.end + 1 : ref.end;
        expect(got.size).toBe(refSize);
        expect(got.fields.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null, f.size])).toEqual(
          ref.placements.map((p) => [p.name, p.byteOffset, p.bitOffset ?? null, p.size]),
        );
      }),
      { seed: 20261203, numRuns: 200 },
    );
  });

  it('layoutDb khớp mô hình tham chiếu với tổng đúng nội dung (không làm tròn)', () => {
    fc.assert(
      fc.property(structArb, (fields) => {
        const got = layoutDb(fields);
        const ref = refPlace(fields, 0);
        expect(got.size).toBe(ref.end);
        expect(got.fields.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null, f.size])).toEqual(
          ref.placements.map((p) => [p.name, p.byteOffset, p.bitOffset ?? null, p.size]),
        );
      }),
      { seed: 20261203, numRuns: 200 },
    );
  });

  it('layoutFbDb: mỗi section bắt đầu chẵn, Bool không gói xuyên section, tổng đúng nội dung, tất định', () => {
    const flatArb = fc
      .array(fieldTypeArb, { maxLength: 8 })
      .map((types) => types.map((type, i) => ({ name: `f${String(i)}`, type })));
    const cutsArb = fc
      .tuple(
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 8 }),
      )
      .map(([a, b, c]) => [a, b, c].sort((x, y) => x - y));
    fc.assert(
      fc.property(fc.tuple(flatArb, cutsArb), ([fields, cuts]) => {
        const [c0 = 0, c1 = 0, c2 = 0] = cuts;
        const sections: FieldDecl[][] = [
          fields.slice(0, c0),
          fields.slice(c0, c1),
          fields.slice(c1, c2),
          fields.slice(c2),
        ];
        const a = layoutFbDb(sections);
        const b = layoutFbDb(sections);
        expect(a).toEqual(b);
        // Tổng = byte cuối nội dung (trừ DB rỗng).
        if (a.fields.length > 0) {
          const ends = a.fields.map(
            (f) => f.byteOffset + (f.type.kind === 'elem' && f.type.type === 'Bool' ? 1 : f.size),
          );
          expect(a.size).toBe(Math.max(...ends));
        } else {
          expect(a.size).toBe(0);
        }
        // Field đầu của mỗi section (trừ section đầu tiên có field) ở offset chẵn.
        let idx = 0;
        let seenNonEmpty = false;
        for (const sec of sections) {
          if (sec.length === 0) continue;
          const first = a.fields[idx];
          if (seenNonEmpty) {
            expect(first).toBeDefined();
            expect(first!.byteOffset % 2).toBe(0);
          }
          seenNonEmpty = true;
          idx += sec.length;
        }
        // Hai Bool ở hai section khác nhau không chung byte.
        const byName = new Map(a.fields.map((f) => [f.name, f]));
        const byteSection = new Map<number, number>();
        sections.forEach((sec, si) => {
          for (const decl of sec) {
            if (decl.type.kind === 'elem' && decl.type.type === 'Bool') {
              const f = byName.get(decl.name);
              if (f !== undefined) {
                const prev = byteSection.get(f.byteOffset);
                if (prev !== undefined) expect(prev).toBe(si);
                byteSection.set(f.byteOffset, si);
              }
            }
          }
        });
      }),
      { seed: 20261203, numRuns: 200 },
    );
  });
});
