// Test twin-core web (P6.6.1): cùng bảng tính tay trạng thái với
// packages/twin/src/state.ts — hai phía không được trôi ngữ nghĩa.
import { describe, expect, it } from 'vitest';
import type { TwinResolvedNodeDto } from '@vcs/schemas';
import type { AlarmViewItem } from '../api/alarms.js';
import {
  evaluateTwinBehaviors,
  formatTwinValue,
  nextTwinQuality,
  normalizeTwinAngleDeg,
  resolveTwinLabel,
  twinCatalogMatches,
  twinCloneLocalTransform,
  twinComposeTransform,
  twinNodeLive,
  twinQuaternionFromEulerDeg,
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
