// Test EventBus — @vcs/server (M6 §3.3, P6.0.2): seq/topic, ring 500,
// resync, snapshot provider.

import { describe, expect, it } from 'vitest';
import { EventBus, EVENT_RING_SIZE, baseTopic } from './event-bus.js';

describe('EventBus', () => {
  it('seq tăng đơn điệu theo topic, độc lập giữa topic', () => {
    const bus = new EventBus();
    expect(bus.publish('sim', 'sim.state', { a: 1 }).seq).toBe(1);
    expect(bus.publish('sim', 'sim.state', { a: 2 }).seq).toBe(2);
    expect(bus.publish('tags', 'tags.delta', {}).seq).toBe(1);
    expect(bus.latestSeq('sim')).toBe(2);
    expect(bus.latestSeq('chua-co')).toBe(0);
  });

  it('subscribe nhận sự kiện; hủy đăng ký thì dừng; handler lỗi không sập publisher', () => {
    const bus = new EventBus();
    const seen: number[] = [];
    const unsub = bus.subscribe('jobs', (e) => seen.push(e.seq));
    bus.subscribe('jobs', () => {
      throw new Error('subscriber hỏng');
    });
    bus.publish('jobs', 'job.progress', {});
    unsub();
    bus.publish('jobs', 'job.progress', {});
    expect(seen).toEqual([1]);
  });

  it('resync phát lại đúng phần thiếu theo thứ tự', () => {
    const bus = new EventBus();
    for (let i = 0; i < 5; i++) bus.publish('sim', 'sim.state', { i });
    const res = bus.resync('sim', 2);
    expect(res.snapshotRequired).toBe(false);
    expect(res.events.map((e) => e.seq)).toEqual([3, 4, 5]);
    expect(res.latestSeq).toBe(5);
    expect(bus.resync('sim', 5).events).toEqual([]);
    expect(bus.resync('sim', 99).events).toEqual([]);
    expect(bus.resync('khong-co', 0)).toEqual({
      events: [],
      snapshotRequired: false,
      latestSeq: 0,
    });
  });

  it('quá ring 500 → snapshotRequired; biên ring vẫn phát lại được', () => {
    const bus = new EventBus();
    for (let i = 0; i < EVENT_RING_SIZE + 10; i++) bus.publish('tags', 'tags.delta', { i });
    // latest = 510, ring giữ 11..510.
    expect(bus.resync('tags', 0).snapshotRequired).toBe(true);
    expect(bus.resync('tags', 9).snapshotRequired).toBe(true);
    const edge = bus.resync('tags', 10);
    expect(edge.snapshotRequired).toBe(false);
    expect(edge.events).toHaveLength(EVENT_RING_SIZE);
    expect(edge.events[0]?.seq).toBe(11);
  });

  it('snapshot provider theo topic nền; chưa có → undefined', () => {
    const bus = new EventBus();
    expect(bus.snapshot('sim')).toBeUndefined();
    bus.setSnapshotProvider('tags', (topic) => ({ topic, values: [1] }));
    expect(bus.hasSnapshotProvider('tags:*')).toBe(true);
    expect(bus.snapshot('tags:Motor.Run')).toEqual({ topic: 'tags:Motor.Run', values: [1] });
    expect(baseTopic('fat:s1')).toBe('fat');
    expect(baseTopic('sim')).toBe('sim');
  });
});
