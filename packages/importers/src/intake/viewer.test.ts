// Test viewer/coverage/xref P6.8.2: protected không lộ text/declaration,
// opaque thường giữ text, body empty/text/rungs, enum other, xref ladder +
// text, coverage đếm thật, schema lạ bị INTAKE-E010.
import { describe, expect, it } from 'vitest';
import { parseSidecarJson, rungOpenSchema, type RungOpen } from './rung-sidecar.js';
import { buildViewerSnapshot } from './viewer.js';
import { fakeOpenJson, fakeTagJson } from './test-helpers.js';

interface OpenJson {
  counts: Record<string, number>;
  project: {
    controller: {
      tags: Array<Record<string, unknown>>;
      data_types: unknown[];
      add_ons: Array<Record<string, unknown>>;
      tasks: unknown[];
      modules: unknown[];
      programs: Array<{
        name: string;
        kind: unknown;
        config: Record<string, string>;
        declaration: unknown;
        routines: Array<Record<string, unknown>>;
      }>;
    };
  };
}

function first<T>(items: T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error('mảng rỗng trong fixture test');
  return item;
}

function openWith(mutate: (open: OpenJson) => void): RungOpen {
  const open = JSON.parse(JSON.stringify(fakeOpenJson())) as OpenJson;
  mutate(open);
  const parsed = parseSidecarJson(Buffer.from(JSON.stringify(open)), rungOpenSchema, 'rung open');
  if (!parsed.ok) throw new Error(parsed.diagnostic.message);
  return parsed.value;
}

function snapshotOf(open: RungOpen) {
  return buildViewerSnapshot(open, {
    fileName: 'x.zap21',
    fileSizeBytes: 10,
    fileSha256: 'a'.repeat(64),
    archiveEntries: 1,
    rungVersion: '0.1.0',
    counts: {
      programs: open.counts.programs,
      dataTypes: open.counts.data_types,
      tags: open.counts.tags,
      routines: open.counts.routines,
      rungs: open.counts.rungs,
      textLines: open.counts.text_lines,
      modules: open.counts.modules,
      tasks: open.counts.tasks,
      addOns: open.counts.add_ons,
      diagnostics: { ...open.counts.diagnostics },
    },
    facts: [],
    diagnostics: [],
  });
}

