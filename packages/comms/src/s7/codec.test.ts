// Test codec S7 — @vcs/comms (M5 §7.2, §13.1: codec ≥ 60).
// Golden tính tay (TPKT 03 00 len; COTP CR/CC; S7 header 32 ROSCTR ...;
// item 12 0A 10 | TS | len | db | area | addr(3B, đơn vị bit)).
// Đối chiếu nodes7 0.3.18 + python-snap7 3.7.0 (xem codec.ts).
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  buildConnectConfirm,
  buildConnectRequest,
  buildCpuInfoSzlPayload,
  buildCpuStateSzlPayload,
  buildOrderCodeSzlPayload,
  buildReadSzlRequest,
  buildReadSzlResponse,
  buildReadVarRequest,
  buildReadVarResponse,
  buildSetupCommRequest,
  buildSetupCommResponse,
  buildSzlFollowupRequest,
  buildWriteVarRequest,
  buildWriteVarResponse,
  decodeS7Value,
  decodeS7VarItem,
  encodeS7Value,
  encodeS7VarItem,
  parseConnectConfirm,
  parseCotpParams,
  parseCpuInfoSzl,
  parseCpuStateSzl,
  parseOrderCodeSzl,
  parseReadSzlRequest,
  parseReadSzlResponse,
  parseReadVarRequest,
  parseReadVarResponse,
  parseSetupCommRequest,
  parseSetupCommResponse,
  parseWriteVarRequest,
  parseWriteVarResponse,
  s7DataBytes,
  s7DataLengthField,
  s7ItemByteLength,
  s7ReadItemBits,
  s7ReadItemBytes,
  s7ResponseTransport,
  S7FrameParser,
  splitItems,
  unwrapS7Frame,
  wrapS7Pdu,
  parseS7Address,
  type S7VarItem,
  type S7WriteItem,
} from './codec.js';
import { S7CodecError, S7HeaderError } from './errors.js';

function bytes(...xs: number[]): Uint8Array {
  return new Uint8Array(xs);
}

function hex(frame: Uint8Array): string {
  return [...frame].map((b) => b.toString(16).padStart(2, '0')).join(' ');
}

describe('parseS7Address', () => {
  it.each([
    ['%I0.0', { area: 'I', db: 0, byte: 0, bit: 0 }],
    ['%I0.7', { area: 'I', db: 0, byte: 0, bit: 7 }],
    ['%IB10', { area: 'I', db: 0, byte: 10, bit: 0 }],
    ['%IW64', { area: 'I', db: 0, byte: 64, bit: 0 }],
    ['%ID20', { area: 'I', db: 0, byte: 20, bit: 0 }],
    ['%Q1.7', { area: 'Q', db: 0, byte: 1, bit: 7 }],
    ['%M0.0', { area: 'M', db: 0, byte: 0, bit: 0 }],
    ['DB5.DBX6.0', { area: 'DB', db: 5, byte: 6, bit: 0 }],
    ['DB5.DBW6', { area: 'DB', db: 5, byte: 6, bit: 0 }],
    ['DB5.DBD10', { area: 'DB', db: 5, byte: 10, bit: 0 }],
    ['DB5.DBB4', { area: 'DB', db: 5, byte: 4, bit: 0 }],
  ])('%s → %o', (addr, expected) => {
    expect(parseS7Address(addr)).toEqual(expected);
  });

  it.each(['sym:Motor1.Run', '%I0.8', 'DB5.DBX6.9', '%X0.0', 'DB0.DBW0', '', '%I'])(
    '%s → undefined',
    (addr) => {
      expect(parseS7Address(addr)).toBeUndefined();
    },
  );
});

