// Test replayRecording (P6.2.1 commit 4): hash trùng tất định,
// REC-E004/E005/E006, best-effort controller ngoài không ✔ giả.
import { describe, expect, it } from 'vitest';
import { createTagCatalog } from '@vcs/schemas';
import type { ProjectConfig, RecordingFile, TagDef } from '@vcs/schemas';
import {
  ManualClock,
  RecordingCapture,
  ReplayError,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
  replayRecording,
} from './index.js';
import type { ControllerAdapter, ControllerDiagnostics, SimulationBundle } from './index.js';

function makeBundle(opts: { externalDeterministic?: boolean } = {}): SimulationBundle {
  const defs: TagDef[] = [
    { name: 'BTN', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
    { name: 'LAMP', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
    { name: 'LEVEL', type: 'Real', area: 'I', address: '%IW2', controller: 'PLC1', signal: { kind: 'AI' } },
  ];
  const clock = new ManualClock();
  const tags = new TagDB(defs, clock);
  const sim = new SimulationOrchestrator(tags, clock, new TagDbIoBus(tags), {
    stepMs: 100, seed: 3,
  });
  // Plant giả tối giản: LAMP = BTN mỗi bước (component 'plant' không cần).
  sim.register('plant', {
    id: 'plant-stub',
    step: () => {
      const btn = tags.read('BTN').value;
      const h = tags.handle('LAMP');
      if (h !== undefined) tags.write(h, btn, 'system');
    },
    reset: () => undefined,
    snapshot: () => ({}),
    restore: () => undefined,
  });
  const controllers: ControllerAdapter[] = [];
  if (opts.externalDeterministic !== undefined) {
    const ext: ControllerAdapter = {
      id: 'EXT1', kind: 'external',
      capabilities: {
        snapshot: opts.externalDeterministic,
        deterministic: opts.externalDeterministic,
      },
      step: () => undefined, reset: () => undefined,
      snapshot: () => ({}), restore: () => undefined,
      init: () => Promise.resolve(),
      getDiagnostics: (): ControllerDiagnostics => ({
        state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [],
      }),
    };
    sim.register('controllers', ext);
    controllers.push(ext);
  }
  const config = {
    name: 'demo', seed: 3, simulation: { stepMs: 100, plcScanMs: 100 },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} }],
  } as unknown as ProjectConfig;
  return {
    sim, tags, clock, io: sim.io,
    project: { config, tags: defs, catalog: createTagCatalog(defs), diagnostics: [] },
    controllers, diagnostics: [],
  };
}

/** Ghi một phiên: ghi BTN khi dừng (immediate), chạy, ghi khi chạy (step). */
function recordSession(bundle: SimulationBundle): RecordingFile {
  const capture = new RecordingCapture(bundle, { id: 'rec-1' });
  capture.start();
  const broker = new TagBroker(bundle, { now: () => 0 });
  let running = false;
  broker.attach({
    post: (cmd) => { bundle.sim.post(cmd); },
    applyIfIdle: () => { bundle.sim.applyInbox(); bundle.tags.flush(); },
    isRunning: () => running,
  });
  expect(broker.write('BTN', true, 'hmi').ok).toBe(true); // immediate
  bundle.sim.runSteps(3);
  running = true;
  expect(broker.write('LEVEL', 42.5, 'gateway').ok).toBe(true); // step
  expect(broker.write('BTN', false, 'hmi').ok).toBe(true); // step
  running = false;
  bundle.sim.runSteps(2);
  broker.stop();
  return capture.stop();
}

describe('replayRecording', () => {
  it('hash trùng khi replay đúng journal (immediate + step)', async () => {
    const file = recordSession(makeBundle());
    expect(file.events.map((e) => e.applied)).toEqual(['immediate', 'step', 'step']);
    const result = await replayRecording(makeBundle(), file);
    expect(result.status).toBe('matched');
    expect(result.deterministic).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.actualHash).toBe(file.footer.traceHash);
  });

  it('sự kiện bị sửa → matched false + REC-E004 (không ✔ giả)', async () => {
    const file = recordSession(makeBundle());
    const tampered: RecordingFile = {
      ...file,
      events: file.events.map((e, i) =>
        i === 0 && e.kind === 'tag.write' ? { ...e, value: false } : e),
    };
    const result = await replayRecording(makeBundle(), tampered);
    expect(result.status).toBe('mismatch');
    expect(result.warnings.join(' ')).toContain('REC-E004');
  });

  it('projectHash không khớp → REC-E005', async () => {
    const file = recordSession(makeBundle());
    const other = makeBundle();
    (other.project.config as { seed: number }).seed = 99;
    await expect(replayRecording(other, file)).rejects.toThrow(/REC-E005/);
  });

  it('kind cần applier mà không có → REC-E006 nêu seq', async () => {
    const file = recordSession(makeBundle());
    const withFault: RecordingFile = {
      ...file,
      events: [
        ...file.events,
        {
          seq: file.events.length, step: 5, offset: 5, simTimeMs: 500,
          source: 'hmi', applied: 'immediate', kind: 'fault.clearAll',
        },
      ],
      footer: { ...file.footer, eventCount: file.events.length + 1 },
    };
    await expect(replayRecording(makeBundle(), withFault)).rejects.toThrow(/REC-E006/);
    const ok = await replayRecording(makeBundle(), withFault, {
      applier: {
        plcWrite: () => undefined, force: () => undefined, unforce: () => undefined,
        faultInject: () => undefined, faultClear: () => undefined,
        faultClearAll: () => undefined, faultPreset: () => undefined,
        sourceSet: () => undefined, manualSet: () => undefined,
        cpuCommand: () => undefined,
      },
    });
    expect(ok.status).toBe('matched');
  });

  it('controller ngoài không tất định: REC-W001 + lệch hash chỉ REC-W003', async () => {
    const file = recordSession(makeBundle({ externalDeterministic: false }));
    expect(file.header.deterministic).toBe(false);
    const tampered: RecordingFile = {
      ...file,
      events: file.events.map((e, i) =>
        i === 0 && e.kind === 'tag.write' ? { ...e, value: false } : e),
    };
    const result = await replayRecording(
      makeBundle({ externalDeterministic: false }), tampered,
    );
    expect(result.status).toBe('best-effort');
    expect(result.deterministic).toBe(false);
    expect(result.warnings.map((w) => w.slice(0, 8))).toEqual(['REC-W001', 'REC-W003']);
  });

  it('đang ghi dở → REC-E001', async () => {
    const file = recordSession(makeBundle());
    const bundle = makeBundle();
    bundle.sim.journal.begin();
    await expect(replayRecording(bundle, file)).rejects.toBeInstanceOf(ReplayError);
    bundle.sim.journal.end();
  });
});

