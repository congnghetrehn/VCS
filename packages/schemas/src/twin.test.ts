// Test schema twin strict + catalog TWN (P6.6.1 Q1/Q2).
import { describe, expect, it } from 'vitest';
import { TWN_CATALOG } from './diagnostics-catalog.js';
import { twinDefSchema, twinDiag } from './twin.js';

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

describe('TWN_CATALOG', () => {
  it('đủ E001..E006 + W001..W003 đúng severity', () => {
    for (const code of ['TWN-E001', 'TWN-E002', 'TWN-E003', 'TWN-E004', 'TWN-E005', 'TWN-E006']) {
      expect(TWN_CATALOG.get(code)?.severity, code).toBe('error');
    }
    for (const code of ['TWN-W001', 'TWN-W002', 'TWN-W003']) {
      expect(TWN_CATALOG.get(code)?.severity, code).toBe('warning');
    }
    const d = twinDiag('TWN-E005', 'node M01 binding tag X không tồn tại', 'twin/twin.yaml');
    expect(d.code).toBe('TWN-E005');
    expect(d.hint).toContain('twin.yaml');
  });
});