describe('encode/decode S7VarItem', () => {
  it('DB1.DBW0 đọc 1 byte: item đúng từng byte (tính tay)', () => {
    const item = s7ReadItemBytes('DB', 1, 0, 1);
    expect(hex(encodeS7VarItem(item))).toBe('12 0a 10 02 00 01 00 01 84 00 00 00');
  });

  it('I0.0 đọc 1 bit: transport 01, length 1, addr bit 0', () => {
    const item = s7ReadItemBits('I', 0, 0, 0, 1);
    expect(hex(encodeS7VarItem(item))).toBe('12 0a 10 01 00 01 00 00 81 00 00 00');
  });

  it('DB300.DBX100.5: địa chỉ bit = 100*8+5 = 805 = 0x000325', () => {
    const item = s7ReadItemBits('DB', 300, 100, 5, 1);
    expect(hex(encodeS7VarItem(item))).toBe('12 0a 10 01 00 01 01 2c 84 00 03 25');
  });

  // Bảng có kiểu tường minh (không `as S7VarItem` từng mục — lint cấm
  // assertion thừa; không kiểu thì `area` widen thành string).
  const varItems: [S7VarItem][] = [
    [{ area: 'I', db: 0, byte: 0, bit: 0, transportSize: 2, length: 4 }],
    [{ area: 'Q', db: 0, byte: 10, bit: 3, transportSize: 1, length: 5 }],
    [{ area: 'M', db: 0, byte: 255, bit: 0, transportSize: 4, length: 2 }],
    [{ area: 'DB', db: 65535, byte: 65535, bit: 7, transportSize: 8, length: 1 }],
  ];
  it.each(varItems)('encode∘decode giữ nguyên item %o', (item) => {
    expect(decodeS7VarItem(encodeS7VarItem(item))).toEqual(item);
  });

  it('decode item sai đầu → S7CodecError', () => {
    expect(() => decodeS7VarItem(bytes(0x11, 0x0a, 0x10, 2, 0, 1, 0, 1, 0x84, 0, 0, 0))).toThrow(S7CodecError);
  });

  it('decode item area lạ → S7CodecError', () => {
    expect(() => decodeS7VarItem(bytes(0x12, 0x0a, 0x10, 2, 0, 1, 0, 1, 0x90, 0, 0, 0))).toThrow(S7CodecError);
  });
});

describe('s7ItemByteLength', () => {
  it.each([
    [1, 1, 1],
    [1, 8, 1],
    [1, 9, 2],
    [2, 4, 4],
    [4, 3, 6],
    [8, 2, 8],
  ])('transport %i length %i → %i byte', (ts, len, expected) => {
    expect(
      s7ItemByteLength({ area: 'DB', db: 1, byte: 0, bit: 0, transportSize: ts, length: len }),
    ).toBe(expected);
  });
});

