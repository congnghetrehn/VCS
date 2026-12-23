// Test tóm tắt workspace + mẫu màn hình (P6.4.3 Q1=A), tính tay.
import { describe, expect, it } from 'vitest';
import type { HmiScreen } from './schemas.js';
import { instantiateScreenTemplate, summarizeHmiWorkspace } from './workspace.js';

const overview: HmiScreen = {
  schemaVersion: 1, id: 'overview', title: 'Tổng quan', size: { w: 1280, h: 720 },
  widgets: [
    { id: 'motor', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', inputs: {} },
    {
      id: 'grp', type: 'group', x: 100, y: 0, w: 100, h: 100,
      children: [{ id: 'fan', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'fan', inputs: {} }],
    },
    { id: 'btn', type: 'button', x: 0, y: 100, w: 100, h: 40, label: 'Chi tiết', mode: 'navigate', target: 'detail' },
  ],
};
const detail: HmiScreen = {
  schemaVersion: 1, id: 'detail', title: 'Chi tiết', size: { w: 1280, h: 720 },
  widgets: [
    {
      id: 'motor2', type: 'symbol', x: 0, y: 0, w: 48, h: 48, symbol: 'motor', inputs: {},
      onClick: { navigate: 'overview' },
    },
  ],
};
const orphan: HmiScreen = {
  schemaVersion: 1, id: 'orphan', title: 'Mồ côi', size: { w: 1280, h: 720 }, widgets: [],
};

describe('summarizeHmiWorkspace', () => {
  it('dùng-ở-đâu tính tay: symbol kể cả group, navigate hai chiều, unreachable', () => {
    const s = summarizeHmiWorkspace([overview, detail, orphan], 'overview');
    expect(s.symbolUsedIn).toEqual({ fan: ['overview'], motor: ['detail', 'overview'] });
    const byId = Object.fromEntries(s.screens.map((x) => [x.id, x]));
    expect(byId['overview']).toMatchObject({
      widgetCount: 4, symbolsUsed: ['fan', 'motor'], navigatedFrom: ['detail'], isStartScreen: true,
    });
    expect(byId['detail']?.navigatedFrom).toEqual(['overview']);
    expect(s.unreachableScreens).toEqual(['orphan']);
  });

  it('không startScreen: màn hình không ai tới đều unreachable', () => {
    const s = summarizeHmiWorkspace([orphan]);
    expect(s.unreachableScreens).toEqual(['orphan']);
  });
});

describe('instantiateScreenTemplate', () => {
  it('blank rỗng; overview có panel+title không gắn tag', () => {
    expect(instantiateScreenTemplate('blank', { id: 'a', title: 'A' }).widgets).toEqual([]);
    const ov = instantiateScreenTemplate('overview', { id: 'a', title: 'A' });
    expect(ov.widgets.map((w) => w.type)).toEqual(['rect', 'text']);
  });

  it('motor không khai tag → không nút giả; khai tag → momentary đúng tag', () => {
    const noTag = instantiateScreenTemplate('motor', { id: 'a', title: 'A' });
    expect(noTag.widgets.some((w) => w.type === 'button')).toBe(false);
    const withTag = instantiateScreenTemplate('motor', {
      id: 'a', title: 'A', startTag: 'START_PB', stopTag: 'STOP_PB', equipment: 'M01',
    });
    const buttonTags = withTag.widgets.flatMap((w) => (w.type === 'button' ? [w.tag] : []));
    expect(buttonTags).toEqual(['START_PB', 'STOP_PB']);
    const motor = withTag.widgets.find((w) => w.type === 'symbol');
    expect(motor?.type === 'symbol' ? motor.equipment : undefined).toBe('M01');
  });
});
