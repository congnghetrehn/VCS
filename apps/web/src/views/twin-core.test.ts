// Test twin-core web (P6.6.1 + P6.6.3 mirror): cùng bảng tính tay
// trạng thái/behavior/đo với packages/twin (state.ts/behavior.ts/
// interaction.ts, twin-p663.test.ts) — hai phía không trôi ngữ nghĩa
// (OQ-679). Số kỳ vọng tính tay độc lập, ghi phép tính.
import { describe, expect, it } from 'vitest';
import type { TwinResolvedNodeDto } from '@vcs/schemas';
import type { AlarmViewItem } from '../api/alarms.js';
import {
  evaluateTwinBehaviors,
  formatTwinLabelValue,
  formatTwinValue,
  integrateTwinRotate,
  measureTwinDistance,
  nextTwinQuality,
  normalizeTwinAngleDeg,
  observeTwinRotateSpeed,
  parseTwinMeasurePoint,
  resolveTwinLabel,
  twinCatalogMatches,
  twinCloneLocalTransform,
  twinEngTagValues,
  twinComposeTransform,
  twinNodeLive,
  twinQuaternionFromEulerDeg,
  twinRotateEffectiveSpeed,
  type TwinTrs,
} from './twin-core.js';

const COLORS = {
  run: '#2e9e5b',
  stop: '#8a919c',
  fault: '#d64541',
  warn: '#e0a100',
  unknown: '#5b7fa6',
  unbound: '#b0b6bf',
};

function node(partial: Partial<TwinResolvedNodeDto>): TwinResolvedNodeDto {
  return {
    id: 'M01',
    equipment: 'M01',
    tag: 'RUN_FB',
    colors: COLORS,
    decorative: false,
    bound: true,
    ...partial,
  };
}

function alarm(partial: Partial<AlarmViewItem>): AlarmViewItem {
  return {
    id: 'ALM_M01',
    state: 'normal',
    condition: false,
    suppressed: false,
    shelvedUntilMs: null,
    activeSinceMs: null,
    lastValue: null,
    type: 'limit',
    class: 'process',
    priority: 1,
    message: { vi: 'lỗi', en: 'fault' },
    ackRequired: true,
    shelvable: true,
    equipment: 'M01',
    ...partial,
  };
}

describe('twinNodeLive', () => {
  it('alarm active fault > cleared warn > bool run/stop > unknown/unbound', () => {
    const tags = new Map([['RUN_FB', true]]);
    expect(twinNodeLive(node({}), tags, [alarm({ state: 'active-unack' })]).state).toBe('fault');
    expect(twinNodeLive(node({}), tags, [alarm({ state: 'cleared-unack' })]).state).toBe('warn');
    expect(twinNodeLive(node({}), tags, []).state).toBe('run');
    expect(twinNodeLive(node({}), new Map([['RUN_FB', false]]), []).state).toBe('stop');
    expect(twinNodeLive(node({}), new Map(), []).state).toBe('unknown');
    expect(
      twinNodeLive(node({ bound: false, decorative: true }), new Map(), []).state,
    ).toBe('unbound');
    expect(twinNodeLive(node({}), tags, []).color).toBe(COLORS.run);
  });
  it('tag số + stateRule; alarmId tường minh thắng equipment', () => {
    const ruled = node({ tag: 'PRESS', stateRule: { op: 'gt', value: 10 } });
    expect(twinNodeLive(ruled, new Map([['PRESS', 11]]), []).state).toBe('run');
    expect(twinNodeLive(ruled, new Map([['PRESS', 10]]), []).state).toBe('stop');
    const byId = node({ alarmId: 'ALM_X' });
    const live = twinNodeLive(byId, new Map([['RUN_FB', true]]), [
      alarm({ id: 'ALM_M01', state: 'active-unack' }),
      alarm({ id: 'ALM_X', state: 'normal', equipment: 'OTHER' }),
    ]);
    expect(live.state).toBe('run');
  });
});

