// Test hình học thuần designer (T-OQ-018 Phase 1). Số kỳ vọng tính tay.
import { describe, expect, it } from 'vitest';
import {
  boundingBox,
  isEditableTarget,
  mergeSelection,
  nudgeDelta,
  rectFromPoints,
  rectsIntersect,
  toggleSelection,
  toLogical,
  topLevelAncestorId,
  widgetsInRect,
} from './hmi-designer-geometry.js';

describe('rectFromPoints / rectsIntersect / boundingBox', () => {
  it('kéo ngược hướng vẫn ra khung chuẩn', () => {
    // Từ (100,80) về (40,30): x=40,y=30,w=60,h=50.
    expect(rectFromPoints({ x: 100, y: 80 }, { x: 40, y: 30 })).toEqual({ x: 40, y: 30, w: 60, h: 50 });
    expect(rectFromPoints({ x: 40, y: 30 }, { x: 100, y: 80 })).toEqual({ x: 40, y: 30, w: 60, h: 50 });
  });

  it('giao nhau: chồng một phần và chạm biên là giao, tách hẳn thì không', () => {
    const a = { x: 0, y: 0, w: 100, h: 50 };
    expect(rectsIntersect(a, { x: 90, y: 40, w: 100, h: 50 })).toBe(true);
    expect(rectsIntersect(a, { x: 100, y: 0, w: 10, h: 10 })).toBe(true); // chạm biên x=100
    expect(rectsIntersect(a, { x: 101, y: 0, w: 10, h: 10 })).toBe(false);
    expect(rectsIntersect(a, { x: 0, y: 51, w: 10, h: 10 })).toBe(false);
  });

  it('bbox bao cả hai widget; rỗng → null', () => {
    // A(60,330,140,56) tới (200,386); B(220,330,140,56) tới (360,386)
    // → bbox x=60,y=330,w=300,h=56.
    expect(
      boundingBox([
        { x: 60, y: 330, w: 140, h: 56 },
        { x: 220, y: 330, w: 140, h: 56 },
      ]),
    ).toEqual({ x: 60, y: 330, w: 300, h: 56 });
    expect(boundingBox([])).toBeNull();
  });
});

describe('chọn nhiều', () => {
  it('toggle bật/tắt giữ thứ tự', () => {
    expect(toggleSelection(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
    expect(toggleSelection(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });

  it('merge bỏ trùng, giữ thứ tự cũ', () => {
    expect(mergeSelection(['a', 'b'], ['b', 'c', 'a', 'd'])).toEqual(['a', 'b', 'c', 'd']);
  });

  it('rubber-band chọn widget giao khung, không đòi chứa trọn', () => {
    const widgets = [
      { id: 'btn-start', x: 60, y: 330, w: 140, h: 56 },
      { id: 'btn-stop', x: 220, y: 330, w: 140, h: 56 },
      { id: 'btn-reset', x: 380, y: 330, w: 140, h: 56 },
      { id: 'title', x: 40, y: 24, w: 600, h: 32 },
    ];
    // Khung (50,320)-(370,400) giao start+stop, reset bắt đầu 380 > 370.
    expect(widgetsInRect(widgets, { x: 50, y: 320, w: 320, h: 80 })).toEqual(['btn-start', 'btn-stop']);
    // Khung nhỏ cắt một phần start vẫn chọn start.
    expect(widgetsInRect(widgets, { x: 190, y: 380, w: 20, h: 20 })).toEqual(['btn-start']);
  });

  it('con trong group quy về tổ tiên cấp cao nhất', () => {
    const widgets = [
      { id: 'panel', type: 'rect' },
      {
        id: 'grp',
        type: 'group',
        children: [
          { id: 'lamp', type: 'lamp' },
          { id: 'inner', type: 'group', children: [{ id: 'btn', type: 'button' }] },
        ],
      },
    ];
    expect(topLevelAncestorId(widgets, 'btn')).toBe('grp');
    expect(topLevelAncestorId(widgets, 'lamp')).toBe('grp');
    expect(topLevelAncestorId(widgets, 'panel')).toBe('panel');
    expect(topLevelAncestorId(widgets, 'không-có')).toBe('không-có');
  });
});

describe('toLogical / nudge / editable', () => {
  it('client → logic theo tỉ lệ canvas', () => {
    // Canvas hiển thị 640×360 tại (100,50), màn hình logic 1280×720 (×2).
    // Điểm client (260,215) → ((260-100)/640)*1280=320, ((215-50)/360)*720=330.
    expect(toLogical(260, 215, { left: 100, top: 50, width: 640, height: 360 }, { w: 1280, h: 720 }))
      .toEqual({ x: 320, y: 330 });
  });

  it('nudge 1 px, Shift 10 px, phím khác null', () => {
    expect(nudgeDelta('ArrowRight', false)).toEqual({ x: 1, y: 0 });
    expect(nudgeDelta('ArrowDown', true)).toEqual({ x: 0, y: 10 });
    expect(nudgeDelta('ArrowLeft', true)).toEqual({ x: -10, y: 0 });
    expect(nudgeDelta('a', false)).toBeNull();
  });

  it('ô nhập liệu thì không cướp phím', () => {
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'textarea' })).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV' })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
