// Theme khung M6 — @vcs/web (P6.0.4 Q2=A): sáng/tối/HMI-calm qua
// data-theme + class .dark (Tailwind dark: legacy) + .hmi-standard-
// isa101 (token --hmi-* vùng vận hành). Lưu localStorage như cũ
// (vcs.theme — lựa chọn giao diện, không phải bí mật).

import type { Theme } from '../store.js';

export const THEME_KEY = 'vcs.theme';
export const THEMES: readonly Theme[] = ['light', 'dark', 'hmi-calm'];

export function isTheme(value: string | null): value is Theme {
  return value === 'light' || value === 'dark' || value === 'hmi-calm';
}

export function initialTheme(win: Window): Theme {
  try {
    const saved = win.localStorage.getItem(THEME_KEY);
    if (isTheme(saved)) return saved;
    return win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme: Theme, doc: Document): void {
  doc.documentElement.dataset['theme'] = theme;
  doc.documentElement.classList.toggle('dark', theme === 'dark');
  doc.documentElement.classList.toggle('hmi-standard-isa101', theme === 'hmi-calm');
}

export function saveTheme(theme: Theme, win: Window): void {
  try {
    win.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // localStorage không dùng được: theme chỉ giữ trong phiên.
  }
}
