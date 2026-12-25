// Test converter recording → test (P6.2.5 commit 1): tính tay timeline.
import { describe, expect, it } from 'vitest';
import type {
  JournalEvent,
  RecordingFile,
  RecordingTraceFile,
} from '@vcs/schemas';
import { convertRecordingToTest, suggestExpectations } from './convert.js';
import { loadTestFile } from '../dsl/load.js';

const HASH = 'b'.repeat(64);

function ev(partial: Record<string, unknown>): JournalEvent {
  return {
    seq: 0, step: 0, offset: 0, simTimeMs: 0, source: 'hmi', applied: 'immediate',
    ...partial,
  } as JournalEvent;
}

function file(events: JournalEvent[], opts: Partial<RecordingFile['header']> = {}, totalSteps = 20): RecordingFile {
  return {
    header: {
      schema: 'vcs-recording', version: 1, id: 'rec-9', label: 'ca sáng',
      projectName: 'Crusher', projectHash: HASH, seed: 1, stepMs: 100,
      startStep: 0, startSimTimeMs: 0, deterministic: true,
      controllers: [{ id: 'PLC1', kind: 'builtin', deterministic: true }],
      snapshot: {},
      ...opts,
    },
    events,
    footer: {
      schema: 'vcs-recording-footer', version: 1, endStep: totalSteps,
      endSimTimeMs: totalSteps * 100, totalSteps, eventCount: events.length,
      traceHash: HASH, warnings: [],
    },
  };
}

function trace(points: RecordingTraceFile['points'], tags: RecordingTraceFile['header']['tags']): RecordingTraceFile {
  return {
    header: {
      schema: 'vcs-recording-trace', version: 1, recordingId: 'rec-9',
      provenance: 'recorded', deterministic: true, stepMs: 100,
      startSimTimeMs: 0, totalSteps: 20, tags,
      coverage: { capturedTags: tags.length, skippedStringTags: [], skippedMdbTags: [], droppedTotal: 0 },
    },
    points,
    footer: { schema: 'vcs-recording-trace-footer', version: 1, pointCount: points.length, droppedTotal: 0 },
  };
}

