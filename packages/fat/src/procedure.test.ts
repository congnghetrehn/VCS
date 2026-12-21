// Unit @vcs/fat procedure — kỳ vọng tính tay từ docs/plans/P6.3.7.md Q1.
import { describe, expect, it } from 'vitest';
import {
  expandProcedure,
  parseProcedure,
  parsePunchConfig,
  procedureHash,
  selectAutoTests,
  serializeProcedure,
  validateProcedure,
  type FatContextIndex,
  type FatProcedure,
} from './procedure.js';

const INDEX: FatContextIndex = {
  testIds: new Set(['CE-001', 'CE-002', 'GS-04']),
  sets: new Map([['fat', ['CE-002', 'CE-001']]]),
  testTags: new Map([
    ['CE-001', ['interlock']],
    ['CE-002', ['interlock', 'fat']],
    ['GS-04', ['sequence']],
  ]),
  requirementIds: new Set(['CE-1.1', 'CE-1.2', 'GS-1']),
};

const PROC: FatProcedure = {
  kind: 'fat',
  id: 'FAT-CRUSHER',
  version: 2,
  title: 'FAT crusher (fixture tổng hợp)',
  sections: [
    {
      id: '1',
      title: 'Phần cứng',
      steps: [
        { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', evidenceRequired: true },
        { id: '1.2', kind: 'measure', title: 'Điện áp', quantity: 'voltage', unit: 'V', min: 22.8, max: 25.2 },
      ],
    },
    {
      id: '4',
      title: 'Interlock',
      steps: [
        { id: '4.1', kind: 'auto', title: 'C&E', select: { set: 'fat' }, requirement: ['CE-*'] },
        { id: '4.2', kind: 'auto', title: 'GS', test: 'GS-04', requirement: ['GS-1'] },
        { id: '4.3', kind: 'gate', title: 'Punch A', rule: 'punch.openA == 0' },
      ],
    },
  ],
};

describe('parseProcedure schema strict', () => {
  it('parse YAML hợp lệ + serialize round-trip + hash ổn định', () => {
    const text = serializeProcedure(PROC);
    const parsed = parseProcedure(text, 'fat/procedures/FAT-CRUSHER.yaml');
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.procedure).toEqual(PROC);
    expect(procedureHash(text)).toMatch(/^[0-9a-f]{64}$/);
    expect(procedureHash(text)).toBe(procedureHash(serializeProcedure(parsed.procedure as FatProcedure)));
  });

  it('khóa lạ, kind lạ, version 0 → FAT-E001 (không bỏ qua im lặng)', () => {
    const bad = parseProcedure('kind: fat\nid: X\nversion: 0\ntitle: T\nextra: 1\nsections: []\n');
    expect(bad.procedure).toBeUndefined();
    expect(bad.diagnostics.length).toBeGreaterThan(0);
    expect(bad.diagnostics.every((d) => d.code === 'FAT-E001')).toBe(true);
  });

  it('YAML sai cú pháp → FAT-E001', () => {
    expect(parseProcedure('kind: [fat\n').diagnostics[0]?.code).toBe('FAT-E001');
  });
});

describe('validateProcedure tham chiếu treo chặn lưu', () => {
  it('procedure hợp lệ với index đủ → không diagnostic', () => {
    expect(validateProcedure(PROC, INDEX, { gateRuleOk: () => true })).toEqual([]);
  });

  it('trùng id bước/section → FAT-E001', () => {
    const proc = structuredClone(PROC);
    (proc.sections[1] as { steps: unknown[] }).steps.push({ id: '1.1', kind: 'note', title: 'trùng' });
    proc.sections.push({ id: '1', title: 'trùng section', steps: [{ id: '9.9', kind: 'note', title: 'x' }] });
    const codes = validateProcedure(proc, INDEX).map((d) => d.code);
    expect(codes.filter((c) => c === 'FAT-E001')).toHaveLength(2);
  });

  it('test treo FAT-E002, set treo/rỗng FAT-E003, requirement treo FAT-E004', () => {
    const proc: FatProcedure = {
      kind: 'sat', id: 'SAT-1', version: 1, title: 'SAT',
      sections: [{ id: '1', title: 'S', steps: [
        { id: '1.1', kind: 'auto', title: 'a', test: 'NOPE' },
        { id: '1.2', kind: 'auto', title: 'b', select: { set: 'nope' } },
        { id: '1.3', kind: 'auto', title: 'c', select: { tags: ['khong-co'] } },
        { id: '1.4', kind: 'manual', title: 'd', requirement: ['XX-*'] },
      ] }],
    };
    expect(validateProcedure(proc, INDEX).map((d) => d.code)).toEqual([
      'FAT-E002', 'FAT-E003', 'FAT-E003', 'FAT-E004',
    ]);
  });

  it('auto cả test lẫn select / không nguồn → FAT-E001; measure min>max/thiếu biên → FAT-E008', () => {
    const proc: FatProcedure = {
      kind: 'fat', id: 'F', version: 1, title: 'F',
      sections: [{ id: '1', title: 'S', steps: [
        { id: '1.1', kind: 'auto', title: 'a', test: 'CE-001', select: { set: 'fat' } },
        { id: '1.2', kind: 'auto', title: 'b' },
        { id: '1.3', kind: 'measure', title: 'c', quantity: 'v', unit: 'V', min: 10, max: 5 },
        { id: '1.4', kind: 'measure', title: 'd', quantity: 'v', unit: 'V' },
      ] }],
    };
    expect(validateProcedure(proc, INDEX).map((d) => d.code)).toEqual([
      'FAT-E001', 'FAT-E001', 'FAT-E008', 'FAT-E008',
    ]);
  });

  it('gate rule ngoài tập đóng → FAT-E005 qua callback', () => {
    const codes = validateProcedure(PROC, INDEX, { gateRuleOk: () => false }).map((d) => d.code);
    expect(codes).toEqual(['FAT-E005']);
  });
});

