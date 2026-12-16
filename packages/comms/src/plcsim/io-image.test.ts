// Test ảnh I/O theo vùng byte (M5 §6.3, P5.2): parse địa chỉ, mã hóa BE,
// diff đoạn đổi. Cross-test với `parsePlcRef`/`MemoryArea` của runtime-iec
// (bản gốc M1) để bắt lệch giữa bản sao ở comms và nguồn sự thật.
import { describe, expect, it } from 'vitest';
import { MemoryArea, buildTagAddressMap, parsePlcRef } from '@vcs/runtime-iec';
import type { DataType } from '@vcs/schemas';
import {
  computeImageDiff,
  decodeTagFromImage,
  encodeTagToImage,
  imageAddressFits,
  imageTypeSizeBytes,
  parseImageAddress,
} from './io-image.js';

const EMPTY_MAP = buildTagAddressMap([]);

describe('parseImageAddress', () => {
  it.each([
    ['%I0.0', { area: 'I', byte: 0, bit: 0, width: 8 }],
    ['%I0.7', { area: 'I', byte: 0, bit: 7, width: 8 }],
    ['%Q12.3', { area: 'Q', byte: 12, bit: 3, width: 8 }],
    ['%IB0', { area: 'I', byte: 0, bit: undefined, width: 8 }],
    ['%IW4', { area: 'I', byte: 4, bit: undefined, width: 16 }],
    ['%QD8', { area: 'Q', byte: 8, bit: undefined, width: 32 }],
    ['%IL16', { area: 'I', byte: 16, bit: undefined, width: 64 }],
    ['I0.0', { area: 'I', byte: 0, bit: 0, width: 8 }],
    ['%i0.0', { area: 'I', byte: 0, bit: 0, width: 8 }],
    ['%qw64', { area: 'Q', byte: 64, bit: undefined, width: 16 }],
  ] as const)('parse %s', (input, expected) => {
    expect(parseImageAddress(input)).toEqual(expected);
  });

  it.each(['%M0.0', '%MB0', '%I0', '%IB0.1', '%I0.8', '%I0.-1', '%IX0', 'START_PB', '', '%DB1.DBW0'])(
    'từ chối %s',
    (input) => {
      expect(() => parseImageAddress(input)).toThrow(RangeError);
    },
  );

  it('khớp parsePlcRef của runtime-iec trên cùng địa chỉ (cross-test)', () => {
    const addrs = ['%I0.0', '%I0.5', '%Q0.1', '%IB3', '%IW4', '%QD8', '%IL16', '%QW64'];
    for (const a of addrs) {
      const mine = parseImageAddress(a);
      const ref = parsePlcRef(a, EMPTY_MAP);
      expect(ref.k).toBe('abs');
      if (ref.k !== 'abs') throw new Error('không phải abs');
      expect({ area: ref.area, byte: ref.byte, bit: ref.bit, width: ref.width }).toEqual({
        area: mine.area,
        byte: mine.byte,
        bit: mine.bit,
        width: mine.width,
      });
    }
  });
});

describe('imageTypeSizeBytes', () => {
  it.each([
    ['Bool', 1],
    ['Byte', 1],
    ['SInt', 1],
    ['USInt', 1],
    ['Word', 2],
    ['UInt', 2],
    ['Int', 2],
    ['DWord', 4],
    ['UDInt', 4],
    ['DInt', 4],
    ['Time', 4],
    ['Real', 4],
    ['LReal', 8],
    ['String', undefined],
  ] as const)('%s → %s', (type, size) => {
    expect(imageTypeSizeBytes(type)).toBe(size);
  });
});

