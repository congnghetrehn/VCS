// Test lõi P6.6.3: behaviors translate/visibility/label/hotspot,
// rotate tích phân lịch sử (đoạn đổi tốc độ/scrub/replay/gap/đoạn
// hỏng/nhiều vòng), đo khoảng cách, bookmark validate/lọc vai, view
// state lọc vai. Tính tay theo docs/plans/P6.6.3.md mục 3 — số kỳ
// vọng ghi phép tính, không sao chép từ implementation. Bảng tính
// tay này khóa cùng kỳ vọng với mirror web twin-core.test.ts (OQ-679).
import { describe, expect, it } from 'vitest';
import type { TwinBehaviorDef, TwinDef } from '@vcs/schemas';
import {
  evaluateTwinBehaviors,
  filterTwinViewStateForRole,
  formatTwinLabelValue,
  integrateTwinRotate,
  measureTwinDistance,
  parseTwinBookmarks,
  parseTwinDef,
  parseTwinMeasurePoint,
  resolveTwinBindings,
  resolveTwinScene,
  twinBookmarksForRole,
  validateTwinBookmarks,
  type TwinCatalog,
} from './index.js';

const codes = (ds: Array<{ code: string }>): string[] => ds.map((d) => d.code);

const catalog: TwinCatalog = {
  tags: [
    { name: 'RUN_FB', kind: 'bool' },
    { name: 'FAULT', kind: 'bool' },
    { name: 'SPEED', kind: 'number', unit: 'deg/s' },
    { name: 'OPEN_PCT', kind: 'number', unit: '%' },
    { name: 'LEVEL', kind: 'number', unit: 'm' },
    { name: 'NAME_TAG', kind: 'string' },
  ],
  equipment: [{ id: 'M01' }],
  alarms: [{ id: 'ALM_M01', equipment: 'M01' }],
};

function evalBehaviors(
  behaviors: TwinBehaviorDef[],
  tagValues: Record<string, boolean | number | string>,
  simTimeMs = 1000,
  extra: Parameters<typeof evaluateTwinBehaviors>[1] extends infer T
    ? Partial<T>
    : never = {},
) {
  return evaluateTwinBehaviors(behaviors, {
    simTimeMs,
    tagValues: new Map(Object.entries(tagValues)),
    alarmActive: new Set<string>(),
    ...extra,
  });
}