describe('format/label/quality', () => {
  it('format giá trị + đơn vị, label vi/en, quality hysteresis', () => {
    expect(formatTwinValue(true)).toBe('TRUE');
    expect(formatTwinValue(3.14159, 'bar')).toBe('3.14 bar');
    expect(formatTwinValue(undefined)).toBe('—');
    expect(resolveTwinLabel(node({ label: { vi: 'Động cơ', en: 'Motor' } }), 'en')).toBe('Motor');
    expect(resolveTwinLabel(node({}), 'vi')).toBe('M01');
    expect(nextTwinQuality('high', [12])).toBe('medium');
    expect(nextTwinQuality('low', [80])).toBe('medium');
    expect(nextTwinQuality('medium', [30])).toBe('medium');
  });
});

describe('evaluateTwinBehaviors mirror lõi (cùng bảng tính tay P6.6.2)', () => {
  const behaviors = [
    { id: 'spin', kind: 'rotate' as const, node: 'M01', axis: 'y' as const, speedDegPerSec: 90 },
    { id: 'valve', kind: 'valve' as const, node: 'V01', axis: 'z' as const, tag: 'OPEN_PCT', inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 },
    { id: 'tank', kind: 'tankLevel' as const, node: 'V01', tag: 'LEVEL', inputMin: 0, inputMax: 10, minScaleY: 0.1, maxScaleY: 1 },
    { id: 'blink', kind: 'alarmBlink' as const, node: 'M01', alarmId: 'ALM_M01', periodMs: 1000, dutyPercent: 50 },
  ];
  it('rotate/valve/tank/blink đúng số tính tay + tất định', () => {
    const input = {
      simTimeMs: 5000,
      tagValues: new Map<string, number>([['OPEN_PCT', 25], ['LEVEL', 5]]),
      alarmActive: new Set(['ALM_M01']),
    };
    const first = evaluateTwinBehaviors(behaviors, input);
    expect(first.transforms.get('M01')?.rotationDeg?.y).toBe(90);
    expect(first.transforms.get('V01')?.rotationDeg?.z).toBe(22.5);
    expect(first.transforms.get('V01')?.scaleY).toBeCloseTo(0.55, 12);
    // simTime 5000 mod 1000 = 0 -> pha bật.
    expect(first.transforms.get('M01')?.blinkOn).toBe(true);
    expect(evaluateTwinBehaviors(behaviors, input).results).toEqual(first.results);
    expect(normalizeTwinAngleDeg(180)).toBe(-180);
  });
  it('tag NaN/thiếu cô lập TWN-W004, behavior khác vẫn chạy; catalog search bỏ dấu', () => {
    const mixed = evaluateTwinBehaviors(behaviors, {
      simTimeMs: 1000,
      tagValues: new Map<string, number>([['OPEN_PCT', Number.NaN], ['LEVEL', 5]]),
      alarmActive: new Set(),
    });
    expect(mixed.results.find((r) => r.behaviorId === 'valve')?.problem).toContain('TWN-W004');
    expect(mixed.transforms.get('M01')?.rotationDeg?.y).toBe(90);
    expect(twinCatalogMatches('dong co', 'Động cơ M01')).toBe(true);
    expect(twinCatalogMatches('run', 'RUN_FB')).toBe(true);
    expect(twinCatalogMatches('xyz', 'RUN_FB')).toBe(false);
  });
});

