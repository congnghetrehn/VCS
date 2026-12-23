// Logic thuần Library Manager — @vcs/web (P6.5.1 Q3=A): chia tab
// Đã cài / Có sẵn (built-in) và lọc tìm kiếm. Tách khỏi view để test
// không cần DOM; server vẫn là cổng quyền/dữ liệu thật.
import type { PackSummaryDto } from '@vcs/schemas';

export type LibrariesTab = 'installed' | 'builtin';

/**
 * Tab Đã cài: pack workspace/dự án mọi trạng thái + built-in đã ghim
 * lock (enabled/disabled/hash-mismatch/missing). Tab Có sẵn: built-in
 * chưa ghim (available/shadowed bởi bản workspace/dự án).
 */
export function packTab(pack: PackSummaryDto): LibrariesTab {
  if (pack.source !== 'builtin') return 'installed';
  return pack.status === 'available' || pack.status === 'shadowed'
    ? 'builtin'
    : 'installed';
}

export function filterPacks(
  packs: readonly PackSummaryDto[],
  tab: LibrariesTab,
  query: string,
): PackSummaryDto[] {
  const q = query.trim().toLowerCase();
  return packs.filter((p) => {
    if (packTab(p) !== tab) return false;
    if (q === '') return true;
    return (
      p.id.toLowerCase().includes(q) ||
      p.title.vi.toLowerCase().includes(q) ||
      p.title.en.toLowerCase().includes(q) ||
      Object.keys(p.provides).some((k) => k.toLowerCase().includes(q))
    );
  });
}

/** Pack bật được từ UI: bản thắng, valid, chưa enabled. */
export function canEnable(pack: PackSummaryDto): boolean {
  return (
    pack.winner &&
    (pack.status === 'available' || pack.status === 'disabled' || pack.status === 'hash-mismatch')
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
