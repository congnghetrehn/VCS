// API công khai của `@vcs/hmi` (M4 §11).
// Package thuần, không I/O: schema zod, validate, compile binding, sanitizer,
// thư viện symbol chuẩn, autobind, JSON tất định.
// Luồng nạp màn hình (P4.8 dùng): parseHmiScreen/parseScreenJson →
// resolveScreenInputs (autobind) → compileScreenBindings → validateScreen
// (gộp cả ba bước kiểm). Symbol: parseHmiSymbol → validateSymbol.
export * from './autobind.js';
export * from './compile.js';
export * from './controls.js';
export * from './designer.js';
export * from './faceplate.js';
export * from './runtime.js';
export * from './sanitize.js';
export * from './schemas.js';
export * from './stringify.js';
export * from './symbol-import.js';
export * from './workspace.js';
export * from './symbols.js';
export * from './trend.js';
export * from './validate.js';