describe('transform clone/instanced thuần (INFO gate P6.6.2)', () => {
  const SQRT1_2 = Math.SQRT1_2;
  const close = (actual: readonly number[], expected: readonly number[]): void => {
    expect(actual).toHaveLength(expected.length);
    actual.forEach((v, i) => {
      expect(v).toBeCloseTo(expected[i] ?? Number.NaN, 12);
    });
  };
  it('Euler XYZ độ -> quaternion tính tay (Y90, X90)', () => {
    close(twinQuaternionFromEulerDeg([0, 90, 0]), [0, SQRT1_2, 0, SQRT1_2]);
    close(twinQuaternionFromEulerDeg([90, 0, 0]), [SQRT1_2, 0, 0, SQRT1_2]);
    close(twinQuaternionFromEulerDeg([0, 0, 0]), [0, 0, 0, 1]);
  });
  it('clone local: vắng giữ nguồn + dịch x local theo index, khai thì ghi đè từng thành phần', () => {
    const source: TwinTrs = {
      position: [1, 2, 3],
      quaternion: [0, 0, 0, 1],
      scale: [0.001, 0.001, 0.001],
    };
    expect(twinCloneLocalTransform(undefined, source, 0).position).toEqual([1, 2, 3]);
    const second = twinCloneLocalTransform(undefined, source, 2);
    expect(second.position).toEqual([6, 2, 3]);
    expect(second.scale).toEqual([0.001, 0.001, 0.001]);
    const overridden = twinCloneLocalTransform(
      { position: [9, 0, 0], rotationDeg: [0, 90, 0], scale: [2, 2, 2] },
      source,
      2,
    );
    expect(overridden.position).toEqual([9, 0, 0]);
    close(overridden.quaternion, [0, SQRT1_2, 0, SQRT1_2]);
    expect(overridden.scale).toEqual([2, 2, 2]);
  });
  it('compose parent instance (dịch/xoay Y90/scale 2) với local — position node là local như clone đơn', () => {
    // Tính tay: parent pos [4,0,0], Ry90 (x->-z, z->x), scale 2.
    // Local [1,0,0] -> scale [2,0,0] -> xoay [0,0,-2] -> +parent
    // = [4,0,-2]. Local [0,1,0] -> [0,2,0] -> [4,2,0].
    const parent: TwinTrs = {
      position: [4, 0, 0],
      quaternion: twinQuaternionFromEulerDeg([0, 90, 0]),
      scale: [2, 2, 2],
    };
    const worldX = twinComposeTransform(parent, {
      position: [1, 0, 0],
      quaternion: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    close(worldX.position, [4, 0, -2]);
    close(worldX.quaternion, [0, SQRT1_2, 0, SQRT1_2]);
    expect(worldX.scale).toEqual([2, 2, 2]);
    close(
      twinComposeTransform(parent, {
        position: [0, 1, 0],
        quaternion: [0, 0, 0, 1],
        scale: [1, 1, 1],
      }).position,
      [4, 2, 0],
    );
    // Xoay compose Ry90 ∘ Rx90 = [0.5,0.5,-0.5,0.5] (kiểm ma trận
    // tay: x->-z, y->x, z->-y).
    close(
      twinComposeTransform(parent, {
        position: [0, 0, 0],
        quaternion: twinQuaternionFromEulerDeg([90, 0, 0]),
        scale: [1, 1, 1],
      }).quaternion,
      [0.5, 0.5, -0.5, 0.5],
    );
    // Ca gate: node khai position [2,0,0] trong instance transform
    // trên — world [4,0,-4] (scale 2 -> [4,0,0], Ry90 -> [0,0,-4],
    // +[4,0,0]), KHÔNG phải [2,0,0] như dùng thẳng làm world.
    const source: TwinTrs = {
      position: [1, 0, 0],
      quaternion: [0, 0, 0, 1],
      scale: [1, 1, 1],
    };
    const instanced = twinComposeTransform(
      parent,
      twinCloneLocalTransform({ position: [2, 0, 0] }, source, 1),
    );
    close(instanced.position, [4, 0, -4]);
  });
});

describe('P6.6.3 mirror behavior moi + rotate tich phan + do (cung bang tinh tay loi)', () => {
  it('translate/visibility/label/hotspot dung so tinh tay plan muc 3.1', () => {
    const behaviors = [
      { id: 'slide', kind: 'translate' as const, node: 'GATE', axis: 'x' as const, tag: 'OPEN_PCT', unit: '%', inputMin: 0, inputMax: 100, minOffsetM: -0.5, maxOffsetM: 1.5 },
      { id: 'vis', kind: 'visibility' as const, node: 'LAMP', tag: 'FAULT' },
      { id: 'lab', kind: 'label' as const, node: 'TANK', tag: 'LEVEL', unit: 'm', template: 'Muc {value}' },
      { id: 'hot', kind: 'hotspot' as const, node: 'M01', tag: 'FAULT', text: { vi: 'Qua tai', en: 'Overload' }, color: '#ff0000' },
    ];
    const out = evaluateTwinBehaviors(behaviors, {
      simTimeMs: 1000,
      tagValues: new Map<string, number | boolean>([['OPEN_PCT', 25], ['FAULT', true], ['LEVEL', 2.5]]),
      alarmActive: new Set<string>(),
    });
    // fraction 0.25 -> -0.5 + 0.25*2 = 0 m (cung loi).
    expect(out.results.find((r) => r.behaviorId === 'slide')?.value).toBe(0);
    expect(out.transforms.get('LAMP')?.visible).toBe(true);
    expect(out.results.find((r) => r.behaviorId === 'lab')?.text).toBe('Muc 2.5 m');
    expect(out.transforms.get('M01')?.hotspotText).toBe('Qua tai');
    const off = evaluateTwinBehaviors(behaviors, {
      simTimeMs: 1000,
      tagValues: new Map<string, number | boolean>([['OPEN_PCT', 150], ['FAULT', false], ['LEVEL', Number.NaN]]),
      alarmActive: new Set<string>(),
    });
    expect(off.results.find((r) => r.behaviorId === 'slide')?.value).toBe(1.5);
    expect(off.transforms.get('LAMP')?.visible).toBe(false);
    expect(off.results.find((r) => r.behaviorId === 'lab')?.problem).toContain('TWN-W004');
    expect(off.transforms.get('M01')?.hotspotText).toBeUndefined();
    expect(formatTwinLabelValue('<script>x</script>')).toBe('<script>x</script>');
  });

  it('rotate tich phan doan doi toc do/scrub/gap/doan hong/nhieu vong nhu loi', () => {
    const history = [
      { simTimeMs: 0, speedDegPerSec: 90 },
      { simTimeMs: 2000, speedDegPerSec: -45 },
    ];
    // phase 10: T=2000 -> 190 -> -170; T=4000 -> 100; scrub 1000 -> 100.
    expect(integrateTwinRotate(history, 2000, 10)).toMatchObject({ accumulatedDeg: 190, angleDeg: -170 });
    expect(integrateTwinRotate(history, 4000, 10).angleDeg).toBe(100);
    expect(integrateTwinRotate(history, 1000, 10).angleDeg).toBe(100);
    expect(integrateTwinRotate([{ simTimeMs: 1000, speedDegPerSec: 90 }], 2000, 0))
      .toMatchObject({ accumulatedDeg: 90, gapBeforeFirst: true });
    const broken = [
      { simTimeMs: 0, speedDegPerSec: 90 },
      { simTimeMs: 1000, speedDegPerSec: null },
      { simTimeMs: 2000, speedDegPerSec: 45 },
    ];
    expect(integrateTwinRotate(broken, 3000, 0).accumulatedDeg).toBe(135);
    expect(integrateTwinRotate([{ simTimeMs: 0, speedDegPerSec: 360 }], 10_000, 30))
      .toMatchObject({ accumulatedDeg: 3630, angleDeg: 30 });
    const spin = [{ id: 'spin', kind: 'rotate' as const, node: 'SHAFT', axis: 'y' as const, tag: 'SPEED', phaseDeg: 30 }];
    const noHistory = evaluateTwinBehaviors(spin, {
      simTimeMs: 5000, tagValues: new Map([['SPEED', 90]]), alarmActive: new Set<string>(),
    });
    expect(noHistory.results[0]?.value).toBe(30);
    expect(noHistory.results[0]?.note).toContain('TWN-W005');
  });

  it('observe lich su: nen doan cung toc do, scrub/restart cat nhanh tuong lai', () => {
    let history = observeTwinRotateSpeed([], 0, 90);
    history = observeTwinRotateSpeed(history, 1000, 90);
    expect(history).toEqual([{ simTimeMs: 0, speedDegPerSec: 90 }]);
    history = observeTwinRotateSpeed(history, 2000, -45);
    expect(integrateTwinRotate(history, 4000, 10).accumulatedDeg).toBe(100);
    // Scrub ve 1000 roi chay lai toc do khac: nhanh -45 tu 2000 bi cat.
    const branched = observeTwinRotateSpeed(history, 1000, 0);
    expect(branched).toEqual([
      { simTimeMs: 0, speedDegPerSec: 90 },
      { simTimeMs: 1000, speedDegPerSec: 0 },
    ]);
    // phase 10 + 90*1 + 0*3 = 100 tai T=4000 tren nhanh moi.
    expect(integrateTwinRotate(branched, 4000, 10).accumulatedDeg).toBe(100);
    // Restart ve 0 toc do moi: lich su cu bi thay han.
    expect(observeTwinRotateSpeed(history, 0, 45)).toEqual([
      { simTimeMs: 0, speedDegPerSec: 45 },
    ]);
  });

  it('do 3-4-5 + ti le mm + diem/ti le hong TWN-E009 nhu loi', () => {
    expect(measureTwinDistance([0, 0, 0], [3, 4, 0], 1)).toEqual({
      distanceUnits: 5, distanceMeters: 5,
    });
    expect(measureTwinDistance([0, 0, 0], [3000, 4000, 0], 0.001).distanceMeters).toBe(5);
    expect(measureTwinDistance([Number.NaN, 0, 0], [0, 0, 0], 1).problem).toContain('TWN-E009');
    expect(measureTwinDistance([0, 0, 0], [1, 0, 0], 0).problem).toContain('TWN-E009');
    expect(measureTwinDistance([0, 0, 0], [1, 0, 0], -1).problem).toContain('TWN-E009');
    expect(parseTwinMeasurePoint('3, 4, 0').point).toEqual([3, 4, 0]);
    expect(parseTwinMeasurePoint('a b c').problem).toContain('TWN-E009');
  });
});

describe('P6.6.4 mirror rotate enableTag/scale (cùng tính tay lõi)', () => {
  it('CR01 540 bật 0-2 tắt 2-5 bật 5-6 -> 1620/-180; AF01 80%×3,6 2s -> 576/-144', () => {
    const cr = [{
      id: 'cr01_rotor', kind: 'rotate' as const, node: 'CR01_ROTOR', axis: 'z' as const,
      speedDegPerSec: 540, enableTag: 'CR01_RUN_FB',
    }];
    const history = new Map([['cr01_rotor', [
      { simTimeMs: 0, speedDegPerSec: 540 },
      { simTimeMs: 2000, speedDegPerSec: 0 },
      { simTimeMs: 5000, speedDegPerSec: 540 },
    ]]]);
    const out = evaluateTwinBehaviors(cr, {
      simTimeMs: 6000,
      tagValues: new Map([['CR01_RUN_FB', true]]),
      alarmActive: new Set<string>(),
      rotateHistory: history,
    });
    expect(out.results[0]?.accumulatedDeg).toBe(1620);
    expect(out.results[0]?.value).toBe(-180);

    const afBehavior = {
      id: 'af01_roller', kind: 'rotate' as const, node: 'AF01_ROLLER', axis: 'z' as const,
      tag: 'AF01_SPEED_FB', unit: '%', scaleDegPerSecPerUnit: 3.6,
    };
    const af = [afBehavior];
    expect(twinRotateEffectiveSpeed(afBehavior, new Map([['AF01_SPEED_FB', 80]])))
      .toEqual({ speedDegPerSec: 288 });
    const afOut = evaluateTwinBehaviors(af, {
      simTimeMs: 2000,
      tagValues: new Map([['AF01_SPEED_FB', 80]]),
      alarmActive: new Set<string>(),
      rotateHistory: new Map([['af01_roller', [{ simTimeMs: 0, speedDegPerSec: 288 }]]]),
    });
    expect(afOut.results[0]?.accumulatedDeg).toBe(576);
    expect(afOut.results[0]?.value).toBe(-144);
  });

  it('enableTag hỏng cô lập; hằng+enable thiếu lịch sử phase + W005; observe cắt mẫu enable', () => {
    const gated = [{
      id: 'g', kind: 'rotate' as const, node: 'N', axis: 'z' as const,
      speedDegPerSec: 540, enableTag: 'CR01_RUN_FB', phaseDeg: 30,
    }];
    const broken = evaluateTwinBehaviors(gated, {
      simTimeMs: 1000, tagValues: new Map(), alarmActive: new Set<string>(),
    });
    expect(broken.results[0]?.problem).toContain('TWN-W004');
    expect(broken.transforms.size).toBe(0);
    const noHistory = evaluateTwinBehaviors(gated, {
      simTimeMs: 5000,
      tagValues: new Map([['CR01_RUN_FB', true]]),
      alarmActive: new Set<string>(),
    });
    expect(noHistory.results[0]?.value).toBe(30);
    expect(noHistory.results[0]?.note).toContain('TWN-W005');
    // Quan sát: bật 540 tại 0, tắt (hiệu dụng 0) tại 2000 -> mẫu cắt đúng.
    let hist = observeTwinRotateSpeed([], 0, 540);
    hist = observeTwinRotateSpeed(hist, 2000, 0);
    expect(hist).toEqual([
      { simTimeMs: 0, speedDegPerSec: 540 },
      { simTimeMs: 2000, speedDegPerSec: 0 },
    ]);
  });
});

describe('twinEngTagValues — raw TagDB → eng cho twin (hotfix AF01 2026-12-27)', () => {
  it('AF01 raw 9527 → 34,46%; 27648 → 100%; CT01 raw → A; Bool/không scaling giữ nguyên', () => {
    // Tính tay: 9527/27648×100 = 34,458…% (ảnh lỗi hiện "9527%");
    // CT01 13824/27648×200 = 100 A. Rotate AF01: 34,458×3,6 ≈ 124°/s
    // trong trần 3600, không cô lập TWN-W004 như raw×3,6 = 34297°/s.
    const defs = [
      {
        name: 'AF01_SPEED_FB',
        scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100, unit: '%' },
      },
      {
        name: 'CT01',
        scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: 'A' },
      },
      { name: 'AF01_RUN_FB' },
      { name: 'SPEED_RPM' },
      { name: 'UNBOUND_TAG' },
    ];
    const out = twinEngTagValues(
      defs,
      [9527, 13824, true, 1450, 999],
      new Set(['AF01_SPEED_FB', 'CT01', 'AF01_RUN_FB', 'SPEED_RPM']),
    );
    expect(out.get('AF01_SPEED_FB')).toBeCloseTo((9527 / 27648) * 100, 9);
    expect(out.get('CT01')).toBe(100);
    expect(out.get('AF01_RUN_FB')).toBe(true);
    expect(out.get('SPEED_RPM')).toBe(1450);
    expect(out.has('UNBOUND_TAG')).toBe(false);
    const full = twinEngTagValues(defs, [27648, 0, false, 0, 0], new Set(['AF01_SPEED_FB']));
    expect(full.get('AF01_SPEED_FB')).toBe(100);
    // Label + rotate trên giá trị eng: không problem, text trong 0..100%.
    const evaluated = evaluateTwinBehaviors(
      [
        {
          id: 'lab', kind: 'label' as const, node: 'AF01_MOTOR',
          tag: 'AF01_SPEED_FB', unit: '%', template: 'AF01 {value}',
        },
        {
          id: 'rot', kind: 'rotate' as const, node: 'AF01_ROLLER', axis: 'z' as const,
          tag: 'AF01_SPEED_FB', unit: '%', scaleDegPerSecPerUnit: 3.6,
        },
      ],
      { simTimeMs: 1000, tagValues: out, alarmActive: new Set<string>() },
    );
    expect(evaluated.results.every((r) => r.problem === undefined)).toBe(true);
    expect(evaluated.results[0]?.text).toBe('AF01 34.458 %');
  });
});
