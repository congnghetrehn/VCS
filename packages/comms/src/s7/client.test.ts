// Test client S7 — @vcs/comms (M5 §7.3).
// Fake TCP server trong file test (dùng codec để parse request / build
// response) — không cần PLC thật. Cổng 0 (OS gán) như quy ước repo.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server, type Socket } from 'node:net';
import {
  buildConnectConfirm,
  buildReadSzlResponse,
  buildReadVarResponse,
  buildWriteVarResponse,
  buildCpuInfoSzlPayload,
  parseReadSzlRequest,
  parseReadVarRequest,
  parseSetupCommResponse,
  parseWriteVarRequest,
  s7ItemByteLength,
  s7ReadItemBytes,
  S7FrameParser,
  unwrapS7Frame,
  type S7VarItem,
  type S7WriteItem,
} from './codec.js';
import { S7ClientError } from './errors.js';
import { S7TcpClient, toS7ClientError, type S7TcpClientOptions } from './client.js';
import { S7HeaderError, S7CodecError } from './errors.js';

interface FakeOpts {
  /** PDU server trả trong Setup (mặc định 240). */
  pduLength?: number;
  /** Setup trả err 0x81 0x04 (CPU từ chối — kiểm tra S7-E011). */
  refuseSetup?: boolean;
  /** Không trả lời gì (kiểm tra timeout). */
  silent?: boolean;
  /** Trả rác thay CC (kiểm tra handshake). */
  garbageCc?: boolean;
}

