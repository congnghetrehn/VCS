// Unit lõi builder — @vcs/testing (M6 §9.3, P6.3.4).
import { describe, expect, it } from 'vitest';
import {
  addBuilderItem,
  builderSectionItems,
  builderTest,
  collectBuilderRefs,
  createBuilderDocument,
  defaultBuilderItem,
  diffLines,
  duplicateBuilderItem,
  hasYamlComments,
  moveBuilderItem,
  parseBuilderDocument,
  removeBuilderItem,
  serializeBuilderDocument,
  setBuilderTestField,
  stepLane,
  updateBuilderItem,
  validateBuilderDocument,
} from './document.js';

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('must: undefined');
  return v;
}

const SUITE_YAML = `suite: manual-demo
description: Demo
config:
  defaults:
    responseWindowMs: 2000
macros:
  myMacro:
    params: [eq]
    steps:
      - log: "macro \${eq}"
tests:
  - id: T-ONE
    title: Test one
    setup:
      - set:
          ESTOP_OK: true
    steps:
      - run:
          macro: std.pressStart
          args:
            eq: CR01
      - inject:
          equipment: CR01
          fault: overload
      - wait: 1000
      - expect:
          - within: 2000
            assert: $CR01.runFb == false
    expect:
      - assert: ESTOP_OK == true
    teardown:
      - clearFault: all
  - id: T-TWO
    title: Test two
    steps:
      - log: hello
`;

describe('parseBuilderDocument + serialize', () => {
  it('round-trip byte-identical fixture chuẩn hóa (parse→serialize→parse→serialize)', () => {
    const first = parseBuilderDocument(SUITE_YAML, 'tests/manual/demo.test.yaml', 'T-ONE');
    expect(first.diagnostics).toEqual([]);
    expect(first.testIds).toEqual(['T-ONE', 'T-TWO']);
    const yaml1 = serializeBuilderDocument(must(first.document));
    const second = parseBuilderDocument(yaml1, 'tests/manual/demo.test.yaml', 'T-ONE');
    const yaml2 = serializeBuilderDocument(must(second.document));
    expect(yaml2).toBe(yaml1);
    // Envelope opaque giữ nguyên: macros/config/test khác.
    expect(yaml1).toContain('myMacro');
    expect(yaml1).toContain('T-TWO');
    expect(yaml1).toContain('responseWindowMs: 2000');
  });

  it('macro run là thẻ mờ opaque giữ nguyên qua serialize', () => {
    const { document } = parseBuilderDocument(SUITE_YAML, 'tests/manual/demo.test.yaml');
    const steps = builderSectionItems(must(document), 'steps');
    expect(steps[0]).toEqual({ run: { macro: 'std.pressStart', args: { eq: 'CR01' } } });
    expect(stepLane(steps[0])).toBe('action');
  });

  it('YAML lỗi → diagnostic TS-E006 có vị trí, không document', () => {
    const bad = parseBuilderDocument('suite: [unclosed\n  - x: : :\n', 'tests/manual/bad.test.yaml');
    expect(bad.document).toBeUndefined();
    expect(bad.diagnostics[0]?.code).toBe('TS-E006');
    expect(bad.diagnostics[0]?.line).toBeGreaterThanOrEqual(1);
  });

  it('không tìm thấy test → VF-E012; dạng single mở được', () => {
    const missing = parseBuilderDocument(SUITE_YAML, 'tests/manual/demo.test.yaml', 'NOPE');
    expect(missing.diagnostics[0]?.code).toBe('VF-E012');
    const single = parseBuilderDocument(
      'id: SOLO\ntitle: Solo\nsteps:\n  - log: hi\n',
      'tests/manual/solo.test.yaml',
    );
    expect(single.document?.form).toBe('single');
    expect(builderTest(must(single.document))['id']).toBe('SOLO');
    const edited = setBuilderTestField(must(single.document), 'title', 'Solo 2');
    expect(serializeBuilderDocument(edited)).toContain('title: Solo 2');
  });

  it('comment YAML phát hiện được + diff liệt kê dòng đổi', () => {
    expect(hasYamlComments('# ghi chú\nsuite: x\n')).toBe(true);
    expect(hasYamlComments('suite: x\n')).toBe(false);
    const diff = diffLines('a\nb\nc\n', 'a\nB\nc\n');
    expect(diff.filter((d) => d.kind === 'del').map((d) => d.text)).toEqual(['b']);
    expect(diff.filter((d) => d.kind === 'add').map((d) => d.text)).toEqual(['B']);
  });
});

