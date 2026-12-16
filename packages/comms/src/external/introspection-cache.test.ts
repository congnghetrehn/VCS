// Test IntrospectionCache — @vcs/comms (M5 §6.5, C6).
import { describe, expect, it } from 'vitest';
import type { TagValue } from '@vcs/schemas';
import { IntrospectionCache } from './introspection-cache.js';

function manualNow(start = 1000): { now: () => number; advance: (ms: number) => void } {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe('IntrospectionCache — watch set', () => {
  it('watch thêm ref, idempotent, watchedRefs giữ thứ tự đăng ký', () => {
    const cache = new IntrospectionCache();
    cache.watch(['A', 'B']);
    cache.watch(['B', 'C']);
    expect(cache.watchedRefs()).toEqual(['A', 'B', 'C']);
  });

  it('vượt watchMax → loại ref cũ nhất (FIFO)', () => {
    const cache = new IntrospectionCache({ watchMax: 2 });
    cache.watch(['A', 'B', 'C']);
    expect(cache.watchedRefs()).toEqual(['B', 'C']);
    cache.watch(['D']);
    expect(cache.watchedRefs()).toEqual(['C', 'D']);
  });

  it('unwatch bỏ ref khỏi watch set, không xóa giá trị cache', () => {
    const clock = manualNow();
    const cache = new IntrospectionCache({ now: clock.now });
    cache.update([{ ref: 'A', value: 1 }]);
    cache.watch(['A']);
    cache.unwatch(['A']);
    expect(cache.watchedRefs()).toEqual([]);
    expect(cache.read('A')).toEqual({ value: 1, ageMs: 0 });
  });

  it('watchMax < 1 → RangeError', () => {
    expect(() => new IntrospectionCache({ watchMax: 0 })).toThrow(RangeError);
    expect(() => new IntrospectionCache({ watchMax: 1.5 })).toThrow(RangeError);
  });
});

describe('IntrospectionCache — read/update', () => {
  it('read ref chưa update → undefined + tự watch ref đó', () => {
    const cache = new IntrospectionCache();
    expect(cache.read('M_CNT')).toBeUndefined();
    expect(cache.watchedRefs()).toEqual(['M_CNT']);
  });

  it('update rồi read → giá trị + ageMs theo đồng hồ tiêm', () => {
    const clock = manualNow(1000);
    const cache = new IntrospectionCache({ now: clock.now });
    cache.update(
      new Map<string, TagValue>([
        ['A', 1],
        ['B', true],
      ]),
    );
    clock.advance(250);
    expect(cache.read('A')).toEqual({ value: 1, ageMs: 250 });
    expect(cache.read('B')).toEqual({ value: true, ageMs: 250 });
  });

  it('update lần 2 làm mới tuổi của ref đó, ref khác giữ tuổi cũ', () => {
    const clock = manualNow(0);
    const cache = new IntrospectionCache({ now: clock.now });
    cache.update([{ ref: 'A', value: 1 }]);
    clock.advance(100);
    cache.update([{ ref: 'B', value: 2 }]);
    clock.advance(50);
    expect(cache.read('A')).toEqual({ value: 1, ageMs: 150 });
    expect(cache.read('B')).toEqual({ value: 2, ageMs: 50 });
  });

  it('read không tự watch ref đã có giá trị', () => {
    const cache = new IntrospectionCache();
    cache.update([{ ref: 'A', value: 1 }]);
    cache.read('A');
    expect(cache.watchedRefs()).toEqual([]);
  });
});

describe('IntrospectionCache — queued writes', () => {
  it('queueWrite last-write-wins; takeQueuedWrites lấy theo thứ tự + xóa hàng', () => {
    const cache = new IntrospectionCache();
    cache.queueWrite('A', 1);
    cache.queueWrite('B', true);
    cache.queueWrite('A', 2);
    expect(cache.queuedCount).toBe(2);
    expect(cache.takeQueuedWrites()).toEqual([
      { ref: 'A', value: 2 },
      { ref: 'B', value: true },
    ]);
    expect(cache.queuedCount).toBe(0);
    expect(cache.takeQueuedWrites()).toEqual([]);
  });

  it('clear xóa cache + watch set + hàng ghi', () => {
    const cache = new IntrospectionCache();
    cache.update([{ ref: 'A', value: 1 }]);
    cache.watch(['B']);
    cache.queueWrite('C', 3);
    cache.clear();
    expect(cache.watchedRefs()).toEqual([]);
    expect(cache.queuedCount).toBe(0);
    // read sau clear → chưa có giá trị (và tự watch lại ref đó).
    expect(cache.read('A')).toBeUndefined();
    expect(cache.watchedRefs()).toEqual(['A']);
  });
});
