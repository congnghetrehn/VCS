// Test schema topology + catalog TOP + params hàng loạt thuần (P6.1.4 commit 1).
import { describe, expect, it } from 'vitest';
import { TOP_CATALOG } from './diagnostics-catalog.js';
import {
  applyEquipmentParamEdits,
  diffEquipmentParams,
  effectiveParamValue,
  equipmentParamsBodySchema,
  paramValuesEqual,
} from './equipment-params.js';
import type { EquipmentInstance } from './equipment.js';
import { topologyFileSchema, topologySaveBodySchema } from './topology.js';

describe('topology schema v1', () => {
  it('node equipment+x/y+group, cạnh kind/viaTag/note tùy chọn', () => {
    const parsed = topologyFileSchema.parse({
      schemaVersion: 1,
      nodes: [{ equipment: 'BC01', x: 0, y: 140, group: 'line1' }, { equipment: 'BC02' }],
      edges: [
        { id: 'e1', from: 'BC01', to: 'BC02', kind: 'material' },
        { id: 'e2', from: 'BC02', to: 'BC01', kind: 'interlock', viaTag: 'BC02_RUN_FB', note: 'khóa ngược' },
      ],
    });
    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.edges[1]?.viaTag).toBe('BC02_RUN_FB');
  });

  it('nodes/edges vắng mặt → mảng rỗng; schemaVersion khác 1 bị từ chối', () => {
    expect(topologyFileSchema.parse({ schemaVersion: 1 })).toEqual({
      schemaVersion: 1,
      nodes: [],
      edges: [],
    });
    expect(topologyFileSchema.safeParse({ schemaVersion: 2, nodes: [], edges: [] }).success).toBe(false);
  });

  it('kind lạ + tọa độ vô cực bị từ chối', () => {
    expect(
      topologyFileSchema.safeParse({
        schemaVersion: 1,
        nodes: [{ equipment: 'A', x: Number.POSITIVE_INFINITY }],
        edges: [{ id: 'e', from: 'A', to: 'B', kind: 'steam' }],
      }).success,
    ).toBe(false);
  });

  it('save body cần etag (null = tạo mới)', () => {
    expect(
      topologySaveBodySchema.safeParse({
        topology: { schemaVersion: 1, nodes: [], edges: [] },
        etag: null,
      }).success,
    ).toBe(true);
    expect(
      topologySaveBodySchema.safeParse({ topology: { schemaVersion: 1, nodes: [], edges: [] } })
        .success,
    ).toBe(false);
  });

  it('catalog TOP đủ E001–E006/W001–W003, severity đúng', () => {
    for (const code of ['TOP-E001', 'TOP-E002', 'TOP-E003', 'TOP-E004', 'TOP-E005', 'TOP-E006']) {
      expect(TOP_CATALOG.get(code)?.severity).toBe('error');
    }
    for (const code of ['TOP-W001', 'TOP-W002', 'TOP-W003']) {
      expect(TOP_CATALOG.get(code)?.severity).toBe('warning');
    }
    expect(TOP_CATALOG.entries()).toHaveLength(9);
  });
});

const DEFAULTS = { motor_dol: { startDelayMs: 500, ratedCurrentA: 10 } };
const EQUIPMENT: EquipmentInstance[] = [
  { id: 'BC01', model: 'motor_dol', params: { startDelayMs: 800 }, paramsProvenance: { startDelayMs: 'import' } },
  { id: 'BC02', model: 'motor_dol' },
  { id: 'BC03', model: 'motor_dol', params: { ratedCurrentA: 12 }, paramsProvenance: { ratedCurrentA: 'manual' } },
];

