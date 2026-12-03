// Test codec VBP/1 — @vcs/comms (M5 §6.2, ADR 0011).
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  VBP_FLAG_ERROR,
  VBP_FRAME_TYPE,
  VBP_MAX_FRAME_BYTES,
  VBP_SYM_TYPE,
  VbpFrameParser,
  VbpProtocolError,
  computeHelloAuth,
  decodeVbpFrame,
  decodeIoExchange,
  decodeJsonFrame,
  decodeStepRequest,
  decodeStepResponse,
  decodeSymList,
  decodeSymValue,
  decodeSymWrite,
  encodeVbpFrame,
  encodeIoExchange,
  encodeJsonFrame,
  encodePing,
  encodeStepRequest,
  encodeStepResponse,
  encodeSymList,
  encodeSymValue,
  encodeSymWrite,
  encodeSymWriteAuto,
  verifyHelloAuth,
  type VbpSymValue,
} from './vbp.js';

describe('encodeVbpFrame/decodeVbpFrame', () => {
  it('khung rỗng: length=6, header đúng vị trí', () => {
    const f = encodeVbpFrame(VBP_FRAME_TYPE.PING, 7, 0, Buffer.alloc(0));
    expect([...f]).toEqual([0, 0, 0, 6, 0x7f, 0, 0, 0, 7, 0]);
    expect(decodeVbpFrame(f)).toEqual({ type: 0x7f, requestId: 7, flags: 0, payload: Buffer.alloc(0) });
  });

  it('khung JSON: type/requestId/flags/payload giữ nguyên', () => {
    const payload = Buffer.from('{"a":1}', 'utf8');
    const f = encodeVbpFrame(VBP_FRAME_TYPE.REQUEST_JSON, 0xffffffff, VBP_FLAG_ERROR, payload);
    const d = decodeVbpFrame(f);
    expect(d.type).toBe(0x01);
    expect(d.requestId).toBe(0xffffffff);
    expect(d.flags).toBe(VBP_FLAG_ERROR);
    expect(d.payload.toString('utf8')).toBe('{"a":1}');
  });

  it('mọi type đã biết đều encode/decode được', () => {
    for (const type of Object.values(VBP_FRAME_TYPE)) {
      const f = encodeVbpFrame(type, 1, 0, Buffer.from([1, 2, 3]));
      expect(decodeVbpFrame(f).type).toBe(type);
    }
  });

  it('type lạ → RangeError', () => {
    expect(() => encodeVbpFrame(0x99, 1, 0, Buffer.alloc(0))).toThrow(RangeError);
  });

  it('requestId ngoài u32 → RangeError; flags ngoài u8 → RangeError', () => {
    expect(() => encodeVbpFrame(0x01, -1, 0, Buffer.alloc(0))).toThrow(RangeError);
    expect(() => encodeVbpFrame(0x01, 0x100000000, 0, Buffer.alloc(0))).toThrow(RangeError);
    expect(() => encodeVbpFrame(0x01, 1, 256, Buffer.alloc(0))).toThrow(RangeError);
  });

  it('payload vượt tối đa → VbpProtocolError BRG-E001', () => {
    const big = Buffer.alloc(VBP_MAX_FRAME_BYTES);
    expect(() => encodeVbpFrame(0x01, 1, 0, big)).toThrow(VbpProtocolError);
    try {
      encodeVbpFrame(0x01, 1, 0, big);
    } catch (err) {
      expect((err as VbpProtocolError).code).toBe('BRG-E001');
    }
  });

  it('decode: buffer ngắn hơn header / length < 6 / length lệch / type lạ → BRG-E001', () => {
    expect(() => decodeVbpFrame(Buffer.alloc(5))).toThrow(/BRG-E001/);
    const shortLen = Buffer.alloc(10);
    shortLen.writeUInt32BE(5, 0);
    expect(() => decodeVbpFrame(shortLen)).toThrow(/BRG-E001/);
    const mismatch = encodeVbpFrame(0x01, 1, 0, Buffer.from([1]));
    expect(() => decodeVbpFrame(mismatch.subarray(0, 8))).toThrow(/BRG-E001/);
    const badType = encodeVbpFrame(0x01, 1, 0, Buffer.alloc(0));
    badType.writeUInt8(0x55, 4);
    expect(() => decodeVbpFrame(badType)).toThrow(/BRG-E001/);
  });

  it('encode∘decode là đồng nhất (property, payload ≤ 1024 byte)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 0, max: 255 }),
        fc.uint8Array({ maxLength: 1024 }),
        (requestId, flags, payload) => {
          const f = encodeVbpFrame(VBP_FRAME_TYPE.RESPONSE_JSON, requestId, flags, Buffer.from(payload));
          const d = decodeVbpFrame(f);
          expect(d.type).toBe(VBP_FRAME_TYPE.RESPONSE_JSON);
          expect(d.requestId).toBe(requestId);
          expect(d.flags).toBe(flags);
          expect([...d.payload]).toEqual([...payload]);
        },
      ),
    );
  });
});