describe('thao tác thuần', () => {
  it('thêm/xóa/nhân bản/di chuyển/cập nhật bước, document gốc không đổi', () => {
    const { document } = parseBuilderDocument(SUITE_YAML, 'tests/manual/demo.test.yaml');
    const doc = must(document);
    const added = addBuilderItem(doc, 'steps', 1, defaultBuilderItem('wait'));
    expect(builderSectionItems(added, 'steps')).toHaveLength(5);
    expect(builderSectionItems(doc, 'steps')).toHaveLength(4);

    const dup = duplicateBuilderItem(doc, 'steps', 2);
    expect(builderSectionItems(dup, 'steps')[3]).toEqual({ wait: 1000 });

    const removed = removeBuilderItem(doc, 'steps', 0);
    expect(builderSectionItems(removed, 'steps')).toHaveLength(3);

    const moved = moveBuilderItem(doc, 'steps', 3, 'steps', 0);
    expect(builderSectionItems(moved, 'steps')[0]).toEqual({
      expect: [{ within: 2000, assert: '$CR01.runFb == false' }],
    });

    const cross = moveBuilderItem(doc, 'steps', 2, 'teardown', 0);
    expect(builderSectionItems(cross, 'teardown')[0]).toEqual({ wait: 1000 });
    expect(builderSectionItems(cross, 'steps')).toHaveLength(3);

    const updated = updateBuilderItem(doc, 'steps', 2, { wait: 2500 });
    expect(builderSectionItems(updated, 'steps')[2]).toEqual({ wait: 2500 });
  });

  it('lane phân loại 4 lane', () => {
    expect(stepLane({ set: { A: true } })).toBe('action');
    expect(stepLane({ inject: { equipment: 'CR01', fault: 'overload' } })).toBe('fault');
    expect(stepLane({ source: { equipment: 'BIN01', value: 1 } })).toBe('fault');
    expect(stepLane({ clearFault: 'all' })).toBe('fault');
    expect(stepLane({ wait: 100 })).toBe('wait');
    expect(stepLane({ expect: [{ assert: 'A == true' }] })).toBe('expect');
  });

  it('createBuilderDocument suite theo tên file', () => {
    const doc = createBuilderDocument('tests/manual/new-one.test.yaml', {
      id: 'NEW-1',
      steps: [{ log: 'hi' }],
    });
    expect(serializeBuilderDocument(doc)).toContain('suite: new-one');
  });
});

describe('validateBuilderDocument', () => {
  const ctx = {
    tags: new Set(['ESTOP_OK']),
    equipment: new Map([
      ['CR01', { model: 'motor_dol', roles: new Set(['runCmd']), faults: new Set(['overload']), presets: new Set<string>() }],
    ]),
    bindingsEquipment: new Set<string>(),
  };

  it('loader M3 sạch + resolve cảnh báo role/fault/binding/tag lạ', () => {
    const { document } = parseBuilderDocument(SUITE_YAML, 'tests/manual/demo.test.yaml');
    const diags = validateBuilderDocument(must(document), ctx);
    const codes = diags.map((d) => d.code);
    // $CR01.runFb: role chưa gán → TS-E002 warning; macro std thiếu bindings → TS-E030.
    expect(codes).toContain('TS-E002');
    expect(codes).toContain('TS-E030');
    expect(diags.every((d) => d.severity !== 'error')).toBe(true);
  });

  it('bước sai schema → lỗi TS-E006 chặn; only:true → VF-W005', () => {
    const doc = createBuilderDocument('tests/manual/x.test.yaml', {
      id: 'X-1',
      only: true,
      steps: [{ inject: { equipment: 'CR01' } }],
    });
    const diags = validateBuilderDocument(doc, ctx);
    expect(diags.some((d) => d.code === 'TS-E006' && d.severity === 'error')).toBe(true);
    expect(diags.some((d) => d.code === 'VF-W005')).toBe(true);
  });

  it('collectBuilderRefs thu tag/equipment/role/fault/macro', () => {
    const { document } = parseBuilderDocument(SUITE_YAML, 'tests/manual/demo.test.yaml');
    const refs = collectBuilderRefs(builderTest(must(document)));
    expect(refs.tags.has('ESTOP_OK')).toBe(true);
    expect(refs.equipment.has('CR01')).toBe(true);
    expect(refs.roles).toContainEqual({ equipment: 'CR01', role: 'runFb' });
    expect(refs.faults).toContainEqual({ equipment: 'CR01', fault: 'overload' });
    expect(refs.macros).toContainEqual({ macro: 'std.pressStart', equipment: 'CR01' });
  });

  it('perf: serialize + validate 500 bước dưới ngưỡng ghi số', () => {
    const steps = Array.from({ length: 500 }, (_, i) => ({
      set: { [`TAG_${String(i)}`]: i % 2 === 0 },
    }));
    const doc = createBuilderDocument('tests/manual/big.test.yaml', { id: 'BIG-1', steps });
    const t0 = performance.now();
    const yaml = serializeBuilderDocument(doc);
    const diags = validateBuilderDocument(doc);
    const elapsed = performance.now() - t0;
    expect(yaml.length).toBeGreaterThan(1000);
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
    // Ngưỡng rộng cho CI tải nặng; số đo thật ghi ở STATE §61.
    expect(elapsed).toBeLessThan(5000);
  });
});
