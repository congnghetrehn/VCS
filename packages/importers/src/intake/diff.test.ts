// Test diff tư vấn P6.8.3: fixture snapshot tổng hợp sửa hằng + comment
// mô phỏng `_mod` (diff thật _mod.zap21 CHƯA CHẠY, X-013/OQ-621 — không
// khẳng định bắt đúng thay đổi PLC thật), chiều ngược, tự-so, protected
// unknown, tên quoted, interface, snapshot không so được INTAKE-E018.
import { describe, expect, it } from 'vitest';
import { diffIntakeSnapshots, normalizeQuotedName } from './diff.js';
import type { IntakeViewerSnapshot } from './model.js';
import { parseSidecarJson, rungOpenSchema, type RungOpen } from './rung-sidecar.js';
import { fakeOpenJson, fakeRungJson, fakeTagJson } from './test-helpers.js';
import { buildViewerSnapshot } from './viewer.js';

interface OpenJson {
  fingerprint: string;
  counts: Record<string, number>;
  project: {
    model_version: number;
    source: Record<string, unknown>;
    diagnostics: unknown[];
    controller: {
      tags: Array<Record<string, unknown>>;
      programs: Array<{
        name: string;
        kind: unknown;
        config: Record<string, string>;
        declaration: unknown;
        tags: Array<Record<string, unknown>>;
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

function snapshotWith(mutate: (open: OpenJson) => void): IntakeViewerSnapshot {
  const open = JSON.parse(JSON.stringify(fakeOpenJson())) as OpenJson;
  mutate(open);
  const parsed = parseSidecarJson(
    Buffer.from(JSON.stringify(open)),
    rungOpenSchema,
    'rung open',
  );
  if (!parsed.ok) throw new Error(parsed.diagnostic.message);
  const rungOpen: RungOpen = parsed.value;
  return buildViewerSnapshot(rungOpen, {
    fileName: 'synthetic.zap21',
    fileSizeBytes: 10,
    fileSha256: 'a'.repeat(64),
    rungVersion: '0.1.0',
    counts: {
      programs: rungOpen.counts.programs,
      dataTypes: rungOpen.counts.data_types,
      tags: rungOpen.counts.tags,
      routines: rungOpen.counts.routines,
      rungs: rungOpen.counts.rungs,
      textLines: rungOpen.counts.text_lines,
      modules: rungOpen.counts.modules,
      tasks: rungOpen.counts.tasks,
      addOns: rungOpen.counts.add_ons,
      diagnostics: { ...rungOpen.counts.diagnostics },
    },
    facts: [],
    diagnostics: [],
  });
}

/** Hai rung: rung 1 comment, rung 2 operand hằng số (mô phỏng _mod). */
function modPair(): { left: IntakeViewerSnapshot; right: IntakeViewerSnapshot } {
  const build = (comment: string, constant: string, fingerprint: string) =>
    snapshotWith((o) => {
      o.fingerprint = fingerprint;
      o.counts.rungs = 2;
      const routine = first(first(o.project.controller.programs).routines);
      const rung2 = fakeRungJson(2) as {
        content: { ladder: { series: Array<{ instruction: { operands: unknown[] } }> } };
      };
      first(rung2.content.ladder.series).instruction.operands.push({
        access: 'read', direction: 'input', kind: 'literal', label: null,
        negated: false, pin: 'PT', shown: null, value: { text: constant },
      });
      routine.body = {
        rungs: [{ ...fakeRungJson(1), comment }, rung2],
      };
    });
  return {
    left: build('comment cu', 'T#100ms', 'a'.repeat(64)),
    right: build('comment moi', 'T#120ms', 'b'.repeat(64)),
  };
}

describe('diff tư vấn P6.8.3', () => {
  it('mô phỏng _mod: đúng 1 logic (hằng) + 1 tài liệu (comment), chiều ngược đúng dấu', () => {
    const { left, right } = modPair();
    const result = diffIntakeSnapshots(left, right);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diff.summary).toMatchObject({
      added: 0, removed: 0, changed: 2, unknownProtected: 0, logic: 1, documentation: 1,
    });
    expect(result.diff.conclusion).toBe('changes-found');
    expect(result.diff.fingerprintEqual).toBe(false);
    expect(result.diff.label.grade).toBe('evidence-grade-advisory');
    const logic = result.diff.items.find((i) => i.kind === 'logic');
    expect(logic?.category).toBe('rung');
    expect(logic?.fields[0]?.left).toContain('T#100ms');
    expect(logic?.fields[0]?.right).toContain('T#120ms');
    const doc = result.diff.items.find((i) => i.kind === 'documentation');
    expect(doc?.fields).toEqual([
      { field: 'comment', kind: 'documentation', left: 'comment cu', right: 'comment moi' },
    ]);
    expect(result.diff.limitations.join(' ')).toContain('CHƯA CHẠY');

    const reverse = diffIntakeSnapshots(right, left);
    expect(reverse.ok).toBe(true);
    if (!reverse.ok) return;
    const reverseLogic = reverse.diff.items.find((i) => i.kind === 'logic');
    expect(reverseLogic?.fields[0]?.left).toContain('T#120ms');
    expect(reverseLogic?.fields[0]?.right).toContain('T#100ms');
  });

  it('tự-so sạch: diff rỗng, fingerprint bằng, nhãn evidence-grade tư vấn', () => {
    const snapshot = snapshotWith(() => undefined);
    const result = diffIntakeSnapshots(snapshot, snapshot);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diff.items).toEqual([]);
    expect(result.diff.fingerprintEqual).toBe(true);
    expect(result.diff.conclusion).toBe('no-change-in-readable-model');
    expect(result.diff.label).toEqual({ grade: 'evidence-grade-advisory', reasons: [] });
    expect(result.diff.diagnostics).toEqual([]);
  });

  it('protected tự-so: unknown-protected, nhãn chặn kèm lý do + INTAKE-W006', () => {
    const snapshot = snapshotWith((o) => {
      const program = first(o.project.controller.programs);
      program.name = 'FB_K3_Protected';
      program.kind = 'function_block';
      program.config = { Number: '7' };
      program.declaration = 'VAR_INPUT Secret : Bool; END_VAR';
      const routine = first(program.routines);
      routine.name = 'FB_K3_Protected';
      routine.body = {
        opaque: { kind: 'KnowHowProtected', reason: 'protected', text: 'SECRET-LOGIC' },
      };
      o.counts.rungs = 0;
    });
    const result = diffIntakeSnapshots(snapshot, snapshot);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diff.summary.unknownProtected).toBe(1);
    expect(result.diff.conclusion).toBe('unknown-protected-present');
    expect(result.diff.label.grade).toBe('advisory-insufficient-coverage');
    expect(result.diff.label.reasons.join(' ')).toContain('protected');
    expect(result.diff.diagnostics[0]?.code).toBe('INTAKE-W006');
    expect(JSON.stringify(result.diff)).not.toContain('SECRET-LOGIC');
    expect(JSON.stringify(result.diff)).not.toContain('Secret');
  });

  it('tên quoted không sinh diff giả; đổi tên thật là removed+added', () => {
    expect(normalizeQuotedName('"Motor 1"')).toBe('Motor 1');
    const left = snapshotWith(() => undefined);
    const quoted = snapshotWith((o) => {
      first(o.project.controller.tags).name = '"Motor_Run"';
    });
    const quotedResult = diffIntakeSnapshots(left, quoted);
    expect(quotedResult.ok).toBe(true);
    if (quotedResult.ok) {
      expect(quotedResult.diff.items.filter((i) => i.category === 'tag')).toEqual([]);
    }
    const renamed = snapshotWith((o) => {
      first(o.project.controller.tags).name = 'Motor_Run_New';
    });
    const renamedResult = diffIntakeSnapshots(left, renamed);
    expect(renamedResult.ok).toBe(true);
    if (!renamedResult.ok) return;
    const tagItems = renamedResult.diff.items.filter((i) => i.category === 'tag');
    expect(tagItems.map((i) => i.state).sort()).toEqual(['added', 'removed']);
  });

  it('interface đổi kiểu là changed/logic; xref đổi nơi dùng là changed', () => {
    const withInterface = (dataType: string) =>
      snapshotWith((o) => {
        const program = first(o.project.controller.programs);
        program.tags = [
          fakeTagJson({ name: 'Speed_SP', data_type: dataType, address: null, usage: 'input' }),
        ];
        o.counts.tags = 3;
      });
    const result = diffIntakeSnapshots(withInterface('Int'), withInterface('Real'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const iface = result.diff.items.find((i) => i.category === 'interface');
    expect(iface?.state).toBe('changed');
    expect(iface?.kind).toBe('logic');
    expect(iface?.fields).toContainEqual(
      { field: 'dataType', kind: 'logic', left: 'Int', right: 'Real' },
    );
  });

  it('text chỉ đổi comment là documentation; đổi hằng text là logic', () => {
    const withText = (lines: string[]) =>
      snapshotWith((o) => {
        const routine = first(first(o.project.controller.programs).routines);
        routine.body = { text: lines };
        o.counts.rungs = 0;
      });
    const commentOnly = diffIntakeSnapshots(
      withText(['// cu', 'Motor_Run := Start_PB;']),
      withText(['// moi', 'Motor_Run := Start_PB;']),
    );
    expect(commentOnly.ok).toBe(true);
    if (commentOnly.ok) {
      expect(commentOnly.diff.summary).toMatchObject({ logic: 0, documentation: 1 });
    }
    const constant = diffIntakeSnapshots(
      withText(['Motor_Run := TRUE;']),
      withText(['Motor_Run := FALSE;']),
    );
    expect(constant.ok).toBe(true);
    if (constant.ok) expect(constant.diff.summary.logic).toBeGreaterThan(0);
  });

  it('snapshot không so được: modelVersion/convention lệch → INTAKE-E018', () => {
    const left = snapshotWith(() => undefined);
    const otherModel = snapshotWith((o) => { o.project.model_version = 2; });
    const modelResult = diffIntakeSnapshots(left, otherModel);
    expect(modelResult.ok).toBe(false);
    if (!modelResult.ok) expect(modelResult.diagnostics[0]?.code).toBe('INTAKE-E018');
    const otherConvention = snapshotWith((o) => { o.project.source.convention = 'rockwell'; });
    const convResult = diffIntakeSnapshots(left, otherConvention);
    expect(convResult.ok).toBe(false);
    if (!convResult.ok) expect(convResult.diagnostics[0]?.code).toBe('INTAKE-E018');
  });

  it('trùng khóa sau chuẩn hóa không gộp im lặng', () => {
    const left = snapshotWith(() => undefined);
    const dup = snapshotWith((o) => {
      o.project.controller.tags.push(fakeTagJson({ name: '"motor_run"', address: '%Q0.1' }));
      o.counts.tags = 3;
    });
    const result = diffIntakeSnapshots(left, dup);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const item = result.diff.items.find((i) => i.detail.includes('trùng khóa'));
    expect(item?.state).toBe('changed');
    expect(item?.kind).toBe('unknown');
  });

  it('gate probe: tên chỉ khác hoa-thường không sinh diff logic giả', () => {
    const left = snapshotWith(() => undefined);
    const right = snapshotWith((o) => {
      first(o.project.controller.tags).name = 'MOTOR_RUN';
    });
    const result = diffIntakeSnapshots(left, right);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.diff.items).toEqual([]);
  });

  it('gate probe: interface usage input->local là changed/interface', () => {
    const withUsage = (usage: string) =>
      snapshotWith((o) => {
        const program = first(o.project.controller.programs);
        program.tags = [
          fakeTagJson({ name: 'Speed_SP', address: null, usage }),
        ];
        o.counts.tags = 3;
      });
    const result = diffIntakeSnapshots(withUsage('input'), withUsage('local'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diff.items).toHaveLength(1);
    expect(result.diff.items[0]).toMatchObject({
      category: 'interface', state: 'changed', kind: 'logic',
    });
    expect(result.diff.items[0]?.fields).toContainEqual(
      { field: 'usage', kind: 'logic', left: 'input', right: 'local' },
    );
  });

  it('gate probe: add-on protected tự-so là unknown-protected + chặn nhãn', () => {
    const snapshot = snapshotWith(() => undefined);
    snapshot.addOns.push({
      name: 'AO_Protected', safety: false, protected: true,
      parameters: [], localTags: [], routines: [],
    });
    snapshot.counts.addOns = 1;
    const result = diffIntakeSnapshots(snapshot, snapshot);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diff.summary.unknownProtected).toBe(1);
    expect(result.diff.conclusion).toBe('unknown-protected-present');
    expect(result.diff.label.grade).toBe('advisory-insufficient-coverage');
    expect(result.diff.label.reasons.join(' ')).toContain('AO_Protected');
  });

  it('gate probe: fingerprint/counts lệch mà model không khác không kết luận không đổi', () => {
    const left = snapshotWith(() => undefined);
    const right = snapshotWith(() => undefined);
    right.fingerprint = 'b'.repeat(64);
    right.counts = { ...right.counts, tags: 99 };
    const result = diffIntakeSnapshots(left, right);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diff.conclusion).toBe('changes-found');
    expect(result.diff.label.grade).toBe('advisory-insufficient-coverage');
    expect(result.diff.items[0]?.key).toBe('fingerprint-counts');
  });

  it('gate probe: dòng tiếp nối phép nhân SCL là logic, không phải tài liệu', () => {
    const withText = (lines: string[]) =>
      snapshotWith((o) => {
        const routine = first(first(o.project.controller.programs).routines);
        routine.body = { text: lines };
        o.counts.rungs = 0;
      });
    const result = diffIntakeSnapshots(
      withText(['X := A', '* 2;']),
      withText(['X := A', '* 3;']),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.diff.summary).toMatchObject({ logic: 1, documentation: 0 });
    }
  });
});
