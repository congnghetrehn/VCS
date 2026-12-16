// Test TagAddressMap / parsePlcRef / canonicalRef (OQ-137, OQ-142).
// Cross-test với `parseAddress` (P1.1) KHÔNG ở đây: dep-cruiser cấm
// runtime-iec import vendor-siemens — cross-test nằm ở
// `packages/vendor-siemens/src/scl/softplc.test.ts` (xem STATE §19 "Lệch").

import type { TagDef } from '@vcs/schemas';
import { describe, expect, it } from 'vitest';
import type { IrDb, IrField } from './ir.js';
import type { FieldInfo } from './layout.js';
import { layoutDb } from './layout.js';
import {
  buildTagAddressMap,
  canonicalRef,
  defaultTagValue,
  leavesFromFieldInfos,
  leavesFromIrFields,
  parsePlcRef,
  parseSymbolicAddress,
  symbolicAddress,
  symbolicDbsFromProgram,
  type SymbolicDbDef,
  type TagAddressMap,
} from './tagmap.js';

function tag(name: string, type: TagDef['type'], area: TagDef['area'], address: string): TagDef {
  return { name, type, area, address, controller: 'PLC1' };
}

const TAGS: TagDef[] = [
  tag('START_PB', 'Bool', 'I', '%I0.0'),
  tag('RUN_LAMP', 'Bool', 'Q', '%Q0.0'),
  tag('SPEED', 'Int', 'M', '%MW10'),
  tag('COUNT', 'DInt', 'M', '%MD20'),
  tag('DB1_VAL', 'Int', 'DB', 'DB1.DBW0'),
  tag('DB1_FLAG', 'Bool', 'DB', 'DB1.DBX2.0'),
];

const MAP: TagAddressMap = buildTagAddressMap(TAGS);

describe('buildTagAddressMap', () => {
  it('map đủ dạng I/Q/M/DB, giữ nguyên case tên tag', () => {
    expect(MAP.get('START_PB')).toEqual({ area: 'I', byte: 0, bit: 0, type: 'Bool' });
    expect(MAP.get('RUN_LAMP')).toEqual({ area: 'Q', byte: 0, bit: 0, type: 'Bool' });
    expect(MAP.get('SPEED')).toEqual({ area: 'M', byte: 10, type: 'Int' });
    expect(MAP.get('COUNT')).toEqual({ area: 'M', byte: 20, type: 'DInt' });
    expect(MAP.get('DB1_VAL')).toEqual({ area: 'DB', byte: 0, db: 1, type: 'Int' });
    expect(MAP.get('DB1_FLAG')).toEqual({ area: 'DB', byte: 2, bit: 0, db: 1, type: 'Bool' });
  });

  it('dùng kiểu khai báo của tag, không diễn giải lại theo OQ-110', () => {
    const map = buildTagAddressMap([tag('X', 'Real', 'M', '%MD30')]);
    expect(map.get('X')).toEqual({ area: 'M', byte: 30, type: 'Real' });
  });

  it('tên tag trùng → throw ồn ào', () => {
    expect(() => buildTagAddressMap([tag('A', 'Bool', 'I', '%I0.0'), tag('A', 'Bool', 'I', '%I0.1')])).toThrow(
      /trùng tên tag 'A'/,
    );
  });

  it("sym: → throw (chưa hỗ trợ, P5.7)", () => {
    expect(() => buildTagAddressMap([tag('S', 'Bool', 'I', 'sym:foo')])).toThrow(/sym:/);
  });
});

