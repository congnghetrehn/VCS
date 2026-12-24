// Test selection dùng chung twin/Watch/faceplate (P6.6.3 Q1): một
// store, nguồn chọn rõ, không đổi thật thì giữ object (chống vòng
// effect), clear về rỗng. Store không gọi API/ghi tag.
import { describe, expect, it } from 'vitest';
import { useSharedSelectionStore } from './selection-store.js';

describe('shared selection store', () => {
  it('twin chon node -> watch/faceplate doc thiet bi/tag; watch chon tag -> twin doc', () => {
    const store = useSharedSelectionStore;
    store.getState().clearSelection();
    store.getState().setSelection(
      { twinNodeId: 'M01', equipmentId: 'M01', tagName: 'RUN_FB' },
      'twin',
    );
    expect(store.getState()).toMatchObject({
      twinNodeId: 'M01', equipmentId: 'M01', tagName: 'RUN_FB', source: 'twin',
    });
    store.getState().setSelection({ tagName: 'OPEN_PCT', equipmentId: 'XV01' }, 'watch');
    expect(store.getState()).toMatchObject({
      tagName: 'OPEN_PCT', equipmentId: 'XV01', source: 'watch',
    });
    store.getState().setSelection({ equipmentId: 'M02' }, 'faceplate');
    expect(store.getState().equipmentId).toBe('M02');
    expect(store.getState().source).toBe('faceplate');
  });
  it('set cung gia tri + cung nguon giu nguyen state; clear ve rong', () => {
    const store = useSharedSelectionStore;
    store.getState().clearSelection();
    store.getState().setSelection({ equipmentId: 'M01' }, 'twin');
    const before = store.getState();
    store.getState().setSelection({ equipmentId: 'M01' }, 'twin');
    expect(store.getState()).toBe(before);
    store.getState().clearSelection();
    expect(store.getState()).toMatchObject({
      equipmentId: null, tagName: null, twinNodeId: null, source: null,
    });
  });
});