describe('viewer snapshot P6.8.2', () => {
  it('inventory + xref ladder: Start_PB read/conditionFor Coil, Motor_Run write', () => {
    const snapshot = snapshotOf(openWith(() => undefined));
    expect(snapshot.controllerTags.map((t) => t.name)).toEqual(['Motor_Run', 'Start_PB']);
    expect(snapshot.controllerTags[0]?.address).toBe('%Q0.0');
    const start = snapshot.xref.find((x) => x.tag === 'Start_PB');
    expect(start?.uses).toHaveLength(1);
    expect(start?.uses[0]?.access).toBe('read');
    expect(start?.uses[0]?.location).toBe('rung 1');
    expect(start?.conditionFor).toEqual(['Coil(Motor_Run)']);
    const motor = snapshot.xref.find((x) => x.tag === 'Motor_Run');
    expect(motor?.uses[0]?.access).toBe('write');
    expect(snapshot.coverage.routinesByBody).toEqual({
      rungs: 1,
      text: 0,
      opaque: 0,
      empty: 0,
    });
    expect(snapshot.coverage.tagsWithAddress).toBe(2);
    expect(snapshot.coverage.protectedBlocks).toEqual([]);
  });

  it('protected: không text opaque, không declaration program, coverage nêu tên', () => {
    const open = openWith((o) => {
      const program = first(o.project.controller.programs);
      program.name = 'FB_K3_Protected';
      program.kind = 'function_block';
      program.config = { Number: '7' };
      program.declaration = 'VAR_INPUT Secret : Bool; END_VAR';
      first(program.routines).name = 'FB_K3_Protected';
      first(program.routines).language = { other: 'SCL' };
      first(program.routines).body = {
        opaque: { kind: 'KnowHowProtected', reason: 'protected', text: 'SECRET-LOGIC' },
      };
      o.counts.rungs = 0;
    });
    const snapshot = snapshotOf(open);
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('SECRET-LOGIC');
    expect(serialized).not.toContain('Secret');
    expect(snapshot.programs[0]?.declaration).toBeUndefined();
    expect(snapshot.coverage.protectedBlocks).toEqual([
      {
        program: 'FB_K3_Protected',
        routine: 'FB_K3_Protected',
        kind: 'function_block',
        number: '7',
      },
    ]);
    expect(snapshot.coverage.opaqueByReason).toEqual({ protected: 1 });
    expect(snapshot.xref.every((x) => x.uses.length === 0)).toBe(true);
  });

  it('opaque thường (FBD) giữ text + reason; body empty/text; enum other', () => {
    const open = openWith((o) => {
      const program = first(o.project.controller.programs);
      program.routines = [
        {
          ...first(program.routines),
          name: 'FbdBlock',
          language: { other: 'FBD' },
          body: { opaque: { kind: 'FBD', reason: 'unsupported', text: 'network text' } },
        },
        { ...program.routines[0], name: 'EmptyBlock', body: 'empty' },
        {
          ...first(program.routines),
          name: 'SclBlock',
          language: 'structured_text',
          body: { text: ['Motor_Run := Start_PB;', 'IF Start_PB THEN Motor_Run := TRUE; END_IF;'] },
        },
      ];
      o.counts.routines = 3;
      o.counts.rungs = 0;
    });
    const snapshot = snapshotOf(open);
    const fbd = snapshot.programs[0]?.routines[0];
    expect(fbd?.language).toBe('FBD');
    expect(fbd?.body).toEqual({
      kind: 'opaque',
      opaqueKind: 'FBD',
      reason: 'unsupported',
      protected: false,
      text: 'network text',
    });
    expect(snapshot.programs[0]?.routines[1]?.body).toEqual({ kind: 'empty' });
    expect(snapshot.coverage.routinesByBody).toEqual({
      rungs: 0,
      text: 1,
      opaque: 1,
      empty: 1,
    });
    const motor = snapshot.xref.find((x) => x.tag === 'Motor_Run');
    expect(motor?.uses.map((u) => u.access)).toEqual(['write', 'unknown']);
    const start = snapshot.xref.find((x) => x.tag === 'Start_PB');
    expect(start?.uses.every((u) => u.access === 'unknown')).toBe(true);
  });

  it('tag member/data type/add-on/task/module map đủ scope', () => {
    const open = openWith((o) => {
      const controller = o.project.controller;
      controller.tags.push(
        fakeTagJson({
          name: 'Motor_Udt',
          data_type: 'UDT_Motor',
          address: null,
          members: [fakeTagJson({ name: 'Speed', data_type: 'Real', address: null })],
        }),
      );
      controller.data_types = [
        {
          base_type: null,
          config: {},
          declaration: null,
          description: null,
          kind: 'struct',
          members: [fakeTagJson({ name: 'Speed', data_type: 'Real', address: null })],
          name: 'UDT_Motor',
          safety: false,
        },
      ];
      controller.tasks = [
        {
          config: {},
          description: null,
          inhibited: false,
          kind: { other: 'cyclic' },
          name: 'MainTask',
          priority: null,
          programs: ['Main'],
          rate: null,
          safety: false,
          watchdog: null,
        },
      ];
      controller.modules = [
        {
          catalog_number: '6ES7 511',
          config: {},
          description: null,
          inhibited: false,
          name: 'PLC_1',
          parent: null,
          revision: 'V4.1',
        },
      ];
      o.counts.tags = 3;
      o.counts.data_types = 1;
      o.counts.tasks = 1;
      o.counts.modules = 1;
    });
    const snapshot = snapshotOf(open);
    expect(snapshot.controllerTags[2]?.members[0]?.scope).toBe('member');
    expect(snapshot.dataTypes[0]?.members[0]?.scope).toBe('data-type');
    expect(snapshot.tasks[0]?.kind).toBe('cyclic');
    expect(snapshot.modules[0]?.catalogNumber).toBe('6ES7 511');
    expect(snapshot.coverage.tagsWithoutAddress).toBe(1);
  });

  it('schema lạ: trường thừa trong tag/rung, reason lạ → INTAKE-E010', () => {
    for (const mutate of [
      (o: OpenJson) => {
        first(o.project.controller.tags).extra_field = 1;
      },
      (o: OpenJson) => {
        const body = first(first(o.project.controller.programs).routines).body as {
          rungs: Array<Record<string, unknown>>;
        };
        first(body.rungs).extra = true;
      },
      (o: OpenJson) => {
        first(first(o.project.controller.programs).routines).body = {
          opaque: { kind: 'X', reason: 'made-up', text: '' },
        };
      },
      (o: OpenJson) => {
        delete first(o.project.controller.tags).address;
      },
    ]) {
      const open = JSON.parse(JSON.stringify(fakeOpenJson())) as OpenJson;
      mutate(open);
      const parsed = parseSidecarJson(Buffer.from(JSON.stringify(open)), rungOpenSchema, 'rung open');
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.diagnostic.code).toBe('INTAKE-E010');
    }
  });

  it('gate: protected rung-level + add-on protected không lộ declaration/logic, coverage đếm đủ', () => {
    const open = openWith((o) => {
      const program = first(o.project.controller.programs);
      program.declaration = 'SECRET_DECLARATION';
      const routine = first(program.routines);
      const body = routine.body as { rungs: Array<Record<string, unknown>> };
      first(body.rungs).content = {
        opaque: { kind: 'ladder', reason: 'protected', text: 'SECRET_RUNG' },
      };
      o.project.controller.add_ons = [{
        name: 'AOI1', description: null, revision: null, vendor: null, config: {}, signature: null,
        safety: false, protected: true, parameters: [], local_tags: [],
        routines: [{ ...routine, name: 'Logic', body: { text: ['SECRET_AOI := TRUE;'] } }],
      }];
      o.counts.add_ons = 1;
    });
    const snapshot = snapshotOf(open);
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('SECRET_RUNG');
    expect(serialized).not.toContain('SECRET_AOI');
    expect(serialized).not.toContain('SECRET_DECLARATION');
    expect(snapshot.coverage.protectedBlocks).toHaveLength(2);
    expect(snapshot.coverage.protectedBlocks.map((b) => b.program)).toEqual(['Main', 'AOI1']);
  });

  it('gate: xref text không khớp substring, tag program thắng controller trùng tên', () => {
    const open = openWith((o) => {
      const program = first(o.project.controller.programs) as unknown as {
        tags: unknown[]; routines: Array<Record<string, unknown>>;
      };
      program.tags = [fakeTagJson({ name: 'Motor_Run', address: null })];
      first(program.routines).body = {
        text: ['MyMotor_Run := TRUE;', 'Motor_Run := Start_PB;'],
      };
      o.counts.tags = 3;
      o.counts.rungs = 0;
    });
    const snapshot = snapshotOf(open);
    const controllerMotor = snapshot.xref.find(
      (x) => x.tag === 'Motor_Run' && x.scope === 'controller');
    const programMotor = snapshot.xref.find(
      (x) => x.tag === 'Motor_Run' && x.scope === 'program');
    expect(controllerMotor?.uses).toHaveLength(0);
    expect(programMotor?.uses.map((u) => u.access)).toEqual(['write']);
  });
});