describe('parsePlcRef', () => {
  it('đủ dạng abs: bit/byte/word/dword/lreal', () => {
    expect(parsePlcRef('%I0.0', MAP)).toEqual({ k: 'abs', area: 'I', byte: 0, bit: 0, width: 8, type: 'Bool' });
    expect(parsePlcRef('%MW10', MAP)).toEqual({ k: 'abs', area: 'M', byte: 10, width: 16, type: 'Int' });
    expect(parsePlcRef('%MD0', MAP)).toEqual({ k: 'abs', area: 'M', byte: 0, width: 32, type: 'DInt' });
    expect(parsePlcRef('%Q0.0', MAP)).toEqual({ k: 'abs', area: 'Q', byte: 0, bit: 0, width: 8, type: 'Bool' });
    expect(parsePlcRef('%ML10', MAP)).toEqual({ k: 'abs', area: 'M', byte: 10, width: 64, type: 'LReal' });
    expect(parsePlcRef('I0.1', MAP)).toEqual({ k: 'abs', area: 'I', byte: 0, bit: 1, width: 8, type: 'Bool' });
  });

  it('đủ dạng absDb', () => {
    expect(parsePlcRef('DB1.DBW4', MAP)).toEqual({ k: 'absDb', db: 1, byte: 4, width: 16, type: 'Int' });
    expect(parsePlcRef('DB1.DBX0.0', MAP)).toEqual({ k: 'absDb', db: 1, byte: 0, bit: 0, width: 8, type: 'Bool' });
    expect(parsePlcRef('DB1.DBL4', MAP)).toEqual({ k: 'absDb', db: 1, byte: 4, width: 64, type: 'LReal' });
  });

  it('dbField: "DB".field[.sub]', () => {
    expect(parsePlcRef('"DB_X".run', MAP)).toEqual({ k: 'dbField', db: 'DB_X', path: ['run'] });
    expect(parsePlcRef('"DB_X".motor.speed', MAP)).toEqual({
      k: 'dbField',
      db: 'DB_X',
      path: ['motor', 'speed'],
    });
  });

  it('tên tag symbolic → {k: tag} (kể cả tên bắt đầu bằng DB như DB1_VAL)', () => {
    expect(parsePlcRef('START_PB', MAP)).toEqual({ k: 'tag', name: 'START_PB' });
    // Hồi quy: 'DB1_VAL' bắt đầu bằng 'DB' nhưng là tag, không phải ref DB.
    expect(parsePlcRef('DB1_VAL', MAP)).toEqual({ k: 'tag', name: 'DB1_VAL' });
    expect(parsePlcRef('DB1_FLAG', MAP)).toEqual({ k: 'tag', name: 'DB1_FLAG' });
  });

  it('#name / sym: / sai cú pháp / không tìm thấy → RangeError nêu ref', () => {
    expect(() => parsePlcRef('#foo', MAP)).toThrow(RangeError);
    expect(() => parsePlcRef('sym:foo', MAP)).toThrow(RangeError);
    expect(() => parsePlcRef('', MAP)).toThrow(RangeError);
    expect(() => parsePlcRef('NO_SUCH_TAG', MAP)).toThrow(RangeError);
    expect(() => parsePlcRef('"DB_X"', MAP)).toThrow(RangeError);
    expect(() => parsePlcRef('%X0.0', MAP)).toThrow(RangeError);
  });

  it('chữ thường + khoảng trắng thừa được chuẩn hóa', () => {
    expect(parsePlcRef('  %mw10 ', MAP)).toEqual({ k: 'abs', area: 'M', byte: 10, width: 16, type: 'Int' });
    expect(parsePlcRef('db1.dbw4', MAP)).toEqual({ k: 'absDb', db: 1, byte: 4, width: 16, type: 'Int' });
  });
});

