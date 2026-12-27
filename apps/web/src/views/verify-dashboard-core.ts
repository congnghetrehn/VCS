// Lõi thuần dashboard kiểm chứng — @vcs/web (hotfix P6.7.5, OQ-711).
// Hợp đồng API: passRate ĐÃ là phần trăm 0–100 (lõi runs-core tính
// pass/denom*100, test khóa 100/75). View cũ nhân thêm 100 nên hiện
// 10000.0% thay vì 100.0% ở cả thẻ số và series trend.

export function formatPassRate(passRate: number | null): string {
  return passRate === null ? '-' : `${passRate.toFixed(1)}%`;
}

export function passRateTrendPoints(
  trend: ReadonlyArray<{ passRate: number | null }>,
): Array<{ t: number; v: number }> {
  return trend
    .map((p, i) => ({ t: i * 1000, v: p.passRate }))
    .filter((p): p is { t: number; v: number } => p.v !== null);
}
