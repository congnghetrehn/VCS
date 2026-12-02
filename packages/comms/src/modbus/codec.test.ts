// Test codec Modbus — @vcs/comms (M4 §6.1, §13.1: codec ≥ 50).
// Golden tính tay (MBAP: txId(2) protoId(2)=0 length(2) unitId(1);
// length = 1 + PDU; bit LSB = địa chỉ nhỏ nhất).
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  decodeFrame,
  decodeRequest,
  decodeResponse,
  encodeException,
  encodeFrame,
  encodeReadCoilsResponse,
  encodeReadRegistersResponse,
  encodeRequest,
  encodeRequestPdu,
  encodeWriteMultipleResponse,
  encodeWriteSingleResponse,
  FrameParser,
  packBits,
  unpackBits,
} from './codec.js';

function bytes(...xs: number[]): Uint8Array {
  return new Uint8Array(xs);
}

describe('MBAP frame', () => {
  it('encodeFrame: txId/unitId/length đúng (FC3 đọc, txId 1, unit 1)', () => {
    const frame = encodeFrame(1, 1, bytes(0x03, 0x00, 0x00, 0x00, 0x0a));
    expect([...frame]).toEqual([0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x01, 0x03, 0x00, 0x00, 0x00, 0x0a]);
  });

  it('decodeFrame round-trip: txId/unitId/pdu', () => {
    const frame = encodeFrame(0x1234, 7, bytes(0x01, 0x00, 0x00, 0x00, 0x02));
    const d = decodeFrame(frame);
    expect(d.txId).toBe(0x1234);
    expect(d.unitId).toBe(7);
    expect([...d.pdu]).toEqual([0x01, 0x00, 0x00, 0x00, 0x02]);
  });

  it('decodeFrame: protoId != 0 → ném', () => {
    const frame = encodeFrame(1, 1, bytes(0x03, 0, 0, 0, 1));
    frame[2] = 0;
    frame[3] = 1;
    expect(() => decodeFrame(frame)).toThrow(/protoId phải là 0/);
  });

  it('decodeFrame: length khai sai → ném', () => {
    const frame = encodeFrame(1, 1, bytes(0x03, 0, 0, 0, 1));
    frame[5] = 9; // length 9 nhưng khung chỉ dài 12
    expect(() => decodeFrame(frame)).toThrow(/length MBAP khai/);
  });

  it('decodeFrame: khung ngắn hơn 7 byte → ném', () => {
    expect(() => decodeFrame(bytes(0, 1, 0, 0))).toThrow(/quá ngắn/);
  });

  it('encodeFrame: txId/unitId ngoài khoảng → RangeError; PDU > 253 → RangeError', () => {
    expect(() => encodeFrame(65536, 1, bytes(1))).toThrow(RangeError);
    expect(() => encodeFrame(1, 256, bytes(1))).toThrow(RangeError);
    expect(() => encodeFrame(1, 1, new Uint8Array(254))).toThrow(RangeError);
  });
});

describe('decodeRequest — đọc', () => {
  it('FC1 hợp lệ: address + quantity', () => {
    const r = decodeRequest(bytes(0x01, 0x00, 0x13, 0x00, 0x25));
    expect(r).toEqual({ ok: true, request: { kind: 'read', fc: 1, address: 19, quantity: 37 } });
  });

  it('FC2 hợp lệ', () => {
    const r = decodeRequest(bytes(0x02, 0x00, 0x00, 0x07, 0xd0));
    expect(r).toEqual({ ok: true, request: { kind: 'read', fc: 2, address: 0, quantity: 2000 } });
  });

  it('FC1/2: quantity 0 → exception 3; 2001 → exception 3', () => {
    expect(decodeRequest(bytes(0x01, 0, 0, 0, 0))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x02, 0, 0, 0x07, 0xd1))).toMatchObject({ ok: false, code: 3 });
  });

  it('FC3 hợp lệ: quantity 125 (tối đa)', () => {
    const r = decodeRequest(bytes(0x03, 0x00, 0x64, 0x00, 0x7d));
    expect(r).toEqual({ ok: true, request: { kind: 'read', fc: 3, address: 100, quantity: 125 } });
  });

  it('FC4: quantity 126 → exception 3; PDU ngắn → exception 3', () => {
    expect(decodeRequest(bytes(0x04, 0, 0, 0, 126))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x04, 0, 0, 0))).toMatchObject({ ok: false, code: 3 });
  });

  it('FC đọc: PDU dài 6 byte → exception 3', () => {
    expect(decodeRequest(bytes(0x03, 0, 0, 0, 1, 0))).toMatchObject({ ok: false, code: 3 });
  });
});