describe('replayRecording — reset/restore trong journal', () => {
  it('reset giữa bản ghi: replay hash trùng', async () => {
    const bundle = makeBundle();
    const capture = new RecordingCapture(bundle, { id: 'rec-reset' });
    capture.start();
    const h = bundle.tags.handle('BTN');
    if (h !== undefined) bundle.tags.write(h, true, 'hmi');
    bundle.sim.journal.record({
      kind: 'tag.write', source: 'hmi', applied: 'immediate', name: 'BTN', value: true,
    });
    bundle.tags.flush();
    bundle.sim.runSteps(2);
    bundle.sim.resetAll('hmi');
    bundle.sim.runSteps(2);
    const file = capture.stop();
    expect(file.events.map((e) => e.kind)).toEqual(['tag.write', 'reset']);
    const result = await replayRecording(makeBundle(), file);
    expect(result.status).toBe('matched');
  });

  it('snapshot.restore giữa bản ghi: replay hash trùng', async () => {
    const bundle = makeBundle();
    bundle.sim.runSteps(2);
    const snap = bundle.sim.snapshotAll();
    const capture = new RecordingCapture(bundle, { id: 'rec-restore' });
    capture.start();
    bundle.sim.runSteps(3);
    bundle.sim.restoreAll(snap, 'api');
    bundle.sim.runSteps(2);
    const file = capture.stop();
    expect(file.events.map((e) => e.kind)).toEqual(['snapshot.restore']);
    const result = await replayRecording(makeBundle(), file);
    expect(result.status).toBe('matched');
  });

  it('abort signal hủy replay → REC-E006', async () => {
    const file = recordSession(makeBundle());
    const controller = new AbortController();
    controller.abort();
    await expect(
      replayRecording(makeBundle(), file, { signal: controller.signal }),
    ).rejects.toThrow(/REC-E006/);
  });

  it('onProgress báo tiến độ tới totalSteps', async () => {
    const file = recordSession(makeBundle());
    const seen: number[] = [];
    await replayRecording(makeBundle(), file, {
      onProgress: (done) => { seen.push(done); },
    });
    expect(seen[seen.length - 1]).toBe(file.footer.totalSteps);
  });
});

describe('replayRecording — journal alarm ack/shelve (P6.4.2)', () => {
  it('alarm.ack/shelve/unshelve áp qua applier đúng thứ tự, hash trùng', async () => {
    const bundle = makeBundle();
    const capture = new RecordingCapture(bundle, { id: 'rec-alarm' });
    capture.start();
    bundle.sim.runSteps(2);
    bundle.sim.journal.record({
      kind: 'alarm.ack', source: 'api', applied: 'immediate',
      alarmId: 'ALM_X', actor: 'e1', role: 'engineer',
    });
    bundle.sim.journal.record({
      kind: 'alarm.shelve', source: 'api', applied: 'immediate',
      alarmId: 'ALM_X', actor: 'w1', role: 'witness', durationMs: 60_000,
    });
    bundle.sim.runSteps(1);
    bundle.sim.journal.record({
      kind: 'alarm.unshelve', source: 'api', applied: 'immediate',
      alarmId: 'ALM_X', actor: 'w1', role: 'witness',
    });
    const file = capture.stop();
    expect(file.events.map((e) => e.kind)).toEqual(['alarm.ack', 'alarm.shelve', 'alarm.unshelve']);
    const applied: string[] = [];
    const result = await replayRecording(makeBundle(), file, {
      applier: {
        plcWrite: () => undefined, force: () => undefined, unforce: () => undefined,
        faultInject: () => undefined, faultClear: () => undefined,
        faultClearAll: () => undefined, faultPreset: () => undefined,
        sourceSet: () => undefined, manualSet: () => undefined,
        cpuCommand: () => undefined,
        alarmAck: (id, actor) => { applied.push(`ack:${id}:${actor}`); },
        alarmShelve: (id, actor, _role, durationMs) => { applied.push(`shelve:${id}:${actor}:${String(durationMs)}`); },
        alarmUnshelve: (id, actor) => { applied.push(`unshelve:${id}:${actor}`); },
      },
    });
    expect(result.status).toBe('matched');
    expect(applied).toEqual(['ack:ALM_X:e1', 'shelve:ALM_X:w1:60000', 'unshelve:ALM_X:w1']);
    // Thiếu applier alarm → REC-E006 ồn ào, không bỏ qua lặng.
    await expect(replayRecording(makeBundle(), file)).rejects.toThrow(/REC-E006/);
  });
});