describe('COTP connect', () => {
  it('buildConnectRequest rack 0 slot 1: dst TSAP 0x0101 (tính tay, khớp nodes7)', () => {
    expect(hex(buildConnectRequest(0, 1))).toBe(
      '03 00 00 16 11 e0 00 00 00 01 00 c0 01 0a c1 02 01 00 c2 02 01 01',
    );
  });

  it('buildConnectRequest rack 0 slot 2: dst TSAP 0x0102 (mặc định nodes7)', () => {
    const req = buildConnectRequest(0, 2);
    expect(req[21]).toBe(0x02);
  });

  it('buildConnectRequest rack 1 slot 0: dst TSAP 0x0120', () => {
    const req = buildConnectRequest(1, 0);
    expect(req[20]).toBe(0x01);
    expect(req[21]).toBe(0x20);
  });

  it('rack/slot ngoài khoảng → S7CodecError', () => {
    expect(() => buildConnectRequest(8, 1)).toThrow(S7CodecError);
    expect(() => buildConnectRequest(0, 32)).toThrow(S7CodecError);
  });

  it('parseConnectConfirm: CR→CC đúng, TPDU 1024', () => {
    const req = buildConnectRequest(0, 1);
    const cc = buildConnectConfirm(req, 1024);
    expect(cc[5]).toBe(0xd0);
    expect(parseConnectConfirm(cc)).toEqual({ tpduSize: 1024 });
  });

  it('buildConnectConfirm: TPDU = min(đề nghị, max) — max 256 → 256', () => {
    const req = buildConnectRequest(0, 1);
    const cc = buildConnectConfirm(req, 256);
    expect(parseConnectConfirm(cc)).toEqual({ tpduSize: 256 });
  });

  it('parseCotpParams: thứ tự snap7 (C1, C2, C0) đọc đúng dst TSAP + TPDU (hồi quy P5.5)', () => {
    // CR đúng như snap7 3.7.0 gửi: C1, C2 rồi C0 cuối (khác client ta/nodes7:
    // C0 đầu). Đọc dst TSAP ở vị trí cố định 20/21 sai thành 0x010A → server
    // từ chối — interop snap7 bắt được.
    const snap7Cr = Uint8Array.from([
      0x03, 0x00, 0x00, 0x16, 0x11, 0xe0, 0x00, 0x00, 0x00, 0x01, 0x00,
      0xc1, 0x02, 0x01, 0x00, // src TSAP 0x0100
      0xc2, 0x02, 0x01, 0x01, // dst TSAP 0x0101
      0xc0, 0x01, 0x0a, // TPDU size 1024 (giá trị ở byte 21)
    ]);
    expect(parseCotpParams(snap7Cr)).toEqual({
      srcTsap: 0x0100,
      dstTsap: 0x0101,
      tpduSizeAt: 21,
      tpduSize: 1024,
    });
    const cc = buildConnectConfirm(snap7Cr, 256);
    expect(cc[5]).toBe(0xd0);
    expect(parseConnectConfirm(cc)).toEqual({ tpduSize: 256 });
    // CC chỉ đổi kiểu PDU + mã TPDU size — C1/C2 giữ nguyên từng byte.
    expect(cc.slice(11, 19)).toEqual(snap7Cr.slice(11, 19));
  });

  it('buildConnectConfirm: CR không có C0 → giữ nguyên khung (không lỗi)', () => {
    const crNoC0 = Uint8Array.from([
      0x03, 0x00, 0x00, 0x13, 0x11, 0xe0, 0x00, 0x00, 0x00, 0x01, 0x00,
      0xc1, 0x02, 0x01, 0x00, 0xc2, 0x02, 0x01, 0x01,
    ]);
    const cc = buildConnectConfirm(crNoC0, 1024);
    expect(cc[5]).toBe(0xd0);
    expect(cc.slice(11)).toEqual(crNoC0.slice(11));
  });

  it('parseConnectConfirm sai kiểu PDU → S7CodecError', () => {
    const req = buildConnectRequest(0, 1);
    expect(() => parseConnectConfirm(req)).toThrow(S7CodecError);
  });

  it('parseConnectConfirm quá ngắn → S7CodecError', () => {
    expect(() => parseConnectConfirm(bytes(0x03, 0x00))).toThrow(S7CodecError);
  });
});

describe('Setup communication (F0)', () => {
  it('build request đúng từng byte (tính tay, khớp mẫu nodes7 khi maxAmq 8/PDU 960)', () => {
    const req = buildSetupCommRequest({ maxAmqCaller: 8, maxAmqCallee: 8, pduLength: 960 }, 0);
    expect(hex(req)).toBe('03 00 00 19 02 f0 80 32 01 00 00 00 00 00 08 00 00 f0 00 00 08 00 08 03 c0');
  });

  it('build∘parse round-trip (đàm phán PDU 480)', () => {
    const req = buildSetupCommRequest({ maxAmqCaller: 1, maxAmqCallee: 1, pduLength: 480 }, 7);
    const pdu = unwrapS7Frame(req) as Uint8Array;
    // Giả lập response: AckData với param đàm phán.
    const param = bytes(0xf0, 0x00, 0x00, 0x01, 0x00, 0x01, 0x01, 0xe0);
    const resp = new Uint8Array(12 + 8);
    resp[0] = 0x32;
    resp[1] = 0x03;
    resp[4] = 0x00;
    resp[5] = 0x07;
    resp[6] = 0x00;
    resp[7] = 0x08;
    resp.set(param, 12);
    expect(pdu[1]).toBe(0x01);
    expect(parseSetupCommResponse(wrapS7Pdu(resp))).toEqual({
      pduRef: 7,
      maxAmqCaller: 1,
      maxAmqCallee: 1,
      pduLength: 480,
    });
  });

  it('buildSetupCommResponse ∘ parseSetupCommResponse (phía server)', () => {
    const resp = buildSetupCommResponse(9, { maxAmqCaller: 1, maxAmqCallee: 1, pduLength: 480 });
    expect(parseSetupCommResponse(resp)).toEqual({
      pduRef: 9,
      maxAmqCaller: 1,
      maxAmqCallee: 1,
      pduLength: 480,
    });
  });

  it('parseSetupCommRequest đọc đúng tham số xin đàm phán', () => {
    const req = buildSetupCommRequest({ maxAmqCaller: 1, maxAmqCallee: 1, pduLength: 960 }, 3);
    expect(parseSetupCommRequest(unwrapS7Frame(req) as Uint8Array)).toEqual({
      pduRef: 3,
      maxAmqCaller: 1,
      maxAmqCallee: 1,
      pduLength: 960,
    });
  });

  it('response bị từ chối (err 0x81 0x04) → S7CodecError', () => {
    const resp = new Uint8Array(12 + 8);
    resp[0] = 0x32;
    resp[1] = 0x03;
    resp[6] = 0x00;
    resp[7] = 0x08;
    resp[10] = 0x81;
    resp[11] = 0x04;
    resp.set(bytes(0xf0, 0, 0, 1, 0, 1, 1, 0xe0), 12);
    expect(() => parseSetupCommResponse(wrapS7Pdu(resp))).toThrow(S7CodecError);
  });
});

