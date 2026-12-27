// Test lõi P6.6.4: rotate enableTag/scale (tính tay plan mục 3.1:
// CR01 540 bật 0-2 tắt 2-5 bật 5-6 -> 1620 -> -180; AF01 80%×3,6=288
// trong 2s=576 -> -144), validate TWN-E008, binding enableTag, gợi ý
// behavior draft theo vai + apply YAML. Cùng bảng tính tay với mirror
// web twin-core.test.ts (OQ-679).
import { describe, expect, it } from 'vitest';
import type { TwinBehaviorDef } from '@vcs/schemas';
import {
  applyTwinBehaviorYaml,
  evaluateTwinBehaviors,
  parseTwinDef,
  resolveTwinBindings,
  suggestTwinBehaviors,
  twinRotateEffectiveSpeed,
  type TwinCatalog,
} from './index.js';

const catalog: TwinCatalog = {
  tags: [
    { name: 'CR01_RUN_FB', kind: 'bool' },
    { name: 'BC01_RUN_FB', kind: 'bool' },
    { name: 'AF01_RUN_FB', kind: 'bool' },
    { name: 'AF01_SPEED_FB', kind: 'number', unit: '%' },
    { name: 'SPEED_RPM', kind: 'number', unit: 'rpm' },
  ],
  equipment: [
    { id: 'CR01', model: 'motor_dol', roles: { runFb: 'CR01_RUN_FB' } },
    { id: 'BC01', model: 'conveyor_simple', roles: { runFb: 'BC01_RUN_FB' } },
    {
      id: 'AF01',
      model: 'motor_vfd',
      roles: { runFb: 'AF01_RUN_FB', speedFb: 'AF01_SPEED_FB' },
    },
    { id: 'BIN01', model: 'silo_bin', roles: {} },
  ],
  alarms: [],
};

function evalOne(
  behavior: TwinBehaviorDef,
  tagValues: Record<string, boolean | number | string>,
  simTimeMs: number,
  history?: Array<{ simTimeMs: number; speedDegPerSec: number | null }>,
) {
  return evaluateTwinBehaviors([behavior], {
    simTimeMs,
    tagValues: new Map(Object.entries(tagValues)),
    alarmActive: new Set<string>(),
    ...(history !== undefined
      ? { rotateHistory: new Map([[behavior.id, history]]) }
      : {}),
  });
}

