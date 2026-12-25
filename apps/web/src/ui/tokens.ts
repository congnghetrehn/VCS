// Token mau JS/canvas — @vcs/web (P6.7.0 Q1): file token JS duy nhat
// cho mau khong qua CSS utility (uPlot/canvas/SVG xyflow). Gia tri khop
// CSS var --vcs-chart-*/--vcs-edge-* trong index.css tung theme;
// scripts/check-contrast.mjs doi chieu khop + contrast, lech la do.
// Chuoi bieu do phan biet duoc, khong dung mau alarm (do/cam bao) cho
// du lieu thuong; trigger/interlock la bat thuong/an toan nen giu do.
// Mau khong bao gio la tin hieu duy nhat: chart luon kem nhan/legend.

export type UiTheme = 'light' | 'dark' | 'hmi-calm';

export const CHART_COLORS: Record<UiTheme, readonly string[]> = {
  light: ['#2563eb', '#0f766e', '#7c3aed', '#0369a1', '#be185d', '#15803d', '#4f46e5', '#0e7490', '#a21caf', '#1d4ed8', '#047857', '#9333ea', '#115e59', '#854d0e', '#075985', '#4d7c0f'],
  dark: ['#60a5fa', '#2dd4bf', '#a78bfa', '#38bdf8', '#f472b6', '#4ade80', '#818cf8', '#22d3ee', '#e879f9', '#93c5fd', '#34d399', '#c084fc', '#5eead4', '#facc15', '#7dd3fc', '#a3e635'],
  'hmi-calm': ['#1e40af', '#115e59', '#5b21b6', '#075985', '#9d174d', '#166534', '#3730a3', '#155e75', '#86198f', '#1e3a8a', '#065f46', '#6b21a8', '#134e4a', '#713f12', '#0c4a6e', '#3f6212'],
};

export const CHART_MARKERS: Record<
  UiTheme,
  { trigger: string; cursorA: string; cursorB: string; band: string }
> = {
  light: { trigger: '#b91c1c', cursorA: '#1d4ed8', cursorB: '#047857', band: '#64748b' },
  dark: { trigger: '#f87171', cursorA: '#60a5fa', cursorB: '#34d399', band: '#94a3b8' },
  'hmi-calm': { trigger: '#991b1b', cursorA: '#1f2937', cursorB: '#374151', band: '#6b7280' },
};

export const EDGE_COLORS: Record<
  UiTheme,
  { material: string; signal: string; interlock: string }
> = {
  light: { material: '#1d4ed8', signal: '#047857', interlock: '#b91c1c' },
  dark: { material: '#60a5fa', signal: '#34d399', interlock: '#f87171' },
  'hmi-calm': { material: '#374151', signal: '#4b5563', interlock: '#991b1b' },
};

/** Anh bang chung FAT ve canvas: nen/chu co dinh nhu giay in, khong theo theme. */
export const EVIDENCE_CANVAS = { bg: '#111827', fg: '#f9fafb' } as const;

/** Sprite nhãn twin 3D: nền/chữ/border cố định đọc được trên mọi scene/theme. */
export const TWIN_LABEL_SPRITE = {
  bg: 'rgba(24, 32, 44, 0.88)',
  fg: '#ffffff',
  border: '#5b7fa6',
} as const;

export function currentUiTheme(): UiTheme {
  if (typeof document === 'undefined') return 'light';
  const theme = document.documentElement.dataset['theme'];
  return theme === 'dark' || theme === 'hmi-calm' ? theme : 'light';
}

export function chartColor(index: number, theme: UiTheme = currentUiTheme()): string {
  const palette = CHART_COLORS[theme];
  return palette[((index % palette.length) + palette.length) % palette.length] as string;
}
