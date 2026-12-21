// @vcs/testing — Test Automation, C&E, báo cáo FAT (M3).
// P3.1: chỉ có expr (M3 §5). P3.2: thêm dsl (M3 §3). P3.3: thêm exec
// (M3 §4 + §6: host/trace/pace; monitors + executor ở commit sau).
// P3.4: thêm runner (§3.4 + §11.1) + report (§10).
// P3.5: thêm ce (§7: import C&E matrix).
export * from './exec/index.js';
export * from '@vcs/expr';
export * from './dsl/index.js';
export * from './runner/index.js';
export * from './report/index.js';
export * from './ce/index.js';
export * from './recording/index.js';
export * from './scenario/index.js';
export * from './sequence/index.js';
export * from './verify/index.js';
export * from './builder/index.js';
