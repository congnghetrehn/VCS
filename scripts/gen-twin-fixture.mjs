#!/usr/bin/env node
// Sinh fixture GLB 3D twin SYNTHETIC/procedural (P6.6.1 Q1/Q3):
// hộp đặt tên rõ cho examples/motor-interlock, không texture,
// không external ref, tất định từng byte (cùng đầu vào -> cùng
// sha256). Mô hình hiện trường thật X-011 chưa có — fixture này
// không tuyên bố độ trung thực hình học/vị trí thiết bị thật.
// Chạy: node scripts/gen-twin-fixture.mjs [--out <path>]
// Mặc định ghi examples/motor-interlock/twin/models/motor.glb.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Hộp đơn vị tâm gốc: 24 đỉnh (4 mặt x 6), 36 chỉ số = 12 tam giác.
function boxGeometry(sx, sy, sz) {
  const x = sx / 2;
  const y = sy / 2;
  const z = sz / 2;
  const faces = [
    // [normal, 4 góc]
    [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]],
    [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]],
    [[1, 0, 0], [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]]],
    [[-1, 0, 0], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]]],
    [[0, 1, 0], [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]],
    [[0, -1, 0], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]]],
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  faces.forEach(([normal, corners], face) => {
    for (const corner of corners) {
      positions.push(...corner);
      normals.push(...normal);
    }
    const base = face * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return { positions, normals, indices };
}

// Phần tử fixture: tên node GLB (binding modelNode), kích thước,
// vị trí, màu vật liệu cơ bản (renderer tô lại theo trạng thái).
const PARTS = [
  { name: 'M01_Base', size: [2.4, 0.15, 1.4], at: [0, 0.075, 0], color: [0.42, 0.45, 0.5, 1] },
  { name: 'M01_Body', size: [1.6, 1.0, 1.0], at: [-0.2, 0.65, 0], color: [0.2, 0.42, 0.65, 1] },
  { name: 'M01_Fins', size: [1.2, 1.12, 1.12], at: [-0.35, 0.65, 0], color: [0.16, 0.34, 0.54, 1] },
  { name: 'M01_Shaft', size: [0.8, 0.18, 0.18], at: [0.95, 0.65, 0], color: [0.75, 0.77, 0.8, 1] },
  { name: 'M01_TerminalBox', size: [0.5, 0.3, 0.5], at: [-0.2, 1.3, 0], color: [0.25, 0.28, 0.32, 1] },
  { name: 'FAULT_Pole', size: [0.08, 1.5, 0.08], at: [1.35, 0.9, -0.55], color: [0.35, 0.37, 0.4, 1] },
  { name: 'FAULT_Lamp', size: [0.3, 0.3, 0.3], at: [1.35, 1.8, -0.55], color: [0.85, 0.25, 0.22, 1] },
  { name: 'INTERNAL_Sensor', size: [0.25, 0.25, 0.25], at: [-1.15, 1.15, 0.45], color: [0.55, 0.4, 0.75, 1] },
];

export function buildMotorGlb() {
  const binChunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const materials = [];
  const nodes = [];
  let offset = 0;
  const pushView = (bytes, target) => {
    const padded = Math.ceil(bytes.length / 4) * 4;
    const chunk = Buffer.alloc(padded);
    chunk.set(bytes);
    binChunks.push(chunk);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    offset += padded;
    return bufferViews.length - 1;
  };
  for (const part of PARTS) {
    const geo = boxGeometry(part.size[0], part.size[1], part.size[2]);
    const posBytes = Buffer.from(new Float32Array(geo.positions).buffer);
    const normBytes = Buffer.from(new Float32Array(geo.normals).buffer);
    const idxBytes = Buffer.from(new Uint16Array(geo.indices).buffer);
    const posView = pushView(posBytes, 34962);
    const normView = pushView(normBytes, 34962);
    const idxView = pushView(idxBytes, 34963);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < geo.positions.length; i += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        const v = geo.positions[i + axis];
        if (v < min[axis]) min[axis] = v;
        if (v > max[axis]) max[axis] = v;
      }
    }
    accessors.push({
      bufferView: posView, componentType: 5126, count: geo.positions.length / 3,
      type: 'VEC3', min, max,
    });
    accessors.push({
      bufferView: normView, componentType: 5126, count: geo.normals.length / 3, type: 'VEC3',
    });
    accessors.push({
      bufferView: idxView, componentType: 5123, count: geo.indices.length, type: 'SCALAR',
    });
    materials.push({
      name: `${part.name}_mat`,
      pbrMetallicRoughness: {
        baseColorFactor: part.color, metallicFactor: 0.1, roughnessFactor: 0.7,
      },
    });
    meshes.push({
      name: part.name,
      primitives: [{
        attributes: { POSITION: accessors.length - 3, NORMAL: accessors.length - 2 },
        indices: accessors.length - 1,
        material: materials.length - 1,
        mode: 4,
      }],
    });
    nodes.push({ name: part.name, mesh: meshes.length - 1, translation: part.at });
  }
  const bin = Buffer.concat(binChunks);
  const gltf = {
    asset: {
      version: '2.0',
      generator: 'VCS gen-twin-fixture synthetic procedural (P6.6.1, X-011 chua co mo hinh that)',
    },
    scene: 0,
    scenes: [{ name: 'MotorInterlockSynthetic', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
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

const isMain =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const outArg = process.argv.indexOf('--out');
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const out =
    outArg >= 0 && process.argv[outArg + 1] !== undefined
      ? resolve(process.argv[outArg + 1])
      : join(scriptDir, '..', 'examples', 'motor-interlock', 'twin', 'models', 'motor.glb');
  const glb = buildMotorGlb();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, glb);
  const sha = createHash('sha256').update(glb).digest('hex');
  console.log(
    `gen-twin-fixture: ${out} ${String(glb.length)} byte, ${String(PARTS.length * 12)} tam giac, sha256 ${sha} (synthetic)`,
  );
}