describe('Read Var (04)', () => {
  it('build request 1 item DB1.DBW0 đúng từng byte (tính tay)', () => {
    const req = buildReadVarRequest([s7ReadItemBytes('DB', 1, 0, 1)], 1);
    expect(hex(req)).toBe(
      '03 00 00 1f 02 f0 80 32 01 00 00 00 01 00 0e 00 00 04 01 12 0a 10 02 00 01 00 01 84 00 00 00',
    );
  });

  it('parse request round-trip (2 item)', () => {
    const items = [s7ReadItemBytes('I', 0, 0, 4), s7ReadItemBytes('DB', 5, 10, 2)];
    const req = buildReadVarRequest(items, 42);
    const parsed = parseReadVarRequest(unwrapS7Frame(req) as Uint8Array);
    expect(parsed).toEqual({ pduRef: 42, items });
  });

  it('build request 0 item / >20 item → S7CodecError', () => {
    expect(() => buildReadVarRequest([], 1)).toThrow(S7CodecError);
    const many = Array.from({ length: 21 }, () => s7ReadItemBytes('DB', 1, 0, 1));
    expect(() => buildReadVarRequest(many, 1)).toThrow(S7CodecError);
  });

  it('build∘parse response 1 item OK (0x1234, tính tay)', () => {
    const item = s7ReadItemBytes('DB', 1, 0, 2);
    const resp = buildReadVarResponse(1, [{ returnCode: 0xff, data: bytes(0x12, 0x34) }], [item]);
    expect(hex(resp)).toBe(
      '03 00 00 1b 02 f0 80 32 03 00 00 00 01 00 02 00 06 00 00 04 01 ff 04 00 10 12 34',
    );
    expect(parseReadVarResponse(resp, 1)).toEqual({
      pduRef: 1,
      items: [{ returnCode: 0xff, data: bytes(0x12, 0x34) }],
    });
  });

  it('response 2 item: item đầu data lẻ → 1 byte đệm; item cuối không đệm', () => {
    const items = [s7ReadItemBytes('DB', 1, 0, 3), s7ReadItemBytes('DB', 1, 3, 2)];
    const resp = buildReadVarResponse(
      5,
      [
        { returnCode: 0xff, data: bytes(1, 2, 3) },
        { returnCode: 0xff, data: bytes(4, 5) },
      ],
      items,
    );
    // data section: FF 04 0018 010203 00 | FF 04 0010 0405 → 4+3+1 + 4+2 = 14 byte.
    const parsed = parseReadVarResponse(resp, 2);
    expect(parsed.items.map((i) => [...i.data])).toEqual([[1, 2, 3], [4, 5]]);
    expect(parsed.pduRef).toBe(5);
    // TPKT length = 7 + 12 + 2 + 14 = 35.
    expect(resp.length).toBe(35);
  });

  it('response item lỗi 0x05: data rỗng, không ném', () => {
    const item = s7ReadItemBytes('DB', 99, 0, 4);
    const resp = buildReadVarResponse(2, [{ returnCode: 0x05, data: bytes() }], [item]);
    const parsed = parseReadVarResponse(resp, 1);
    expect(parsed.items[0]?.returnCode).toBe(0x05);
    expect(parsed.items[0]?.data.length).toBe(0);
  });

  it('response item bit (transport 0x03, length bit): 1 bit → 1 byte data', () => {
    const item = s7ReadItemBits('I', 0, 0, 3, 1);
    const resp = buildReadVarResponse(3, [{ returnCode: 0xff, data: bytes(0x08) }], [item]);
    const parsed = parseReadVarResponse(resp, 1);
    expect(parsed.items[0]?.data).toEqual(bytes(0x08));
  });

  it('response sai số item → S7CodecError', () => {
    const item = s7ReadItemBytes('DB', 1, 0, 1);
    const resp = buildReadVarResponse(1, [{ returnCode: 0xff, data: bytes(0x00) }], [item]);
    expect(() => parseReadVarResponse(resp, 2)).toThrow(S7CodecError);
  });

  it('response header lỗi 0x81 0x04 → S7HeaderError (client map thành REFUSED)', () => {
    const item = s7ReadItemBytes('DB', 1, 0, 1);
    const resp = buildReadVarResponse(1, [{ returnCode: 0xff, data: bytes(0x00) }], [item]);
    resp[17] = 0x81; // errClass tại offset TPKT(4)+COTP(3)+S7 header(10)
    resp[18] = 0x04;
    expect(() => parseReadVarResponse(resp, 1)).toThrow(S7HeaderError);
  });
});

