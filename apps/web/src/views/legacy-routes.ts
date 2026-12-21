// Ánh xạ view legacy ↔ route mới trong khung (P6.0.5 Q3=A):
// /legacy/* redirect sang route mới; WS v1 giữ một bản, xóa đầu M6.1.
// P6.1.2: wizard import I/O legacy chuyển data/sources → data/import
// vì data/sources là màn sổ nguồn thật.

import type { LegacyView } from '../LegacyApp.js';

export const LEGACY_ROUTE_SUFFIX: Record<LegacyView, string> = {
  tags: 'data/io',
  import: 'data/import',
  plant: 'model/equipment',
  plc: 'controller/code',
  tia: 'controller/import',
  comms: 'controller/adapters',
  // P6.3.5: verify/tests là V5 thật; Test Center legacy (chạy suite/
  // báo cáo/matrix p38) giữ route riêng, không bị V5 nuốt mất.
  test: 'verify/test-center',
  ce: 'data/ce',
  hmi: 'hmi/screens',
};

export function legacyViewRoute(view: LegacyView, projectId: string): string {
  return `/p/${projectId}/${LEGACY_ROUTE_SUFFIX[view]}`;
}

/** Route pattern (`/p/:p/data/io`) → view legacy tương ứng. */
export function legacyViewForRoutePath(routePath: string): LegacyView | null {
  for (const [view, suffix] of Object.entries(LEGACY_ROUTE_SUFFIX)) {
    if (routePath === `/p/:p/${suffix}`) return view as LegacyView;
  }
  return null;
}
