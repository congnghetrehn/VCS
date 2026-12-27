// DensityToggle — @vcs/web (P6.7.4 Q3=A): nút chuyển mật độ bảng dày
// gọn/vừa. Mặc định vừa (đệm như mock); gọn cho bảng nhiều hàng.
// Hai nút Button secondary/ghost + aria-pressed, không primary.

import { Rows2, Rows3 } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import { Button } from './Button.js';

export type TableDensity = 'compact' | 'comfortable';

/** Chiều cao hàng (px) theo mật độ — bảng ảo hóa dùng chung số này. */
export function densityRowHeight(density: TableDensity): number {
  return density === 'compact' ? 36 : 48;
}

/** Lớp đệm ô bảng thường theo mật độ. */
export function densityCellClass(density: TableDensity): string {
  return density === 'compact' ? 'px-3 py-1.5' : 'px-3 py-2.5';
}

export interface DensityToggleProps {
  lang: Lang;
  value: TableDensity;
  onChange: (density: TableDensity) => void;
  /** Tiền tố data-testid: `${prefix}-compact` / `${prefix}-comfortable`. */
  testIdPrefix: string;
}

export function DensityToggle(props: DensityToggleProps) {
  const { lang, value, onChange, testIdPrefix } = props;
  return (
    <div
      role="group"
      aria-label={t(lang, 'ui.density.label')}
      className="flex items-center gap-1"
      data-testid={`${testIdPrefix}-density`}
    >
      <span className="text-sm text-muted">{t(lang, 'ui.density.label')}</span>
      <Button
        variant={value === 'compact' ? 'secondary' : 'ghost'}
        size="desktop"
        aria-pressed={value === 'compact'}
        data-testid={`${testIdPrefix}-density-compact`}
        onClick={() => {
          onChange('compact');
        }}
      >
        <Rows3 aria-hidden="true" size={16} />
        {t(lang, 'ui.density.compact')}
      </Button>
      <Button
        variant={value === 'comfortable' ? 'secondary' : 'ghost'}
        size="desktop"
        aria-pressed={value === 'comfortable'}
        data-testid={`${testIdPrefix}-density-comfortable`}
        onClick={() => {
          onChange('comfortable');
        }}
      >
        <Rows2 aria-hidden="true" size={16} />
        {t(lang, 'ui.density.comfortable')}
      </Button>
    </div>
  );
}