describe('behavior mới tính tay (plan mục 3.1)', () => {
  it('translate: input 0..100 offset -0.5..1.5, v=25 -> 0 m, v=100 -> 1.5, v=150 clamp 1.5', () => {
    const behavior: TwinBehaviorDef = {
      id: 'slide', kind: 'translate', node: 'GATE', axis: 'x', tag: 'OPEN_PCT',
      unit: '%', inputMin: 0, inputMax: 100, minOffsetM: -0.5, maxOffsetM: 1.5,
    };
    // fraction 0.25 -> -0.5 + 0.25*2 = 0
    expect(evalBehaviors([behavior], { OPEN_PCT: 25 }).results[0]?.value).toBe(0);
    expect(evalBehaviors([behavior], { OPEN_PCT: 100 }).results[0]?.value).toBe(1.5);
    expect(evalBehaviors([behavior], { OPEN_PCT: 150 }).results[0]?.value).toBe(1.5);
    expect(evalBehaviors([behavior], { OPEN_PCT: -10 }).results[0]?.value).toBe(-0.5);
    const out = evalBehaviors([behavior], { OPEN_PCT: 50 });
    expect(out.transforms.get('GATE')?.positionOffsetM).toEqual({ x: 0.5 });
  });

  it('visibility: visibleWhen active/inactive theo tag Bool và alarm', () => {
    const onActive: TwinBehaviorDef = {
      id: 'vis', kind: 'visibility', node: 'LAMP', tag: 'FAULT',
    };
    expect(evalBehaviors([onActive], { FAULT: true }).transforms.get('LAMP')?.visible).toBe(true);
    expect(evalBehaviors([onActive], { FAULT: false }).transforms.get('LAMP')?.visible).toBe(false);
    const onInactive: TwinBehaviorDef = { ...onActive, visibleWhen: 'inactive' };
    expect(evalBehaviors([onInactive], { FAULT: false }).transforms.get('LAMP')?.visible).toBe(true);
    const byAlarm: TwinBehaviorDef = {
      id: 'vis2', kind: 'visibility', node: 'LAMP', alarmId: 'ALM_M01',
    };
    const out = evaluateTwinBehaviors([byAlarm], {
      simTimeMs: 0, tagValues: new Map(), alarmActive: new Set(['ALM_M01']),
    });
    expect(out.transforms.get('LAMP')?.visible).toBe(true);
    // Tag sai loại -> cô lập W004, không ẩn lặng.
    const bad = evalBehaviors([onActive], { FAULT: 1 });
    expect(bad.results[0]?.problem).toContain('Bool');
    expect(codes(bad.diagnostics)).toContain('TWN-W004');
    expect(bad.transforms.get('LAMP')).toBeUndefined();
  });

  it('label: template {value} + unit, định dạng số/Bool/chuỗi, markup giữ nguyên văn text', () => {
    const behavior: TwinBehaviorDef = {
      id: 'lab', kind: 'label', node: 'TANK', tag: 'LEVEL', unit: 'm',
      template: 'Mức {value}',
    };
    // 2.5 -> "2.5 m"; 3 -> "3 m"; 2.50004 -> toFixed(3)=2.500 -> "2.5 m"
    expect(evalBehaviors([behavior], { LEVEL: 2.5 }).results[0]?.text).toBe('Mức 2.5 m');
    expect(evalBehaviors([behavior], { LEVEL: 3 }).results[0]?.text).toBe('Mức 3 m');
    const boolLabel: TwinBehaviorDef = {
      id: 'lab2', kind: 'label', node: 'M01', tag: 'RUN_FB', template: 'M01 {value}',
    };
    expect(evalBehaviors([boolLabel], { RUN_FB: true }).results[0]?.text).toBe('M01 TRUE');
    const strLabel: TwinBehaviorDef = {
      id: 'lab3', kind: 'label', node: 'M01', tag: 'NAME_TAG', template: '[{value}]',
    };
    const xss = evalBehaviors([strLabel], { NAME_TAG: '<script>alert(1)</script>' });
    expect(xss.results[0]?.text).toBe('[<script>alert(1)</script>]');
    // NaN -> cô lập, không nhãn giả.
    const nan = evalBehaviors([behavior], { LEVEL: Number.NaN });
    expect(nan.results[0]?.problem).toBeDefined();
    expect(codes(nan.diagnostics)).toContain('TWN-W004');
    expect(formatTwinLabelValue('a\u0001b\u007fc')).toBe('a b c');
    expect(formatTwinLabelValue('x'.repeat(300))).toHaveLength(200);
  });

  it('hotspot: active hiện text localized + màu, inactive ẩn, sai loại cô lập', () => {
    const behavior: TwinBehaviorDef = {
      id: 'hot', kind: 'hotspot', node: 'M01', tag: 'FAULT',
      text: { vi: 'Quá tải', en: 'Overload' }, color: '#ff0000',
    };
    const on = evalBehaviors([behavior], { FAULT: true });
    expect(on.transforms.get('M01')?.hotspotText).toBe('Quá tải');
    expect(on.transforms.get('M01')?.hotspotColor).toBe('#ff0000');
    const onEn = evalBehaviors([behavior], { FAULT: true }, 1000, { lang: 'en' });
    expect(onEn.results[0]?.text).toBe('Overload');
    const off = evalBehaviors([behavior], { FAULT: false });
    expect(off.transforms.get('M01')?.hotspotText).toBeUndefined();
    expect(off.results[0]?.visible).toBe(false);
    const bad = evalBehaviors([behavior], { FAULT: 'yes' });
    expect(codes(bad.diagnostics)).toContain('TWN-W004');
  });

  it('behavior cũ giữ tính tay: valve 25% -> 22.5°, tank 5/10 -> 0.55, blink pha', () => {
    const valve: TwinBehaviorDef = {
      id: 'v', kind: 'valve', node: 'XV', axis: 'z', tag: 'OPEN_PCT',
      inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90,
    };
    expect(evalBehaviors([valve], { OPEN_PCT: 25 }).results[0]?.value).toBe(22.5);
    const tank: TwinBehaviorDef = {
      id: 't', kind: 'tankLevel', node: 'TK', tag: 'LEVEL',
      inputMin: 0, inputMax: 10, minScaleY: 0.1, maxScaleY: 1,
    };
    // 0.1 + 0.5*0.9 = 0.55
    expect(evalBehaviors([tank], { LEVEL: 5 }).results[0]?.value).toBeCloseTo(0.55, 12);
    const blink: TwinBehaviorDef = {
      id: 'b', kind: 'alarmBlink', node: 'LAMP', tag: 'FAULT', periodMs: 1000, dutyPercent: 50,
    };
    expect(evalBehaviors([blink], { FAULT: true }, 250).results[0]?.blinkOn).toBe(true);
    expect(evalBehaviors([blink], { FAULT: true }, 750).results[0]?.blinkOn).toBe(false);
    expect(evalBehaviors([blink], { FAULT: true }, 1250).results[0]?.blinkOn).toBe(true);
  });
});

