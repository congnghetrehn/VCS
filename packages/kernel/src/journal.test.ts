// Test InputJournal + chặn đường đầu vào broker/orchestrator (P6.2.1).
import { describe, expect, it } from 'vitest';
import { createTagCatalog } from '@vcs/schemas';
import type { ProjectConfig, TagDef, TagValue } from '@vcs/schemas';
import {
  InputJournal,
  JournalError,
  ManualClock,
  SimulationOrchestrator,
  TagBroker,
  TagDB,
  TagDbIoBus,
  TraceHasher,
} from './index.js';
import type {
  ControllerAdapter,
  ControllerDiagnostics,
  ControllerIntrospection,
  SimulationBundle,
} from './index.js';

function defs(): TagDef[] {
  return [
    { name: 'BTN', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
    { name: 'LAMP', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
    { name: 'M_FLAG', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
  ];
}

class Stub implements ControllerAdapter, ControllerIntrospection {
  readonly id = 'PLC1';
  readonly kind = 'builtin' as const;
  mem = new Map<string, TagValue>();
  step(): void {}
  reset(): void { this.mem.clear(); }
  snapshot(): unknown { return [...this.mem]; }
  restore(s: unknown): void { this.mem = new Map(s as Array<[string, TagValue]>); }
  async init(): Promise<void> {}
  getDiagnostics(): ControllerDiagnostics {
    return { state: 'RUN', scanCount: 0, lastScanSimMs: 0, faults: [] };
  }
  read(ref: string): TagValue {
    if (!this.mem.has(ref)) throw new Error(`stub: không biết '${ref}'`);
    return this.mem.get(ref) as TagValue;
  }
  write(ref: string, v: TagValue): void { this.mem.set(ref, v); }
  force(ref: string, v: TagValue): void { this.mem.set(ref, v); }
  unforce(): void {}
  listForces(): { ref: string; value: TagValue }[] { return []; }
  start(): void {}
  stop(): void {}
}

function makeSim(): { sim: SimulationOrchestrator; tags: TagDB; stub: Stub } {
  const clock = new ManualClock();
  const tags = new TagDB(defs().filter((d) => d.area === 'I' || d.area === 'Q'), clock);
  const sim = new SimulationOrchestrator(tags, clock, new TagDbIoBus(tags), {
    stepMs: 100, seed: 1,
  });
  const stub = new Stub();
  sim.register('controllers', stub);
  return { sim, tags, stub };
}

function makeBroker(running: { value: boolean }): { broker: TagBroker; sim: SimulationOrchestrator } {
  const { sim, tags, stub } = makeSim();
  const config = {
    name: 't', seed: 1,
    simulation: { stepMs: 100, plcScanMs: 100 },
    controllers: [{ id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} }],
  } as unknown as ProjectConfig;
  const bundle: SimulationBundle = {
    sim, tags, clock: sim.clock, io: sim.io,
    project: { config, tags: defs(), catalog: createTagCatalog(defs()), diagnostics: [] },
    controllers: [stub], diagnostics: [],
  };
  const broker = new TagBroker(bundle, { now: () => 0 });
  broker.attach({
    post: (cmd) => { sim.post(cmd); },
    applyIfIdle: () => {
      if (!running.value) {
        sim.applyInbox();
        tags.flush();
      }
    },
    isRunning: () => running.value,
  });
  return { broker, sim };
}

describe('InputJournal lõi', () => {
  it('tắt = no-op: record trả undefined, không sự kiện, hash không đổi', () => {
    const { sim, tags } = makeSim();
    const hasher = new TraceHasher(tags);
    const before = hasher.hash();
    expect(sim.journal.record({ kind: 'reset', source: 'hmi', applied: 'immediate' }))
      .toBeUndefined();
    sim.runSteps(3);
    expect(sim.journal.count).toBe(0);
    expect(hasher.hash()).toBe(before);
    hasher.dispose();
  });

  it('tap listener (P6.4.7): nhận record cả khi recording tắt, không tích lũy', () => {
    const seen: string[] = [];
    const j = new InputJournal(() => ({ step: 7, simTimeMs: 700 }));
    j.setListener((ev) => { seen.push(`${ev.kind}@${String(ev.simTimeMs)}/${String(ev.step)}`); });
    // recording tắt: listener nhận, record trả undefined, count giữ 0
    expect(j.record({ kind: 'fault.clearAll', source: 'api', applied: 'immediate' }))
      .toBeUndefined();
    expect(seen).toEqual(['fault.clearAll@700/7']);
    expect(j.count).toBe(0);
    // recording bật: vừa tích lũy vừa tap, hành vi cũ nguyên vẹn
    j.begin();
    const ev = j.record({ kind: 'reset', source: 'hmi', applied: 'immediate' });
    expect(ev?.seq).toBe(0);
    expect(j.count).toBe(1);
    expect(seen).toEqual(['fault.clearAll@700/7', 'reset@700/7']);
    j.end();
    // gỡ listener: no-op tuyệt đối trở lại
    j.setListener(undefined);
    expect(j.record({ kind: 'reset', source: 'hmi', applied: 'immediate' })).toBeUndefined();
    expect(seen).toHaveLength(2);
  });

  it('begin chồng / end chưa begin → REC-E001', () => {
    const j = new InputJournal(() => ({ step: 0, simTimeMs: 0 }));
    expect(() => { j.end(); }).toThrow(JournalError);
    j.begin();
    expect(() => { j.begin(); }).toThrow(/REC-E001/);
    j.end();
  });

  it('seq/step/offset/simTimeMs gắn lúc áp dụng; offset không reset theo sim', () => {
    const { sim } = makeSim();
    sim.runSteps(2); // step 2, T=200
    sim.journal.begin();
    sim.journal.record({ kind: 'timeScale', source: 'hmi', applied: 'immediate', value: 2 });
    sim.runSteps(3); // offset 3, step 5, T=500
    sim.resetAll('hmi'); // ghi reset offset 3 rồi step về 0
    sim.runSteps(1);
    sim.journal.record({ kind: 'timeScale', source: 'api', applied: 'immediate', value: 1 });
    const { events, totalSteps } = sim.journal.end();
    expect(totalSteps).toBe(4);
    expect(events.map((e) => [e.seq, e.kind, e.step, e.offset, e.simTimeMs])).toEqual([
      [0, 'timeScale', 2, 0, 200],
      [1, 'reset', 5, 3, 500],
      [2, 'timeScale', 1, 4, 100],
    ]);
    expect(sim.journal.countBySource()).toMatchObject({ hmi: 2, api: 1, gateway: 0 });
  });

  it('snapshot.restore ghi kèm snapshot clone, nguồn tường minh', () => {
    const { sim } = makeSim();
    sim.runSteps(2);
    const snap = sim.snapshotAll();
    sim.runSteps(2);
    sim.journal.begin();
    sim.restoreAll(snap, 'test');
    const { events } = sim.journal.end();
    expect(events).toHaveLength(1);
    const ev = events[0];
    expect(ev?.kind).toBe('snapshot.restore');
    expect(ev?.source).toBe('test');
    if (ev?.kind === 'snapshot.restore') {
      expect((ev.snapshot as { stepCount: number }).stepCount).toBe(2);
    }
  });

  it('pendingCount đếm lệnh post chưa drain', () => {
    const { sim } = makeSim();
    sim.post({ label: 'x', run: () => undefined });
    expect(sim.pendingCount).toBe(1);
    sim.applyInbox();
    expect(sim.pendingCount).toBe(0);
  });
});

describe('broker → journal (hmi/gateway, không bypass)', () => {
  it('hmi ghi khi tạm dừng = immediate; gateway ghi khi chạy = step ở drain', () => {
    const running = { value: false };
    const { broker, sim } = makeBroker(running);
    sim.journal.begin();
    expect(broker.write('BTN', true, 'hmi').ok).toBe(true);
    running.value = true;
    expect(broker.write('BTN', false, 'gateway').ok).toBe(true);
    // Chưa drain: gateway chưa áp dụng nên chưa vào journal.
    expect(sim.journal.count).toBe(1);
    sim.stepOnce();
    const { events } = sim.journal.end();
    expect(events.map((e) => [e.source, e.applied, e.kind])).toEqual([
      ['hmi', 'immediate', 'tag.write'],
      ['gateway', 'step', 'tag.write'],
    ]);
    expect(sim.journal.countBySource()).toMatchObject({ hmi: 1, gateway: 1 });
  });

  it('ghi M/DB qua broker cũng vào journal; ghi thất bại thì không', () => {
    const running = { value: false };
    const { broker, sim } = makeBroker(running);
    sim.journal.begin();
    expect(broker.write('M_FLAG', true, 'hmi').ok).toBe(true);
    expect(broker.write('LAMP', true, 'hmi').ok).toBe(false); // controller-owned
    expect(broker.write('KHONG_CO', true, 'gateway').ok).toBe(false);
    const { events } = sim.journal.end();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'tag.write', name: 'M_FLAG', source: 'hmi' });
  });
});
