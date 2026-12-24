// Pack built-in twin mẫu core-twin — @vcs/packs (P6.6.3 Q3=A).
// Hai GLB SYNTHETIC/procedural (hộp đặt tên, không texture/external
// ref) sinh tất định từng byte bằng builder dưới đây; twin.yaml mẫu
// scene 2 instance pin sha256 từng GLB + đủ 8 behavior read-only
// (rotate/valve/tankLevel/alarmBlink/translate/visibility/label/
// hotspot) + node/behavior internal demo lọc vai. Tag/thiết bị/alarm
// trong twin.yaml là MẪU (SAMPLE_*) — dự án thật phải mapping lại
// theo catalog của mình; mô hình hiện trường thật X-011 chưa có,
// pack này không tuyên bố độ trung thực hình học/vị trí/FAT.
// Qua đúng validator pack + validatePackTwinContent + ngân sách
// tổng như pack thường khi cài/bật/nâng cấp/tạo.

import { createHash } from 'node:crypto';
import type { PackManifest } from '@vcs/schemas';

interface TwinPart {
  name: string;
  size: [number, number, number];
  at: [number, number, number];
  color: [number, number, number, number];
}

const MOTOR_PARTS: TwinPart[] = [
  { name: 'Sample_MotorBase', size: [2.4, 0.15, 1.4], at: [0, 0.075, 0], color: [0.42, 0.45, 0.5, 1] },
  { name: 'Sample_MotorBody', size: [1.6, 1.0, 1.0], at: [-0.2, 0.65, 0], color: [0.2, 0.42, 0.65, 1] },
  { name: 'Sample_Shaft', size: [0.8, 0.18, 0.18], at: [0.95, 0.65, 0], color: [0.75, 0.77, 0.8, 1] },
  { name: 'Sample_ValveStem', size: [0.16, 0.9, 0.16], at: [1.5, 0.75, 0.45], color: [0.3, 0.6, 0.35, 1] },
  { name: 'Sample_Tank', size: [0.9, 1.5, 0.9], at: [-1.7, 0.75, -0.3], color: [0.35, 0.55, 0.75, 1] },
  { name: 'Sample_LampPole', size: [0.08, 1.5, 0.08], at: [1.35, 0.9, -0.55], color: [0.35, 0.37, 0.4, 1] },
  { name: 'Sample_Lamp', size: [0.3, 0.3, 0.3], at: [1.35, 1.8, -0.55], color: [0.85, 0.25, 0.22, 1] },
  { name: 'Sample_InternalSensor', size: [0.25, 0.25, 0.25], at: [-1.15, 1.15, 0.45], color: [0.55, 0.4, 0.75, 1] },
];

const PUMP_PARTS: TwinPart[] = [
  { name: 'Sample_PumpBase', size: [2.0, 0.15, 1.2], at: [0, 0.075, 0], color: [0.42, 0.45, 0.5, 1] },
  { name: 'Sample_PumpBody', size: [1.2, 0.9, 0.9], at: [-0.3, 0.6, 0], color: [0.25, 0.55, 0.5, 1] },
  { name: 'Sample_PumpShaft', size: [0.7, 0.16, 0.16], at: [0.65, 0.6, 0], color: [0.75, 0.77, 0.8, 1] },
  { name: 'Sample_Gate', size: [0.12, 1.1, 1.0], at: [1.25, 0.7, 0], color: [0.8, 0.6, 0.25, 1] },
  { name: 'Sample_LabelPlate', size: [0.7, 0.4, 0.06], at: [-0.3, 1.35, 0], color: [0.9, 0.9, 0.88, 1] },
];

function boxGeometry(
  sx: number,
  sy: number,
  sz: number,
): { positions: number[]; normals: number[]; indices: number[] } {
  const x = sx / 2;
  const y = sy / 2;
  const z = sz / 2;
  const faces: Array<[[number, number, number], Array<[number, number, number]>]> = [
    [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]],
    [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]],
    [[1, 0, 0], [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]]],
    [[-1, 0, 0], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]]],
    [[0, 1, 0], [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]],
    [[0, -1, 0], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]]],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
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

