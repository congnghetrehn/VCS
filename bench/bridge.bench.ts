// Bench Bridge VBP/1 — M5 §14 (P5.9a, docs/plans/P5.9-plan.md §3 mục 10,
// §4 Bench). Chạy: `pnpm bench` (bước bridge) hoặc trực tiếp bằng tsx.
// Ngưỡng §14 (không hạ):
//   1. io.exchange 1024 byte vào + 1024 byte ra: RTT loopback qua fake
//      agent ≤ 1 ms (trung vị; p95 chỉ in, spec không có ngưỡng p95).
//   2. Codec VBP/1 ≥ 200 000 khung/s — đo vòng đầy đủ trên cùng payload
//      io.exchange 1024+1024 byte: encodeIoExchange + encodeVbpFrame +
//      VbpFrameParser.feed + decodeIoExchange (không đo khung rỗng).
// Fake agent là fixture test-only (packages/comms/test/fixtures/
// fake-bridge-agent.ts, SoftPlc thật) — bench import thẳng đường dẫn như
// tests/ vẫn làm; depcheck chỉ cruise `packages apps` nên bench không
// nằm trong đồ thị bị ép, và fixture ở `test/` không dính rule comms-deps
// (chỉ ép `packages/comms/src`). Ảnh I/O mặc định của fake nhỏ (tag latch
// %I0.0/%Q0.0) nên bench setProgram chương trình OB rỗng + 2 tag biên
// %IB1023/%QB1023 để ảnh I và Q đúng 1024 byte; fake ghi/đọc từng byte
// qua SoftPlc nên RTT gồm cả chi phí đó — đúng đường T1 sẽ đi, không tắt.
// Đo có warm-up, lấy trung vị. Kết quả hợp nhất vào `bench/results.json`
// dạng lồng {thresholds, results, pass} như softplc/tagdb (không theo
// dạng phẳng của opcua). Exit ≠ 0 khi FAIL.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BridgeClient,
  VBP_FRAME_TYPE,
  VbpFrameParser,
  decodeIoExchange,
  encodeIoExchange,
  encodeVbpFrame,
} from '@vcs/comms';
import type { IrProgram } from '@vcs/runtime-iec';
import type { TagDef } from '@vcs/schemas';
import { FakeBridgeAgent } from '../packages/comms/test/fixtures/fake-bridge-agent.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'bench', 'results.json');

const IO_BYTES = 1024;
const THRESHOLD_RTT_MEDIAN_MS = 1;
const THRESHOLD_CODEC_FRAMES_PER_SEC = 200_000;
const RTT_WARMUP = 200;
const RTT_SAMPLES = 1000;
const CODEC_WARMUP = 20_000;
const CODEC_BATCH = 100_000;
const CODEC_ROUNDS = 5;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] as number;
}

/** Ảnh byte tất định (không Math.random): byte i = (i * 31 + 7) & 0xff. */
function makeImage(seedByte: number): Buffer {
  const buf = Buffer.alloc(IO_BYTES);
  for (let i = 0; i < IO_BYTES; i++) buf[i] = (i * 31 + seedByte) & 0xff;
  return buf;
}

/** Codec: vòng encode→parse→decode đầy đủ cho 1 khung io.exchange. */
function benchCodec(input: Buffer, output: Buffer): { framesPerSec: number; sink: number } {
  const parser = new VbpFrameParser();
  let sink = 0;
  const round = (n: number): number => {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const payload = encodeIoExchange(input, output);
      const frame = encodeVbpFrame(VBP_FRAME_TYPE.IO_EXCHANGE, i + 1, 0, payload);
      const frames = parser.feed(frame);
      const decoded = decodeIoExchange((frames[0] as { payload: Buffer }).payload);
      // Sink chống tối ưu loại bỏ vòng lặp: chạm byte đầu/cuối cả hai ảnh.
      sink +=
        (decoded.input[0] as number) +
        (decoded.input[IO_BYTES - 1] as number) +
        (decoded.output[0] as number) +
        (decoded.output[IO_BYTES - 1] as number);
    }
    return n / ((performance.now() - t0) / 1000);
  };
  round(CODEC_WARMUP);
  const samples: number[] = [];
  for (let r = 0; r < CODEC_ROUNDS; r++) samples.push(round(CODEC_BATCH));
  return { framesPerSec: median(samples), sink };
}

/** Chương trình rỗng + tag biên để ảnh I/Q của fake đúng 1024 byte. */
function benchProgram(): { program: IrProgram; tags: TagDef[] } {
  const program: IrProgram = {
    blocks: [
      {
        id: 'OB1',
        kind: 'OB',
        name: 'OB1',
        number: 1,
        interface: { input: [], output: [], inout: [], static: [], temp: [] },
        body: [],
      },
    ],
    dbs: [],
    udts: [],
    organization: [{ ob: 1, block: 'OB1' }],
  };
  const tags: TagDef[] = [
    {
      name: 'BENCH_I_LAST',
      type: 'Byte',
      area: 'I',
      address: `%IB${String(IO_BYTES - 1)}`,
      controller: 'PLC1',
    },
    {
      name: 'BENCH_Q_LAST',
      type: 'Byte',
      area: 'Q',
      address: `%QB${String(IO_BYTES - 1)}`,
      controller: 'PLC1',
    },
  ];
  return { program, tags };
}