describe('canonicalRef (OQ-142)', () => {
  it('%MB10 ≠ %MW10 (khác width là khác force)', () => {
    expect(canonicalRef(parsePlcRef('%MB10', MAP), MAP)).toBe('%MB10');
    expect(canonicalRef(parsePlcRef('%MW10', MAP), MAP)).toBe('%MW10');
  });

  it('tag → dạng abs tương ứng', () => {
    expect(canonicalRef(parsePlcRef('START_PB', MAP), MAP)).toBe('%I0.0');
    expect(canonicalRef(parsePlcRef('SPEED', MAP), MAP)).toBe('%MW10');
    expect(canonicalRef(parsePlcRef('DB1_VAL', MAP), MAP)).toBe('DB1.DBW0');
    expect(canonicalRef(parsePlcRef('DB1_FLAG', MAP), MAP)).toBe('DB1.DBX2.0');
  });

  it('dbField giữ nguyên dạng "DB".field', () => {
    expect(canonicalRef(parsePlcRef('"DB_X".motor.speed', MAP), MAP)).toBe('"DB_X".motor.speed');
  });

  it('bit chuẩn hóa về %I0.0 (không kèm width)', () => {
    expect(canonicalRef(parsePlcRef('%I0.0', MAP), MAP)).toBe('%I0.0');
    expect(canonicalRef(parsePlcRef('DB1.DBX0.0', MAP), MAP)).toBe('DB1.DBX0.0');
  });
});

describe('defaultTagValue', () => {
  it('Bool → false, còn lại → 0', () => {
    expect(defaultTagValue('Bool')).toBe(false);
    expect(defaultTagValue('Int')).toBe(0);
    expect(defaultTagValue('Real')).toBe(0);
  });
});