describe('decodeRequest — ghi đơn', () => {
  it('FC5: 0xFF00 = ON, 0x0000 = OFF', () => {
    expect(decodeRequest(bytes(0x05, 0x00, 0x0a, 0xff, 0x00))).toEqual({
      ok: true,
      request: { kind: 'writeSingle', fc: 5, address: 10, value: 0xff00 },
    });
    expect(decodeRequest(bytes(0x05, 0x00, 0x0a, 0x00, 0x00))).toEqual({
      ok: true,
      request: { kind: 'writeSingle', fc: 5, address: 10, value: 0x0000 },
    });
  });

  it('FC5: giá trị khác 0xFF00/0x0000 → exception 3', () => {
    expect(decodeRequest(bytes(0x05, 0, 0, 0x12, 0x34))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x05, 0, 0, 0x00, 0x01))).toMatchObject({ ok: false, code: 3 });
  });

  it('FC6 hợp lệ: address + value 16 bit', () => {
    expect(decodeRequest(bytes(0x06, 0x00, 0x01, 0xab, 0xcd))).toEqual({
      ok: true,
      request: { kind: 'writeSingle', fc: 6, address: 1, value: 0xabcd },
    });
  });
});

describe('decodeRequest — ghi nhiều', () => {
  it('FC15 hợp lệ: 10 bit, byteCount 2 (golden tay)', () => {
    const r = decodeRequest(bytes(0x0f, 0x00, 0x13, 0x00, 0x0a, 0x02, 0x8d, 0x01));
    expect(r).toEqual({
      ok: true,
      request: {
        kind: 'writeMultiple',
        fc: 15,
        address: 19,
        values: [true, false, true, true, false, false, false, true, true, false],
      },
    });
  });

  it('FC15: byteCount sai → 3; quantity 0 → 3; quantity 1969 → 3; PDU cụt → 3', () => {
    expect(decodeRequest(bytes(0x0f, 0, 0, 0, 10, 0x01, 0x8d, 0x01))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x0f, 0, 0, 0, 0, 0x00))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x0f, 0, 0, 0x07, 0xb1, 0xf7, 0x00))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x0f, 0, 0, 0, 10, 0x02, 0x8d))).toMatchObject({ ok: false, code: 3 });
  });

  it('FC16 hợp lệ: 2 thanh ghi (golden tay)', () => {
    const r = decodeRequest(bytes(0x10, 0x00, 0x01, 0x00, 0x02, 0x04, 0x00, 0x0a, 0x01, 0x02));
    expect(r).toEqual({
      ok: true,
      request: { kind: 'writeMultiple', fc: 16, address: 1, values: [0x000a, 0x0102] },
    });
  });

  it('FC16: byteCount != quantity*2 → 3; quantity 124 → 3; quantity 0 → 3', () => {
    expect(decodeRequest(bytes(0x10, 0, 0, 0, 2, 0x02, 0, 0))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x10, 0, 0, 0, 124, 0xf8, 0x00))).toMatchObject({ ok: false, code: 3 });
    expect(decodeRequest(bytes(0x10, 0, 0, 0, 0, 0x00))).toMatchObject({ ok: false, code: 3 });
  });

  it('FC16: quantity 123 (tối đa) hợp lệ', () => {
    const data = new Uint8Array(6 + 123 * 2);
    data[0] = 0x10;
    data[4] = 123; // quantity: byte cao data[3]=0, byte thấp data[4]=123
    data[5] = 246;
    expect(decodeRequest(data)).toMatchObject({ ok: true });
  });
});