describe('rotate tích phân lịch sử (plan mục 3.2)', () => {
  const history = [
    { simTimeMs: 0, speedDegPerSec: 90 },
    { simTimeMs: 2000, speedDegPerSec: -45 },
  ];
  it('đoạn đổi tốc độ tính tay + scrub/replay trùng + snapshot khôi phục', () => {
    // phase 10: T=2000 -> 10+90*2=190 -> -170; T=4000 -> 190-45*2=100;
    // scrub T=1000 -> 10+90=100.
    expect(integrateTwinRotate(history, 2000, 10)).toMatchObject({
      accumulatedDeg: 190, angleDeg: -170,
    });
    expect(integrateTwinRotate(history, 4000, 10)).toMatchObject({
      accumulatedDeg: 100, angleDeg: 100,
    });
    expect(integrateTwinRotate(history, 1000, 10).angleDeg).toBe(100);
    // Replay cùng lịch sử (snapshot JSON khôi phục) -> cùng góc.
    const restored = JSON.parse(JSON.stringify(history)) as typeof history;
    expect(integrateTwinRotate(restored, 4000, 10).angleDeg).toBe(100);
    // Pause: T đứng yên -> góc đứng yên; step nhỏ tiến đúng đoạn.
    expect(integrateTwinRotate(history, 3000, 10).accumulatedDeg).toBe(145);
    // Mẫu ngoài thứ tự + trùng thời điểm mẫu sau thắng.
    const shuffled = [
      { simTimeMs: 2000, speedDegPerSec: -45 },
      { simTimeMs: 0, speedDegPerSec: 10 },
      { simTimeMs: 0, speedDegPerSec: 90 },
    ];
    expect(integrateTwinRotate(shuffled, 4000, 10).accumulatedDeg).toBe(100);
  });

  it('gap trước mẫu đầu tốc độ 0 + W005; không lịch sử góc=phase + W005', () => {
    // Mẫu đầu t=1000 speed 90, phase 0: T=2000 -> 0*1 + 90*1 = 90.
    const gap = integrateTwinRotate([{ simTimeMs: 1000, speedDegPerSec: 90 }], 2000, 0);
    expect(gap).toMatchObject({ accumulatedDeg: 90, gapBeforeFirst: true });
    const behavior: TwinBehaviorDef = {
      id: 'spin', kind: 'rotate', node: 'SHAFT', axis: 'y', tag: 'SPEED', phaseDeg: 30,
    };
    const noHistory = evalBehaviors([behavior], { SPEED: 90 }, 5000);
    expect(noHistory.results[0]?.value).toBe(30);
    expect(noHistory.results[0]?.note).toContain('TWN-W005');
    expect(codes(noHistory.diagnostics)).toContain('TWN-W005');
    const withGap = evalBehaviors([behavior], { SPEED: 90 }, 2000, {
      rotateHistory: new Map([['spin', [{ simTimeMs: 1000, speedDegPerSec: 90 }]]]),
    });
    // phase 30 + 90*1 = 120
    expect(withGap.results[0]?.value).toBe(120);
    expect(withGap.results[0]?.accumulatedDeg).toBe(120);
    expect(codes(withGap.diagnostics)).toContain('TWN-W005');
  });

  it('đoạn hỏng tốc độ 0 + W004; hiện tại hỏng cô lập; không tích phân rác', () => {
    // (0,90) 1s -> 90; (1000,null) 1s -> +0; (2000,45) 1s -> +45; phase 0 T=3000 -> 135.
    const samples = [
      { simTimeMs: 0, speedDegPerSec: 90 },
      { simTimeMs: 1000, speedDegPerSec: null },
      { simTimeMs: 2000, speedDegPerSec: 45 },
    ];
    const integrated = integrateTwinRotate(samples, 3000, 0);
    expect(integrated.accumulatedDeg).toBe(135);
    expect(integrated.invalidSegments).toBe(1);
    expect(integrated.currentInvalid).toBe(false);
    // Tốc độ vượt trần trong lịch sử cũng là đoạn hỏng.
    const overCap = integrateTwinRotate(
      [
        { simTimeMs: 0, speedDegPerSec: 99999 },
        { simTimeMs: 1000, speedDegPerSec: 90 },
      ],
      2000,
      0,
    );
    expect(overCap.accumulatedDeg).toBe(90);
    expect(overCap.invalidSegments).toBe(1);
    const behavior: TwinBehaviorDef = {
      id: 'spin', kind: 'rotate', node: 'SHAFT', axis: 'y', tag: 'SPEED',
    };
    const out = evalBehaviors([behavior], { SPEED: 45 }, 3000, {
      rotateHistory: new Map([['spin', samples]]),
    });
    expect(out.results[0]?.value).toBe(135);
    expect(codes(out.diagnostics)).toContain('TWN-W004');
    // Hiện tại NaN/thiếu/vượt trần -> cô lập hẳn, không transform.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, 99999]) {
      const isolated = evalBehaviors([behavior], { SPEED: bad }, 3000, {
        rotateHistory: new Map([['spin', samples]]),
      });
      expect(isolated.results[0]?.problem).toBeDefined();
      expect(isolated.transforms.get('SHAFT')).toBeUndefined();
    }
    const missing = evalBehaviors([behavior], {}, 3000, {
      rotateHistory: new Map([['spin', samples]]),
    });
    expect(missing.results[0]?.problem).toContain('SPEED');
  });

  it('nhiều vòng modulo tất định + accumulated giữ tổng; trần accumulated cô lập', () => {
    // 360°/s * 10 s = 3600 + phase 30 -> góc 30, accumulated 3630.
    const many = integrateTwinRotate([{ simTimeMs: 0, speedDegPerSec: 360 }], 10_000, 30);
    expect(many).toMatchObject({ accumulatedDeg: 3630, angleDeg: 30 });
    // Tốc độ hằng cùng ngữ nghĩa.
    const constant: TwinBehaviorDef = {
      id: 'spin', kind: 'rotate', node: 'SHAFT', axis: 'y',
      speedDegPerSec: 360, phaseDeg: 30,
    };
    const out = evalBehaviors([constant], {}, 10_000);
    expect(out.results[0]).toMatchObject({ value: 30, accumulatedDeg: 3630 });
    // 3600°/s trong 1e12/3600 s ~ 2.78e11 ms vượt trần -> problem.
    const over = integrateTwinRotate(
      [{ simTimeMs: 0, speedDegPerSec: 3600 }],
      300_000_000_000,
      0,
    );
    expect(over.problem).toContain('trần');
    const tooMany = integrateTwinRotate(
      Array.from({ length: 100_001 }, (_, i) => ({ simTimeMs: i, speedDegPerSec: 1 })),
      100_000,
      0,
    );
    expect(tooMany.problem).toContain('mẫu');
  });
});

