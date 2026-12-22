// Thành phần dùng chung màn runs/gate — @vcs/web (P6.3.5). Badge ở
// đây là bản trùng, P6.7.0 commit 5 xóa và chuyển sang ui/StatusBadge.
export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'PASS' || status === 'pass' || status === 'done'
      ? 'border-status-passed-border bg-status-passed-bg text-status-passed-fg'
      : status === 'FAIL' || status === 'ERROR' || status === 'fail' || status === 'error'
        ? 'border-status-failed-border bg-status-failed-bg text-status-failed-fg'
        : status === 'warn' || status === 'waived' || status === 'UNBOUND'
          ? 'border-status-waived-border bg-status-waived-bg text-status-waived-fg'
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
