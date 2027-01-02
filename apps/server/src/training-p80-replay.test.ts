// T8a-9 / PD8-2: phiên training cũ hai lớp sim + training ghim ở a0.
// Refactor hợp nhất hàm toán M2 không được làm lệch bất kỳ số nào dưới đây;
// sửa expected cho xanh bị cấm nếu không có quyết định tầng C.

import { describe, expect, it } from 'vitest';

import { P80_REPLAY_EXPECTED, runP80ReplayFixture } from './training-p80-replay.fixture.js';

describe('training replay ghim P8.0a a0 (TT01_NOISY/TT02_QUIET)', () => {
  it('trace/alarm/score/canonical khớp số ghim trên base chưa refactor, hai lần chạy', () => {
    for (let run = 0; run < 2; run += 1) {
      const r = runP80ReplayFixture();
      expect(r.traceHash).toBe(P80_REPLAY_EXPECTED.traceHash);
      expect(r.alarmHighMs).toBe(P80_REPLAY_EXPECTED.alarmHighMs);
      expect(r.alarmHhMs).toBe(P80_REPLAY_EXPECTED.alarmHhMs);
      expect(r.quietHighMs).toBe(P80_REPLAY_EXPECTED.quietHighMs);
      expect(r.finalNoisyRaw).toBe(P80_REPLAY_EXPECTED.finalNoisyRaw);
      expect(r.finalQuietRaw).toBe(P80_REPLAY_EXPECTED.finalQuietRaw);
      expect(r.score.earned).toBe(P80_REPLAY_EXPECTED.earned);
      expect(r.score.percent).toBe(P80_REPLAY_EXPECTED.percent);
      expect(r.score.verdict).toBe(P80_REPLAY_EXPECTED.verdict);
      expect(r.score.eventCount).toBe(P80_REPLAY_EXPECTED.eventCount);
      expect(r.score.duplicatesDropped).toBe(P80_REPLAY_EXPECTED.duplicatesDropped);
      expect(r.score.canonical).toBe(P80_REPLAY_EXPECTED.canonical);
      expect(r.resultHash).toBe(P80_REPLAY_EXPECTED.resultHash);
      // Ack đúng biên within và sequence từ trigger alarm là một phần số ghim.
      expect(r.score.rules.find((x) => x.id === 'r1')?.responseMs).toBe(30_000);
      expect(r.score.rules.find((x) => x.id === 'r2')?.completedSteps).toEqual([
        'setManual(AF01)',
        'stop(AF01)',
      ]);
    }
  });
});
