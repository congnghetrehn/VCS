// Test schema journal/recording (P6.2.1 commit 1).
import { describe, expect, it } from 'vitest';
import {
  journalEventSchema,
  parseRecording,
  RecordingFormatError,
  serializeRecording,
  type RecordingFile,
} from './recording.js';

const HASH = 'a'.repeat(64);

function sample(): RecordingFile {
  return {
    header: {
      schema: 'vcs-recording',
      version: 1,
      id: 'rec-1',
      projectName: 'Crusher',
      projectHash: HASH,
      seed: 1,
      stepMs: 100,
      startStep: 0,
      startSimTimeMs: 0,
      deterministic: true,
      controllers: [{ id: 'PLC1', kind: 'builtin', deterministic: true }],
      snapshot: { format: 'vcs-sim-snapshot', version: 1 },
    },
    events: [
      {
        seq: 0, step: 0, offset: 0, simTimeMs: 0, source: 'hmi', applied: 'immediate',
        kind: 'tag.write', name: 'START_PB', value: true,
      },
      {
        seq: 1, step: 5, offset: 5, simTimeMs: 500, source: 'gateway', applied: 'step',
        kind: 'tag.write', name: 'LEVEL', value: 42,
      },
      {
        seq: 2, step: 5, offset: 5, simTimeMs: 500, source: 'watch', applied: 'immediate',
        kind: 'force', ref: 'DB_Motor.RUN', value: false,
      },
      {
        seq: 3, step: 6, offset: 6, simTimeMs: 600, source: 'api', applied: 'immediate',
        kind: 'timeScale', value: 'max',
      },
    ],
    footer: {
      schema: 'vcs-recording-footer', version: 1, endStep: 10, endSimTimeMs: 1000,
      totalSteps: 10, eventCount: 4, traceHash: HASH, warnings: [],
    },
  };
}

describe('recording JSON-lines', () => {
  it('serialize → parse round-trip giữ nguyên', () => {
    expect(parseRecording(serializeRecording(sample()))).toEqual(sample());
  });

  it('mọi kind sự kiện qua schema', () => {
    const base = { seq: 0, step: 0, offset: 0, simTimeMs: 0, source: 'test', applied: 'immediate' } as const;
    const kinds: unknown[] = [
      { ...base, kind: 'tag.write', name: 'A', value: 1 },
      { ...base, kind: 'plc.write', ref: 'M1', value: true },
      { ...base, kind: 'force', ref: 'M1', value: true },
      { ...base, kind: 'unforce', ref: 'M1' },
      { ...base, kind: 'fault.inject', request: { target: { equipment: 'BC01', fault: 'trip' } } },
      { ...base, kind: 'fault.clear', id: 'F-0001' },
      { ...base, kind: 'fault.clearAll' },
      { ...base, kind: 'fault.preset', equipment: 'BC01', preset: 'noRunFeedback' },
      { ...base, kind: 'source.set', equipment: 'BC01', spec: { kind: 'manual' } },
      { ...base, kind: 'manual.set', equipment: 'BC01', value: 3 },
      { ...base, kind: 'controller.runstop', action: 'stop' },
      { ...base, kind: 'timeScale', value: 2 },
      { ...base, kind: 'reset' },
      { ...base, kind: 'snapshot.restore', snapshot: { format: 'vcs-sim-snapshot' } },
    ];
    for (const k of kinds) expect(journalEventSchema.parse(k).kind).toBe((k as { kind: string }).kind);
    expect(kinds).toHaveLength(14);
  });

  it('khóa lạ trong sự kiện bị strict chặn', () => {
    expect(() =>
      journalEventSchema.parse({
        seq: 0, step: 0, offset: 0, simTimeMs: 0, source: 'hmi', applied: 'step',
        kind: 'reset', extra: 1,
      }),
    ).toThrow();
  });

  it('thiếu footer → REC-E003 nêu hướng sửa', () => {
    const text = serializeRecording(sample()).split('\n').slice(0, 2).join('\n');
    expect(() => parseRecording(text)).toThrow(RecordingFormatError);
    expect(() => parseRecording(text)).toThrow(/REC-E003/);
  });

  it('seq nhảy cóc → REC-E003', () => {
    const f = sample();
    const ev = f.events[1];
    if (ev !== undefined) ev.seq = 7;
    expect(() => parseRecording(serializeRecording(f))).toThrow(/seq 7/);
  });

  it('eventCount footer lệch → REC-E003', () => {
    const f = sample();
    f.footer.eventCount = 99;
    expect(() => parseRecording(serializeRecording(f))).toThrow(/eventCount 99/);
  });

  it('offset vượt totalSteps → REC-E003', () => {
    const f = sample();
    const ev = f.events[3];
    if (ev !== undefined) ev.offset = 11;
    expect(() => parseRecording(serializeRecording(f))).toThrow(/vượt totalSteps/);
  });

  it('JSON hỏng giữa file → REC-E003 kèm số dòng', () => {
    const lines = serializeRecording(sample()).split('\n');
    lines[1] = '{hỏng';
    expect(() => parseRecording(lines.join('\n'))).toThrow(/dòng 2/);
  });

  it('header projectHash sai định dạng → REC-E003', () => {
    const f = sample();
    f.header.projectHash = 'xyz';
    expect(() => parseRecording(serializeRecording(f))).toThrow(/header/);
  });
});