describe('decodeRequest — FC lạ / PDU rỗng', () => {
  it('FC 7, 0, 17, 100 → exception 1', () => {
    for (const bad of [7, 0, 17, 100]) {
      expect(decodeRequest(bytes(bad, 0, 0, 0, 1))).toMatchObject({ ok: false, fc: bad, code: 1 });
    }
  });

  it('PDU rỗng → fc 0, exception 3 (hai lớp: xem chú thích decodeRequest)', () => {
    expect(decodeRequest(new Uint8Array(0))).toEqual({
      ok: false,
      fc: 0,
      code: 3,
      reason: 'PDU rỗng (không có function code)',
    });
  });
});

describe('packBits / unpackBits', () => {
  it('LSB = địa chỉ nhỏ nhất: [T,F,T,T,F,F,F,T] → 0x8D', () => {
    expect([...packBits([true, false, true, true, false, false, false, true])]).toEqual([0x8d]);
  });

  it('9 bit → 2 byte, bit thừa = 0', () => {
    expect([...packBits([true, false, true, true, false, false, false, true, true])]).toEqual([0x8d, 0x01]);
  });

  it('unpackBits([0x8D], 8) → đúng thứ tự bit', () => {
    expect(unpackBits(bytes(0x8d), 8)).toEqual([true, false, true, true, false, false, false, true]);
  });

  it('pack/unpack round-trip (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 64 }), (bits) => {
        expect(unpackBits(packBits(bits), bits.length)).toEqual(bits);
      }),
    );
  });
});

describe('encode phản hồi', () => {
  it('FC1: bits → [fc, byteCount, packed]', () => {
    expect([...encodeReadCoilsResponse(1, [true, false, true, true, false, false, false, true])]).toEqual([
      0x01, 0x01, 0x8d,
    ]);
  });

  it('FC3: regs [0x1234, 0xABCD] → [fc, byteCount, BE...]', () => {
    expect([...encodeReadRegistersResponse(3, [0x1234, 0xabcd])]).toEqual([0x03, 0x04, 0x12, 0x34, 0xab, 0xcd]);
  });

  it('FC5/6: echo address + value', () => {
    expect([...encodeWriteSingleResponse(5, 10, 0xff00)]).toEqual([0x05, 0x00, 0x0a, 0xff, 0x00]);
    expect([...encodeWriteSingleResponse(6, 1, 0xabcd)]).toEqual([0x06, 0x00, 0x01, 0xab, 0xcd]);
  });

  it('FC15/16: echo address + quantity', () => {
    expect([...encodeWriteMultipleResponse(15, 19, 10)]).toEqual([0x0f, 0x00, 0x13, 0x00, 0x0a]);
    expect([...encodeWriteMultipleResponse(16, 1, 2)]).toEqual([0x10, 0x00, 0x01, 0x00, 0x02]);
  });

  it('exception: fc|0x80 + code', () => {
    expect([...encodeException(3, 2)]).toEqual([0x83, 0x02]);
    expect([...encodeException(16, 3)]).toEqual([0x90, 0x03]);
  });
});

