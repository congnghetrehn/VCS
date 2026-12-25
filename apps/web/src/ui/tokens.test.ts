// Test token màu JS (P6.7.0 Q1): palette từng theme đủ 16 series
// phân biệt, chartColor vòng + theme, không màu alarm đỏ/cam cho
// series dữ liệu thường ở light (trigger/interlock mới được đỏ).
import { describe, expect, it } from 'vitest';
import { CHART_COLORS, CHART_MARKERS, EDGE_COLORS, chartColor } from './tokens.js';

describe('ui/tokens (P6.7.0)', () => {
  it('mỗi theme 16 series phân biệt, chartColor vòng theo chỉ số', () => {
    for (const theme of ['light', 'dark', 'hmi-calm'] as const) {
      expect(CHART_COLORS[theme]).toHaveLength(16);
      expect(new Set(CHART_COLORS[theme]).size).toBe(16);
      expect(chartColor(0, theme)).toBe(CHART_COLORS[theme][0]);
      expect(chartColor(16, theme)).toBe(CHART_COLORS[theme][0]);
      expect(chartColor(-1, theme)).toBe(CHART_COLORS[theme][15]);
    }
    expect(chartColor(0)).toBe('#2563eb');
  });

  it('series thường không dùng đỏ alarm; trigger/interlock giữ đỏ bất thường', () => {
    expect(CHART_COLORS.light).not.toContain('#dc2626');
    expect(CHART_COLORS.light).not.toContain('#b91c1c');
    expect(CHART_MARKERS.light.trigger).toBe('#b91c1c');
    expect(EDGE_COLORS.light.interlock).toBe('#b91c1c');
    expect(EDGE_COLORS['hmi-calm'].material).not.toBe(EDGE_COLORS['hmi-calm'].interlock);
  });
});
