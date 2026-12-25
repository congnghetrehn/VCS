// Test designer HMI thuần (M4 §11.7, P4.8).
import { describe, expect, it } from 'vitest';
import {
  DESIGNER_UNDO_LIMIT,
  applyEdit,
  canRedo,
  canUndo,
  computeProblems,
  createDesigner,
  newWidgetId,
  redo,
  selectWidgets,
  snapValue,
  undo,
} from './designer.js';
import { STANDARD_SYMBOL_MAP } from './symbols.js';
import type { HmiScreen, HmiWidget } from './schemas.js';

function rect(id: string, x = 0, y = 0, w = 100, h = 50): HmiWidget {
  return { id, type: 'rect', x, y, w, h, fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 };
}

function screen(widgets: HmiWidget[]): HmiScreen {
  return { schemaVersion: 1, id: 'main', title: 'Chính', size: { w: 1280, h: 720 }, widgets };
}

const CTX = {
  tags: { START_PB: { type: 'bool' as const, area: 'I' as const }, RUN_CMD: { type: 'bool' as const, area: 'Q' as const, writable: false } },
  equipment: {},
  symbols: STANDARD_SYMBOL_MAP,
};

describe('applyEdit + undo/redo', () => {
  it('add → undo → redo; không có gì để undo/redo thì giữ nguyên', () => {
    let s = createDesigner(screen([]));
    expect(canUndo(s)).toBe(false);
    expect(canRedo(s)).toBe(false);
    s = applyEdit(s, { kind: 'add', widget: rect('r1') });
    expect(s.screen.widgets).toHaveLength(1);
    expect(canUndo(s)).toBe(true);
    const undone = undo(s);
    expect(undone.screen.widgets).toHaveLength(0);
    expect(canRedo(undone)).toBe(true);
    expect(redo(undone).screen.widgets).toHaveLength(1);
    expect(undo(undone)).toBe(undone);
  });

  it('edit mới xóa future (redo sau edit mới không được)', () => {
    let s = createDesigner(screen([]));
    s = applyEdit(s, { kind: 'add', widget: rect('r1') });
    s = undo(s);
    s = applyEdit(s, { kind: 'add', widget: rect('r2') });
    expect(canRedo(s)).toBe(false);
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['r2']);
  });

  it('past tối đa 200 (bỏ cũ nhất)', () => {
    let s = createDesigner(screen([]));
    for (let i = 0; i < DESIGNER_UNDO_LIMIT + 5; i += 1) {
      s = applyEdit(s, { kind: 'setTitle', title: `T${String(i)}` });
    }
    expect(s.past.length).toBe(DESIGNER_UNDO_LIMIT);
    expect(s.screen.title).toBe(`T${String(DESIGNER_UNDO_LIMIT + 4)}`);
  });

  it('edit không đổi gì → không đẩy history', () => {
    const s0 = createDesigner(screen([rect('r1')]));
    const s1 = applyEdit(s0, { kind: 'move', ids: ['r1'], dx: 0, dy: 0 });
    expect(s1).toBe(s0);
    expect(s1.past).toHaveLength(0);
  });

  it('edit vi phạm schema (w âm) → giữ nguyên state', () => {
    const s0 = createDesigner(screen([rect('r1')]));
    const s1 = applyEdit(s0, { kind: 'resize', id: 'r1', w: -5, h: 10 });
    expect(s1).toBe(s0);
  });
});