const DEF_YAML = [
  'version: 1',
  'scene:',
  '  models:',
  '    - { id: lineA, model: twin/models/motor.glb }',
  '    - { id: secret, model: twin/models/secret.glb, internal: true }',
  '  measure: { metersPerUnit: 0.001, unit: m }',
  'nodes:',
  '  - { id: M01, modelInstance: lineA, modelNode: M01_Body, equipment: M01, tag: RUN_FB }',
  '  - { id: GATE, modelInstance: lineA, modelNode: GATE_Body, tag: OPEN_PCT }',
  '  - { id: HIDDEN1, modelInstance: secret, modelNode: S_Body, tag: RUN_FB }',
  '  - { id: INTERNAL1, modelInstance: lineA, modelNode: I_Body, tag: RUN_FB, internal: true }',
  'behaviors:',
  '  - { id: slide, kind: translate, node: GATE, axis: x, tag: OPEN_PCT, unit: "%", inputMin: 0, inputMax: 100, minOffsetM: 0, maxOffsetM: 2 }',
  '  - { id: lab, kind: label, node: M01, tag: LEVEL, unit: m, template: "Mức {value}" }',
  '',
].join('\n');

describe('parse/binding behavior mới + measure DTO', () => {
  it('def hợp lệ; scene.measure giải vào DTO; mặc định 1 m', () => {
    const parsed = parseTwinDef(DEF_YAML);
    expect(parsed.diagnostics).toEqual([]);
    const def = parsed.def as TwinDef;
    expect(resolveTwinScene(def).measure).toEqual({ metersPerUnit: 0.001, unit: 'm' });
    expect(resolveTwinBindings(def, catalog, undefined)).toEqual([]);
    const legacy = parseTwinDef(
      'version: 1\nscene: { model: twin/models/motor.glb }\nnodes: [{ id: M01, decorative: true }]\n',
    );
    expect(resolveTwinScene(legacy.def as TwinDef).measure).toEqual({
      metersPerUnit: 1, unit: 'm',
    });
  });

  it('xung đột property mới + template label + XOR nguồn -> TWN-E008; translate khác trục OK', () => {
    const conflict = parseTwinDef(
      DEF_YAML +
        '  - { id: slide2, kind: translate, node: GATE, axis: x, tag: OPEN_PCT, inputMin: 0, inputMax: 1, minOffsetM: 0, maxOffsetM: 1 }\n',
    );
    expect(codes(conflict.diagnostics)).toContain('TWN-E008');
    const otherAxis = parseTwinDef(
      DEF_YAML +
        '  - { id: slideY, kind: translate, node: GATE, axis: y, tag: OPEN_PCT, inputMin: 0, inputMax: 1, minOffsetM: 0, maxOffsetM: 1 }\n',
    );
    expect(otherAxis.diagnostics).toEqual([]);
    const badTemplate = parseTwinDef(
      DEF_YAML.replace('template: "Mức {value}"', 'template: "Mức {value} {value}"'),
    );
    expect(codes(badTemplate.diagnostics)).toContain('TWN-E008');
    const noPlaceholder = parseTwinDef(
      DEF_YAML.replace('template: "Mức {value}"', 'template: "Mức"'),
    );
    expect(codes(noPlaceholder.diagnostics)).toContain('TWN-E008');
    const xor = parseTwinDef(
      DEF_YAML +
        '  - { id: vis, kind: visibility, node: M01, tag: FAULT, alarmId: ALM_M01 }\n',
    );
    expect(codes(xor.diagnostics)).toContain('TWN-E008');
    const labelConflict = parseTwinDef(
      DEF_YAML +
        '  - { id: lab2, kind: label, node: M01, tag: LEVEL, template: "{value}" }\n',
    );
    expect(codes(labelConflict.diagnostics)).toContain('TWN-E008');
    // Label + hotspot cùng node được phép (property khác nhau).
    const labelHotspot = parseTwinDef(
      DEF_YAML +
        '  - { id: hot, kind: hotspot, node: M01, tag: FAULT, text: "Lỗi" }\n',
    );
    expect(labelHotspot.diagnostics).toEqual([]);
  });

  it('binding sai loại/đơn vị/đích behavior mới -> TWN-E008', () => {
    const wrongKind = parseTwinDef(
      DEF_YAML.replace('kind: translate, node: GATE, axis: x, tag: OPEN_PCT', 'kind: translate, node: GATE, axis: x, tag: RUN_FB'),
    );
    expect(codes(resolveTwinBindings(wrongKind.def as TwinDef, catalog, undefined))).toContain('TWN-E008');
    const wrongUnit = parseTwinDef(DEF_YAML.replace('unit: "%"', 'unit: bar'));
    expect(codes(resolveTwinBindings(wrongUnit.def as TwinDef, catalog, undefined))).toContain('TWN-E008');
    const ghostAlarm = parseTwinDef(
      DEF_YAML + '  - { id: vis, kind: visibility, node: M01, alarmId: GHOST }\n',
    );
    expect(codes(resolveTwinBindings(ghostAlarm.def as TwinDef, catalog, undefined))).toContain('TWN-E008');
    const ghostLabelTag = parseTwinDef(DEF_YAML.replace('tag: LEVEL', 'tag: GHOST'));
    expect(codes(resolveTwinBindings(ghostLabelTag.def as TwinDef, catalog, undefined))).toContain('TWN-E008');
  });

  it('scene.measure tỉ lệ 0/âm bị schema chặn TWN-E001', () => {
    for (const scale of ['0', '-1']) {
      const parsed = parseTwinDef(DEF_YAML.replace('metersPerUnit: 0.001', `metersPerUnit: ${scale}`));
      expect(parsed.def).toBeUndefined();
      expect(codes(parsed.diagnostics)).toContain('TWN-E001');
    }
  });
});

