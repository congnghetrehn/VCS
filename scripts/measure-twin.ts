// Đo twin fixture lớn tổng hợp (P6.6.1 Q3=A): thời gian dựng GLB
// lưới hộp trong bộ nhớ + validateGlb lõi (@vcs/twin) ở ~200k và
// ~960k tam giác (gần trần cứng 1M), kèm môi trường đo. Headless
// VM không GPU thật: script này KHÔNG đo FPS render và không thay
// nghiệm thu ≥30 FPS/≤1M tam giác trên laptop GPU tích hợp
// (docs/specs/M6-webapp-spec.md/§12.3) — FPS swiftshader ở e2e
// twin chỉ là số headless ghi rõ môi trường.
// Chạy: npx tsx scripts/measure-twin.ts

import { cpus, platform, arch, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { validateGlb } from '@vcs/twin';

/** GLB một mesh gồm `boxes` hộp indexed 8 đỉnh/hộp (12 tam giác/
 * hộp, không NORMAL — fixture đo validator, không đo shading). */
function buildGridGlb(boxes: number): Uint8Array {
  const vertsPerBox = 8;
  const positions = new Float32Array(boxes * vertsPerBox * 3);
  const indices = new Uint32Array(boxes * 36);
  const corners: ReadonlyArray<readonly [number, number, number]> = [
    [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
    [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
  ];
  const cubeIndices = [
    4, 5, 6, 4, 6, 7, 1, 0, 3, 1, 3, 2, 5, 1, 2, 5, 2, 6,
    0, 4, 7, 0, 7, 3, 7, 6, 2, 7, 2, 3, 0, 1, 5, 0, 5, 4,
  ];
  for (let b = 0; b < boxes; b += 1) {
    const ox = (b % 100) * 1.2;
    const oy = Math.floor(b / 100) % 100;
    const oz = Math.floor(b / 10_000) * 1.2;
    for (let c = 0; c < vertsPerBox; c += 1) {
      const corner = corners[c] as readonly [number, number, number];
      const v = (b * vertsPerBox + c) * 3;
      positions[v] = ox + corner[0];
      positions[v + 1] = oy + corner[1];
      positions[v + 2] = oz + corner[2];
    }
    for (let i = 0; i < 36; i += 1) {
      indices[b * 36 + i] = b * vertsPerBox + (cubeIndices[i] as number);
    }
  }
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      const v = positions[i + axis] as number;
      if (v < (min[axis] as number)) min[axis] = v;
      if (v > (max[axis] as number)) max[axis] = v;
    }
  }
  // Khai đúng giá trị float32 thật (validator quét min/max lệch).
  min = min.map((v) => Math.fround(v));
  max = max.map((v) => Math.fround(v));
  const posBytes = Buffer.from(positions.buffer);
  const idxBytes = Buffer.from(indices.buffer);
  const bin = Buffer.concat([posBytes, idxBytes]);
  const gltf = {
    asset: { version: '2.0', generator: 'VCS measure-twin synthetic grid' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Grid', mesh: 0 }],
    meshes: [{
      name: 'Grid',
      primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }],
    }],
    accessors: [
      {
        bufferView: 0, componentType: 5126, count: boxes * vertsPerBox,
        type: 'VEC3', min, max,
      },
      { bufferView: 1, componentType: 5125, count: boxes * 36, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    buffers: [{ byteLength: bin.length }],
  };
  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPadded = Buffer.alloc(Math.ceil(jsonRaw.length / 4) * 4, 0x20);
  jsonRaw.copy(jsonPadded);
  const total = 12 + 8 + jsonPadded.length + 8 + bin.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonPadded.length, 0);
  jsonHeader.write('JSON', 4, 'ascii');
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.write('BIN\0', 4, 'ascii');
  return Buffer.concat([header, jsonHeader, jsonPadded, binHeader, bin]);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

const cpu = cpus()[0];
process.stdout.write(
  `measure-twin môi trường: Node ${process.version}, ${platform()} ${arch()}, ` +
    `CPU ${cpu?.model ?? '?'} x${String(cpus().length)}, RAM ${String(Math.round(totalmem() / 2 ** 30))} GiB, ` +
    'headless không GPU thật (không đo FPS render tại đây)\n',
);
for (const boxes of [16_667, 80_000]) {
  const buildStart = performance.now();
  const glb = buildGridGlb(boxes);
  const buildMs = performance.now() - buildStart;
  const runs: number[] = [];
  let triangles = 0;
  let errors = 0;
  for (let run = 0; run < 3; run += 1) {
    const start = performance.now();
    const result = validateGlb(glb, 'measure-grid.glb');
    runs.push(performance.now() - start);
    triangles = result.stats?.triangles ?? 0;
    errors = result.diagnostics.filter((d) => d.severity === 'error').length;
    if (run === 0 && errors > 0) {
      for (const d of result.diagnostics) process.stdout.write(`    ${d.code}: ${d.message}\n`);
    }
  }
  process.stdout.write(
    `  ${String(boxes)} hộp: GLB ${(glb.length / 2 ** 20).toFixed(1)} MiB, ` +
      `${String(triangles)} tam giác, dựng ${buildMs.toFixed(0)} ms, ` +
      `validateGlb median 3 lượt ${median(runs).toFixed(1)} ms ` +
      `(lượt: ${runs.map((r) => r.toFixed(1)).join('/')}), lỗi ${String(errors)}\n`,
  );
  if (errors > 0) process.exitCode = 1;
}