describe('Write Var (05)', () => {
  it('build∘parse request 1 item (DB1.DBW0 = 0x1234)', () => {
    const item: S7WriteItem = { ...s7ReadItemBytes('DB', 1, 0, 2), data: bytes(0x12, 0x34) };
    const req = buildWriteVarRequest([item], 9);
    const parsed = parseWriteVarRequest(unwrapS7Frame(req) as Uint8Array);
    expect(parsed.pduRef).toBe(9);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]?.item).toEqual({
      area: 'DB',
      db: 1,
      byte: 0,
      bit: 0,
      transportSize: 2,
      length: 2,
    });
    expect(parsed.items[0]?.data).toEqual(bytes(0x12, 0x34));
  });

  it('data section ghi byte: 00 04 <len bit> <data> (nodes7/Snap7)', () => {
    const item: S7WriteItem = { ...s7ReadItemBytes('Q', 0, 0, 2), data: bytes(0x00, 0xff) };
    const req = buildWriteVarRequest([item], 1);
    // Data section bắt đầu sau header 10 + param 14 = offset 7+10+14 = 31 trong frame.
    expect([...req.slice(31, 37)]).toEqual([0x00, 0x04, 0x00, 0x10, 0x00, 0xff]);
  });

  it('data không khớp độ dài item → S7CodecError', () => {
    const item: S7WriteItem = { ...s7ReadItemBytes('DB', 1, 0, 2), data: bytes(0x12) };
    expect(() => buildWriteVarRequest([item], 1)).toThrow(S7CodecError);
  });

  it('build∘parse response (mã từng item)', () => {
    const resp = buildWriteVarResponse(4, [0xff, 0x05]);
    expect(parseWriteVarResponse(resp, 2)).toEqual({ pduRef: 4, returnCodes: [0xff, 0x05] });
  });

  it('response sai số item → S7CodecError', () => {
    const resp = buildWriteVarResponse(4, [0xff]);
    expect(() => parseWriteVarResponse(resp, 2)).toThrow(S7CodecError);
  });
});