describe('P6.6.4 rotate enableTag/scale tính tay', () => {
  it('CR01 540 enable: bật 0-2, tắt 2-5, bật 5-6 -> tích lũy 1620, góc -180', () => {
    const behavior: TwinBehaviorDef = {
      id: 'cr01_rotor', kind: 'rotate', node: 'CR01_ROTOR', axis: 'z',
      speedDegPerSec: 540, enableTag: 'CR01_RUN_FB',
    };
    // Lịch sử tốc độ hiệu dụng: 540 (bật), 0 (tắt), 540 (bật lại).
    const history = [
      { simTimeMs: 0, speedDegPerSec: 540 },
      { simTimeMs: 2000, speedDegPerSec: 0 },
      { simTimeMs: 5000, speedDegPerSec: 540 },
    ];
    const at6 = evalOne(behavior, { CR01_RUN_FB: true }, 6000, history);
    expect(at6.results[0]?.accumulatedDeg).toBe(1620);
    expect(at6.results[0]?.value).toBe(-180);
    expect(at6.diagnostics).toEqual([]);
    // Giữa lúc tắt (T=4s): chỉ 540×2=1080 -> góc 0.
    const at4 = evalOne(behavior, { CR01_RUN_FB: false }, 4000, history);
    expect(at4.results[0]?.accumulatedDeg).toBe(1080);
    expect(at4.results[0]?.value).toBe(0);
  });

  it('AF01 80% × scale 3,6 = 288 °/s, 2 s = 576 -> góc -144', () => {
    const behavior: TwinBehaviorDef = {
      id: 'af01_roller', kind: 'rotate', node: 'AF01_ROLLER', axis: 'z',
      tag: 'AF01_SPEED_FB', unit: '%', scaleDegPerSecPerUnit: 3.6,
    };
    expect(
      twinRotateEffectiveSpeed(behavior, new Map([['AF01_SPEED_FB', 80]])),
    ).toEqual({ speedDegPerSec: 288 });
    const out = evalOne(behavior, { AF01_SPEED_FB: 80 }, 2000, [
      { simTimeMs: 0, speedDegPerSec: 288 },
    ]);
    expect(out.results[0]?.accumulatedDeg).toBe(576);
    expect(out.results[0]?.value).toBe(-144);
  });

  it('enable tắt = tốc độ hiệu dụng 0; scale âm đảo chiều; trần áp sau scale', () => {
    const gated: TwinBehaviorDef = {
      id: 'g', kind: 'rotate', node: 'N', axis: 'z',
      tag: 'AF01_SPEED_FB', unit: '%', scaleDegPerSecPerUnit: 3.6,
      enableTag: 'AF01_RUN_FB',
    };
    expect(
      twinRotateEffectiveSpeed(
        gated,
        new Map<string, boolean | number>([['AF01_RUN_FB', false], ['AF01_SPEED_FB', 80]]),
      ),
    ).toEqual({ speedDegPerSec: 0 });
    const reversed: TwinBehaviorDef = {
      id: 'r', kind: 'rotate', node: 'N', axis: 'z',
      tag: 'AF01_SPEED_FB', scaleDegPerSecPerUnit: -3.6,
    };
    expect(
      twinRotateEffectiveSpeed(reversed, new Map([['AF01_SPEED_FB', 50]])),
    ).toEqual({ speedDegPerSec: -180 });
    // 1001% × 3,6 = 3603,6 > trần 3600 -> hỏng (trần sau scale).
    expect(
      twinRotateEffectiveSpeed(gated, new Map<string, boolean | number>([
        ['AF01_RUN_FB', true],
        ['AF01_SPEED_FB', 1001],
      ])).problem,
    ).toContain('vượt trần');
    // Đúng trần: 1000 × 3,6 = 3600 hợp lệ.
    expect(
      twinRotateEffectiveSpeed(gated, new Map<string, boolean | number>([
        ['AF01_RUN_FB', true],
        ['AF01_SPEED_FB', 1000],
      ])),
    ).toEqual({ speedDegPerSec: 3600 });
  });

  it('enableTag hỏng/thiếu/sai kiểu runtime cô lập TWN-W004, không quay đoán', () => {
    const behavior: TwinBehaviorDef = {
      id: 'cr01_rotor', kind: 'rotate', node: 'CR01_ROTOR', axis: 'z',
      speedDegPerSec: 540, enableTag: 'CR01_RUN_FB',
    };
    for (const tags of [{}, { CR01_RUN_FB: 1 }, { CR01_RUN_FB: 'yes' }]) {
      const out = evalOne(behavior, tags, 1000, [{ simTimeMs: 0, speedDegPerSec: 540 }]);
      expect(out.results[0]?.problem).toContain('enableTag');
      expect(out.transforms.size).toBe(0);
      expect(out.diagnostics.map((d) => d.code)).toEqual(['TWN-W004']);
    }
  });

  it('hằng số + enable không lịch sử = góc phase + TWN-W005; hằng số cũ không đổi', () => {
    const gated: TwinBehaviorDef = {
      id: 'g', kind: 'rotate', node: 'N', axis: 'z',
      speedDegPerSec: 540, enableTag: 'CR01_RUN_FB', phaseDeg: 30,
    };
    const out = evalOne(gated, { CR01_RUN_FB: true }, 5000);
    expect(out.results[0]?.value).toBe(30);
    expect(out.diagnostics.map((d) => d.code)).toEqual(['TWN-W005']);
    // Tương thích ngược: hằng số không enable vẫn phase + speed×t.
    const legacy: TwinBehaviorDef = {
      id: 'l', kind: 'rotate', node: 'N', axis: 'z', speedDegPerSec: 90,
    };
    expect(evalOne(legacy, {}, 2000).results[0]?.value).toBe(-180);
  });

  it('tag tốc độ hỏng giữa chừng: đoạn null tính 0 + W004, hiện tại hỏng cô lập', () => {
    const behavior: TwinBehaviorDef = {
      id: 'af', kind: 'rotate', node: 'N', axis: 'z',
      tag: 'AF01_SPEED_FB', scaleDegPerSecPerUnit: 3.6,
    };
    const history = [
      { simTimeMs: 0, speedDegPerSec: 288 },
      { simTimeMs: 1000, speedDegPerSec: null },
      { simTimeMs: 2000, speedDegPerSec: 288 },
    ];
    const out = evalOne(behavior, { AF01_SPEED_FB: 80 }, 3000, history);
    // 288×1 + 0×1 + 288×1 = 576 -> -144, kèm W004 đoạn hỏng.
    expect(out.results[0]?.accumulatedDeg).toBe(576);
    expect(out.diagnostics.map((d) => d.code)).toEqual(['TWN-W004']);
    const brokenNow = evalOne(behavior, {}, 3000, history);
    expect(brokenNow.results[0]?.problem).toContain('AF01_SPEED_FB');
    expect(brokenNow.transforms.size).toBe(0);
  });
});

