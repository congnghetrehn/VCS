import { describe, expect, it } from 'vitest';
import { applyOverlay, canonicalHash, diffOverlay, forkMetric, parsePath, threeWay, type JsonValue } from './index.js';

const base: JsonValue = {
  slots: [
    { id: 'conveyor', scope: 'supplied', items: [
      { id: 'BC01', eq: 'BC01', state: 'on' }, { id: 'BC02', eq: 'BC02', state: 'on' },
    ] },
    { id: 'feeder', scope: 'supplied', state: 'on' },
  ],
  parameters: { capacityTph: 600 },
};

describe('overlay apply', () => {
  it('set theo khóa id + add + remove có reason', () => {
    const r = applyOverlay(base, [
      { op: 'set', path: 'slots[id=conveyor].items[id=BC02].state', value: 'off', reason: 'không có trong list' },
      { op: 'add', path: 'slots[id=conveyor].items', value: { id: 'BC03', eq: 'BC03', state: 'on' }, reason: 'list rev B' },
      { op: 'set', path: 'slots[id=feeder].scope', value: 'existing', reason: 'giữ feeder cũ' },
    ]);
    expect(r.diagnostics).toEqual([]);
    const doc = r.doc as { slots: Array<{ items?: Array<{ id: string; state: string }>; scope: string }> };
    expect(doc.slots[0]?.items?.map((i) => `${i.id}:${i.state}`)).toEqual(['BC01:on', 'BC02:off', 'BC03:on']);
    expect(doc.slots[1]?.scope).toBe('existing');
  });
  it('path chỉ số mảng bị từ chối OVL-E001', () => {
    expect(parsePath('slots[0].state').diagnostic?.code).toBe('OVL-E001');
    const r = applyOverlay(base, [{ op: 'set', path: 'slots[0].state', value: 'off' }]);
    expect(r.diagnostics[0]?.code).toBe('OVL-E001');
  });
  it('path không tồn tại OVL-E002, add trùng OVL-E003, remove thiếu reason OVL-E004', () => {
    expect(applyOverlay(base, [{ op: 'set', path: 'slots[id=nope].state', value: 'off' }]).diagnostics[0]?.code).toBe('OVL-E002');
    expect(applyOverlay(base, [{ op: 'add', path: 'slots[id=conveyor].items', value: { id: 'BC01', eq: 'BC01', state: 'on' } }]).diagnostics[0]?.code).toBe('OVL-E003');
    expect(applyOverlay(base, [{ op: 'remove', path: 'slots[id=conveyor].items[id=BC01]' }]).diagnostics[0]?.code).toBe('OVL-E004');
  });
  it('base sha256 lệch bị từ chối OVL-E005', () => {
    const r = applyOverlay(base, [], { expectedSha256: 'a'.repeat(64), actualSha256: 'b'.repeat(64) });
    expect(r.diagnostics[0]?.code).toBe('OVL-E005');
  });
  it('apply idempotent + hash không phụ thuộc thứ tự khóa', () => {
    const ops = [{ op: 'set' as const, path: 'parameters.capacityTph', value: 700 }];
    const once = applyOverlay(base, ops).doc;
    const twice = applyOverlay(once, ops).doc;
    expect(twice).toEqual(once);
    expect(canonicalHash({ a: 1, b: { c: 2, d: 3 } })).toBe(canonicalHash({ b: { d: 3, c: 2 }, a: 1 }));
  });
});

describe('overlay diff/3-way/fork', () => {
  it('property apply(b, diff(b,x)) == x', () => {
    const target = applyOverlay(base, [
      { op: 'set', path: 'slots[id=conveyor].items[id=BC02].state', value: 'off' },
      { op: 'add', path: 'slots[id=conveyor].items', value: { id: 'BC03', eq: 'BC03', state: 'on' }, reason: 'x' },
      { op: 'set', path: 'parameters.capacityTph', value: 800 },
    ]).doc;
    const ops = diffOverlay(base, target);
    expect(applyOverlay(base, ops).doc).toEqual(target);
  });
  it('3-way: sửa khác chỗ tự áp, cùng chỗ xung đột, thừa bị nhận diện', () => {
    const newBase = applyOverlay(base, [
      { op: 'set', path: 'parameters.capacityTph', value: 700 },
      { op: 'set', path: 'slots[id=feeder].state', value: 'off' },
    ]).doc;
    const r = threeWay(base, newBase, [
      { op: 'set', path: 'slots[id=feeder].state', value: 'on', reason: 'giữ chạy' },
      { op: 'set', path: 'parameters.capacityTph', value: 700 },
    ]);
    expect(r.conflicts.map((c) => c.path)).toContain('slots[id=feeder].state');
    expect(r.redundant.map((o) => o.path)).toContain('parameters.capacityTph');
  });
  it('fork metric >30% khuyến nghị fork', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      op: 'add' as const, path: 'slots[id=conveyor].items',
      value: { id: `BC1${String(i)}`, eq: `BC1${String(i)}`, state: 'on' }, reason: 'x',
    }));
    expect(forkMetric(base, many).recommendFork).toBe(true);
    expect(forkMetric(base, [{ op: 'set', path: 'parameters.capacityTph', value: 1 }]).recommendFork).toBe(false);
  });
  it('ca M8: scene con kế thừa scene cha, sự kiện theo id', () => {
    const scene: JsonValue = {
      plant: [{ id: 'CR01', state: 'on' }],
      interfaces: [{ id: 'upstreamPermissive', direction: 'in' }],
      events: [{ id: 'ev1', atS: 10 }],
    };
    const child = applyOverlay(scene, [
      { op: 'set', path: 'plant[id=CR01].state', value: 'off', reason: 'kịch bản con' },
      { op: 'add', path: 'events', value: { id: 'ev2', atS: 20 }, reason: 'thêm sự kiện' },
      { op: 'remove', path: 'events[id=ev1]', reason: 'bỏ sự kiện cha' },
    ]);
    expect(child.diagnostics).toEqual([]);
    expect(child.doc).toEqual({
      plant: [{ id: 'CR01', state: 'off' }],
      interfaces: [{ id: 'upstreamPermissive', direction: 'in' }],
      events: [{ id: 'ev2', atS: 20 }],
    });
  });
});