describe('transport/length quy ước', () => {
  it('s7ResponseTransport: BIT→03, BYTE/WORD/DWORD→04, INT/DINT→05, REAL→07, CHAR→09', () => {
    expect(s7ResponseTransport(0x01)).toBe(0x03);
    expect(s7ResponseTransport(0x02)).toBe(0x04);
    expect(s7ResponseTransport(0x04)).toBe(0x04);
    expect(s7ResponseTransport(0x05)).toBe(0x05);
    expect(s7ResponseTransport(0x06)).toBe(0x04);
    expect(s7ResponseTransport(0x07)).toBe(0x05);
    expect(s7ResponseTransport(0x08)).toBe(0x07);
    expect(s7ResponseTransport(0x03)).toBe(0x09);
  });

  it('s7DataBytes/s7DataLengthField: 03/04/05 tính bit, 07/09 tính byte', () => {
    expect(s7DataBytes(0x04, 16)).toBe(2);
    expect(s7DataBytes(0x03, 1)).toBe(1);
    expect(s7DataBytes(0x07, 4)).toBe(4);
    expect(s7DataBytes(0x09, 3)).toBe(3);
    expect(s7DataLengthField(0x04, 2)).toBe(16);
    expect(s7DataLengthField(0x07, 4)).toBe(4);
  });
});

describe('encode/decode giá trị', () => {
  it('Bool/Int/Real/DInt/LReal/Time BE đúng (tính tay)', () => {
    expect([...encodeS7Value('Bool', true)]).toEqual([1]);
    expect([...encodeS7Value('Int', -2)]).toEqual([0xff, 0xfe]);
    expect([...encodeS7Value('UInt', 0x1234)]).toEqual([0x12, 0x34]);
    expect([...encodeS7Value('DInt', -1)]).toEqual([0xff, 0xff, 0xff, 0xff]);
    expect([...encodeS7Value('Real', 1.5)]).toEqual([0x3f, 0xc0, 0x00, 0x00]);
    expect([...encodeS7Value('LReal', 1.5)]).toEqual([0x3f, 0xf8, 0, 0, 0, 0, 0, 0]);
    expect([...encodeS7Value('Time', 1000)]).toEqual([0x00, 0x00, 0x03, 0xe8]);
    expect(decodeS7Value('Int', bytes(0xff, 0xfe))).toBe(-2);
    expect(decodeS7Value('Real', bytes(0x3f, 0xc0, 0x00, 0x00))).toBe(1.5);
    expect(decodeS7Value('Bool', bytes(0x08), 3)).toBe(true);
    expect(decodeS7Value('Bool', bytes(0x08), 2)).toBe(false);
  });

  it('String → S7CodecError (M1 chưa hỗ trợ, OQ-087)', () => {
    expect(() => encodeS7Value('String', 'abc')).toThrow(S7CodecError);
    expect(() => decodeS7Value('String', bytes(1, 2, 3))).toThrow(S7CodecError);
  });

  it('decode thiếu byte → S7CodecError', () => {
    expect(() => decodeS7Value('Int', bytes(0x01))).toThrow(S7CodecError);
  });
});