const baseYaml = (behaviors: string): string => `
kind: twinScene
version: 1
scene: { model: twin/models/x.glb }
nodes:
  - { id: N1, equipment: CR01, tag: CR01_RUN_FB }
behaviors:
${behaviors}
`;

describe('P6.6.4 validate def/binding TWN-E008', () => {
  it('scale không tag / scale 0 / |scale|>3600 bị E008; hợp lệ qua', () => {
    for (const bad of [
      '  - { id: b, kind: rotate, node: N1, axis: z, speedDegPerSec: 90, scaleDegPerSecPerUnit: 2 }',
      '  - { id: b, kind: rotate, node: N1, axis: z, tag: AF01_SPEED_FB, scaleDegPerSecPerUnit: 0 }',
    ]) {
      const parsed = parseTwinDef(baseYaml(bad));
      expect(parsed.def).toBeUndefined();
      expect(parsed.diagnostics.map((d) => d.code)).toContain('TWN-E008');
    }
    const ok = parseTwinDef(
      baseYaml(
        '  - { id: b, kind: rotate, node: N1, axis: z, speedDegPerSec: 540, enableTag: CR01_RUN_FB }',
      ),
    );
    expect(ok.diagnostics).toEqual([]);
    expect(ok.def?.behaviors?.[0]).toMatchObject({ enableTag: 'CR01_RUN_FB' });
  });

  it('binding: enableTag không tồn tại/sai kiểu Bool là E008', () => {
    const def = parseTwinDef(
      baseYaml(
        '  - { id: b, kind: rotate, node: N1, axis: z, speedDegPerSec: 540, enableTag: GHOST }',
      ),
    ).def;
    expect(def).toBeDefined();
    if (def === undefined) return;
    expect(resolveTwinBindings(def, catalog, undefined).map((d) => d.code)).toContain(
      'TWN-E008',
    );
    const wrongKind = parseTwinDef(
      baseYaml(
        '  - { id: b, kind: rotate, node: N1, axis: z, speedDegPerSec: 540, enableTag: AF01_SPEED_FB }',
      ),
    ).def;
    if (wrongKind === undefined) throw new Error('def phải parse được');
    const diags = resolveTwinBindings(wrongKind, catalog, undefined);
    expect(diags.some((d) => d.code === 'TWN-E008' && d.message.includes('Bool'))).toBe(true);
  });
});