describe('thao tác widget', () => {
  it('move: di chuyển theo dx/dy; widget locked không di chuyển', () => {
    let s = createDesigner(screen([rect('r1', 10, 10), { ...rect('r2', 0, 0), locked: true }]));
    s = applyEdit(s, { kind: 'move', ids: ['r1', 'r2'], dx: 5, dy: -3 });
    const r1 = s.screen.widgets.find((w) => w.id === 'r1');
    const r2 = s.screen.widgets.find((w) => w.id === 'r2');
    expect([r1?.x, r1?.y]).toEqual([15, 7]);
    expect([r2?.x, r2?.y]).toEqual([0, 0]);
  });

  it('delete + duplicate (id mới + lệch 20px)', () => {
    let s = createDesigner(screen([rect('r1', 10, 10), rect('r2')]));
    s = applyEdit(s, { kind: 'delete', ids: ['r2'] });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['r1']);
    s = applyEdit(s, { kind: 'duplicate', ids: ['r1'] });
    const ids = s.screen.widgets.map((w) => w.id);
    expect(ids).toEqual(['r1', 'r1_copy']);
    const copy = s.screen.widgets.find((w) => w.id === 'r1_copy');
    expect([copy?.x, copy?.y]).toEqual([30, 30]);
  });

  it('group ≥2 widget → group (con tọa độ tương đối); ungroup trả lại tuyệt đối', () => {
    let s = createDesigner(screen([rect('r1', 10, 20), rect('r2', 50, 60, 80, 40)]));
    s = applyEdit(s, { kind: 'group', ids: ['r1', 'r2'] });
    expect(s.screen.widgets).toHaveLength(1);
    const g = s.screen.widgets[0];
    expect(g?.type).toBe('group');
    if (g?.type === 'group') {
      expect([g.x, g.y, g.w, g.h]).toEqual([10, 20, 120, 80]);
      expect(g.children.map((c) => [c.id, c.x, c.y])).toEqual([['r1', 0, 0], ['r2', 40, 40]]);
    }
    const gid = s.screen.widgets[0]?.id ?? '';
    s = applyEdit(s, { kind: 'ungroup', id: gid });
    expect(s.screen.widgets.map((w) => [w.id, w.x, w.y])).toEqual([['r1', 10, 20], ['r2', 50, 60]]);
  });

  it('group <2 widget → không đổi', () => {
    const s0 = createDesigner(screen([rect('r1')]));
    expect(applyEdit(s0, { kind: 'group', ids: ['r1'] })).toBe(s0);
  });

  it('toFront/toBack đổi thứ tự z; lock đặt cờ', () => {
    let s = createDesigner(screen([rect('r1'), rect('r2'), rect('r3')]));
    s = applyEdit(s, { kind: 'toFront', ids: ['r1'] });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['r2', 'r3', 'r1']);
    s = applyEdit(s, { kind: 'toBack', ids: ['r1'] });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['r1', 'r2', 'r3']);
    s = applyEdit(s, { kind: 'lock', ids: ['r2'], locked: true });
    expect(s.screen.widgets.find((w) => w.id === 'r2')?.locked).toBe(true);
  });

  it('setProp đổi thuộc tính; setTitle/setSize đổi màn hình', () => {
    let s = createDesigner(screen([rect('r1')]));
    s = applyEdit(s, { kind: 'setProp', id: 'r1', patch: { fill: 'token:run', opacity: 0.5 } });
    const r1 = s.screen.widgets[0];
    expect(r1?.type === 'rect' ? r1.fill : undefined).toBe('token:run');
    expect(r1?.opacity).toBe(0.5);
    s = applyEdit(s, { kind: 'setTitle', title: 'Mới' });
    s = applyEdit(s, { kind: 'setSize', w: 800, h: 600 });
    expect(s.screen.title).toBe('Mới');
    expect(s.screen.size).toEqual({ w: 800, h: 600 });
  });

  it('paste: id mới khi trùng, lệch 20px', () => {
    let s = createDesigner(screen([rect('r1', 10, 10)]));
    s = applyEdit(s, { kind: 'paste', widgets: [rect('r1', 0, 0), rect('r9', 5, 5)] });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['r1', 'r1_2', 'r9']);
    expect(s.screen.widgets[1]?.x).toBe(20);
  });

  it('replace: nạp màn hình khác (import), có history', () => {
    let s = createDesigner(screen([rect('r1')]));
    const other = screen([rect('x1')]);
    s = applyEdit(s, { kind: 'replace', screen: other });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['x1']);
    expect(canUndo(s)).toBe(true);
  });
});