describe('SZL (Userdata 07)', () => {
  it('build∘parse Read SZL request (0x001C)', () => {
    const req = buildReadSzlRequest(0x001c, 0, 11);
    const parsed = parseReadSzlRequest(unwrapS7Frame(req) as Uint8Array);
    expect(parsed).toEqual({ pduRef: 11, szlId: 0x001c, index: 0 });
  });

  it('build∘parse Read SZL response (CPU info)', () => {
    const info = {
      asName: 'VCS',
      moduleName: 'PLC1',
      copyright: 'VCS simulator',
      serialNumber: 'VCS-SIM-000001',
      moduleTypeName: 'VCS S7 Server',
    };
    const payload = buildCpuInfoSzlPayload(info);
    expect(payload.length).toBe(208);
    const resp = buildReadSzlResponse(11, 0, 0x001c, 0, payload);
    const parsed = parseReadSzlResponse(resp);
    expect(parsed.szlId).toBe(0x001c);
    expect(parsed.lastDataUnit).toBe(0);
    expect(parseCpuInfoSzl(parsed.data)).toEqual(info);
  });

  it('order code build∘parse (0x0011, ưu tiên record 0x0007)', () => {
    const order = { orderCode: 'VCS-S7-SIM-0001', v1: 0, v2: 1, v3: 0 };
    const payload = buildOrderCodeSzlPayload(order);
    expect(payload.length).toBe(60);
    expect(parseOrderCodeSzl(payload)).toEqual(order);
  });

  it('CPU state build∘parse (run/stop/unknown)', () => {
    expect(parseCpuStateSzl(buildCpuStateSzlPayload('run'))).toBe('run');
    expect(parseCpuStateSzl(buildCpuStateSzlPayload('stop'))).toBe('stop');
    expect(parseCpuStateSzl(buildCpuStateSzlPayload('unknown'))).toBe('unknown');
  });

  it('parseCpuStateSzl quá ngắn → S7CodecError', () => {
    expect(() => parseCpuStateSzl(bytes(0, 0, 0))).toThrow(S7CodecError);
  });

  it('SZL response lỗi param (error ≠ 0) → S7CodecError', () => {
    const resp = buildReadSzlResponse(1, 0, 0x001c, 0, buildCpuInfoSzlPayload({
      asName: '', moduleName: '', copyright: '', serialNumber: '', moduleTypeName: '',
    }));
    resp[28] = 0x01; // param error code low byte: offset 7+10+11
    expect(() => parseReadSzlResponse(resp)).toThrow(S7CodecError);
  });

  it('buildReadSzlResponse errorCode 1 → parse ném lỗi (SZL không hỗ trợ)', () => {
    const resp = buildReadSzlResponse(1, 0, 0x9999, 0, new Uint8Array(0), 1);
    expect(() => parseReadSzlResponse(resp)).toThrow(S7CodecError);
  });

  it('follow-up request đúng dạng (python-snap7)', () => {
    const req = buildSzlFollowupRequest(4, 1, 3, 12);
    const pdu = unwrapS7Frame(req) as Uint8Array;
    expect(pdu[1]).toBe(0x07);
    expect([...pdu.slice(10, 22)]).toEqual([0x00, 0x01, 0x12, 0x08, 0x12, 0x44, 0x01, 0x03, 0x00, 0x00, 0x00, 0x00]);
  });
});

describe('wrap/unwrap + S7FrameParser', () => {
  it('wrap∘unwrap giữ nguyên PDU', () => {
    const pdu = bytes(0x32, 0x01, 0, 0, 0, 1, 0, 8, 0, 0, 0xf0, 0, 0, 1, 0, 1, 1, 0xe0);
    expect(unwrapS7Frame(wrapS7Pdu(pdu))).toEqual(pdu);
  });

  it('unwrap FastAck (02 F0 00) → null', () => {
    expect(unwrapS7Frame(bytes(0x03, 0x00, 0x00, 0x07, 0x02, 0xf0, 0x00))).toBeNull();
  });

  it('unwrap TPKT sai → S7CodecError', () => {
    expect(() => unwrapS7Frame(bytes(0x04, 0x00, 0x00, 0x07, 0x02, 0xf0, 0x80))).toThrow(S7CodecError);
  });

  it('parser: chia nhỏ từng byte vẫn ra 1 khung', () => {
    const parser = new S7FrameParser();
    const frame = buildReadVarRequest([s7ReadItemBytes('DB', 1, 0, 1)], 1);
    let frames: Uint8Array[] = [];
    for (const b of frame) {
      const r = parser.push(new Uint8Array([b]));
      expect(r.fatal).toBeUndefined();
      frames = [...frames, ...r.frames];
    }
    expect(frames).toHaveLength(1);
    expect(frames[0]).toEqual(frame);
  });

  it('parser: 2 khung gộp trong 1 chunk → tách thành 2', () => {
    const parser = new S7FrameParser();
    const f1 = buildReadVarRequest([s7ReadItemBytes('DB', 1, 0, 1)], 1);
    const f2 = buildReadVarRequest([s7ReadItemBytes('DB', 1, 1, 1)], 2);
    const both = new Uint8Array(f1.length + f2.length);
    both.set(f1, 0);
    both.set(f2, f1.length);
    const { frames, fatal } = parser.push(both);
    expect(fatal).toBeUndefined();
    expect(frames).toHaveLength(2);
    expect(frames[1]).toEqual(f2);
  });

  it('parser: TPKT version sai → fatal', () => {
    const parser = new S7FrameParser();
    const { fatal } = parser.push(bytes(0x04, 0x00, 0x00, 0x10));
    expect(fatal).toBeDefined();
  });

  it('parser: TPKT length < 7 → fatal', () => {
    const parser = new S7FrameParser();
    const { fatal } = parser.push(bytes(0x03, 0x00, 0x00, 0x05));
    expect(fatal).toBeDefined();
  });
});

