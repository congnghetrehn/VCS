// Test vị trí điều khiển HTML trong group (T-OQ-018 Phase 0):
// button/numeric là phần tử HTML định vị theo % tọa độ tuyệt đối, phải
// cộng offset mọi group tổ tiên như widget SVG. Tính tay:
// group g1 (100,50) > group g2 tương đối (10,5) > button b1 tương đối
// (1,2) → tuyệt đối (111,57); numeric n1 con trực tiếp g1 tương đối
// (20,30) → (120,80); button b0 cấp cao nhất (7,9) giữ nguyên.
import { describe, expect, it } from 'vitest';
import type { HmiWidget } from '@vcs/hmi';
import { htmlControlAbsolutePositions } from './HmiRuntime.js';

describe('htmlControlAbsolutePositions', () => {
  it('cộng offset group lồng nhau cho button/numeric, bỏ qua widget SVG', () => {
    const widgets: HmiWidget[] = [
      { id: 'b0', type: 'button', x: 7, y: 9, w: 80, h: 30, mode: 'momentary' },
      {
        id: 'g1', type: 'group', x: 100, y: 50, w: 300, h: 200,
        children: [
          { id: 'n1', type: 'numeric', x: 20, y: 30, w: 90, h: 24, value: 'SPEED', decimals: 1, mode: 'display', fontSize: 14, align: 'left' },
          { id: 'r1', type: 'rect', x: 0, y: 0, w: 10, h: 10, fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 },
          {
            id: 'g2', type: 'group', x: 10, y: 5, w: 150, h: 80,
            children: [
              { id: 'b1', type: 'button', x: 1, y: 2, w: 80, h: 30, mode: 'toggle' },
            ],
          },
        ],
      },
    ];
    const pos = htmlControlAbsolutePositions(widgets);
    expect(pos.get('b0')).toEqual({ x: 7, y: 9 });
    expect(pos.get('n1')).toEqual({ x: 120, y: 80 });
    expect(pos.get('b1')).toEqual({ x: 111, y: 57 });
    expect(pos.has('r1')).toBe(false);
    expect(pos.has('g1')).toBe(false);
  });
});