async function benchRtt(input: Buffer): Promise<{ medianMs: number; p95Ms: number }> {
  const agent = new FakeBridgeAgent();
  const { program, tags } = benchProgram();
  agent.setProgram(program, tags);
  const port = await agent.listen(0);
  const client = new BridgeClient({ host: '127.0.0.1', port, token: 'fake-secret' });
  try {
    await client.connect();
    await client.instanceCreate('bench-bridge');
    const layout = await client.ioLayout('bench-bridge');
    if (layout.inputBytes !== IO_BYTES || layout.outputBytes !== IO_BYTES) {
      throw new Error(
        `bench bridge: ảnh I/O ${String(layout.inputBytes)}+${String(layout.outputBytes)} byte, ` +
          `cần đúng ${String(IO_BYTES)}+${String(IO_BYTES)} (spec §14) — fixture bench sai, không đo tiếp`,
      );
    }
    const exchange = async (): Promise<void> => {
      const res = await client.exchangeIo('bench-bridge', input);
      if (res.input.length !== IO_BYTES || res.output.length !== IO_BYTES) {
        throw new Error(
          `bench bridge: io.exchange trả ${String(res.input.length)}+${String(res.output.length)} byte, ` +
            `cần ${String(IO_BYTES)}+${String(IO_BYTES)}`,
        );
      }
      // Echo input phải khớp byte đã gửi (kiểm đường ghi thật, không đo khung rỗng).
      if (!res.input.equals(input)) {
        throw new Error('bench bridge: echo ảnh input không khớp byte đã gửi');
      }
    };
    for (let i = 0; i < RTT_WARMUP; i++) await exchange();
    const samples: number[] = [];
    for (let i = 0; i < RTT_SAMPLES; i++) {
      const t0 = performance.now();
      await exchange();
      samples.push(performance.now() - t0);
    }
    return { medianMs: median(samples), p95Ms: p95(samples) };
  } finally {
    client.close();
    await agent.close();
  }
}

async function main(): Promise<void> {
  const input = makeImage(7);
  const output = makeImage(13);

  const codec = benchCodec(input, output);
  const codecPass = codec.framesPerSec >= THRESHOLD_CODEC_FRAMES_PER_SEC;

  const rtt = await benchRtt(input);
  const rttPass = rtt.medianMs <= THRESHOLD_RTT_MEDIAN_MS;

  console.log('bench bridge (M5 §14) — VBP/1 qua fake agent (SoftPlc), trung vị, có warm-up:');
  console.log(
    `  io.exchange ${String(IO_BYTES)}+${String(IO_BYTES)} byte RTT loopback: ` +
      `trung vị ${rtt.medianMs.toFixed(3)} ms (ngưỡng ≤ ${String(THRESHOLD_RTT_MEDIAN_MS)} ms) ` +
      `${rttPass ? 'PASS' : 'FAIL'}; p95 ${rtt.p95Ms.toFixed(3)} ms (chỉ in)`,
  );
  console.log(
    `  codec io.exchange ${String(IO_BYTES)}+${String(IO_BYTES)} byte: ` +
      `${Math.round(codec.framesPerSec).toLocaleString('en-US')} khung/s ` +
      `(ngưỡng ≥ ${THRESHOLD_CODEC_FRAMES_PER_SEC.toLocaleString('en-US')}) ${codecPass ? 'PASS' : 'FAIL'}`,
  );

  let prev: Record<string, unknown> = {};
  if (existsSync(OUT)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(OUT, 'utf8'));
      if (typeof parsed === 'object' && parsed !== null) prev = parsed as Record<string, unknown>;
    } catch {
      prev = {};
    }
  }
  const merged = {
    ...prev,
    thresholds: {
      ...((prev['thresholds'] as Record<string, unknown> | undefined) ?? {}),
      bridgeIoExchangeRttMedianMs: THRESHOLD_RTT_MEDIAN_MS,
      bridgeCodecFramesPerSec: THRESHOLD_CODEC_FRAMES_PER_SEC,
    },
    results: {
      ...((prev['results'] as Record<string, unknown> | undefined) ?? {}),
      bridgeIoExchangeRttMedianMs: Number(rtt.medianMs.toFixed(3)),
      bridgeIoExchangeRttP95Ms: Number(rtt.p95Ms.toFixed(3)),
      bridgeCodecFramesPerSec: Math.round(codec.framesPerSec),
    },
    pass: {
      ...((prev['pass'] as Record<string, unknown> | undefined) ?? {}),
      bridge: rttPass && codecPass,
    },
  };
  writeFileSync(OUT, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  if (!rttPass || !codecPass) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error('bridge bench: lỗi', err);
  process.exit(1);
});