describe('VbpFrameParser', () => {
  const twoFrames = (): Buffer => {
    const a = encodeJsonFrame(0x01, 1, { cmd: 'a' });
    const b = encodePing(2);
    return Buffer.concat([a, b]);
  };

  it('một feed chứa 2 khung → trả cả 2 theo thứ tự', () => {
    const p = new VbpFrameParser();
    const out = p.feed(twoFrames());
    expect(out.map((f) => f.requestId)).toEqual([1, 2]);
    expect(out[0]?.type).toBe(0x01);
    expect(out[1]?.type).toBe(0x7f);
  });

  it('feed từng byte một → vẫn tách đủ khung', () => {
    const p = new VbpFrameParser();
    const buf = twoFrames();
    const got: number[] = [];
    for (const byte of buf) {
      for (const f of p.feed(Buffer.from([byte]))) got.push(f.requestId);
    }
    expect(got).toEqual([1, 2]);
    expect(p.pendingBytes).toBe(0);
  });

  it('feed rỗng → không khung; prefix chưa đủ 4 byte → chờ', () => {
    const p = new VbpFrameParser();
    expect(p.feed(Buffer.alloc(0))).toEqual([]);
    expect(p.feed(Buffer.from([0, 0]))).toEqual([]);
    expect(p.pendingBytes).toBe(2);
  });

  it('length vượt tối đa → BRG-E001, bộ đệm bị xóa', () => {
    const p = new VbpFrameParser();
    const bad = Buffer.alloc(4);
    bad.writeUInt32BE(VBP_MAX_FRAME_BYTES, 0);
    expect(() => p.feed(bad)).toThrow(/BRG-E001/);
    expect(p.pendingBytes).toBe(0);
  });

  it('length < 6 → BRG-E001', () => {
    const p = new VbpFrameParser();
    const bad = Buffer.alloc(4);
    bad.writeUInt32BE(3, 0);
    expect(() => p.feed(bad)).toThrow(/BRG-E001/);
  });
});

describe('JSON frame', () => {
  it('encodeJsonFrame/decodeJsonFrame round-trip', () => {
    const f = encodeVbpFrame(0x01, 42, 0, Buffer.from(JSON.stringify({ cmd: 'tags.list', x: [1, 2] }), 'utf8'));
    expect(decodeJsonFrame(decodeVbpFrame(f))).toEqual({ cmd: 'tags.list', x: [1, 2] });
    const g = encodeJsonFrame(0x02, 42, { ok: true });
    expect(decodeJsonFrame(decodeVbpFrame(g))).toEqual({ ok: true });
  });

  it('payload JSON hỏng → BRG-E001; JSON không phải object → BRG-E001', () => {
    const bad = encodeVbpFrame(0x01, 1, 0, Buffer.from('{not json', 'utf8'));
    expect(() => decodeJsonFrame(decodeVbpFrame(bad))).toThrow(/BRG-E001/);
    const arr = encodeVbpFrame(0x01, 1, 0, Buffer.from('[1,2]', 'utf8'));
    expect(() => decodeJsonFrame(decodeVbpFrame(arr))).toThrow(/BRG-E001/);
    const num = encodeVbpFrame(0x01, 1, 0, Buffer.from('42', 'utf8'));
    expect(() => decodeJsonFrame(decodeVbpFrame(num))).toThrow(/BRG-E001/);
  });
});