describe('params hàng loạt thuần', () => {
  it('set khác mặc định: ghi params + provenance manual, change cũ→mới kèm mặc định', () => {
    const r = applyEquipmentParamEdits(
      EQUIPMENT,
      [{ equipment: 'BC02', param: 'startDelayMs', value: 900 }],
      DEFAULTS,
    );
    expect(r.equipment[1]?.params).toEqual({ startDelayMs: 900 });
    expect(r.equipment[1]?.paramsProvenance).toEqual({ startDelayMs: 'manual' });
    expect(r.changes).toEqual([
      { equipment: 'BC02', param: 'startDelayMs', oldValue: 500, newValue: 900, defaultValue: 500, reset: false },
    ]);
    // Đầu vào không bị sửa.
    expect(EQUIPMENT[1]?.params).toBeUndefined();
  });

  it('reset xóa khóa param + provenance, không ghi giá trị mặc định', () => {
    const r = applyEquipmentParamEdits(
      EQUIPMENT,
      [{ equipment: 'BC01', param: 'startDelayMs', reset: true }],
      DEFAULTS,
    );
    expect(r.equipment[0]?.params).toBeUndefined();
    expect(r.equipment[0]?.paramsProvenance).toBeUndefined();
    expect(r.changes[0]).toMatchObject({ oldValue: 800, newValue: 500, reset: true });
  });

  it('set đúng mặc định = reset (xóa khóa thừa)', () => {
    const r = applyEquipmentParamEdits(
      EQUIPMENT,
      [{ equipment: 'BC03', param: 'ratedCurrentA', value: 10 }],
      DEFAULTS,
    );
    expect(r.equipment[2]?.params).toBeUndefined();
    expect(r.changes[0]).toMatchObject({ oldValue: 12, newValue: 10, reset: true });
  });

  it('set giá trị đang hiệu dụng: không change', () => {
    const r = applyEquipmentParamEdits(
      EQUIPMENT,
      [
        { equipment: 'BC01', param: 'startDelayMs', value: 800 },
        { equipment: 'BC02', param: 'ratedCurrentA', value: 10 },
      ],
      DEFAULTS,
    );
    expect(r.changes).toEqual([]);
  });

  it('edit trùng ô: edit sau thắng, change tính từ gốc', () => {
    const r = applyEquipmentParamEdits(
      EQUIPMENT,
      [
        { equipment: 'BC02', param: 'startDelayMs', value: 700 },
        { equipment: 'BC02', param: 'startDelayMs', value: 950 },
      ],
      DEFAULTS,
    );
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]?.newValue).toBe(950);
  });

  it('thiết bị không tồn tại gom vào unknownEquipment, không bịa', () => {
    const r = applyEquipmentParamEdits(
      EQUIPMENT,
      [{ equipment: 'XX01', param: 'startDelayMs', value: 1 }],
      DEFAULTS,
    );
    expect(r.unknownEquipment).toEqual(['XX01']);
    expect(r.changes).toEqual([]);
  });

  it('nhiều thiết bị một giao dịch: changes theo thứ tự edit', () => {
    const r = applyEquipmentParamEdits(
      EQUIPMENT,
      [
        { equipment: 'BC01', param: 'ratedCurrentA', value: 11 },
        { equipment: 'BC02', param: 'ratedCurrentA', value: 11 },
        { equipment: 'BC03', param: 'ratedCurrentA', value: 11 },
      ],
      DEFAULTS,
    );
    expect(r.changes.map((c) => c.equipment)).toEqual(['BC01', 'BC02', 'BC03']);
    expect(r.changes.map((c) => c.oldValue)).toEqual([10, 10, 12]);
  });

  it('diffEquipmentParams: chỉ ô hiệu dụng đổi, reset khi khóa bị xóa', () => {
    const after = applyEquipmentParamEdits(
      EQUIPMENT,
      [
        { equipment: 'BC01', param: 'startDelayMs', reset: true },
        { equipment: 'BC02', param: 'startDelayMs', value: 600 },
      ],
      DEFAULTS,
    ).equipment;
    expect(diffEquipmentParams(EQUIPMENT, after, DEFAULTS)).toEqual([
      { equipment: 'BC01', param: 'startDelayMs', oldValue: 800, newValue: 500, defaultValue: 500, reset: true },
      { equipment: 'BC02', param: 'startDelayMs', oldValue: 500, newValue: 600, defaultValue: 500, reset: false },
    ]);
  });

  it('effectiveParamValue + paramValuesEqual biên', () => {
    expect(effectiveParamValue(EQUIPMENT[0] as EquipmentInstance, 'ratedCurrentA', DEFAULTS.motor_dol)).toBe(10);
    expect(paramValuesEqual(1, 1)).toBe(true);
    expect(paramValuesEqual('a', 'b')).toBe(false);
    expect(paramValuesEqual({ a: 1 }, { a: 1 })).toBe(true);
    expect(paramValuesEqual(undefined, 0)).toBe(false);
  });

  it('body schema: edit thiếu value/reset hoặc cả hai bị từ chối', () => {
    expect(equipmentParamsBodySchema.safeParse({ edits: [{ equipment: 'A', param: 'p' }] }).success).toBe(false);
    expect(
      equipmentParamsBodySchema.safeParse({
        edits: [{ equipment: 'A', param: 'p', value: 1, reset: true }],
      }).success,
    ).toBe(false);
    expect(
      equipmentParamsBodySchema.safeParse({ edits: [{ equipment: 'A', param: 'p', reset: true }] }).success,
    ).toBe(true);
  });
});