describe('P6.6.4 gợi ý behavior draft theo vai', () => {
  it('motor_dol -> 540 + enable runFb; conveyor -> 360; vfd % -> scale 3,6', () => {
    const cr = suggestTwinBehaviors({ id: 'CR01_ROTOR', equipment: 'CR01' }, catalog);
    expect(cr).toHaveLength(1);
    expect(cr[0]?.reason).toBe('runFb');
    expect(cr[0]?.behavior).toMatchObject({
      kind: 'rotate', node: 'CR01_ROTOR', axis: 'z',
      speedDegPerSec: 540, enableTag: 'CR01_RUN_FB',
    });
    expect(
      suggestTwinBehaviors({ id: 'BC01_ROLLER', equipment: 'BC01' }, catalog)[0]?.behavior,
    ).toMatchObject({ speedDegPerSec: 360, enableTag: 'BC01_RUN_FB' });
    expect(
      suggestTwinBehaviors({ id: 'AF01_ROLLER', equipment: 'AF01' }, catalog)[0],
    ).toMatchObject({
      reason: 'speedFb',
      note: 'percentScale',
      behavior: {
        tag: 'AF01_SPEED_FB', unit: '%', scaleDegPerSecPerUnit: 3.6,
      },
    });
  });

  it('vfd đơn vị khác -> scale 1 + note; không equipment/model/role -> rỗng; đã có rotate z -> rỗng', () => {
    const rpmCatalog: TwinCatalog = {
      ...catalog,
      equipment: [
        { id: 'V1', model: 'motor_vfd', roles: { speedFb: 'SPEED_RPM' } },
      ],
    };
    expect(suggestTwinBehaviors({ id: 'V1_SHAFT', equipment: 'V1' }, rpmCatalog)[0]).toMatchObject({
      note: 'unknownUnitScale',
      behavior: { tag: 'SPEED_RPM', unit: 'rpm', scaleDegPerSecPerUnit: 1 },
    });
    expect(suggestTwinBehaviors({ id: 'X' }, catalog)).toEqual([]);
    expect(suggestTwinBehaviors({ id: 'BIN01_LEVEL', equipment: 'BIN01' }, catalog)).toEqual([]);
    expect(
      suggestTwinBehaviors({ id: 'CR01_ROTOR', equipment: 'CR01' }, catalog, [
        { id: 'old', kind: 'rotate', node: 'CR01_ROTOR', axis: 'z', speedDegPerSec: 1 },
      ]),
    ).toEqual([]);
  });

  it('applyTwinBehaviorYaml thêm behavior giữ comment, id trùng E008, parse lại đúng', () => {
    const yaml = `# comment giữ nguyên\n${baseYaml('  - { id: old, kind: rotate, node: N1, axis: x, speedDegPerSec: 10 }')}`;
    const behavior: TwinBehaviorDef = {
      id: 'n1_rotate', kind: 'rotate', node: 'N1', axis: 'z',
      speedDegPerSec: 540, enableTag: 'CR01_RUN_FB',
    };
    const applied = applyTwinBehaviorYaml(yaml, behavior);
    expect(applied.diagnostics).toEqual([]);
    expect(applied.yaml).toContain('# comment giữ nguyên');
    const reparsed = parseTwinDef(applied.yaml ?? '');
    expect(reparsed.diagnostics).toEqual([]);
    expect(reparsed.def?.behaviors).toHaveLength(2);
    expect(reparsed.def?.behaviors?.[1]).toMatchObject({
      id: 'n1_rotate', enableTag: 'CR01_RUN_FB', speedDegPerSec: 540,
    });
    const dup = applyTwinBehaviorYaml(applied.yaml ?? '', behavior);
    expect(dup.yaml).toBeUndefined();
    expect(dup.diagnostics.map((d) => d.code)).toEqual(['TWN-E008']);
  });
});
