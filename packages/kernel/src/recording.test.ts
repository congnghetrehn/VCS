// Test RecordingCapture lõi (P6.2.1 commit 3).
import { describe, expect, it } from 'vitest';
import { createTagCatalog } from '@vcs/schemas';
import type { ProjectConfig, TagDef } from '@vcs/schemas';
import {
  ManualClock,
  RecordingCapture,
  SimulationOrchestrator,
  TagDB,
  TagDbIoBus,
  recordingDeterministic,
  recordingProjectHash,
} from './index.js';
import type { ControllerAdapter, ControllerDiagnostics, SimulationBundle } from './index.js';

function makeBundle(external?: { deterministic: boolean }): SimulationBundle {
  const defs: TagDef[] = [
    { name: 'BTN', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
    { name: 'LAMP', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
  ];
  const clock = new ManualClock();
  const tags = new TagDB(defs, clock);
  const sim = new SimulationOrchestrator(tags, clock, new TagDbIoBus(tags), {
    stepMs: 100, seed: 7,
  });
  const controllers: ControllerAdapter[] = [];
  if (external !== undefined) {
    const ext: ControllerAdapter = {
      id: 'EXT1', kind: 'external',
      capabilities: { snapshot: external.deterministic, deterministic: external.deterministic },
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
    name: 'demo', seed: 7, simulation: { stepMs: 100, plcScanMs: 100 },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} }],
  } as unknown as ProjectConfig;
  return {
    sim, tags, clock, io: sim.io,
    project: { config, tags: defs, catalog: createTagCatalog(defs), diagnostics: [] },
    controllers, diagnostics: [],
  };
}

describe('RecordingCapture', () => {
  it('header snapshot/seed/stepMs/projectHash + footer hash/eventCount/totalSteps', () => {
    const bundle = makeBundle();
    bundle.sim.runSteps(2);
    const capture = new RecordingCapture(bundle, { id: 'rec-1', label: 'ca sáng' });
    const header = capture.start();
    expect(header).toMatchObject({
      id: 'rec-1', label: 'ca sáng', seed: 7, stepMs: 100,
      startStep: 2, startSimTimeMs: 200, deterministic: true,
    });
    expect(header.projectHash).toMatch(/^[0-9a-f]{64}$/);
    expect((header.snapshot as { stepCount: number }).stepCount).toBe(2);
    bundle.sim.journal.record({
      kind: 'tag.write', source: 'hmi', applied: 'immediate', name: 'BTN', value: true,
    });
    const h = bundle.tags.handle('BTN');
    if (h !== undefined) bundle.tags.write(h, true, 'hmi');
    bundle.tags.flush();
    bundle.sim.runSteps(3);
    const file = capture.stop();
    expect(file.footer).toMatchObject({
      endStep: 5, endSimTimeMs: 500, totalSteps: 3, eventCount: 1, warnings: [],
    });
    expect(file.footer.traceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(bundle.sim.journal.enabled).toBe(false);
  });

  it('start chồng / stop khi chưa ghi → REC-E001', () => {
    const bundle = makeBundle();
    const capture = new RecordingCapture(bundle, { id: 'rec-1' });
    expect(() => { capture.stop(); }).toThrow(/REC-E001/);
    capture.start();
    expect(() => { capture.start(); }).toThrow(/REC-E001/);
    capture.stop();
  });

  it('lệnh chờ lúc start áp vào snapshot; lệnh chờ lúc stop → REC-W004', () => {
    const bundle = makeBundle();
    bundle.sim.post({
      label: 'set BTN',
      run: ({ tags }) => {
        const h = tags.handle('BTN');
        if (h !== undefined) tags.write(h, true, 'hmi');
      },
    });
    const capture = new RecordingCapture(bundle, { id: 'rec-1' });
    capture.start();
    expect(bundle.tags.read('BTN').value).toBe(true);
    bundle.sim.post({ label: 'chờ', run: () => undefined });
    const file = capture.stop();
    expect(file.footer.warnings[0]).toContain('REC-W004');
    expect(file.footer.eventCount).toBe(0);
  });

  it('external không tất định → deterministic false + REC-W001; lockstep → true', () => {
    const ext = makeBundle({ deterministic: false });
    expect(recordingDeterministic(ext)).toBe(false);
    const capture = new RecordingCapture(ext, { id: 'rec-x' });
    expect(capture.start().deterministic).toBe(false);
    expect(capture.stop().footer.warnings[0]).toContain('REC-W001');
    expect(recordingDeterministic(makeBundle({ deterministic: true }))).toBe(true);
    expect(recordingDeterministic(makeBundle())).toBe(true);
  });

  it('projectHash ổn định cùng bundle, đổi khi seed đổi', () => {
    const a = makeBundle();
    expect(recordingProjectHash(a)).toBe(recordingProjectHash(a));
    const b = makeBundle();
    (b.project.config as { seed: number }).seed = 8;
    expect(recordingProjectHash(b)).not.toBe(recordingProjectHash(a));
  });
});
