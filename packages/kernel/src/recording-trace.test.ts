// Test capture trace recording + derive/seek replay (P6.2.5 commit 2).
import { describe, expect, it } from 'vitest';
import { ManualClock } from './clock.js';
import { TagDB } from './tags.js';
import { RecordingTraceCapture } from './recording-trace.js';
import type { TagDef } from '@vcs/schemas';

function def(name: string, type: TagDef['type'], area: TagDef['area']): TagDef {
  return { name, type, area, controller: 'PLC1' } as TagDef;
}

describe('RecordingTraceCapture', () => {
  it('giá trị đầu + điểm đổi, chuỗi/M-DB vào độ phủ không bịa', () => {
    const clock = new ManualClock();
    const tags = new TagDB(
      [def('RUN_FB', 'Bool', 'Q'), def('LEVEL', 'Real', 'I'), def('MSG', 'String', 'Q')],
      clock,
    );
    let offset = 0;
    const capture = new RecordingTraceCapture(
      tags,
      [def('RUN_FB', 'Bool', 'Q'), def('DB1.X', 'Int', 'DB'), def('M_FLAG', 'Bool', 'M')],
      () => offset,
      {
        recordingId: 'rec-1', provenance: 'recorded', deterministic: true,
        stepMs: 100, startSimTimeMs: 0,
      },
    );
    capture.begin();
    offset = 3;
    clock.advance(300);
    tags.write('RUN_FB', true, 'system');
    tags.write('LEVEL', 42.5, 'system');
    tags.write('MSG', 'hello', 'system');
    tags.flush();
    const file = capture.finish(10);
    expect(file.header.tags).toEqual([
      { name: 'RUN_FB', kind: 'bool' },
      { name: 'LEVEL', kind: 'number' },
    ]);
    expect(file.header.coverage.skippedStringTags).toEqual(['MSG']);
    expect(file.header.coverage.skippedMdbTags).toEqual(['DB1.X', 'M_FLAG']);
    expect(file.points).toContainEqual({ tag: 'RUN_FB', offset: 0, simTimeMs: 0, value: false });
    expect(file.points).toContainEqual({ tag: 'RUN_FB', offset: 3, simTimeMs: 300, value: true });
    expect(file.points.some((p) => p.tag === 'LEVEL' && p.value === 42.5)).toBe(true);
    expect(file.points.some((p) => p.tag === 'MSG')).toBe(false);
  });

  it('trần điểm: droppedTotal đếm, không cắt im lặng', () => {
    const clock = new ManualClock();
    const tags = new TagDB([def('LEVEL', 'Real', 'I')], clock);
    const capture = new RecordingTraceCapture(tags, [], () => 1, {
      recordingId: 'rec-1', provenance: 'recorded', deterministic: true,
      stepMs: 100, startSimTimeMs: 0, capPoints: 2,
    });
    capture.begin();
    for (const v of [1, 2, 3]) {
      tags.write('LEVEL', v, 'system');
      tags.flush();
    }
    const file = capture.finish(5);
    expect(file.footer.pointCount).toBe(2);
    expect(file.footer.droppedTotal).toBe(2);
  });

  it('NaN không vào trace JSON, đếm dropped', () => {
    const clock = new ManualClock();
    const tags = new TagDB([def('LEVEL', 'Real', 'I')], clock);
    const capture = new RecordingTraceCapture(tags, [], () => 1, {
      recordingId: 'rec-1', provenance: 'recorded', deterministic: true,
      stepMs: 100, startSimTimeMs: 0,
    });
    capture.begin();
    tags.write('LEVEL', Number.NaN, 'system');
    tags.flush();
    const file = capture.finish(5);
    expect(file.points.every((p) => typeof p.value !== 'number' || Number.isFinite(p.value))).toBe(true);
    expect(file.footer.droppedTotal).toBe(1);
  });
});