describe('parsePlcRef — đường lỗi + dạng DB/LReal', () => {
  it('địa chỉ bit thiếu .bit → throw; vùng không biết → throw', () => {
    expect(() => parsePlcRef('%IX0', MAP)).toThrow();
    expect(() => parsePlcRef('%XB0', MAP)).toThrow();
    expect(() => parsePlcRef('%I0.8', MAP)).toThrow();
  });

  it('thiếu dấu " đóng tên DB → throw', () => {
    expect(() => parsePlcRef('"DB_M.motor', MAP)).toThrow(/"/);
  });

  it('%ML10 → LReal 64-bit; DB1.DBX0.0 → bit trong DB', () => {
    expect(parsePlcRef('%ML10', MAP)).toEqual({
      k: 'abs',
      area: 'M',
      byte: 10,
      width: 64,
      type: 'LReal',
    });
    expect(parsePlcRef('DB1.DBX0.0', MAP)).toEqual({
      k: 'absDb',
      db: 1,
      byte: 0,
      bit: 0,
      width: 8,
      type: 'Bool',
    });
  });

  it('canonicalRef: bit → %I0.0; DB bit → DB1.DBX2.0; tag DB → absDb', () => {
    expect(canonicalRef(parsePlcRef('%I0.0', MAP), MAP)).toBe('%I0.0');
    expect(canonicalRef(parsePlcRef('DB1.DBX2.0', MAP), MAP)).toBe('DB1.DBX2.0');
    expect(canonicalRef(parsePlcRef('DB1_VAL', MAP), MAP)).toBe('DB1.DBW0');
    expect(canonicalRef(parsePlcRef('DB1_FLAG', MAP), MAP)).toBe('DB1.DBX2.0');
  });
});

describe('symbolicAddress / parseSymbolicAddress (P5.7, C2)', () => {
  it('sym:"DB"."a"."b"', () => {
    expect(symbolicAddress('DB_Motor_Inst', ['Start'])).toBe('sym:"DB_Motor_Inst"."Start"');
    expect(symbolicAddress('DB_Config', ['Motor', 'Speed'])).toBe('sym:"DB_Config"."Motor"."Speed"');
  });

  it('parse: dung -> [DB, ...path]; sai cu phap -> undefined; khong phai sym: -> undefined', () => {
    expect(parseSymbolicAddress('sym:"DB_A"."Go"')).toEqual(['DB_A', 'Go']);
    expect(parseSymbolicAddress('sym:"DB_A"."M"."S"')).toEqual(['DB_A', 'M', 'S']);
    expect(parseSymbolicAddress('SYM:"DB_A"."Go"')).toEqual(['DB_A', 'Go']);
    expect(parseSymbolicAddress('sym:foo')).toBeUndefined();
    expect(parseSymbolicAddress('sym:"DB_A"')).toEqual(['DB_A']);
    expect(parseSymbolicAddress('sym:"DB_A".')).toBeUndefined();
    expect(parseSymbolicAddress('sym:"DB_A"."Go')).toBeUndefined();
    expect(parseSymbolicAddress('DB1.DBW0')).toBeUndefined();
    expect(parseSymbolicAddress('')).toBeUndefined();
  });

  it('ten chua dau . trong ngoac kep duoc giu nguyen', () => {
    expect(parseSymbolicAddress('sym:"DB_A"."a.b"')).toEqual(['DB_A', 'a.b']);
  });
});

describe('leavesFromFieldInfos (P5.7, C2)', () => {
  it('struct long: path dotted, offset tuyet doi', () => {
    const laid = layoutDb([
      { name: 'Motor', type: { kind: 'struct', name: 'UDT_Motor', fields: [
        { name: 'Cmd_Start', type: { kind: 'elem', type: 'Bool' } },
        { name: 'Cmd_Stop', type: { kind: 'elem', type: 'Bool' } },
        { name: 'Speed', type: { kind: 'elem', type: 'Real' } },
      ] } },
      { name: 'Count', type: { kind: 'elem', type: 'DInt' } },
    ]);
    // Real chi can offset CHAN (M1 §3.4 quy tac 3) — khong can 4 byte:
    // Speed @2 (khong phai @4), Count @6, DB size 10 (khong phai 16).
    expect(leavesFromFieldInfos(laid.fields, []).map((l) => [l.path.join('.'), l.byteOffset, l.bitOffset ?? null, l.type])).toEqual([
      ['Motor.Cmd_Start', 0, 0, 'Bool'],
      ['Motor.Cmd_Stop', 0, 1, 'Bool'],
      ['Motor.Speed', 2, null, 'Real'],
      ['Count', 6, null, 'DInt'],
    ]);
  });

  it('array Int + array Bool: chi so theo lo, Bool goi bit', () => {
    const laid = layoutDb([
      { name: 'Samples', type: { kind: 'array', elem: { kind: 'elem', type: 'Int' }, lo: 0, hi: 2 } },
      { name: 'Flags', type: { kind: 'array', elem: { kind: 'elem', type: 'Bool' }, lo: 1, hi: 3 } },
    ]);
    expect(leavesFromFieldInfos(laid.fields, []).map((l) => [l.path.join('.'), l.byteOffset, l.bitOffset ?? null])).toEqual([
      ['Samples[0]', 0, null],
      ['Samples[1]', 2, null],
      ['Samples[2]', 4, null],
      ['Flags[1]', 6, 0],
      ['Flags[2]', 6, 1],
      ['Flags[3]', 6, 2],
    ]);
  });
});

describe('leavesFromIrFields (P5.7, C2)', () => {
  it('struct: offset long cong don theo struct cha', () => {
    const fields: IrField[] = [
      {
        name: 'Motor',
        type: { kind: 'struct', fields: [
          { name: 'Cmd_Start', type: 'Bool', byteOffset: 0, bitOffset: 0, size: 1 },
          { name: 'Speed', type: 'Real', byteOffset: 4, size: 4 },
        ] },
        byteOffset: 0,
        size: 8,
      },
      { name: 'Count', type: 'DInt', byteOffset: 8, size: 4 },
    ];
    expect(leavesFromIrFields(fields, [], 0).map((l) => [l.path.join('.'), l.byteOffset, l.bitOffset ?? null, l.type])).toEqual([
      ['Motor.Cmd_Start', 0, 0, 'Bool'],
      ['Motor.Speed', 4, null, 'Real'],
      ['Count', 8, null, 'DInt'],
    ]);
  });

  it('array Int [1..2]: chi so hien thi theo lo, offset theo phan tu', () => {
    const fields: IrField[] = [
      { name: 'Samples', type: { kind: 'array', elem: 'Int', lo: 1, hi: 2 }, byteOffset: 0, size: 4 },
    ];
    expect(leavesFromIrFields(fields, [], 0).map((l) => [l.path.join('.'), l.byteOffset])).toEqual([
      ['Samples[1]', 0],
      ['Samples[2]', 2],
    ]);
  });
});

describe('buildTagAddressMap — sym: (P5.7, C2)', () => {
  const REGISTRY: SymbolicDbDef[] = [
    {
      name: 'DB_Motor_Inst',
      number: 3,
      leaves: [
        { path: ['Start'], byteOffset: 0, bitOffset: 0, type: 'Bool' },
        { path: ['Running'], byteOffset: 2, bitOffset: 0, type: 'Bool' },
        { path: ['Speed'], byteOffset: 4, type: 'Real' },
      ],
    },
  ];

  it('tag sym: duoc phan giai qua registry (offset model)', () => {
    const map = buildTagAddressMap(
      [
        tag('DB_Motor_Inst.Start', 'Bool', 'DB', 'sym:"DB_Motor_Inst"."Start"'),
        tag('DB_Motor_Inst.Running', 'Bool', 'DB', 'sym:"DB_Motor_Inst"."Running"'),
        tag('DB_Motor_Inst.Speed', 'Real', 'DB', 'sym:"DB_Motor_Inst"."Speed"'),
      ],
      { symbolicDbs: REGISTRY },
    );
    expect(map.get('DB_Motor_Inst.Start')).toEqual({ area: 'DB', byte: 0, bit: 0, db: 3, type: 'Bool' });
    expect(map.get('DB_Motor_Inst.Running')).toEqual({ area: 'DB', byte: 2, bit: 0, db: 3, type: 'Bool' });
    expect(map.get('DB_Motor_Inst.Speed')).toEqual({ area: 'DB', byte: 4, db: 3, type: 'Real' });
  });

  it('sym: khong co trong registry -> throw (khong doan offset)', () => {
    expect(() =>
      buildTagAddressMap([tag('X', 'Bool', 'DB', 'sym:"DB_NoSuch"."Go"')], { symbolicDbs: REGISTRY }),
    ).toThrow(/không có trong registry/);
    expect(() =>
      buildTagAddressMap([tag('X', 'Bool', 'DB', 'sym:"DB_Motor_Inst"."Go"')], { symbolicDbs: REGISTRY }),
    ).toThrow(/không có trong registry/);
  });

  it('sym: khong co registry -> throw; sym: sai cu phap -> throw', () => {
    expect(() =>
      buildTagAddressMap([tag('X', 'Bool', 'DB', 'sym:"DB_Motor_Inst"."Start"')]),
    ).toThrow(/không có trong registry/);
    expect(() =>
      buildTagAddressMap([tag('X', 'Bool', 'DB', 'sym:foo')], { symbolicDbs: REGISTRY }),
    ).toThrow(/sai cú pháp/);
  });

  it('tag tuyet doi van nhu cu khi co registry', () => {
    const map = buildTagAddressMap([tag('A', 'Bool', 'I', '%I0.0')], { symbolicDbs: REGISTRY });
    expect(map.get('A')).toEqual({ area: 'I', byte: 0, bit: 0, type: 'Bool' });
  });
});

describe('parsePlcRef — sym: (P5.7, C2)', () => {
  const REGISTRY: SymbolicDbDef[] = [
    {
      name: 'DB_Motor_Inst',
      number: 3,
      leaves: [{ path: ['Start'], byteOffset: 0, bitOffset: 0, type: 'Bool' }],
    },
  ];
  const SYM_MAP = buildTagAddressMap(
    [tag('DB_Motor_Inst.Start', 'Bool', 'DB', 'sym:"DB_Motor_Inst"."Start"')],
    { symbolicDbs: REGISTRY },
  );

  it('sym:"DB"."field" -> {k: tag} theo ten dotted', () => {
    expect(parsePlcRef('sym:"DB_Motor_Inst"."Start"', SYM_MAP)).toEqual({
      k: 'tag',
      name: 'DB_Motor_Inst.Start',
    });
  });

  it('khong phan biet hoa/thuong khi tra ten', () => {
    expect(parsePlcRef('sym:"db_motor_inst"."start"', SYM_MAP)).toEqual({
      k: 'tag',
      name: 'DB_Motor_Inst.Start',
    });
  });

  it('sym: khong co tag tuong ung -> RangeError', () => {
    expect(() => parsePlcRef('sym:"DB_Motor_Inst"."Stop"', SYM_MAP)).toThrow(RangeError);
    expect(() => parsePlcRef('sym:foo', SYM_MAP)).toThrow(RangeError);
  });

  it('canonicalRef: tag sym: -> DB3.DBX0.0', () => {
    expect(canonicalRef(parsePlcRef('sym:"DB_Motor_Inst"."Start"', SYM_MAP), SYM_MAP)).toBe('DB3.DBX0.0');
  });
});

describe('symbolicDbsFromProgram (P5.7, C2)', () => {
  it('DB -> def (ten, so TIA, leaves tu IrField)', () => {
    const program = {
      dbs: [
        {
          id: 'DB_Config',
          name: 'DB_Config',
          fields: [
            { name: 'Flag', type: 'Bool', byteOffset: 0, bitOffset: 0, size: 1 },
            { name: 'Val', type: 'Real', byteOffset: 4, size: 4 },
          ],
          size: 8,
        } as IrDb,
      ],
    };
    const defs = symbolicDbsFromProgram(program, new Map([['db_config', 1]]));
    expect(defs).toEqual([
      {
        name: 'DB_Config',
        number: 1,
        leaves: [
          { path: ['Flag'], byteOffset: 0, bitOffset: 0, type: 'Bool' },
          { path: ['Val'], byteOffset: 4, type: 'Real' },
        ],
      },
    ]);
  });

  it('DB khong co so trong map -> throw', () => {
    const program = { dbs: [{ id: 'DB_X', name: 'DB_X', fields: [], size: 0 } as IrDb] };
    expect(() => symbolicDbsFromProgram(program, new Map())).toThrow(/không có số/);
  });
});

describe('leavesFrom* mang long (P5.7, C2)', () => {
  it('leavesFromFieldInfos: Array[0..1] of Array[0..1] of Int', () => {
    const inner: FieldInfo = {
      name: 'Grid',
      type: { kind: 'array', elem: { kind: 'elem', type: 'Int' }, lo: 0, hi: 1 },
      byteOffset: 0,
      size: 4,
      elem: { name: 'Grid', type: { kind: 'elem', type: 'Int' }, byteOffset: 0, size: 2 },
      count: 2,
    };
    const fields: FieldInfo[] = [
      { name: 'Grid', type: { kind: 'array', elem: { kind: 'array', elem: { kind: 'elem', type: 'Int' }, lo: 0, hi: 1 }, lo: 0, hi: 1 }, byteOffset: 0, size: 8, elem: inner, count: 2 },
    ];
    expect(leavesFromFieldInfos(fields, []).map((l) => [l.path.join('.'), l.byteOffset, l.type])).toEqual([
      ['Grid[0][0]', 0, 'Int'],
      ['Grid[0][1]', 2, 'Int'],
      ['Grid[1][0]', 4, 'Int'],
      ['Grid[1][1]', 6, 'Int'],
    ]);
  });

  it('leavesFromIrFields: Array[0..1] of Array[0..1] of Int', () => {
    const fields: IrField[] = [
      { name: 'Grid', type: { kind: 'array', elem: { kind: 'array', elem: 'Int', lo: 0, hi: 1 }, lo: 0, hi: 1 }, byteOffset: 0, size: 8 },
    ];
    expect(leavesFromIrFields(fields, [], 0).map((l) => [l.path.join('.'), l.byteOffset, l.type])).toEqual([
      ['Grid[0][0]', 0, 'Int'],
      ['Grid[0][1]', 2, 'Int'],
      ['Grid[1][0]', 4, 'Int'],
      ['Grid[1][1]', 6, 'Int'],
    ]);
  });
});
