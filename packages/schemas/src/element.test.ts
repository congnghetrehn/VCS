import { describe, expect, it } from 'vitest';
import {
  ELEMENT_V1_SNAPSHOT, assemblyLengthM, couplingAngleDeg,
  normalizedInRange, reciprocateOffsetM, validateElement,
} from './element.js';
import { ARCHETYPE_ELEMENTS } from './element-fixtures.js';
import { LIB_CATALOG } from './diagnostics-catalog.js';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const belt = () => clone(ARCHETYPE_ELEMENTS.find((e) => e.id === 'core.conveyor.belt' && e.sizeClass.id === 'S')!);
const codes = (input: unknown, opts?: Parameters<typeof validateElement>[1]): string[] =>
  validateElement(input, opts).map((d) => d.code);

describe('P7.1 element v1 fixture 15 hàng archetype', () => {
  it('mọi bản ghi qua validator, phủ 10/10 archetype, id+sizeClass duy nhất', () => {
    for (const el of ARCHETYPE_ELEMENTS) {
      expect(validateElement(el), el.id).toEqual([]);
      expect(el.lifecycle).toBe('draft');
      expect(el.illustrative).toBe(true);
    }
    const covered = new Set(ARCHETYPE_ELEMENTS.flatMap((e) => e.archetypes));
    expect([...covered].sort()).toEqual(['A', 'L', 'P', 'R1', 'R2', 'R3', 'S', 'T1', 'T2', 'V']);
    const keys = ARCHETYPE_ELEMENTS.map((e) => `${e.id}@${e.sizeClass.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    // 15 hàng §8: hàng 13/15 mỗi hàng 2 element, #3/#9/#12 thêm class L.
    expect(ARCHETYPE_ELEMENTS.length).toBe(20);
  });

  it('snapshot đóng băng v1 không đổi lặng', () => {
    expect(ELEMENT_V1_SNAPSHOT.schemaVersion).toBe(1);
    expect(ELEMENT_V1_SNAPSHOT.budget.maxTriangles).toBe(20_000);
    expect(ELEMENT_V1_SNAPSHOT.budget.maxTrianglesHeavy).toBe(40_000);
    expect(ELEMENT_V1_SNAPSHOT.maxDisplaySpeedDegS).toBe(3600);
  });
});

describe('P7.1 validator LIB-E001…E010', () => {
  it('LIB-E001 trường lạ / schemaVersion sai / id lệch family', () => {
    expect(codes({ ...belt(), hazards: [] })).toContain('LIB-E001');
    expect(codes({ ...belt(), schemaVersion: 2 })).toContain('LIB-E001');
    expect(codes({ ...belt(), family: 'mill' })).toContain('LIB-E001');
  });
  it('LIB-E002 role lạ/trùng', () => {
    const a = belt(); a.signals.push({ role: 'motor.unknownRole', required: true });
    expect(codes(a)).toContain('LIB-E002');
    const b = belt(); b.signals.push({ role: 'motor.runFeedback', required: false });
    expect(codes(b)).toContain('LIB-E002');
  });
  it('LIB-E003 node động thiếu pivot, axis không đơn vị, pivot lệch 1.1mm', () => {
    const a = belt(); delete a.nodes[1]!.pivot;
    expect(codes(a)).toContain('LIB-E003');
    const b = belt(); b.nodes[1]!.axis = [0, 0, 2];
    expect(codes(b)).toContain('LIB-E003');
    expect(codes(belt(), { actualPivots: { '{EQ}_HeadPulley': [0.0011, 0, 0] } })).toContain('LIB-E003');
    expect(codes(belt(), { actualPivots: { '{EQ}_HeadPulley': [0.001, 0, 0] } })).not.toContain('LIB-E003');
  });
  it('LIB-E004 coupling ratio 0/vòng/trỏ node lạ', () => {
    const a = belt(); a.nodes[2]!.coupling!.ratio = 0;
    expect(codes(a)).toContain('LIB-E004');
    const b = belt(); b.nodes[1]!.coupling = { to: '{EQ}_TailPulley', ratio: 1 };
    expect(codes(b)).toContain('LIB-E004');
    const c = belt(); c.nodes[2]!.coupling!.to = '{EQ}_Nope';
    expect(codes(c)).toContain('LIB-E004');
  });
  it('LIB-E005 assembly sai cấu trúc / T2 thiếu assembly', () => {
    const a = belt(); a.assembly!.modules[0]!.role = 'repeat';
    expect(codes(a)).toContain('LIB-E005');
    const b = belt(); delete b.assembly;
    expect(codes(b)).toContain('LIB-E005');
  });
  it('LIB-E006 port trùng, clearance tham chiếu lạ/vi phạm', () => {
    const a = belt(); a.ports.push({ ...a.ports[0]! });
    expect(codes(a)).toContain('LIB-E006');
    const b = belt(); b.clearances[0]!.to = 'nope';
    expect(codes(b)).toContain('LIB-E006');
    const c = belt(); c.clearances[0]!.minDistanceM = 99;
    expect(codes(c)).toContain('LIB-E006');
  });
  it('LIB-E007 vượt ngân sách K4, extension lạ, GLB thật lệch khai', () => {
    const a = belt(); a.glb.triangles = 20_001;
    expect(codes(a)).toContain('LIB-E007');
    const b = belt(); b.glb.extensions = ['KHR_draco_mesh_compression'];
    expect(codes(b)).toContain('LIB-E007');
    expect(codes(belt(), { actualGlb: { sha256: 'b'.repeat(64), triangles: 0, bytes: 0 } }))
      .toContain('LIB-E007');
  });
  it('LIB-E008 behavior role chưa khai, R3 thiếu nhãn, processLayer range sai', () => {
    const a = belt();
    (a.behaviors[0] as { role: string }).role = 'drive.speedFeedback';
    expect(codes(a)).toContain('LIB-E008');
    const drum = clone(ARCHETYPE_ELEMENTS.find((e) => e.id === 'core.drum.slowRotating')!);
    delete (drum.behaviors[0] as { label?: string }).label;
    expect(codes(drum)).toContain('LIB-E008');
    const cyc = clone(ARCHETYPE_ELEMENTS.find((e) => e.id === 'core.cyclone.generic')!);
    cyc.processLayers[0]!.legend.range = [400, 0];
    expect(codes(cyc)).toContain('LIB-E008');
  });
  it('LIB-E009 standard chưa duyệt K1; duyệt rồi qua', () => {
    const a = belt(); a.lifecycle = 'standard';
    expect(codes(a)).toContain('LIB-E009');
    expect(codes(a, { reviewApproved: true })).not.toContain('LIB-E009');
  });
  it('LIB-E010 chuỗi giống tag dự án', () => {
    const a = belt(); a.nodes[0]!.name = 'BC01_RUN_FB';
    expect(codes(a)).toContain('LIB-E010');
  });
  it('mọi mã LIB phát ra đều đăng ký catalog', () => {
    for (let i = 1; i <= 10; i++) {
      expect(LIB_CATALOG.has(`LIB-E${String(i).padStart(3, '0')}`)).toBe(true);
    }
  });
});

describe('P7.1 behavior thuần tính tay', () => {
  it('coupling 120° × −0,5 = −60°; rollPair 90° × −1 = −90°', () => {
    expect(couplingAngleDeg(120, -0.5)).toEqual({ ok: true, value: -60 });
    expect(couplingAngleDeg(90, -1)).toEqual({ ok: true, value: -90 });
    expect(couplingAngleDeg(90, 0).ok).toBe(false);
  });
  it('reciprocate stroke 0,15 m period 2 s: 0→0, 0,5s→0,075, 1s→0,15, 2s→0', () => {
    expect(reciprocateOffsetM(0, 0.15, 2, true)).toEqual({ ok: true, value: 0 });
    expect(reciprocateOffsetM(500, 0.15, 2, true)).toEqual({ ok: true, value: 0.075 });
    expect(reciprocateOffsetM(1000, 0.15, 2, true)).toEqual({ ok: true, value: 0.15 });
    expect(reciprocateOffsetM(2000, 0.15, 2, true)).toEqual({ ok: true, value: 0 });
    expect(reciprocateOffsetM(1000, 0.15, 2, false)).toEqual({ ok: true, value: 0 });
  });
  it('fill/temperature ngoài dải cô lập, không clamp', () => {
    expect(normalizedInRange(50, 0, 100)).toEqual({ ok: true, value: 0.5 });
    expect(normalizedInRange(0, 0, 100)).toEqual({ ok: true, value: 0 });
    expect(normalizedInRange(100, 0, 100)).toEqual({ ok: true, value: 1 });
    expect(normalizedInRange(101, 0, 100).ok).toBe(false);
    expect(normalizedInRange(-1, 0, 400).ok).toBe(false);
    expect(normalizedInRange(Number.NaN, 0, 100).ok).toBe(false);
  });
  it('assembly conveyor 1 + 2×3 + 1 = 8,0 m', () => {
    expect(assemblyLengthM(belt().assembly!.modules, 3)).toEqual({ ok: true, value: 8 });
  });
});
