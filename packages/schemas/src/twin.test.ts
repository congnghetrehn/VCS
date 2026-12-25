// Test schema twin strict + catalog TWN (P6.6.1 Q1/Q2).
import { describe, expect, it } from 'vitest';
import { TWN_CATALOG } from './diagnostics-catalog.js';
import { twinBookmarksFileSchema, twinDefSchema, twinDiag } from './twin.js';

const VALID = {
  kind: 'twinScene',
  version: 1,
  synthetic: true,
  scene: { model: 'twin/models/motor.glb' },
  nodes: [
    { id: 'M01', modelNode: 'M01_Body', equipment: 'M01', tag: 'RUN_FB' },
    { id: 'decor', decorative: true },
  ],
};

describe('twinDefSchema strict', () => {
  it('chấp nhận scene tối thiểu + node binding/decorative', () => {
    expect(twinDefSchema.safeParse(VALID).success).toBe(true);
  });
  it('khóa lạ ở mọi cấp là lỗi (không bỏ qua lặng)', () => {
    expect(twinDefSchema.safeParse({ ...VALID, writeTag: 'RUN_CMD' }).success).toBe(false);
    expect(
      twinDefSchema.safeParse({
        ...VALID,
        nodes: [{ id: 'M01', command: 'start' }],
      }).success,
    ).toBe(false);
    expect(
      twinDefSchema.safeParse({
        ...VALID,
        scene: { model: 'twin/models/motor.glb', script: 'x' },
      }).success,
    ).toBe(false);
  });
  it('màu/camera/stateRule sai miền bị chặn', () => {
    expect(
      twinDefSchema.safeParse({
        ...VALID,
        scene: { model: 'm.glb', colors: { run: 'green' } },
      }).success,
    ).toBe(false);
    expect(
      twinDefSchema.safeParse({
        ...VALID,
        scene: { model: 'm.glb', camera: { position: [0, 0], target: [0, 0, 0] } },
      }).success,
    ).toBe(false);
    expect(
      twinDefSchema.safeParse({
        ...VALID,
        nodes: [{ id: 'A1', tag: 'T', stateRule: { op: 'approx', value: 1 } }],
      }).success,
    ).toBe(false);
    expect(
      twinDefSchema.safeParse({
        ...VALID,
        nodes: [{ id: '1bad' }],
      }).success,
    ).toBe(false);
  });
  it('không có trường lệnh/ghi trong schema node (read-only theo cấu trúc)', () => {
    for (const key of ['command', 'writeTag', 'onClick', 'setpoint', 'force']) {
      expect(
        twinDefSchema.safeParse({ ...VALID, nodes: [{ id: 'M01', [key]: 'x' }] }).success,
        key,
      ).toBe(false);
    }
  });
});

describe('twinDefSchema P6.6.2 scene nhiều model + behaviors', () => {
  const MULTI = {
    kind: 'twinScene',
    version: 1,
    scene: {
      models: [
        { id: 'lineA', model: 'twin/models/motor.glb', transform: { position: [0, 0, 0], scale: [1, 1, 1] } },
        { id: 'lineB', model: 'pack:demo/models/motor.glb', internal: true },
      ],
    },
    nodes: [{ id: 'M01', modelInstance: 'lineA', modelNode: 'M01_Body', equipment: 'M01', tag: 'RUN_FB' }],
    behaviors: [
      { id: 'spin', kind: 'rotate', node: 'M01', axis: 'y', speedDegPerSec: 90 },
      { id: 'valve', kind: 'valve', node: 'M01', axis: 'z', tag: 'OPEN_PCT', inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 },
      { id: 'tank', kind: 'tankLevel', node: 'M01', tag: 'LEVEL', inputMin: 0, inputMax: 10, minScaleY: 0.1, maxScaleY: 1 },
      { id: 'blink', kind: 'alarmBlink', node: 'M01', alarmId: 'ALM1', periodMs: 1000 },
    ],
  };
  it('chấp nhận models[] + behaviors 4 loại', () => {
    expect(twinDefSchema.safeParse(MULTI).success).toBe(true);
  });
  it('transform tỉ lệ 0/âm/khổng lồ + góc/NaN/Infinity bị chặn', () => {
    for (const scale of [[0, 1, 1], [-1, 1, 1], [1001, 1, 1], [Number.NaN, 1, 1], [Infinity, 1, 1]]) {
      expect(
        twinDefSchema.safeParse({
          ...MULTI,
          scene: { models: [{ id: 'a', model: 'twin/models/m.glb', transform: { scale } }] },
        }).success,
        JSON.stringify(scale),
      ).toBe(false);
    }
    expect(
      twinDefSchema.safeParse({
        ...MULTI,
        nodes: [{ id: 'M01', transform: { rotationDeg: [0, 3601, 0] } }],
      }).success,
    ).toBe(false);
    expect(
      twinDefSchema.safeParse({
        ...MULTI,
        nodes: [{ id: 'M01', transform: { position: [Infinity, 0, 0] } }],
      }).success,
    ).toBe(false);
  });
  it('behavior khóa lạ/ghi tag + trần tốc độ/period bị chặn', () => {
    for (const behavior of [
      { id: 'b', kind: 'rotate', node: 'M01', axis: 'y', speedDegPerSec: 3601 },
      { id: 'b', kind: 'rotate', node: 'M01', axis: 'y', writeTag: 'RUN_CMD' },
      { id: 'b', kind: 'alarmBlink', node: 'M01', alarmId: 'A', periodMs: 99 },
      { id: 'b', kind: 'script', node: 'M01', code: 'x' },
      { id: 'b', kind: 'tankLevel', node: 'M01', tag: 'L', inputMin: 0, inputMax: 1, minScaleY: 0, maxScaleY: 1 },
    ]) {
      expect(twinDefSchema.safeParse({ ...MULTI, behaviors: [behavior] }).success, behavior.kind).toBe(false);
    }
  });
  it('trần instance/behavior ở schema', () => {
    const models = Array.from({ length: 257 }, (_, i) => ({ id: `m${String(i)}`, model: 'twin/models/m.glb' }));
    expect(twinDefSchema.safeParse({ ...MULTI, scene: { models } }).success).toBe(false);
    const behaviors = Array.from({ length: 501 }, (_, i) => ({
      id: `b${String(i)}`, kind: 'rotate', node: 'M01', axis: 'y', speedDegPerSec: 1,
    }));
    expect(twinDefSchema.safeParse({ ...MULTI, behaviors }).success).toBe(false);
  });
});

