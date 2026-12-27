// Lõi thuần hiển thị tiến độ phiên FAT — @vcs/web (P6.7.5, OQ-711).
// progress.total/done/notrun đếm bước BẮT BUỘC (loại note/optional,
// giữ nguyên cho gate), pass/fail đếm mọi kết quả; stepsTotal/
// stepsDone đếm mọi bước. Hiển thị cả hai khi lệch nhau để không còn
// "5/5 · 6 pass" tự mâu thuẫn bề mặt (bước note 1.3 bài học).
import type { FatSessionDto } from '@vcs/schemas';

export type FatProgress = FatSessionDto['progress'];

export function formatFatProgress(
  progress: FatProgress,
  labels: { steps: string; required: string },
): string {
  const stepsTotal = progress.stepsTotal ?? progress.total;
  const stepsDone = progress.stepsDone ?? progress.done;
  const all = `${String(stepsDone)}/${String(stepsTotal)} ${labels.steps}`;
  if (stepsTotal === progress.total && stepsDone === progress.done) return all;
  return `${all} · ${labels.required} ${String(progress.done)}/${String(progress.total)}`;
}