describe('ping', () => {
  it('encodePing: type 0x7F, payload rỗng, requestId giữ nguyên', () => {
    const d = decodeVbpFrame(encodePing(99));
    expect(d.type).toBe(0x7f);
    expect(d.requestId).toBe(99);
    expect(d.payload.length).toBe(0);
  });
});

describe('hello auth (HMAC)', () => {
  it('computeHelloAuth tất định, khác secret/client → khác auth', () => {
    const a = computeHelloAuth('s3cret', 'vcs-1');
    expect(a).toBe(computeHelloAuth('s3cret', 'vcs-1'));
    expect(a).toHaveLength(64);
    expect(a).not.toBe(computeHelloAuth('other', 'vcs-1'));
    expect(a).not.toBe(computeHelloAuth('s3cret', 'vcs-2'));
  });

  it('verifyHelloAuth: đúng → true; sai auth/secret/client → false', () => {
    const auth = computeHelloAuth('s3cret', 'vcs-1');
    expect(verifyHelloAuth('s3cret', 'vcs-1', auth)).toBe(true);
    expect(verifyHelloAuth('s3cret', 'vcs-1', '0'.repeat(64))).toBe(false);
    expect(verifyHelloAuth('wrong', 'vcs-1', auth)).toBe(false);
    expect(verifyHelloAuth('s3cret', 'vcs-2', auth)).toBe(false);
    expect(verifyHelloAuth('s3cret', 'vcs-1', 'ngắn')).toBe(false);
  });

  it('secret rỗng → RangeError ở compute; verify trả false', () => {
    expect(() => computeHelloAuth('', 'vcs-1')).toThrow(RangeError);
    expect(verifyHelloAuth('', 'vcs-1', 'x')).toBe(false);
  });
});

describe('sym value', () => {
  it('Bool true/false → 1 byte 0x01/0x00', () => {
    expect([...encodeSymValue(VBP_SYM_TYPE.BOOL, true)]).toEqual([1]);
    expect([...encodeSymValue(VBP_SYM_TYPE.BOOL, false)]).toEqual([0]);
    expect(decodeSymValue(VBP_SYM_TYPE.BOOL, Buffer.from([1]), 0)).toEqual({ value: true, nextOffset: 1 });
  });

  it('Int 0/-1/min/max DInt → 4 byte BE', () => {
    expect([...encodeSymValue(VBP_SYM_TYPE.INT, -1)]).toEqual([0xff, 0xff, 0xff, 0xff]);
    expect([...encodeSymValue(VBP_SYM_TYPE.INT, 0x7fffffff)]).toEqual([0x7f, 0xff, 0xff, 0xff]);
    expect([...encodeSymValue(VBP_SYM_TYPE.INT, -0x80000000)]).toEqual([0x80, 0, 0, 0]);
    expect(decodeSymValue(VBP_SYM_TYPE.INT, Buffer.from([0xff, 0xff, 0xff, 0xfe]), 0).value).toBe(-2);
  });

  it('Int ngoài miền DInt / không nguyên / sai kiểu → RangeError', () => {
    expect(() => encodeSymValue(VBP_SYM_TYPE.INT, 0x80000000)).toThrow(RangeError);
    expect(() => encodeSymValue(VBP_SYM_TYPE.INT, 1.5)).toThrow(RangeError);
    expect(() => encodeSymValue(VBP_SYM_TYPE.INT, '1')).toThrow(RangeError);
    expect(() => encodeSymValue(VBP_SYM_TYPE.BOOL, 1)).toThrow(RangeError);
  });

  it('Real 1.5 → float BE (Math.fround); decode trả đúng', () => {
    const b = encodeSymValue(VBP_SYM_TYPE.REAL, 1.5);
    expect([...b]).toEqual([0x3f, 0xc0, 0, 0]);
    expect(decodeSymValue(VBP_SYM_TYPE.REAL, b, 0).value).toBe(1.5);
  });

  it('String rỗng/unicode → u16 len + UTF-8', () => {
    expect([...encodeSymValue(VBP_SYM_TYPE.STRING, '')]).toEqual([0, 0]);
    const b = encodeSymValue(VBP_SYM_TYPE.STRING, 'café');
    expect(decodeSymValue(VBP_SYM_TYPE.STRING, b, 0)).toEqual({ value: 'café', nextOffset: b.length });
  });

  it('decode: byte thừa/thiếu → BRG-E001; Bool byte 2 → BRG-E001; typeTag lạ → BRG-E001', () => {
    expect(() => decodeSymValue(VBP_SYM_TYPE.INT, Buffer.from([0, 0]), 0)).toThrow(/BRG-E001/);
    expect(() => decodeSymValue(VBP_SYM_TYPE.BOOL, Buffer.from([2]), 0)).toThrow(/BRG-E001/);
    expect(() => decodeSymValue(9, Buffer.from([0]), 0)).toThrow(/BRG-E001/);
    expect(() => decodeSymValue(VBP_SYM_TYPE.STRING, Buffer.from([0, 5, 65]), 0)).toThrow(/BRG-E001/);
  });

  it('encode∘decode sym value là đồng nhất (property)', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.boolean().map((v): [number, boolean] => [VBP_SYM_TYPE.BOOL, v]),
          fc
            .integer({ min: -0x80000000, max: 0x7fffffff })
            // Int32 không có -0: chuẩn hóa về 0 (encode/decode đều ra 0).
            .map((v): [number, number] => [VBP_SYM_TYPE.INT, v === 0 ? 0 : v]),
          fc.float().map((v): [number, number] => [VBP_SYM_TYPE.REAL, Math.fround(v)]),
          fc.string({ maxLength: 20 }).map((v): [number, string] => [VBP_SYM_TYPE.STRING, v]),
        ),
        ([tag, v]) => {
          const b = encodeSymValue(tag as 0 | 1 | 2 | 3, v);
          const { value, nextOffset } = decodeSymValue(tag, b, 0);
          expect(nextOffset).toBe(b.length);
          if (tag === VBP_SYM_TYPE.REAL && Number.isNaN(v as number)) {
            expect(value as number).toBeNaN();
          } else {
            expect(value).toBe(v);
          }
        },
      ),
    );
  });
});