describe('đo khoảng cách (plan mục 3.3)', () => {
  it('3-4-5: tỉ lệ 1 -> 5 m; tỉ lệ mm 0.001 -> 0.005 m', () => {
    expect(measureTwinDistance([0, 0, 0], [3, 4, 0], 1).result).toEqual({
      distanceUnits: 5, distanceMeters: 5,
    });
    expect(measureTwinDistance([0, 0, 0], [3000, 4000, 0], 0.001).result).toEqual({
      distanceUnits: 5000, distanceMeters: 5,
    });
    expect(measureTwinDistance([1, 2, 3], [1, 2, 3], 2).result?.distanceMeters).toBe(0);
  });
  it('điểm NaN/Infinity/vượt trần, tỉ lệ 0/âm/NaN -> TWN-E009 không số giả', () => {
    for (const [a, b, scale] of [
      [[Number.NaN, 0, 0], [0, 0, 0], 1],
      [[0, 0, 0], [Number.POSITIVE_INFINITY, 0, 0], 1],
      [[100_001, 0, 0], [0, 0, 0], 1],
      [[0, 0, 0], [1, 0, 0], 0],
      [[0, 0, 0], [1, 0, 0], -2],
      [[0, 0, 0], [1, 0, 0], Number.NaN],
      [[0, 0], [1, 0, 0], 1],
    ] as Array<[number[], number[], number]>) {
      const out = measureTwinDistance(a, b, scale);
      expect(out.result).toBeUndefined();
      expect(codes(out.diagnostics)).toEqual(['TWN-E009']);
    }
    expect(parseTwinMeasurePoint('3, 4, 0').point).toEqual([3, 4, 0]);
    expect(codes(parseTwinMeasurePoint('a b c').diagnostics)).toEqual(['TWN-E009']);
    expect(codes(parseTwinMeasurePoint('1,2').diagnostics)).toEqual(['TWN-E009']);
  });
});