/** GLB hộp đặt tên tất định (cùng parts -> cùng byte -> cùng sha256). */
export function buildSampleTwinGlb(parts: readonly TwinPart[]): Buffer {
  const binChunks: Buffer[] = [];
  const bufferViews: Array<Record<string, unknown>> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const meshes: Array<Record<string, unknown>> = [];
  const materials: Array<Record<string, unknown>> = [];
  const nodes: Array<Record<string, unknown>> = [];
  let offset = 0;
  const pushView = (bytes: Buffer, target: number): number => {
    const padded = Math.ceil(bytes.length / 4) * 4;
    const chunk = Buffer.alloc(padded);
    chunk.set(bytes);
    binChunks.push(chunk);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    offset += padded;
    return bufferViews.length - 1;
  };
  for (const part of parts) {
    const geo = boxGeometry(part.size[0], part.size[1], part.size[2]);
    const posView = pushView(
      Buffer.from(new Float32Array(geo.positions).buffer),
      34962,
    );
    const normView = pushView(
      Buffer.from(new Float32Array(geo.normals).buffer),
      34962,
    );
    const idxView = pushView(Buffer.from(new Uint16Array(geo.indices).buffer), 34963);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < geo.positions.length; i += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        const v = geo.positions[i + axis] as number;
        if (v < (min[axis] as number)) min[axis] = v;
        if (v > (max[axis] as number)) max[axis] = v;
      }
    }
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: geo.positions.length / 3,
      type: 'VEC3',
      min,
      max,
    });
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: geo.normals.length / 3,
      type: 'VEC3',
    });
    accessors.push({
      bufferView: idxView,
      componentType: 5123,
      count: geo.indices.length,
      type: 'SCALAR',
    });
    materials.push({
      name: `${part.name}_mat`,
      pbrMetallicRoughness: {
        baseColorFactor: part.color,
        metallicFactor: 0.1,
        roughnessFactor: 0.7,
      },
    });
    meshes.push({
      name: part.name,
      primitives: [
        {
          attributes: { POSITION: accessors.length - 3, NORMAL: accessors.length - 2 },
          indices: accessors.length - 1,
          material: materials.length - 1,
          mode: 4,
        },
      ],
    });
    nodes.push({ name: part.name, mesh: meshes.length - 1, translation: part.at });
  }
  const bin = Buffer.concat(binChunks);
  const gltf = {
    asset: { version: '2.0', generator: 'VCS core-twin synthetic fixture (P6.6.3)' },
    scene: 0,
    scenes: [{ name: 'core-twin-sample', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
  };
  const json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPadded = Math.ceil(json.length / 4) * 4;
  const binPadded = Math.ceil(bin.length / 4) * 4;
  const out = Buffer.alloc(12 + 8 + jsonPadded + 8 + binPadded);
  out.writeUInt32LE(0x46546c67, 0); // 'glTF'
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonPadded, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  out.fill(0x20, 20, 20 + jsonPadded);
  json.copy(out, 20);
  const binHeader = 20 + jsonPadded;
  out.writeUInt32LE(binPadded, binHeader);
  out.writeUInt32LE(0x004e4942, binHeader + 4); // 'BIN\0'
  bin.copy(out, binHeader + 8);
  return out;
}

export const CORE_TWIN_MOTOR_GLB = buildSampleTwinGlb(MOTOR_PARTS);
export const CORE_TWIN_PUMP_GLB = buildSampleTwinGlb(PUMP_PARTS);
const motorSha = createHash('sha256').update(CORE_TWIN_MOTOR_GLB).digest('hex');
const pumpSha = createHash('sha256').update(CORE_TWIN_PUMP_GLB).digest('hex');

const TWIN_YAML = `# twin/twin.yaml — pack built-in core-twin@1.0.0 (P6.6.3 Q3=A).
# Fixture SYNTHETIC: 2 GLB procedural hộp đặt tên sinh tất định
# trong @vcs/packs (builtin-twin.ts), pin sha256 từng instance.
# Mô hình hiện trường thật X-011 chưa có — không tuyên bố độ
# trung thực hình học/vị trí/FAT. Tag/thiết bị/alarm SAMPLE_* là
# mẫu: dự án thật phải mapping lại (mapping editor confirmed:true)
# theo catalog của mình trước khi dùng. Twin read-only: behaviors
# chỉ đổi hiển thị theo tag/alarm mô phỏng, không ghi tag/lệnh.
# Node/behavior INTERNAL_DEMO minh họa lọc server theo vai.
kind: twinScene
version: 1
synthetic: true
title:
  vi: "Twin mẫu core-twin (synthetic)"
  en: "core-twin sample twin (synthetic)"
note: "Scene 2 instance synthetic (motor + pump), đủ 8 behavior read-only; tag SAMPLE_* phải gán lại theo dự án."
scene:
  models:
    - id: motorLine
      model: twin/models/sample-motor.glb
      sha256: ${motorSha}
      transform: { position: [0, 0, 0] }
    - id: pumpLine
      model: twin/models/sample-pump.glb
      sha256: ${pumpSha}
      transform: { position: [4.2, 0, 0] }
  background: "#eef1f5"
  camera:
    position: [7, 4.5, 8.5]
    target: [2.1, 0.7, 0]
    fov: 45
  lights:
    ambient: 0.9
    directional: 1.6
    directionalPosition: [5, 8, 4]
  measure:
    metersPerUnit: 1
    unit: m
nodes:
  - id: SAMPLE_MOTOR_NODE
    label: { vi: "Động cơ mẫu", en: "Sample motor" }
    modelInstance: motorLine
    modelNode: Sample_MotorBody
    equipment: SAMPLE_MOTOR
    tag: SAMPLE_RUN_FB
  - id: SAMPLE_SHAFT_NODE
    label: { vi: "Trục động cơ mẫu", en: "Sample motor shaft" }
    modelInstance: motorLine
    modelNode: Sample_Shaft
    equipment: SAMPLE_MOTOR
    tag: SAMPLE_SPEED
  - id: SAMPLE_VALVE_NODE
    label: { vi: "Thân van mẫu", en: "Sample valve stem" }
    modelInstance: motorLine
    modelNode: Sample_ValveStem
    equipment: SAMPLE_VALVE
    tag: SAMPLE_VALVE_PCT
  - id: SAMPLE_TANK_NODE
    label: { vi: "Bồn mẫu", en: "Sample tank" }
    modelInstance: motorLine
    modelNode: Sample_Tank
    equipment: SAMPLE_TANK
    tag: SAMPLE_LEVEL_PCT
  - id: SAMPLE_LAMP_NODE
    label: { vi: "Đèn lỗi mẫu", en: "Sample fault lamp" }
    modelInstance: motorLine
    modelNode: Sample_Lamp
    equipment: SAMPLE_MOTOR
    tag: SAMPLE_FAULT
  - id: SAMPLE_POLE_NODE
    label: { vi: "Cột đèn mẫu", en: "Sample lamp pole" }
    modelInstance: motorLine
    modelNode: Sample_LampPole
    decorative: true
  - id: SAMPLE_PUMP_NODE
    label: { vi: "Bơm mẫu", en: "Sample pump" }
    modelInstance: pumpLine
    modelNode: Sample_PumpBody
    equipment: SAMPLE_PUMP
    tag: SAMPLE_RUN_FB
  - id: SAMPLE_GATE_NODE
    label: { vi: "Cửa trượt mẫu", en: "Sample sliding gate" }
    modelInstance: pumpLine
    modelNode: Sample_Gate
    equipment: SAMPLE_GATE
    tag: SAMPLE_VALVE_PCT
  - id: INTERNAL_DEMO
    label: { vi: "Cảm biến nội bộ (demo lọc vai)", en: "Internal sensor (role-filter demo)" }
    modelInstance: motorLine
    modelNode: Sample_InternalSensor
    equipment: SAMPLE_MOTOR
    tag: SAMPLE_FAULT
    internal: true
    internalNote: "Chỉ engineer/instructor thấy node/behavior/ghi chú này; trainee/witness bị lọc ở DTO server."
behaviors:
  - id: sample_rotate
    kind: rotate
    node: SAMPLE_SHAFT_NODE
    axis: y
    tag: SAMPLE_SPEED
  - id: sample_valve
    kind: valve
    node: SAMPLE_VALVE_NODE
    axis: y
    tag: SAMPLE_VALVE_PCT
    inputMin: 0
    inputMax: 100
    minDeg: 0
    maxDeg: 90
  - id: sample_tank_level
    kind: tankLevel
    node: SAMPLE_TANK_NODE
    tag: SAMPLE_LEVEL_PCT
    inputMin: 0
    inputMax: 100
    minScaleY: 0.05
    maxScaleY: 1
  - id: sample_alarm_blink
    kind: alarmBlink
    node: SAMPLE_LAMP_NODE
    alarmId: SAMPLE_ALARM
    periodMs: 1000
    dutyPercent: 50
    color: "#d64541"
  - id: sample_translate
    kind: translate
    node: SAMPLE_GATE_NODE
    axis: x
    tag: SAMPLE_VALVE_PCT
    inputMin: 0
    inputMax: 100
    minOffsetM: 0
    maxOffsetM: 0.8
  - id: sample_visibility
    kind: visibility
    node: SAMPLE_POLE_NODE
    tag: SAMPLE_FAULT
    visibleWhen: active
  - id: sample_label
    kind: label
    node: SAMPLE_PUMP_NODE
    tag: SAMPLE_RUN_FB
    template: "PUMP {value}"
  - id: sample_hotspot
    kind: hotspot
    node: SAMPLE_LAMP_NODE
    alarmId: SAMPLE_ALARM
    text: { vi: "Lỗi động cơ mẫu", en: "Sample motor fault" }
    color: "#d64541"
  - id: sample_internal_label
    kind: label
    node: INTERNAL_DEMO
    tag: SAMPLE_FAULT
    template: "INT {value}"
    internal: true
`;

const README = `# core-twin

Pack twin mẫu SYNTHETIC (P6.6.3): scene 2 instance
(twin/models/sample-motor.glb + sample-pump.glb, hộp đặt tên
procedural, pin sha256 trong twin/twin.yaml), đủ 8 behavior
read-only rotate/valve/tankLevel/alarmBlink/translate/
visibility/label/hotspot + node/behavior internal demo lọc vai.

Giới hạn, đọc trước khi dùng:

- Mô hình hiện trường thật X-011 chưa có. Hình học/vị trí là
  fixture minh họa, KHÔNG phải bằng chứng FAT/hiện trường.
- Tag/thiết bị/alarm SAMPLE_* trong twin.yaml là mẫu; dự án thật
  phải mapping lại theo catalog của mình (mapping editor
  confirmed:true) — tag mẫu không tự khớp dự án nào.
- Twin read-only: behavior/chọn/isolate/bookmark/đo chỉ đổi
  hiển thị, không ghi tag/journal/lệnh điều khiển.
- Trainee/witness không nhận node/behavior/bookmark internal
  (lọc phía server); geometry GLB dùng chung vẫn chứa hộp của
  node internal — không đặt bí mật hình học trong GLB chia sẻ.
- Dùng trong dự án: bật pack cho dự án rồi trỏ instance model
  tới pack:core-twin/twin/models/sample-motor.glb (kèm pin
  sha256), hoặc chép twin/twin.yaml làm điểm khởi đầu rồi sửa
  mapping. Validator pack + pin + ngân sách tổng kiểm khi
  cài/bật/nâng cấp/tạo như pack thường.
`;

export function coreTwinManifestAndContents(): {
  manifest: Omit<PackManifest, 'checksums'>;
  contents: Record<string, string | Buffer>;
} {
  return {
    manifest: {
      id: 'core-twin',
      version: '1.0.0',
      title: { vi: 'Twin 3D mẫu (synthetic)', en: 'Sample 3D twin (synthetic)' },
      description: {
        vi: 'Scene twin synthetic 2 model GLB pin sha256 + đủ 8 behavior read-only + internal demo lọc vai; tag SAMPLE_* phải mapping lại theo dự án, chưa mô hình hiện trường X-011.',
        en: 'Synthetic twin scene with 2 sha256-pinned GLB models, all 8 read-only behaviors and an internal role-filter demo; SAMPLE_* tags must be remapped per project, no X-011 field model yet.',
      },
      author: 'VCS',
      requires: { vcs: '>=6.0' },
      provides: {
        twinBehaviors: ['twin/*.yaml'],
        assets: ['twin/models/*.glb'],
      },
    },
    contents: {
      'README.md': README,
      'twin/twin.yaml': TWIN_YAML,
      'twin/models/sample-motor.glb': CORE_TWIN_MOTOR_GLB,
      'twin/models/sample-pump.glb': CORE_TWIN_PUMP_GLB,
    },
  };
}
