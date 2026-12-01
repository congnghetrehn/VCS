// Hồ sơ import C&E matrix — @vcs/schemas (M3 §7.2, P3.5).
// Mirror import-profile.ts: profile là file người dùng, CLI/test cùng đọc.
// - `causeColumns`: tên header (hướng rows) hoặc số hàng 1-based (hướng
//   transposed, B27); null = không có cột đó.
// - `effectHeaderRows`: số hàng (hướng rows) hoặc chữ/số cột (hướng
//   transposed, B27); `{ single }` = header gộp một hàng ("Stop BC01").
// - `firstCauseRow`/`firstEffectColumn`: số hàng/cột 1-based hoặc chữ cột;
//   ở hướng transposed cùng tên trường chỉ trục đổi (B27).
// - `symbols`: ký hiệu → loại tác động (dữ liệu, không phải code — đổi
//   bảng không cần sửa code); mặc định mở rộng bảng §7.2 theo B16
//   (▲ → alarm, ⬤/◆ → inhibit tạm, chờ X-004 Q3 xác nhận ◆).

import { z } from 'zod';

export const ceActionSchema = z.enum(['stop', 'trip', 'inhibit', 'alarm', 'start', 'reset', 'open', 'close']);
export type CeAction = z.infer<typeof ceActionSchema>;

export const ceOrientationSchema = z.enum(['causesInRows', 'causesInColumns']);
export type CeOrientation = z.infer<typeof ceOrientationSchema>;

/** Vị trí: chữ cột ("F", không phân biệt hoa/thường) hoặc số 1-based (8). */
export const ceColumnRefSchema = z.union([z.string().min(1), z.number().int().positive()]);
export type CeColumnRef = z.infer<typeof ceColumnRefSchema>;

/** Bảng ký hiệu mặc định (M3 §7.2 + B16). */
export const DEFAULT_CE_SYMBOLS: Readonly<Record<string, CeAction>> = {
  X: 'stop',
  S: 'stop',
  T: 'trip',
  I: 'inhibit',
  A: 'alarm',
  R: 'reset',
  '●': 'stop',
  '▲': 'alarm',
  '⬤': 'inhibit',
  '◆': 'inhibit',
};

export const ceProfileSchema = z.object({
  name: z.string().min(1),
  file: z.string().min(1).optional(),
  sheet: z.string().min(1).optional(),
  orientation: ceOrientationSchema.default('causesInRows'),
  causeColumns: z
    .object({
      id: z.union([z.string().min(1), z.number().int().positive()]).nullable().optional(),
      tag: z.union([z.string().min(1), z.number().int().positive()]).nullable().optional(),
      description: z.union([z.string().min(1), z.number().int().positive()]).nullable().optional(),
      condition: z.union([z.string().min(1), z.number().int().positive()]).nullable().optional(),
      delay: z.union([z.string().min(1), z.number().int().positive()]).nullable().optional(),
    })
    .default({}),
  effectHeaderRows: z.union([
    z.object({
      equipment: z.union([z.string().min(1), z.number().int().positive()]),
      action: z.union([z.string().min(1), z.number().int().positive()]),
    }),
    z.object({ single: z.union([z.string().min(1), z.number().int().positive()]) }),
  ]),
  firstCauseRow: z.union([z.string().min(1), z.number().int().positive()]),
  firstEffectColumn: ceColumnRefSchema,
  lastEffectColumn: ceColumnRefSchema.nullable().optional(),
  fillDownColumns: z.array(z.string().min(1)).default([]),
  symbols: z.record(z.string(), ceActionSchema).default(DEFAULT_CE_SYMBOLS),
  ignoreSymbols: z.array(z.string()).default(['', '-', 'n/a', 'NA']),
  delayPattern: z.string().min(1).default('(\\d+(?:[.,]\\d+)?)\\s*(ms|s|sec|m|min)?'),
  /** Ngưỡng CE-W006 (mặc định = maxSimTimeMs mặc định của config test, M3 §3.1). */
  maxSimTimeMs: z.number().int().positive().default(600000),
});

export type CeProfile = z.infer<typeof ceProfileSchema>;