describe('Phase 0 — nền group (T-OQ-018)', () => {
  // Group tại (100,50), con r1 tương đối (10,5) → tuyệt đối (110,55);
  // con r2 tương đối (40,5). Tính tay, không chép từ implementation.
  function grouped(): HmiWidget {
    return {
      id: 'g1', type: 'group', x: 100, y: 50, w: 200, h: 100,
      children: [rect('r1', 10, 5), rect('r2', 40, 5)],
    };
  }
  function groupOf(s: ReturnType<typeof createDesigner>): Extract<HmiWidget, { type: 'group' }> {
    const g = s.screen.widgets.find((w) => w.id === 'g1');
    if (g?.type !== 'group') throw new Error('không thấy group g1');
    return g;
  }

  it('move chọn cả group lẫn con → con chỉ dịch một lần theo group', () => {
    let s = createDesigner(screen([grouped()]));
    s = applyEdit(s, { kind: 'move', ids: ['g1', 'r1'], dx: 10, dy: 20 });
    const g = groupOf(s);
    expect([g.x, g.y]).toEqual([110, 70]);
    // Tọa độ tương đối của con giữ nguyên → tuyệt đối (120,75), không phải (130,95).
    expect(g.children.map((c) => [c.id, c.x, c.y])).toEqual([['r1', 10, 5], ['r2', 40, 5]]);
  });

  it('move group locked + con được chọn → group đứng yên, con dịch tương đối', () => {
    let s = createDesigner(screen([{ ...grouped(), locked: true }]));
    s = applyEdit(s, { kind: 'move', ids: ['g1', 'r1'], dx: 10, dy: 20 });
    const g = groupOf(s);
    expect([g.x, g.y]).toEqual([100, 50]);
    expect(g.children.map((c) => [c.id, c.x, c.y])).toEqual([['r1', 20, 25], ['r2', 40, 5]]);
  });

  it('duplicate con trong group → bản sao ở cùng group, lệch 20px tương đối', () => {
    let s = createDesigner(screen([grouped(), rect('top', 0, 300)]));
    s = applyEdit(s, { kind: 'duplicate', ids: ['r1'] });
    // Không widget mới ở cấp cao nhất.
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['g1', 'top']);
    const g = groupOf(s);
    expect(g.children.map((c) => [c.id, c.x, c.y])).toEqual([
      ['r1', 10, 5],
      ['r1_copy', 30, 25],
      ['r2', 40, 5],
    ]);
  });

  it('duplicate cả group lẫn con → chỉ một bản sao group (con không nhân đôi thêm)', () => {
    let s = createDesigner(screen([grouped()]));
    s = applyEdit(s, { kind: 'duplicate', ids: ['g1', 'r1'] });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['g1', 'g1_copy']);
    const copy = s.screen.widgets[1];
    expect(copy?.type === 'group' ? copy.children.map((c) => c.id) : []).toEqual(['r1_copy', 'r2_copy']);
    expect([copy?.x, copy?.y]).toEqual([120, 70]);
    expect(groupOf(s).children.map((c) => c.id)).toEqual(['r1', 'r2']);
  });

  it('locked chặn delete và resize (không chỉ move); mở khóa xong mới xóa được', () => {
    const locked = { ...rect('r1', 10, 10), locked: true };
    let s = createDesigner(screen([locked, rect('r2', 0, 100)]));
    s = applyEdit(s, { kind: 'resize', id: 'r1', w: 200, h: 90 });
    expect(s.screen.widgets[0]).toMatchObject({ w: 100, h: 50 });
    s = applyEdit(s, { kind: 'delete', ids: ['r1', 'r2'] });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['r1']);
    s = applyEdit(s, { kind: 'lock', ids: ['r1'], locked: false });
    s = applyEdit(s, { kind: 'delete', ids: ['r1'] });
    expect(s.screen.widgets).toHaveLength(0);
  });

  it('delete group chứa con locked → group được giữ; xóa riêng con unlocked trong group vẫn được', () => {
    const g = grouped();
    if (g.type !== 'group') throw new Error('fixture sai');
    const withLocked: HmiWidget = {
      ...g,
      children: g.children.map((c) => (c.id === 'r1' ? { ...c, locked: true } : c)),
    };
    let s = createDesigner(screen([withLocked]));
    s = applyEdit(s, { kind: 'delete', ids: ['g1'] });
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['g1']);
    s = applyEdit(s, { kind: 'delete', ids: ['r1', 'r2'] });
    expect(groupOf(s).children.map((c) => c.id)).toEqual(['r1']);
  });
});

