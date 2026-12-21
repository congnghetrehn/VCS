// Thành phần dùng chung màn runs/gate — @vcs/web (P6.3.5).
export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'PASS' || status === 'pass' || status === 'done'
      ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300'
      : status === 'FAIL' || status === 'ERROR' || status === 'fail' || status === 'error'
        ? 'border-red-500 text-red-700 dark:text-red-300'
        : status === 'warn' || status === 'waived' || status === 'UNBOUND'
          ? 'border-amber-500 text-amber-700 dark:text-amber-300'
          : 'border-line';
  return (
    <span className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {status}
    </span>
  );
}

export function fmtTime(iso: string | undefined): string {
  if (iso === undefined) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}
