// Test RingLog — @vcs/comms (M4 §5.4, P4.6).
// Dung lượng vòng 1000, verbose giới hạn 200 mục/s, lọc theo
// since/gateway/level/kind, listener onEntry.
import { describe, expect, it } from 'vitest';
import { RingLog, RING_LOG_CAPACITY, RING_LOG_MAX_VERBOSE_PER_SECOND } from './log.js';

function entry(i: number, opts: { gateway?: string; level?: 'debug' | 'info' | 'warn' | 'error'; kind?: 'request' | 'session' | 'write' | 'error' | 'info' } = {}) {
  return {
    gateway: opts.gateway ?? 'gw1',
    level: opts.level ?? 'info',
    kind: opts.kind ?? 'info',
    summary: `mục ${String(i)}`,
  } as const;
}

describe('RingLog', () => {
  it('giữ tối đa 1000 mục, mục cũ nhất bị đẩy ra trước', () => {
    const log = new RingLog();
    for (let i = 0; i < RING_LOG_CAPACITY + 5; i++) log.push(entry(i));
    const all = log.entries();
    expect(all).toHaveLength(RING_LOG_CAPACITY);
    expect(all[0]?.summary).toBe('mục 5');
    expect(all.at(-1)?.summary).toBe(`mục ${String(RING_LOG_CAPACITY + 4)}`);
  });

  it('timestamp = now(), thứ tự chèn giữ nguyên', () => {
    let now = 5000;
    const log = new RingLog({ now: () => now });
    log.push(entry(1));
    now = 5001;
    log.push(entry(2));
    const all = log.entries();
    expect(all[0]?.tWallMs).toBe(5000);
    expect(all[1]?.tWallMs).toBe(5001);
    expect(all[0]?.summary).toBe('mục 1');
    expect(all[1]?.summary).toBe('mục 2');
  });

  it('lọc since: chỉ trả mục có tWallMs > since', () => {
    let now = 1000;
    const log = new RingLog({ now: () => now });
    for (let i = 0; i < 5; i++) {
      log.push(entry(i));
      now += 1;
    }
    const tail = log.entries({ since: 1002 });
    expect(tail.map((e) => e.summary)).toEqual(['mục 3', 'mục 4']);
  });

  it('lọc gateway + level + kind kết hợp', () => {
    const log = new RingLog();
    log.push(entry(1, { gateway: 'gw1', level: 'info', kind: 'info' }));
    log.push(entry(2, { gateway: 'gw1', level: 'warn', kind: 'error' }));
    log.push(entry(3, { gateway: 'gw2', level: 'error', kind: 'error' }));
    log.push(entry(4, { gateway: 'gw2', level: 'debug', kind: 'request' }));
    expect(log.entries({ gateway: 'gw1' })).toHaveLength(2);
    expect(log.entries({ level: 'warn' })).toHaveLength(1);
    expect(log.entries({ kind: 'error' })).toHaveLength(2);
    expect(log.entries({ gateway: 'gw2', level: 'error' })).toHaveLength(1);
  });

  it('clear() xóa hết mục và reset dropped', () => {
    const log = new RingLog();
    log.push(entry(1));
    log.push(entry(2, { kind: 'request' }));
    expect(log.entries()).toHaveLength(1);
    log.clear();
    expect(log.entries()).toHaveLength(0);
    expect(log.dropped).toBe(0);
  });

  it('request bị bỏ khi verbose tắt, dropped tăng', () => {
    const log = new RingLog();
    log.push(entry(1, { kind: 'request' }));
    expect(log.entries()).toHaveLength(0);
    expect(log.dropped).toBe(1);
    expect(log.isVerbose('gw1')).toBe(false);
  });

  it('request được ghi khi verbose bật; mục khác luôn được ghi', () => {
    const log = new RingLog();
    log.setVerbose('gw1', true);
    log.push(entry(1, { kind: 'request' }));
    log.push(entry(2, { kind: 'session' }));
    log.setVerbose('gw1', false);
    log.push(entry(3, { kind: 'request' }));
    log.push(entry(4, { level: 'error', kind: 'error' }));
    const all = log.entries();
    expect(all.map((e) => e.summary)).toEqual(['mục 1', 'mục 2', 'mục 4']);
    expect(log.dropped).toBe(1);
  });

  it('verbose giới hạn 200 request/s: vượt thì bỏ, sang giây mới lại ghi', () => {
    let now = 10000;
    const log = new RingLog({ now: () => now });
    log.setVerbose('gw1', true);
    for (let i = 0; i < RING_LOG_MAX_VERBOSE_PER_SECOND + 50; i++) {
      log.push(entry(i, { kind: 'request' }));
    }
    expect(log.entries({ kind: 'request' })).toHaveLength(RING_LOG_MAX_VERBOSE_PER_SECOND);
    expect(log.dropped).toBe(50);
    now += 1001;
    log.push(entry(999, { kind: 'request' }));
    expect(log.entries({ kind: 'request' })).toHaveLength(RING_LOG_MAX_VERBOSE_PER_SECOND + 1);
    expect(log.dropped).toBe(50);
  });

  it('verbose theo từng gateway: gateway khác vẫn bị chặn', () => {
    const log = new RingLog();
    log.setVerbose('gw1', true);
    log.push(entry(1, { gateway: 'gw1', kind: 'request' }));
    log.push(entry(2, { gateway: 'gw2', kind: 'request' }));
    expect(log.entries()).toHaveLength(1);
    expect(log.entries()[0]?.gateway).toBe('gw1');
  });

  it('onEntry nhận đúng các mục vừa push (kể cả khi listener đăng ký sau)', () => {
    const log = new RingLog();
    const seen: string[] = [];
    log.onEntry((entries) => {
      for (const e of entries) seen.push(e.summary);
    });
    log.push(entry(1));
    log.push(entry(2, { kind: 'request' })); // bị bỏ → listener không nhận
    log.setVerbose('gw1', true);
    log.push(entry(3, { kind: 'request' }));
    expect(seen).toEqual(['mục 1', 'mục 3']);
  });

  it('listener lỗi không làm hỏng push', () => {
    const log = new RingLog();
    log.onEntry(() => {
      throw new Error('listener hỏng');
    });
    expect(() => log.push(entry(1))).not.toThrow();
    expect(log.entries()).toHaveLength(1);
  });

  it('mục session/write/error/info không bị giới hạn tốc độ', () => {
    const now = 20000;
    const log = new RingLog({ now: () => now });
    for (let i = 0; i < 250; i++) log.push(entry(i, { kind: 'session' }));
    expect(log.entries()).toHaveLength(250);
    expect(log.dropped).toBe(0);
  });
});