describe('encode/decode BE (M1 §3.2)', () => {
  it('Bool gói bit: hai Bool chung byte không chạm nhau', () => {
    const img = new Uint8Array(1);
    encodeTagToImage(img, parseImageAddress('%I0.0'), 'Bool', true);
    encodeTagToImage(img, parseImageAddress('%I0.7'), 'Bool', true);
    expect(img[0]).toBe(0b1000_0001);
    expect(decodeTagFromImage(img, parseImageAddress('%I0.0'), 'Bool')).toBe(true);
    expect(decodeTagFromImage(img, parseImageAddress('%I0.1'), 'Bool')).toBe(false);
    expect(decodeTagFromImage(img, parseImageAddress('%I0.7'), 'Bool')).toBe(true);
    encodeTagToImage(img, parseImageAddress('%I0.0'), 'Bool', false);
    expect(img[0]).toBe(0b1000_0000);
  });

  it('Int BE: -2 → 0xFFFE; Word 0x1234 → [0x12, 0x34]', () => {
    const img = new Uint8Array(4);
    encodeTagToImage(img, parseImageAddress('%IW0'), 'Int', -2);
    expect([...img.slice(0, 2)]).toEqual([0xff, 0xfe]);
    expect(decodeTagFromImage(img, parseImageAddress('%IW0'), 'Int')).toBe(-2);
    encodeTagToImage(img, parseImageAddress('%IW2'), 'Word', 0x1234);
    expect([...img.slice(2, 4)]).toEqual([0x12, 0x34]);
    expect(decodeTagFromImage(img, parseImageAddress('%IW2'), 'Word')).toBe(0x1234);
  });

  it('Real f32 + LReal f64 + DWord >>> 0 + SInt âm + Time', () => {
    const img = new Uint8Array(24);
    encodeTagToImage(img, parseImageAddress('%ID0'), 'Real', 1.5);
    expect(decodeTagFromImage(img, parseImageAddress('%ID0'), 'Real')).toBe(Math.fround(1.5));
    encodeTagToImage(img, parseImageAddress('%ID4'), 'DWord', 0xffff_ffff);
    expect(decodeTagFromImage(img, parseImageAddress('%ID4'), 'DWord')).toBe(0xffff_ffff);
    encodeTagToImage(img, parseImageAddress('%IB8'), 'SInt', -5);
    expect(decodeTagFromImage(img, parseImageAddress('%IB8'), 'SInt')).toBe(-5);
    encodeTagToImage(img, parseImageAddress('%ID9'), 'Time', 250);
    expect(decodeTagFromImage(img, parseImageAddress('%ID9'), 'Time')).toBe(250);
    encodeTagToImage(img, parseImageAddress('%IL16'), 'LReal', 0.1);
    expect(decodeTagFromImage(img, parseImageAddress('%IL16'), 'LReal')).toBe(0.1);
  });

  it('vượt ảnh → RangeError; String → TypeError; sai kiểu giá trị → TypeError', () => {
    const img = new Uint8Array(2);
    expect(() => {
      encodeTagToImage(img, parseImageAddress('%IW1'), 'Int', 1);
    }).toThrow(RangeError);
    expect(() => {
      decodeTagFromImage(img, parseImageAddress('%ID0'), 'DInt');
    }).toThrow(RangeError);
    expect(() => {
      encodeTagToImage(img, parseImageAddress('%IB0'), 'String', 'x');
    }).toThrow(TypeError);
    expect(() => {
      encodeTagToImage(img, parseImageAddress('%IB0'), 'Bool', 1);
    }).toThrow(TypeError);
    expect(imageAddressFits(img, parseImageAddress('%IW1'), 'Int')).toBe(false);
    expect(imageAddressFits(img, parseImageAddress('%IB1'), 'Byte')).toBe(true);
  });

  it('cross-test MemoryArea: ghi bằng io-image, đọc bằng MemoryArea và ngược lại', () => {
    const cases: Array<{ addr: string; type: Exclude<DataType, 'String'>; value: number | boolean }> = [
      { addr: '%I0.0', type: 'Bool', value: true },
      { addr: '%I0.3', type: 'Bool', value: false },
      { addr: '%IW2', type: 'Int', value: -1234 },
      { addr: '%ID4', type: 'Real', value: 2.5 },
      { addr: '%ID8', type: 'DInt', value: -99999 },
      { addr: '%IL12', type: 'LReal', value: 3.14159 },
      { addr: '%IB20', type: 'Byte', value: 200 },
    ];
    for (const c of cases) {
      const img = new Uint8Array(24);
      const mem = new MemoryArea(24);
      const parsed = parseImageAddress(c.addr);
      encodeTagToImage(img, parsed, c.type, c.value);
      mem.restore(img);
      if (c.type === 'Bool') {
        expect(mem.getBit(parsed.byte, parsed.bit as number)).toBe(c.value);
      } else {
        expect(mem.read(c.type, parsed.byte)).toBe(
          c.type === 'Real' ? Math.fround(c.value as number) : c.value,
        );
      }
      // Chiều ngược: ghi bằng MemoryArea, đọc bằng io-image.
      const img2 = new Uint8Array(24);
      const mem2 = new MemoryArea(24);
      if (c.type === 'Bool') {
        mem2.setBit(parsed.byte, parsed.bit as number, c.value as boolean);
      } else {
        mem2.write(c.type, parsed.byte, c.value);
      }
      img2.set(mem2.snapshot());
      expect(decodeTagFromImage(img2, parsed, c.type)).toBe(
        c.type === 'Real' ? Math.fround(c.value as number) : c.value,
      );
    }
  });
});

describe('computeImageDiff', () => {
  it('không đổi → []; đổi 1 byte → 1 đoạn; đổi liên tục → gộp; rời rạc → 2 đoạn', () => {
    const prev = new Uint8Array([0, 0, 0, 0, 0, 0]);
    expect(computeImageDiff(prev, new Uint8Array([0, 0, 0, 0, 0, 0]))).toEqual([]);
    const one = computeImageDiff(prev, new Uint8Array([0, 0, 5, 0, 0, 0]));
    expect(one).toHaveLength(1);
    expect(one[0]?.offset).toBe(2);
    expect(one[0]?.length).toBe(1);
    expect([...(one[0]?.bytes ?? [])]).toEqual([5]);
    const run = computeImageDiff(prev, new Uint8Array([0, 1, 2, 3, 0, 0]));
    expect(run).toHaveLength(1);
    expect(run[0]).toMatchObject({ offset: 1, length: 3 });
    expect([...(run[0]?.bytes ?? [])]).toEqual([1, 2, 3]);
    const two = computeImageDiff(prev, new Uint8Array([9, 0, 0, 0, 0, 7]));
    expect(two).toHaveLength(2);
    expect(two.map((s) => s.offset)).toEqual([0, 5]);
    const all = computeImageDiff(prev, new Uint8Array([1, 2, 3, 4, 5, 6]));
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ offset: 0, length: 6 });
  });

  it('khác độ dài → RangeError', () => {
    expect(() => computeImageDiff(new Uint8Array(2), new Uint8Array(3))).toThrow(RangeError);
  });
});