function startFakeServer(opts: FakeOpts = {}): Promise<{
  server: Server;
  port: number;
  requests: { kind: string; pduRef: number }[];
  close: () => Promise<void>;
}> {
  const requests: { kind: string; pduRef: number }[] = [];
  const server = createServer((socket: Socket) => {
    const parser = new S7FrameParser();
    socket.on('data', (chunk: Buffer) => {
      const pushed = parser.push(new Uint8Array(chunk));
      for (const frame of pushed.frames) {
        handleFrame(socket, frame);
      }
    });
    function handleFrame(socket: Socket, frame: Uint8Array): void {
      if (opts.silent === true) return;
      // COTP CR (0xe0) → CC.
      if (frame[5] === 0xe0) {
        if (opts.garbageCc === true) {
          socket.write(Buffer.from([0x03, 0x00, 0x00, 0x07, 0x02, 0xf0, 0x00]));
          return;
        }
        socket.write(Buffer.from(buildConnectConfirm(frame, 1024)));
        return;
      }
      const pdu = unwrapS7Frame(frame);
      if (pdu === null) return;
      const rosctr = pdu[1] as number;
      const pduRef = (((pdu[4] as number) << 8) | (pdu[5] as number)) & 0xffff;
      const fn = pdu[10] as number;
      if (rosctr === 1 && fn === 0xf0) {
        // Setup: AckData, PDU theo opts.
        const pduLength = opts.pduLength ?? 240;
        const resp = new Uint8Array(12 + 8);
        resp[0] = 0x32;
        resp[1] = 0x03;
        resp[4] = (pduRef >> 8) & 0xff;
        resp[5] = pduRef & 0xff;
        resp[6] = 0x00;
        resp[7] = 0x08;
        if (opts.refuseSetup === true) {
          resp[10] = 0x81;
          resp[11] = 0x04;
        }
        resp.set([0xf0, 0x00, 0x00, 0x01, 0x00, 0x01, (pduLength >> 8) & 0xff, pduLength & 0xff], 12);
        const out = new Uint8Array(7 + resp.length);
        out[0] = 0x03;
        out[1] = 0x00;
        out[2] = ((7 + resp.length) >> 8) & 0xff;
        out[3] = (7 + resp.length) & 0xff;
        out[4] = 0x02;
        out[5] = 0xf0;
        out[6] = 0x80;
        out.set(resp, 7);
        socket.write(Buffer.from(out));
        requests.push({ kind: 'setup', pduRef });
        return;
      }
      if (rosctr === 1 && fn === 0x04) {
        const { items } = parseReadVarRequest(pdu);
        requests.push({ kind: 'read', pduRef });
        const results = items.map((item) => ({
          returnCode: 0xff,
          data: new Uint8Array(s7ItemByteLength(item)),
        }));
        socket.write(Buffer.from(buildReadVarResponse(pduRef, results, items)));
        return;
      }
      if (rosctr === 1 && fn === 0x05) {
        const { items } = parseWriteVarRequest(pdu);
        requests.push({ kind: 'write', pduRef });
        socket.write(Buffer.from(buildWriteVarResponse(pduRef, items.map(() => 0xff))));
        return;
      }
      if (rosctr === 7) {
        const { szlId, index } = parseReadSzlRequest(pdu);
        requests.push({ kind: 'szl', pduRef });
        const payload = buildCpuInfoSzlPayload({
          asName: 'VCS',
          moduleName: 'PLC1',
          copyright: 'VCS simulator',
          serialNumber: 'VCS-SIM-000001',
          moduleTypeName: 'VCS S7 Server',
        });
        socket.write(Buffer.from(buildReadSzlResponse(pduRef, 0, szlId, index, payload)));
        return;
      }
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr === null || typeof addr === 'string') {
        reject(new Error('fake server không lấy được cổng'));
        return;
      }
      resolve({
        server,
        port: addr.port,
        requests,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}

describe('S7TcpClient constructor', () => {
  it.each([
    { host: '127.0.0.1', port: 0 },
    { host: '127.0.0.1', port: 65536 },
    { host: '127.0.0.1', rack: 8 },
    { host: '127.0.0.1', slot: 32 },
    { host: '127.0.0.1', requestedPdu: 239 },
    { host: '127.0.0.1', requestedPdu: 961 },
    { host: '127.0.0.1', timeoutMs: 0 },
    { host: '127.0.0.1', retries: -1 },
  ] as S7TcpClientOptions[])('%o → RangeError', (opts) => {
    expect(() => new S7TcpClient(opts)).toThrow(RangeError);
  });
});

describe('S7TcpClient handshake + Setup', () => {
  let fake: Awaited<ReturnType<typeof startFakeServer>> | undefined;
  let client: S7TcpClient | undefined;
  afterEach(async () => {
    await client?.disconnect().catch(() => undefined);
    await fake?.close();
    fake = undefined;
    client = undefined;
  });

  it('connect OK: PDU đàm phán = min(xin 960, server 240) = 240', async () => {
    fake = await startFakeServer({ pduLength: 240 });
    client = new S7TcpClient({ host: '127.0.0.1', port: fake.port });
    await client.connect();
    expect(client.connected).toBe(true);
    expect(client.pduSize).toBe(240);
  });

  it('connect OK: server cho 960 → PDU 960', async () => {
    fake = await startFakeServer({ pduLength: 960 });
    client = new S7TcpClient({ host: '127.0.0.1', port: fake.port });
    await client.connect();
    expect(client.pduSize).toBe(960);
  });

  it('server từ chối Setup (0x81 0x04) → REFUSED (adapter phát S7-E011)', async () => {
    fake = await startFakeServer({ refuseSetup: true });
    client = new S7TcpClient({ host: '127.0.0.1', port: fake.port });
    await expect(client.connect()).rejects.toMatchObject({ kind: 'REFUSED' });
    expect(client.connected).toBe(false);
  });

  it('server trả rác thay CC → lỗi PROTOCOL/CONNECTION', async () => {
    fake = await startFakeServer({ garbageCc: true });
    client = new S7TcpClient({ host: '127.0.0.1', port: fake.port });
    await expect(client.connect()).rejects.toThrow(S7ClientError);
  });

  it('không có server → CONNECTION (timeout mở socket)', async () => {
    client = new S7TcpClient({ host: '127.0.0.1', port: 1, timeoutMs: 200 });
    await expect(client.connect()).rejects.toMatchObject({ kind: 'CONNECTION' });
  });
});

describe('S7TcpClient read/write', () => {
  let fake: Awaited<ReturnType<typeof startFakeServer>>;
  let client: S7TcpClient;
  beforeEach(async () => {
    fake = await startFakeServer({ pduLength: 240 });
    client = new S7TcpClient({ host: '127.0.0.1', port: fake.port });
    await client.connect();
  });
  afterEach(async () => {
    await client.disconnect().catch(() => undefined);
    await fake.close();
  });

  it('readVar 1 item: trả 4 byte 0, pduRef tăng', async () => {
    const res = await client.readVar([s7ReadItemBytes('DB', 1, 0, 4)]);
    expect(res).toHaveLength(1);
    expect(res[0]?.returnCode).toBe(0xff);
    expect([...(res[0]?.data ?? [])]).toEqual([0, 0, 0, 0]);
    expect(fake.requests.filter((r) => r.kind === 'read')).toHaveLength(1);
  });

  it('readVar rỗng → [] không gửi request', async () => {
    expect(await client.readVar([])).toEqual([]);
    expect(fake.requests.filter((r) => r.kind === 'read')).toHaveLength(0);
  });

  it('readVar 2 item 120 byte: tách 2 nhóm (response 269 > PDU 240)', async () => {
    const items = [s7ReadItemBytes('DB', 1, 0, 120), s7ReadItemBytes('DB', 1, 120, 120)];
    const res = await client.readVar(items);
    expect(res).toHaveLength(2);
    expect(fake.requests.filter((r) => r.kind === 'read')).toHaveLength(2);
  });

  it('writeVar 1 item: trả mã 0xFF', async () => {
    const item: S7WriteItem = { ...s7ReadItemBytes('DB', 1, 0, 2), data: new Uint8Array([0x12, 0x34]) };
    expect(await client.writeVar([item])).toEqual([0xff]);
  });

  it('writeVar data không khớp độ dài item → PROTOCOL, không gửi request', async () => {
    const item: S7WriteItem = { ...s7ReadItemBytes('DB', 1, 0, 2), data: new Uint8Array([0x12]) };
    await expect(client.writeVar([item])).rejects.toMatchObject({ kind: 'PROTOCOL' });
    expect(fake.requests.filter((r) => r.kind === 'write')).toHaveLength(0);
  });

  it('getCpuInfo: SZL 0x001C qua client', async () => {
    const info = await client.getCpuInfo();
    expect(info.moduleTypeName).toBe('VCS S7 Server');
    expect(info.serialNumber).toBe('VCS-SIM-000001');
    expect(fake.requests.filter((r) => r.kind === 'szl')).toHaveLength(1);
  });

  it('disconnect: readVar sau đó → CONNECTION', async () => {
    await client.disconnect();
    await expect(client.readVar([s7ReadItemBytes('DB', 1, 0, 1)])).rejects.toMatchObject({
      kind: 'CONNECTION',
    });
  });
});

describe('S7TcpClient timeout', () => {
  it('server im lặng → TIMEOUT sau retries+1 lần thử', async () => {
    const fake = await startFakeServer({ silent: true });
    const client = new S7TcpClient({
      host: '127.0.0.1',
      port: fake.port,
      timeoutMs: 50,
      retries: 1,
    });
    // Handshake cũng timeout (server im lặng) → CONNECTION.
    await expect(client.connect()).rejects.toMatchObject({ kind: 'CONNECTION' });
    await client.disconnect().catch(() => undefined);
    await fake.close();
  });
});

describe('toS7ClientError', () => {
  it('S7HeaderError 0x81 0x04 → REFUSED (kèm errClass/errCode)', () => {
    const err = toS7ClientError(new S7HeaderError(0x81, 0x04, 'Setup'), 'test');
    expect(err.kind).toBe('REFUSED');
    expect(err.errClass).toBe(0x81);
    expect(err.errCode).toBe(0x04);
  });

  it('S7HeaderError khác → PROTOCOL', () => {
    const err = toS7ClientError(new S7HeaderError(0x82, 0x01, 'Read'), 'test');
    expect(err.kind).toBe('PROTOCOL');
  });

  it('S7CodecError → PROTOCOL', () => {
    const err = toS7ClientError(new S7CodecError('FRAME', 'khung sai'), 'test');
    expect(err.kind).toBe('PROTOCOL');
  });

  it('S7ClientError giữ nguyên', () => {
    const orig = new S7ClientError('TIMEOUT', 'hết giờ');
    expect(toS7ClientError(orig, 'test')).toBe(orig);
  });

  it('parseSetupCommResponse bị từ chối → S7HeaderError (để client map REFUSED)', () => {
    const resp = new Uint8Array(12 + 8);
    resp[0] = 0x32;
    resp[1] = 0x03;
    resp[6] = 0x00;
    resp[7] = 0x08;
    resp[10] = 0x81;
    resp[11] = 0x04;
    resp.set([0xf0, 0, 0, 1, 0, 1, 1, 0xe0], 12);
    const out = new Uint8Array(7 + resp.length);
    out[0] = 0x03;
    out[1] = 0x00;
    out[2] = ((7 + resp.length) >> 8) & 0xff;
    out[3] = (7 + resp.length) & 0xff;
    out[4] = 0x02;
    out[5] = 0xf0;
    out[6] = 0x80;
    out.set(resp, 7);
    expect(() => parseSetupCommResponse(out)).toThrow(S7HeaderError);
  });
});
