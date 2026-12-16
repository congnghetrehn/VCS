// Unit test trực tiếp cho `dbForFb` (ir-testkit) — D-009/A23.
import { describe, expect, it } from 'vitest';
import { dbForFb, fbBlock, iface, v } from './ir-testkit.js';

describe('dbForFb', () => {
  it('IN_OUT kích thước tự nhiên, field hiện (A23)', () => {
    const fb = fbBlock(
      'FB_T',
      iface([v('a', 'Bool')], [v('q', 'Bool')], [v('io', 'Int')], [v('st', 'Int')], []),
      [],
    );
    const db = dbForFb('FB_T', 'DB_T', fb.interface);
    // P5.0/OQ-400 (section bắt đầu chẵn, tổng không làm tròn): a byte 0
    // bit 0 (IN); q byte 2 bit 0 (OUT bắt đầu chẵn); io: Int byte 4 (IN_OUT);
    // st: Int byte 6 (VAR) → tổng 8 (trước P5.0: q byte 0 bit 1, tổng 6).
    expect(db.fields.map((f) => [f.name, f.byteOffset, f.size])).toEqual([
      ['a', 0, 1],
      ['q', 2, 1],
      ['io', 4, 2],
      ['st', 6, 2],
    ]);
    expect(db.size).toBe(8);
    expect(db.fbName).toBe('FB_T');
  });
});