describe('sym write/list', () => {
  const syms: VbpSymValue[] = [
    { name: 'M_RUN', typeTag: VBP_SYM_TYPE.BOOL, value: true },
    { name: 'DB_Motor.COUNT', typeTag: VBP_SYM_TYPE.INT, value: -42 },
    { name: 'AI_1', typeTag: VBP_SYM_TYPE.REAL, value: 2.5 },
    { name: 'S_NAME', typeTag: VBP_SYM_TYPE.STRING, value: 'motor' },
  ];

  it('encodeSymWrite/decodeSymWrite round-trip từng sym', () => {
    for (const s of syms) {
      const { sym, nextOffset } = decodeSymWrite(encodeSymWrite(s), 0);
      expect(sym).toEqual(s);
      expect(nextOffset).toBe(encodeSymWrite(s).length);
    }
  });

  it('encodeSymList/decodeSymList round-trip danh sách + danh sách rỗng', () => {
    expect(decodeSymList(encodeSymList(syms))).toEqual(syms);
    expect(decodeSymList(encodeSymList([]))).toEqual([]);
  });

  it('encodeSymWriteAuto suy typeTag theo giá trị', () => {
    expect(decodeSymWrite(encodeSymWriteAuto('A', true), 0).sym.typeTag).toBe(VBP_SYM_TYPE.BOOL);
    expect(decodeSymWrite(encodeSymWriteAuto('B', 7), 0).sym.typeTag).toBe(VBP_SYM_TYPE.INT);
    expect(decodeSymWrite(encodeSymWriteAuto('C', 7.5), 0).sym.typeTag).toBe(VBP_SYM_TYPE.REAL);
    expect(decodeSymWrite(encodeSymWriteAuto('D', 'x'), 0).sym.typeTag).toBe(VBP_SYM_TYPE.STRING);
  });

  it('decodeSymList: thiếu byte / thừa byte → BRG-E001', () => {
    const full = encodeSymList(syms);
    expect(() => decodeSymList(full.subarray(0, full.length - 2))).toThrow(/BRG-E001/);
    expect(() => decodeSymList(Buffer.concat([full, Buffer.from([0])]))).toThrow(/BRG-E001/);
    expect(() => decodeSymList(Buffer.from([0]))).toThrow(/BRG-E001/);
  });

  it('encode∘decode sym list là đồng nhất (property)', () => {
    // Giá trị sinh theo đúng typeTag (Int trong miền DInt, Real đã fround).
    const nameArb = fc.string({ minLength: 1, maxLength: 12 });
    const symArb = fc.oneof(
      fc.record({ name: nameArb, typeTag: fc.constant(0 as const), value: fc.boolean() }),
      fc.record({
        name: nameArb,
        typeTag: fc.constant(1 as const),
        value: fc.integer({ min: -0x80000000, max: 0x7fffffff }).map((v) => (v === 0 ? 0 : v)),
      }),
      fc.record({
        name: nameArb,
        typeTag: fc.constant(2 as const),
        value: fc.float().map((v) => Math.fround(v)),
      }),
      fc.record({ name: nameArb, typeTag: fc.constant(3 as const), value: fc.string({ maxLength: 10 }) }),
    );
    fc.assert(
      fc.property(fc.array(symArb, { maxLength: 8 }), (list) => {
        const norm = list as VbpSymValue[];
        expect(decodeSymList(encodeSymList(norm))).toEqual(norm);
      }),
    );
  });
});