describe('expandProcedure snapshot', () => {
  it('auto select mở bước con sắp xếp test id, auto đơn giữ id gốc', () => {
    const expanded = expandProcedure(PROC, INDEX);
    expect(expanded.steps.map((s) => s.id)).toEqual([
      '1.1', '1.2', '4.1/CE-001', '4.1/CE-002', '4.2', '4.3',
    ]);
    const child = expanded.steps[2];
    expect(child?.testId).toBe('CE-001');
    expect(child?.parentStepId).toBe('4.1');
    expect(child?.requirement).toEqual(['CE-*']);
    expect(expanded.steps[4]?.testId).toBe('GS-04');
    expect(expanded.steps[1]).toMatchObject({ quantity: 'voltage', unit: 'V', min: 22.8, max: 25.2 });
  });

  it('select tags giao set: tính tay CE-002 duy nhất', () => {
    expect(
      selectAutoTests(
        { id: 'x', kind: 'auto', title: 'x', select: { set: 'fat', tags: ['fat'] } },
        INDEX,
      ),
    ).toEqual(['CE-002']);
  });

  it('procedure 500 bước validate+expand đếm đúng', () => {
    const proc: FatProcedure = {
      kind: 'fat', id: 'BIG', version: 1, title: 'Big',
      sections: [{
        id: '1', title: 'S',
        steps: Array.from({ length: 500 }, (_, i) => ({
          id: `1.${String(i + 1)}`, kind: 'manual' as const, title: `Bước ${String(i + 1)}`,
        })),
      }],
    };
    // Đo thời gian thật ở integration server (lint tất định cấm đồng hồ
    // thật trong package lõi kể cả test); ở đây khóa đúng số bước.
    expect(validateProcedure(proc, INDEX)).toEqual([]);
    expect(expandProcedure(proc, INDEX).steps).toHaveLength(500);
  });
});

describe('parsePunchConfig', () => {
  it('hợp lệ + trùng id/order → PUN-E001', () => {
    const ok = parsePunchConfig('severities:\n  - { id: A, label: "A chặn", order: 0 }\n  - { id: B, label: B, order: 1 }\n');
    expect(ok.diagnostics).toEqual([]);
    expect(ok.config?.severities).toHaveLength(2);
    const dup = parsePunchConfig('severities:\n  - { id: A, label: A, order: 0 }\n  - { id: A, label: A2, order: 0 }\n');
    expect(dup.config).toBeUndefined();
    expect(dup.diagnostics.map((d) => d.code)).toEqual(['PUN-E001', 'PUN-E001']);
  });
});

describe('gate đối kháng P6.3.7 id', () => {
  it('id procedure/bước chứa / bị schema chặn FAT-E001', () => {
    const badProc = parseProcedure(
      'kind: fat\nid: sub/FAT\nversion: 1\ntitle: X\nsections:\n  - id: "1"\n    title: S\n    steps:\n      - { id: "1.1", kind: manual, title: M }\n',
    );
    expect(badProc.procedure).toBeUndefined();
    expect(badProc.diagnostics.map((d) => d.code)).toContain('FAT-E001');
    const badStep = parseProcedure(
      'kind: fat\nid: FAT-X\nversion: 1\ntitle: X\nsections:\n  - id: "1"\n    title: S\n    steps:\n      - { id: "4.1/CE-001", kind: manual, title: M }\n',
    );
    expect(badStep.procedure).toBeUndefined();
  });
});
