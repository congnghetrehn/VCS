// Test mã hóa kiểu ↔ thanh ghi — @vcs/comms (M4 §6.2, §13.1: golden ≥ 40).
// Golden tính tay: ABCD = big-endian chuẩn; CDAB = đổi cặp word;
// BADC = đổi byte trong word; DCBA = đảo toàn bộ byte.
// UDInt 0x12345678: ABCD [0x1234,0x5678], CDAB [0x5678,0x1234],
// BADC [0x3412,0x7856], DCBA [0x7856,0x3412].
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  decodeValueFromRegisters,
  encodeValueToRegisters,
  registersForType,
  type ByteOrder,
} from './encoding.js';
import { ModbusEncodingError } from './errors.js';

const ORDERS: readonly ByteOrder[] = ['ABCD', 'CDAB', 'BADC', 'DCBA'];

describe('thanh ghi đơn (không chịu byteOrder)', () => {
  it('Byte 0xAB → [0x00AB]; USInt 255 → [0x00FF]', () => {
    expect(encodeValueToRegisters('Byte', 0xab, 'ABCD')).toEqual([0x00ab]);
    expect(encodeValueToRegisters('USInt', 255, 'DCBA')).toEqual([0x00ff]);
  });

  it('SInt -1 → [0x00FF]; -128 → [0x0080]; 127 → [0x007F]', () => {
    expect(encodeValueToRegisters('SInt', -1, 'ABCD')).toEqual([0x00ff]);
    expect(encodeValueToRegisters('SInt', -128, 'ABCD')).toEqual([0x0080]);
    expect(encodeValueToRegisters('SInt', 127, 'ABCD')).toEqual([0x007f]);
  });

  it('Word 0xABCD; UInt 65535; Int 32767/-32768', () => {
    expect(encodeValueToRegisters('Word', 0xabcd, 'CDAB')).toEqual([0xabcd]);
    expect(encodeValueToRegisters('UInt', 65535, 'BADC')).toEqual([0xffff]);
    expect(encodeValueToRegisters('Int', 32767, 'ABCD')).toEqual([0x7fff]);
    expect(encodeValueToRegisters('Int', -32768, 'ABCD')).toEqual([0x8000]);
  });

  it('giải mã 1 thanh ghi: SInt/Int dấu đúng', () => {
    expect(decodeValueFromRegisters('SInt', [0x00ff], 'ABCD')).toBe(-1);
    expect(decodeValueFromRegisters('SInt', [0x0080], 'ABCD')).toBe(-128);
    expect(decodeValueFromRegisters('Int', [0x8000], 'ABCD')).toBe(-32768);
    expect(decodeValueFromRegisters('Byte', [0x00ab], 'ABCD')).toBe(0xab);
  });

  it('1 thanh ghi: byteOrder không đổi kết quả (mọi thứ tự)', () => {
    for (const order of ORDERS) {
      expect(encodeValueToRegisters('Int', -2, order)).toEqual([0xfffe]);
    }
  });
});

describe('UDInt 0x12345678 × byteOrder', () => {
  it.each([
    ['ABCD', [0x1234, 0x5678]],
    ['CDAB', [0x5678, 0x1234]],
    ['BADC', [0x3412, 0x7856]],
    ['DCBA', [0x7856, 0x3412]],
  ] as Array<[ByteOrder, number[]]>)('%s → %s', (order, regs) => {
    expect(encodeValueToRegisters('UDInt', 0x12345678, order)).toEqual(regs);
    expect(decodeValueFromRegisters('UDInt', regs, order)).toBe(0x12345678);
  });
});

describe('DInt -70000 × byteOrder', () => {
  // -70000 = 0xFFFEEE90 (BE: FF FE EE 90).
  it.each([
    ['ABCD', [0xfffe, 0xee90]],
    ['CDAB', [0xee90, 0xfffe]],
    ['BADC', [0xfeff, 0x90ee]],
    ['DCBA', [0x90ee, 0xfeff]],
  ] as Array<[ByteOrder, number[]]>)('%s → %s', (order, regs) => {
    expect(encodeValueToRegisters('DInt', -70000, order)).toEqual(regs);
    expect(decodeValueFromRegisters('DInt', regs, order)).toBe(-70000);
  });

  it('DInt -1 → [0xFFFF, 0xFFFF] mọi thứ tự', () => {
    for (const order of ORDERS) {
      expect(encodeValueToRegisters('DInt', -1, order)).toEqual([0xffff, 0xffff]);
    }
  });
});

describe('Real 1.5 × byteOrder', () => {
  // float32 1.5 = 0x3FC00000.
  it.each([
    ['ABCD', [0x3fc0, 0x0000]],
    ['CDAB', [0x0000, 0x3fc0]],
    ['BADC', [0xc03f, 0x0000]],
    ['DCBA', [0x0000, 0xc03f]],
  ] as Array<[ByteOrder, number[]]>)('%s → %s', (order, regs) => {
    expect(encodeValueToRegisters('Real', 1.5, order)).toEqual(regs);
    expect(decodeValueFromRegisters('Real', regs, order)).toBe(1.5);
  });
});