describe('bookmark validate/lọc vai + view state', () => {
  const def = parseTwinDef(DEF_YAML).def as TwinDef;
  const normal = {
    id: 'overview', name: 'Tổng quan',
    camera: { position: [6, 4, 8] as [number, number, number], target: [0, 1, 0] as [number, number, number] },
    selectedNodeId: 'M01', isolatedNodeIds: ['M01', 'GATE'],
  };
  const internalBookmark = {
    id: 'secret-view', name: 'Nội bộ',
    camera: { position: [1, 1, 1] as [number, number, number], target: [0, 0, 0] as [number, number, number] },
    selectedNodeId: 'INTERNAL1', internal: true,
  };

  it('parse strict + id trùng TWN-E009; YAML độc chặn', () => {
    const ok = parseTwinBookmarks(
      'kind: twinBookmarks\nversion: 1\nbookmarks:\n  - { id: a, name: A, camera: { position: [1,2,3], target: [0,0,0] } }\n',
    );
    expect(ok.bookmarks).toHaveLength(1);
    const dup = parseTwinBookmarks(
      'version: 1\nbookmarks:\n  - { id: a, name: A, camera: { position: [1,2,3], target: [0,0,0] } }\n  - { id: a, name: B, camera: { position: [1,2,3], target: [0,0,0] } }\n',
    );
    expect(codes(dup.diagnostics)).toContain('TWN-E009');
    const toxic = parseTwinBookmarks('version: 1\nbookmarks: &x []\nfoo: *x\n');
    expect(toxic.bookmarks).toBeUndefined();
    expect(codes(toxic.diagnostics)).toContain('TWN-E009');
    const nanCamera = parseTwinBookmarks(
      'version: 1\nbookmarks:\n  - { id: a, name: A, camera: { position: [.nan,2,3], target: [0,0,0] } }\n',
    );
    expect(nanCamera.bookmarks).toBeUndefined();
  });

  it('validate ref ghost/internal không khai internal/isolate+hidden -> TWN-E009', () => {
    expect(validateTwinBookmarks([normal, internalBookmark], def)).toEqual([]);
    expect(codes(validateTwinBookmarks(
      [{ ...normal, selectedNodeId: 'GHOST' }], def,
    ))).toContain('TWN-E009');
    expect(codes(validateTwinBookmarks(
      [{ ...internalBookmark, internal: undefined }], def,
    ))).toContain('TWN-E009');
    expect(codes(validateTwinBookmarks(
      [{ ...normal, isolatedInstanceId: 'secret' }], def,
    ))).toContain('TWN-E009');
    expect(codes(validateTwinBookmarks(
      [{ ...normal, hiddenNodeIds: ['M01'] }], def,
    ))).toContain('TWN-E009');
    expect(codes(validateTwinBookmarks(
      [{ ...normal, isolatedInstanceId: 'ghost' }], def,
    ))).toContain('TWN-E009');
  });

  it('lọc vai: witness/trainee mất hẳn bookmark internal/ref internal; def hỏng vai thấp rỗng', () => {
    const sneaky = { ...internalBookmark, id: 'sneaky', internal: undefined };
    const all = [normal, internalBookmark, sneaky];
    expect(twinBookmarksForRole(all, def, 'engineer')).toHaveLength(3);
    expect(twinBookmarksForRole(all, def, 'instructor')).toHaveLength(3);
    expect(twinBookmarksForRole(all, def, 'witness').map((b) => b.id)).toEqual(['overview']);
    expect(twinBookmarksForRole(all, def, 'trainee').map((b) => b.id)).toEqual(['overview']);
    expect(twinBookmarksForRole(all, undefined, 'trainee')).toEqual([]);
    expect(twinBookmarksForRole(all, undefined, 'engineer')).toHaveLength(3);
    // Node thuộc instance internal cũng là ref internal.
    const viaInstance = { ...normal, id: 'via', selectedNodeId: 'HIDDEN1' };
    expect(twinBookmarksForRole([viaInstance], def, 'trainee')).toEqual([]);
    // Bookmark hỏng ref ghost: vai thấp không nhận tên/camera/ref,
    // engineer vẫn nhận để sửa.
    const ghost = { ...normal, id: 'ghost-view', name: 'Ten bi mat', selectedNodeId: 'GHOST' };
    expect(twinBookmarksForRole([ghost], def, 'trainee')).toEqual([]);
    expect(twinBookmarksForRole([ghost], def, 'witness')).toEqual([]);
    expect(twinBookmarksForRole([ghost], def, 'engineer')).toHaveLength(1);
  });

  it('view state lọc ref internal/ghost cho vai thấp, giữ cho engineer', () => {
    const state = {
      selectedNodeId: 'INTERNAL1',
      isolatedNodeIds: ['M01', 'INTERNAL1', 'GHOST'],
      hiddenNodeIds: ['HIDDEN1', 'GATE'],
      isolatedInstanceId: 'secret',
    };
    expect(filterTwinViewStateForRole(state, def, 'trainee')).toEqual({
      selectedNodeId: null,
      isolatedNodeIds: ['M01'],
      hiddenNodeIds: ['GATE'],
      isolatedInstanceId: null,
    });
    expect(filterTwinViewStateForRole(state, def, 'engineer')).toEqual({
      selectedNodeId: 'INTERNAL1',
      isolatedNodeIds: ['M01', 'INTERNAL1'],
      hiddenNodeIds: ['HIDDEN1', 'GATE'],
      isolatedInstanceId: 'secret',
    });
  });
});
