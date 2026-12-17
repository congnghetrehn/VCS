// Lệnh `vcs version` — @vcs/cli (M0 §8.1).
// VERSION giữ đồng bộ tay với `apps/cli/package.json`; version.test.ts khóa
// hai nguồn bằng nhau (OQ-031 đã đóng 2026-12-17, T-OQ-004).

export const VERSION = '0.1.0';

export function versionCommand(): number {
  console.log(`vcs ${VERSION}`);
  return 0;
}