describe('encodeRequestPdu — mã hóa yêu cầu (phía client)', () => {
  it('encodeRequestPdu FC5/FC6: đúng byte', () => {
    expect([...encodeRequestPdu({ kind: 'writeSingle', fc: 5, address: 3, value: 0xff00 })]).toEqual([
      0x05, 0x00, 0x03, 0xff, 0x00,
    ]);
    expect([...encodeRequestPdu({ kind: 'writeSingle', fc: 6, address: 3, value: 0x1234 })]).toEqual([
      0x06, 0x00, 0x03, 0x12, 0x34,
    ]);
  });

  it('encodeRequestPdu FC16: đúng byte', () => {
    expect([
      ...encodeRequestPdu({ kind: 'writeMultiple', fc: 16, address: 2, values: [0x0001, 0x1170] }),
    ]).toEqual([0x10, 0x00, 0x02, 0x00, 0x02, 0x04, 0x00, 0x01, 0x11, 0x70]);
  });

  it('decodeResponse FC5/FC15 echo đúng', () => {
    expect(decodeResponse(bytes(0x05, 0, 3, 0xff, 0), 5)).toEqual({
      ok: true,
      response: { kind: 'writeSingle', fc: 5, address: 3, value: 0xff00 },
    });
    expect(decodeResponse(bytes(0x0f, 0, 3, 0, 10), 15)).toEqual({
      ok: true,
      response: { kind: 'writeMultiple', fc: 15, address: 3, quantity: 10 },
    });
  });

  it('encodeFrame/decodeFrame: unitId 0 và 255 giữ nguyên', () => {
    for (const unit of [0, 255]) {
      const d = decodeFrame(encodeFrame(0, unit, bytes(0x03, 0, 0, 0, 1)));
      expect(d.unitId).toBe(unit);
    }
  });

  it('FrameParser: nhiều khung khác txId trả đúng thứ tự', () => {
    const p = new FrameParser();
    const f1 = encodeFrame(1, 1, bytes(0x03, 0, 0, 0, 1));
    const f2 = encodeFrame(2, 1, bytes(0x04, 0, 0, 0, 1));
    const both = new Uint8Array(f1.length + f2.length);
    both.set(f1, 0);
    both.set(f2, f1.length);
    const r = p.push(both);
    expect(r.frames).toHaveLength(2);
    expect(decodeFrame(r.frames[0] as Uint8Array).txId).toBe(1);
    expect(decodeFrame(r.frames[1] as Uint8Array).txId).toBe(2);
  });
});

describe('encodeRequest / decodeResponse (phía client)', () => {
  it('encodeRequest FC3 → khung đầy đủ', () => {
    const frame = encodeRequest(0x0002, 3, { kind: 'read', fc: 3, address: 0, quantity: 2 });
    expect([...frame]).toEqual([0x00, 0x02, 0x00, 0x00, 0x00, 0x06, 0x03, 0x03, 0x00, 0x00, 0x00, 0x02]);
  });

  it('encodeRequestPdu FC15: byteCount = ceil(qty/8)', () => {
    expect([
      ...encodeRequestPdu({
        kind: 'writeMultiple',
        fc: 15,
        address: 0,
        values: [true, false, true],
      }),
    ]).toEqual([0x0f, 0x00, 0x00, 0x00, 0x03, 0x01, 0x05]);
  });

  it('decodeResponse FC3: regs đúng', () => {
    expect(decodeResponse(bytes(0x03, 0x04, 0x12, 0x34, 0xab, 0xcd), 3)).toEqual({
      ok: true,
      response: { kind: 'readRegisters', fc: 3, registers: [0x1234, 0xabcd] },
    });
  });

  it('decodeResponse FC1: bits đúng (cắt padding ở caller)', () => {
    const r = decodeResponse(bytes(0x01, 0x01, 0x8d), 1);
    expect(r).toEqual({
      ok: true,
      response: { kind: 'readCoils', fc: 1, bits: [true, false, true, true, false, false, false, true] },
    });
  });

  it('decodeResponse exception [0x83, 0x02] → fail code 2', () => {
    expect(decodeResponse(bytes(0x83, 0x02), 3)).toMatchObject({ ok: false, fc: 3, code: 2 });
  });

  it('decodeResponse: FC khác yêu cầu → fail; byteCount lệch → fail; PDU rỗng → fail', () => {
    expect(decodeResponse(bytes(0x04, 0x02, 0, 0), 3)).toMatchObject({ ok: false, code: 3 });
    expect(decodeResponse(bytes(0x03, 0x04, 0x12, 0x34), 3)).toMatchObject({ ok: false, code: 3 });
    expect(decodeResponse(new Uint8Array(0))).toMatchObject({ ok: false, code: 3 });
  });

  it('decodeResponse write echo FC6/FC16 đúng', () => {
    expect(decodeResponse(bytes(0x06, 0, 1, 0xab, 0xcd), 6)).toEqual({
      ok: true,
      response: { kind: 'writeSingle', fc: 6, address: 1, value: 0xabcd },
    });
    expect(decodeResponse(bytes(0x10, 0, 1, 0, 2), 16)).toEqual({
      ok: true,
      response: { kind: 'writeMultiple', fc: 16, address: 1, quantity: 2 },
    });
  });

  it('encode/decode request round-trip (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 65535 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 65535 }),
        fc.integer({ min: 1, max: 125 }),
        (txId, unitId, address, quantity) => {
          const frame = encodeRequest(txId, unitId, { kind: 'read', fc: 3, address, quantity });
          const d = decodeFrame(frame);
          expect(d.txId).toBe(txId);
          expect(d.unitId).toBe(unitId);
          expect(decodeRequest(d.pdu)).toEqual({
            ok: true,
            request: { kind: 'read', fc: 3, address, quantity },
          });
        },
      ),
    );
  });
});