describe('newWidgetId / snapValue / selectWidgets', () => {
  it('id chưa dùng → giữ; trùng → _2, _3…', () => {
    const s = screen([rect('r1'), rect('r1_2')]);
    expect(newWidgetId(s, 'r1')).toBe('r1_3');
    expect(newWidgetId(s, 'new')).toBe('new');
  });

  it('snap: làm tròn theo lưới khi bật; tắt → giữ nguyên', () => {
    expect(snapValue(13, 10, true)).toBe(10);
    expect(snapValue(17, 10, true)).toBe(20);
    expect(snapValue(13, 10, false)).toBe(13);
  });

  it('selectWidgets chỉ giữ id có thật', () => {
    const s = selectWidgets(createDesigner(screen([rect('r1')])), ['r1', 'nope']);
    expect(s.selection).toEqual(['r1']);
  });
});

describe('computeProblems', () => {
  it('button tag lạ → HMI-E002 kèm widgetId; tag không writable → HMI-W002', () => {
    const s = screen([
      { id: 'b1', type: 'button', x: 0, y: 0, w: 80, h: 30, mode: 'momentary', tag: 'NOPE' },
      { id: 'b2', type: 'button', x: 0, y: 40, w: 80, h: 30, mode: 'momentary', tag: 'RUN_CMD' },
    ]);
    const problems = computeProblems(s, CTX);
    expect(problems.map((p) => p.diagnostic.code)).toEqual(['HMI-E002', 'HMI-W002']);
    expect(problems[0]?.widgetId).toBe('b1');
    expect(problems[1]?.widgetId).toBe('b2');
  });

  it('trùng id → HMI-E006 kèm widgetId; ngoài khung → HMI-W001', () => {
    const s = screen([rect('r1'), rect('r1'), { ...rect('r2', 2000, 0), id: 'r2' }]);
    const problems = computeProblems(s, CTX);
    const codes = problems.map((p) => p.diagnostic.code);
    expect(codes).toContain('HMI-E006');
    expect(codes).toContain('HMI-W001');
    expect(problems.find((p) => p.diagnostic.code === 'HMI-E006')?.widgetId).toBe('r1');
  });

  it('màn hình sạch → không vấn đề', () => {
    expect(computeProblems(screen([rect('r1')]), CTX)).toEqual([]);
  });
});