describe('TWN_CATALOG', () => {
  it('đủ E001..E009 + W001..W005 đúng severity (P6.6.3 thêm E009/W005)', () => {
    for (const code of ['TWN-E001', 'TWN-E002', 'TWN-E003', 'TWN-E004', 'TWN-E005', 'TWN-E006', 'TWN-E007', 'TWN-E008', 'TWN-E009']) {
      expect(TWN_CATALOG.get(code)?.severity, code).toBe('error');
    }
    for (const code of ['TWN-W001', 'TWN-W002', 'TWN-W003', 'TWN-W004', 'TWN-W005']) {
      expect(TWN_CATALOG.get(code)?.severity, code).toBe('warning');
    }
    const d = twinDiag('TWN-E005', 'node M01 binding tag X không tồn tại', 'twin/twin.yaml');
    expect(d.code).toBe('TWN-E005');
    expect(d.hint).toContain('twin.yaml');
  });
});

describe('P6.6.3 schema behavior mới + measure + bookmark', () => {
  const withBehavior = (behavior: unknown) => ({
    ...VALID,
    behaviors: [behavior],
  });
  it('translate/visibility/label/hotspot hợp lệ; khóa lạ/trần bị chặn', () => {
    for (const behavior of [
      { id: 'a', kind: 'translate', node: 'M01', axis: 'x', tag: 'OPEN', inputMin: 0, inputMax: 100, minOffsetM: -1, maxOffsetM: 2 },
      { id: 'a', kind: 'visibility', node: 'M01', tag: 'FAULT', visibleWhen: 'inactive' },
      { id: 'a', kind: 'label', node: 'M01', tag: 'LEVEL', template: 'Mức {value}' },
      { id: 'a', kind: 'hotspot', node: 'M01', alarmId: 'ALM', text: { vi: 'Lỗi', en: 'Fault' } },
    ]) {
      expect(twinDefSchema.safeParse(withBehavior(behavior)).success, behavior.kind).toBe(true);
    }
    for (const behavior of [
      { id: 'a', kind: 'translate', node: 'M01', axis: 'x', tag: 'OPEN', inputMin: 0, inputMax: 100, minOffsetM: 0, maxOffsetM: 1001 },
      { id: 'a', kind: 'translate', node: 'M01', axis: 'w', tag: 'OPEN', inputMin: 0, inputMax: 100, minOffsetM: 0, maxOffsetM: 1 },
      { id: 'a', kind: 'visibility', node: 'M01', tag: 'FAULT', writeTag: 'X' },
      { id: 'a', kind: 'label', node: 'M01', tag: 'LEVEL', template: 'x'.repeat(201) },
      { id: 'a', kind: 'hotspot', node: 'M01', tag: 'FAULT', text: '' },
    ]) {
      expect(twinDefSchema.safeParse(withBehavior(behavior)).success, behavior.kind).toBe(false);
    }
  });
  it('scene.measure tỉ lệ (0, 1e6]; 0/âm/NaN/khổng lồ bị chặn', () => {
    const withMeasure = (metersPerUnit: number) => ({
      ...VALID,
      scene: { model: 'twin/models/motor.glb', measure: { metersPerUnit } },
    });
    expect(twinDefSchema.safeParse(withMeasure(0.001)).success).toBe(true);
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1_000_001]) {
      expect(twinDefSchema.safeParse(withMeasure(bad)).success, String(bad)).toBe(false);
    }
  });
  it('bookmark file strict: trần 100, camera hữu hạn, khóa lạ chặn', () => {
    const bookmark = {
      id: 'overview', name: 'Tổng quan',
      camera: { position: [6, 4, 8], target: [0, 1, 0], fov: 45 },
      selectedNodeId: 'M01', isolatedNodeIds: ['M01'],
    };
    expect(twinBookmarksFileSchema.safeParse({ version: 1, bookmarks: [bookmark] }).success).toBe(true);
    expect(twinBookmarksFileSchema.safeParse({
      version: 1,
      bookmarks: Array.from({ length: 101 }, (_, i) => ({ ...bookmark, id: `b${String(i)}` })),
    }).success).toBe(false);
    expect(twinBookmarksFileSchema.safeParse({
      version: 1, bookmarks: [{ ...bookmark, command: 'start' }],
    }).success).toBe(false);
    expect(twinBookmarksFileSchema.safeParse({
      version: 1,
      bookmarks: [{ ...bookmark, camera: { position: [Number.NaN, 0, 0], target: [0, 0, 0] } }],
    }).success).toBe(false);
  });
});