describe('Real biên: NaN, ±Inf, -0', () => {
  it('NaN → 0x7FC00000 (canonical), giải mã → NaN', () => {
    expect(encodeValueToRegisters('Real', Number.NaN, 'ABCD')).toEqual([0x7fc0, 0x0000]);
    expect(decodeValueFromRegisters('Real', [0x7fc0, 0x0000], 'ABCD')).toSatisfy((v: unknown) =>
      typeof v === 'number' ? Number.isNaN(v) : false,
    );
  });

  it('+Inf → 0x7F800000; -Inf → 0xFF800000', () => {
    expect(encodeValueToRegisters('Real', Number.POSITIVE_INFINITY, 'ABCD')).toEqual([0x7f80, 0x0000]);
    expect(encodeValueToRegisters('Real', Number.NEGATIVE_INFINITY, 'ABCD')).toEqual([0xff80, 0x0000]);
    expect(decodeValueFromRegisters('Real', [0x7f80, 0x0000], 'ABCD')).toBe(Number.POSITIVE_INFINITY);
  });

  it('-0.0 giữ bit dấu: 0x80000000', () => {
    expect(encodeValueToRegisters('Real', -0, 'ABCD')).toEqual([0x8000, 0x0000]);
    expect(Object.is(decodeValueFromRegisters('Real', [0x8000, 0x0000], 'ABCD'), -0)).toBe(true);
  });
});

describe('LReal × byteOrder', () => {
  // float64 1.5 = 0x3FF8000000000000.
  it.each([
    ['ABCD', [0x3ff8, 0x0000, 0x0000, 0x0000]],
    ['CDAB', [0x0000, 0x3ff8, 0x0000, 0x0000]],
    ['BADC', [0xf83f, 0x0000, 0x0000, 0x0000]],
    ['DCBA', [0x0000, 0x0000, 0x0000, 0xf83f]],
  ] as Array<[ByteOrder, number[]]>)('1.5 %s → %s', (order, regs) => {
    expect(encodeValueToRegisters('LReal', 1.5, order)).toEqual(regs);
    expect(decodeValueFromRegisters('LReal', regs, order)).toBe(1.5);
  });

  it('LReal -1.0: ABCD [0xBFF0,0,0,0]; DCBA [0,0,0,0xF0BF]', () => {
    expect(encodeValueToRegisters('LReal', -1, 'ABCD')).toEqual([0xbff0, 0, 0, 0]);
    expect(encodeValueToRegisters('LReal', -1, 'DCBA')).toEqual([0, 0, 0, 0xf0bf]);
    expect(decodeValueFromRegisters('LReal', [0xbff0, 0, 0, 0], 'ABCD')).toBe(-1);
  });

  it('LReal NaN round-trip', () => {
    const regs = encodeValueToRegisters('LReal', Number.NaN, 'ABCD');
    expect(decodeValueFromRegisters('LReal', regs, 'ABCD')).toSatisfy((v: unknown) =>
      typeof v === 'number' ? Number.isNaN(v) : false,
    );
  });
});

describe('DWord / Time', () => {
  it('DWord 4294967295 → [0xFFFF, 0xFFFF]; 0 → [0, 0]', () => {
    expect(encodeValueToRegisters('DWord', 4294967295, 'ABCD')).toEqual([0xffff, 0xffff]);
    expect(encodeValueToRegisters('DWord', 0, 'ABCD')).toEqual([0, 0]);
    expect(decodeValueFromRegisters('UDInt', [0xffff, 0xffff], 'ABCD')).toBe(4294967295);
  });

  it('Time 5000 ms → [0x0000, 0x1388] (DInt)', () => {
    expect(encodeValueToRegisters('Time', 5000, 'ABCD')).toEqual([0x0000, 0x1388]);
    expect(decodeValueFromRegisters('Time', [0x0000, 0x1388], 'ABCD')).toBe(5000);
  });

  it('Time biên: 0 → [0, 0]; 2147483647 → [0x7FFF, 0xFFFF]', () => {
    expect(encodeValueToRegisters('Time', 0, 'ABCD')).toEqual([0, 0]);
    expect(encodeValueToRegisters('Time', 2147483647, 'ABCD')).toEqual([0x7fff, 0xffff]);
    expect(decodeValueFromRegisters('Time', [0x7fff, 0xffff], 'ABCD')).toBe(2147483647);
  });
});