describe('io.exchange', () => {
  it('round-trip ảnh I/Q rỗng và không rỗng', () => {
    expect(decodeIoExchange(encodeIoExchange(Buffer.alloc(0), Buffer.alloc(0)))).toEqual({
      input: Buffer.alloc(0),
      output: Buffer.alloc(0),
    });
    const d = decodeIoExchange(encodeIoExchange(Buffer.from([1, 2, 3]), Buffer.from([9, 8])));
    expect([...d.input]).toEqual([1, 2, 3]);
    expect([...d.output]).toEqual([9, 8]);
  });

  it('payload cắt/thừa → BRG-E001', () => {
    expect(() => decodeIoExchange(Buffer.from([0, 0, 0]))).toThrow(/BRG-E001/);
    const full = encodeIoExchange(Buffer.from([1]), Buffer.from([2]));
    expect(() => decodeIoExchange(full.subarray(0, full.length - 1))).toThrow(/BRG-E001/);
    expect(() => decodeIoExchange(Buffer.concat([full, Buffer.from([0])]))).toThrow(/BRG-E001/);
  });
});

describe('step', () => {
  const writes: VbpSymValue[] = [
    { name: 'IN1', typeTag: VBP_SYM_TYPE.BOOL, value: true },
    { name: 'CNT', typeTag: VBP_SYM_TYPE.INT, value: 5 },
  ];

  it('encodeStepRequest/decodeStepRequest round-trip', () => {
    const d = decodeStepRequest(encodeStepRequest(3, writes));
    expect(d.cycles).toBe(3);
    expect(d.writes).toEqual(writes);
  });

  it('cycles 0/không nguyên → RangeError ở encode; 0 ở decode → BRG-E001', () => {
    expect(() => encodeStepRequest(0, [])).toThrow(RangeError);
    expect(() => encodeStepRequest(1.5, [])).toThrow(RangeError);
    const zero = Buffer.alloc(6);
    zero.writeUInt32BE(0, 0);
    zero.writeUInt16BE(0, 4);
    expect(() => decodeStepRequest(zero)).toThrow(/BRG-E001/);
  });

  it('encodeStepResponse/decodeStepResponse round-trip, virtualTimeNs BigInt', () => {
    const vt = 1234567890123456789n;
    const d = decodeStepResponse(encodeStepResponse(vt, writes));
    expect(d.virtualTimeNs).toBe(vt);
    expect(d.reads).toEqual(writes);
  });

  it('virtualTimeNs âm → RangeError; response cắt → BRG-E001', () => {
    expect(() => encodeStepResponse(-1n, [])).toThrow(RangeError);
    expect(() => decodeStepResponse(Buffer.from([0, 0, 0]))).toThrow(/BRG-E001/);
  });
});