describe('FrameParser', () => {
  const frame = encodeFrame(9, 1, bytes(0x03, 0, 0, 0, 2));

  it('một khung trong một chunk', () => {
    const p = new FrameParser();
    const r = p.push(frame);
    expect(r.frames).toHaveLength(1);
    expect(r.fatal).toBeUndefined();
    expect([...(r.frames[0] as Uint8Array)]).toEqual([...frame]);
  });

  it('chia nhỏ từng byte → khung đủ ở byte cuối', () => {
    const p = new FrameParser();
    let got: Uint8Array[] = [];
    for (let i = 0; i < frame.length - 1; i += 1) {
      const r = p.push(frame.slice(i, i + 1));
      got = [...got, ...r.frames];
      expect(r.fatal).toBeUndefined();
    }
    expect(got).toHaveLength(0);
    const last = p.push(frame.slice(frame.length - 1));
    expect(last.frames).toHaveLength(1);
  });

  it('hai khung gộp trong một chunk → 2 frame', () => {
    const p = new FrameParser();
    const both = new Uint8Array(frame.length * 2);
    both.set(frame, 0);
    both.set(frame, frame.length);
    expect(p.push(both).frames).toHaveLength(2);
  });

  it('khung lẻ + khung đủ: chờ đủ mới trả', () => {
    const p = new FrameParser();
    expect(p.push(frame.slice(0, 5)).frames).toHaveLength(0);
    expect(p.push(frame.slice(5)).frames).toHaveLength(1);
  });

  it('protoId != 0 → bỏ khung, đếm dropped, khung sau vẫn nhận', () => {
    const p = new FrameParser();
    const bad = encodeFrame(1, 1, bytes(0x03, 0, 0, 0, 1));
    bad[2] = 0;
    bad[3] = 1;
    const both = new Uint8Array(bad.length + frame.length);
    both.set(bad, 0);
    both.set(frame, bad.length);
    const r = p.push(both);
    expect(r.frames).toHaveLength(1);
    expect(p.droppedFrames).toBe(1);
  });

  it('length > 254 → fatal, buffer xóa', () => {
    const p = new FrameParser();
    const header = bytes(0, 1, 0, 0, 0x01, 0x00, 0x01);
    const r = p.push(header);
    expect(r.fatal).toMatch(/length MBAP 256/);
    expect(r.frames).toHaveLength(0);
    // Sau fatal, parser dùng lại bình thường.
    expect(p.push(frame).frames).toHaveLength(1);
  });

  it('length < 2 (PDU rỗng) → fatal', () => {
    const p = new FrameParser();
    const r = p.push(bytes(0, 1, 0, 0, 0, 1, 1));
    expect(r.fatal).toMatch(/length MBAP 1/);
  });

  it('chunk rỗng → không frame, không fatal', () => {
    const p = new FrameParser();
    expect(p.push(new Uint8Array(0))).toEqual({ frames: [] });
  });
});