describe('giá trị 0 và Real/LReal khác', () => {
  it('Byte/USInt/SInt 0 → [0]', () => {
    expect(encodeValueToRegisters('Byte', 0, 'ABCD')).toEqual([0]);
    expect(encodeValueToRegisters('USInt', 0, 'DCBA')).toEqual([0]);
    expect(encodeValueToRegisters('SInt', 0, 'BADC')).toEqual([0]);
  });

  it('UDInt 0 → [0, 0] mọi byteOrder', () => {
    for (const order of ORDERS) {
      expect(encodeValueToRegisters('UDInt', 0, order)).toEqual([0, 0]);
    }
  });

  it('Real 0.5 → [0x3F00, 0x0000]; Real -2.5 → [0xC020, 0x0000]', () => {
    expect(encodeValueToRegisters('Real', 0.5, 'ABCD')).toEqual([0x3f00, 0x0000]);
    expect(encodeValueToRegisters('Real', -2.5, 'ABCD')).toEqual([0xc020, 0x0000]);
    expect(decodeValueFromRegisters('Real', [0x3f00, 0x0000], 'ABCD')).toBe(0.5);
  });

  it('LReal 0.5 CDAB: float64 0x3FE0… → [0x0000, 0x3FE0, 0x0000, 0x0000]', () => {
    expect(encodeValueToRegisters('LReal', 0.5, 'CDAB')).toEqual([0x0000, 0x3fe0, 0x0000, 0x0000]);
    expect(decodeValueFromRegisters('LReal', [0x0000, 0x3fe0, 0x0000, 0x0000], 'CDAB')).toBe(0.5);
  });

  it('LReal 0.0 → [0, 0, 0, 0] mọi byteOrder', () => {
    for (const order of ORDERS) {
      expect(encodeValueToRegisters('LReal', 0, order)).toEqual([0, 0, 0, 0]);
    }
  });
});

describe('lỗi mã hóa', () => {
  /** Mã lỗi nằm ở (err as ModbusEncodingError).code, không nằm trong message. */
  function expectModbusError(fn: () => unknown, code: 'COM-E012' | 'RANGE'): void {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(ModbusEncodingError);
      expect((e as ModbusEncodingError).code).toBe(code);
      return;
    }
    throw new Error(`hàm phải ném ModbusEncodingError ${code}`);
  }

  it("String → COM-E012 (mã hóa, giải mã và registersForType)", () => {
    expectModbusError(() => encodeValueToRegisters('String', 'abc', 'ABCD'), 'COM-E012');
    expectModbusError(() => decodeValueFromRegisters('String', [0], 'ABCD'), 'COM-E012');
    expectModbusError(() => registersForType('String'), 'COM-E012');
  });

  it("Bool → lỗi rõ (dùng bit, không dùng thanh ghi)", () => {
    expect(() => encodeValueToRegisters('Bool', true, 'ABCD')).toThrow(/bit/);
    expect(() => decodeValueFromRegisters('Bool', [1], 'ABCD')).toThrow(/bit/);
    expect(registersForType('Bool')).toBe(0);
  });

  it('ngoài khoảng kiểu → RANGE: Int 40000, UDInt -1, Time -5, SInt 200', () => {
    expectModbusError(() => encodeValueToRegisters('Int', 40000, 'ABCD'), 'RANGE');
    expectModbusError(() => encodeValueToRegisters('UDInt', -1, 'ABCD'), 'RANGE');
    expectModbusError(() => encodeValueToRegisters('Time', -5, 'ABCD'), 'RANGE');
    expectModbusError(() => encodeValueToRegisters('SInt', 200, 'ABCD'), 'RANGE');
  });

  it('giá trị không phải số cho kiểu số → RANGE', () => {
    expectModbusError(() => encodeValueToRegisters('Int', 'x', 'ABCD'), 'RANGE');
    expectModbusError(() => encodeValueToRegisters('Real', true, 'ABCD'), 'RANGE');
  });

  it('sai số thanh ghi / thanh ghi ngoài 0..65535 → RANGE', () => {
    expectModbusError(() => decodeValueFromRegisters('DInt', [1], 'ABCD'), 'RANGE');
    expectModbusError(() => decodeValueFromRegisters('Int', [1, 2], 'ABCD'), 'RANGE');
    expectModbusError(() => decodeValueFromRegisters('Int', [65536], 'ABCD'), 'RANGE');
    expectModbusError(() => decodeValueFromRegisters('Int', [-1], 'ABCD'), 'RANGE');
  });
});

describe('round-trip (property)', () => {
  it('Int/DInt/UDInt × byteOrder', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: -32768, max: 32767 }), fc.integer({ min: -2147483648, max: 2147483647 })),
        fc.constantFrom(...ORDERS),
        (v, order) => {
          const type = v >= -32768 && v <= 32767 ? 'Int' : 'DInt';
          expect(decodeValueFromRegisters(type, encodeValueToRegisters(type, v, order), order)).toBe(v);
        },
      ),
    );
  });

  it('Real × byteOrder (so với fround)', () => {
    fc.assert(
      fc.property(fc.float(), fc.constantFrom(...ORDERS), (v, order) => {
        const back = decodeValueFromRegisters('Real', encodeValueToRegisters('Real', v, order), order);
        expect(Object.is(back, Math.fround(v))).toBe(true);
      }),
    );
  });
});