describe('Phase 2 — resize group/bbox co giãn children (T-OQ-018, Q1 A)', () => {
  // Group (100,50,200,100); con r1 tương đối (10,5,100,50), text t1
  // tương đối (20,60,80,20) fontSize 14. Tính tay, không chép implementation.
  function groupedWithText(): HmiWidget {
    return {
      id: 'g1', type: 'group', x: 100, y: 50, w: 200, h: 100,
      children: [
        rect('r1', 10, 5),
        { id: 't1', type: 'text', x: 20, y: 60, w: 80, h: 20, text: 'Nhãn', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg' },
      ],
    };
  }
  function groupOf(s: ReturnType<typeof createDesigner>): Extract<HmiWidget, { type: 'group' }> {
    const g = s.screen.widgets.find((w) => w.id === 'g1');
    if (g?.type !== 'group') throw new Error('không thấy group g1');
    return g;
  }

  it('resize group: children co giãn theo tỉ lệ, fontSize giữ nguyên', () => {
    let s = createDesigner(screen([groupedWithText()]));
    // 200×100 → 400×50: sx=2, sy=0,5.
    s = applyEdit(s, { kind: 'resize', id: 'g1', w: 400, h: 50 });
    const g = groupOf(s);
    expect([g.x, g.y, g.w, g.h]).toEqual([100, 50, 400, 50]);
    // r1: (10×2, 5×0,5, 100×2, 50×0,5) = (20, 2.5, 200, 25).
    expect(g.children[0]).toMatchObject({ id: 'r1', x: 20, y: 2.5, w: 200, h: 25 });
    // t1: (40, 30, 160, 10), fontSize vẫn 14 (Q1 A).
    expect(g.children[1]).toMatchObject({ id: 't1', x: 40, y: 30, w: 160, h: 10, fontSize: 14 });
  });

  it('resizeMany hai widget theo bbox: ánh xạ tỉ lệ, một bước undo', () => {
    let s = createDesigner(screen([rect('r1', 0, 0), rect('r2', 200, 0)]));
    // Bbox (0,0,300,50) → (0,0,600,100): sx=sy=2.
    s = applyEdit(s, {
      kind: 'resizeMany', ids: ['r1', 'r2'],
      from: { x: 0, y: 0, w: 300, h: 50 }, to: { x: 0, y: 0, w: 600, h: 100 },
    });
    expect(s.screen.widgets.map((w) => [w.id, w.x, w.y, w.w, w.h])).toEqual([
      ['r1', 0, 0, 200, 100],
      ['r2', 400, 0, 200, 100],
    ]);
    // Một Ctrl+Z trả về nguyên trạng trước resize.
    s = undo(s);
    expect(s.screen.widgets.map((w) => [w.id, w.x, w.y, w.w, w.h])).toEqual([
      ['r1', 0, 0, 100, 50],
      ['r2', 200, 0, 100, 50],
    ]);
  });

  it('resizeMany kèm group: children co theo; widget locked đứng yên', () => {
    const locked = { ...rect('r9', 400, 50), locked: true };
    let s = createDesigner(screen([groupedWithText(), locked]));
    // Bbox bao group (100,50,200,100) + r9 (400,50,100,50) = (100,50,400,100).
    // Kéo bbox thành (100,50,800,200): sx=sy=2.
    s = applyEdit(s, {
      kind: 'resizeMany', ids: ['g1', 'r9'],
      from: { x: 100, y: 50, w: 400, h: 100 }, to: { x: 100, y: 50, w: 800, h: 200 },
    });
    const g = groupOf(s);
    expect([g.x, g.y, g.w, g.h]).toEqual([100, 50, 400, 200]);
    expect(g.children[0]).toMatchObject({ id: 'r1', x: 20, y: 10, w: 200, h: 100 });
    // Locked không dịch/co dù nằm trong tập chọn.
    expect(s.screen.widgets.find((w) => w.id === 'r9')).toMatchObject({ x: 400, y: 50, w: 100, h: 50 });
  });

  it('resize group chứa con locked → group đứng yên (như delete Phase 0)', () => {
    const g0 = groupedWithText();
    if (g0.type !== 'group') throw new Error('fixture sai');
    const withLocked: HmiWidget = {
      ...g0,
      children: g0.children.map((c) => (c.id === 'r1' ? { ...c, locked: true } : c)),
    };
    const s0 = createDesigner(screen([withLocked]));
    const s1 = applyEdit(s0, { kind: 'resize', id: 'g1', w: 400, h: 200 });
    expect(s1).toBe(s0);
    const s2 = applyEdit(s0, {
      kind: 'resizeMany', ids: ['g1'],
      from: { x: 100, y: 50, w: 200, h: 100 }, to: { x: 100, y: 50, w: 400, h: 200 },
    });
    expect(s2).toBe(s0);
  });

  it('resizeMany bbox đích/nguồn không hợp lệ → giữ nguyên state', () => {
    const s0 = createDesigner(screen([rect('r1')]));
    expect(applyEdit(s0, {
      kind: 'resizeMany', ids: ['r1'],
      from: { x: 0, y: 0, w: 100, h: 50 }, to: { x: 0, y: 0, w: 0, h: 50 },
    })).toBe(s0);
    expect(applyEdit(s0, {
      kind: 'resizeMany', ids: ['r1'],
      from: { x: 0, y: 0, w: 0, h: 50 }, to: { x: 0, y: 0, w: 100, h: 50 },
    })).toBe(s0);
  });
});

describe('Phase 3 — group/clipboard/lock (T-OQ-018, Q1 A + Q2 A)', () => {
  function grouped(): HmiWidget {
    return {
      id: 'g1', type: 'group', x: 100, y: 50, w: 200, h: 100,
      children: [rect('r1', 10, 5), rect('r2', 40, 5)],
    };
  }

  it('group chọn group mới; ungroup chọn các con vừa trả ra', () => {
    let s = createDesigner(screen([rect('r1', 10, 20), rect('r2', 50, 60, 80, 40), rect('r3', 300, 20)]));
    s = selectWidgets(s, ['r1', 'r2']);
    s = applyEdit(s, { kind: 'group', ids: ['r1', 'r2'] });
    expect(s.selection).toEqual(['group']);
    s = applyEdit(s, { kind: 'ungroup', id: 'group' });
    expect(s.selection).toEqual(['r1', 'r2']);
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['r3', 'r1', 'r2']);
  });

  it('group không lồng mới (Q1 A): tập chọn chứa group hoặc con trong group → không đổi', () => {
    const s0 = createDesigner(screen([grouped(), rect('top', 400, 50)]));
    expect(applyEdit(s0, { kind: 'group', ids: ['g1', 'top'] })).toBe(s0);
    expect(applyEdit(s0, { kind: 'group', ids: ['r1', 'top'] })).toBe(s0);
    expect(applyEdit(s0, { kind: 'group', ids: ['r1', 'r2'] })).toBe(s0);
  });

  it('duplicate/paste chọn bản sao/bản dán; paste offset tăng dần không chồng khít', () => {
    let s = createDesigner(screen([rect('r1', 10, 10)]));
    s = applyEdit(s, { kind: 'duplicate', ids: ['r1'] });
    expect(s.selection).toEqual(['r1_copy']);
    // Clipboard chép r1 tại (10,10): dán lần 1 offset 20 → (30,30) id r1_2;
    // dán lần 2 offset 40 → (50,50) id r1_3 (tính tay).
    s = applyEdit(s, { kind: 'paste', widgets: [rect('r1', 10, 10)], offset: 20 });
    expect(s.selection).toEqual(['r1_2']);
    expect([s.screen.widgets.at(-1)?.x, s.screen.widgets.at(-1)?.y]).toEqual([30, 30]);
    s = applyEdit(s, { kind: 'paste', widgets: [rect('r1', 10, 10)], offset: 40 });
    expect(s.selection).toEqual(['r1_3']);
    expect([s.screen.widgets.at(-1)?.x, s.screen.widgets.at(-1)?.y]).toEqual([50, 50]);
  });

  it('paste group: id group + con đều mới khi trùng, chọn group dán', () => {
    let s = createDesigner(screen([grouped()]));
    s = applyEdit(s, { kind: 'paste', widgets: [grouped()], offset: 20 });
    expect(s.selection).toEqual(['g1_2']);
    const pasted = s.screen.widgets[1];
    expect([pasted?.x, pasted?.y]).toEqual([120, 70]);
    expect(pasted?.type === 'group' ? pasted.children.map((c) => c.id) : []).toEqual(['r1_2', 'r2_2']);
  });

  it('delete/undo/redo tỉa tập chọn trỏ tới widget không còn tồn tại', () => {
    let s = createDesigner(screen([rect('r1'), rect('r2', 200, 0)]));
    s = selectWidgets(s, ['r1', 'r2']);
    s = applyEdit(s, { kind: 'delete', ids: ['r1'] });
    expect(s.selection).toEqual(['r2']);
    s = undo(s);
    expect(s.selection).toEqual(['r2']);
    s = selectWidgets(s, ['r1']);
    s = redo(s); // r1 lại bị xóa ở màn hình redo
    expect(s.selection).toEqual([]);
  });

  it('toFront/toBack đổi z trong cùng cấp cha (con trong group không nhảy cấp)', () => {
    let s = createDesigner(screen([grouped(), rect('top', 400, 50)]));
    s = applyEdit(s, { kind: 'toFront', ids: ['r1'] });
    let g = s.screen.widgets[0];
    expect(g?.type === 'group' ? g.children.map((c) => c.id) : []).toEqual(['r2', 'r1']);
    expect(s.screen.widgets.map((w) => w.id)).toEqual(['g1', 'top']);
    s = applyEdit(s, { kind: 'toBack', ids: ['r1'] });
    g = s.screen.widgets[0];
    expect(g?.type === 'group' ? g.children.map((c) => c.id) : []).toEqual(['r1', 'r2']);
  });

  it('lock/unlock nhiều widget; locked vẫn chọn + mở khóa được, move bị chặn', () => {
    let s = createDesigner(screen([rect('r1', 10, 10), rect('r2', 200, 10)]));
    s = applyEdit(s, { kind: 'lock', ids: ['r1', 'r2'], locked: true });
    expect(s.screen.widgets.map((w) => w.locked)).toEqual([true, true]);
    s = selectWidgets(s, ['r1']);
    expect(s.selection).toEqual(['r1']);
    const moved = applyEdit(s, { kind: 'move', ids: ['r1'], dx: 10, dy: 0 });
    expect(moved).toBe(s);
    s = applyEdit(s, { kind: 'lock', ids: ['r1'], locked: false });
    expect(s.screen.widgets[0]?.locked).toBe(false);
    s = applyEdit(s, { kind: 'move', ids: ['r1'], dx: 10, dy: 0 });
    expect(s.screen.widgets[0]?.x).toBe(20);
  });
});