describe('splitItems', () => {
  it('rỗng → []', () => {
    expect(splitItems([], 240, 'read')).toEqual([]);
  });

  it('1 item đọc 200 byte vừa PDU 240 (19+12+4+200=235 ≤ 240)', () => {
    expect(splitItems([{ requestDataBytes: 0, responseDataBytes: 200 }], 240, 'read')).toEqual([[0]]);
  });

  it('2 item đọc 120 byte mỗi cái: response 21+2*(4+120)=269 > 240 → tách 2 nhóm', () => {
    const items = [
      { requestDataBytes: 0, responseDataBytes: 120 },
      { requestDataBytes: 0, responseDataBytes: 120 },
    ];
    expect(splitItems(items, 240, 'read')).toEqual([[0], [1]]);
  });

  it('21 item nhỏ → tách ở giới hạn 20 item/PDU', () => {
    const items = Array.from({ length: 21 }, () => ({ requestDataBytes: 0, responseDataBytes: 1 }));
    expect(splitItems(items, 960, 'read')).toEqual([
      Array.from({ length: 20 }, (_, i) => i),
      [20],
    ]);
  });

  it('item đơn vượt PDU − 18 → TOO_LARGE', () => {
    expect(() => splitItems([{ requestDataBytes: 0, responseDataBytes: 223 }], 240, 'read')).toThrow(
      S7CodecError,
    );
  });

  it('PDU < 31 → S7CodecError', () => {
    expect(() => splitItems([{ requestDataBytes: 0, responseDataBytes: 1 }], 30, 'read')).toThrow(
      S7CodecError,
    );
  });

  it('ghi: 2 item 100 byte vừa PDU 480 (request 19+24+2*(4+100)=251)', () => {
    const items = [
      { requestDataBytes: 100, responseDataBytes: 1 },
      { requestDataBytes: 100, responseDataBytes: 1 },
    ];
    expect(splitItems(items, 480, 'write')).toEqual([[0, 1]]);
  });
});

describe('property: encode∘decode', () => {
  it('S7VarItem encode∘decode (mọi area/db/byte/bit/transport/length hợp lệ)', () => {
    fc.assert(
      fc.property(
        fc.record({
          area: fc.constantFrom('I', 'Q', 'M', 'DB'),
          db: fc.integer({ min: 0, max: 65535 }),
          byte: fc.integer({ min: 0, max: 65535 }),
          bit: fc.integer({ min: 0, max: 7 }),
          transportSize: fc.constantFrom(1, 2, 3, 4, 5, 6, 7, 8),
          length: fc.integer({ min: 0, max: 65535 }),
        }),
        (item) => {
          expect(decodeS7VarItem(encodeS7VarItem(item as S7VarItem))).toEqual(item);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('Read Var build∘parse giữ nguyên item + pduRef', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            area: fc.constantFrom('I', 'Q', 'M', 'DB'),
            db: fc.integer({ min: 0, max: 100 }),
            byte: fc.integer({ min: 0, max: 1000 }),
            bit: fc.integer({ min: 0, max: 7 }),
            transportSize: fc.constantFrom(1, 2),
            length: fc.integer({ min: 1, max: 100 }),
          }),
          { minLength: 1, maxLength: 5 },
        ),
        fc.integer({ min: 0, max: 65535 }),
        (items, pduRef) => {
          const req = buildReadVarRequest(items, pduRef);
          expect(parseReadVarRequest(unwrapS7Frame(req) as Uint8Array)).toEqual({
            pduRef,
            items,
          });
        },
      ),
      { numRuns: 100 },
    );
  });
});
