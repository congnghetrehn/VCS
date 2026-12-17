// Test hình học thuần designer (T-OQ-018 Phase 1+2). Số kỳ vọng tính tay.
import { describe, expect, it } from 'vitest';
import {
  FIT_VIEWPORT,
  ancestorIds,
  boundingBox,
  childOnPath,
  clampViewportScale,
  isEditableTarget,
  mergeSelection,
  nudgeDelta,
  panViewport,
  rectFromPoints,
  rectsIntersect,
  resizeHandlePoint,
  resizeRect,
  scaleRectWithin,
  snapMoveDelta,
  toggleSelection,
  toLogical,
  topLevelAncestorId,
  widgetsInRect,
  zoomViewportAt,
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

describe('Phase 2 — snap bbox / resizeRect / scaleRectWithin', () => {
  it('snapMoveDelta snap vị trí bbox, giữ khoảng cách tương đối trong cụm', () => {
    // Bbox (60,330); kéo thô (+13,-7) → đích (73,323) snap lưới 10 →
    // (70,320) nên delta thật (+10,-10).
    expect(snapMoveDelta({ x: 60, y: 330, w: 300, h: 56 }, 13, -7, 10, true)).toEqual({ x: 10, y: -10 });
    // Alt tắt snap (enabled=false) hoặc lưới 0 → giữ nguyên delta thô.
    expect(snapMoveDelta({ x: 60, y: 330, w: 300, h: 56 }, 13, -7, 10, false)).toEqual({ x: 13, y: -7 });
    expect(snapMoveDelta({ x: 60, y: 330, w: 300, h: 56 }, 13, -7, 0, true)).toEqual({ x: 13, y: -7 });
  });

  it('resizeRect 8 tay nắm: cạnh đối diện đứng yên', () => {
    // Khung gốc (100,50,80,40): trái 100, phải 180, trên 50, dưới 90.
    const r = { x: 100, y: 50, w: 80, h: 40 };
    expect(resizeRect(r, 'nw', -10, -5)).toEqual({ x: 90, y: 45, w: 90, h: 45 });
    expect(resizeRect(r, 'n', 0, -10)).toEqual({ x: 100, y: 40, w: 80, h: 50 });
    expect(resizeRect(r, 'ne', 10, -5)).toEqual({ x: 100, y: 45, w: 90, h: 45 });
    expect(resizeRect(r, 'e', 10, 0)).toEqual({ x: 100, y: 50, w: 90, h: 40 });
    expect(resizeRect(r, 'se', 10, 5)).toEqual({ x: 100, y: 50, w: 90, h: 45 });
    expect(resizeRect(r, 's', 0, 5)).toEqual({ x: 100, y: 50, w: 80, h: 45 });
    expect(resizeRect(r, 'sw', -10, 5)).toEqual({ x: 90, y: 50, w: 90, h: 45 });
    expect(resizeRect(r, 'w', -10, 0)).toEqual({ x: 90, y: 50, w: 90, h: 40 });
  });

  it('resizeRect không nhỏ hơn min 4×4, không lật khung', () => {
    const r = { x: 100, y: 50, w: 80, h: 40 };
    // Kéo se quá tay về trái/trên: chặn ở 4×4 neo góc nw.
    expect(resizeRect(r, 'se', -100, -100)).toEqual({ x: 100, y: 50, w: 4, h: 4 });
    // Kéo nw qua cạnh phải/dưới: chặn ở 4×4 neo góc se (180,90).
    expect(resizeRect(r, 'nw', 100, 100)).toEqual({ x: 176, y: 86, w: 4, h: 4 });
  });

  it('resizeRect snap cạnh đang kéo theo lưới', () => {
    const r = { x: 100, y: 50, w: 80, h: 40 };
    // se (+13,+7): phải 193→190 (w=90), dưới 97→100 (h=50).
    expect(resizeRect(r, 'se', 13, 7, { snapSize: 10 })).toEqual({ x: 100, y: 50, w: 90, h: 50 });
    // w (-13): trái 87→90 (w=90).
    expect(resizeRect(r, 'w', -13, 0, { snapSize: 10 })).toEqual({ x: 90, y: 50, w: 90, h: 40 });
  });

  it('resizeRect Shift giữ tỉ lệ, neo cạnh/góc đối diện', () => {
    const r = { x: 100, y: 50, w: 80, h: 40 }; // tỉ lệ 2:1
    // se kéo ngang +20 (trục chính x): 100×50, neo góc nw.
    expect(resizeRect(r, 'se', 20, 0, { keepAspect: true })).toEqual({ x: 100, y: 50, w: 100, h: 50 });
    // nw kéo +20 (thu hẹp): hệ số 60/80=0,75 → 60×30, neo góc se (180,90).
    expect(resizeRect(r, 'nw', 20, 0, { keepAspect: true })).toEqual({ x: 120, y: 60, w: 60, h: 30 });
    // e kéo +20: 100×50, neo cạnh trái, giãn đối xứng quanh tâm y=70 → y=45.
    expect(resizeRect(r, 'e', 20, 0, { keepAspect: true })).toEqual({ x: 100, y: 45, w: 100, h: 50 });
  });

  it('scaleRectWithin ánh xạ widget con theo tỉ lệ bbox', () => {
    // Bbox hai nút (60,330,300,56) phóng ×2 cả hai trục → (60,330,600,112).
    const from = { x: 60, y: 330, w: 300, h: 56 };
    const to = { x: 60, y: 330, w: 600, h: 112 };
    expect(scaleRectWithin({ x: 60, y: 330, w: 140, h: 56 }, from, to)).toEqual({ x: 60, y: 330, w: 280, h: 112 });
    // Nút thứ hai x=220: 60 + (220-60)×2 = 380.
    expect(scaleRectWithin({ x: 220, y: 330, w: 140, h: 56 }, from, to)).toEqual({ x: 380, y: 330, w: 280, h: 112 });
  });

  it('resizeHandlePoint: góc/cạnh/giữa', () => {
    const r = { x: 100, y: 50, w: 80, h: 40 };
    expect(resizeHandlePoint(r, 'nw')).toEqual({ x: 100, y: 50 });
    expect(resizeHandlePoint(r, 'n')).toEqual({ x: 140, y: 50 });
    expect(resizeHandlePoint(r, 'se')).toEqual({ x: 180, y: 90 });
    expect(resizeHandlePoint(r, 'w')).toEqual({ x: 100, y: 70 });
  });
});

describe('childOnPath / ancestorIds (Phase 3 vào-trong-group)', () => {
  // Cây: g1[r1, g2[r3]], top. Tính tay theo cấu trúc.
  const tree = [
    { id: 'g1', type: 'group', children: [
      { id: 'r1', type: 'rect' },
      { id: 'g2', type: 'group', children: [{ id: 'r3', type: 'rect' }] },
    ] },
    { id: 'top', type: 'rect' },
  ];

  it('cấp ngoài: trúng cháu sâu → quy về group cấp cao nhất', () => {
    expect(childOnPath(tree, null, 'r3')).toBe('g1');
    expect(childOnPath(tree, null, 'top')).toBe('top');
    expect(childOnPath(tree, null, 'khong-co')).toBeNull();
  });

  it('trong g1: trúng r3 → chọn g2 (con trực tiếp); trúng top → null (ra ngoài)', () => {
    expect(childOnPath(tree, 'g1', 'r3')).toBe('g2');
    expect(childOnPath(tree, 'g1', 'r1')).toBe('r1');
    expect(childOnPath(tree, 'g1', 'top')).toBeNull();
    expect(childOnPath(tree, 'g1', 'g1')).toBeNull();
    expect(childOnPath(tree, 'g2', 'r3')).toBe('r3');
  });

  it('ancestorIds: chuỗi tổ tiên cấp cao nhất trước', () => {
    expect(ancestorIds(tree, 'r3')).toEqual(['g1', 'g2']);
    expect(ancestorIds(tree, 'top')).toEqual([]);
    expect(ancestorIds(tree, 'khong-co')).toEqual([]);
  });
});

describe('Phase 4 — viewport pan/zoom (plan §3.4, Q3 A)', () => {
  // Canvas vùng nhìn 640×360 tại (100,50), màn hình logic 1280×720:
  // ở vừa khung, 1 px client = 2 px logic.
  const rect = { left: 100, top: 50, width: 640, height: 360 };
  const size = { w: 1280, h: 720 };

  it('toLogical qua viewport: zoom ×2 + pan dịch đúng', () => {
    // Viewport scale=2, tx=-320, ty=-180 (zoom quanh tâm canvas 320,180).
    // Điểm logic (640,360) (tâm màn hình) hiển thị tại client:
    // x = 100 + (-320) + 2*(640/1280)*640 = 420; y = 50 + (-180) + 2*(360/720)*360 = 230.
    const vp = { scale: 2, tx: -320, ty: -180 };
    expect(toLogical(420, 230, rect, size, vp)).toEqual({ x: 640, y: 360 });
    // Góc trái-trên logic (0,0) hiển thị tại (100-320, 50-180) = (-220,-130).
    expect(toLogical(-220, -130, rect, size, vp)).toEqual({ x: 0, y: 0 });
    // Kéo chuột +40 px client ở scale 2 = +40 logic (40/2 px fit ×2 logic/px):
    // từ tâm (420,230) tới (460,230) → logic x 640 → 680.
    expect(toLogical(460, 230, rect, size, vp)).toEqual({ x: 680, y: 360 });
  });

  it('toLogical mặc định FIT_VIEWPORT khớp công thức cũ', () => {
    expect(FIT_VIEWPORT).toEqual({ scale: 1, tx: 0, ty: 0 });
    expect(toLogical(260, 215, rect, size, FIT_VIEWPORT)).toEqual({ x: 320, y: 330 });
  });

  it('zoomViewportAt: điểm neo đứng yên, tx/ty tính tay', () => {
    // Vừa khung, zoom ×2 quanh offset (320,180): tx = 320-2*320 = -320,
    // ty = 180-2*180 = -180.
    expect(zoomViewportAt(FIT_VIEWPORT, { x: 320, y: 180 }, 2)).toEqual({ scale: 2, tx: -320, ty: -180 });
    // Zoom tiếp ×2 quanh góc (0,0): scale 4, tx = 0-2*(0+320) = -640.
    expect(zoomViewportAt({ scale: 2, tx: -320, ty: -180 }, { x: 0, y: 0 }, 2))
      .toEqual({ scale: 4, tx: -640, ty: -360 });
    // Thu nhỏ ×0,5 quanh tâm từ viewport ×2 về đúng vừa khung.
    expect(zoomViewportAt({ scale: 2, tx: -320, ty: -180 }, { x: 320, y: 180 }, 0.5))
      .toEqual({ scale: 1, tx: 0, ty: 0 });
  });

  it('zoom clamp 0,25–4, tx/ty theo hệ số hiệu dụng sau clamp', () => {
    expect(clampViewportScale(10)).toBe(4);
    expect(clampViewportScale(0.1)).toBe(0.25);
    // Đã ở scale 4, zoom thêm ×2 quanh (320,180): scale giữ 4, không dịch.
    expect(zoomViewportAt({ scale: 4, tx: -960, ty: -540 }, { x: 320, y: 180 }, 2))
      .toEqual({ scale: 4, tx: -960, ty: -540 });
    // Scale 2 zoom ×4 quanh (320,180) → clamp 4, hệ số hiệu dụng 2:
    // tx = 320-2*(320+320) = -960, ty = 180-2*(180+180) = -540.
    expect(zoomViewportAt({ scale: 2, tx: -320, ty: -180 }, { x: 320, y: 180 }, 4))
      .toEqual({ scale: 4, tx: -960, ty: -540 });
    // Thu quá nhỏ: scale 0,5 ×0,1 → clamp 0,25, hệ số hiệu dụng 0,5:
    // tx = 320-0,5*(320-160) = 240 (viewport gốc tx=160, ty=90).
    expect(zoomViewportAt({ scale: 0.5, tx: 160, ty: 90 }, { x: 320, y: 180 }, 0.1))
      .toEqual({ scale: 0.25, tx: 240, ty: 135 });
  });

  it('panViewport dịch tx/ty, giữ scale; toLogical sau pan khớp', () => {
    const vp = panViewport({ scale: 2, tx: -320, ty: -180 }, 40, -20);
    expect(vp).toEqual({ scale: 2, tx: -280, ty: -200 });
    // Tâm logic (640,360) sau pan hiển thị tại (420+40, 230-20) = (460,210).
    expect(toLogical(460, 210, rect, size, vp)).toEqual({ x: 640, y: 360 });
  });
});
