// Test run-store (P6.2.3): snapshot/delta/series sống/forced/reset.
import { beforeEach, describe, expect, it } from 'vitest';
import { useRunStore } from './run-store.js';

const SNAPSHOT = {
  defs: [
    {
      name: 'ESTOP_OK', type: 'Bool', area: 'I', address: '%I0.7',
      controller: 'PLC1', owner: 'free', writable: true, kind: 'DI',
    },
    {
      name: 'CT01', type: 'Int', area: 'I', address: '%IW10',
      controller: 'PLC1', owner: 'plant', writable: false, kind: 'AI',
      equipment: 'CT01', role: 'raw',
      scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: 'A' },
    },
  ],
  values: [false, 0],
  qualities: ['good', 'good'],
  forced: [],
  simTimeMs: 0,
};

beforeEach(() => {
  useRunStore.setState({
    defs: [], values: [], qualities: [], forced: [], simTimeMs: 0,
    changed: new Set(), changedAtMs: 0, series: new Map(), droppedLive: 0,
    snapshotReady: false,
  });
});

describe('run-store', () => {
  it('snapshot nạp defs/values/quality + điểm series đầu', () => {
    useRunStore.getState().applySnapshot(SNAPSHOT);
    const s = useRunStore.getState();
    expect(s.snapshotReady).toBe(true);
    expect(s.values).toEqual([false, 0]);
    expect(s.series.get('ESTOP_OK')).toEqual([{ t: 0, v: 0 }]);
    expect(s.defs[1]?.scaling?.unit).toBe('A');
  });

  it('delta đổi giá trị + changed + series bool 0/1', () => {
    useRunStore.getState().applySnapshot(SNAPSHOT);
    useRunStore.getState().applyDelta({
      simTimeMs: 1000,
      changes: [[0, true], [1, 13824]],
    });
    const s = useRunStore.getState();
    expect(s.values).toEqual([true, 13824]);
    expect([...s.changed].sort()).toEqual([0, 1]);
    expect(s.series.get('ESTOP_OK')).toEqual([{ t: 0, v: 0 }, { t: 1000, v: 1 }]);
    expect(s.series.get('CT01')).toEqual([{ t: 0, v: 0 }, { t: 1000, v: 13824 }]);
  });

  it('delta trước snapshot bị bỏ; snapshot lùi thời gian xóa buffer', () => {
    useRunStore.getState().applyDelta({ simTimeMs: 100, changes: [[0, true]] });
    expect(useRunStore.getState().values).toEqual([]);
    useRunStore.getState().applySnapshot(SNAPSHOT);
    useRunStore.getState().applyDelta({ simTimeMs: 5000, changes: [[0, true]] });
    useRunStore.getState().applySnapshot({ ...SNAPSHOT, simTimeMs: 0 });
    const s = useRunStore.getState();
    expect(s.series.get('ESTOP_OK')).toEqual([{ t: 0, v: 0 }]);
    expect(s.simTimeMs).toBe(0);
  });

  it('delta rỗng vẫn tiến simTime (behavior quay không đứng yên)', () => {
    useRunStore.getState().applySnapshot(SNAPSHOT);
    useRunStore.getState().applyDelta({ simTimeMs: 2500, changes: [] });
    const s = useRunStore.getState();
    expect(s.simTimeMs).toBe(2500);
    expect(s.values).toEqual([false, 0]);
    expect(s.changed.size).toBe(0);
  });

  it('markForced thêm/bỏ badge', () => {
    useRunStore.getState().applySnapshot(SNAPSHOT);
    useRunStore.getState().markForced('%I0.7', true);
    expect(useRunStore.getState().forced).toEqual([{ ref: '%I0.7', value: true }]);
    useRunStore.getState().markForced('%I0.7', undefined);
    expect(useRunStore.getState().forced).toEqual([]);
  });
});