describe('convertRecordingToTest steps', () => {
  it('tag.write + wait delta offset×stepMs, cùng offset giữ seq', () => {
    const r = convertRecordingToTest(file([
      ev({ seq: 0, offset: 0, kind: 'tag.write', name: 'START_PB', value: true }),
      ev({ seq: 1, offset: 5, simTimeMs: 500, kind: 'tag.write', name: 'LEVEL_SP', value: 42 }),
      ev({ seq: 2, offset: 5, simTimeMs: 500, kind: 'tag.write', name: 'STOP_PB', value: true }),
    ]), { slug: 'start-cr01' });
    expect(r.steps).toEqual([
      { set: { START_PB: true } },
      { wait: 500 },
      { set: { LEVEL_SP: 42 } },
      { set: { STOP_PB: true } },
      { wait: 1500 },
    ]);
    expect(r.blocked).toEqual([]);
    expect(r.yaml).toContain('source: recording');
    expect(r.yaml).toContain('tests/recorded'.slice(0, 0) + 'recorded-start-cr01');
  });

  it('YAML nạp được bằng loadTestFile + generated.recording', () => {
    const r = convertRecordingToTest(file([
      ev({ seq: 0, kind: 'tag.write', name: 'START_PB', value: true }),
    ]), { slug: 'x1' });
    const loaded = loadTestFile(r.yaml, 'tests/recorded/x1.test.yaml');
    expect(loaded.diagnostics).toEqual([]);
    expect(loaded.program?.tests[0]?.generated).toMatchObject({ source: 'recording', recording: 'rec-9' });
  });

  it('pulse chỉ khi duyệt seq + có ghi ngược; mặc định set+wait', () => {
    const events = [
      ev({ seq: 0, offset: 0, kind: 'tag.write', name: 'START_PB', value: true }),
      ev({ seq: 1, offset: 2, simTimeMs: 200, kind: 'tag.write', name: 'START_PB', value: false }),
    ];
    const def = convertRecordingToTest(file(events), { slug: 'p1' });
    expect(def.steps[0]).toEqual({ set: { START_PB: true } });
    const pulsed = convertRecordingToTest(file(events), { slug: 'p1', pulseSeqs: [0] });
    expect(pulsed.steps[0]).toEqual({ pulse: { tag: 'START_PB', ms: 200, value: true } });
    expect(pulsed.steps).not.toContainEqual({ set: { START_PB: false } });
  });

  it('pulse duyệt nhưng không có ghi ngược → cảnh báo + set', () => {
    const r = convertRecordingToTest(file([
      ev({ seq: 0, kind: 'tag.write', name: 'START_PB', value: true }),
    ]), { slug: 'p2', pulseSeqs: [0] });
    expect(r.steps[0]).toEqual({ set: { START_PB: true } });
    expect(r.warnings.some((w) => w.code === 'REC-W006')).toBe(true);
  });

  it('fault inject/clear một active → clearFault equipment; clearAll → all', () => {
    const r = convertRecordingToTest(file([
      ev({ seq: 0, offset: 1, kind: 'fault.inject', request: { target: { equipment: 'CR01', fault: 'overload' }, when: { at: 'after', afterMs: 1000 }, durationMs: 5000 } }),
      ev({ seq: 1, offset: 10, kind: 'fault.clear', id: 'F-0001' }),
      ev({ seq: 2, offset: 12, kind: 'fault.clearAll' }),
    ]), { slug: 'f1' });
    expect(r.steps).toContainEqual({
      inject: { equipment: 'CR01', fault: 'overload', at: 1000, duration: 5000 },
    });
    expect(r.steps).toContainEqual({ clearFault: { equipment: 'CR01' } });
    expect(r.steps).toContainEqual({ clearFault: 'all' });
    expect(r.blocked).toEqual([]);
  });

  it('fault.clear nhập nhằng (2 active) → blocked REC-E007; override gỡ chặn', () => {
    const events = [
      ev({ seq: 0, offset: 0, kind: 'fault.inject', request: { target: { equipment: 'CR01', fault: 'overload' }, when: { at: 'now' } } }),
      ev({ seq: 1, offset: 1, kind: 'fault.inject', request: { target: { equipment: 'BC01', signal: 'runFb', type: 'stuck' }, when: { at: 'now' }, params: { value: false } } }),
      ev({ seq: 2, offset: 5, kind: 'fault.clear', id: 'F-0002' }),
    ];
    const r = convertRecordingToTest(file(events), { slug: 'f2' });
    expect(r.blocked).toHaveLength(1);
    expect(r.blocked[0]?.code).toBe('REC-E007');
    expect(r.steps).toContainEqual({
      inject: { equipment: 'BC01', signal: 'runFb', type: 'stuck', params: { value: false } },
    });
    const fixed = convertRecordingToTest(file(events), {
      slug: 'f2', faultClearEquipment: { '2': 'BC01' },
    });
    expect(fixed.blocked).toEqual([]);
    expect(fixed.steps).toContainEqual({ clearFault: { equipment: 'BC01' } });
  });

  it('preset có lịch chèn wait + cảnh báo; source/manual/force/plcWrite/controller map DSL', () => {
    const r = convertRecordingToTest(file([
      ev({ seq: 0, offset: 0, kind: 'fault.preset', equipment: 'CR01', preset: 'trip', when: { at: 'after', afterMs: 300 } }),
      ev({ seq: 1, offset: 10, kind: 'source.set', equipment: 'BIN01', spec: { kind: 'const', value: 100 }, name: 'inflow' }),
      ev({ seq: 2, offset: 11, kind: 'manual.set', equipment: 'LSH01', value: true }),
      ev({ seq: 3, offset: 12, kind: 'force', ref: 'DB_M.RUN', value: true }),
      ev({ seq: 4, offset: 13, kind: 'unforce', ref: 'DB_M.RUN' }),
      ev({ seq: 5, offset: 14, kind: 'plc.write', ref: 'DB_M.SP', value: 7 }),
      ev({ seq: 6, offset: 15, kind: 'controller.runstop', controller: 'PLC1', action: 'run' }),
    ]), { slug: 'mix' });
    expect(r.steps).toContainEqual({ wait: 300 });
    expect(r.steps).toContainEqual({ inject: { equipment: 'CR01', preset: 'trip' } });
    expect(r.steps).toContainEqual({ source: { equipment: 'BIN01', spec: { kind: 'const', value: 100 }, name: 'inflow' } });
    expect(r.steps).toContainEqual({ source: { equipment: 'LSH01', value: true } });
    expect(r.steps).toContainEqual({ force: { 'DB_M.RUN': true } });
    expect(r.steps).toContainEqual({ unforce: ['DB_M.RUN'] });
    expect(r.steps).toContainEqual({ plcWrite: { 'DB_M.SP': 7 } });
    expect(r.steps).toContainEqual({ controller: { action: 'start', id: 'PLC1' } });
    expect(r.warnings.some((w) => w.code === 'REC-W006')).toBe(true);
  });

  it('timeScale bỏ kèm REC-W006; reset/restore/alarm.* blocked REC-E007 không nuốt', () => {
    const r = convertRecordingToTest(file([
      ev({ seq: 0, offset: 0, kind: 'timeScale', value: 2 }),
      ev({ seq: 1, offset: 3, kind: 'reset' }),
      ev({ seq: 2, offset: 6, kind: 'snapshot.restore', snapshot: {} }),
      ev({ seq: 3, offset: 7, kind: 'alarm.ack', alarmId: 'ALM_FN', actor: 'e', role: 'engineer', source: 'api' }),
      ev({ seq: 4, offset: 8, kind: 'alarm.shelve', alarmId: 'ALM_FN', actor: 'e', role: 'engineer', durationMs: 60000, source: 'api' }),
    ]), { slug: 'blk' });
    expect(r.warnings.some((w) => w.code === 'REC-W006' && w.seq === 0)).toBe(true);
    expect(r.blocked.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
    expect(r.yaml).toContain('REC-E007 BLOCKED');
  });

  it('recording giữa trạng thái → REC-W007 + setup suggestion; controller ngoài → REC-W007', () => {
    const r = convertRecordingToTest(
      file([], { startStep: 100, startSimTimeMs: 10000, deterministic: false }),
      { slug: 'mid' },
    );
    expect(r.warnings.filter((w) => w.code === 'REC-W007')).toHaveLength(2);
    expect(r.setupSuggestions.length).toBeGreaterThan(0);
  });

  it('expectation đã tick chèn đúng mốc arm; chưa tick không vào YAML', () => {
    const events = [ev({ seq: 0, offset: 0, kind: 'tag.write', name: 'START_PB', value: true })];
    const none = convertRecordingToTest(file(events), { slug: 'e1' });
    expect(none.yaml).not.toContain('RUN_FB == true');
    const withExp = convertRecordingToTest(file(events), {
      slug: 'e1',
      expectations: [
        { kind: 'within', expr: 'RUN_FB == true', withinMs: 2000, offset: 0, message: 'chạy' },
        { kind: 'never', expr: 'FAULT == true', forMs: 1000, offset: 0 },
        { kind: 'assert', expr: 'LEVEL >= 10' },
      ],
    });
    expect(withExp.steps).toContainEqual({
      expect: [{ within: 2000, assert: 'RUN_FB == true', message: 'chạy' }],
    });
    expect(withExp.steps).toContainEqual({ expect: [{ never: 'FAULT == true', for: 1000 }] });
    expect(withExp.steps[withExp.steps.length - 1]).toEqual({
      expect: [{ assert: 'LEVEL >= 10' }],
    });
    const loaded = loadTestFile(withExp.yaml, 'tests/recorded/e1.test.yaml');
    expect(loaded.diagnostics).toEqual([]);
  });

  it('converter 20k event không mất bước (đo 100k ở apps/server perf test)', () => {
    const events: JournalEvent[] = [];
    for (let i = 0; i < 20_000; i++) {
      events.push(ev({
        seq: i, offset: i, simTimeMs: i * 100,
        kind: 'tag.write', name: `TAG_${String(i % 50)}`, value: i % 2 === 0,
      }));
    }
    const r = convertRecordingToTest(file(events, {}, 20_000), { slug: 'perf' });
    expect(r.steps.length).toBeGreaterThan(20_000);
    expect(r.blocked).toEqual([]);
  });
});

describe('suggestExpectations', () => {
  const events = [ev({ seq: 0, offset: 2, simTimeMs: 200, kind: 'tag.write', name: 'START_PB', value: true })];

  it('bool đổi sau đầu vào → within + bằng chứng; tag ghi trực tiếp bị loại', () => {
    const tr = trace([
      { tag: 'START_PB', offset: 0, simTimeMs: 0, value: false },
      { tag: 'RUN_FB', offset: 0, simTimeMs: 0, value: false },
      { tag: 'START_PB', offset: 2, simTimeMs: 200, value: true },
      { tag: 'RUN_FB', offset: 7, simTimeMs: 700, value: true },
    ], [
      { name: 'START_PB', kind: 'bool' },
      { name: 'RUN_FB', kind: 'bool' },
    ]);
    const cands = suggestExpectations(file(events), tr, 'recorded');
    expect(cands).toHaveLength(1);
    expect(cands[0]).toMatchObject({
      tag: 'RUN_FB', kind: 'within', expr: 'RUN_FB == true',
      offset: 2, withinMs: 1000, before: false, after: true,
      relatedSeqs: [0], defaultSelected: true, provenance: 'recorded',
    });
    expect(cands[0]?.evidence).toContain('offset 7');
  });

  it('best-effort không tick mặc định', () => {
    const tr = trace([
      { tag: 'RUN_FB', offset: 0, simTimeMs: 0, value: false },
      { tag: 'RUN_FB', offset: 7, simTimeMs: 700, value: true },
    ], [{ name: 'RUN_FB', kind: 'bool' }]);
    const cands = suggestExpectations(file(events), tr, 'best-effort');
    expect(cands[0]?.defaultSelected).toBe(false);
  });

  it('gate P6.2.5: trace recorded của bản ghi controller ngoài → best-effort, không tick', () => {
    const tr = trace([
      { tag: 'RUN_FB', offset: 0, simTimeMs: 0, value: false },
      { tag: 'RUN_FB', offset: 7, simTimeMs: 700, value: true },
    ], [{ name: 'RUN_FB', kind: 'bool' }]);
    tr.header.deterministic = false;
    const ext = file(events, {
      deterministic: false,
      controllers: [{ id: 'EXT', kind: 'external', deterministic: false }],
    });
    // Đường server cũ truyền provenance 'recorded' cho trace ghi kèm.
    const r = convertRecordingToTest(ext, { slug: 'ext', trace: tr, provenance: 'recorded' });
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0]).toMatchObject({ provenance: 'best-effort', defaultSelected: false });
  });

  it('gate P6.2.5: trace của bản ghi khác → bỏ candidate + REC-W007', () => {
    const tr = trace([
      { tag: 'RUN_FB', offset: 0, simTimeMs: 0, value: false },
      { tag: 'RUN_FB', offset: 7, simTimeMs: 700, value: true },
    ], [{ name: 'RUN_FB', kind: 'bool' }]);
    tr.header.recordingId = 'rec-khac';
    const r = convertRecordingToTest(file(events), { slug: 'x', trace: tr, provenance: 'recorded' });
    expect(r.candidates).toEqual([]);
    expect(r.warnings.some((w) => w.code === 'REC-W007' && w.message.includes('rec-khac'))).toBe(true);
  });

  it('bool giữ nguyên + có đầu vào → never', () => {
    const tr = trace([
      { tag: 'FAULT', offset: 0, simTimeMs: 0, value: false },
    ], [{ name: 'FAULT', kind: 'bool' }]);
    const cands = suggestExpectations(file(events), tr, 'recorded');
    expect(cands[0]).toMatchObject({ kind: 'never', expr: 'FAULT == true', forMs: 1800 });
  });

  it('analog ổn định lệch đáng kể → khoảng dung sai', () => {
    const tr = trace([
      { tag: 'LEVEL', offset: 0, simTimeMs: 0, value: 10 },
      { tag: 'LEVEL', offset: 5, simTimeMs: 500, value: 50 },
    ], [{ name: 'LEVEL', kind: 'number' }]);
    const cands = suggestExpectations(file(events), tr, 'replay-matched');
    expect(cands).toHaveLength(1);
    expect(cands[0]?.expr).toMatch(/^LEVEL >= [\d.]+ and LEVEL <= [\d.]+$/);
    expect(cands[0]?.after).toBe(50);
    expect(cands[0]?.evidence).toContain('dung sai');
  });

  it('analog nhiễu nhỏ không gợi ý; giới hạn + xếp hạng', () => {
    const tr = trace([
      { tag: 'LEVEL', offset: 0, simTimeMs: 0, value: 100 },
      { tag: 'LEVEL', offset: 5, simTimeMs: 500, value: 101 },
    ], [{ name: 'LEVEL', kind: 'number' }]);
    expect(suggestExpectations(file(events), tr, 'recorded')).toEqual([]);
  });
});
